import { NextResponse } from 'next/server';
import { readFile, stat } from 'node:fs/promises';
import { bacaDocx, bacaXlsx } from '@/lib/arsip-dokumen';
import { cekPathArsip } from '@/lib/arsip-path';

export const runtime = 'nodejs';

const BATAS_BYTE = 25 * 1024 * 1024;

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const folder = searchParams.get('folder') ?? '';
  const rel = searchParams.get('path') ?? '';

  const cek = cekPathArsip(folder, rel);
  if (!cek.ok) {
    return NextResponse.json({ error: cek.error }, { status: cek.status });
  }
  const { ext, penuh } = cek;
  if (ext !== 'docx' && ext !== 'xlsx') {
    return NextResponse.json({ error: 'Jenis dokumen ini tidak dapat dipratinjau.' }, { status: 415 });
  }

  let data: Buffer;
  try {
    const info = await stat(penuh);
    if (!info.isFile()) {
      return NextResponse.json({ error: 'Berkas tidak ditemukan.' }, { status: 404 });
    }
    if (info.size > BATAS_BYTE) {
      return NextResponse.json({ error: 'Berkas terlalu besar untuk dipratinjau (maks 25 MB).' }, { status: 413 });
    }
    data = await readFile(penuh);
  } catch {
    return NextResponse.json({ error: 'Berkas tidak ditemukan.' }, { status: 404 });
  }

  try {
    const dokumen = ext === 'docx' ? await bacaDocx(data) : await bacaXlsx(data);
    return NextResponse.json({ dokumen }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'Dokumen tidak dapat dibaca.' }, { status: 422 });
  }
}
