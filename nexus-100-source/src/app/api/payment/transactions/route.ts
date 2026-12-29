import { timingSafeEqual } from 'node:crypto';
import { NextRequest } from 'next/server';
import { listTransactions, resendLicenseForOrder } from '@/lib/payment-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function givenAdminKey(req: NextRequest): string {
  const auth = req.headers.get('authorization') || '';
  if (/^Bearer\s+/i.test(auth)) return auth.replace(/^Bearer\s+/i, '').trim();
  return (req.headers.get('x-admin-key') || '').trim();
}

function checkAdmin(req: NextRequest): { ok: boolean; configured: boolean } {
  const expected = process.env.PAYMENT_ADMIN_KEY?.trim() || '';
  const given = givenAdminKey(req);
  if (!expected) return { ok: false, configured: false };
  if (!given) return { ok: false, configured: true };
  const a = Buffer.from(given, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return { ok: a.length === b.length && timingSafeEqual(a, b), configured: true };
}

function unauthorized(configured: boolean): Response {
  if (!configured) {
    return Response.json(
      { ok: false, error: 'PAYMENT_ADMIN_KEY belum diatur di server. Atur kunci admin untuk membuka riwayat transaksi.' },
      { status: 503 },
    );
  }
  return Response.json({ ok: false, error: 'Kunci admin tidak valid. Gunakan header Authorization: Bearer <PAYMENT_ADMIN_KEY>.' }, { status: 401 });
}

/**
 * Riwayat transaksi pembayaran Pro (khusus admin server).
 * GET  /api/payment/transactions?limit=50       → daftar transaksi terbaru
 * POST /api/payment/transactions {orderId,email?} → kirim ulang email lisensi
 * Header: Authorization: Bearer <PAYMENT_ADMIN_KEY> atau x-admin-key.
 */
export async function GET(req: NextRequest) {
  const admin = checkAdmin(req);
  if (!admin.ok) return unauthorized(admin.configured);
  try {
    const limit = Number(new URL(req.url).searchParams.get('limit') || 50);
    const transactions = listTransactions(Number.isFinite(limit) ? limit : 50);
    return Response.json({ ok: true, count: transactions.length, transactions });
  } catch (e) {
    console.error('[pembayaran] gagal membaca riwayat:', e);
    return Response.json({ ok: false, error: 'Riwayat transaksi gagal dibaca.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const admin = checkAdmin(req);
  if (!admin.ok) return unauthorized(admin.configured);
  let body: { orderId?: unknown; email?: unknown };
  try {
    body = (await req.json()) as { orderId?: unknown; email?: unknown };
  } catch {
    return Response.json({ ok: false, error: 'Permintaan tidak valid.' }, { status: 400 });
  }
  const orderId = typeof body?.orderId === 'string' ? body.orderId.trim() : '';
  const email = typeof body?.email === 'string' ? body.email.trim() : '';
  if (!orderId) return Response.json({ ok: false, error: 'orderId wajib diisi.' }, { status: 400 });
  try {
    const result = await resendLicenseForOrder(orderId, email || undefined);
    return Response.json(result.body, { status: result.httpStatus });
  } catch (e) {
    console.error('[pembayaran] gagal mengirim ulang lisensi:', e);
    return Response.json({ ok: false, error: 'Email lisensi gagal dikirim ulang.' }, { status: 500 });
  }
}
