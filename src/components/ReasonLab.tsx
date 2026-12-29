'use client';

/**
 * Reason Lab: penalaran yang dibuktikan, bukan sekadar dijelaskan.
 *
 * Model menyusun rencana dan satu fungsi JavaScript. Fungsi itu dijalankan di Web Worker dan
 * hasilnya dibandingkan dengan angka yang model hitung sendiri di awal. Selama verifier menolak,
 * laporan kegagalannya diumpankan balik dan model harus mengirim kode utuh yang sudah diperbaiki.
 */
import { useCallback, useEffect, useState } from 'react';
import { BrainCircuit, Check, Download, Link2, Loader2, Plus, RotateCcw, Save, Square, Trash2, Wand2, X } from 'lucide-react';
import { streamChat } from '@/lib/client';
import { parseContract } from '@/lib/contract';
import { runReason } from '@/lib/reason-run';
import {
  PRESETS,
  cleanTask,
  describeFailures,
  fmtVal,
  planHtml,
  type ReasonCase,
  type ReasonTask,
  type RunReport,
} from '@/lib/reason';
import { savePlan, loadPlans } from '@/lib/reason-store';
import { download } from '@/lib/store';
import { makeShareLink } from '@/lib/share';
import { usePromptSeed } from '@/lib/hooks';
import { useStudioUndo } from '@/lib/studio-undo';
import { useWorkspaceAiAttachments, WorkspaceAttachmentDock } from './WorkspaceAttachments';
import { useStudioSendResult } from './SendToServiceBar';
import type { PromptSeed, Settings } from '@/lib/types';

const MAX_REPAIR = 2;

export default function ReasonLab({
  settings,
  onQuota,
  seed,
  onSeedApplied,
}: {
  settings: Settings;
  onQuota?: (ms: number) => void;
  seed?: PromptSeed | null;
  onSeedApplied?: () => void;
}) {
  usePromptSeed(seed, (t) => setProblem(t), onSeedApplied);
  const { attachments: lampiran, errors: lampiranErrors } = useWorkspaceAiAttachments();
  const [problem, setProblem] = useState('');
  const [task, setTask] = useState<ReasonTask | null>(null);
  const [report, setReport] = useState<RunReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState('');
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [problems, setProblems] = useState<string[]>([]);
  const [attempts, setAttempts] = useState(0);
  const { pushUndo } = useStudioUndo();

  useStudioSendResult({
    studio: 'reason',
    title: task?.title || 'Reason Lab',
    brief: problem.slice(0, 4000),
    fileName: 'verifikasi-penalaran.html',
    mime: 'text/html',
    content: task ? planHtml(task) : '',
  });

  // Rencana terakhir dibuka lagi tanpa laporan lamanya: verifier harus jalan di perangkat ini.
  useEffect(() => {
    const saved = loadPlans();
    if (saved.length) setTask((t) => t || saved[0].task);
  }, []);

  const ask = useCallback(
    async (extra: string): Promise<string> => {
      let acc = '';
      let fail = '';
      await streamChat(
        {
          messages: [{ role: 'user', content: `SOAL:\n${problem.trim()}${extra}` }],
          mode: 'reason',
          settings: { ...settings, maxTokens: Math.max(settings.maxTokens || 0, 3200) },
          attachments: lampiran,
        },
        {
          onDelta: (chunk) => {
            acc += chunk;
          },
          onError: (message, retryAfterMs) => {
            fail = message;
            if (retryAfterMs && onQuota) onQuota(retryAfterMs);
          },
          onDone: () => {},
        },
        AbortSignal.timeout(150_000),
      );
      if (fail) throw new Error(fail);
      return acc;
    },
    [problem, settings, onQuota, lampiran],
  );

  const solve = async () => {
    if (!problem.trim() || busy) return;
    setBusy(true);
    setError(lampiranErrors.join('\n'));
    setNote('');
    setProblems([]);
    setReport(null);
    setTask(null);
    setAttempts(0);
    try {
      setPhase('Model menyusun rencana + fungsi');
      let raw = await ask('');
      let parsed = parseContract<unknown>(raw);
      let { task: t, problems: p } = cleanTask(parsed);
      if (!t) throw new Error(p.join(' '));
      setTask(t);
      setProblems(p);

      let rep: RunReport = { results: [], logs: [], ok: false, timedOut: false };
      let round = 0;
      for (;;) {
        setPhase(round === 0 ? 'Menjalankan verifier di Web Worker' : `Memperbaiki, percobaan ${round + 1}`);
        rep = await runReason(t);
        setReport(rep);
        setAttempts(round + 1);
        if (rep.ok) break;
        if (round >= MAX_REPAIR) break;
        round++;
        const feedback = describeFailures(t, rep);
        raw = await ask(feedback);
        const again = cleanTask(parseContract<unknown>(raw));
        if (!again.task) {
          setProblems(again.problems);
          break;
        }
        t = again.task;
        setTask(t);
      }

      const passed = rep.results.filter((r) => r.pass).length;
      setNote(
        rep.ok
          ? `Terbukti: ${passed}/${rep.results.length} kasus uji lulus${attempts > 1 ? ` (diperbaiki ${attempts - 1}×)` : ''}.`
          : rep.timedOut
            ? 'Verifier menghentikan eksekusi karena melewati batas waktu. Kemungkinan perulangan tanpa akhir.'
            : `${passed}/${rep.results.length} kasus lulus. Sisanya masih salah dan perlu diperiksa manual.`,
      );
    } catch (e) {
      setError((e as Error).message || 'Gagal menjalankan penalaran.');
    } finally {
      setBusy(false);
      setPhase('');
    }
  };

  const verdict = (rep: RunReport) => {
    if (!rep.ok && rep.timedOut) return 'Verifier menghentikan eksekusi karena melewati batas waktu. Kemungkinan perulangan tanpa akhir.';
    const passed = rep.results.filter((r) => r.pass).length;
    return rep.ok ? `Terbukti: ${passed}/${rep.results.length} kasus lulus.` : `${passed}/${rep.results.length} kasus lulus; perbaiki yang gagal.`;
  };

  const rerun = async () => {
    if (!task || busy) return;
    setBusy(true);
    setError('');
    try {
      setPhase('Menjalankan verifier');
      const rep = await runReason(task);
      setReport(rep);
      setNote(verdict(rep));
    } finally {
      setBusy(false);
      setPhase('');
    }
  };

  const patch = (p: Partial<ReasonTask>) => setTask((t) => (t ? { ...t, ...p } : t));
  const patchCase = (i: number, p: Partial<ReasonCase>) =>
    setTask((t) => (t ? { ...t, cases: t.cases.map((c, k) => (k === i ? { ...c, ...p } : c)) } : t));
  const addCase = () => setTask((t) => (t ? { ...t, cases: [...t.cases, { name: `Kasus ${t.cases.length + 1}`, input: null }] } : t));
  const dropCase = (i: number) => {
    const previous = task;
    setTask((t) => (t ? { ...t, cases: t.cases.filter((_, k) => k !== i) } : t));
    pushUndo('Kasus uji dihapus', () => { if (previous) setTask(previous); });
  };

  const done = report && !report.timedOut && report.results.length > 0;

  return (
    <section className="flex h-full min-h-0 flex-col bg-[#090B10]">
      <WorkspaceAttachmentDock inline title="Lampiran Reason Lab" />
      <header className="flex items-center gap-2 border-b border-white/5 px-4 py-3">
        <BrainCircuit className="h-5 w-5 text-yellow-400" />
        <div>
          <h2 className="text-sm font-semibold tracking-tight">Reason Lab</h2>
          <p className="text-[11px] text-zinc-500">Rencana + kode yang dijalankan sungguhan sebagai verifier</p>
        </div>
        {attempts > 0 && <span className="ml-auto text-[11px] text-zinc-500">percobaan {attempts}</span>}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <div className="mx-auto max-w-5xl space-y-4">
          <div className="rounded-2xl border border-white/5 bg-[#0F141E] p-3">
            <textarea
              value={problem}
              onChange={(e) => setProblem(e.target.value)}
              rows={3}
              placeholder="Tulis soalnya: data apa yang diketahui, apa yang ditanyakan, dan batasannya."
              className="input w-full resize-none text-sm"
            />
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {PRESETS.map((p) => (
                <button
                  key={p.label}
                  onClick={() => setProblem(p.prompt)}
                  className="rounded-full bg-white/5 px-2.5 py-1 text-[11px] text-zinc-300 ring-1 ring-white/10 hover:bg-white/10"
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button
                onClick={solve}
                disabled={busy || !problem.trim()}
                className="btn btn-primary flex items-center gap-1.5 text-xs disabled:opacity-40"
              >
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wand2 className="h-3.5 w-3.5" />}
                {busy ? 'Bekerja…' : 'Susun rencana & buktikan'}
              </button>
              {task && (
                <button onClick={rerun} disabled={busy} className="btn btn-ghost flex items-center gap-1.5 text-xs disabled:opacity-40">
                  <RotateCcw className="h-3.5 w-3.5" /> Buktikan ulang
                </button>
              )}
              {done && task && (
                <>
                  <button
                    onClick={() => {
                      savePlan(task, report!, problem);
                      setNote('Rencana tersimpan di Artefak.');
                    }}
                    className="btn btn-ghost flex items-center gap-1.5 text-xs"
                  >
                    <Save className="h-3.5 w-3.5" /> Simpan ke Artefak
                  </button>
                  <button
                    onClick={async () => {
                      const link = makeShareLink('plan', task.title, task);
                      if (!link) {
                        setNote('Rencana ini terlalu besar untuk ditautkan. Simpan ke Artefak saja.');
                        return;
                      }
                      try {
                        await navigator.clipboard.writeText(link);
                        setNote('Tautan rencana disalin. Penerima cukup membukanya, tanpa unggah berkas ke mana pun.');
                      } catch {
                        download('tautan-penalaran.txt', link, 'text/plain');
                        setNote('Papan klip tidak diizinkan browser, tautan disimpan sebagai berkas.');
                      }
                    }}
                    className="btn btn-ghost flex items-center gap-1.5 text-xs"
                  >
                    <Link2 className="h-3.5 w-3.5" /> Tautan rencana
                  </button>
                  <button
                    onClick={() => {
                      download('verifikasi-penalaran.html', planHtml(task), 'text/html');
                      setNote('Halaman bukti diunduh: fungsi solve dihitung ulang saat dibuka, di browser mana pun.');
                    }}
                    className="btn btn-ghost flex items-center gap-1.5 text-xs"
                  >
                    <Download className="h-3.5 w-3.5" /> Halaman bukti
                  </button>
                </>
              )}
              {phase && <span className="text-[11px] text-yellow-300/90">{phase}</span>}
            </div>
          </div>

          {error && (
            <p className="flex whitespace-pre-line items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[12px] text-rose-200">
              <X className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              {error}
            </p>
          )}
          {note && <p className="rounded-xl border border-cyan-500/25 bg-cyan-500/10 px-3 py-2 text-[12px] text-cyan-200">{note}</p>}
          {problems.map((p, i) => (
            <p key={i} className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[12px] text-amber-200">
              {p}
            </p>
          ))}

          {task && (
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-3">
                <div className="rounded-2xl border border-white/5 bg-[#0F141E] p-3">
                  <h3 className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">{task.title}</h3>
                  {task.goal && <p className="mt-1 text-[12px] text-slate-200">{task.goal}</p>}
                  <ol className="mt-2 space-y-1 text-[12px] text-zinc-300">
                    {task.steps.map((s, i) => (
                      <li key={i} className="flex gap-2">
                        <span className="text-yellow-400">{i + 1}.</span>
                        <span>{s}</span>
                      </li>
                    ))}
                  </ol>
                </div>

                <div className="rounded-2xl border border-white/5 bg-[#0F141E] p-3">
                  <div className="flex items-center gap-2">
                    <h3 className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">Kasus uji</h3>
                    <button onClick={addCase} className="ml-auto rounded-lg p-1.5 text-zinc-400 hover:bg-white/10" title="Tambah kasus">
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <ul className="mt-2 space-y-2">
                    {task.cases.map((c, i) => {
                      const r = report?.results[i];
                      return (
                        <li key={i} className="rounded-xl border border-white/5 bg-[#0B0E17] p-2">
                          <div className="flex items-center gap-2">
                            <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] ${r ? (r.pass ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/15 text-rose-300') : 'bg-white/5 text-zinc-500'}`}>
                              {r ? (r.pass ? 'lulus' : 'gagal') : 'belum'}
                            </span>
                            <input
                              value={c.name}
                              onChange={(e) => patchCase(i, { name: e.target.value })}
                              className="min-w-0 flex-1 rounded-lg bg-white/5 px-2 py-1 text-[11px] text-slate-100 outline-none ring-1 ring-white/10"
                            />
                            <button onClick={() => dropCase(i)} className="text-zinc-600 hover:text-rose-400" title="Hapus kasus">
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <div className="mt-1 grid gap-1">
                            <textarea
                              value={fmtVal(c.input)}
                              onChange={(e) => {
                                try {
                                  patchCase(i, { input: JSON.parse(e.target.value) });
                                } catch {
                                  patchCase(i, { input: e.target.value });
                                }
                              }}
                              rows={2}
                              className="w-full rounded-lg bg-black/30 px-2 py-1 font-mono text-[11px] text-zinc-300 outline-none ring-1 ring-white/10"
                              title="Masukan (JSON)"
                            />
                            <div className="flex items-center gap-2">
                              <span className="text-[10px] uppercase text-zinc-600">harapan</span>
                              <input
                                value={c.expect === undefined ? '' : fmtVal(c.expect)}
                                onChange={(e) => {
                                  const v = e.target.value.trim();
                                  if (!v) patchCase(i, { expect: undefined });
                                  else {
                                    try {
                                      patchCase(i, { expect: JSON.parse(v) });
                                    } catch {
                                      patchCase(i, { expect: v });
                                    }
                                  }
                                }}
                                className="min-w-0 flex-1 rounded-lg bg-black/30 px-2 py-1 font-mono text-[11px] text-zinc-300 outline-none ring-1 ring-white/10"
                              />
                            </div>
                          </div>
                          {r && (
                            <p className="mt-1 font-mono text-[11px]">
                              <span className="text-zinc-500">dapat </span>
                              <span className={r.pass ? 'text-emerald-300' : 'text-rose-300'}>{r.got ?? (r.error || '')}</span>
                              {r.error && <span className="text-rose-300"> · {r.error}</span>}
                              <span className="text-zinc-600"> · {r.ms} ms</span>
                            </p>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>

                {report && report.logs.length > 0 && (
                  <div className="rounded-2xl border border-white/5 bg-[#0F141E] p-3">
                    <h3 className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">Log dari worker</h3>
                    <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap text-[11px] text-zinc-400">{report.logs.join('\n')}</pre>
                  </div>
                )}
              </div>

              <div className="space-y-3">
                <div className="rounded-2xl border border-white/5 bg-[#0F141E] p-3">
                  <div className="flex items-center gap-2">
                    <h3 className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">Fungsi solve (editable)</h3>
                    {report?.ok && (
                      <span className="ml-auto flex items-center gap-1 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300">
                        <Check className="h-3 w-3" /> terbukti
                      </span>
                    )}
                  </div>
                  <textarea
                    value={task.code}
                    onChange={(e) => patch({ code: e.target.value })}
                    rows={18}
                    spellCheck={false}
                    className="mt-2 w-full rounded-xl bg-black/40 p-2 font-mono text-[11px] leading-relaxed text-zinc-200 outline-none ring-1 ring-white/10 focus:ring-yellow-500/40"
                  />
                  <p className="mt-1 text-[10px] text-zinc-600">
                    Sunting lalu tekan “Buktikan ulang”. Tidak perlu memanggil model lagi.
                  </p>
                </div>

                {report && (
                  <div className="rounded-2xl border border-white/5 bg-[#0F141E] p-3">
                    <h3 className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">Hasil verifikasi</h3>
                    <ul className="mt-2 space-y-1 text-[11px]">
                      {report.results.map((r, i) => (
                        <li key={i} className="flex flex-wrap items-center gap-2">
                          {r.pass ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <X className="h-3.5 w-3.5 text-rose-400" />}
                          <span className="min-w-0 flex-1 truncate text-zinc-300">{r.name}</span>
                          {r.expect && <span className="font-mono text-emerald-300/80">{r.expect}</span>}
                          {r.got && <span className={`font-mono ${r.pass ? 'text-zinc-500' : 'text-rose-300'}`}>{r.got}</span>}
                        </li>
                      ))}
                    </ul>
                    {report.error && <p className="mt-2 text-[11px] text-rose-300">{report.error}</p>}
                    {report.timedOut && (
                      <p className="mt-2 flex items-center gap-2 text-[11px] text-amber-300">
                        <Square className="h-3.5 w-3.5" /> Dihentikan pada {Math.round(8000 / 1000)} detik.
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {!task && !busy && (
            <p className="rounded-2xl border border-dashed border-white/10 px-4 py-10 text-center text-[12px] text-zinc-500">
              Contoh soal: “Paket bantuan 1.240 unit dibagikan ke 4 desa dengan penduduk 1.200, 800, 500, 300 jiwa; sisa unit ke desa terbesar.
              Berapa unit tiap desa?” Jawabannya tidak dipercaya begitu saja: angkanya dihitung di Web Worker lalu dibandingkan dengan harapan model.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
