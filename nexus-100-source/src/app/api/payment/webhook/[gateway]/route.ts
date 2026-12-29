import { NextRequest } from 'next/server';
import { handlePaymentWebhook } from '@/lib/payment-service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_BODY_BYTES = 64 * 1024;

/**
 * Webhook pembayaran Pro.
 * Pasang URL berikut di dashboard gateway:
 *   Midtrans : https://<domain>/api/payment/webhook/midtrans
 *   Xendit   : https://<domain>/api/payment/webhook/xendit
 *
 * Midtrans diverifikasi lewat signature_key SHA512 di body; Xendit lewat header x-callback-token.
 * Respons tidak pernah memuat kode lisensi; kode dikirim ke email pembeli dan tercatat di riwayat.
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ gateway: string }> }) {
  const { gateway } = await ctx.params;
  const declared = Number(req.headers.get('content-length') || 0);
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    return Response.json({ ok: false, error: 'Payload webhook terlalu besar.' }, { status: 413 });
  }
  let raw: string;
  try {
    raw = await req.text();
  } catch {
    return Response.json({ ok: false, error: 'Body permintaan tidak bisa dibaca.' }, { status: 400 });
  }
  if (raw.length > MAX_BODY_BYTES) {
    return Response.json({ ok: false, error: 'Payload webhook terlalu besar.' }, { status: 413 });
  }
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return Response.json({ ok: false, error: 'Payload webhook bukan JSON yang valid.' }, { status: 400 });
  }
  try {
    const callbackToken = req.headers.get('x-callback-token') || req.headers.get('x-xendit-callback-token') || '';
    const result = await handlePaymentWebhook(gateway, payload, callbackToken);
    return Response.json(result.body, { status: result.httpStatus });
  } catch (e) {
    console.error('[pembayaran] webhook gagal diproses:', e);
    return Response.json({ ok: false, error: 'Webhook gagal diproses karena galat server.' }, { status: 500 });
  }
}
