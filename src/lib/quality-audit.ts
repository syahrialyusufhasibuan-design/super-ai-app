/**
 * Gerbang mutu statis untuk HTML hasil Studio Website, Studio Aplikasi, dan template siap pakai.
 * Memeriksa aksesibilitas, kecepatan muat, keamanan dasar, dan struktur dokumen tanpa browser.
 * Modul murni supaya bisa dipakai UI, pemeriksa artefak, dan uji otomatis.
 */

export type AuditCategory = 'aksesibilitas' | 'performa' | 'keamanan' | 'struktur';

export interface AuditCheck {
  id: string;
  category: AuditCategory;
  label: string;
  ok: boolean;
  blocking: boolean;
  weight: number;
  detail: string;
}

export interface QualityAudit {
  score: number;
  grade: 'A' | 'B' | 'C' | 'D';
  checks: AuditCheck[];
  passed: number;
  total: number;
  blocking: string[];
  byCategory: Record<AuditCategory, { passed: number; total: number }>;
}

export const AUDIT_CATEGORIES: AuditCategory[] = ['aksesibilitas', 'performa', 'keamanan', 'struktur'];

const stripBlocks = (html: string) =>
  html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');

const stripInert = (html: string) => html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ');

function unlabeledControls(markup: string): string[] {
  const missing: string[] = [];
  const controls = markup.match(/<(?:input|select|textarea)\b[^>]*>/gi) || [];
  for (let i = 0; i < controls.length; i++) {
    const tag = controls[i];
    const type = (/\btype\s*=\s*["']?([a-z]+)/i.exec(tag)?.[1] || 'text').toLowerCase();
    if (['hidden', 'submit', 'button', 'reset', 'image'].includes(type)) continue;
    if (/\baria-label(?:ledby)?\s*=\s*["'][^"']+["']/i.test(tag)) continue;
    const id = /\bid\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
    if (!id) {
      missing.push(`kontrol ke-${i + 1} tanpa id/aria-label`);
      continue;
    }
    const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const labelFor = new RegExp(`<label\\b[^>]*\\bfor\\s*=\\s*["']${escaped}["']`, 'i');
    if (!labelFor.test(markup)) missing.push(`#${id}`);
  }
  return missing;
}

function countMatches(text: string, pattern: RegExp): number {
  return (text.match(pattern) || []).length;
}

/** Audit satu berkas HTML mandiri. */
export function auditHtml(html: string): QualityAudit {
  const source = typeof html === 'string' ? html : '';
  const markup = stripBlocks(source);
  const inert = stripInert(source);
  const checks: AuditCheck[] = [];

  const add = (
    id: string,
    category: AuditCategory,
    label: string,
    ok: boolean,
    passDetail: string,
    failDetail: string,
    opts: { blocking?: boolean; weight?: number } = {},
  ) => {
    checks.push({
      id,
      category,
      label,
      ok,
      blocking: opts.blocking ?? false,
      weight: opts.weight ?? 1,
      detail: ok ? passDetail : failDetail,
    });
  };

  // —— Aksesibilitas ——
  const lang = /<html\b[^>]*\blang\s*=\s*["'][a-z]{2}(?:-[a-z0-9]+)*["']/i.test(source);
  add('lang', 'aksesibilitas', 'Bahasa halaman ditandai', lang, 'Atribut lang pada <html> terisi.', 'Tambahkan <html lang="id"> agar pembaca layar memakai pelafalan yang benar.', { blocking: true });

  const viewport = /<meta\b[^>]*name\s*=\s*["']viewport["'][^>]*content\s*=\s*["'][^"']*width\s*=\s*device-width/i.test(source);
  add('viewport', 'aksesibilitas', 'Tampilan responsif di HP', viewport, 'Meta viewport memakai width=device-width.', 'Tambahkan <meta name="viewport" content="width=device-width, initial-scale=1">.', { blocking: true });

  const zoom = !/user-scalable\s*=\s*no|maximum-scale\s*=\s*1(?:\.0)?\b/i.test(source);
  add('zoom', 'aksesibilitas', 'Pengguna boleh memperbesar halaman', zoom, 'Tidak ada larangan zoom.', 'Hapus user-scalable=no atau maximum-scale=1 dari meta viewport.', { blocking: true });

  const skip = /<a\b[^>]*href\s*=\s*["']#[^"']+["'][^>]*>[\s\S]{0,120}?(?:lewati|langsung|skip)/i.test(markup);
  add('skip-link', 'aksesibilitas', 'Tautan lewati ke konten', skip, 'Tautan lewati tersedia untuk pengguna papan ketik.', 'Tambahkan tautan "Lewati ke konten" di awal halaman.', { weight: 0.6 });

  const imgs = markup.match(/<img\b[^>]*>/gi) || [];
  const noAlt = imgs.filter((tag) => !/\balt\s*=\s*["'][^"']*["']/i.test(tag));
  add('alt', 'aksesibilitas', 'Gambar punya teks alternatif', noAlt.length === 0, imgs.length ? `${imgs.length} gambar memiliki atribut alt.` : 'Tidak ada gambar raster.', noAlt.length ? `${noAlt.length} gambar tanpa alt: ${noAlt[0].slice(0, 60)}…` : '', { blocking: true });

  const controlTags = markup.match(/<(?:input|select|textarea)\b[^>]*>/gi) || [];
  const unlabeled = unlabeledControls(markup);
  add('labels', 'aksesibilitas', 'Setiap kolom formulir punya label', unlabeled.length === 0, `${controlTags.length} kontrol formulir berlabel.`, `Kontrol tanpa label: ${unlabeled.slice(0, 5).join(', ')}.`, { blocking: true });

  const focus = /:focus-visible|:focus\s*\{|:focus\s*,/i.test(source);
  add('focus', 'aksesibilitas', 'Gaya fokus terlihat', focus, 'Ada gaya fokus untuk papan ketik.', 'Tambahkan aturan :focus-visible dengan outline yang jelas.', { weight: 0.8 });

  const reduced = /prefers-reduced-motion/i.test(source);
  add('reduced-motion', 'aksesibilitas', 'Hormati preferensi gerak minimal', reduced, 'Ada media query prefers-reduced-motion.', 'Tambahkan @media (prefers-reduced-motion: reduce) untuk mematikan animasi.', { weight: 0.5 });

  const live = /\baria-live\s*=\s*["'](?:polite|assertive)["']|\brole\s*=\s*["'](?:alert|status)["']/i.test(markup);
  add('live', 'aksesibilitas', 'Umpan balik diumumkan ke pembaca layar', live, 'Ada aria-live atau role status/alert.', 'Tambahkan aria-live="polite" atau role="alert" pada pesan penting.', { weight: 0.8 });

  const h1Count = countMatches(markup, /<h1\b[^>]*>/gi);
  add('h1', 'aksesibilitas', 'Judul utama tunggal', h1Count === 1, 'Tepat satu <h1>.', h1Count === 0 ? 'Belum ada <h1>.' : `${h1Count} <h1> ditemukan; pakai satu judul utama.`, { weight: 0.7 });

  // —— Performa ——
  const extRes = countMatches(source, /<(?:script|link|img|iframe|video|audio|source)\b[^>]*\b(?:src|href)\s*=\s*["']https?:\/\//gi);
  add('external', 'performa', 'Tanpa sumber daya eksternal wajib', extRes === 0, 'Semua CSS/JS/gambar mandiri.', `${extRes} sumber daya eksternal memperlambat muat dan gagal saat offline.`, { weight: 0.9 });

  const cssBytes = (source.match(/<style\b[^>]*>[\s\S]*?<\/style>/gi) || []).join('').length;
  const jsBytes = (source.match(/<script\b[^>]*>[\s\S]*?<\/script>/gi) || []).join('').length;
  const light = cssBytes <= 100_000 && jsBytes <= 160_000;
  add('weight', 'performa', 'Ukuran CSS/JS ringan', light, `CSS ${Math.round(cssBytes / 1024)} KB · JS ${Math.round(jsBytes / 1024)} KB.`, `CSS ${Math.round(cssBytes / 1024)} KB · JS ${Math.round(jsBytes / 1024)} KB — pecah atau ringkas kode.`, { weight: 0.7 });

  const domCount = countMatches(markup, /<[a-z][a-z0-9-]*\b/gi);
  add('dom', 'performa', 'Jumlah elemen DOM wajar', domCount <= 1200, `${domCount} elemen statis.`, `${domCount} elemen statis — terlalu banyak untuk halaman awal.`, { weight: 0.6 });

  const extScript = countMatches(source, /<script\b[^>]*\bsrc\s*=\s*["'][^"']+["']/gi);
  add('script-local', 'performa', 'Skrip tidak memblokir dari jaringan', extScript === 0, 'Tidak ada <script src> eksternal.', `${extScript} <script src> membuat halaman menunggu jaringan.`, { weight: 0.6 });

  const single = source.length > 0 && source.length <= 300_000;
  add('size', 'performa', 'Berkas tunggal tidak kebesaran', single, `${Math.round(source.length / 1024)} KB.`, `Berkas ${Math.round(source.length / 1024)} KB melewati batas 300 KB.`, { weight: 0.5 });

  // —— Keamanan ——
  const inlineHandlers = markup.match(/<[a-z][^>]*\son[a-z]+\s*=\s*["']/gi) || [];
  add('inline-handler', 'keamanan', 'Tanpa handler inline (onclick=…)', inlineHandlers.length === 0, 'Semua aksi memakai addEventListener.', `${inlineHandlers.length} atribut on… inline ditemukan; pindahkan ke addEventListener.`, { blocking: true, weight: 1 });

  const jsUrls = /(?:href|src|action)\s*=\s*["']\s*javascript:/i.test(markup);
  add('js-url', 'keamanan', 'Tanpa tautan javascript:', !jsUrls, 'Tidak ada URL javascript:.', 'Tautan javascript: dilarang; pakai tombol dan addEventListener.', { blocking: true });

  const blanks = markup.match(/<a\b[^>]*\btarget\s*=\s*["']_blank["'][^>]*>/gi) || [];
  const unsafeBlank = blanks.filter((tag) => !/\brel\s*=\s*["'][^"']*noopener/i.test(tag));
  add('target-blank', 'keamanan', 'Tautan tab baru memakai rel="noopener"', unsafeBlank.length === 0, blanks.length ? `${blanks.length} tautan _blank aman.` : 'Tidak ada tautan target=_blank.', `${unsafeBlank.length} tautan target="_blank" tanpa rel="noopener".`, { blocking: true, weight: 0.8 });

  const dangerous = /\beval\s*\(|new\s+Function\s*\(|document\.write\s*\(/i.test(inert);
  add('dangerous-api', 'keamanan', 'Tanpa eval/Function/document.write', !dangerous, 'Tidak ada API berisiko.', 'Hindari eval(), new Function(), dan document.write().', { weight: 0.9 });

  const mixed = /<(?:script|link|img|iframe|video|audio|source)\b[^>]*\b(?:src|href)\s*=\s*["']http:\/\//i.test(source);
  add('mixed', 'keamanan', 'Tanpa sumber daya HTTP di halaman HTTPS', !mixed, 'Tidak ada sumber daya HTTP campuran.', 'Ganti URL http:// menjadi https://.', { weight: 0.7 });

  // —— Struktur ——
  const doctype = /^\s*<!doctype\s+html>/i.test(source);
  add('doctype', 'struktur', 'Dokumen HTML5', doctype, 'Diawali <!DOCTYPE html>.', 'Tambahkan <!doctype html> di baris pertama.', { blocking: true });

  const charset = /<meta\b[^>]*charset\s*=\s*["']?utf-8["']?/i.test(source);
  add('charset', 'struktur', 'Encoding UTF-8', charset, 'Meta charset utf-8 ada.', 'Tambahkan <meta charset="utf-8"> di bagian <head>.', { blocking: true });

  const title = /<title\b[^>]*>\s*[^<\s][^<]*<\/title>/i.test(source);
  add('title', 'struktur', 'Judul tab terisi', title, 'Elemen <title> berisi teks.', 'Isi <title> dengan nama halaman.', { blocking: true });

  const desc = /<meta\b[^>]*name\s*=\s*["']description["'][^>]*content\s*=\s*["'][^"']{20,}["']/i.test(source);
  add('description', 'struktur', 'Deskripsi halaman', desc, 'Meta description tersedia.', 'Tambahkan <meta name="description" content="…"> minimal 20 karakter.', { weight: 0.6 });

  const closed = /<\/html\s*>\s*$/i.test(source) && /<\/body\s*>/i.test(source);
  add('closed', 'struktur', 'Dokumen ditutup lengkap', closed, 'Tag </body> dan </html> ada.', 'Dokumen belum ditutup lengkap — kemungkinan kode terpotong.', { weight: 0.8 });

  const main = /<main\b/i.test(markup);
  add('main', 'struktur', 'Ada landmark <main>', main, 'Konten utama dibungkus <main>.', 'Bungkus konten utama dengan <main>.', { weight: 0.7 });

  const placeholders = /\b(?:TODO|FIXME)\b|\.\.\.\s*(?:dst|dan seterusnya|etc)/i.test(markup);
  add('placeholder', 'struktur', 'Tanpa penanda kode belum selesai', !placeholders, 'Tidak ada TODO/FIXME.', 'Selesaikan bagian bertanda TODO/FIXME atau "…dst".', { weight: 0.5 });

  const totalWeight = checks.reduce((sum, c) => sum + c.weight, 0);
  const passedWeight = checks.reduce((sum, c) => sum + (c.ok ? c.weight : 0), 0);
  const score = totalWeight ? Math.round((passedWeight / totalWeight) * 100) : 0;
  const grade: QualityAudit['grade'] = score >= 90 ? 'A' : score >= 80 ? 'B' : score >= 70 ? 'C' : 'D';
  const byCategory = Object.fromEntries(
    AUDIT_CATEGORIES.map((cat) => {
      const list = checks.filter((c) => c.category === cat);
      return [cat, { passed: list.filter((c) => c.ok).length, total: list.length }];
    }),
  ) as QualityAudit['byCategory'];
  return {
    score,
    grade,
    checks,
    passed: checks.filter((c) => c.ok).length,
    total: checks.length,
    blocking: checks.filter((c) => !c.ok && c.blocking).map((c) => c.label),
    byCategory,
  };
}

export function auditSummary(audit: QualityAudit): string {
  const failed = audit.total - audit.passed;
  if (!failed) return `Mutu ${audit.grade} (${audit.score}/100): ${audit.total} pemeriksaan lulus semua.`;
  return `Mutu ${audit.grade} (${audit.score}/100): ${audit.passed}/${audit.total} lulus, ${failed} perlu diperbaiki.`;
}

/** Ringkasan untuk prompt perbaikan AI: hanya pemeriksaan yang gagal. */
export function auditToPrompt(audit: QualityAudit): string {
  const failed = audit.checks.filter((c) => !c.ok);
  if (!failed.length) return '';
  return `Perbaiki mutu HTML berikut tanpa mengubah fitur atau id yang sudah ada:\n${failed.map((c) => `- [${c.category}] ${c.label}: ${c.detail}`).join('\n')}`;
}
