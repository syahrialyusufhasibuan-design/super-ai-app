import { NextResponse } from 'next/server';
import { cariIsiArsip } from '@/lib/arsip-cari';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const semua = searchParams.get('semua') ?? searchParams.get('all') ?? searchParams.get('lintas');
  const folderParam = searchParams.get('folder') ?? searchParams.get('id') ?? '';
  const folder = semua || folderParam.toLowerCase() === 'semua' || folderParam.toLowerCase() === 'all' || folderParam.toLowerCase() === 'lintas'
    ? 'semua'
    : folderParam;
  const q = searchParams.get('q') ?? searchParams.get('query') ?? searchParams.get('kata') ?? searchParams.get('cari') ?? '';

  if (!folder) {
    return NextResponse.json({ error: 'Folder arsip tidak diketahui.' }, { status: 400 });
  }
  if (!q.trim()) {
    return NextResponse.json({ hasil: [], results: [], pencarian: [], matches: [], items: [] }, { headers: { 'Cache-Control': 'no-store' } });
  }

  try {
    const hasil = await cariIsiArsip(folder, q);
    return NextResponse.json(
      { hasil, results: hasil, pencarian: hasil, matches: hasil, items: hasil, total: hasil.length },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch {
    return NextResponse.json({ error: 'Pencarian gagal.' }, { status: 500 });
  }
}
