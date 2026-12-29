/** Batas karakter per lampiran teks agar muat di konteks model. */
export const ATTACHMENT_FIT_CHARS = 18_000;

/** Batas baca awal teks/PDF/Office di kontrol lampiran studio (sebelum diringkas). */
export const ATTACHMENT_READ_CHARS = 400_000;

export const RINGKASAN_MARKER = '[RINGKASAN LOKAL:';

const STOP = new Set('yang dan atau di ke dari untuk dengan pada ini itu adalah sebagai juga tidak bisa akan saya kamu mereka kita hasil data file dokumen tentang'.split(' '));

export function sudahDiringkas(text: string): boolean {
  return text.includes(RINGKASAN_MARKER);
}

/**
 * Ringkas ekstraktif di perangkat: pertahankan paragraf yang paling cocok dengan prompt
 * (awal dan akhir selalu ikut) sampai muat dalam `max` karakter.
 */
export function ringkasEkstraktif(text: string, prompt = '', max = ATTACHMENT_FIT_CHARS): string {
  if (text.length <= max || sudahDiringkas(text)) return text;
  const terms = Array.from(new Set(prompt.toLowerCase().match(/[a-z0-9]{3,}/g) ?? [])).filter((w) => !STOP.has(w)).slice(0, 24);
  const paras = text.split(/\n{2,}/).map((s) => s.trim()).filter(Boolean);
  if (!paras.length) return text.slice(0, max);
  const scored = paras.map((p, i) => {
    const lower = p.toLowerCase();
    const hits = terms.reduce((n, term) => n + (lower.includes(term) ? 1 : 0), 0);
    return { p, i, score: hits * 4 + (i === 0 ? 3 : 0) + (i === paras.length - 1 ? 2 : 0) };
  });
  const penanda = `\n\n[RINGKASAN LOKAL: dokumen dipendekkan dari ${text.length.toLocaleString('id-ID')} menjadi ${max.toLocaleString('id-ID')} karakter; paragraf paling relevan dipertahankan, bukan ringkasan AI.]`;
  const ruang = Math.max(0, max - penanda.length);
  const chosen = new Set<number>([0, paras.length - 1]);
  let used = Math.min(ruang, (paras[0]?.length ?? 0) + (paras.at(-1)?.length ?? 0));
  for (const item of scored.sort((a, b) => b.score - a.score)) {
    if (used + item.p.length > Math.max(0, ruang - 120)) continue;
    chosen.add(item.i);
    used += item.p.length;
  }
  const body = paras.filter((_, i) => chosen.has(i)).join('\n\n');
  return `${body.slice(0, ruang)}${penanda}`;
}
