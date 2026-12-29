/**
 * Layanan pembayaran Pro: sambungkan verifikasi webhook murni (payment.ts) dengan penyimpanan
 * riwayat SQLite, pembuat kode lisensi, dan pengiriman email.
 */
import { createLicenseCode } from '@/lib/license-server';
import {
  isValidEmail,
  parseGatewayNotification,
  processPaymentNotification,
  type PaymentTransaction,
  type WebhookProcessResult,
} from '@/lib/payment';
import { sendLicenseEmail } from '@/lib/payment-email';
import { getPaymentTransaction, listPaymentTransactions, savePaymentTransaction } from '@/lib/payment-store';

export interface PaymentConfig {
  expectedAmount: number;
  licenseMonths: number;
  midtransServerKey: string;
  xenditCallbackToken: string;
}

function envInt(name: string, fallback: number, min: number, max: number): number {
  const n = Number(process.env[name]);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(n)));
}

export function paymentConfig(): PaymentConfig {
  return {
    expectedAmount: envInt('PRO_PRICE_IDR', 25_000, 1000, 100_000_000),
    licenseMonths: envInt('PRO_MONTHS', 1, 1, 60),
    midtransServerKey: process.env.MIDTRANS_SERVER_KEY?.trim() || '',
    xenditCallbackToken: process.env.XENDIT_CALLBACK_TOKEN?.trim() || '',
  };
}

export async function handlePaymentWebhook(
  gateway: string,
  payload: unknown,
  callbackToken: string | null,
): Promise<WebhookProcessResult> {
  const config = paymentConfig();
  const parsed = parseGatewayNotification(gateway, payload, {
    midtransServerKey: config.midtransServerKey,
    xenditCallbackToken: config.xenditCallbackToken,
    callbackToken,
  });
  if (!parsed.ok) {
    return { httpStatus: parsed.httpStatus, body: { ok: false, error: parsed.error } };
  }
  return processPaymentNotification(
    parsed.notification,
    { expectedAmount: config.expectedAmount, licenseMonths: config.licenseMonths },
    {
      getTransaction: getPaymentTransaction,
      saveTransaction: savePaymentTransaction,
      createLicense: (input) => createLicenseCode(input),
      sendLicenseEmail: (input) => sendLicenseEmail(input),
      log: (message) => console.warn(`[pembayaran] ${message}`),
    },
  );
}

export function listTransactions(limit = 50): PaymentTransaction[] {
  return listPaymentTransactions(limit);
}

export function getTransaction(orderId: string): PaymentTransaction | null {
  return getPaymentTransaction(orderId);
}

export async function resendLicenseForOrder(
  orderId: string,
  overrideEmail?: string,
): Promise<{ httpStatus: number; body: Record<string, unknown> }> {
  const id = orderId.trim();
  if (!id) return { httpStatus: 400, body: { ok: false, error: 'orderId wajib diisi.' } };
  const tx = getPaymentTransaction(id);
  if (!tx) return { httpStatus: 404, body: { ok: false, error: `Transaksi ${id} tidak ditemukan.` } };
  if (!tx.licenseCode) {
    return { httpStatus: 409, body: { ok: false, error: `Transaksi ${id} belum menerbitkan kode lisensi (status ${tx.status}).` } };
  }
  const email = (overrideEmail?.trim() || tx.customerEmail).toLowerCase();
  if (!isValidEmail(email)) {
    return { httpStatus: 400, body: { ok: false, error: 'Email tujuan tidak valid. Sertakan email pembeli di body permintaan.' } };
  }
  const result = await sendLicenseEmail({
    to: email,
    name: tx.customerName || tx.licenseSubject || 'Pelanggan Pro',
    code: tx.licenseCode,
    expiresAt: tx.licenseExpiresAt,
    orderId: tx.orderId,
    amount: tx.amount,
  });
  const now = Date.now();
  const next: PaymentTransaction = {
    ...tx,
    customerEmail: tx.customerEmail || email,
    deliveryStatus: result.ok ? 'sent' : 'failed',
    deliveryError: result.ok ? '' : (result.error || 'Email gagal dikirim.').slice(0, 300),
    emailMessageId: result.ok ? (result.messageId || '').slice(0, 120) : '',
    deliveryAttempts: tx.deliveryAttempts + 1,
    updatedAt: now,
  };
  savePaymentTransaction(next);
  return {
    httpStatus: result.ok ? 200 : 502,
    body: {
      ok: result.ok,
      orderId: tx.orderId,
      sentTo: email,
      deliveryStatus: next.deliveryStatus,
      ...(result.ok ? { messageId: result.messageId || '' } : { error: next.deliveryError }),
    },
  };
}
