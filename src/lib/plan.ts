import type { PlanId } from './types';

/**
 * Paket Gratis vs Pro.
 * Gratis: semua studio & agen AI terbuka, kuota AI 30 permintaan/hari per profil, ekspor dasar.
 * Pro: kuota AI 500 permintaan/hari, ekspor Word/PDF di studio alat lokal, badge Pro, dukungan pengembangan.
 * Aktivasi Pro memakai kode lisensi bertanda tangan HMAC yang diverifikasi server (/api/license).
 */
export const HARGA_PRO = 'Rp25.000';
export const PERIODE_PRO = '/ bulan';

export type FiturPro = 'eksporLanjutan' | 'analitik';

export const BATAS_AI: Record<PlanId, number> = { free: 30, pro: 500 };

export const FITUR_GRATIS: string[] = [
  'Semua studio, agen AI, dan 1.100.000 modul katalog — tidak ada studio yang dikunci',
  '10 alat lokal baru (Ringkas, Headline, SEO, JSON, SRT, Palet, Peta Level, Tabel, Daftar Isi, Sitasi)',
  `Kuota AI ${BATAS_AI.free} permintaan per hari untuk tiap profil`,
  'Ekspor TXT, Markdown, dan JSON; data tersimpan di perangkat',
];

export const FITUR_PRO: string[] = [
  'Semua fitur paket Gratis',
  `Kuota AI ${BATAS_AI.pro} permintaan per hari (naik dari ${BATAS_AI.free})`,
  'Ekspor Word (.docx) dan PDF di 10 studio alat lokal',
  'Badge Pro di sidebar dan dasbor + dukungan pengembangan',
];

export const PERBANDINGAN_PAKET: { fitur: string; gratis: string; pro: string }[] = [
  { fitur: 'Semua studio & agen AI', gratis: 'Ya', pro: 'Ya' },
  { fitur: 'Alat lokal tanpa kuota AI', gratis: 'Ya', pro: 'Ya' },
  { fitur: 'Kuota permintaan AI per hari', gratis: `${BATAS_AI.free}`, pro: `${BATAS_AI.pro}` },
  { fitur: 'Ekspor TXT / Markdown / JSON', gratis: 'Ya', pro: 'Ya' },
  { fitur: 'Ekspor Word (.docx) & PDF di alat lokal', gratis: 'Terkunci', pro: 'Ya' },
  { fitur: 'Badge Pro & dukungan pengembangan', gratis: 'Tidak', pro: 'Ya' },
];

export function batasAi(plan: PlanId): number {
  return BATAS_AI[plan === 'pro' ? 'pro' : 'free'];
}

export function hasFeature(plan: PlanId, fitur: FiturPro): boolean {
  if (plan === 'pro') return true;
  void fitur;
  return false;
}

const KUNCI_KUOTA = 'superai.ai-quota.v1';
const KUNCI_RIWAYAT = 'superai.ai-quota-harian.v1';
const EVENT_KUOTA = 'superai:ai-quota';

export interface KuotaAi {
  plan: PlanId;
  tanggal: string;
  used: number;
  limit: number;
  remaining: number;
  resetAt: number;
  /** false bila penyimpanan peramban tidak tersedia (mis. server); pemakaian tidak dihitung. */
  tercatat: boolean;
}

export interface RiwayatKuota {
  tanggal: string;
  label: string;
  jumlah: number;
}

function kunciHari(now: number): string {
  const d = new Date(now);
  const bln = String(d.getMonth() + 1).padStart(2, '0');
  const tgl = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${bln}-${tgl}`;
}

function awalHariBerikut(now: number): number {
  const d = new Date(now);
  d.setHours(24, 0, 0, 0);
  return d.getTime();
}

/** localStorage hanya ada di peramban; di server (Node) fungsi kuota menjadi tanpa efek. */
function penyimpanan(): Storage | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

function bacaJson<T>(kunci: string, cadangan: T): T {
  const ls = penyimpanan();
  if (!ls) return cadangan;
  try {
    const mentah = ls.getItem(kunci);
    return mentah ? (JSON.parse(mentah) as T) : cadangan;
  } catch {
    return cadangan;
  }
}

function tulisJson(kunci: string, nilai: unknown): void {
  const ls = penyimpanan();
  if (!ls) return;
  try {
    ls.setItem(kunci, JSON.stringify(nilai));
  } catch {
    // Penyimpanan penuh atau diblokir: kuota tetap dihitung di memori pemanggil.
  }
}

/** Status kuota AI hari ini untuk paket tertentu. Tidak menambah pemakaian. */
export function kuotaAi(plan: PlanId, now = Date.now()): KuotaAi {
  const paket: PlanId = plan === 'pro' ? 'pro' : 'free';
  const limit = batasAi(paket);
  const tanggal = kunciHari(now);
  const resetAt = awalHariBerikut(now);
  const ls = penyimpanan();
  if (!ls) {
    return { plan: paket, tanggal, used: 0, limit, remaining: limit, resetAt, tercatat: false };
  }
  const raw = bacaJson<{ tanggal?: string; used?: number }>(KUNCI_KUOTA, {});
  const used = raw.tanggal === tanggal && typeof raw.used === 'number' && raw.used > 0 ? Math.floor(raw.used) : 0;
  return { plan: paket, tanggal, used, limit, remaining: Math.max(0, limit - used), resetAt, tercatat: true };
}

/** Catat satu permintaan AI. Mengembalikan ok:false bila kuota harian paket sudah habis. */
export function pakaiKuotaAi(plan: PlanId, now = Date.now()): { ok: boolean; kuota: KuotaAi } {
  const paket: PlanId = plan === 'pro' ? 'pro' : 'free';
  const status = kuotaAi(paket, now);
  if (!status.tercatat) return { ok: true, kuota: status };
  if (status.used >= status.limit) return { ok: false, kuota: status };
  const used = status.used + 1;
  tulisJson(KUNCI_KUOTA, { tanggal: status.tanggal, used });
  const riwayat = bacaJson<Record<string, number>>(KUNCI_RIWAYAT, {});
  riwayat[status.tanggal] = used;
  const kunci = Object.keys(riwayat).sort();
  for (const lama of kunci.slice(0, Math.max(0, kunci.length - 30))) delete riwayat[lama];
  tulisJson(KUNCI_RIWAYAT, riwayat);
  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new Event(EVENT_KUOTA));
    } catch {
      // abaikan
    }
  }
  const kuota: KuotaAi = { ...status, used, remaining: Math.max(0, status.limit - used) };
  return { ok: true, kuota };
}

/** Jumlah permintaan AI per hari untuk beberapa hari terakhir (default 7 hari), terlama dulu. */
export function riwayatKuotaAi(hari = 7, now = Date.now()): RiwayatKuota[] {
  const riwayat = bacaJson<Record<string, number>>(KUNCI_RIWAYAT, {});
  const hasil: RiwayatKuota[] = [];
  const jumlah = Math.max(1, Math.min(30, Math.floor(hari)));
  for (let i = jumlah - 1; i >= 0; i--) {
    const waktu = now - i * 86_400_000;
    const tanggal = kunciHari(waktu);
    const d = new Date(waktu);
    const label = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'][d.getDay()] ?? '';
    let n = typeof riwayat[tanggal] === 'number' ? riwayat[tanggal] : 0;
    if (i === 0) n = Math.max(n, kuotaAi('free', now).used);
    hasil.push({ tanggal, label, jumlah: Math.max(0, Math.floor(n)) });
  }
  return hasil;
}

/** Kode kesalahan kuota habis; ditangkap UI untuk menampilkan ajakan ke Pro. */
export const KODE_KUOTA_HABIS = 'KUOTA_AI_HABIS';

export function pesanKuotaHabis(plan: PlanId): string {
  const limit = batasAi(plan);
  const ajakan = plan === 'pro' ? 'Coba lagi besok atau hubungi dukungan.' : 'Paket Pro memberi 500 permintaan/hari, ekspor Word/PDF, dan badge Pro. Buka Pengaturan → Paket Gratis & Pro untuk mengaktifkan lisensi.';
  return `Kuota AI harian paket ${plan === 'pro' ? 'Pro' : 'Gratis'} sudah habis (${limit}/${limit}). ${ajakan} Alat lokal tanpa AI tetap bisa dipakai.`;
}
