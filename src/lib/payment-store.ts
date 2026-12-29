/**
 * Riwayat transaksi pembayaran Pro di SQLite lokal (better-sqlite3).
 * Berkas default: data/payments.sqlite, bisa diganti lewat env PAYMENT_DB_FILE.
 */
import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { PaymentGateway, PaymentRecordStatus, DeliveryStatus, PaymentTransaction } from './payment';

interface TxRow {
  order_id: string;
  gateway: string;
  status: string;
  raw_status: string;
  amount: number;
  currency: string;
  customer_name: string;
  customer_email: string;
  payment_type: string;
  gateway_transaction_id: string;
  paid_at: number | null;
  created_at: number;
  updated_at: number;
  license_code: string;
  license_expires_at: string;
  license_subject: string;
  delivery_status: string;
  delivery_error: string;
  email_message_id: string;
  delivery_attempts: number;
  last_webhook_at: number;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS payment_transactions (
  order_id TEXT PRIMARY KEY,
  gateway TEXT NOT NULL,
  status TEXT NOT NULL,
  raw_status TEXT NOT NULL DEFAULT '',
  amount INTEGER NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'IDR',
  customer_name TEXT NOT NULL DEFAULT '',
  customer_email TEXT NOT NULL DEFAULT '',
  payment_type TEXT NOT NULL DEFAULT '',
  gateway_transaction_id TEXT NOT NULL DEFAULT '',
  paid_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  license_code TEXT NOT NULL DEFAULT '',
  license_expires_at TEXT NOT NULL DEFAULT '',
  license_subject TEXT NOT NULL DEFAULT '',
  delivery_status TEXT NOT NULL DEFAULT 'not_required',
  delivery_error TEXT NOT NULL DEFAULT '',
  email_message_id TEXT NOT NULL DEFAULT '',
  delivery_attempts INTEGER NOT NULL DEFAULT 0,
  last_webhook_at INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_payment_transactions_created ON payment_transactions(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payment_transactions_status ON payment_transactions(status);
`;

let db: Database.Database | null = null;
let openedFile = '';

export function paymentDbFile(): string {
  const configured = process.env.PAYMENT_DB_FILE?.trim();
  if (configured) return configured === ':memory:' ? configured : resolve(configured);
  return resolve(process.cwd(), 'data', 'payments.sqlite');
}

function getDb(): Database.Database {
  const file = paymentDbFile();
  if (db && openedFile === file) return db;
  if (db) {
    db.close();
    db = null;
  }
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  db = new Database(file);
  if (file !== ':memory:') db.pragma('journal_mode = WAL');
  db.pragma('busy_timeout = 3000');
  db.exec(SCHEMA);
  openedFile = file;
  return db;
}

/** Tutup koneksi database (dipakai tes atau saat penggantian berkas). */
export function closePaymentDb(): void {
  if (db) db.close();
  db = null;
  openedFile = '';
}

const INSERT_SQL = `
INSERT INTO payment_transactions (
  order_id, gateway, status, raw_status, amount, currency, customer_name, customer_email,
  payment_type, gateway_transaction_id, paid_at, created_at, updated_at,
  license_code, license_expires_at, license_subject, delivery_status, delivery_error,
  email_message_id, delivery_attempts, last_webhook_at
) VALUES (
  @orderId, @gateway, @status, @rawStatus, @amount, @currency, @customerName, @customerEmail,
  @paymentType, @gatewayTransactionId, @paidAt, @createdAt, @updatedAt,
  @licenseCode, @licenseExpiresAt, @licenseSubject, @deliveryStatus, @deliveryError,
  @emailMessageId, @deliveryAttempts, @lastWebhookAt
)
ON CONFLICT(order_id) DO UPDATE SET
  gateway = excluded.gateway,
  status = excluded.status,
  raw_status = excluded.raw_status,
  amount = excluded.amount,
  currency = excluded.currency,
  customer_name = excluded.customer_name,
  customer_email = excluded.customer_email,
  payment_type = excluded.payment_type,
  gateway_transaction_id = excluded.gateway_transaction_id,
  paid_at = excluded.paid_at,
  updated_at = excluded.updated_at,
  license_code = excluded.license_code,
  license_expires_at = excluded.license_expires_at,
  license_subject = excluded.license_subject,
  delivery_status = excluded.delivery_status,
  delivery_error = excluded.delivery_error,
  email_message_id = excluded.email_message_id,
  delivery_attempts = excluded.delivery_attempts,
  last_webhook_at = excluded.last_webhook_at
`;

function rowToTransaction(row: TxRow): PaymentTransaction {
  return {
    orderId: row.order_id,
    gateway: row.gateway as PaymentGateway,
    status: row.status as PaymentRecordStatus,
    rawStatus: row.raw_status,
    amount: row.amount,
    currency: row.currency,
    customerName: row.customer_name,
    customerEmail: row.customer_email,
    paymentType: row.payment_type,
    gatewayTransactionId: row.gateway_transaction_id,
    paidAt: row.paid_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    licenseCode: row.license_code,
    licenseExpiresAt: row.license_expires_at,
    licenseSubject: row.license_subject,
    deliveryStatus: row.delivery_status as DeliveryStatus,
    deliveryError: row.delivery_error,
    emailMessageId: row.email_message_id,
    deliveryAttempts: row.delivery_attempts,
    lastWebhookAt: row.last_webhook_at,
  };
}

export function getPaymentTransaction(orderId: string): PaymentTransaction | null {
  const row = getDb().prepare('SELECT * FROM payment_transactions WHERE order_id = ?').get(orderId) as TxRow | undefined;
  return row ? rowToTransaction(row) : null;
}

export function savePaymentTransaction(tx: PaymentTransaction): void {
  getDb().prepare(INSERT_SQL).run({
    orderId: tx.orderId,
    gateway: tx.gateway,
    status: tx.status,
    rawStatus: tx.rawStatus,
    amount: Math.max(0, Math.round(tx.amount)),
    currency: tx.currency || 'IDR',
    customerName: tx.customerName,
    customerEmail: tx.customerEmail,
    paymentType: tx.paymentType,
    gatewayTransactionId: tx.gatewayTransactionId,
    paidAt: tx.paidAt ?? null,
    createdAt: tx.createdAt,
    updatedAt: tx.updatedAt,
    licenseCode: tx.licenseCode,
    licenseExpiresAt: tx.licenseExpiresAt,
    licenseSubject: tx.licenseSubject,
    deliveryStatus: tx.deliveryStatus,
    deliveryError: tx.deliveryError,
    emailMessageId: tx.emailMessageId,
    deliveryAttempts: tx.deliveryAttempts,
    lastWebhookAt: tx.lastWebhookAt,
  });
}

export function listPaymentTransactions(limit = 50): PaymentTransaction[] {
  const safeLimit = Math.max(1, Math.min(200, Math.trunc(Number(limit)) || 50));
  const rows = getDb()
    .prepare('SELECT * FROM payment_transactions ORDER BY created_at DESC, updated_at DESC LIMIT ?')
    .all(safeLimit) as TxRow[];
  return rows.map(rowToTransaction);
}
