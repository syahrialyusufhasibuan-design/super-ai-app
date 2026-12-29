import type { AiStudioDef } from './ai-studios';
import type { AppProject } from './apps';

/** Jenis alat yang diatur Studio AI Tool Manager. */
export type JenisAlat = 'studio' | 'ai' | 'aplikasi';

export const LABEL_JENIS: Record<JenisAlat, string> = {
  studio: 'Studio',
  ai: 'AI & Agen',
  aplikasi: 'Aplikasi',
};

export interface AlatItem {
  key: string;
  jenis: JenisAlat;
  nama: string;
  keterangan: string;
  grup: string;
  tab: string;
  ai?: AiStudioDef;
  app?: AppProject;
}

export type HasilRender =
  | { jenis: 'html'; isi: string }
  | { jenis: 'image'; isi: string }
  | { jenis: 'teks'; isi: string }
  | { jenis: 'kosong' };

/** Ambil blok kode berpagar terpanjang dari jawaban AI. */
export function ambilBlokKode(teks: string): string | null {
  const re = /```[A-Za-z0-9_+-]*[ \t]*\r?\n([\s\S]*?)```/g;
  let m: RegExpExecArray | null;
  let best = '';
  while ((m = re.exec(teks))) {
    const isi = m[1].trim();
    if (isi.length > best.length) best = isi;
  }
  return best || null;
}

/** Ambil dokumen HTML dari jawaban AI (blok kode atau HTML mentah). */
export function artefakHtml(teks: string): string | null {
  const kode = ambilBlokKode(teks);
  const calon = kode ?? teks;
  const mulai = calon.search(/<!doctype\s+html|<html[\s>]/i);
  if (mulai < 0) return null;
  const akhir = calon.toLowerCase().lastIndexOf('</html>');
  const html = (akhir > mulai ? calon.slice(mulai, akhir + 7) : calon.slice(mulai)).trim();
  return html.length >= 20 ? html : null;
}

/** Bungkus potongan HTML/SVG agar aman dan rapi saat dirender di bingkai. */
function bungkusHtml(kode: string): string {
  if (/<!doctype\s+html|<html[\s>]/i.test(kode)) return kode;
  const svg = /<svg[\s>]/i.test(kode) && !/<body[\s>]/i.test(kode);
  const gaya = svg
    ? 'html,body{margin:0;background:#0b0e17;display:grid;place-items:center;min-height:100vh}'
    : 'body{margin:0;padding:16px;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#e5e7eb;background:#0b0e17}';
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${gaya}</style></head><body>${kode}</body></html>`;
}

/**
 * Tebak cara merender masukan bebas: HTML/SVG ke bingkai, URL/data gambar ke gambar,
 * sisanya teks. Dengan ini satu panel bisa merender apa saja yang ditempel pengguna.
 */
export function deteksiRender(masukan: string): HasilRender {
  const t = masukan.trim();
  if (!t) return { jenis: 'kosong' };
  if (/^data:image\/[a-z+.-]+;base64,/i.test(t)) return { jenis: 'image', isi: t };
  if (/^https?:\/\/\S+\.(?:png|jpe?g|gif|webp|svg|bmp|avif)(?:\?\S*)?$/i.test(t)) {
    return { jenis: 'image', isi: t };
  }
  const kode = ambilBlokKode(t) ?? t;
  if (/<!doctype\s+html|<html[\s>]|<body[\s>]|<svg[\s>]|<(?:div|section|main|header|article|h1|h2|p|ul|table|canvas|style)\b/i.test(kode)) {
    return { jenis: 'html', isi: bungkusHtml(kode) };
  }
  return { jenis: 'teks', isi: t };
}
