import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { FOLDER_ARSIP } from '@/lib/arsip-path';
import { bacaDocx, bacaXlsx } from '@/lib/arsip-dokumen';

const LEWATI = new Set(['node_modules', '.git', '.next']);
const BATAS_BERKAS = 30000;
const BATAS_BYTE = 200 * 1024 * 1024;
const MAX_HASIL = 20000;
const CUPlikan = 120;

const TEKS = new Set([
  'txt', 'md', 'markdown', 'csv', 'log', 'json', 'xml', 'yml', 'yaml', 'toml', 'ini', 'cfg', 'conf', 'html', 'htm', 'css', 'scss',
  'js', 'mjs', 'cjs', 'jsx', 'ts', 'tsx', 'py', 'c', 'h', 'cpp', 'hpp', 'java', 'go', 'rs', 'rb', 'php', 'sql', 'sh', 'bat', 'ps1', 's', 'asm',
]);

export interface HasilCariIsi {
  path: string;
  baris: number;
  cuplikan: string;
  folder: string;
}

async function kumpulkan(dir: string, prefix = '', out: string[] = []): Promise<string[]> {
  if (out.length >= BATAS_BERKAS) return out;
  let entries;
  try {
    entries = await (await import('node:fs/promises')).readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (out.length >= BATAS_BERKAS) break;
    if (LEWATI.has(entry.name)) continue;
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) await kumpulkan(full, rel, out);
    else if (entry.isFile()) out.push(rel);
  }
  return out;
}

function potongCuplikan(teks: string, indeks: number, panjangKata: number): string {
  const mulai = Math.max(0, indeks - CUPlikan);
  const akhir = Math.min(teks.length, indeks + panjangKata + CUPlikan);
  let pot = teks.slice(mulai, akhir).replace(/\s+/g, ' ').trim();
  if (mulai > 0) pot = '…' + pot;
  if (akhir < teks.length) pot = pot + '…';
  return pot;
}

function cariDiTeks(teks: string, query: string): { baris: number; cuplikan: string } | null {
  const low = teks.toLowerCase();
  const q = query.toLowerCase();
  const idx = low.indexOf(q);
  if (idx < 0) return null;
  const baris = teks.slice(0, idx).split(/\r?\n/).length;
  return { baris, cuplikan: potongCuplikan(teks, idx, query.length) };
}

async function cariIsiSatuFolder(folder: string, q: string, hasil: HasilCariIsi[]): Promise<void> {
  if (!FOLDER_ARSIP.has(folder)) return;
  const root = path.resolve(process.cwd(), folder);
  const daftar = await kumpulkan(root);

  for (const rel of daftar) {
    if (hasil.length >= MAX_HASIL) break;
    const ext = path.extname(rel).slice(1).toLowerCase();
    const full = path.resolve(root, rel);
    let info;
    try {
      info = await stat(full);
    } catch {
      continue;
    }
    if (!info.isFile() || info.size > BATAS_BYTE) continue;

    // Dokumen Office: parse lalu cari di teks yang diekstrak.
    if (ext === 'docx' || ext === 'xlsx') {
      try {
        const data = await readFile(full);
        const dok = ext === 'docx' ? await bacaDocx(data) : await bacaXlsx(data);
        let teks = '';
        if (dok.jenis === 'docx') {
          teks = dok.blok
            .map((b) => {
              if (b.tipe === 'tabel') return b.baris.map((r) => r.join(' ')).join('\n');
              return b.teks;
            })
            .join('\n');
        } else {
          teks = dok.lembar.map((l) => l.baris.map((r) => r.join(' ')).join('\n')).join('\n');
        }
        const r = cariDiTeks(teks, q);
        if (r) hasil.push({ path: rel, baris: r.baris, cuplikan: r.cuplikan, folder });
      } catch {
        // lewati berkas yang gagal dibaca
      }
      continue;
    }

    // PDF: ekstrak teks dengan pdf2json, lalu cari seperti berkas teks.
    if (ext === 'pdf') {
      try {
        const data = await readFile(full);
        const PDFParser = require('pdf2json');
        const parser = new PDFParser();
        const teks = await new Promise<string>((resolve, reject) => {
          parser.on('pdfParser_dataError', (e: { parserError?: string }) => reject(new Error(e?.parserError || 'Gagal membaca PDF.')));
          parser.on('pdfParser_dataReady', (pdfData: { Pages?: { Texts?: { R?: { T?: string }[] }[] }[] }) => {
            let t = '';
            for (const halaman of pdfData.Pages ?? []) {
              for (const teksBlok of halaman.Texts ?? []) {
                for (const run of teksBlok.R ?? []) {
                  try {
                    t += decodeURIComponent(run.T ?? '') + ' ';
                  } catch {
                    t += (run.T ?? '') + ' ';
                  }
                }
              }
              t += '\n';
            }
            resolve(t);
          });
          parser.parseBuffer(data);
        });
        const r = cariDiTeks(teks, q);
        if (r) hasil.push({ path: rel, baris: r.baris, cuplikan: r.cuplikan, folder });
      } catch {
        // lewati berkas PDF yang gagal dibaca
      }
      continue;
    }

    if (!TEKS.has(ext)) continue; // lewati biner
    try {
      const buf = await readFile(full);
      const teks = buf.toString('utf8');
      // Deteksi biner kasar: terlalu banyak karakter kontrol.
      if (/\u0000/.test(teks.slice(0, 1000))) continue;
      const r = cariDiTeks(teks, q);
      if (r) hasil.push({ path: rel, baris: r.baris, cuplikan: r.cuplikan, folder });
    } catch {
      // lewati
    }
  }
}

export async function cariIsiArsip(folder: string, query: string): Promise<HasilCariIsi[]> {
  const q = query.trim();
  if (!q) return [];

  const folderNorm = folder.trim().toLowerCase();
  const semua = folderNorm === 'semua' || folderNorm === 'all' || folderNorm === '*' || folderNorm === 'lintas';
  const daftarFolder = semua ? [...FOLDER_ARSIP] : [folder];
  if (daftarFolder.some((f) => !FOLDER_ARSIP.has(f))) return [];

  const hasil: HasilCariIsi[] = [];
  for (const f of daftarFolder) {
    if (hasil.length >= MAX_HASIL) break;
    await cariIsiSatuFolder(f, q, hasil);
  }
  return hasil.slice(0, MAX_HASIL);
}

export async function cariIsiSemuaArsip(query: string): Promise<HasilCariIsi[]> {
  return cariIsiArsip('semua', query);
}