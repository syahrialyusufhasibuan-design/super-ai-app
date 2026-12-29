import { NextResponse } from 'next/server';
import { timingSafeEqual } from 'node:crypto';

export type HasilIzinAdmin = { ok: true } | { ok: false; status: number; error: string };

/** Periksa header x-tiens-admin-key terhadap TIENS_ADMIN_KEY dengan perbandingan waktu-tetap. */
export function kunciAdminValid(req: Request): HasilIzinAdmin {
  const diberikan = (req.headers.get('x-tiens-admin-key') || '').trim();
  const server = (process.env.TIENS_ADMIN_KEY || '').trim();
  if (!server) return { ok: false, status: 403, error: 'Kunci admin belum diatur di server (TIENS_ADMIN_KEY).' };
  if (!diberikan) return { ok: false, status: 403, error: 'Kunci admin wajib diisi.' };
  const a = Buffer.from(diberikan);
  const b = Buffer.from(server);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { ok: false, status: 403, error: 'Kunci admin tidak valid.' };
  }
  return { ok: true };
}

export function galatJson(pesan: string, status: number) {
  return NextResponse.json({ error: pesan }, { status });
}
