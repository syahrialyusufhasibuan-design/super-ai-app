import { workspaceKey } from './profiles';
import type { PublishInfo } from './types';
import type { AppSpec } from './app-contract';

export interface AppRevision {
  html: string;
  note: string;
  ts: number;
}
export interface AppProject {
  id: string;
  name: string;
  prompt: string;
  html: string;
  messages: { role: 'user' | 'assistant'; content: string }[];
  updatedAt: number;
  history?: AppRevision[];
  /** Situs HTTPS terakhir tempat aplikasi ini diterbitkan lewat tombol Publikasikan. */
  publish?: PublishInfo;
  /** Kontrak aplikasi (spesifikasi + kriteria penerimaan) dari Studio Aplikasi Pro,
   * atau metadata spesifik hasil chat (dapat berupa Record<string, unknown>). */
  spec?: AppSpec | Record<string, unknown>;
}

const KEY = 'superai.apps.v1';
const DATA_KEY = 'superai.appdata.v1';
const MAX_APPS = 8;
const MAX_TURNS = 8;
const MAX_REVISIONS = 6;

export function loadApps(): AppProject[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(workspaceKey(KEY));
    const list = raw ? (JSON.parse(raw) as AppProject[]) : [];
    return Array.isArray(list) ? list.filter((a) => a && typeof a.html === 'string') : [];
  } catch {
    return [];
  }
}

export function saveApp(app: AppProject): AppProject[] {
  const next = [{ ...app, updatedAt: Date.now() }, ...loadApps().filter((a) => a.id !== app.id)].slice(0, MAX_APPS);
  try {
    localStorage.setItem(workspaceKey(KEY), JSON.stringify(next));
  } catch {
    /* penyimpanan browser penuh — project lama tetap ada di layar */
  }
  return next;
}

export function removeApp(id: string): AppProject[] {
  const next = loadApps().filter((a) => a.id !== id);
  try {
    localStorage.setItem(workspaceKey(KEY), JSON.stringify(next));
    clearAppData(id);
  } catch {
    /* abaikan */
  }
  return next;
}

export const trimHistory = (m: AppProject['messages']) => m.slice(-MAX_TURNS);

export function appTitle(prompt: string): string {
  const clean = prompt.replace(/\s+/g, ' ').trim();
  return (clean.slice(0, 44) || 'Aplikasi tanpa judul') + (clean.length > 44 ? '…' : '');
}

/**
 * Model gratis sering menambahkan kalimat pengantar atau blok contoh kecil.
 * Blok kode terpanjang yang diambil, karena itulah biasanya berkas aplikasinya.
 */
export function extractHtml(src: string): { html: string; truncated: boolean } {
  const open = /```[a-zA-Z0-9]*[ \t]*\r?\n/g;
  const blocks: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = open.exec(src))) {
    const start = m.index + m[0].length;
    const close = src.indexOf('```', start);
    if (close < 0) return finalize(src.slice(start), true);
    blocks.push(src.slice(start, close));
    open.lastIndex = close + 3;
  }
  if (!blocks.length) {
    const bare = /<(?:!doctype|html)[\s\S]*/i.exec(src);
    return bare ? finalize(bare[0], false) : { html: '', truncated: false };
  }
  return finalize(blocks.sort((a, b) => b.length - a.length)[0], false);
}

function finalize(body: string, truncated: boolean): { html: string; truncated: boolean } {
  const from = /<(?:!doctype|html)/i.exec(body)?.index ?? 0;
  const html = body.slice(from).trim();
  return { html, truncated: truncated || !/<\/html\s*>/i.test(html) };
}

/** Lanjutan dari potongan yang terpotong: ambil teks mentah setelah pagar, tanpa cari </html>. */
export function extractFragment(src: string): string {
  const open = /```[a-zA-Z0-9]*[ \t]*\r?\n/.exec(src);
  const body = open ? src.slice(open.index + open[0].length) : src.replace(/^```[a-zA-Z0-9]*[ \t]*\r?\n?/, '');
  return body.replace(/```\s*$/, '').trim();
}

/**
 * Model gratis sering menulis literal regEx dengan backslash ganda (\\d) sehingga pola
 * itu mencari tanda backslash sungguhan, bukan angka. Dituliskan ulang di dalam
 * literal regEx saja — string biasa tidak boleh tersentuh.
 */
const REGEX_LITERAL = /([=(,:[!&|?{};+\-*%^~<>\s])(\/(?:[^/\n\\]|\\.)+\/[gimsuy]*)/g;

export function repairRegexEscapes(html: string): { html: string; fixed: number } {
  let fixed = 0;
  const out = html.replace(REGEX_LITERAL, (_m, pre: string, lit: string) => {
    const body = lit.replace(/\\\\+([dswbntxf.,+*?(){}|^\$-])/g, '\\$1');
    if (body !== lit) fixed++;
    return pre + body;
  });
  return { html: out, fixed };
}

/**
 * Pemeriksa statis ringan untuk kode hasil model. Dua galat yang paling sering muncul
 * pada model gratis: regex tertulis dengan backslash ganda dan handler yang mencari
 * elemen dengan id yang tidak pernah dibuat.
 */
export function lintHtml(html: string): string[] {
  const out: string[] = [];
  if (/\\\\[dswb]/.test(html)) out.push('RegEx memakai backslash ganda (contoh \\\\d) sehingga tidak akan pernah cocok. Tekan "Periksa bug" untuk memperbaikinya.');
  if (/\b(?:TODO|FIXME|sisanya sama|\.\.\.(?:\s*(?:dan|and))?\s*(?:dst|etc))/i.test(html)) out.push('Ada tanda placeholder: sebagian kode kemungkinan belum ditulis.');

  const wanted = new Set<string>();
  const byId = /getElementById\(\s*['"]([^'"]+)['"]\s*\)/g;
  const byHash = /querySelector(?:All)?\(\s*['"]#([A-Za-z0-9_\-:.]+)['"]\s*\)/g;
  let m: RegExpExecArray | null;
  while ((m = byId.exec(html))) wanted.add(m[1]);
  while ((m = byHash.exec(html))) wanted.add(m[1]);
  const present = new Set<string>();
  const counts = new Map<string, number>();
  const ids = /\sid=["']([^"']+)["']/g;
  while ((m = ids.exec(html))) {
    present.add(m[1]);
    counts.set(m[1], (counts.get(m[1]) || 0) + 1);
  }
  const missing = Array.from(wanted).filter((id) => !present.has(id));
  if (missing.length) out.push(`Kode memanggil elemen yang tidak ada: ${missing.slice(0, 4).join(', ')}.`);
  const ganda = Array.from(wanted).filter((id) => (counts.get(id) || 0) > 1);
  if (ganda.length) out.push(`Ada id ganda yang dipakai JavaScript: ${ganda.slice(0, 4).join(', ')} — getElementById hanya mengenai elemen pertama, jadi bagian lain tidak ikut berubah.`);

  return out;
}

/** Isi penyimpanan yang disuntikkan ke pratinjau saat dimulai. */
export interface AppSeed {
  ls: Record<string, string>;
  ss: Record<string, string>;
}

/**
 * Iframe pratinjau berjalan dalam sandbox tanpa asal sendiri, jadi localStorage asli
 * melempar SecurityError. Jembatan penyimpanan menamainya dan menuliskan isinya ke
 * perangkat per proyek, sehingga data aplikasi hasil AI tetap ada setelah dimuat ulang.
 */
type AppData = Record<string, AppSeed>;

const MAX_VALUE = 100_000;

function readData(): AppData {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(workspaceKey(DATA_KEY));
    const all = raw ? (JSON.parse(raw) as AppData) : {};
    return all && typeof all === 'object' ? all : {};
  } catch {
    return {};
  }
}

function writeData(all: AppData) {
  try {
    localStorage.setItem(workspaceKey(DATA_KEY), JSON.stringify(all));
  } catch {
    /* kuota perangkat penuh — data tetap hidup di dalam pratinjau */
  }
}

/** Isi penyimpanan sebuah aplikasi: { localStorage: {...}, sessionStorage: {...} } */
export function loadAppData(id: string): AppSeed {
  const bucket = readData()[id];
  return { ls: bucket?.ls || {}, ss: bucket?.ss || {} };
}

export function writeAppData(id: string, store: 'ls' | 'ss', key: string, value: string | null): AppSeed {
  const all = readData();
  const bucket: AppSeed = { ls: { ...(all[id]?.ls || {}) }, ss: { ...(all[id]?.ss || {}) } };
  const target = store === 'ss' ? bucket.ss : bucket.ls;
  if (key === '*') Object.keys(target).forEach((k) => delete target[k]);
  else if (value === null) delete target[key];
  else if (value.length <= MAX_VALUE) target[key] = value;
  all[id] = bucket;
  writeData(all);
  return bucket;
}

/**
 * Kembalikan spec sebagai AppSpec bila tersedia, null bila berupa metadata biasa
 * (Record<string, unknown>) atau tidak ada. Dipakai oleh panel kontrak di AppStudio.
 */
export function appSpecOrNull(app: AppProject | null | undefined): AppSpec | null {
  if (!app?.spec) return null;
  if ('title' in app.spec && 'checks' in app.spec) {
    // Kontrak sah dari Studio Aplikasi Pro.
    return app.spec as AppSpec;
  }
  // Metadata hasil chat — bukan kontrak yang bisa ditampilkan di panel.
  return null;
}

export function clearAppData(id: string): AppSeed {
  const all = readData();
  delete all[id];
  writeData(all);
  return { ls: {}, ss: {} };
}

/** Menyimpan berkas lama sebagai versi yang bisa dikembalikan, maksimal MAX_REVISIONS. */
export function withRevision(prev: AppProject | null, html: string, note: string): AppRevision[] {
  if (!prev) return [];
  if (prev.html === html) return prev.history || [];
  const entry: AppRevision = { html: prev.html, note, ts: Date.now() };
  return [entry, ...(prev.history || [])].slice(0, MAX_REVISIONS);
}
