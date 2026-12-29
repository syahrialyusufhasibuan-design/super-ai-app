import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Lisensi Pro SuperAI Studio (khusus server / skrip admin, memakai node:crypto).
 * Format kode: SAI1.<payload base64url>.<tanda tangan HMAC-SHA256 base64url>
 * Rahasia diambil dari env PRO_LICENSE_SECRET. Ganti nilai bawaan sebelum produksi.
 */
export interface LicensePayload {
  v: 1;
  sub: string;
  plan: 'pro';
  exp: string;
  iat: string;
}

export type HasilVerifikasiLisensi =
  | { ok: true; payload: LicensePayload }
  | { ok: false; error: string };

const SECRET_BAWAAN = 'superai-pro-dev-secret-ganti-di-produksi';
const POLA_TANGGAL = /^\d{4}-\d{2}-\d{2}$/;

function rahasia(): string {
  return process.env.PRO_LICENSE_SECRET || SECRET_BAWAAN;
}

function tandaTangan(body: string): string {
  return createHmac('sha256', rahasia()).update(body).digest('base64url');
}

function tanggalValid(nilai: string): boolean {
  if (!POLA_TANGGAL.test(nilai)) return false;
  const d = new Date(`${nilai}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === nilai;
}

/** Buat kode lisensi Pro untuk seorang pelanggan. Dipakai skrip admin setelah pembayaran diterima. */
export function createLicenseCode(input: { name: string; months?: number; expiresAt?: string; now?: Date }): {
  code: string;
  payload: LicensePayload;
} {
  const now = input.now ?? new Date();
  let exp: string;
  if (input.expiresAt) {
    if (!tanggalValid(input.expiresAt)) throw new Error('Tanggal kedaluwarsa harus berformat YYYY-MM-DD.');
    exp = input.expiresAt;
  } else {
    const bulan = Math.max(1, Math.min(60, Math.floor(input.months ?? 1)));
    const d = new Date(now.getTime());
    d.setUTCMonth(d.getUTCMonth() + bulan);
    exp = d.toISOString().slice(0, 10);
  }
  if (new Date(`${exp}T23:59:59Z`).getTime() < now.getTime()) throw new Error('Tanggal kedaluwarsa sudah lewat.');
  const sub = input.name.trim().replace(/\s+/g, ' ').slice(0, 80) || 'Pelanggan Pro';
  const payload: LicensePayload = { v: 1, sub, plan: 'pro', exp, iat: now.toISOString().slice(0, 10) };
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  return { code: `SAI1.${body}.${tandaTangan(body)}`, payload };
}

/** Periksa format, tanda tangan, dan masa berlaku kode lisensi. */
export function verifyLicenseCode(codeInput: string, now = new Date()): HasilVerifikasiLisensi {
  const code = typeof codeInput === 'string' ? codeInput.trim() : '';
  if (!code) return { ok: false, error: 'Tempel kode lisensi lebih dulu.' };
  const parts = code.split('.');
  if (parts.length !== 3 || parts[0] !== 'SAI1') {
    return { ok: false, error: 'Format kode lisensi tidak dikenal. Kode Pro yang sah dimulai dengan SAI1.' };
  }
  const [, body, sig] = parts;
  if (!body || !sig) return { ok: false, error: 'Kode lisensi tidak lengkap.' };
  const harap = tandaTangan(body);
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(harap, 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { ok: false, error: 'Tanda tangan lisensi tidak cocok. Periksa kembali kode dari penjual.' };
  }
  let data: unknown;
  try {
    data = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return { ok: false, error: 'Isi lisensi rusak dan tidak bisa dibaca.' };
  }
  const p = data as Partial<LicensePayload> | null;
  if (!p || p.v !== 1 || p.plan !== 'pro' || typeof p.sub !== 'string' || !p.sub.trim() || typeof p.exp !== 'string' || !tanggalValid(p.exp)) {
    return { ok: false, error: 'Isi lisensi tidak sah.' };
  }
  if (new Date(`${p.exp}T23:59:59Z`).getTime() < now.getTime()) {
    return { ok: false, error: `Lisensi ini sudah kedaluwarsa pada ${p.exp}.` };
  }
  return {
    ok: true,
    payload: { v: 1, sub: p.sub.trim().slice(0, 80), plan: 'pro', exp: p.exp, iat: typeof p.iat === 'string' ? p.iat : '' },
  };
}
