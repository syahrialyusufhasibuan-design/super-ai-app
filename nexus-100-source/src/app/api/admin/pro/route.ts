import { NextResponse } from 'next/server';
import { galatJson, kunciAdminValid } from '@/lib/admin-key';
import { createLicenseCode } from '@/lib/license-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Terbitkan lisensi Pro untuk pemilik aplikasi.
 * Hanya kunci admin server (TIENS_ADMIN_KEY) yang boleh memanggil rute ini.
 * Kode dikembalikan ke perangkat pemilik dan tidak disimpan di server.
 */
export async function POST(req: Request) {
  const izin = kunciAdminValid(req);
  if (!izin.ok) return galatJson(izin.error, izin.status);

  let name = 'Pemilik SuperAI Studio';
  let months = 120;
  try {
    const body = (await req.json()) as { name?: unknown; months?: unknown };
    if (typeof body?.name === 'string' && body.name.trim()) name = body.name.trim().slice(0, 80);
    if (typeof body?.months === 'number' && Number.isFinite(body.months)) {
      months = Math.max(1, Math.min(120, Math.floor(body.months)));
    }
  } catch {
    // Badan kosong tetap sah: nama dan masa berlaku memakai nilai pemilik.
  }

  try {
    const { code, payload } = createLicenseCode({ name, months });
    return NextResponse.json(
      { ok: true, code, payload },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (e) {
    return galatJson(e instanceof Error ? e.message : 'Lisensi Pro pemilik gagal dibuat.', 500);
  }
}
