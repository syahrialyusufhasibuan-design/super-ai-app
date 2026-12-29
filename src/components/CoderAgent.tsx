'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Ban, Boxes, Check, Download, FileCode2, FolderTree, Loader2, Paperclip, Play, RefreshCw, Rocket, RotateCcw, Save, Sparkles, Terminal, Trash2, Upload, X } from 'lucide-react';
import { generateAiCode } from '@/lib/ai-code';
import { CoderEditor, CoderHistoryPanel, CoderPlanPanel, CoderSearchPanel, CoderSecurityPanel } from '@/components/CoderIntelligence';
import { buildWorkspaceIndex } from '@/lib/code-index';
import { captureCheckpoint } from '@/lib/code-history';
import { makePlan, type CoderPlan } from '@/lib/code-plan';
import { scanWorkspaceSecurity } from '@/lib/security-scan';
import { makePreviewDoc, openBridge, runInPreview } from '@/lib/app-bridge';
import { runMobileAudit, runQa, summarize, type QaReport, type QaStep } from '@/lib/app-qa';
import { loadAppData, writeAppData, type AppSeed } from '@/lib/apps';
import { checkWorkspace, composeDoc, fileOf, listTree, sanitizePath, saveCoder, loadCoders, removeCoder, coderTitle, writeFile, type CoderProject, type CoderStep, type WsFile } from '@/lib/workfs';
import { runAgent, type AgentProposal, type CoderTools } from '@/lib/agent';
import { memoryPrompt } from '@/lib/nexus';
import { downloadPwaZip } from '@/lib/pwa-export';
import { publishPwa, type PublishResult } from '@/lib/publish';
import PublishPanel from './PublishPanel';
import { downloadReport, parseProjectJson, readProjectFile, safeFileName, uniqueProjectId } from '@/lib/file-io';;
import { TEMPLATES, withTemplate } from '@/lib/templates';
import { usePromptSeed } from '@/lib/hooks';
import { useWorkspaceAttachments, WorkspaceAttachmentDock } from '@/components/WorkspaceAttachments';
import { useStudioSendResult } from '@/components/SendToServiceBar';
import type { PromptSeed, Settings } from '@/lib/types';
import { useStudioUndo } from '@/lib/studio-undo';

interface Log {
  level: string;
  text: string;
  at: number;
}

const EMPTY_SEED: AppSeed = { ls: {}, ss: {} };

const PRESETS = [
  'Aplikasi inventaris kantor: index.html + styles.css + app.js + data contoh, tabel barang, form tambah dengan validasi, cari, dan total nilai.',
  'Aplikasi pencatat kunjungan warga: form nama/tujuan/nomor HP/tanggal, tabel hasil, filter cari, unduhan CSV, penyimpanan localStorage.',
  'Aplikasi rekap iuran bulanan: berkas terpisah untuk gaya, logika, dan data; hitung total, tandai lunas, dan tampilkan laporan per bulan.',
];

export default function CoderAgent({
  settings,
  onQuota,
  seed: promptSeed,
  onSeedApplied,
}: {
  settings: Settings;
  onQuota: (ms: number) => void;
  seed?: PromptSeed | null;
  onSeedApplied?: () => void;
}) {
  usePromptSeed(promptSeed, (t) => setTask(t), onSeedApplied);
  const [projects, setProjects] = useState<CoderProject[]>([]);
  const { pushUndo } = useStudioUndo();
  const [projectId, setProjectId] = useState<string>('');
  const [task, setTask] = useState('');
  const [maxSteps, setMaxSteps] = useState(10);
  const [running, setRunning] = useState(false);
  const [steps, setSteps] = useState<CoderStep[]>([]);
  const [files, setFiles] = useState<WsFile[]>([]);
  const [stream, setStream] = useState('');
  const [view, setView] = useState<'preview' | 'files' | 'log' | 'uji' | 'search' | 'plan' | 'history' | 'security'>('preview');
  const [picked, setPicked] = useState('');
  const [rules, setRules] = useState('');
  const [ignore, setIgnore] = useState('');
  const [planMode, setPlanMode] = useState(false);
  const [plan, setPlan] = useState<CoderPlan | null>(null);
  const [pendingApproval, setPendingApproval] = useState<AgentProposal | null>(null);
  const [logs, setLogs] = useState<Log[]>([]);
  const [problems, setProblems] = useState<string[]>([]);
  const [qa, setQa] = useState<QaReport | null>(null);
  const [testing, setTesting] = useState(false);
  const [nonce, setNonce] = useState(0);
  const [importing, setImporting] = useState(false);
  const [importReport, setImportReport] = useState<{ sukses: number; gagal: number; detail: string[] } | null>(null);
  const [importError, setImportError] = useState('');
  const [pwaBusy, setPwaBusy] = useState(false);
  const [publishBusy, setPublishBusy] = useState(false);
  const [publish, setPublish] = useState<PublishResult | null>(null);
  const [aiEdit, setAiEdit] = useState('');
  const [aiEditBusy, setAiEditBusy] = useState(false);
  const [aiEditError, setAiEditError] = useState('');
  const { attachments } = useWorkspaceAttachments();
  const aiCtrl = useRef<AbortController | null>(null);
  const importRef = useRef<HTMLInputElement | null>(null);

  const preview = useRef<HTMLIFrameElement | null>(null);
  const ctrl = useRef<AbortController | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const logsRef = useRef<Log[]>([]);
  const probeRef = useRef<{ doc: string; seed: AppSeed }>({ doc: '', seed: EMPTY_SEED });
  const approvalResolver = useRef<((approved: boolean) => void) | null>(null);
  const planRef = useRef<CoderPlan | null>(null);
  const projectIdRef = useRef('');
  const projectMetaRef = useRef<{ name: string; prompt: string }>({ name: '', prompt: '' });
  const filesRef = useRef<WsFile[]>([]);
  useEffect(() => {
    filesRef.current = files;
  }, [files]);

  const project = useMemo(() => projects.find((p) => p.id === projectId) || null, [projects, projectId]);
  const composed = useMemo(() => composeDoc(files), [files]);
  const doc = composed.doc;

  useStudioSendResult({
    studio: 'coder',
    title: project?.name || 'Qoder Agent',
    brief: task.slice(0, 4000),
    fileName: doc ? 'proyek.html' : 'proyek.md',
    mime: doc ? 'text/html' : 'text/markdown',
    content: doc || files.map((f) => `## ${f.path}\n\n\`\`\`\n${f.content}\n\`\`\``).join('\n\n'),
  });
  const index = useMemo(() => buildWorkspaceIndex(files, ignore), [files, ignore]);
  const security = useMemo(() => scanWorkspaceSecurity(files), [files]);

  /** Alat agen harus melihat rakitan terbaru, bukan salinan saat loop dimulai. */
  useEffect(() => {
    probeRef.current = { doc, seed: projectId ? loadAppData(projectId) : EMPTY_SEED };
  }, [doc, projectId]);

  useEffect(() => {
    setProjects(loadCoders());
  }, []);

  useEffect(() => () => {
    ctrl.current?.abort();
    aiCtrl.current?.abort();
    approvalResolver.current?.(false);
    approvalResolver.current = null;
  }, []);

  useEffect(() => {
    if (!doc) return;
    setLogs([]);
    logsRef.current = [];
    return openBridge(() => preview.current?.contentWindow ?? null, {
      onLog: (e) => {
        const next = [...logsRef.current.slice(-59), { ...e, at: Date.now() }];
        logsRef.current = next;
        setLogs(next);
      },
      onError: (text) => {
        const next = [...logsRef.current.slice(-59), { level: 'error', text, at: Date.now() }];
        logsRef.current = next;
        setLogs(next);
      },
      onStore: (e) => {
        if (projectId) writeAppData(projectId, e.store === 'sessionStorage' ? 'ss' : 'ls', e.key, e.value);
      },
    });
  }, [doc, projectId]);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [steps, stream, view]);

  const frameKey = `${projectId}:${nonce}:${doc.length}`;
  const seedCache = useRef<{ k: string; v: AppSeed }>({ k: '', v: EMPTY_SEED });
  if (projectId && seedCache.current.k !== frameKey) seedCache.current = { k: frameKey, v: loadAppData(projectId) };
  const seed = projectId ? seedCache.current.v : EMPTY_SEED;

  const push = (who: CoderStep['who'], text: string) => setSteps((s) => [...s.slice(-199), { at: Date.now(), who, text }]);

  const persist = (next: { files: WsFile[]; steps: CoderStep[]; turns?: CoderProject['messages']; publish?: CoderProject['publish'] }) => {
    const base = project;
    const id = base?.id || projectIdRef.current || `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    projectIdRef.current = id;
    const proj: CoderProject = {
      id,
      name: base?.name || projectMetaRef.current.name || coderTitle(task || 'Proyek agen'),
      prompt: base?.prompt || projectMetaRef.current.prompt || task,
      files: next.files,
      steps: next.steps,
      messages: next.turns || base?.messages || [],
      rules,
      ignore,
      planMode,
      plan: planRef.current,
      publish: next.publish ?? base?.publish,
      updatedAt: Date.now(),
    };
    projectMetaRef.current = { name: proj.name, prompt: proj.prompt };
    setProjectId(id);
    setProjects(saveCoder(proj));
    return id;
  };

  const tools: CoderTools = {
    async run(body) {
      const win = preview.current?.contentWindow ?? null;
      const src = /^\s*\(/.test(body) || /^\s*return\b/.test(body) ? body : `(function(){\n${body}\n})()`;
      const res = await runInPreview(win, src, 12_000);
      if (!res.ok) return `GAGAL — ${res.detail}`;
      const consoleTail = logsRef.current.slice(-6).map((l) => `${l.level}: ${l.text}`).join('\n');
      return `kembali: ${res.detail}${consoleTail ? `\nconsole:\n${consoleTail}` : ''}`;
    },
    async test() {
      const { doc: live, seed: liveSeed } = probeRef.current;
      const report = await probeTest(live, liveSeed);
      setQa(report);
      return `${report.summary}\n${report.steps.map((s) => `${s.ok ? 'OK  ' : 'GAGAL'} ${s.name}: ${s.detail}`).join('\n')}${
        report.errors.length ? `\nKONSOL:\n${report.errors.slice(0, 6).join('\n')}` : ''
      }`;
    },
  };

  const updatePlan = (next: CoderPlan | null) => {
    planRef.current = next;
    setPlan(next);
  };

  const approveProposal = (proposal: AgentProposal) =>
    new Promise<boolean>((resolve) => {
      approvalResolver.current = resolve;
      setPendingApproval(proposal);
      setView('plan');
    });

  const decideApproval = (approved: boolean) => {
    const resolve = approvalResolver.current;
    approvalResolver.current = null;
    setPendingApproval(null);
    resolve?.(approved);
    push('sistem', approved ? 'Patch disetujui pengguna.' : 'Patch ditolak pengguna; berkas dipertahankan.');
  };

  const stop = () => {
    ctrl.current?.abort();
    aiCtrl.current?.abort();
    aiCtrl.current = null;
    approvalResolver.current?.(false);
    approvalResolver.current = null;
    setPendingApproval(null);
  };

  /** Ubah berkas terpilih lewat satu perintah AI, lalu terapkan hasilnya sebagai perubahan biasa. */
  const editWithAi = async () => {
    const instruction = aiEdit.trim();
    const targetFile = pickedFile;
    if (!targetFile || !instruction || aiEditBusy || running) return;
    setAiEditBusy(true);
    setAiEditError('');
    const c = new AbortController();
    aiCtrl.current = c;
    const prompt =
      `Kamu editor kode di dalam ruang kerja. Ubah berkas berikut sesuai instruksi.\n` +
      `Berkas: ${targetFile.path}\n` +
      '```\n' + targetFile.content + '\n```\n' +
      `Instruksi: ${instruction}\n\n` +
      'Balas HANYA isi lengkap berkas terbaru dalam satu blok kode, tanpa penjelasan. Jangan memotong isi berkas.';
    try {
      const generated = await generateAiCode({
        path: targetFile.path,
        prompt,
        settings,
        signal: c.signal,
        onQuota,
        onNote: (t) => push('sistem', t),
      });
      if (c.signal.aborted) return;
      const code = generated.code;
      if (!code) {
        setAiEditError('AI tidak mengirim blok kode. Coba perintah yang lebih spesifik.');
        return;
      }
      if (!generated.closed) {
        setAiEditError('Jawaban AI terpotong sebelum berkas selesai. Berkas tidak diubah — coba lagi atau minta perubahan yang lebih kecil.');
        return;
      }
      const result = writeFile(files, targetFile.path, code);
      if (!result.ok) {
        setAiEditError(result.note);
        return;
      }
      const id = persist({ files: result.files, steps });
      captureCheckpoint(id, files, `AI: sebelum mengubah ${targetFile.path}`);
      captureCheckpoint(id, result.files, `AI: ubah ${targetFile.path}`);
      setFiles(result.files);
      setProblems(checkWorkspace(result.files));
      setNonce((n) => n + 1);
      push('sistem', `${targetFile.path} diubah lewat AI: ${instruction.slice(0, 140)}`);
      setAiEdit('');
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError' && !c.signal.aborted) {
        setAiEditError(e instanceof Error ? e.message : 'Permintaan gagal.');
      }
    } finally {
      if (aiCtrl.current === c) aiCtrl.current = null;
      setAiEditBusy(false);
    }
  };

  const start = async () => {
    const brief = task.trim();
    if (!brief || running) return;
    setRunning(true);
    setStream('');
    setView('log');
    const c = new AbortController();
    ctrl.current = c;
    push('sistem', `Perintah: ${brief.slice(0, 300)}`);
    const activePlan = planMode ? planRef.current ?? makePlan(brief, ['@@check bersih.', '@@test lulus pada desktop dan mobile.']) : planRef.current;
    updatePlan(activePlan);
    const savedId = persist({ files, steps });
    const before = captureCheckpoint(savedId, files, `Sebelum agen: ${brief}`);
    if (before.ok) push('sistem', `Checkpoint dibuat: ${before.checkpoint.label}`);
    else push('sistem', `Checkpoint gagal dibuat: ${before.error}`);
    const collected: CoderStep[] = [];
    try {
      const res = await runAgent({
        task: brief,
        files,
        tools,
        settings,
        maxSteps,
        signal: c.signal,
        onStep: (s) => {
          collected.push(s);
          setSteps((prev) => [...prev.slice(-199), s]);
        },
        onFiles: (next) => {
          setFiles(next);
          setProblems(checkWorkspace(next));
          // Simpan setiap perubahan berkas saat agen masih bekerja supaya hasil tidak hilang bila halaman ditutup atau error.
          persist({ files: next, steps: [...(project?.steps || []), ...collected].slice(-120) });
        },
        onStream: setStream,
        onQuota,
        rules,
        memory: memoryPrompt(),
        ignore,
        plan: activePlan,
        planMode,
        onPlan: updatePlan,
        approve: planMode ? approveProposal : undefined,
      });
      setFiles(res.files);
      setProblems(checkWorkspace(res.files));
      setTask('');
      collected.push({ at: Date.now(), who: 'sistem', text: `${res.done ? 'Selesai.' : 'Berhenti.'} ${res.note}` });
      setSteps((prev) => [...prev.slice(-199), collected[collected.length - 1]]);
      persist({ files: res.files, steps: [...(project?.steps || []), ...collected].slice(-120), turns: res.turns });
      const after = captureCheckpoint(savedId, res.files, `Hasil agen: ${res.done ? 'selesai' : 'berhenti'}`);
      if (!after.ok) push('sistem', `Checkpoint hasil gagal dibuat: ${after.error}`);
    } catch (e) {
      push('sistem', `Gagal: ${e instanceof Error ? e.message : String(e)} — pekerjaan sejauh ini tersimpan, jalankan lagi untuk melanjutkan.`);
      persist({ files: filesRef.current, steps: [...(project?.steps || []), ...collected].slice(-120) });
    } finally {
      approvalResolver.current?.(false);
      approvalResolver.current = null;
      setPendingApproval(null);
      setStream('');
      setRunning(false);
      ctrl.current = null;
      setTask((t) => t || brief);
    }
  };

  const checkNow = () => {
    const list = checkWorkspace(files);
    setProblems(list);
    push('sistem', list.length ? `Periksa — ${list.length} masalah:\n- ${list.join('\n- ')}` : 'Periksa — bersih, tidak ada masalah statis.');
  };

  const saveEditor = (content: string) => {
    if (!pickedFile || running) return;
    const result = writeFile(files, pickedFile.path, content);
    if (!result.ok) return push('sistem', `Editor: ${result.note}`);
    const id = persist({ files: result.files, steps });
    const before = captureCheckpoint(id, files, `Editor: sebelum menyimpan ${pickedFile.path}`);
    const after = captureCheckpoint(id, result.files, `Editor: simpan ${pickedFile.path}`);
    setFiles(result.files);
    setProblems(checkWorkspace(result.files));
    setNonce((n) => n + 1);
    push('sistem', `${pickedFile.path} disimpan dari editor.${!before.ok || !after.ok ? ' Sebagian checkpoint gagal dibuat.' : ''}`);
  };

  const saveProject = () => {
    const id = persist({ files, steps });
    const result = captureCheckpoint(id, files, 'Simpan manual proyek');
    push('sistem', result.ok ? `Proyek disimpan. Checkpoint: ${result.checkpoint.label}` : `Proyek disimpan, tetapi checkpoint gagal: ${result.error}`);
  };

  const saveRules = () => {
    persist({ files, steps });
    push('sistem', 'Aturan proyek dan pola abaikan indeks disimpan.');
  };

  const createPlan = () => {
    const next = makePlan(task.trim() || project?.prompt || 'Kerjakan proyek', ['@@check bersih.', '@@test lulus pada desktop dan mobile.']);
    updatePlan(next);
    persist({ files, steps });
    setView('plan');
  };

  const runTest = async () => {
    if (!doc) return push('sistem', 'Belum ada berkas .html untuk diuji.');
    setTesting(true);
    try {
      const report = await probeTest(doc, seed);
      setQa(report);
      setView('uji');
      push('sistem', `Uji otomatis — ${report.summary}`);
    } finally {
      setTesting(false);
    }
  };

  const imporLampiran = async () => {
    if (!attachments.length || importing || running) return;
    setImporting(true);
    setImportReport(null);
    setView('files');
    const savedId = persist({ files, steps });
    captureCheckpoint(savedId, files, 'Sebelum impor lampiran');
    let next = files;
    let sukses = 0;
    const kegagalan: string[] = [];

    for (const item of attachments) {
      const rawPath = item.path || item.file.webkitRelativePath || item.file.name;
      const path = sanitizePath(rawPath);
      if (!path) {
        kegagalan.push(`${rawPath}: path atau ekstensi tidak diizinkan.`);
        continue;
      }
      if (fileOf(next, path)) {
        kegagalan.push(`${path}: path sudah dipakai berkas lain, jadi tidak ditimpa.`);
        continue;
      }

      let teks = item.text;
      // SVG sering dibaca Dock sebagai gambar. Karena SVG tetap berkas teks, baca hanya
      // ekstensi ini sebagai teks; gambar raster dan seluruh biner lain tidak diimpor.
      if (typeof teks !== 'string' && /\.svg$/i.test(path)) {
        try {
          const isi = await item.file.text();
          if (/<svg(?:\s|>)/i.test(isi)) teks = isi;
        } catch {
          /* kegagalan dibaca dilaporkan seperti lampiran tanpa teks di bawah */
        }
      }
      if (typeof teks !== 'string' || !teks.trim()) {
        kegagalan.push(`${path}: tidak memiliki teks yang bisa diimpor.`);
        continue;
      }

      const hasil = writeFile(next, path, teks);
      if (!hasil.ok) {
        kegagalan.push(hasil.note);
        continue;
      }
      next = hasil.files;
      sukses++;
    }

    setFiles(next);
    persist({ files: next, steps });
    if (sukses) captureCheckpoint(savedId, next, `Hasil impor ${sukses} lampiran`);
    setProblems(checkWorkspace(next));
    setNonce((n) => n + 1);
    const ringkasan = `Impor lampiran: ${sukses} berhasil, ${kegagalan.length} gagal.`;
    push('sistem', ringkasan);
    setImportReport({ sukses, gagal: kegagalan.length, detail: kegagalan.slice(0, 8) });
    setImporting(false);
  };

  const openSaved = (p: CoderProject) => {
    projectIdRef.current = p.id;
    projectMetaRef.current = { name: p.name, prompt: p.prompt };
    setProjectId(p.id);
    setFiles(p.files);
    setSteps(p.steps || []);
    setTask(p.prompt || '');
    setRules(p.rules || '');
    setIgnore(p.ignore || '');
    setPlanMode(Boolean(p.planMode));
    updatePlan(p.plan || null);
    setProblems(checkWorkspace(p.files));
    setPublish(p.publish ? { url: p.publish.url, siteId: p.publish.siteId, warnings: [] } : null);
    setQa(null);
    setNonce((n) => n + 1);
  };

  const newProject = () => {
    projectIdRef.current = '';
    projectMetaRef.current = { name: '', prompt: '' };
    setProjectId('');
    setFiles([]);
    setSteps([]);
    setTask('');
    setRules('');
    setIgnore('');
    setPlanMode(false);
    updatePlan(null);
    setProblems([]);
    setPublish(null);
    setQa(null);
    setNonce((n) => n + 1);
  };

  const download = (name: string, text: string, mime = 'text/plain') => {
    downloadReport(name, text, `${mime};charset=utf-8`, (msg) => {
      if (!msg) return;
      push('sistem', msg.kind === 'ok' ? `Unduh ${name}.` : msg.text);
    }, 'Berkas berhasil diunduh.');
  };

  const downloadPwa = async () => {
    if (!doc || pwaBusy) return;
    setPwaBusy(true);
    try {
      const title = project?.name || projectMetaRef.current.name || coderTitle(task.trim() || 'Aplikasi Qoder');
      const warnings = await downloadPwaZip({ name: title, html: doc });
      push(
        'sistem',
        'Paket PWA diunduh: index.html, manifest, service worker, ikon, dan README. Unggah ke hosting HTTPS agar bisa dipasang di Android, iPhone/iPad, Windows, macOS, dan Linux. Tombol Pasang di dalam aplikasi hanya bekerja setelah aplikasi dibuka lewat hosting HTTPS.' +
          (warnings.length ? ` Catatan audit: ${warnings.join(' ')}` : ''),
      );
    } catch (e) {
      push('sistem', e instanceof Error ? `Gagal membuat paket PWA: ${e.message}` : 'Gagal membuat paket PWA.');
    } finally {
      setPwaBusy(false);
    }
  };

  const publishApp = async () => {
    if (!doc || publishBusy) return;
    const title = project?.name || projectMetaRef.current.name || coderTitle(task.trim() || 'Aplikasi Qoder');
    setPublishBusy(true);
    push('sistem', 'Menerbitkan paket PWA ke hosting HTTPS…');
    try {
      const res = await publishPwa({
        name: title,
        html: doc,
        token: settings.netlifyToken,
        siteId: project?.publish?.siteId,
      });
      setPublish(res);
      persist({ files, steps, publish: { siteId: res.siteId, url: res.url, at: Date.now() } });
      push(
        'sistem',
        `Aplikasi sudah tayang di ${res.url} — tautan dan kode QR ada di panel. Tombol Pasang dan pemberitahuan Pembaruan tersedia bekerja dari alamat HTTPS ini.` +
          (res.warnings.length ? ` Catatan audit: ${res.warnings.join(' ')}` : ''),
      );
    } catch (e) {
      push('sistem', e instanceof Error ? `Gagal menerbitkan PWA: ${e.message}` : 'Gagal menerbitkan PWA.');
    } finally {
      setPublishBusy(false);
    }
  };

  const exportProject = () => {
    const source: CoderProject = {
      id: project?.id || projectIdRef.current,
      name: project?.name || projectMetaRef.current.name || coderTitle(task.trim() || 'Proyek Qoder'),
      prompt: task.trim() || project?.prompt || '',
      files,
      steps,
      messages: project?.messages || [],
      rules,
      ignore,
      planMode,
      plan: planRef.current,
      publish: project?.publish,
      updatedAt: Date.now(),
    };
    downloadReport(
      `${safeFileName(source.name, 'proyek')}.json`,
      JSON.stringify(source, null, 2),
      'application/json',
      (msg) => {
        if (!msg) return;
        push('sistem', msg.kind === 'ok' ? 'Proyek diekspor sebagai berkas JSON. Simpan di tempat aman agar tidak hilang bila perangkat rusak.' : msg.text);
      },
      'Proyek berhasil diekspor.',
    );
  };

  const importProject = async (file: File) => {
    setImportError('');
    try {
      const parsed = parseProjectJson(await readProjectFile(file));
      if (!parsed || typeof parsed !== 'object' || !Array.isArray((parsed as { files?: unknown }).files)) throw new Error('Berkas bukan proyek Qoder Agent yang sah.');
      const data = parsed as Partial<CoderProject> & { files: unknown[] };
      const validFiles = data.files.filter((f: unknown) => {
        if (!f || typeof f !== 'object') return false;
        const entry = f as { path?: unknown; content?: unknown };
        return typeof entry.path === 'string' && entry.path.trim().length > 0 && typeof entry.content === 'string';
      }) as CoderProject['files'];
      if (validFiles.length === 0 || validFiles.length !== data.files.length) throw new Error('Berkas bukan proyek Qoder Agent yang sah.');
      const proj: CoderProject = {
        id: uniqueProjectId(data.id, projects.some((p) => p.id === data.id)),
        name: typeof data.name === 'string' && data.name.trim() ? data.name : 'Proyek impor',
        prompt: typeof data.prompt === 'string' ? data.prompt : '',
        files: validFiles,
        steps: Array.isArray(data.steps) ? data.steps : [],
        messages: Array.isArray(data.messages) ? data.messages : [],
        rules: typeof data.rules === 'string' ? data.rules : '',
        ignore: typeof data.ignore === 'string' ? data.ignore : '',
        planMode: Boolean(data.planMode),
        plan: data.plan ?? null,
        updatedAt: Date.now(),
      };
      const next = saveCoder(proj);
      setProjects(next);
      openSaved(next[0] || proj);
      push('sistem', 'Proyek diimpor. Kode dipulihkan.');
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Gagal mengimpor proyek.';
      setImportError(msg);
      push('sistem', msg);
    }
  };

  const pickedFile = files.find((f) => f.path === picked) || null;
  const errorCount = logs.filter((l) => l.level === 'error').length;

  return (
    <section className="flex h-full min-h-0 flex-col gap-3 p-3 md:p-4">
      <WorkspaceAttachmentDock inline title="Lampiran Qoder Agent" />
      <header className="flex flex-wrap items-center gap-2">
        <h2 className="flex items-center gap-2 text-sm font-bold text-white">
          <Terminal className="h-4 w-4 text-lime-300" /> Qoder Agent · Agen Super
        </h2>
        <span className="chip">akses penuh ke ruang kerja</span>
        <span className="chip">gratis di semua paket</span>
        {planMode && <span className="chip !border-amber-500/40 !text-amber-300">mode rencana</span>}
        {security.findings.length > 0 && <button onClick={() => setView('security')} className="chip !border-rose-500/40 !text-rose-300">{security.findings.length} temuan keamanan</button>}
        <span className="ml-auto text-xs text-zinc-500">{files.length} berkas · {doc.length.toLocaleString('id-ID')} karakter rakitan</span>
      </header>

      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        {/* kiri: perintah, berkas, log */}
        <div className="flex min-h-0 flex-col gap-3">
          <textarea
            value={task}
            onChange={(e) => setTask(e.target.value)}
            rows={3}
            placeholder="Perintahkan satu pekerjaan: apa yang harus dibangun atau diperbaiki…"
            className="input resize-none text-sm"
            disabled={running}
          />
          <div className="flex flex-wrap gap-1.5">
            {PRESETS.map((p) => (
              <button key={p} onClick={() => setTask(p)} disabled={running} className="chip truncate max-w-[240px]">
                {p.split(':')[0]}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] uppercase tracking-wider text-zinc-500">Templat</span>
            {TEMPLATES.map((t) => (
              <button
                key={t.id}
                onClick={() => setTask(withTemplate(task, t))}
                disabled={running}
                title={t.blurb}
                className="chip !text-[10px] hover:border-emerald-400/50 hover:text-emerald-200"
              >
                + {t.name}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button onClick={start} disabled={running || !task.trim()} className="btn btn-primary text-xs">
              <Play className="h-3.5 w-3.5" /> {running ? 'Agen bekerja…' : 'Jalankan agen'}
            </button>
            {running && (
              <button onClick={stop} className="btn btn-ghost !text-rose-300 text-xs">
                <Ban className="h-3.5 w-3.5" /> Hentikan
              </button>
            )}
            <label className="flex items-center gap-1.5 text-xs text-zinc-400">
              langkah
              <select value={maxSteps} onChange={(e) => setMaxSteps(Number(e.target.value))} className="input !w-20 !py-1 text-xs" disabled={running}>
                {[6, 10, 16, 24, 40, 60].map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </label>
            <button onClick={checkNow} className="btn btn-ghost text-xs"><Check className="h-3.5 w-3.5" /> Periksa</button>
            <button onClick={runTest} disabled={testing || !doc} className="btn btn-ghost text-xs"><RefreshCw className="h-3.5 w-3.5" /> {testing ? 'Menguji…' : 'Uji otomatis'}</button>
            <button onClick={saveProject} className="btn btn-ghost text-xs"><Save className="h-3.5 w-3.5" /> Simpan</button>
            <button onClick={() => setView('history')} className="btn btn-ghost text-xs">Checkpoint</button>
            <button
              onClick={() => void imporLampiran()}
              disabled={importing || running || !attachments.length}
              className="btn btn-ghost text-xs disabled:opacity-40"
              title={attachments.length ? `${attachments.length} lampiran tersedia di panel Lampiran Studio` : 'Belum ada lampiran di panel Lampiran Studio'}
            >
              {importing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Paperclip className="h-3.5 w-3.5" />}
              {importing ? 'Mengimpor lampiran…' : 'Impor lampiran ke ruang kerja'}
            </button>
            <button onClick={() => download('proyek.html', doc, 'text/html')} disabled={!doc} className="btn btn-ghost text-xs"><Download className="h-3.5 w-3.5" /> Unduh rakitan</button>
            <button
              onClick={() => void downloadPwa()}
              disabled={!doc || pwaBusy}
              className="btn btn-ghost text-xs"
              title="Paket PWA siap pasang untuk Android, iPhone/iPad, Windows, macOS, dan Linux. Hosting HTTPS diperlukan sebelum tombol Pasang bisa bekerja."
            >
              {pwaBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />} Unduh PWA
            </button>
            <button
              onClick={() => void publishApp()}
              disabled={!doc || publishBusy}
              className="btn btn-primary text-xs disabled:opacity-40"
              title="Unggah paket PWA ke hosting HTTPS (Netlify), lalu tampilkan tautan dan kode QR. Isi Netlify token di Pengaturan → Publikasi PWA dulu."
            >
              {publishBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Rocket className="h-3.5 w-3.5" />} {publishBusy ? 'Menerbitkan…' : 'Publikasikan'}
            </button>
            <button onClick={exportProject} disabled={!doc && files.length === 0} className="btn btn-ghost text-xs disabled:opacity-40" title="Simpan proyek sebagai berkas JSON untuk cadangan">
              <Download className="h-3.5 w-3.5" /> Ekspor proyek
            </button>
            <button onClick={() => importRef.current?.click()} className="btn btn-ghost text-xs" title="Pulihkan proyek dari berkas JSON">
              <Upload className="h-3.5 w-3.5" /> Impor proyek
            </button>
            <input ref={importRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importProject(f); e.target.value = ''; }} />
          </div>

          {importError && <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-200">{importError}</p>}

          {importReport && (
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-2.5 text-[11px] text-zinc-300">
              <p className={importReport.gagal ? 'text-amber-200' : 'text-emerald-200'}>
                {importReport.sukses} berhasil, {importReport.gagal} gagal.
              </p>
              {importReport.detail.length > 0 && (
                <ul className="mt-1 space-y-0.5 text-zinc-400">
                  {importReport.detail.map((detail, i) => <li key={`${detail}-${i}`}>- {detail}</li>)}
                </ul>
              )}
            </div>
          )}

          {!!problems.length && (
            <ul className="space-y-1 rounded-xl border border-rose-500/30 bg-rose-500/10 p-2.5 text-[11px] text-rose-200">
              {problems.slice(0, 6).map((p, i) => (
                <li key={i}>- {p}</li>
              ))}
            </ul>
          )}

          {publish && <PublishPanel result={publish} onClose={() => setPublish(null)} />}

          <div className="flex gap-1 overflow-x-auto border-b border-white/5 text-xs">
            {([['log', 'Langkah agen'], ['search', 'Cari & indeks'], ['files', 'Berkas'], ['plan', 'Rencana & aturan'], ['history', 'Checkpoint'], ['security', security.findings.length ? `Keamanan (${security.findings.length})` : 'Keamanan'], ['preview', 'Pratinjau'], ['uji', qa ? `Uji ${qa.ok ? '✓' : '✗'}` : 'Uji']] as const).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setView(id)}
                className={`shrink-0 rounded-t-lg px-3 py-1.5 ${view === id ? 'bg-white/10 text-white' : 'text-zinc-400 hover:text-zinc-200'}`}
              >
                {label}
              </button>
            ))}
          </div>

          {view === 'log' && (
            <div ref={listRef} className="min-h-[220px] flex-1 space-y-2 overflow-y-auto rounded-xl border border-white/5 bg-black/30 p-3 text-[11.5px] leading-relaxed">
              {!steps.length && <p className="text-zinc-500">Belum ada langkah. Tulis perintah lalu tekan “Jalankan agen” — AI menulis berkas, memeriksa sintaksnya, menjalankan kode di pratinjau, dan menguji dirinya sendiri.</p>}
              {steps.map((s, i) => (
                <div key={i} className={s.who === 'ai' ? 'text-zinc-300' : 'text-lime-200/80'}>
                  <span className="mr-1.5 text-[10px] text-zinc-600">{new Date(s.at).toLocaleTimeString('id-ID')}</span>
                  <span className="whitespace-pre-wrap break-words">{s.text}</span>
                </div>
              ))}
              {running && stream && (
                <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap break-words rounded-lg bg-white/5 p-2 text-[10.5px] text-zinc-400">{stream.slice(-1400)}</pre>
              )}
            </div>
          )}

          {view === 'search' && (
            <CoderSearchPanel index={index} onOpenFile={(path) => { setPicked(path); setView('files'); }} />
          )}

          {view === 'plan' && (
            <CoderPlanPanel
              plan={plan}
              planMode={planMode}
              rules={rules}
              ignore={ignore}
              pending={pendingApproval}
              disabled={running}
              onPlanModeChange={(value) => {
                setPlanMode(value);
                if (value && !planRef.current) updatePlan(makePlan(task.trim() || project?.prompt || 'Kerjakan proyek'));
              }}
              onPlanChange={updatePlan}
              onRulesChange={setRules}
              onIgnoreChange={setIgnore}
              onSaveRules={saveRules}
              onNewPlan={createPlan}
              onDecision={decideApproval}
            />
          )}

          {view === 'history' && (
            <CoderHistoryPanel
              projectId={projectId}
              files={files}
              disabled={running}
              onRestore={(restored, label) => {
                setFiles(restored);
                setProblems(checkWorkspace(restored));
                setNonce((n) => n + 1);
                persist({ files: restored, steps });
                push('sistem', label);
              }}
            />
          )}

          {view === 'security' && <CoderSecurityPanel findings={security.findings} scannedFiles={security.scannedFiles} />}

          {view === 'files' && (
            <div className="min-h-[220px] flex-1 overflow-y-auto rounded-xl border border-white/5 bg-black/30 p-2.5 text-xs">
              {!files.length && <p className="p-2 text-zinc-500">Ruang kerja kosong.</p>}
              <div className="space-y-1">
                {files.slice().sort((a, b) => a.path.localeCompare(b.path)).map((f) => (
                  <div key={f.path} className="flex items-center gap-2">
                    <button onClick={() => setPicked(f.path === picked ? '' : f.path)} className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-white/5">
                      <FileCode2 className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                      <span className="truncate text-zinc-200">{f.path}</span>
                      <span className="ml-auto shrink-0 text-[10px] text-zinc-500">{f.content.split('\n').length} baris</span>
                    </button>
                    <button onClick={() => download(f.path.split('/').pop() || 'berkas.txt', f.content)} title="Unduh berkas ini" className="rounded p-1 text-zinc-500 hover:text-zinc-200">
                      <Download className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
              {pickedFile && <CoderEditor file={pickedFile} disabled={running || aiEditBusy} onSave={saveEditor} />}
              {pickedFile && (
                <div className="mt-2 rounded-lg border border-white/10 bg-white/[0.03] p-2">
                  <div className="mb-1.5 flex items-center gap-1.5 text-[11px] text-zinc-400">
                    <Sparkles className="h-3.5 w-3.5 text-indigo-300" /> Ubah {pickedFile.path} dengan AI (ala Cursor)
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      value={aiEdit}
                      onChange={(e) => setAiEdit(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void editWithAi();
                        }
                      }}
                      disabled={aiEditBusy || running}
                      placeholder="Misal: tambahkan validasi form dan pesan galat di halaman"
                      aria-label={`Perintah AI untuk ${pickedFile.path}`}
                      className="input min-w-0 flex-1 !py-1.5 text-xs"
                    />
                    <button onClick={() => void editWithAi()} disabled={aiEditBusy || running || !aiEdit.trim()} className="btn btn-primary !py-1.5 text-xs disabled:opacity-40">
                      {aiEditBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />} Terapkan
                    </button>
                  </div>
                  {aiEditBusy && <p className="mt-1.5 text-[10px] text-zinc-500">AI sedang menulis ulang berkas… perubahan diterapkan setelah jawaban lengkap.</p>}
                  {aiEditError && <p className="mt-1.5 text-[11px] text-amber-300">{aiEditError}</p>}
                </div>
              )}
              <p className="mt-2 px-1 text-[10px] text-zinc-600">{listTree(files).split('\n').length - 1} berkas · dirakit jadi satu dokumen untuk pratinjau</p>
            </div>
          )}

          {view === 'preview' && (
            <div className="min-h-[220px] flex-1 overflow-y-auto rounded-xl border border-white/5 bg-black/30 p-2.5 text-[11.5px]">
              <div className="mb-1.5 flex items-center gap-2 text-[10px] uppercase tracking-wider text-zinc-500">
                <FolderTree className="h-3.5 w-3.5" /> konsol pratinjau {errorCount > 0 && <span className="chip !border-rose-500/40 !text-rose-300">{errorCount} error</span>}
              </div>
              {!logs.length && <p className="text-zinc-600">Belum ada pesan.</p>}
              {logs.slice(-40).map((l, i) => (
                <div key={i} className={`break-words ${l.level === 'error' ? 'text-rose-300' : l.level === 'warn' ? 'text-amber-300' : 'text-zinc-400'}`}>
                  <span className="mr-1 text-[10px] text-zinc-600">{l.level}</span>
                  {l.text}
                </div>
              ))}
            </div>
          )}

          {view === 'uji' && (
            <div className="min-h-[220px] flex-1 space-y-2 overflow-y-auto rounded-xl border border-white/5 bg-black/30 p-3 text-xs">
              {!qa && <p className="text-zinc-500">Belum ada hasil uji. Tekan “Uji otomatis” untuk menjalankan aplikasinya sungguhan.</p>}
              {qa && (
                <>
                  <p className={qa.ok ? 'text-emerald-300' : 'text-rose-300'}>{qa.summary}</p>
                  <ul className="space-y-1">
                    {qa.steps.map((s, i) => (
                      <li key={`${s.name}-${i}`} className={`flex gap-2 ${s.kind === 'info' ? 'text-zinc-400' : s.ok ? 'text-emerald-200' : 'text-rose-200'}`}>
                        {s.kind === 'info' ? <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 opacity-50" /> : s.ok ? <Check className="mt-0.5 h-3.5 w-3.5 shrink-0" /> : <X className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
                        <span><b className="text-zinc-200">{s.name}.</b> {s.detail}</span>
                      </li>
                    ))}
                  </ul>
                  {!!qa.errors.length && (
                    <pre className="max-h-32 overflow-auto rounded-lg bg-white/5 p-2 text-[10.5px] text-rose-200">{qa.errors.slice(0, 8).join('\n')}</pre>
                  )}
                </>
              )}
            </div>
          )}

          <div className="flex min-h-0 flex-col gap-1.5 border-t border-white/5 pt-2">
            <div className="flex items-center gap-2">
              <Boxes className="h-3.5 w-3.5 text-zinc-500" />
              <span className="text-[11px] uppercase tracking-wider text-zinc-500">Proyek tersimpan ({projects.length})</span>
              <button onClick={newProject} className="btn btn-ghost ml-auto !px-2 text-[11px]"><RotateCcw className="h-3 w-3" /> Baru</button>
            </div>
            <div className="max-h-28 space-y-1 overflow-y-auto">
              {!projects.length && <p className="text-[11px] text-zinc-600">Belum ada.</p>}
              {projects.map((p) => (
                <div key={p.id} className={`group flex items-center gap-2 rounded-lg px-2 py-1.5 text-[11px] ${p.id === projectId ? 'bg-white/10 text-white' : 'text-zinc-400 hover:bg-white/5'}`}>
                  <button onClick={() => openSaved(p)} className="min-w-0 flex-1 text-left">
                    <span className="block truncate">{p.name}</span>
                    <span className="text-[10px] text-zinc-600">{p.files.length} berkas · {new Date(p.updatedAt).toLocaleString('id-ID')}</span>
                  </button>
                  <button
                    onClick={() => {
                      setProjects(removeCoder(p.id));
                      pushUndo('Proyek dihapus', () => {
                        setProjects(saveCoder(p));
                      });
                    }}
                    title="Hapus proyek"
                    className="opacity-0 transition group-hover:opacity-100 hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* kanan: pratinjau hidup */}
        <div className="flex min-h-0 flex-col overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]">
          <div className="flex items-center gap-2 border-b border-white/5 px-3 py-2 text-[11px] text-zinc-400">
            <span className="h-2 w-2 shrink-0 rounded-full bg-lime-400" />
            Pratinjau hidup — {composed.entry || 'belum ada index.html'}
            {composed.missing.length > 0 && <span className="chip !border-amber-500/40 !text-amber-300">{composed.missing.length} rujukan hilang</span>}
            <span className="ml-auto">{composed.inlined.length} berkas di-inline</span>
          </div>
          {doc ? (
            <iframe
              key={frameKey}
              ref={preview}
              title="Pratinjau ruang kerja"
              srcDoc={makePreviewDoc(doc, seed)}
              sandbox="allow-scripts allow-forms allow-modals allow-popups allow-downloads"
              className="min-h-0 w-full flex-1 bg-white"
            />
          ) : (
            <div className="flex flex-1 items-center justify-center p-6 text-center text-xs text-zinc-500">
              Belum ada berkas HTML. Agen akan menulis index.html lebih dulu, lalu pratinjau ini ikut berubah setiap kali ia menyimpan berkas.
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

/**
 * Bingkai penguji dibuat sendiri (di luar layar) supaya loop agen tidak menunggu React:
 * pass pertama 1280px untuk uji alur, pass kedua 390px untuk uji layout.
 */
type ProbeResult = { steps: QaStep[]; errors: string[] };

async function probeTest(doc: string, seed: AppSeed): Promise<QaReport> {
  if (!doc) {
    return { ok: false, steps: [], errors: [], summary: 'Tidak ada berkas HTML untuk diuji.', ts: Date.now() };
  }
  const desktop = await probeOnce(doc, seed, 1280, 900, (win) => runQa(win));
  const mobile = await probeOnce(doc, seed, 390, 844, (win) => runMobileAudit(win, doc).then((steps) => ({ steps, errors: [] as string[] })));
  const steps = [...desktop.steps, ...mobile.steps];
  const errors = [...desktop.errors, ...mobile.errors];
  const verdict = summarize(steps, errors);
  return { ok: verdict.ok, steps, errors, summary: verdict.summary, ts: Date.now() };
}

function probeOnce(doc: string, seed: AppSeed, width: number, height: number, work: (win: Window | null) => Promise<ProbeResult>): Promise<QaReport> {
  return new Promise((resolve) => {
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts allow-forms allow-modals allow-popups');
    frame.style.cssText = `position:fixed;left:-20000px;top:0;width:${width}px;height:${height}px;opacity:0;pointer-events:none;border:0`;
    frame.srcdoc = makePreviewDoc(doc, seed, true);
    document.body.appendChild(frame);
    const getWindow = () => frame.contentWindow;
    let settled = false;
    let close = () => {};
    const hard = setTimeout(() => finish({ steps: [], errors: ['Bingkai uji tidak merespons.'] }), 45_000);
    const finish = (r: ProbeResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(hard);
      close();
      frame.remove();
      const verdict = summarize(r.steps, r.errors);
      resolve({ ok: verdict.ok, steps: r.steps, errors: r.errors, summary: r.errors.length && !r.steps.length ? 'Bingkai uji tidak bisa menjalankan aplikasinya.' : verdict.summary, ts: Date.now() });
    };
    close = openBridge(getWindow, {
      onReady: () => {
        clearTimeout(late);
        setTimeout(boot, 420);
      },
    });
    const boot = () => {
      work(getWindow()).then(finish, (e: unknown) => finish({ steps: [], errors: [e instanceof Error ? e.message : String(e)] }));
    };
    const late = setTimeout(boot, 4000);
  });
}
