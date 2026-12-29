/**
 * Antrean kuota untuk penyedia gratis yang membatasi permintaan per IP.
 * Reservasi bersifat serial sehingga permintaan paralel mendapat jatah waktu berbeda.
 * Jendela di bawah hanya batas awal yang longgar: setiap 429/402 dari penyedia dimundurkan
 * sendiri lewat markCall, jadi angka statis tidak perlu dibuat ketat di atas kebutuhan.
 * Pollinations text ±1 balasan/45 detik, gambar ±1/45 detik, OVH 2 perm./menit, LLM7 longgar.
 * `sdxl` adalah mesin gambar cadangan (OVH, tanpa kunci): empat permintaan beruntun terverifikasi
 * tanpa 429, jadi jendel 9 detik hanya rem sentuh agar studio tidak membanjiri endpoint publik.
 */
export const WINDOW_MS = 45_000;
const WINDOWS: Record<string, number> = { text: 46_000, image: 46_000, audio: 46_000, ovh: 31_000, llm7: 4_000, stt: 21_000, sdxl: 9_000 };
const windowFor = (kind: string) => WINDOWS[kind] ?? WINDOW_MS;
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const CACHE_MAX = 500;

const nextFree = new Map<string, number>();
const cache = new Map<string, { ts: number; value: string }>();

export class QuotaError extends Error {
  retryAfterMs: number;
  constructor(retryAfterMs: number) {
    super(`Kuota gratis sedang mengantre: ${Math.ceil(retryAfterMs / 1000)} detik lagi.`);
    this.name = 'QuotaError';
    this.retryAfterMs = retryAfterMs;
  }
}

export function retryAfterMs(kind = 'text'): number {
  return Math.max(0, (nextFree.get(kind) ?? 0) - Date.now());
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Mengambil jatah berikutnya; melempar QuotaError bila tungguannya melebihi batas sabar pengguna. */
export async function reserveSlot(kind: string, maxWaitMs: number): Promise<number> {
  const now = Date.now();
  const start = Math.max(now, nextFree.get(kind) ?? now);
  const waitMs = start - now;
  if (waitMs > maxWaitMs) throw new QuotaError(waitMs);
  nextFree.set(kind, start + windowFor(kind));
  if (waitMs > 0) await sleep(waitMs);
  return waitMs;
}

/** Menandai jatah berikutnya. `ms` dipakai saat penyedia menyebutkan tunggu sendiri yang lebih panjang. */
export function markCall(kind = 'text', ms = windowFor(kind)): void {
  nextFree.set(kind, Math.max(nextFree.get(kind) ?? 0, Date.now() + ms));
}

function cacheKey(bucket: string, payload: unknown): string {
  return `${bucket}:${JSON.stringify(payload)}`;
}

export function cacheGet(bucket: string, payload: unknown): string | undefined {
  const key = cacheKey(bucket, payload);
  const hit = cache.get(key);
  if (!hit) return undefined;
  if (Date.now() - hit.ts > CACHE_TTL_MS) {
    cache.delete(key);
    return undefined;
  }
  return hit.value;
}

export function cacheSet(bucket: string, payload: unknown, value: string): void {
  if (cache.size >= CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(cacheKey(bucket, payload), { ts: Date.now(), value });
}

/**
 * Taksiran permintaan per menit yang bisa diberikan rotasi mesin tanpa kunci: jumlah dari
 * 60000/jendela tiap mesin. Angkanya berasal dari jendela antrean kita sendiri (yang sudah
 * dikoreksi setiap kali penyedia membalas 429/402), jadi ia membaik seiring pemakaian —
 * bukan janji penyedia.
 */
export function lajuGabungan(kinds: string[]): number {
  const per = kinds.reduce((total, k) => total + 60_000 / windowFor(k), 0);
  return Math.round(per);
}

export function gateStatus() {  return {
    windowMs: WINDOW_MS,
    text: retryAfterMs('text'),
    image: retryAfterMs('image'),
    audio: retryAfterMs('audio'),
    ovh: retryAfterMs('ovh'),
    llm7: retryAfterMs('llm7'),
    stt: retryAfterMs('stt'),
    sdxl: retryAfterMs('sdxl'),
    cached: cache.size,
  };
}
