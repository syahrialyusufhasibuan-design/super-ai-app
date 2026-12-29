import { NextResponse } from 'next/server';
import { cariIsiSemuaArsip } from '@/lib/arsip-cari';
import { galatJson, kunciAdminValid } from '@/lib/admin-key';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Pencarian isi lintas arsip untuk Panel Admin; wajib kunci admin yang valid. */
export async function GET(req: Request) {
  const izin = kunciAdminValid(req);
  if (!izin.ok) return galatJson(izin.error, izin.status);

  const url = new URL(req.url);
  const q = (url.searchParams.get('q') ?? '').trim();
  if (!q) {
    return NextResponse.json({ hasil: [], total: 0 }, { headers: { 'Cache-Control': 'no-store' } });
  }

  try {
    const hasil = await cariIsiSemuaArsip(q);
    return NextResponse.json({ hasil, total: hasil.length }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return galatJson('Pencarian gagal.', 500);
  }
}
