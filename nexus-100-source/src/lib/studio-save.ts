/** Simpan/muat hasil dan input terakhir tiap studio di localStorage supaya reload mengembalikan kondisi penuh. */
import { laporkanGagalSimpan } from './store';

const STORE = 'superai.studio-results.v1';
const INPUT_STORE = 'superai.studio-inputs.v1';
export const PRESET_MAX_BYTES = 256 * 1024;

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
  const list = readStore()
    .filter((r) => r.studio !== studio)
    .concat({ studio, data, at: Date.now() });
  writeStore(list);
}

export function clearStudioResult(studio: string): void {
  writeStore(readStore().filter((r) => r.studio !== studio));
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
