/**
 * Pembatas sederhana per-IP di dalam memori proses. Tujuannya bukan keamanan ketat — aplikasi ini
 * memang berjalan di perangkat sendiri — tapi mencegah satu tab (atau skrip iseng) menghabiskan
 * jatah kuota publik yang dipakai bersama per IP, plus membatasi ukuran riwayat yang masuk ke model.
 */
type Bucket = { n: number; reset: number };
const hits = new Map<string, Bucket>();
const MAX_KEYS = 4000;

export function rateLimit(req: Request, key: string, max: number, windowMs = 60_000, identity = ''): { ok: boolean; retryAfterSec: number } {
  const ip = identity || (req.headers.get('x-forwarded-for') || 'lokal').split(',')[0].trim() || 'lokal';
  const k = `${key}:${ip}`;
  const now = Date.now();
  if (hits.size > MAX_KEYS) hits.forEach((v, kk) => (v.reset < now ? hits.delete(kk) : undefined));
  const e = hits.get(k);
  if (!e || e.reset < now) {
    hits.set(k, { n: 1, reset: now + windowMs });
    return { ok: true, retryAfterSec: 0 };
  }
  e.n += 1;
  return e.n <= max ? { ok: true, retryAfterSec: 0 } : { ok: false, retryAfterSec: Math.max(1, Math.ceil((e.reset - now) / 1000)) };
}

/** Jawaban 429 seragam supaya panel bisa menampilkan hitungan mundur, bukan pesan kosong. */
export function tooMany(retryAfterSec: number): Response {
  return Response.json(
    { error: `Terlalu banyak permintaan dari perangkat ini. Tunggu ${retryAfterSec} detik.`, retryAfterMs: retryAfterSec * 1000 },
    { status: 429, headers: { 'Retry-After': String(retryAfterSec) } },
  );
}
