import { NextRequest } from 'next/server';
import { verifyLicenseCode } from '@/lib/license-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Verifikasi kode lisensi Pro. Kode tidak disimpan di server; status Pro disimpan di Pengaturan perangkat. */
export async function POST(req: NextRequest) {
  let body: { code?: unknown };
  try {
    body = (await req.json()) as { code?: unknown };
  } catch {
    return Response.json({ ok: false, error: 'Permintaan tidak valid.' }, { status: 400 });
  }
  const code = typeof body?.code === 'string' ? body.code : '';
  const hasil = verifyLicenseCode(code);
  if (!hasil.ok) return Response.json(hasil, { status: 400 });
  return Response.json(hasil);
}
