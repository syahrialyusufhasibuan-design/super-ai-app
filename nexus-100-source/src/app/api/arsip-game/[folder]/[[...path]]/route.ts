import { NextResponse } from 'next/server';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';

export const runtime = 'nodejs';

/** Hanya dua folder game yang boleh dimainkan di bingkai pratinjau. */
const FOLDER_GAME = new Set(['Gameku_Retro_SNES', 'tekken-3-recompiled-2-1']);

const MIME: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  htm: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'application/javascript; charset=utf-8',
  mjs: 'application/javascript; charset=utf-8',
  json: 'application/json; charset=utf-8',
  webmanifest: 'application/manifest+json; charset=utf-8',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  avif: 'image/avif',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  mp4: 'video/mp4',
  webm: 'video/webm',
  wasm: 'application/wasm',
  txt: 'text/plain; charset=utf-8',
  md: 'text/plain; charset=utf-8',
  map: 'application/json; charset=utf-8',
};

function galatJson(pesan: string, status: number) {
  return NextResponse.json({ error: pesan }, { status });
}

export async function GET(_req: Request, ctx: { params: Promise<{ folder: string; path?: string[] }> }) {
  const params = await ctx.params;
  const folder = params.folder ?? '';
  const segments = params.path ?? [];

  if (!FOLDER_GAME.has(folder)) {
    return galatJson('Folder game tidak dikenal.', 400);
  }
  if (segments.length === 0) {
    return galatJson('Berkas tidak ditemukan.', 404);
  }

  const rel = segments.join('/');
  if (rel.includes('\0') || rel.includes('\\')) {
    return galatJson('Alamat berkas tidak valid.', 400);
  }

  const akar = path.resolve(process.cwd(), folder);
  const target = path.resolve(akar, rel);
  if (!target.startsWith(akar + path.sep)) {
    return galatJson('Alamat berkas di luar folder game.', 400);
  }

  const ext = path.extname(target).slice(1).toLowerCase();
  const mime = MIME[ext];
  if (!mime) {
    return galatJson('Jenis berkas ini tidak dapat dimuat.', 415);
  }

  try {
    const info = await stat(target);
    if (!info.isFile()) {
      return galatJson('Berkas tidak ditemukan.', 404);
    }
    const data = await readFile(target);
    return new NextResponse(new Uint8Array(data), {
      headers: {
        'Content-Type': mime,
        'Content-Length': String(data.byteLength),
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return galatJson('Berkas tidak ditemukan.', 404);
  }
}
