'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, ChevronRight, Clock3, FileDiff, GitBranch, Search, ShieldCheck, Siren } from 'lucide-react';
import { repoMap, searchWorkspace, symbolsFor, type WorkspaceIndex } from '@/lib/code-index';
import { captureCheckpoint, diffFiles, filesAtCheckpoint, loadCheckpoints } from '@/lib/code-history';
import { planProgress, type CoderPlan, type CoderPlanItem, type PlanItemStatus } from '@/lib/code-plan';
import { securityScanSummary, type SecurityFinding } from '@/lib/security-scan';
import type { WsFile } from '@/lib/workfs';
import type { AgentProposal } from '@/lib/agent';

export function CoderEditor({ file, disabled, onSave }: { file: WsFile | null; disabled: boolean; onSave: (content: string) => void }) {
  const [draft, setDraft] = useState('');
  const numbers = useRef<HTMLPreElement | null>(null);

  useEffect(() => {
    setDraft(file?.content || '');
  }, [file?.path, file?.content]);

  if (!file) return <p className="p-2 text-zinc-500">Pilih berkas untuk mengedit kodenya.</p>;
  const changed = draft !== file.content;
  const lineCount = Math.max(1, draft.split('\n').length);

  return (
    <div className="mt-2 overflow-hidden rounded-lg border border-white/10 bg-black/40">
      <div className="flex items-center gap-2 border-b border-white/5 px-2 py-1.5 text-[10px] text-zinc-500">
        <span className="truncate">Editor · {file.path}</span>
        <span className="ml-auto shrink-0">{lineCount} baris</span>
        <button onClick={() => onSave(draft)} disabled={disabled || !changed} className="btn btn-ghost !px-2 !py-1 !text-[10px] disabled:opacity-30">
          <Check className="h-3 w-3" /> Simpan perubahan
        </button>
      </div>
      <div className="flex h-[42vh] min-h-52">
        <pre
          ref={numbers}
          aria-hidden="true"
          className="w-11 shrink-0 select-none overflow-hidden border-r border-white/5 px-2 py-2 text-right text-[10.5px] leading-[1.6] text-zinc-600"
        >
          {Array.from({ length: lineCount }, (_, i) => i + 1).join('\n')}
        </pre>
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onScroll={(e) => {
            if (numbers.current) numbers.current.scrollTop = e.currentTarget.scrollTop;
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Tab' || disabled) return;
            e.preventDefault();
            const input = e.currentTarget;
            const start = input.selectionStart;
            const end = input.selectionEnd;
            setDraft(`${draft.slice(0, start)}  ${draft.slice(end)}`);
            requestAnimationFrame(() => input.setSelectionRange(start + 2, start + 2));
          }}
          spellCheck={false}
          wrap="off"
          disabled={disabled}
          aria-label={`Editor kode ${file.path}`}
          className="min-w-0 flex-1 resize-none overflow-auto whitespace-pre bg-transparent p-2 font-mono text-[10.5px] leading-[1.6] text-zinc-200 outline-none"
        />
      </div>
      <p className="border-t border-white/5 px-2 py-1.5 text-[10px] text-zinc-600">Tab menyisipkan dua spasi. Penyimpanan membuat checkpoint dan langsung memperbarui pratinjau.</p>
    </div>
  );
}

export function CoderSearchPanel({ index, onOpenFile }: { index: WorkspaceIndex; onOpenFile: (path: string) => void }) {
  const [query, setQuery] = useState('');
  const [symbolQuery, setSymbolQuery] = useState('');
  const hits = useMemo(() => searchWorkspace(index, query, 30), [index, query]);
  const symbols = useMemo(() => symbolsFor(index, undefined, symbolQuery || undefined), [index, symbolQuery]);
  const map = useMemo(() => repoMap(index), [index]);

  return (
    <div className="min-h-[220px] flex-1 space-y-3 overflow-y-auto rounded-xl border border-white/5 bg-black/30 p-3 text-xs">
      <div className="flex items-center gap-2 text-lime-200">
        <GitBranch className="h-4 w-4" /> Indeks lokal · {index.files.length} berkas · {index.dependencies.length} dependensi
      </div>
      <label className="relative block">
        <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-zinc-500" />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cari teks, path, atau nama fungsi…" aria-label="Cari seluruh kode workspace" className="input !py-2 !pl-8 text-xs" />
      </label>
      {query.trim() ? (
        <div className="space-y-1">
          <p className="text-[10px] uppercase tracking-wider text-zinc-500">{hits.length} hasil untuk “{query}”</p>
          {hits.map((hit, i) => (
            <button key={`${hit.path}-${hit.line}-${i}`} onClick={() => onOpenFile(hit.path)} className="flex w-full gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-white/5">
              <span className="shrink-0 font-mono text-[10px] text-lime-300">{hit.path}:{hit.line}</span>
              <span className="min-w-0 break-all font-mono text-[10px] text-zinc-400">{hit.excerpt}</span>
              <ChevronRight className="ml-auto h-3.5 w-3.5 shrink-0 text-zinc-600" />
            </button>
          ))}
          {!hits.length && <p className="text-zinc-500">Tidak ada hasil. Coba kata kunci yang lebih pendek.</p>}
        </div>
      ) : (
        <pre className="max-h-52 overflow-auto whitespace-pre-wrap rounded-lg bg-black/40 p-2 text-[10.5px] leading-relaxed text-zinc-400">{map}</pre>
      )}
      <div className="border-t border-white/5 pt-3">
        <label className="mb-2 block text-[10px] uppercase tracking-wider text-zinc-500">Navigasi simbol
          <input value={symbolQuery} onChange={(e) => setSymbolQuery(e.target.value)} placeholder="Filter fungsi, class, konstanta…" aria-label="Filter simbol kode" className="input mt-1.5 !py-2 text-xs normal-case tracking-normal" />
        </label>
        <div className="max-h-52 space-y-1 overflow-auto">
          {symbols.slice(0, 100).map((symbol, i) => (
            <button key={`${symbol.path}-${symbol.line}-${symbol.name}-${i}`} onClick={() => onOpenFile(symbol.path)} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left font-mono text-[10.5px] hover:bg-white/5">
              <span className="w-14 shrink-0 text-fuchsia-300">{symbol.kind}</span>
              <span className="truncate text-zinc-200">{symbol.name}</span>
              <span className="ml-auto shrink-0 text-zinc-600">{symbol.path}:{symbol.line}</span>
            </button>
          ))}
          {!symbols.length && <p className="text-zinc-500">Belum ada simbol yang cocok.</p>}
        </div>
      </div>
      <p className="text-[10px] leading-relaxed text-zinc-600">Indeks dibuat ulang di perangkat setelah berkas berubah. Pola pada Aturan proyek juga diterapkan di sini dan pada alat @@search agen.</p>
    </div>
  );
}

const STATUS: Record<PlanItemStatus, string> = { todo: 'Belum', doing: 'Dikerjakan', done: 'Selesai' };

export function CoderPlanPanel({
  plan,
  planMode,
  rules,
  ignore,
  pending,
  disabled,
  onPlanModeChange,
  onPlanChange,
  onRulesChange,
  onIgnoreChange,
  onSaveRules,
  onNewPlan,
  onDecision,
}: {
  plan: CoderPlan | null;
  planMode: boolean;
  rules: string;
  ignore: string;
  pending: AgentProposal | null;
  disabled: boolean;
  onPlanModeChange: (value: boolean) => void;
  onPlanChange: (plan: CoderPlan) => void;
  onRulesChange: (value: string) => void;
  onIgnoreChange: (value: string) => void;
  onSaveRules: () => void;
  onNewPlan: () => void;
  onDecision: (approved: boolean) => void;
}) {
  const progress = planProgress(plan);
  const updateItem = (index: number, patch: Partial<CoderPlanItem>) => {
    if (!plan) return;
    onPlanChange({ ...plan, updatedAt: Date.now(), items: plan.items.map((item, i) => (i === index ? { ...item, ...patch } : item)) });
  };

  return (
    <div className="min-h-[220px] flex-1 space-y-3 overflow-y-auto rounded-xl border border-white/5 bg-black/30 p-3 text-xs">
      {pending && (
        <section className="rounded-xl border border-amber-400/40 bg-amber-500/10 p-3" aria-live="assertive">
          <div className="flex items-center gap-2 font-semibold text-amber-200"><Siren className="h-4 w-4" /> Persetujuan diperlukan</div>
          <p className="mt-1 text-amber-100">{pending.summary}</p>
          <p className="mt-1 font-mono text-[10px] text-amber-200/70">{pending.path}</p>
          <div className="mt-2 grid max-h-64 gap-2 overflow-auto lg:grid-cols-2">
            <DiffBlock title="Sebelum" text={pending.before} tone="old" />
            <DiffBlock title="Sesudah" text={pending.after} tone="new" />
          </div>
          <div className="mt-3 flex gap-2">
            <button onClick={() => onDecision(true)} className="btn btn-primary !py-1.5 text-[11px]"><Check className="h-3.5 w-3.5" /> Setujui & lanjutkan</button>
            <button onClick={() => onDecision(false)} className="btn btn-ghost !py-1.5 text-[11px] !text-rose-300">Tolak</button>
          </div>
        </section>
      )}

      <section className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-semibold text-zinc-100">Rencana & persetujuan</h3>
          {plan && <span className="chip !text-[10px]">{progress.done}/{progress.total} · {progress.percent}%</span>}
          <button onClick={onNewPlan} disabled={disabled || !planMode} className="btn btn-ghost ml-auto !px-2 !py-1 !text-[10px]">Buat dari perintah</button>
        </div>
        <label className="mt-2 flex items-center gap-2 text-[11px] text-zinc-300">
          <input type="checkbox" checked={planMode} onChange={(e) => onPlanModeChange(e.target.checked)} disabled={disabled} className="accent-indigo-500" />
          Mode rencana: jeda sebelum menimpa, menambah, menghapus, atau menjalankan kode
        </label>
        <p className="mt-1 text-[10px] leading-relaxed text-zinc-500">Agen berhenti di setiap patch berisiko. Menolak patch mempertahankan berkas dan melaporkan keputusan ke agen.</p>
      </section>

      {plan ? (
        <section className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
          <label className="text-[10px] uppercase tracking-wider text-zinc-500">Tujuan
            <input value={plan.goal} maxLength={500} onChange={(e) => onPlanChange({ ...plan, goal: e.target.value, updatedAt: Date.now() })} disabled={disabled} className="input mt-1.5 !py-2 text-xs normal-case tracking-normal" />
          </label>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/5"><div className="h-full rounded-full bg-lime-400 transition-all" style={{ width: `${progress.percent}%` }} /></div>
          <div className="mt-3 space-y-2">
            {plan.items.map((item, i) => (
              <div key={item.id} className="flex items-start gap-2 rounded-lg bg-black/20 p-2">
                <select value={item.status} onChange={(e) => updateItem(i, { status: e.target.value as PlanItemStatus })} disabled={disabled} aria-label={`Status ${item.title}`} className="input !w-28 !py-1 !text-[10px]">
                  {Object.entries(STATUS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
                <input value={item.title} maxLength={240} onChange={(e) => updateItem(i, { title: e.target.value })} disabled={disabled} aria-label={`Judul langkah ${i + 1}`} className="input min-w-0 flex-1 !border-0 !bg-transparent !py-1 !text-[11px]" />
              </div>
            ))}
          </div>
          {!!plan.acceptance.length && (
            <div className="mt-3">
              <p className="text-[10px] uppercase tracking-wider text-zinc-500">Kriteria penerimaan</p>
              <ul className="mt-1 space-y-1 text-[11px] text-zinc-300">{plan.acceptance.map((item, i) => <li key={`${item}-${i}`}>• {item}</li>)}</ul>
            </div>
          )}
        </section>
      ) : (
        <p className="text-zinc-500">Aktifkan mode rencana lalu tulis perintah untuk membuat rencana lokal. Agen dapat memperinci checklist melalui aksi @@plan.</p>
      )}

      <section className="space-y-3 rounded-xl border border-white/10 bg-white/[0.03] p-3">
        <div>
          <h3 className="font-semibold text-zinc-100">Aturan proyek</h3>
          <p className="mt-1 text-[10px] leading-relaxed text-zinc-500">Selalu disuntikkan ke prompt agen. Root AGENTS.md dari workspace juga dibaca otomatis.</p>
          <textarea value={rules} onChange={(e) => onRulesChange(e.target.value)} disabled={disabled} rows={5} maxLength={8000} placeholder="Contoh: Gunakan Bahasa Indonesia, jangan dependensi CDN, semua data di localStorage…" aria-label="Aturan proyek Coder Agent" className="input mt-2 resize-y font-mono !text-[11px]" />
        </div>
        <div>
          <h3 className="font-semibold text-zinc-100">Pola abaikan indeks</h3>
          <p className="mt-1 text-[10px] leading-relaxed text-zinc-500">Satu pola per baris. Mendukung *, **, folder/, dan !negation. Berkas tetap ada; hanya indeks/pencarian yang difilter.</p>
          <textarea value={ignore} onChange={(e) => onIgnoreChange(e.target.value)} disabled={disabled} rows={3} maxLength={4000} placeholder={'vendor/**\n*.min.js\n!vendor/penting.js'} aria-label="Pola abaikan indeks workspace" className="input mt-2 resize-y font-mono !text-[11px]" />
        </div>
        <button onClick={onSaveRules} disabled={disabled} className="btn btn-ghost !py-1.5 text-[11px]"><Check className="h-3.5 w-3.5" /> Simpan aturan & pola</button>
      </section>
    </div>
  );
}

function DiffBlock({ title, text, tone }: { title: string; text: string | null; tone: 'old' | 'new' }) {
  return (
    <div className={`overflow-hidden rounded-lg border ${tone === 'old' ? 'border-rose-500/20 bg-rose-500/5' : 'border-emerald-500/20 bg-emerald-500/5'}`}>
      <p className={`border-b border-white/5 px-2 py-1 text-[10px] uppercase tracking-wider ${tone === 'old' ? 'text-rose-300' : 'text-emerald-300'}`}>{title}</p>
      <pre className="max-h-52 overflow-auto whitespace-pre-wrap break-words p-2 font-mono text-[10px] leading-relaxed text-zinc-300">{text === null ? '(berkas belum ada / kode tidak berlaku)' : text.slice(0, 12000) || '(kosong)'}{text && text.length > 12000 ? '\n…(tampilan dipotong; patch tetap utuh)' : ''}</pre>
    </div>
  );
}

export function CoderHistoryPanel({ projectId, files, disabled, onRestore }: { projectId: string; files: WsFile[]; disabled: boolean; onRestore: (files: WsFile[], label: string) => void }) {
  const [checkpoints, setCheckpoints] = useState(() => (projectId ? loadCheckpoints(projectId) : []));
  const [selected, setSelected] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    setCheckpoints(projectId ? loadCheckpoints(projectId) : []);
    setSelected('');
  }, [projectId]);

  const target = checkpoints.find((item) => item.id === selected) || null;
  const preview = useMemo(() => {
    if (!target) return [];
    return diffFiles(filesAtCheckpoint(target.id, files).files, files);
  }, [target, files]);
  const progress = target ? preview.filter((d) => d.status !== 'same').length : 0;

  const restore = () => {
    if (!target || disabled) return;
    const snapshot = captureCheckpoint(projectId, files, `Pemulihan: sebelum kembali ke ${new Date(target.at).toLocaleString('id-ID')}`);
    if (!snapshot.ok) return setMessage(snapshot.error);
    const result = filesAtCheckpoint(target.id, files);
    if (!result.found) return setMessage('Checkpoint tidak ditemukan lagi.');
    onRestore(result.files, `Pulihkan checkpoint ${new Date(target.at).toLocaleString('id-ID')}`);
    setCheckpoints(loadCheckpoints(projectId));
    setMessage('Checkpoint pemulihan dibuat; isi dipulihkan dan pratinjau diperbarui.');
  };

  return (
    <div className="min-h-[220px] flex-1 space-y-3 overflow-y-auto rounded-xl border border-white/5 bg-black/30 p-3 text-xs">
      <div className="flex items-center gap-2 text-zinc-200"><Clock3 className="h-4 w-4 text-indigo-300" /> Riwayat checkpoint</div>
      <p className="text-[10px] leading-relaxed text-zinc-500">Checkpoint dibuat sebelum agen berjalan, saat editor disimpan, dan sebelum pemulihan. Hingga 12 snapshot inkremental per proyek tersimpan di perangkat.</p>
      {!projectId ? <p className="text-zinc-500">Simpan proyek untuk mulai membuat checkpoint.</p> : !checkpoints.length ? <p className="text-zinc-500">Belum ada checkpoint.</p> : (
        <div className="space-y-1">
          {checkpoints.map((item) => (
            <button key={item.id} onClick={() => setSelected(item.id)} className={`w-full rounded-lg px-2.5 py-2 text-left ${selected === item.id ? 'bg-indigo-500/15 text-indigo-100' : 'hover:bg-white/5'}`}>
              <span className="block truncate">{item.label}</span>
              <span className="text-[10px] text-zinc-600">{new Date(item.at).toLocaleString('id-ID')} · {item.changes.length} berkas berubah</span>
            </button>
          ))}
        </div>
      )}
      {target && (
        <section className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
          <div className="flex flex-wrap items-center gap-2"><FileDiff className="h-4 w-4 text-fuchsia-300" /><b>Diff menuju checkpoint</b><span className="chip !text-[10px]">{progress} berkas</span></div>
          <div className="mt-2 max-h-80 space-y-3 overflow-auto">
            {preview.map((diff) => (
              <div key={diff.path} className="overflow-hidden rounded-lg border border-white/10">
                <p className="bg-white/5 px-2 py-1 font-mono text-[10px] text-zinc-300">{diff.path} <span className="text-emerald-300">+{diff.additions}</span> <span className="text-rose-300">−{diff.deletions}</span></p>
                <pre className="max-h-56 overflow-auto p-2 font-mono text-[10px] leading-[1.5]">
                  {diff.lines.map((line, i) => (
                    <span key={i} className={`block whitespace-pre-wrap break-all ${line.kind === 'add' ? 'bg-emerald-500/10 text-emerald-300' : line.kind === 'remove' ? 'bg-rose-500/10 text-rose-300' : 'text-zinc-500'}`}>
                      {line.kind === 'add' ? '+' : line.kind === 'remove' ? '−' : ' '} {line.text}
                    </span>
                  ))}
                </pre>
              </div>
            ))}
            {!progress && <p className="text-zinc-500">Isi saat ini sudah sama dengan checkpoint ini.</p>}
          </div>
          <button onClick={restore} disabled={disabled} className="btn btn-primary mt-3 !py-1.5 text-[11px]"><Clock3 className="h-3.5 w-3.5" /> Pulihkan checkpoint ini</button>
        </section>
      )}
      {message && <p className="rounded-lg bg-white/5 p-2 text-[11px] text-zinc-300" role="status">{message}</p>}
    </div>
  );
}

export function CoderSecurityPanel({ findings, scannedFiles }: { findings: SecurityFinding[]; scannedFiles: number }) {
  const result = useMemo(() => ({ findings, scannedFiles, level: 'L1 statis lokal' as const }), [findings, scannedFiles]);
  const counts = { tinggi: 0, sedang: 0, rendah: 0 };
  findings.forEach((finding) => counts[finding.severity]++);

  return (
    <div className="min-h-[220px] flex-1 space-y-3 overflow-y-auto rounded-xl border border-white/5 bg-black/30 p-3 text-xs">
      <div className="flex items-center gap-2 font-semibold text-zinc-100"><ShieldCheck className="h-4 w-4 text-emerald-300" /> Keamanan statis lokal</div>
      <p className="text-[11px] leading-relaxed text-zinc-400">{securityScanSummary(result)}</p>
      <div className="flex flex-wrap gap-2 text-[10px]">
        <span className="chip !border-rose-500/30 !text-rose-300">{counts.tinggi} tinggi</span>
        <span className="chip !border-amber-500/30 !text-amber-300">{counts.sedang} sedang</span>
        <span className="chip !text-zinc-300">{counts.rendah} rendah</span>
      </div>
      {!findings.length && <p className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3 text-emerald-200">Tidak ada pola berisiko yang terdeteksi oleh aturan lokal. Ini bukan jaminan kode bebas kerentanan.</p>}
      {findings.map((finding) => (
        <article key={finding.id} className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
          <div className="flex flex-wrap items-center gap-2">
            <AlertTriangle className={`h-4 w-4 ${finding.severity === 'tinggi' ? 'text-rose-300' : finding.severity === 'sedang' ? 'text-amber-300' : 'text-zinc-400'}`} />
            <b className={finding.severity === 'tinggi' ? 'text-rose-200' : 'text-zinc-100'}>{finding.category}</b>
            <span className="chip !text-[10px]">{finding.severity} · keyakinan {finding.confidence}</span>
            <span className="ml-auto font-mono text-[10px] text-zinc-500">{finding.cwe}</span>
          </div>
          <p className="mt-1 font-mono text-[10px] text-fuchsia-300">{finding.path}:{finding.line}</p>
          <pre className="mt-2 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-black/40 p-2 font-mono text-[10px] text-zinc-400">{finding.snippet}</pre>
          <p className="mt-2 text-[11px] leading-relaxed text-zinc-300"><b className="text-emerald-300">Perbaikan:</b> {finding.remediation}</p>
        </article>
      ))}
      <p className="text-[10px] leading-relaxed text-zinc-600">Pemindai tidak mengunggah kode, tidak menjalankan dependensi, dan tidak menggantikan audit keamanan menyeluruh. Nilai kredensial yang terdeteksi disamarkan.</p>
    </div>
  );
}
