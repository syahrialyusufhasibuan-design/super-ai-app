import { NextResponse } from 'next/server';
import { readFile, stat } from 'node:fs/promises';
import { cekPathArsip } from '@/lib/arsip-path';

export const runtime = 'nodejs';

const MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  avif: 'image/avif',
  txt: 'text/plain; charset=utf-8',
  md: 'text/plain; charset=utf-8',
  markdown: 'text/plain; charset=utf-8',
  json: 'text/plain; charset=utf-8',
  csv: 'text/plain; charset=utf-8',
  log: 'text/plain; charset=utf-8',
  xml: 'text/plain; charset=utf-8',
  html: 'text/plain; charset=utf-8',
  htm: 'text/plain; charset=utf-8',
  css: 'text/plain; charset=utf-8',
  scss: 'text/plain; charset=utf-8',
  js: 'text/plain; charset=utf-8',
  mjs: 'text/plain; charset=utf-8',
  cjs: 'text/plain; charset=utf-8',
  jsx: 'text/plain; charset=utf-8',
  ts: 'text/plain; charset=utf-8',
  tsx: 'text/plain; charset=utf-8',
  yml: 'text/plain; charset=utf-8',
  yaml: 'text/plain; charset=utf-8',
  toml: 'text/plain; charset=utf-8',
  ini: 'text/plain; charset=utf-8',
  cfg: 'text/plain; charset=utf-8',
  conf: 'text/plain; charset=utf-8',
  sh: 'text/plain; charset=utf-8',
  bat: 'text/plain; charset=utf-8',
  ps1: 'text/plain; charset=utf-8',
  py: 'text/plain; charset=utf-8',
  c: 'text/plain; charset=utf-8',
  h: 'text/plain; charset=utf-8',
  cpp: 'text/plain; charset=utf-8',
  hpp: 'text/plain; charset=utf-8',
  java: 'text/plain; charset=utf-8',
  go: 'text/plain; charset=utf-8',
  rs: 'text/plain; charset=utf-8',
  rb: 'text/plain; charset=utf-8',
  php: 'text/plain; charset=utf-8',
  sql: 'text/plain; charset=utf-8',
  s: 'text/plain; charset=utf-8',
  asm: 'text/plain; charset=utf-8',
  pdf: 'application/pdf',
};

const BATAS_BYTE = 5 * 1024 * 1024;

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const folder = searchParams.get('folder') ?? '';
  const rel = searchParams.get('path') ?? '';

  const cek = cekPathArsip(folder, rel);
  if (!cek.ok) {
    return NextResponse.json({ error: cek.error }, { status: cek.status });
  }
  const { ext, penuh } = cek;
  const mime = MIME[ext];
  if (!mime) {
    return NextResponse.json({ error: 'Jenis berkas ini tidak dapat dipratinjau.' }, { status: 415 });
  }

  try {
    const info = await stat(penuh);
    if (!info.isFile()) {
      return NextResponse.json({ error: 'Berkas tidak ditemukan.' }, { status: 404 });
    }
    if (info.size > BATAS_BYTE) {
      return NextResponse.json({ error: 'Berkas terlalu besar untuk dipratinjau (maks 5 MB).' }, { status: 413 });
    }
    const data = await readFile(penuh);
    return new NextResponse(new Uint8Array(data), {
      headers: {
        'Content-Type': mime,
        'Content-Length': String(data.byteLength),
        'Content-Disposition': 'inline',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return NextResponse.json({ error: 'Berkas tidak ditemukan.' }, { status: 404 });
  }
}
