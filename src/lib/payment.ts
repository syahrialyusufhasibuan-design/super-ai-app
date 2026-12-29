/**
 * Webhook pembayaran Pro: verifikasi tanda tangan gateway, normalisasi notifikasi, dan
 * penerbitan kode lisensi otomatis dengan idempotensi per order.
 *
 * Modul ini murni (hanya node:crypto) supaya bisa diuji tanpa Next.js. Route webhook memakai
 * fungsi di sini lalu menyimpan riwayat ke SQLite dan mengirim email lewat penyedia yang diatur
 * lewat env. Tidak ada kode lisensi yang dikembalikan di respons webhook.
 */
import { createHash, timingSafeEqual } from 'node:crypto';

export type PaymentGateway = 'midtrans' | 'xendit';
export type PaymentStatus = 'paid' | 'pending' | 'failed' | 'expired' | 'refunded' | 'ignored';
export type PaymentRecordStatus = PaymentStatus | 'amount_mismatch';
export type DeliveryStatus = 'not_required' | 'pending' | 'sent' | 'failed';

export interface PaymentNotification {
  gateway: PaymentGateway;
  orderId: string;
  status: PaymentStatus;
  rawStatus: string;
  amount: number;
  currency: string;
  customerName: string;
  customerEmail: string;
  paidAt: number | null;
  paymentType: string;
  gatewayTransactionId: string;
}

export interface PaymentTransaction {
  orderId: string;
  gateway: PaymentGateway;
  status: PaymentRecordStatus;
  rawStatus: string;
  amount: number;
  currency: string;
  customerName: string;
  customerEmail: string;
  paymentType: string;
  gatewayTransactionId: string;
  paidAt: number | null;
  createdAt: number;
  updatedAt: number;
  licenseCode: string;
  licenseExpiresAt: string;
  licenseSubject: string;
  deliveryStatus: DeliveryStatus;
  deliveryError: string;
  emailMessageId: string;
  deliveryAttempts: number;
  lastWebhookAt: number;
}

export interface LicenseEmailInput {
  to: string;
  name: string;
  code: string;
  expiresAt: string;
  orderId: string;
  amount: number;
}

export interface LicenseEmailResult {
  ok: boolean;
  messageId?: string;
  error?: string;
}

export interface PaymentDeps {
  getTransaction(orderId: string): PaymentTransaction | null;
  saveTransaction(tx: PaymentTransaction): void;
  createLicense(input: { name: string; months: number }): { code: string; payload: { exp: string; sub: string } };
  sendLicenseEmail(input: LicenseEmailInput): Promise<LicenseEmailResult>;
  log?: (message: string) => void;
}

export type ParseWebhookResult =
  | { ok: true; notification: PaymentNotification }
  | { ok: false; error: string; httpStatus: number };

export interface WebhookParseOptions {
  midtransServerKey?: string;
  xenditCallbackToken?: string;
  callbackToken?: string | null;
}

export interface WebhookProcessResult {
  httpStatus: number;
  body: Record<string, unknown>;
}

const objectOf = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

const textOf = (value: unknown): string => {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
};

const cleanText = (value: unknown, max: number): string => textOf(value).replace(/\s+/g, ' ').slice(0, max);

export function isValidEmail(value: string): boolean {
  const email = value.trim();
  return email.length >= 5 && email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

function parseAmount(value: unknown): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 && value <= 1e12 ? Math.round(value) : 0;
  }
  if (typeof value !== 'string') return 0;
  // Gateway mengirim nominal seperti "25000.00" (Midtrans) atau "Rp25.000" (tampilan).
  let raw = value.trim().replace(/^rp\.?\s*/i, '').replace(/\s+/g, '').replace(/,/g, '');
  if (!raw) return 0;
  if (/^\d{1,3}(\.\d{3})+$/.test(raw)) raw = raw.replace(/\./g, '');
  if (!/^\d+(\.\d+)?$/.test(raw)) return 0;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 && n <= 1e12 ? Math.round(n) : 0;
}

function parseTime(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return value < 1e12 ? Math.round(value * 1000) : Math.round(value);
  }
  if (typeof value !== 'string' || !value.trim()) return null;
  const ms = new Date(value.trim()).getTime();
  return Number.isFinite(ms) && ms > 0 ? ms : null;
}

function constantEqual(a: string, b: string): boolean {
  const left = Buffer.from(a, 'utf8');
  const right = Buffer.from(b, 'utf8');
  return left.length === right.length && timingSafeEqual(left, right);
}

/** Tanda tangan notifikasi Midtrans: SHA512(order_id + status_code + gross_amount + serverKey). */
export function computeMidtransSignature(input: {
  orderId: string;
  statusCode: string;
  grossAmount: string;
  serverKey: string;
}): string {
  return createHash('sha512')
    .update(`${input.orderId}${input.statusCode}${input.grossAmount}${input.serverKey}`)
    .digest('hex');
}

export function verifyMidtransSignature(payload: Record<string, unknown>, serverKey: string): boolean {
  const key = serverKey.trim();
  const orderId = textOf(payload.order_id);
  const statusCode = textOf(payload.status_code);
  const grossAmount = textOf(payload.gross_amount);
  const signature = textOf(payload.signature_key).toLowerCase();
  if (!key || !orderId || !statusCode || !grossAmount || !/^[0-9a-f]{128}$/.test(signature)) return false;
  const expected = computeMidtransSignature({ orderId, statusCode, grossAmount, serverKey: key });
  return constantEqual(signature, expected);
}

/** Token callback Xendit dibandingkan dengan waktu konstan terhadap nilai di dashboard. */
export function verifyXenditToken(callbackToken: string, expectedToken: string): boolean {
  const token = callbackToken.trim();
  const expected = expectedToken.trim();
  if (!token || !expected) return false;
  return constantEqual(token, expected);
}

function midtransStatus(transactionStatus: string, fraudStatus: string): PaymentStatus {
  if (transactionStatus === 'settlement') return 'paid';
  if (transactionStatus === 'capture') {
    if (fraudStatus === 'challenge') return 'pending';
    if (fraudStatus === 'deny') return 'failed';
    return 'paid';
  }
  if (transactionStatus === 'pending') return 'pending';
  if (transactionStatus === 'deny' || transactionStatus === 'cancel' || transactionStatus === 'failure') return 'failed';
  if (transactionStatus === 'expire') return 'expired';
  if (transactionStatus === 'refund' || transactionStatus === 'partial_refund' || transactionStatus === 'chargeback') return 'refunded';
  return 'ignored';
}

function xenditStatus(raw: string): PaymentStatus {
  const status = raw.toUpperCase();
  if (status === 'PAID' || status === 'SETTLED' || status === 'SUCCEEDED') return 'paid';
  if (status === 'PENDING') return 'pending';
  if (status === 'FAILED') return 'failed';
  if (status === 'EXPIRED') return 'expired';
  if (status === 'REFUNDED' || status === 'REFUND') return 'refunded';
  return 'ignored';
}

function parseMidtrans(payload: Record<string, unknown>, serverKey: string): ParseWebhookResult {
  const key = serverKey.trim();
  if (!key) return { ok: false, error: 'MIDTRANS_SERVER_KEY belum diatur di server.', httpStatus: 503 };
  if (!verifyMidtransSignature(payload, key)) {
    return { ok: false, error: 'Tanda tangan notifikasi Midtrans tidak cocok.', httpStatus: 401 };
  }
  const orderId = cleanText(payload.order_id, 100);
  if (!orderId) return { ok: false, error: 'order_id wajib ada di notifikasi Midtrans.', httpStatus: 400 };
  const rawStatus = cleanText(payload.transaction_status, 40).toLowerCase();
  const fraud = cleanText(payload.fraud_status, 20).toLowerCase();
  const status = midtransStatus(rawStatus, fraud);
  if (status === 'paid' && parseAmount(payload.gross_amount) <= 0) {
    return { ok: false, error: 'Nominal gross_amount Midtrans tidak valid.', httpStatus: 400 };
  }
  const details = objectOf(payload.customer_details);
  const nameParts = [textOf(details.first_name), textOf(details.last_name)].filter(Boolean);
  const customerName = cleanText(nameParts.join(' ') || details.name || payload.customer_name, 80) || 'Pelanggan Pro';
  const customerEmail = cleanText(details.email ?? payload.customer_email ?? '', 254).toLowerCase();
  return {
    ok: true,
    notification: {
      gateway: 'midtrans',
      orderId,
      status,
      rawStatus: fraud && rawStatus === 'capture' ? `${rawStatus}/${fraud}` : rawStatus,
      amount: parseAmount(payload.gross_amount),
      currency: cleanText(payload.currency, 6).toUpperCase() || 'IDR',
      customerName,
      customerEmail,
      paidAt: parseTime(payload.settlement_time) ?? parseTime(payload.transaction_time),
      paymentType: cleanText(payload.payment_type, 40),
      gatewayTransactionId: cleanText(payload.transaction_id, 100),
    },
  };
}

function parseXendit(payload: Record<string, unknown>, expectedToken: string, callbackToken: string | null | undefined): ParseWebhookResult {
  const expected = expectedToken.trim();
  if (!expected) return { ok: false, error: 'XENDIT_CALLBACK_TOKEN belum diatur di server.', httpStatus: 503 };
  if (!verifyXenditToken(callbackToken || '', expected)) {
    return { ok: false, error: 'Token callback Xendit tidak cocok.', httpStatus: 401 };
  }
  const orderId = cleanText(payload.external_id ?? payload.reference_id ?? payload.id, 100);
  if (!orderId) return { ok: false, error: 'external_id atau id wajib ada di callback Xendit.', httpStatus: 400 };
  const rawStatus = cleanText(payload.status, 40).toUpperCase();
  const status = xenditStatus(rawStatus);
  const amount = parseAmount(payload.paid_amount ?? payload.amount ?? payload.captured_amount ?? payload.paid_amount_idr);
  if (status === 'paid' && amount <= 0) {
    return { ok: false, error: 'Nominal paid_amount Xendit tidak valid.', httpStatus: 400 };
  }
  const customer = objectOf(payload.customer);
  const payer = objectOf(payload.payer);
  const nameParts = [textOf(customer.given_names), textOf(customer.surname)].filter(Boolean);
  const customerName = cleanText(nameParts.join(' ') || customer.full_name || payer.name || payload.customer_name, 80) || 'Pelanggan Pro';
  const customerEmail = cleanText(customer.email ?? payload.payer_email ?? payer.email ?? payload.email, 254).toLowerCase();
  const method = [cleanText(payload.payment_method, 30), cleanText(payload.payment_channel, 30)].filter(Boolean).join(' / ');
  return {
    ok: true,
    notification: {
      gateway: 'xendit',
      orderId,
      status,
      rawStatus,
      amount,
      currency: cleanText(payload.currency, 6).toUpperCase() || 'IDR',
      customerName,
      customerEmail,
      paidAt: parseTime(payload.paid_at) ?? parseTime(payload.settled_at) ?? parseTime(payload.updated),
      paymentType: method.slice(0, 60),
      gatewayTransactionId: cleanText(payload.id ?? payload.payment_id ?? payload.invoice_id, 100),
    },
  };
}

/** Verifikasi tanda tangan/token lalu ubah payload gateway menjadi notifikasi seragam. */
export function parseGatewayNotification(
  gatewayInput: string,
  payload: unknown,
  options: WebhookParseOptions,
): ParseWebhookResult {
  const gateway = gatewayInput.trim().toLowerCase();
  if (gateway !== 'midtrans' && gateway !== 'xendit') {
    return { ok: false, error: 'Gateway pembayaran tidak dikenal. Gunakan midtrans atau xendit.', httpStatus: 404 };
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { ok: false, error: 'Payload notifikasi harus berupa objek JSON.', httpStatus: 400 };
  }
  const body = payload as Record<string, unknown>;
  return gateway === 'midtrans'
    ? parseMidtrans(body, options.midtransServerKey || '')
    : parseXendit(body, options.xenditCallbackToken || '', options.callbackToken);
}

async function deliverLicense(tx: PaymentTransaction, deps: PaymentDeps): Promise<PaymentTransaction> {
  const note = (message: string) => deps.log?.(message);
  if (!isValidEmail(tx.customerEmail)) {
    const reason = tx.customerEmail ? 'Email pembeli tidak valid.' : 'Email pembeli tidak ada di notifikasi gateway.';
    const next: PaymentTransaction = {
      ...tx,
      deliveryStatus: 'failed',
      deliveryError: reason,
      emailMessageId: '',
      deliveryAttempts: tx.deliveryAttempts + 1,
      updatedAt: Date.now(),
    };
    deps.saveTransaction(next);
    note(`Email lisensi ${tx.orderId} gagal: ${reason}`);
    return next;
  }
  let result: LicenseEmailResult;
  try {
    result = await deps.sendLicenseEmail({
      to: tx.customerEmail,
      name: tx.customerName || tx.licenseSubject || 'Pelanggan Pro',
      code: tx.licenseCode,
      expiresAt: tx.licenseExpiresAt,
      orderId: tx.orderId,
      amount: tx.amount,
    });
  } catch (e) {
    result = { ok: false, error: (e as Error).message || 'Pengiriman email gagal.' };
  }
  const next: PaymentTransaction = {
    ...tx,
    deliveryStatus: result.ok ? 'sent' : 'failed',
    deliveryError: result.ok ? '' : (result.error || 'Email gagal dikirim.').slice(0, 300),
    emailMessageId: result.ok ? (result.messageId || '').slice(0, 120) : '',
    deliveryAttempts: tx.deliveryAttempts + 1,
    updatedAt: Date.now(),
  };
  deps.saveTransaction(next);
  if (!result.ok) note(`Email lisensi ${tx.orderId} gagal: ${next.deliveryError}`);
  return next;
}

/**
 * Proses notifikasi yang sudah lolos verifikasi tanda tangan.
 *
 * - Order yang sama tidak pernah menerbitkan dua kode lisensi.
 * - Notifikasi pending/gagal/kedaluwarsa hanya dicatat di riwayat.
 * - Pembayaran dengan nominal di bawah harga Pro dicatat sebagai amount_mismatch dan tidak
 *   menerbitkan lisensi.
 * - Bila pengiriman email sebelumnya gagal, callback ulang dari gateway mencoba mengirim lagi
 *   dengan kode lisensi yang sama.
 */
export async function processPaymentNotification(
  notification: PaymentNotification,
  config: { expectedAmount: number; licenseMonths: number },
  deps: PaymentDeps,
): Promise<WebhookProcessResult> {
  const now = Date.now();
  const prev = deps.getTransaction(notification.orderId);
  const base: PaymentTransaction = {
    orderId: notification.orderId,
    gateway: notification.gateway,
    status: notification.status,
    rawStatus: notification.rawStatus,
    amount: notification.amount,
    currency: notification.currency,
    customerName: notification.customerName,
    customerEmail: notification.customerEmail,
    paymentType: notification.paymentType,
    gatewayTransactionId: notification.gatewayTransactionId,
    paidAt: notification.paidAt,
    createdAt: prev?.createdAt ?? now,
    updatedAt: now,
    licenseCode: prev?.licenseCode ?? '',
    licenseExpiresAt: prev?.licenseExpiresAt ?? '',
    licenseSubject: prev?.licenseSubject ?? '',
    deliveryStatus: prev?.deliveryStatus ?? 'not_required',
    deliveryError: prev?.deliveryError ?? '',
    emailMessageId: prev?.emailMessageId ?? '',
    deliveryAttempts: prev?.deliveryAttempts ?? 0,
    lastWebhookAt: now,
  };

  // Lisensi sudah pernah diterbitkan untuk order ini.
  if (prev?.licenseCode) {
    if (notification.status === 'refunded' && prev.status !== 'refunded') {
      const refunded: PaymentTransaction = { ...base, status: 'refunded', rawStatus: notification.rawStatus, updatedAt: now };
      deps.saveTransaction(refunded);
      deps.log?.(`Transaksi ${notification.orderId} tercatat refund; kode lisensi tetap tersimpan di riwayat.`);
      return { httpStatus: 200, body: { ok: true, processed: true, status: 'refunded', orderId: notification.orderId } };
    }
    if (notification.status === 'paid' && prev.status === 'paid') {
      if (prev.deliveryStatus === 'sent') {
        return {
          httpStatus: 200,
          body: { ok: true, processed: false, duplicate: true, status: 'paid', deliveryStatus: 'sent', orderId: prev.orderId },
        };
      }
      // Coba kirim ulang tanpa membuat kode baru (mis. email sempat gagal atau gateway mengulang callback).
      const retried = await deliverLicense({ ...prev, lastWebhookAt: now }, deps);
      return {
        httpStatus: 200,
        body: {
          ok: true,
          processed: false,
          duplicate: true,
          status: 'paid',
          deliveryStatus: retried.deliveryStatus,
          ...(retried.deliveryStatus !== 'sent' ? { deliveryError: retried.deliveryError } : {}),
          orderId: retried.orderId,
        },
      };
    }
    // Callback lama/terlambat (pending, failed, paid setelah refund) tidak menimpa status lisensi.
    return {
      httpStatus: 200,
      body: { ok: true, processed: false, duplicate: true, status: prev.status, orderId: prev.orderId },
    };
  }

  if (notification.status !== 'paid') {
    const saved: PaymentTransaction = {
      ...base,
      deliveryStatus: 'not_required',
      deliveryError: '',
      emailMessageId: '',
    };
    deps.saveTransaction(saved);
    return { httpStatus: 200, body: { ok: true, processed: false, status: notification.status, orderId: notification.orderId } };
  }

  if (config.expectedAmount > 0 && notification.amount < config.expectedAmount) {
    const mismatch: PaymentTransaction = {
      ...base,
      status: 'amount_mismatch',
      deliveryStatus: 'not_required',
      deliveryError: '',
      emailMessageId: '',
    };
    deps.saveTransaction(mismatch);
    deps.log?.(
      `Nominal ${notification.orderId} (${notification.amount}) kurang dari harga Pro (${config.expectedAmount}); lisensi tidak diterbitkan.`,
    );
    return {
      httpStatus: 200,
      body: {
        ok: true,
        processed: false,
        status: 'amount_mismatch',
        orderId: notification.orderId,
        reason: `Nominal pembayaran ${notification.amount} kurang dari harga Pro ${config.expectedAmount}.`,
      },
    };
  }

  const months = Math.max(1, Math.min(60, Math.floor(config.licenseMonths || 1)));
  const license = deps.createLicense({
    name: notification.customerName || notification.customerEmail || 'Pelanggan Pro',
    months,
  });
  const paid: PaymentTransaction = {
    ...base,
    status: 'paid',
    paidAt: notification.paidAt ?? now,
    licenseCode: license.code,
    licenseExpiresAt: license.payload.exp,
    licenseSubject: license.payload.sub,
    deliveryStatus: 'pending',
    deliveryError: '',
    emailMessageId: '',
    updatedAt: now,
  };
  // Simpan lisensi lebih dulu supaya callback ulang tidak pernah membuat kode kedua.
  deps.saveTransaction(paid);
  const delivered = await deliverLicense(paid, deps);
  return {
    httpStatus: 200,
    body: {
      ok: true,
      processed: true,
      status: 'paid',
      orderId: paid.orderId,
      expiresAt: paid.licenseExpiresAt,
      deliveryStatus: delivered.deliveryStatus,
      ...(delivered.deliveryStatus !== 'sent' ? { deliveryError: delivered.deliveryError } : {}),
    },
  };
}
