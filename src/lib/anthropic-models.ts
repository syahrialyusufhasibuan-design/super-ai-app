/** Daftar model Anthropic yang bisa dibaca publik (namanya cukup di-hardcod, tidak perlu katalog server).
 * Dijaga terpisah agar `liveCatalog` tetap aman saat jaringan mati dan tidak menembak endpoint rahasia.
 * Sumber: platform.claude.com/docs/en/models/overview + model-deprecations (Diperiksa 18 Des 2026).
 * Semua model di bawah aktif, mendukung input gambar (vision), dan berkonteks 1 juta token. */

export interface AnthropicModel {
  id: string;
  label: string;
  vision: boolean;
  code?: boolean;
  ctx?: number;
  note?: string;
}

export const ANTHROPIC_DEFAULT_MODEL = 'claude-sonnet-5-5';

/** ID model Anthropic yang sudah pensiun → pengganti resmi Anthropic. */
const RETIRED_MODELS: Record<string, string> = {
  'claude-sonnet-4-20250514': 'claude-sonnet-5-5',
  'claude-sonnet-4-5-20250929': 'claude-sonnet-5-5',
  'claude-sonnet-4-5': 'claude-sonnet-5-5',
  'claude-3-5-sonnet-20241022': 'claude-sonnet-5-5',
  'claude-opus-4-20250514': 'claude-opus-5-5',
  'claude-opus-4-5-20251101': 'claude-opus-5-5',
  'claude-opus-4-5': 'claude-opus-5-5',
  'claude-haiku-3-5-20241006': 'claude-haiku-5-5',
  'claude-3-5-haiku-20241022': 'claude-haiku-5-5',
};

/** Ganti ID lama yang sudah pensiun dengan model aktif; ID kustom lain dibiarkan. */
export function normalizeAnthropicModel(id?: string): string {
  const clean = id?.trim() || ANTHROPIC_DEFAULT_MODEL;
  return RETIRED_MODELS[clean] ?? clean;
}

export const ANTHROPIC_MODELS: AnthropicModel[] = [
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5', vision: true, code: true, ctx: 1_000_000, note: 'Rekomendasi utama Anthropic untuk sebagian besar pekerjaan, termasuk coding agen.' },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', vision: true, code: true, ctx: 1_000_000, note: 'Keseimbangan terbaik antara kecepatan dan kecerdasan.' },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5', vision: true, code: false, ctx: 1_000_000, note: 'Paling cepat untuk tugas bervolume tinggi: klasifikasi, ekstraksi, routing.' },
  { id: 'claude-fable-5-2', label: 'Claude Fable 5.2', vision: true, code: true, ctx: 1_000_000, note: 'Untuk penalaran berat dan tugas agen jangka panjang; harga lebih tinggi.' },
];
