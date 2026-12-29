import { NextResponse } from 'next/server';
import { readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import JSZip from 'jszip';
import { galatJson as galat, kunciAdminValid } from '@/lib/admin-key';
import { NAMA_FOLDER, cariArsipSitus, pathAman, prefixPembungkus, relatifAman } from '@/lib/tiens-path';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const EKSTENSI_TEKS = new Set([
  'html', 'htm', 'css', 'js', 'mjs', 'cjs', 'json', 'txt', 'md', 'markdown', 'xml', 'svg', 'yml', 'yaml', 'toml', 'map',
]);

type SumberAdmin =
  | { jenis: 'folder'; root: string }
  | { jenis: 'arsip'; arsip: string };

interface ZipSitus {
  zip: JSZip;
  peta: Map<string, string>;
}

class GalatBerkas extends Error {}

/** Antrean tulis zip: dua simpanan bersamaan tidak saling menimpa. */
let antreanTulis: Promise<void> = Promise.resolve();
function tulisBerurutan(kerja: () => Promise<void>): Promise<void> {
  const hasil = antreanTulis.then(kerja, kerja);
  antreanTulis = hasil.catch(() => {});
  return hasil;
}

async function cariSumberAdmin(): Promise<SumberAdmin | null> {
  let dir = path.resolve(process.cwd());
  for (let naik = 0; naik < 6; naik++) {
    const calonFolder = path.join(dir, NAMA_FOLDER);
    try {
      if ((await stat(calonFolder)).isDirectory()) return { jenis: 'folder', root: calonFolder };
    } catch { /* coba arsip di folder ini */ }
    // Terima arsip bernama asli (mis. "tiens-website 1.zip") tanpa mengganti namanya.
    const calonArsip = await cariArsipSitus(dir);
    if (calonArsip) {
      if ((await stat(calonArsip)).isFile()) return { jenis: 'arsip', arsip: calonArsip };
    }
    const induk = path.dirname(dir);
    if (induk === dir) break;
    dir = induk;
  }
  return null;
}

async function bukaZip(arsip: string): Promise<ZipSitus> {
  const zip = await JSZip.loadAsync(await readFile(arsip));
  const semua: { rel: string; asli: string }[] = [];
  zip.forEach((nama, obj) => {
    if (obj.dir) return;
    const rel = relatifAman(nama);
    if (rel) semua.push({ rel, asli: nama });
  });
  const prefix = prefixPembungkus(semua.map((item) => item.rel));
  const peta = new Map<string, string>();
  for (const item of semua) {
    if (prefix) {
      if (!item.rel.startsWith(prefix)) continue;
      peta.set(item.rel.slice(prefix.length), item.asli);
    } else {
      peta.set(item.rel, item.asli);
    }
  }
  return { zip, peta };
}

function teksAman(rel: string): boolean {
  const ext = path.extname(rel).slice(1).toLowerCase();
  return EKSTENSI_TEKS.has(ext);
}

async function daftarBerkasFolder(dir: string, prefix = ''): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const out: string[] = [];
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...(await daftarBerkasFolder(path.join(dir, entry.name), rel)));
    else if (entry.isFile()) out.push(rel);
  }
  return out.sort((a, b) => a.localeCompare(b));
}

export async function GET(req: Request) {
  const izin = kunciAdminValid(req);
  if (!izin.ok) return galat(izin.error, izin.status);
  const url = new URL(req.url);
  if (url.searchParams.get('verify') === '1') return NextResponse.json({ ok: true });
  const sumber = await cariSumberAdmin();
  if (!sumber) return galat('Folder tiens-website/ atau arsip tiens-website.zip belum tersedia.', 404);

  if (url.searchParams.get('list') === 'files') {
    const semua = sumber.jenis === 'folder'
      ? await daftarBerkasFolder(sumber.root)
      : [...(await bukaZip(sumber.arsip)).peta.keys()].sort((a, b) => a.localeCompare(b));
    // Hanya berkas teks yang bisa disunting; berkas biner tidak ditampilkan.
    const files = semua.filter((rel) => teksAman(rel));
    return NextResponse.json({ files }, { headers: { 'Cache-Control': 'no-store' } });
  }

  const rel = (url.searchParams.get('path') || '').trim();
  if (!rel) return galat('Path berkas wajib diisi.', 400);
  if (!teksAman(rel)) return galat('Berkas ini bukan berkas teks yang bisa disunting.', 415);

  if (sumber.jenis === 'folder') {
    const full = pathAman(sumber.root, rel);
    if (!full) return galat('Path berkas tidak valid.', 400);
    try {
      const info = await stat(full);
      if (!info.isFile()) return galat('Berkas tidak ditemukan.', 404);
      if (info.size > 2 * 1024 * 1024) return galat('Berkas terlalu besar untuk disunting (maksimal 2 MB).', 413);
      const content = await readFile(full, 'utf8');
      return NextResponse.json({ path: rel, content }, { headers: { 'Cache-Control': 'no-store' } });
    } catch {
      return galat('Berkas tidak ditemukan.', 404);
    }
  }

  const relZip = relatifAman(rel);
  if (!relZip) return galat('Path berkas tidak valid.', 400);
  try {
    const { zip, peta } = await bukaZip(sumber.arsip);
    const key = peta.get(relZip);
    if (!key) return galat('Berkas tidak ditemukan.', 404);
    const obj = zip.file(key);
    if (!obj) return galat('Berkas tidak ditemukan.', 404);
    const buf = await obj.async('nodebuffer');
    if (buf.length > 2 * 1024 * 1024) return galat('Berkas terlalu besar untuk disunting (maksimal 2 MB).', 413);
    return NextResponse.json({ path: relZip, content: buf.toString('utf8') }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return galat('Arsip tiens-website.zip tidak dapat dibaca.', 500);
  }
}

export async function POST(req: Request) {
  const izin = kunciAdminValid(req);
  if (!izin.ok) return galat(izin.error, izin.status);
  const sumber = await cariSumberAdmin();
  if (!sumber) return galat('Folder tiens-website/ atau arsip tiens-website.zip belum tersedia.', 404);

  const body = (await req.json().catch(() => null)) as { path?: unknown; content?: unknown } | null;
  const rel = typeof body?.path === 'string' ? body.path.trim() : '';
  const content = typeof body?.content === 'string' ? body.content : null;
  if (!rel) return galat('Path berkas wajib diisi.', 400);
  if (content === null) return galat('Isi berkas wajib diisi.', 400);
  if (!teksAman(rel)) return galat('Berkas ini bukan berkas teks yang bisa disunting.', 415);

  if (sumber.jenis === 'folder') {
    const full = pathAman(sumber.root, rel);
    if (!full) return galat('Path berkas tidak valid.', 400);
    try {
      const ada = await stat(full).then((i) => i.isFile()).catch(() => false);
      if (!ada) return galat('Berkas tidak ditemukan.', 404);
      await writeFile(full, content, 'utf8');
      return NextResponse.json({ ok: true, path: rel });
    } catch {
      return galat('Gagal menyimpan berkas situs Tiens.', 500);
    }
  }

  const relZip = relatifAman(rel);
  if (!relZip) return galat('Path berkas tidak valid.', 400);
  try {
    await tulisBerurutan(async () => {
      const { zip, peta } = await bukaZip(sumber.arsip);
      const key = peta.get(relZip);
      if (!key) throw new GalatBerkas('Berkas tidak ditemukan.');
      zip.file(key, content);
      const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
      // Tulis ke berkas sementara lalu ganti nama, agar zip tidak rusak bila gagal di tengah.
      const sementara = `${sumber.arsip}.tmp-${process.pid}-${Date.now()}`;
      try {
        await writeFile(sementara, buffer);
        await rename(sementara, sumber.arsip);
      } catch (e) {
        await rm(sementara, { force: true }).catch(() => {});
        throw e;
      }
    });
    return NextResponse.json({ ok: true, path: relZip });
  } catch (e) {
    if (e instanceof GalatBerkas) return galat(e.message, 404);
    return galat('Gagal menyimpan berkas situs Tiens ke arsip zip.', 500);
  }
}
