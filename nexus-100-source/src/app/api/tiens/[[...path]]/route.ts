import { NextResponse } from 'next/server';
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import JSZip from 'jszip';
import { HTML_CADANGAN_TIENS, NAMA_HALAMAN_CADANGAN } from '@/lib/tiens-fallback';
import { NAMA_FOLDER, cariArsipSitus, pathAman, prefixPembungkus, relatifAman } from '@/lib/tiens-path';

function galatJson(pesan: string, status: number) {
  return NextResponse.json({ error: pesan }, { status });
}

type SumberSitus =
  | { jenis: 'folder'; root: string }
  | { jenis: 'arsip'; arsip: string; mtimeMs: number }
  | { jenis: 'cadangan' };

/**
 * Cari folder atau arsip situs Tiens mulai dari folder kerja aplikasi, lalu naik ke folder induk.
 * Folder selalu didahulukan. Bila tidak ada folder maupun arsip, rute memakai halaman cadangan
 * agar Studio Website Tiens tetap bekerja di salinan mandiri seperti nexus-100-source.
 */
async function cariSumberSitus(): Promise<SumberSitus | null> {
  let dir = path.resolve(process.cwd());
  for (let naik = 0; naik < 6; naik++) {
    const calonFolder = path.join(dir, NAMA_FOLDER);
    try {
      if ((await stat(calonFolder)).isDirectory()) return { jenis: 'folder', root: calonFolder };
    } catch { /* coba arsip di folder ini */ }
    // Terima arsip bernama asli (mis. "tiens-website 1.zip") tanpa mengganti namanya.
    const calonArsip = await cariArsipSitus(dir);
    if (calonArsip) {
      const info = await stat(calonArsip);
      return { jenis: 'arsip', arsip: calonArsip, mtimeMs: info.mtimeMs };
    }
    const induk = path.dirname(dir);
    if (induk === dir) break;
    dir = induk;
  }
  return null;
}

const MIME: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  htm: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'application/javascript; charset=utf-8',
  json: 'application/json; charset=utf-8',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  ico: 'image/x-icon',
  txt: 'text/plain; charset=utf-8',
  xml: 'application/xml; charset=utf-8',
  woff: 'font/woff',
  woff2: 'font/woff2',
  map: 'application/json; charset=utf-8',
  mp4: 'video/mp4',
  m4v: 'video/x-m4v',
  webm: 'video/webm',
  ogv: 'video/ogg',
  mov: 'video/quicktime',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  pdf: 'application/pdf',
};

function escapeHtml(teks: string): string {
  return teks.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
}

function getMime(filePath: string): string {
  const ext = filePath.split('.').pop()?.toLowerCase() || '';
  return MIME[ext] || 'application/octet-stream';
}

async function daftarHalaman(dir: string, prefix = ''): Promise<string[]> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const out: string[] = [];
  for (const entry of entries) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...(await daftarHalaman(path.join(dir, entry.name), rel)));
    else if (/\.html?$/i.test(entry.name)) out.push(rel);
  }
  return out;
}

type EntriArsip = Map<string, JSZip.JSZipObject>;
let cacheArsip: { arsip: string; mtimeMs: number; entri: EntriArsip } | null = null;

async function bukaArsip(sumber: Extract<SumberSitus, { jenis: 'arsip' }>): Promise<EntriArsip> {
  if (cacheArsip && cacheArsip.arsip === sumber.arsip && cacheArsip.mtimeMs === sumber.mtimeMs) {
    return cacheArsip.entri;
  }
  const zip = await JSZip.loadAsync(await readFile(sumber.arsip));
  const semua: { rel: string; obj: JSZip.JSZipObject }[] = [];
  zip.forEach((nama, obj) => {
    if (obj.dir) return;
    const rel = relatifAman(nama);
    if (rel) semua.push({ rel, obj });
  });
  const prefix = prefixPembungkus(semua.map((item) => item.rel));
  const entri: EntriArsip = new Map();
  for (const item of semua) {
    if (prefix) {
      if (!item.rel.startsWith(prefix)) continue;
      entri.set(item.rel.slice(prefix.length), item.obj);
    } else {
      entri.set(item.rel, item.obj);
    }
  }
  cacheArsip = { arsip: sumber.arsip, mtimeMs: sumber.mtimeMs, entri };
  return entri;
}

function kirimBerkas(data: Uint8Array | Buffer, filePath: string) {
  return new NextResponse(data as unknown as BodyInit, {
    headers: {
      'Content-Type': getMime(filePath),
      'Cache-Control': 'public, max-age=3600',
    },
  });
}

/** Next.js menolak URL relatif pada redirect. Host permintaan dipakai agar localhost dan 127.0.0.1 tidak tertukar. */
function alihkanKeIndex(req: Request, url: URL) {
  const host = req.headers.get('host');
  const dasar = host ? `${url.protocol}//${host}` : url.origin;
  return NextResponse.redirect(new URL(`/api/tiens/index.html${url.search}`, dasar), 307);
}

export async function GET(req: Request, ctx: { params: Promise<{ path?: string[] }> }) {
  const url = new URL(req.url);
  const params = await ctx.params;
  const segments = params.path || [];

  const sumber = (await cariSumberSitus()) ?? ({ jenis: 'cadangan' } as const);

  if (sumber.jenis === 'cadangan') {
    if (url.searchParams.get('list') === 'pages') {
      return NextResponse.json([NAMA_HALAMAN_CADANGAN]);
    }
    const filePath = segments.join('/') || NAMA_HALAMAN_CADANGAN;
    if (filePath !== NAMA_HALAMAN_CADANGAN) {
      return galatJson(`Berkas tidak ditemukan: ${filePath}`, 404);
    }
    return new NextResponse(HTML_CADANGAN_TIENS, {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Tiens-Sumber': 'cadangan',
      },
    });
  }

  if (sumber.jenis === 'folder') {
    const root = sumber.root;
    if (url.searchParams.get('list') === 'pages') {
      const pages = (await daftarHalaman(root)).sort((a, b) => a.localeCompare(b));
      return NextResponse.json(pages);
    }

    // Tanpa nama berkas, alihkan ke index.html agar CSS, JS, dan aset relatif
    // (mis. style.css, presentasi.js, assets/videos/…) dilayani dari /api/tiens/.
    if (segments.length === 0) {
      return alihkanKeIndex(req, url);
    }

    const filePath = segments.join('/');
    const target = pathAman(root, filePath);
    if (!target) {
      return galatJson('Alamat berkas tidak valid.', 400);
    }
    try {
      const info = await stat(target);
      if (info.isDirectory()) {
        // Daftar isi folder sederhana (seperti autoindex) agar Studio Situs dapat
        // membaca daftar aset di uploads/, assets/photos/, assets/videos/, icons/, docs/.
        // Tautan memakai path absolut supaya tetap benar dengan atau tanpa garis miring akhir.
        const awalan = url.pathname.endsWith('/') ? url.pathname : `${url.pathname}/`;
        const entries = await readdir(target, { withFileTypes: true });
        const butir = entries
          .filter((entry) => !entry.name.startsWith('.'))
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((entry) => {
            const nama = escapeHtml(entry.name) + (entry.isDirectory() ? '/' : '');
            const href = `${awalan}${encodeURIComponent(entry.name)}${entry.isDirectory() ? '/' : ''}`;
            return `<li><a href="${escapeHtml(href)}">${nama}</a></li>`;
          })
          .join('');
        const html = `<!doctype html><html><head><meta charset="utf-8"><title>Index of /${escapeHtml(filePath)}/</title></head><body><h1>Index of /${escapeHtml(filePath)}/</h1><ul>${butir}</ul></body></html>`;
        return new NextResponse(html, {
          headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
        });
      }
      if (!info.isFile()) {
        return galatJson(`Berkas tidak ditemukan: ${filePath}`, 404);
      }
      return kirimBerkas(await readFile(target), filePath);
    } catch {
      return galatJson(`Berkas tidak ditemukan: ${filePath}`, 404);
    }
  }

  let entri: EntriArsip;
  try {
    entri = await bukaArsip(sumber);
  } catch {
    return galatJson(`Arsip ${path.basename(sumber.arsip)} tidak dapat dibaca.`, 500);
  }

  if (url.searchParams.get('list') === 'pages') {
    const pages = [...entri.keys()]
      .filter((nama) => /\.html?$/i.test(nama))
      .sort((a, b) => a.localeCompare(b));
    return NextResponse.json(pages);
  }

  if (segments.length === 0) {
    return alihkanKeIndex(req, url);
  }

  const filePath = segments.join('/');
  const rel = relatifAman(filePath);
  if (!rel) {
    return galatJson('Alamat berkas tidak valid.', 400);
  }
  const obj = entri.get(rel);
  if (!obj) {
    return galatJson(`Berkas tidak ditemukan: ${filePath}`, 404);
  }
  try {
    return kirimBerkas(await obj.async('nodebuffer'), filePath);
  } catch {
    return galatJson(`Berkas tidak ditemukan: ${filePath}`, 404);
  }
}
