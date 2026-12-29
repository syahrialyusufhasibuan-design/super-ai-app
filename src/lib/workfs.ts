/**
 * Ruang kerja multi-berkas untuk Coder Agent. AI menulis berkas satu per satu (tulisan pendek
 * tidak terpotong pada penyedia gratis), lalu berkas-berkas itu dirakit jadi satu dokumen
 * pratinjau: CSS dan JS lokal di-inline sehingga tetap jalan di iframe bersandbox.
 */
import { lintHtml } from './apps';
import { workspaceKey } from './profiles';
import type { CoderPlan } from './code-plan';
import type { PublishInfo } from './types';

export interface WsFile {
  path: string;
  content: string;
}

export interface CoderStep {
  at: number;
  who: 'ai' | 'sistem';
  text: string;
}

export interface CoderProject {
  id: string;
  name: string;
  prompt: string;
  files: WsFile[];
  steps: CoderStep[];
  messages: { role: 'user' | 'assistant'; content: string }[];
  rules?: string;
  ignore?: string;
  planMode?: boolean;
  plan?: CoderPlan | null;
  /** Situs HTTPS terakhir tempat rakitan ini diterbitkan lewat tombol Publikasikan. */
  publish?: PublishInfo;
  updatedAt: number;
}

const KEY = 'superai.coder.v1';
const MAX_PROJECTS = 6;
const MAX_FILES = 30;
const MAX_FILE_BYTES = 40_000;
const MAX_STEPS = 120;
export const MAX_TURNS = 8;

const EXT = /\.(html?|css|js|mjs|json|md|txt|csv|svg)$/i;
const ENTRY = /(^|\/)(index\.html?|main\.html?|app\.html?)$/i;

export function loadCoders(): CoderProject[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(workspaceKey(KEY));
    const list = raw ? (JSON.parse(raw) as CoderProject[]) : [];
    if (!Array.isArray(list)) return [];
    return list
      .filter((p) => p && typeof p.id === 'string' && Array.isArray(p.files))
      .map((p) => ({
        ...p,
        files: clampFiles(p.files),
        rules: typeof p.rules === 'string' ? p.rules.slice(0, 8000) : '',
        ignore: typeof p.ignore === 'string' ? p.ignore.slice(0, 4000) : '',
        planMode: Boolean(p.planMode),
        plan: clampPlan(p.plan),
        publish:
          p.publish && typeof p.publish.siteId === 'string' && typeof p.publish.url === 'string'
            ? { siteId: p.publish.siteId, url: p.publish.url, at: Number(p.publish.at) || 0 }
            : undefined,
      }));
  } catch {
    return [];
  }
}

export function saveCoder(project: CoderProject): CoderProject[] {
  const next = [
    {
      ...project,
      files: clampFiles(project.files),
      steps: project.steps.slice(-MAX_STEPS),
      rules: typeof project.rules === 'string' ? project.rules.slice(0, 8000) : '',
      ignore: typeof project.ignore === 'string' ? project.ignore.slice(0, 4000) : '',
      planMode: Boolean(project.planMode),
      plan: clampPlan(project.plan),
      updatedAt: Date.now(),
    },
    ...loadCoders().filter((p) => p.id !== project.id),
  ].slice(0, MAX_PROJECTS);
  try {
    localStorage.setItem(workspaceKey(KEY), JSON.stringify(next));
  } catch {
    /* penyimpanan perangkat penuh — pekerjaan yang lama tetap ada di layar */
  }
  return next;
}

export function removeCoder(id: string): CoderProject[] {
  const next = loadCoders().filter((p) => p.id !== id);
  try {
    localStorage.setItem(workspaceKey(KEY), JSON.stringify(next));
  } catch {
    /* abaikan */
  }
  return next;
}

function clampFiles(files: WsFile[]): WsFile[] {
  return files.filter((f) => f && typeof f.path === 'string' && typeof f.content === 'string' && f.content.length <= MAX_FILE_BYTES * 2).slice(0, MAX_FILES);
}

function clampPlan(value: CoderPlan | null | undefined): CoderPlan | null {
  if (!value || typeof value.goal !== 'string' || !Array.isArray(value.items) || !Array.isArray(value.acceptance)) return null;
  const now = Date.now();
  return {
    goal: value.goal.slice(0, 500),
    items: value.items
      .filter((item) => item && typeof item.title === 'string' && item.title.trim())
      .slice(0, 20)
      .map((item, index) => ({
        id: typeof item.id === 'string' && item.id ? item.id : `langkah-${index + 1}`,
        title: item.title.slice(0, 240),
        status: item.status === 'done' || item.status === 'doing' ? item.status : 'todo',
        ...(typeof item.note === 'string' && item.note ? { note: item.note.slice(0, 1200) } : {}),
      })),
    acceptance: value.acceptance
      .filter((item): item is string => typeof item === 'string' && Boolean(item.trim()))
      .slice(0, 12)
      .map((item) => item.slice(0, 300)),
    createdAt: Number.isFinite(value.createdAt) ? value.createdAt : now,
    updatedAt: Number.isFinite(value.updatedAt) ? value.updatedAt : now,
  };
}

export function coderTitle(prompt: string): string {
  const clean = prompt.replace(/\s+/g, ' ').trim();
  return (clean.slice(0, 44) || 'Proyek tanpa judul') + (clean.length > 44 ? '…' : '');
}

/** Path selalu relatif, tanpa `..`, dan hanya ekstensi kode yang boleh ditulis. */
export function sanitizePath(raw: string): string {
  const p = String(raw || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/\/+/g, '/')
    .replace(/^\.\//, '')
    .replace(/^\/+/, '');
  if (!p || p.includes('..') || p.length > 90) return '';
  if (!EXT.test(p)) return '';
  if (!/^[A-Za-z0-9._\- /]+$/.test(p)) return '';
  return p;
}

export function fileOf(files: WsFile[], path: string): WsFile | undefined {
  const want = path.toLowerCase();
  return files.find((f) => f.path.toLowerCase() === want);
}

export type WriteResult = { ok: true; files: WsFile[]; note: string } | { ok: false; note: string };

export function writeFile(files: WsFile[], path: string, content: string, append = false): WriteResult {
  const clean = sanitizePath(path);
  if (!clean) return { ok: false, note: `Path tidak diizinkan: "${path}". Pakai path relatif seperti index.html atau assets/app.js.` };
  const existing = fileOf(files, clean);
  const body = append ? `${existing ? existing.content : ''}${content}` : content;
  if (body.length > MAX_FILE_BYTES) return { ok: false, note: `${clean} terlalu besar (${body.length} karakter; maks ${MAX_FILE_BYTES}). Potong jadi beberapa berkas kecil.` };
  if (!existing && !append && files.length >= MAX_FILES) return { ok: false, note: `Maksimum ${MAX_FILES} berkas tercapai.` };
  const next = existing
    ? files.map((f) => (f === existing ? { ...f, content: body } : f))
    : [...files, { path: clean, content: body }];
  return { ok: true, files: next, note: `${clean} ${append ? 'ditambah' : 'ditulis'} — ${body.length.toLocaleString('id-ID')} karakter, ${body.split('\n').length} baris.` };
}

export function deleteFile(files: WsFile[], path: string): { files: WsFile[]; note: string } {
  const target = fileOf(files, path);
  if (!target) return { files, note: `Berkas ${path} tidak ada.` };
  return { files: files.filter((f) => f !== target), note: `${target.path} dihapus.` };
}

export function listTree(files: WsFile[]): string {
  if (!files.length) return '(ruang kerja kosong)';
  return files
    .slice()
    .sort((a, b) => a.path.localeCompare(b.path))
    .map((f) => `${f.path} — ${f.content.length.toLocaleString('id-ID')} karakter, ${f.content.split('\n').length} baris`)
    .join('\n');
}

/** Rujukan lokal (bukan http, data:, #, mailto) di dalam HTML. */
export function localRefs(html: string): string[] {
  const out: string[] = [];
  const re = /(?:href|src)\s*=\s*["']([^"'<>]+)["']/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const raw = m[1].trim();
    if (/^(https?:|data:|blob:|#|mailto:|javascript:|\/\/)/i.test(raw)) continue;
    const clean = sanitizePath(raw.split('?')[0].split('#')[0]);
    if (clean) out.push(clean);
  }
  return Array.from(new Set(out));
}

function inlineable(path: string): 'css' | 'js' | 'json' | null {
  if (/\.css$/i.test(path)) return 'css';
  if (/\.(m?js)$/i.test(path)) return 'js';
  if (/\.json$/i.test(path)) return 'json';
  return null;
}

function esc(code: string): string {
  // "</" di dalam <script>/<style> akan menutup tagnya lebih awal.
  return code.replace(/<\/(script|style)/gi, '<\\/$1');
}

export function entryFile(files: WsFile[]): WsFile | null {
  const html = files.filter((f) => /\.html?$/i.test(f.path));
  if (!html.length) return null;
  return html.find((f) => ENTRY.test(f.path)) || html.sort((a, b) => b.content.length - a.content.length)[0];
}

/** Rakit berkas jadi satu dokumen: link/script lokal diganti isinya dari ruang kerja. */
export function composeDoc(files: WsFile[]): { doc: string; entry: string; inlined: string[]; missing: string[] } {
  const entry = entryFile(files);
  if (!entry) return { doc: '', entry: '', inlined: [], missing: [] };
  const inlined: string[] = [];
  const missing = localRefs(entry.content).filter((p) => !fileOf(files, p));
  const doc = entry.content.replace(
    /<(link[^>]*?)|(script[^>]*?)>/gi,
    (tag) => {
      const isLink = /^\s*link/i.test(tag);
      const attr = /(?:href|src)\s*=\s*["']([^"']+)["']/i.exec(tag);
      if (!attr) return tag;
      const path = sanitizePath(attr[1].split('?')[0].split('#')[0]);
      if (!path) return tag;
      const kind = inlineable(path);
      if (!kind) return tag;
      const file = fileOf(files, path);
      if (!file) return tag;
      inlined.push(path);
      if (isLink) return `<style>\n${esc(file.content)}\n</style>`;
      const mod = /type\s*=\s*["']module["']/i.test(tag) || /^\s*(?:import|export)\b/m.test(file.content);
      if (kind === 'json') return `<script type="application/json" data-path="${path}">${esc(JSON.stringify(file.content))}</script>`;
      return `<script${mod ? ' type="module"' : ''} data-path="${path}">\n${esc(file.content)}\n</script>`;
    },
  );
  return { doc, entry: entry.path, inlined: Array.from(new Set(inlined)), missing };
}

/**
 * Pemeriksaan sebelum kode dijalankan: sintaks tiap berkas JS/HTML dirakit, rujukan yang hilang,
 * plus lint HTML. Ini yang membuat agen bisa melihat kesalahannya sendiri tanpa manusia.
 */
export function checkWorkspace(files: WsFile[]): string[] {
  const problems: string[] = [];
  for (const f of files) {
    if (/\.(m?js)$/i.test(f.path)) {
      const err = jsSyntax(f.content);
      if (err) problems.push(`${f.path}: ${err}`);
    }
  }
  const composed = composeDoc(files);
  if (!composed.doc) problems.push('Belum ada berkas .html — pratinjau tidak bisa ditampilkan.');
  if (composed.missing.length) problems.push(`Rujukan tanpa berkas di ruang kerja: ${composed.missing.slice(0, 6).join(', ')}.`);
  if (composed.doc) {
    for (const p of lintHtml(composed.doc)) problems.push(`${composed.entry}: ${p}`);
    if (!/<\/html\s*>/i.test(composed.doc)) problems.push(`${composed.entry}: berkas belum ditutup </html> — kemungkinan penulisannya terpotong.`);
  }
  return problems;
}

/** Kompilasi tanpa eksekusi: menangkap syntax error sebelum kode sempat berjalan. */
export function jsSyntax(code: string): string {
  if (/^\s*$/.test(code)) return '';
  if (/^\s*(?:import|export)\b/m.test(code)) return '';
  try {
    new Function(code);
    return '';
  } catch (e) {
    return e instanceof Error ? `${e.name}: ${e.message}` : String(e);
  }
}

/** Ringkasan ruang kerja yang ditempel ke prompt supaya AI tahu isi kerjanya. */
export function workspaceBrief(files: WsFile[]): string {
  if (!files.length) return 'RUANG KERJA: kosong.';
  const lines = files.slice().sort((a, b) => a.path.localeCompare(b.path)).map((f) => `- ${f.path} (${f.content.split('\n').length} baris)`);
  return `RUANG KERJA SAAT INI:\n${lines.join('\n')}`;
}
