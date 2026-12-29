/**
 * Protokol aksi Coder Agent. Model menjawab dengan aksi baris (`@@write path=...`), bukan
 * prosa; aksinya dijalankan pada ruang kerja, hasilnya dikirim balik sebagai observasi,
 * lalu model melanjutkan — loop yang sama yang dipakai agen koder berbayar, di sini gratis.
 */
import { streamChat } from './client';
import { checkWorkspace, composeDoc, deleteFile, fileOf, listTree, sanitizePath, writeFile, workspaceBrief, type CoderStep, type WsFile } from './workfs';
import { buildWorkspaceIndex, repoMap, searchWorkspace, symbolsFor, type WorkspaceIndex } from './code-index';
import { scanWorkspaceSecurity, securityScanSummary } from './security-scan';
import { makePlan, parsePlan, planBrief, type CoderPlan } from './code-plan';
import type { Settings } from './types';

export type ActionType = 'write' | 'append' | 'edit' | 'delete' | 'read' | 'ls' | 'check' | 'run' | 'test' | 'done' | 'search' | 'symbols' | 'index' | 'scan' | 'plan';

export interface Action {
  type: ActionType;
  path: string;
  body: string;
  query?: string;
  limit?: number;
}

export interface AgentProposal {
  type: 'write' | 'append' | 'edit' | 'delete' | 'run';
  path: string;
  before: string | null;
  after: string | null;
  summary: string;
}

const ALIAS: Record<string, ActionType> = {
  write: 'write',
  tulis: 'write',
  create: 'write',
  buat: 'write',
  append: 'append',
  tambah: 'append',
  edit: 'edit',
  ubah: 'edit',
  patch: 'edit',
  delete: 'delete',
  hapus: 'delete',
  rm: 'delete',
  read: 'read',
  baca: 'read',
  show: 'read',
  ls: 'ls',
  list: 'ls',
  lihat: 'ls',
  cek: 'check',
  check: 'check',
  lint: 'check',
  run: 'run',
  coba: 'run',
  eval: 'run',
  test: 'test',
  uji: 'test',
  finish: 'done',
  selesai: 'done',
  done: 'done',
  search: 'search',
  cari: 'search',
  find: 'search',
  symbols: 'symbols',
  simbol: 'symbols',
  index: 'index',
  map: 'index',
  peta: 'index',
  scan: 'scan',
  security: 'scan',
  keamanan: 'scan',
  plan: 'plan',
  todo: 'plan',
  rencana: 'plan',
};

const ACTION_RE = /^@@\s*([A-Za-z_]+)\b(.*)$/;

function attrs(rest: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /([a-z_]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|(\S+))/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(rest))) out[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? '';
  return out;
}

/** Ambil isi aksi sampai baris @@ berikutnya; pagar kode model diabaikan. */
export function parseActions(text: string): Action[] {
  const lines = String(text || '').split(/\r?\n/);
  const out: Action[] = [];
  let cur: { type: ActionType; path: string; body: string[]; query?: string; limit?: number } | null = null;
  const flush = () => {
    if (!cur) return;
    const body = cur
      .body
      .join('\n')
      .replace(/^[ \t]*```[a-zA-Z0-9]*[ \t]*\r?\n/, '')
      .replace(/\r?\n?[ \t]*```[ \t]*\r?\n?$/, '')
      .replace(/^\s+|\s+$/g, '');
    out.push({ type: cur.type, path: cur.path, body, query: cur.query, limit: cur.limit });
    cur = null;
  };
  for (const line of lines) {
    const m = ACTION_RE.exec(line.trim());
    if (m) {
      flush();
      const type = ALIAS[m[1].toLowerCase()];
      if (!type) continue;
      const a = attrs(m[2] || '');
      const limit = Number.parseInt(a.limit || '12', 10);
      cur = {
        type,
        path: sanitizePath(a.path || a.file || a.to || ''),
        query: (a.query || a.q || '').slice(0, 300),
        limit: Number.isFinite(limit) ? Math.max(1, Math.min(30, limit)) : 12,
        body: [],
      };
      continue;
    }
    if (cur) cur.body.push(line);
  }
  flush();
  return out;
}

const FENCE = /```[ \t]*([a-zA-Z0-9+-]*)[ \t]*\r?\n([\s\S]*?)(?:```|$)/;
const BY_LANG: Record<string, string> = {
  html: 'index.html',
  htm: 'index.html',
  css: 'styles.css',
  js: 'app.js',
  javascript: 'app.js',
  mjs: 'app.js',
  json: 'data.json',
  md: 'README.md',
  markdown: 'README.md',
  txt: 'catatan.txt',
};

/**
 * Model gratis sering mengabaikan protokol @@ dan menulis kodenya telanjang. Daripada satu
 * jatah kuota terbuang sia-sia, balasannya diambil sebagai berkas lalu loop lanjut normal.
 */
export function salvage(text: string): Action[] {
  const t = String(text || '').trim();
  if (!t) return [];
  const m = FENCE.exec(t);
  const body = (m ? m[2] : t).trim();
  if (body.length < 40) return [];
  const bare = /^<!doctype\s+html/i.test(body) || /^<html[\s>]/i.test(body);
  if (!m && !bare) return [];
  const path = bare || /<html[\s>]/i.test(body) ? 'index.html' : BY_LANG[(m ? m[1] : '').toLowerCase()] || '';
  if (!path) return [];
  return [{ type: 'write', path, body }];
}

export interface CoderTools {
  /** Jalankan potongan kode di pratinjau hidup dan kembalikan apa yang dikumpulkannya. */
  run(body: string): Promise<string>;
  /** Uji otomatis sungguhan: form diisi, tombol ditekan, layout HP diaudit. */
  test(): Promise<string>;
}

export interface ExecuteContext {
  ignore?: string;
  plan?: CoderPlan | null;
  onPlan?: (plan: CoderPlan) => void;
  approve?: (proposal: AgentProposal) => Promise<boolean>;
}

/** Satu langkah eksekusi: aksi dikerjakan pada salinan berkas, laporannya untuk model. */
export async function execute(
  actions: Action[],
  files: WsFile[],
  tools: CoderTools,
  context: ExecuteContext = {},
): Promise<{ files: WsFile[]; report: string[]; done: boolean }> {
  let work = files;
  let index = buildWorkspaceIndex(work, context.ignore);
  let plan = context.plan ?? null;
  const report: string[] = [];
  let done = false;
  const commit = (next: WsFile[]) => {
    work = next;
    index = buildWorkspaceIndex(work, context.ignore);
  };
  const izinkan = async (type: AgentProposal['type'], path: string, before: string | null, after: string | null, summary: string) => {
    if (!context.approve) return true;
    try {
      return await context.approve({ type, path, before, after, summary });
    } catch {
      return false;
    }
  };
  const catatKeamanan = (path: string) => {
    const target = fileOf(work, path);
    const result = scanWorkspaceSecurity(target ? [target] : []);
    const related = result.findings.slice(0, 2);
    if (related.length) report.push(`pemindai lokal setelah perubahan ${path}:\n${related.map((f) => `- ${f.severity.toUpperCase()} ${f.category} (${f.cwe}) baris ${f.line}: ${f.remediation}`).join('\n')}`);
  };

  for (const a of actions) {
    if (a.type === 'done') {
      done = true;
      report.push(`selesai: ${a.body.trim().slice(0, 300) || '(tanpa keterangan)'}`);
      continue;
    }
    if (a.type === 'plan') {
      const next = parsePlan(a.body, plan);
      if (!next) {
        report.push('rencana: GAGAL — tulis minimal satu item "- [ ] judul langkah"; boleh tambahkan GOAL: dan ACCEPT:.');
      } else {
        plan = next;
        context.onPlan?.(next);
        report.push(`rencana diperbarui: ${next.items.filter((i) => i.status === 'done').length}/${next.items.length} selesai. ${planBrief(next).slice(0, 1200)}`);
      }
      continue;
    }
    if (a.type === 'index') {
      report.push(`peta kode:\n${repoMap(index).slice(0, 6000)}`);
      continue;
    }
    if (a.type === 'search') {
      const query = (a.query || a.body).trim();
      if (!query) report.push('pencarian: GAGAL — pakai @@search query="kata kunci".');
      else {
        const hits = searchWorkspace(index, query, a.limit);
        report.push(hits.length ? `pencarian "${query}":\n${hits.map((h) => `${h.path}:${h.line}${h.symbol ? ` [${h.symbol}]` : ''} — ${h.excerpt}`).join('\n')}` : `pencarian "${query}": tidak ada hasil.`);
      }
      continue;
    }
    if (a.type === 'symbols') {
      const query = (a.query || a.body).trim();
      const symbols = symbolsFor(index, a.path || undefined, query || undefined);
      report.push(symbols.length ? `simbol (${symbols.length}):\n${symbols.slice(0, 60).map((s) => `${s.path}:${s.line} ${s.kind} ${s.name}`).join('\n')}` : 'simbol: tidak ada yang cocok.');
      continue;
    }
    if (a.type === 'scan') {
      const result = scanWorkspaceSecurity(work);
      report.push(securityScanSummary(result));
      if (result.findings.length) report.push(result.findings.slice(0, 12).map((f) => `- ${f.severity.toUpperCase()} ${f.path}:${f.line} ${f.category} (${f.cwe}) — ${f.remediation}`).join('\n'));
      continue;
    }
    if (a.type === 'ls') {
      report.push(`ls:\n${listTree(work)}`);
      continue;
    }
    if (a.type === 'check') {
      const problems = checkWorkspace(work);
      const c = composeDoc(work);
      report.push(problems.length ? `check — ${problems.length} masalah:\n- ${problems.join('\n- ')}` : `check — bersih. Entry ${c.entry}, ${c.inlined.length} berkas di-inline.`);
      continue;
    }
    if (a.type === 'test') {
      report.push(`uji:\n${await tools.test()}`);
      continue;
    }
    if (a.type === 'run') {
      if (!(await izinkan('run', 'kode pratinjau', null, a.body, 'Jalankan kode di pratinjau bersandbox.'))) {
        report.push('jalan: DITOLAK pengguna — kode tidak dijalankan.');
      } else {
        report.push(`jalan:\n${await tools.run(a.body)}`);
      }
      continue;
    }
    if (!a.path) {
      report.push(`${a.type}: GAGAL — aksi butuh path="..." yang valid (contoh path="assets/app.js").`);
      continue;
    }
    if (a.type === 'read') {
      const f = fileOf(work, a.path);
      if (!f) report.push(`baca ${a.path}: GAGAL — berkas tidak ada. Isinya:\n${listTree(work)}`);
      else report.push(`baca ${a.path} (${f.content.length} karakter):\n${f.content.slice(0, 8000)}${f.content.length > 8000 ? '\n...dipotong, tulis ulang berkasnya bila perlu berubah semua.' : ''}`);
      continue;
    }
    if (a.type === 'delete') {
      const target = fileOf(work, a.path);
      if (!target) {
        report.push(`hapus ${a.path}: GAGAL — berkas tidak ada.`);
      } else if (!(await izinkan('delete', target.path, target.content, null, `Hapus ${target.path}.`))) {
        report.push(`hapus ${target.path}: DITOLAK pengguna — berkas dipertahankan.`);
      } else {
        const r = deleteFile(work, target.path);
        commit(r.files);
        report.push(r.note);
      }
      continue;
    }
    if (a.type === 'append') {
      const existing = fileOf(work, a.path);
      const r = writeFile(work, a.path, a.body.endsWith('\n') ? a.body : `${a.body}\n`, true);
      if (!r.ok) {
        report.push(`tambah: GAGAL — ${r.note}`);
      } else if (!(await izinkan('append', a.path, existing?.content ?? null, fileOf(r.files, a.path)?.content ?? '', `Tambah isi ${a.path}.`))) {
        report.push(`tambah ${a.path}: DITOLAK pengguna — berkas tidak diubah.`);
      } else {
        commit(r.files);
        report.push(`tambah — ${r.note}`);
        catatKeamanan(a.path);
      }
      continue;
    }
    if (a.type === 'edit') {
      const res = applyEdit(work, a);
      if (!('files' in res)) {
        report.push(res.note);
      } else if (!(await izinkan('edit', a.path, fileOf(work, a.path)?.content ?? '', fileOf(res.files, a.path)?.content ?? '', `Ganti satu blok di ${a.path}.`))) {
        report.push(`edit ${a.path}: DITOLAK pengguna — berkas tidak diubah.`);
      } else {
        commit(res.files);
        report.push(res.note);
        catatKeamanan(a.path);
      }
      continue;
    }
    const existing = fileOf(work, a.path);
    const r = writeFile(work, a.path, a.body);
    if (!r.ok) {
      report.push(`tulis: GAGAL — ${r.note}`);
    } else if (!(await izinkan('write', a.path, existing?.content ?? null, a.body, `${existing ? 'Timpa' : 'Buat'} ${a.path}.`))) {
      report.push(`tulis ${a.path}: DITOLAK pengguna — berkas tidak diubah.`);
    } else {
      commit(r.files);
      report.push(`tulis — ${r.note}`);
      catatKeamanan(a.path);
    }
  }
  return { files: work, report, done };
}

/** Ganti satu blok yang unik; kalau teksnya tidak ketemu, model diberi daftar baris terdekat. */
function applyEdit(work: WsFile[], a: Action): { files: WsFile[]; note: string } | { note: string } {
  const f = fileOf(work, a.path);
  if (!f) return { note: `edit ${a.path}: GAGAL — berkas tidak ada.` };
  const lines = a.body.split('\n');
  const iOld = lines.findIndex((l) => /^-{3,}\s*(lama|old|find|search)\s*$/i.test(l.trim()));
  const iNew = lines.findIndex((l) => /^-{3,}\s*(baru|new|replace|with)\s*$/i.test(l.trim()));
  if (iOld < 0 || iNew < 0 || iNew < iOld) {
    return {
      note: `edit ${a.path}: GAGAL — formatnya harus @@edit path=..., lalu baris ---lama, blok lama, baris ---baru, blok baru.`,
    };
  }
  const find = lines.slice(iOld + 1, iNew).join('\n').replace(/\n+$/, '');
  const replace = lines.slice(iNew + 1).join('\n').replace(/\n+$/, '');
  if (!find) return { note: `edit ${a.path}: GAGAL — blok ---lama kosong.` };
  const hits = f.content.split(find).length - 1;
  if (!hits) return { note: `edit ${a.path}: GAGAL — blok ---lama tidak cocok persis (${find.split('\n').length} baris). Baca berkasnya dulu lalu salin persis, atau tulis ulang seluruh berkas dengan @@write.` };
  if (hits > 1) return { note: `edit ${a.path}: GAGAL — blok ---lama cocok ${hits} kali, perlu lebih spesifik.` };
  const r = writeFile(work, f.path, f.content.replace(find, replace));
  return r.ok ? { files: r.files, note: `edit ${f.path}: 1 blok diganti — ${r.note}` } : { note: `edit ${f.path}: GAGAL — ${r.note}` };
}

export interface LoopOpts {
  task: string;
  files: WsFile[];
  tools: CoderTools;
  settings: Settings;
  maxSteps: number;
  signal: AbortSignal;
  onStep: (s: CoderStep) => void;
  onFiles: (files: WsFile[]) => void;
  onStream: (text: string) => void;
  onQuota: (retryAfterMs: number) => void;
  rules?: string;
  /** Blok memori agen (MEMORY.md + topik) yang ikut ke brief setiap langkah. */
  memory?: string;
  ignore?: string;
  planMode?: boolean;
  plan?: CoderPlan | null;
  onPlan?: (plan: CoderPlan) => void;
  approve?: (proposal: AgentProposal) => Promise<boolean>;
}

export interface LoopResult {
  files: WsFile[];
  done: boolean;
  note: string;
  turns: { role: 'user' | 'assistant'; content: string }[];
}

/** Riwayat agen dibatasi: jawaban panjang cukup dipotong — isi berkas aslinya tetap ada di ruang kerja. */
function keep(text: string): string {
  return text.length > 2600 ? `${text.slice(0, 2600)}\n…(riwayat dipotong)` : text;
}

export async function runAgent(o: LoopOpts): Promise<LoopResult> {
  let files = o.files;
  let index = buildWorkspaceIndex(files, o.ignore);
  let plan = o.plan ?? (o.planMode ? makePlan(o.task, ['@@check bersih.', '@@test lulus pada desktop dan mobile.']) : null);
  if (plan) o.onPlan?.(plan);
  const turns: { role: 'user' | 'assistant'; content: string }[] = [{ role: 'user', content: o.task }];
  let done = false;
  let note = '';
  let attempts = 0;
  let refusals = 0;
  let dead = 0;
  let terse = false;
  let proof: 'belum' | 'gagal' | 'bersih' | 'tanpa' = 'tanpa';
  let broken = false;
  let budget = Math.max(Math.min(o.settings.maxTokens, 4000), 2400);
  o.onStep({ at: Date.now(), who: 'sistem', text: `Misi diterima. ${workspaceBrief(files).split('\n').length - 1} berkas siap dikerjakan.` });

  for (let step = 0; step < o.maxSteps; step++) {
    if (o.signal.aborted) {
      note = 'Dihentikan.';
      break;
    }
    const probs = checkWorkspace(files);
    const rootRules = fileOf(files, 'AGENTS.md')?.content || fileOf(files, 'AGENT.md')?.content || '';
    const rules = [o.rules?.trim() ? `ATURAN PROYEK PENGGUNA:\n${o.rules.trim().slice(0, 8000)}` : '', rootRules ? `AGENTS.md:\n${rootRules.slice(0, 8000)}` : ''].filter(Boolean).join('\n\n');
    const brief =
      `${workspaceBrief(files)}\n${repoMap(index).slice(0, 2400)}\n${rules}\n${planBrief(plan)}` +
      (o.memory?.trim() ? `\n${o.memory.trim().slice(0, 6000)}\n` : '') +
      `\nLANGKAH ${step + 1}/${o.maxSteps}. Kerjakan SATU aksi berikutnya (atau beberapa aksi pendek), tanpa prosa.` +
      (step === 0
        ? '\nALAT TERSEDIA: @@read/@@write/@@append/@@edit/@@delete, @@ls, @@search query="...", @@symbols query="..." path="opsional", @@index, @@scan, @@check, @@run, @@test, @@done, @@plan dengan checklist. Gunakan @@search atau @@symbols sebelum menebak lokasi kode.'
        : '') +
      (o.planMode ? '\nMODE RENCANA AKTIF: perbarui checklist memakai @@plan. Timpa, tambah, edit, hapus, atau jalankan kode akan menunggu persetujuan pengguna; jangan mengulang aksi yang ditolak.' : '') +
      (terse ? '\nMODEL SEDANG SESAK: satu aksi saja, maksimal 40 baris, sisanya @@append di langkah berikutnya.' : '') +
      (probs.length
        ? `\nMASALAH SAAT INI:\n- ${probs.slice(0, 4).join('\n- ')}\nPerbaiki salah satunya. Berkas yang terpotong dilanjutkan dengan @@append path="..." (isi hanya lanjutan), bukan ditulis ulang.`
        : '');
    const messages = [...turns.slice(-8), { role: 'user' as const, content: brief }];
    o.onStep({ at: Date.now(), who: 'sistem', text: `Langkah ${step + 1}: meminta AI…` });
    let reply = '';
    try {
      reply = await once(messages, o, budget);
      attempts = 0;
      dead = 0;
    } catch (e) {
      const err = e as Error & { retryAfterMs?: number };
      if (o.signal.aborted || err?.name === 'AbortError') {
        note = 'Dihentikan.';
        break;
      }
      if (/output.?token.?limit|exhausted its output/i.test(err.message || '') && budget > 1400) {
        budget = Math.max(1400, Math.round(budget / 2));
        o.onStep({ at: Date.now(), who: 'sistem', text: `Model kehabisan anggaran jawaban sebelum selesai — diulang dengan batas ${budget.toLocaleString('id-ID')} token; tulis bagian yang lebih pendek, sisanya @@append.` });
        step--;
        continue;
      }
      const transient = attempts < 2;
      if (transient && /hanya sempat bernalar/i.test(err.message || '')) terse = true;
      if (transient && step + 1 < o.maxSteps) {
        const wait = 7000 * ++attempts;
        o.onStep({
          at: Date.now(),
          who: 'sistem',
          text: `${err.message || 'Penyedia tidak merespons'} — percobaan ulang ${attempts}/2 dalam ${Math.round(wait / 1000)} detik.`,
        });
        await sleep(wait);
        step--;
        continue;
      }
      dead++;
      if (dead < 3 && step + 2 < o.maxSteps) {
        if (turns.length > 4) turns.splice(2, turns.length - 4);
        attempts = 0;
        terse = true;
        o.onStep({ at: Date.now(), who: 'sistem', text: `Langkah ${step + 1} macet (${(err.message || 'penyedia diam').slice(0, 120)}) — riwayat dipangkas supaya permintaan lebih ringan, lanjut ke langkah berikutnya.` });
        continue;
      }
      note = err.message || 'Penyedia gratis tidak merespons.';
      break;
    }
    o.onStep({ at: Date.now(), who: 'ai', text: reply.trim().slice(0, 900) || '(balasan kosong)' });
    const parsed = parseActions(reply);
    const actions = parsed.length ? parsed : salvage(reply);
    if (!actions.length) {
      turns.push({ role: 'assistant', content: keep(reply) });
      turns.push({
        role: 'user',
        content: 'Balasanmu tidak punya aksi. Jangan menulis prosa. Balas dengan satu aksi, contoh:\n@@search query="nama fungsi"\n@@read path="index.html"\n@@write path="index.html"\n<!doctype html>...\n@@check',
      });
      continue;
    }
    const exec = await execute(actions, files, o.tools, {
      ignore: o.ignore,
      plan,
      onPlan: (next) => {
        plan = next;
        o.onPlan?.(next);
      },
      approve: o.approve,
    });
    files = exec.files;
    index = buildWorkspaceIndex(files, o.ignore);
    o.onFiles(files);
    turns.push({ role: 'assistant', content: keep(reply) });
    const log = parsed.length ? exec.report : [...exec.report, 'catatan: balasannya tidak memakai @@write — kodenya tetap diselamatkan jadi berkas. Mulai sekarang tulis aksi @@write path="..." lebih dulu, lalu @@check.'];
    turns.push({ role: 'user', content: `HASIL AKSI:\n${log.join('\n').slice(0, 6000)}` });
    o.onStep({ at: Date.now(), who: 'sistem', text: log.join('\n').slice(0, 900) });
    if (exec.report.some((r) => /^(tulis|tambah|edit)\b/.test(r) && !/GAGAL/.test(r))) proof = 'belum';
    broken = exec.report.some((r) => !r.startsWith('uji:') && /GAGAL/.test(r));
    const uji = exec.report.find((r) => r.startsWith('uji:'));
    if (uji) proof = /GAGAL/.test(uji) ? 'gagal' : 'bersih';
    if (exec.done) {
      const blockers = [
        ...checkWorkspace(files),
        ...(o.planMode && !plan?.items.length
          ? ['Rencana belum memiliki checklist. Buat minimal satu langkah dengan @@plan sebelum menyatakan selesai.']
          : []),
        ...(o.planMode && plan?.items.length && plan.items.some((item) => item.status !== 'done')
          ? [`Rencana belum selesai (${plan.items.filter((item) => item.status === 'done').length}/${plan.items.length}). Perbarui status dengan @@plan setelah setiap langkah benar-benar selesai.`]
          : []),
        ...(proof === 'bersih'
          ? []
          : [
              proof === 'tanpa'
                ? 'Belum ada @@test pada sesi ini — jalankan @@test sebagai buktinya lebih dulu.'
                : proof === 'belum'
                  ? 'Berkas berubah sejak uji terakhir — jalankan @@test lagi sebagai buktinya.'
                  : 'Uji otomatis terakhir masih punya langkah yang GAGAL.',
            ]),
        ...(broken ? ['Ada aksi yang GAGAL di langkah terakhir — ulangi aksi itu dengan format yang benar.'] : []),
      ];
      if (blockers.length && refusals < 2) {
        refusals++;
        turns.push({
          role: 'user',
          content: `JANGAN @@done dulu — masih ada:\n- ${blockers.slice(0, 5).join('\n- ')}\nPerbaiki dengan @@edit path="..." (atau @@write ulang berkasnya), lalu @@test lagi; kalau laporan uji bersih baru @@done.`,
        });
        o.onStep({ at: Date.now(), who: 'sistem', text: `Belum boleh mengaku selesai — ${blockers.length} bukti masih kurang. Agen disuruh memperbaiki lalu menguji ulang.` });
        continue;
      }
      done = true;
      note = blockers.length ? `Selesai atas perintah AI, dengan ${blockers.length} catatan yang masih terbuka.` : 'Selesai atas perintah AI.';
      break;
    }
  }
  if (!done && !note) note = `Batas ${o.maxSteps} langkah tercapai — pekerjaan tersimpan, bisa dilanjutkan.`;
  return { files, done, note, turns: turns.slice(-16) };
}

type Turn = { role: 'user' | 'assistant'; content: string };

function once(messages: Turn[], o: LoopOpts, budget: number): Promise<string> {
  return new Promise((resolve, reject) => {
    let out = '';
    o.onStream('');
    streamChat(
      { messages, mode: 'coder', lean: true, settings: { ...o.settings, maxTokens: budget, temperature: Math.min(o.settings.temperature, 0.5) } },
      {
        onDelta: (t) => {
          out += t;
          o.onStream(out);
        },
        onDone: () => resolve(out),
        onError: (msg, retryAfterMs) => {
          const e = new Error(msg) as Error & { retryAfterMs?: number };
          e.retryAfterMs = retryAfterMs;
          reject(e);
        },
      },
      o.signal,
    ).catch(reject);
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

