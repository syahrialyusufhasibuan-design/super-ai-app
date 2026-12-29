/**
 * Satu sumber untuk integrasi Kilo Gateway tanpa kunci.
 * Dipakai oleh katalog model, rantai penyedia, status, dan Pengaturan agar endpoint,
 * model default, dan migrasi nilai lama tidak berbeda antar-tempat.
 */
export const KILO_BASE = 'https://ai-gateway.kilo.ai/api/v1';
export const KILO_MODELS_URL = `${KILO_BASE}/models`;
export const DEFAULT_KILO_MODEL = 'kilo-auto/free';

/**
 * ID lama yang mungkin masih tersimpan di perangkat pengguna.
 * Rute auto non-gratis dan penulisan lama diarahkan ke model gratis default.
 */
const KILO_MODEL_LAMA = new Set([
  'kilo-auto',
  'kilo/auto',
  'kilo-auto/balanced',
  'kilo-auto/efficient',
  'kilo-auto/small',
]);

/** Bersihkan nilai `kiloModel` dari spasi, awalan `kilo:`, dan ID lama yang sudah tidak dipakai. */
export function normalizeKiloModel(raw?: string | null): string {
  let model = String(raw ?? '').trim();
  if (/^kilo:/i.test(model)) model = model.slice(5).trim();
  if (!model || KILO_MODEL_LAMA.has(model.toLowerCase())) return DEFAULT_KILO_MODEL;
  return model;
}
