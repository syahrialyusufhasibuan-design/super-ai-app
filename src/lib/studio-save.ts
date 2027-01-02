/** Simpan/muat hasil dan input terakhir tiap studio di localStorage supaya reload mengembalikan kondisi penuh. */
import { laporkanGagalSimpan } from './store';
import { getScopeAttachments } from './bus-attachments';

const STORE = 'superai.studio-results.v1';
const INPUT_STORE = 'superai.studio-inputs.v1';
const HISTORY_STORE = 'superai.studio-results.history.v1';
export const PRESET_MAX_BYTES = 256 * 1024;
export const MAX_VERSIONS_PER_STUDIO = 10;
export const MAX_VERSION_BYTES = 250_000;
export const MAX_HISTORY_BYTES = 1_500_000;

/** Satu versi hasil studio yang pernah tersimpan (sebelum ditimpa). */
export interface StudioVersion {
  at: number;
  data: string;
}

export interface StudioResult {
  /** tab/key studio, mis. 'klipper' */
  studio: string;
  /** JSON string hasil (bisa berupa teks, array, objek, dst.) */
  data: string;
  /** waktu penyimpanan (ms) */
  at: number;
}

interface StudioInputs {
  studio: string;
  values: Record<string, string>;
  at: number;
}

function readStore(): StudioResult[] {
  try {
    const raw = localStorage.getItem(STORE);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function writeStore(list: StudioResult[]): void {
  try {
    localStorage.setItem(STORE, JSON.stringify(list));
  } catch (e) {
    laporkanGagalSimpan('Hasil studio', e);
  }
}

/** Beri tahu UI (bilah riwayat versi) bahwa hasil studio berubah. */
function beritahuHasil(studio: string): void {
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent('superai:studio-result', { detail: { studio } }));
    }
  } catch {
    /* abaikan */
  }
}

function readHistory(): Record<string, StudioVersion[]> {
  try {
    const raw = localStorage.getItem(HISTORY_STORE);
    if (!raw) return {};
    const data = JSON.parse(raw) as unknown;
    if (!data || typeof data !== 'object' || Array.isArray(data)) return {};
    const out: Record<string, StudioVersion[]> = {};
    for (const [studio, list] of Object.entries(data as Record<string, unknown>)) {
      if (!Array.isArray(list)) continue;
      const clean = list
        .filter((v): v is StudioVersion => Boolean(v) && typeof v.data === 'string' && typeof v.at === 'number')
        .slice(0, MAX_VERSIONS_PER_STUDIO);
      if (clean.length) out[studio] = clean;
    }
    return out;
  } catch {
    return {};
  }
}

/** Tulis riwayat; buang versi tertua lintas studio bila melebihi batas ukuran. */
function writeHistory(map: Record<string, StudioVersion[]>): void {
  const clean: Record<string, StudioVersion[]> = {};
  for (const [studio, list] of Object.entries(map)) {
    const seen = new Set<string>();
    const keep = list
      .filter((v) => {
        if (!v || typeof v.data !== 'string' || v.data.length > MAX_VERSION_BYTES || seen.has(v.data)) return false;
        seen.add(v.data);
        return true;
      })
      .slice(0, MAX_VERSIONS_PER_STUDIO);
    if (keep.length) clean[studio] = keep;
  }
  for (;;) {
    let total = 0;
    for (const list of Object.values(clean)) for (const v of list) total += v.data.length;
    if (total <= MAX_HISTORY_BYTES) break;
    // Buang satu versi tertua (at paling kecil) di seluruh studio.
    let oldestStudio = '';
    let oldestIndex = -1;
    let oldestAt = Number.POSITIVE_INFINITY;
    for (const [studio, list] of Object.entries(clean)) {
      for (let i = 0; i < list.length; i += 1) {
        if (list[i].at < oldestAt) {
          oldestAt = list[i].at;
          oldestStudio = studio;
          oldestIndex = i;
        }
      }
    }
    if (oldestIndex < 0) break;
    clean[oldestStudio].splice(oldestIndex, 1);
    if (!clean[oldestStudio].length) delete clean[oldestStudio];
  }
  try {
    if (Object.keys(clean).length) localStorage.setItem(HISTORY_STORE, JSON.stringify(clean));
    else localStorage.removeItem(HISTORY_STORE);
  } catch {
    /* penyimpanan penuh — riwayat lama tidak ditulis, hasil utama tetap aman */
  }
}

function simpanVersiSebelumnya(studio: string, data: string, at: number): void {
  if (!data || data.length > MAX_VERSION_BYTES) return;
  const map = readHistory();
  const list = map[studio] ?? [];
  if (list[0]?.data === data) return;
  map[studio] = [{ at: at || Date.now(), data }, ...list.filter((v) => v.data !== data)].slice(0, MAX_VERSIONS_PER_STUDIO);
  writeHistory(map);
}

/**
 * Catat data lama sebagai versi sebelumnya di riwayat, tanpa mengubah hasil studio.
 * Dipakai studio yang menyimpan hasilnya sendiri di kunci localStorage lain.
 */
export function recordStudioHistory(studio: string, data: string, at?: number): void {
  if (!data) return;
  const map = readHistory();
  if (map[studio]?.[0]?.data === data) return;
  simpanVersiSebelumnya(studio, data, at ?? Date.now());
  beritahuHasil(studio);
}

/** Cara baca/tulis hasil untuk studio yang menyimpan datanya sendiri (mis. Chat AI, Studio Kode AI). */
export interface StudioHistoryAdapter {
  /** Data hasil saat ini dengan format yang sama seperti yang dicatat ke riwayat. */
  read: () => string | null;
  /** Tulis data yang dipulihkan/di-undo ke penyimpanan milik studio. */
  write: (data: string) => void;
}

const adapters = new Map<string, StudioHistoryAdapter>();

/** Daftarkan adaptor penyimpanan studio; kembalikan fungsi pelepas. */
export function registerStudioHistoryAdapter(studio: string, adapter: StudioHistoryAdapter): () => void {
  adapters.set(studio, adapter);
  return () => {
    if (adapters.get(studio) === adapter) adapters.delete(studio);
  };
}

function hasilSaatIni(studio: string, adapter: StudioHistoryAdapter | undefined): string | null {
  if (adapter) {
    try {
      return adapter.read();
    } catch {
      return null;
    }
  }
  return readStore().find((r) => r.studio === studio)?.data ?? null;
}

function tulisHasil(studio: string, data: string, adapter: StudioHistoryAdapter | undefined): void {
  if (adapter) {
    try {
      adapter.write(data);
    } catch {
      /* abaikan — riwayat sudah diperbarui */
    }
    return;
  }
  writeStore(readStore().filter((r) => r.studio !== studio).concat({ studio, data, at: Date.now() }));
}

/** Riwayat versi hasil studio (terbaru dulu) yang tersimpan di perangkat. */
export function loadStudioHistory(studio: string): StudioVersion[] {
  return readHistory()[studio] ?? [];
}

/**
 * Kembalikan hasil ke versi sebelumnya (undo antar-sesi). Versi yang dipulihkan
 * dihapus dari riwayat, jadi undo berulang terus mundur ke versi yang lebih lama.
 * Mengembalikan data yang dipulihkan, atau null bila riwayat kosong.
 */
export function undoStudioResult(studio: string): string | null {
  const map = readHistory();
  const list = map[studio] ?? [];
  const prev = list[0];
  if (!prev) return null;
  const nextList = list.slice(1);
  if (nextList.length) map[studio] = nextList;
  else delete map[studio];
  writeHistory(map);
  tulisHasil(studio, prev.data, adapters.get(studio));
  beritahuHasil(studio);
  return prev.data;
}

/**
 * Pulihkan versi tertentu (indeks pada daftar riwayat). Hasil saat ini ikut dicatat
 * ke riwayat agar pemulihan bisa dibatalkan. Mengembalikan data, atau null bila gagal.
 */
export function restoreStudioVersion(studio: string, index: number): string | null {
  const map = readHistory();
  const list = map[studio] ?? [];
  const target = list[index];
  if (!target) return null;
  const adapter = adapters.get(studio);
  const current = hasilSaatIni(studio, adapter);
  const nextList = list.filter((_, i) => i !== index);
  if (current && current !== target.data && current.length <= MAX_VERSION_BYTES) {
    nextList.unshift({ at: Date.now(), data: current });
  }
  if (nextList.length) map[studio] = nextList;
  else delete map[studio];
  writeHistory(map);
  tulisHasil(studio, target.data, adapter);
  beritahuHasil(studio);
  return target.data;
}

function readInputStore(): StudioInputs[] {
  try {
    const raw = localStorage.getItem(INPUT_STORE);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function writeInputStore(list: StudioInputs[]): void {
  try {
    localStorage.setItem(INPUT_STORE, JSON.stringify(list));
  } catch (e) {
    laporkanGagalSimpan('Input studio', e);
  }
}

/** Jumlah hasil studio tersimpan (dan jumlah studio unik) di perangkat. */
export function hitungHasilStudio(): { jumlah: number; studio: number } {
  const list = readStore();
  const unik = new Set(list.map((r) => r.studio));
  return { jumlah: list.length, studio: unik.size };
}

/**
 * Hapus SEMUA hasil studio tersimpan agar ruang penyimpanan lega.
 * Input yang sedang diketik (superai.studio-inputs.v1) tetap ada.
 * Mengembalikan jumlah hasil yang dihapus, atau 0 bila gagal.
 */
export function hapusHasilLamaSimpanan(): number {
  try {
    const list = readStore();
    localStorage.removeItem(STORE);
    localStorage.removeItem(HISTORY_STORE);
    return list.length;
  } catch {
    return 0;
  }
}

export function loadStudioResult(studio: string): string | null {
  const list = readStore().filter((r) => r.studio === studio && typeof r.data === 'string');
  if (!list.length) return null;
  return list[list.length - 1].data;
}

export function saveStudioResult(studio: string, data: string): void {
  const list = readStore();
  const existing = list.find((r) => r.studio === studio);
  const next = list.filter((r) => r.studio !== studio).concat({ studio, data, at: Date.now() });
  writeStore(next);
  // Simpan versi lama ke riwayat setiap kali isi hasil berubah (bukan sekadar disimpan ulang).
  if (existing && existing.data !== data) simpanVersiSebelumnya(studio, existing.data, existing.at);
  beritahuHasil(studio);
  // Bagikan hasil ke bus antar studio agar studio lain bisa membacanya saat runtime.
  if (typeof window !== 'undefined') {
    void import('./studio-data-bus')
      .then(({ busSendResult }) => busSendResult(studio, data, { attachments: getScopeAttachments(studio) }))
      .catch(() => {});
  }
}

export function clearStudioResult(studio: string): void {
  writeStore(readStore().filter((r) => r.studio !== studio));
  beritahuHasil(studio);
}

/** Nilai input studio yang tersimpan di perangkat (kosong bila belum ada). */
export function loadStudioInputs(studio: string): Record<string, string> {
  const found = readInputStore().find((r) => r.studio === studio);
  return found && found.values && typeof found.values === 'object' ? found.values : {};
}

/** Simpan nilai input studio; hanya string yang tidak kosong yang ditulis. */
export function saveStudioInputs(studio: string, values: Record<string, string>): void {
  const clean: Record<string, string> = {};
  for (const [k, v] of Object.entries(values)) {
    if (typeof v === 'string' && v.trim()) clean[k] = v;
  }
  const list = readInputStore()
    .filter((r) => r.studio !== studio)
    .concat({ studio, values: clean, at: Date.now() });
  writeInputStore(list);
}

export function clearStudioInputs(studio: string): void {
  writeInputStore(readInputStore().filter((r) => r.studio !== studio));
}

/** Ambil nilai input tersimpan untuk kunci yang dikenal studio, dengan nilai bawaan bila kosong. */
export function loadStudioInputsWith<T extends Record<string, string>>(studio: string, defaults: T): T {
  const saved = loadStudioInputs(studio);
  const out: Record<string, string> = { ...defaults };
  for (const k of Object.keys(defaults)) {
    if (typeof saved[k] === 'string' && saved[k] !== '') out[k] = saved[k];
  }
  return out as T;
}

/** Preset bernama untuk satu studio; diekspor dan diimpor lewat tombol Simpan dan Muat. */
export interface StudioPreset {
  kind: 'superai-studio-preset';
  v: 1;
  studio: string;
  name: string;
  values: Record<string, string>;
  result?: string;
  at: number;
}

/** Rakit preset dari nilai input dan hasil; null bila nama kosong. */
export function buildStudioPreset(
  studio: string,
  name: string,
  values: Record<string, string>,
  result?: string,
): StudioPreset | null {
  const cleanName = name.trim();
  if (!cleanName) return null;
  return {
    kind: 'superai-studio-preset',
    v: 1,
    studio,
    name: cleanName,
    values: { ...values },
    result: result?.trim() ? result : undefined,
    at: Date.now(),
  };
}

/** Nama berkas preset, mis. dakwah-nama-preset.json. */
export function presetFileName(preset: Pick<StudioPreset, 'studio' | 'name'>): string {
  const slug = preset.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60) || 'preset';
  return `${preset.studio}-${slug}.json`;
}

export type StudioPresetParse = { ok: true; preset: StudioPreset } | { ok: false; error: string };

/** Baca preset dari teks JSON dengan pesan galat yang jelas untuk pengguna. */
export function parseStudioPresetDetailed(text: string, studio: string, bytes?: number): StudioPresetParse {
  if (typeof bytes === 'number' && bytes > PRESET_MAX_BYTES) {
    return { ok: false, error: `Berkas preset terlalu besar (maks. ${Math.round(PRESET_MAX_BYTES / 1024)} KB).` };
  }
  if (text.length > PRESET_MAX_BYTES) {
    return { ok: false, error: `Isi preset terlalu besar (maks. ${Math.round(PRESET_MAX_BYTES / 1024)} KB).` };
  }
  let raw: Partial<StudioPreset> | null;
  try {
    raw = JSON.parse(text) as Partial<StudioPreset> | null;
  } catch {
    return { ok: false, error: 'Berkas bukan JSON yang sah. Pilih berkas preset .json hasil tombol Simpan.' };
  }
  if (!raw || typeof raw !== 'object' || raw.kind !== 'superai-studio-preset') {
    return { ok: false, error: 'Berkas ini bukan preset SuperAI Studio.' };
  }
  if (raw.v !== 1) {
    return { ok: false, error: `Versi preset (${String(raw.v ?? '—')}) tidak didukung. Preset yang didukung memakai versi 1.` };
  }
  if (raw.studio !== studio) {
    return { ok: false, error: `Preset ini milik studio "${String(raw.studio ?? '—')}", bukan "${studio}".` };
  }
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!name) return { ok: false, error: 'Berkas preset tidak memuat nama preset.' };
  if (!raw.values || typeof raw.values !== 'object') {
    return { ok: false, error: 'Berkas preset tidak memuat isi input studio.' };
  }
  const values: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw.values)) {
    if (typeof v === 'string') values[k] = v;
  }
  return {
    ok: true,
    preset: {
      kind: 'superai-studio-preset',
      v: 1,
      studio,
      name,
      values,
      result: typeof raw.result === 'string' ? raw.result : undefined,
      at: typeof raw.at === 'number' ? raw.at : Date.now(),
    },
  };
}

/** Baca preset dari teks JSON; null bila rusak atau milik studio lain. */
export function parseStudioPreset(text: string, studio: string): StudioPreset | null {
  const hasil = parseStudioPresetDetailed(text, studio);
  return hasil.ok ? hasil.preset : null;
}

/** Gabungkan input dari seed hanya untuk kunci yang dikenal studio; nilai kosong diabaikan. */
export function applyKnownInputs<T extends Record<string, string>>(current: T, values?: Record<string, string>): T {
  if (!values) return current;
  const out: Record<string, string> = { ...current };
  for (const k of Object.keys(current)) {
    const v = values[k];
    if (typeof v === 'string' && v.trim()) out[k] = v;
  }
  return out as T;
}
