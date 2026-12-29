import { QuotaError } from './gate';

export { QuotaError, cacheGet, cacheSet, retryAfterMs, gateStatus } from './gate';

export function describeError(e: unknown): string {
  if (e instanceof QuotaError) return e.message;
  if (e instanceof Error) {
    if (/abort/i.test(e.name) || e.name === 'AbortError') return 'Waktu permintaan habis atau dibatalkan.';
    const hint = hintFor(e.message);
    return hint ? `${e.message} — ${hint}` : e.message;
  }
  const text = String(e);
  const hint = hintFor(text);
  return hint ? `${text} — ${hint}` : text;
}

/** Kunci BYOK yang salah adalah penyebab paling sering pengguna baru menyerah: beri tahu jalan keluarnya. */
function hintFor(msg: string): string {
  if (/\b401\b|unauthorized|invalid api key/i.test(msg)) return 'kunci API penyedia itu tidak valid — periksa di Pengaturan.';
  if (/\b402\b|credit|insufficient|payment required/i.test(msg)) return 'kredit/tagihan penyedia itu habis — pilih penyedia gratis atau model :free.';
  if (/\b404\b|not found|does not exist/i.test(msg)) return 'nama model tidak dikenal — pilih model lain di Pengaturan.';
  if (/content policy|safety/i.test(msg)) return 'model menolak topiknya — ubah susunan kalimatnya.';
  return '';
}

export type HistoryRole = 'user' | 'assistant' | 'system';

/**
 * Riwayat dari browser dibatasi sebelum masuk ke model: hanya peran yang dikenal, isi diringkas
 * ke batas aman, dan pesan terlama dibuang lebih dulu. Jumlah pesan sengaja longgar — yang dijaga
 * adalah total karakter, supaya konteks tidak melebihi jendela model gratis (balasan 400).
 */
export function cleanHistory(
  raw: unknown,
  max = 200,
  perMessage = 12_000,
  totalChars = 120_000,
): { role: HistoryRole; content: string }[] {
  if (!Array.isArray(raw)) return [];
  const out: { role: HistoryRole; content: string }[] = [];
  for (const m of raw as { role?: unknown; content?: unknown }[]) {
    const role = m?.role;
    if (role !== 'user' && role !== 'assistant' && role !== 'system') continue;
    if (typeof m.content !== 'string' || !m.content.trim()) continue;
    out.push({ role, content: m.content.slice(0, perMessage) });
  }
  const ekor = out.slice(-max);
  let mulai = 0;
  let terisi = 0;
  for (let i = ekor.length - 1; i >= 0; i--) {
    terisi += ekor[i].content.length;
    if (terisi > totalChars) {
      mulai = i + 1;
      break;
    }
  }
  // Pesan terakhir jangan pernah ikut terbuang: riwayat tanpa pertanyaan hanya memancing jawaban kosong.
  if (mulai >= ekor.length) {
    const last = ekor[ekor.length - 1];
    return [{ role: last.role, content: last.content.slice(0, totalChars) }];
  }
  return ekor.slice(mulai);
}

/**
 * Membaca badan JSON untuk semua route. Badan rusak atau kosong harus dijawab 400 beralasan:
 * `req.json()` yang dibiarkan melepas akan menjadi HTTP 500 tanpa pesan sehingga pengguna
 * (dan penguji otomatis) tidak tahu apa yang salah.
 */
export async function bodyJson<T>(req: Request, maxBytes?: number): Promise<{ ok: true; data: T } | { ok: false; message: string; status?: 413 }> {
  let raw: string;
  try {
    if (maxBytes === undefined) {
      raw = await req.text();
    } else {
      const declared = Number(req.headers.get('content-length'));
      if (Number.isFinite(declared) && declared > maxBytes) return { ok: false, status: 413, message: `Badan permintaan melebihi ${Math.round(maxBytes / 1024)} KB.` };
      if (!req.body) return { ok: false, message: 'Badan permintaan kosong.' };
      const reader = req.body.getReader();
      const decoder = new TextDecoder();
      let byte = 0;
      raw = '';
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        byte += value.byteLength;
        if (byte > maxBytes) {
          await reader.cancel().catch(() => undefined);
          return { ok: false, status: 413, message: `Badan permintaan melebihi ${Math.round(maxBytes / 1024)} KB.` };
        }
        raw += decoder.decode(value, { stream: true });
      }
      raw += decoder.decode();
    }
  } catch (e) {
    return { ok: false, message: `Permintaan gagal dibaca: ${describeError(e)}` };
  }
  if (!raw.trim()) return { ok: false, message: 'Badan permintaan kosong.' };
  try {
    const data = JSON.parse(raw);
    if (data === null || typeof data !== 'object' || Array.isArray(data)) return { ok: false, message: 'Badan permintaan harus berupa objek JSON.' };
    return { ok: true, data: data as T };
  } catch {
    return { ok: false, message: 'Badan permintaan bukan JSON yang sah.' };
  }
}

/** Memakai penyedia lain bila yang terpilih gagal sebelum satu karakter pun terkirim. */
export async function* withFallback<T>(runs: (() => AsyncGenerator<T>)[]): AsyncGenerator<T> {
  let lastError: unknown;
  for (const make of runs) {
    try {
      const it = make();
      let yielded = false;
      while (true) {
        const { value, done } = await it.next();
        if (done) break;
        yielded = true;
        yield value;
      }
      if (yielded) return;
    } catch (e) {
      lastError = e;
      if (e instanceof QuotaError) throw e;
    }
  }
  if (lastError) throw lastError;
}
