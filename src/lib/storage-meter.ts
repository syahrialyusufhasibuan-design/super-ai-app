/**
 * Meter penyimpanan — SuperAI menyimpan semuanya di perangkat (localStorage), termasuk riwayat
 * percakapan yang memuat lampiran berbasis dataURL. Berkas besar adalah cara tercepat membuat
 * penyimpanan penuh, jadi pemakai perlu melihat isinya dan mendapat penolakan dini sebelum menulis.
 */

/** Gambar dataURL di atas ukuran ini ditolak: Base64 membengkak ±4/3 dan cepat memenuhi kuota. */
export const MAX_ATTACHMENT_BYTES = 2.5 * 1024 * 1024;

const LABEL: Record<string, string> = {
  'superai.settings.v1': 'Pengaturan & kunci',
  'superai.conversations.v1': 'Riwayat percakapan',
  'superai.agent.memory.v1': 'Memori agen (MEMORY.md)',
  'superai.gallery.v1': 'Galeri gambar',
  'superai.apps.v1': 'Aplikasi buatan AI',
  'superai.appdata.v1': 'Data aplikasi berjalan',
  'superai.coder.v1': 'Ruang kerja Coder Agent',
  'superai.aicode.v1': 'Studio Kode AI',
  'superai.coder.checkpoints.v1': 'Checkpoint Coder Agent',
  'superai.games.v1': 'Game tersimpan',
  'superai.songs.v1': 'Lagu tersimpan',
  'superai.transcripts.v1': 'Transkrip tersimpan',
  'superai.designs.v1': 'Cetak biru desain',
  'superai.reason.v1': 'Ruang penalaran',
  'superai.reports.v1': 'Laporan DocForge',
  'superai.animation.v1': 'Proyek animasi',
  'superai.film.v1': 'Proyek film',
  'superai.video-prompt.v1': 'Proyek prompt video',
  'superai.surat.v1': 'Draf surat',
  'superai.slide.v1': 'Presentasi slide',
  'superai.health-report.v1': 'Laporan kesehatan aplikasi',
  'superai.health-auto.v1': 'Preferensi pemeriksaan otomatis',
  'superai.studio-favorites.v1': 'Favorit katalog studio',
  'superai.studio-recent.v1': 'Riwayat katalog studio',
  'superai.game.best.': 'Rekor skor per genre',
};

export interface StorageRow {
  key: string;
  label: string;
  bytes: number;
  entries: number;
}

export interface StorageMeter {
  rows: StorageRow[];
  localBytes: number;
  /** Perkiraan kuota asal dari browser (umumnya sebesar disk); dipakai hanya sebagai catatan. */
  quota: number | null;
  usage: number | null;
  /** 0-100 terhadap batas praktis localStorage — inilah yang benar-benar membuat penulisan gagal. */
  percent: number;
  quotaPercent: number | null;
  level: 'aman' | 'perhatian' | 'kritis';
}

/** Batas keras localStorage per asal di hampir semua peramban desktop. */
export const LS_BUDGET = 5 * 1024 * 1024;

const labelFor = (key: string): string => {
  const base = key.split('@')[0];
  return LABEL[base] ?? LABEL[base.slice(0, base.lastIndexOf('.') + 1)] ?? base.replace('superai.', '');
};

function utf8Bytes(text: string): number {
  if (!text) return 0;
  // Data aplikasi hampir seluruhnya ASCII; cek cepat dulu supaya berkas 5 MB tidak per-l_character.
  if (/^[\x00-\x7F]*$/.test(text)) return text.length;
  let n = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < text.length) { n += 4; i++; }
    else n += 3;
  }
  return n;
}

function countEntries(value: string): number {
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) return parsed.length;
    if (parsed && typeof parsed === 'object') return Object.keys(parsed).length;
  } catch {
    /* nilai mentah */
  }
  return value ? 1 : 0;
}

/** Isi localStorage milik SuperAI, dari terbesar. Sinkron — murah karena hanya membaca string. */
export function localRows(): StorageRow[] {
  if (typeof window === 'undefined') return [];
  const rows: StorageRow[] = [];
  for (let i = 0; i < window.localStorage.length; i++) {
    const key = window.localStorage.key(i);
    if (!key || !key.startsWith('superai.')) continue;
    const value = window.localStorage.getItem(key) ?? '';
    rows.push({ key, label: labelFor(key), bytes: utf8Bytes(key) + utf8Bytes(value), entries: countEntries(value) });
  }
  return rows.sort((a, b) => b.bytes - a.bytes);
}

function levelFor(percent: number): StorageMeter['level'] {
  return percent >= 90 ? 'kritis' : percent >= 75 ? 'perhatian' : 'aman';
}

export async function measureStorage(): Promise<StorageMeter> {
  const rows = localRows();
  const localBytes = rows.reduce((a, r) => a + r.bytes, 0);
  let quota: number | null = null;
  let usage: number | null = null;
  try {
    const est = navigator.storage?.estimate ? await navigator.storage.estimate() : null;
    quota = est?.quota ?? null;
    usage = est?.usage ?? null;
  } catch {
    /* beberapa konteks menolak estimate() */
  }
  const percent = Math.min(100, Math.round((localBytes / LS_BUDGET) * 100));
  const quotaPercent = quota && usage != null ? Math.min(100, Math.round((usage / quota) * 100)) : null;
  return { rows, localBytes, quota, usage, percent, quotaPercent, level: levelFor(percent) };
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

/** Alasan penolakan dalam bahasa pengguna, atau null bila berkas boleh diterima. */
export function rejectImage(file: { name: string; type: string; size: number }): string | null {
  if (!file.type.startsWith('image/')) return null;
  if (file.size <= MAX_ATTACHMENT_BYTES) return null;
  return `Gambar «${file.name}» berukuran ${formatBytes(file.size)} — melebihi ${formatBytes(MAX_ATTACHMENT_BYTES)}. Kecilkan dulu (mis. ekspor JPG 1500 px) agar riwayat tidak cepat memenuhi penyimpanan.`;
}

export function rejectDataUrl(dataUrl: string, name: string): string | null {
  if (!dataUrl.startsWith('data:image/')) return null;
  const bytes = Math.floor((dataUrl.length - dataUrl.indexOf(',') - 1) * 0.75);
  if (bytes <= MAX_ATTACHMENT_BYTES) return null;
  return `Gambar «${name}» hasil tempel/selembur berukuran ±${formatBytes(bytes)} dan ditolak supaya penyimpanan tidak penuh.`;
}
