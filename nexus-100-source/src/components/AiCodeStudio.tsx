'use client';
import { useEffect, useRef, useState } from 'react';
import { Check, Code, FileCode2, Loader2, PencilLine, Plus, Send, Trash2, X } from 'lucide-react';
import { CoderEditor } from '@/components/CoderIntelligence';
import { diffAiCode, generateAiCode, loadAiCode, safeAiCodePath, saveAiCode, type AiCodeFile, type AiCodeMessage } from '@/lib/ai-code';
import { usePromptSeed } from '@/lib/hooks';
import { useStudioSendResult } from '@/components/SendToServiceBar';
import type { PromptSeed, Settings } from '@/lib/types';
import { useStudioUndo } from '@/lib/studio-undo';
import { recordStudioHistory, registerStudioHistoryAdapter } from '@/lib/studio-save';

const STORE = 'aicode';
type Proposal = { path: string; code: string };

export default function AiCodeStudio({
  settings,
  onQuota,
  seed,
  onSeedApplied,
}: {
  settings: Settings;
  onQuota: (ms: number) => void;
  seed?: PromptSeed | null;
  onSeedApplied?: () => void;
}) {
  const [awal] = useState(() => loadAiCode());
  const [files, setFiles] = useState<AiCodeFile[]>(awal.files);
  const [activePath, setActivePath] = useState(awal.activePath);
  const [chat, setChat] = useState<AiCodeMessage[]>(awal.chat);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [stream, setStream] = useState('');
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [newPath, setNewPath] = useState('');
  const [view, setView] = useState<'edit' | 'preview'>('edit');
  const { pushUndo } = useStudioUndo();
  const ctrl = useRef<AbortController | null>(null);
  const chatEnd = useRef<HTMLDivElement | null>(null);

  usePromptSeed(seed, (t) => setInput(t), onSeedApplied);

  useEffect(() => () => ctrl.current?.abort(), []);

  // Studio Kode AI menyimpan ruang kerjanya sendiri; daftarkan cara baca/tulis untuk riwayat versi.
  useEffect(
    () =>
      registerStudioHistoryAdapter(STORE, {
        read: () => {
          const ws = loadAiCode();
          return JSON.stringify({ files: ws.files, activePath: ws.activePath, chat: ws.chat });
        },
        write: (data) => {
          try {
            const parsed = JSON.parse(data) as { files?: AiCodeFile[]; activePath?: string; chat?: AiCodeMessage[] };
            if (!parsed || !Array.isArray(parsed.files)) return;
            const filesBaru = parsed.files.filter(
              (f): f is AiCodeFile => Boolean(f) && typeof f.path === 'string' && typeof f.content === 'string',
            );
            if (!filesBaru.length) return;
            saveAiCode({
              files: filesBaru,
              activePath: typeof parsed.activePath === 'string' ? parsed.activePath : filesBaru[0].path,
              chat: Array.isArray(parsed.chat)
                ? parsed.chat.filter(
                    (m): m is AiCodeMessage =>
                      Boolean(m) && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string',
                  )
                : [],
              updatedAt: Date.now(),
            });
          } catch {
            /* data rusak — abaikan */
          }
        },
      }),
    [],
  );

  // Catat versi sebelumnya setiap isi berkas atau chat berubah (pindah berkas saja tidak).
  const snapRef = useRef<string | null>(null);
  const contentRef = useRef<string | null>(null);
  useEffect(() => {
    const content = JSON.stringify({ files, chat });
    const snap = JSON.stringify({ files, activePath, chat });
    if (snapRef.current === null) {
      snapRef.current = snap;
      contentRef.current = content;
      return;
    }
    if (contentRef.current !== content) {
      recordStudioHistory(STORE, snapRef.current);
      contentRef.current = content;
    }
    snapRef.current = snap;
  }, [files, activePath, chat]);

  useEffect(() => {
    const el = chatEnd.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chat, stream, busy]);

  const persist = (next: { files?: AiCodeFile[]; activePath?: string; chat?: AiCodeMessage[] }) => {
    const ws = {
      files: next.files ?? files,
      activePath: next.activePath ?? activePath,
      chat: next.chat ?? chat,
      updatedAt: Date.now(),
    };
    if (!saveAiCode(ws)) setNote('Penyimpanan perangkat penuh — perubahan tetap ada di layar sampai tab ditutup.');
  };

  const active = files.find((f) => f.path === activePath) ?? files[0] ?? null;

  useStudioSendResult({
    studio: 'aicode',
    title: active?.path || 'Studio Kode AI',
    brief: input.slice(0, 4000),
    fileName: active?.path || 'berkas.txt',
    mime: 'text/plain',
    content: active?.content ?? '',
  });

  const pick = (path: string) => {
    setActivePath(path);
    setProposal(null);
    setView('edit');
    persist({ activePath: path });
  };

  const saveFile = (content: string) => {
    if (!active) return;
    const next = files.map((f) => (f.path === active.path ? { ...f, content } : f));
    setFiles(next);
    persist({ files: next });
    setNote(`${active.path} disimpan.`);
  };

  const addFile = () => {
    const path = safeAiCodePath(newPath);
    if (!path) return setError('Nama berkas tidak valid. Pakai path relatif dengan ekstensi seperti utils.js atau data.json.');
    if (files.some((f) => f.path.toLowerCase() === path.toLowerCase())) return setError('Berkas dengan nama itu sudah ada.');
    const next = [...files, { path, content: '' }];
    setFiles(next);
    setActivePath(path);
    setNewPath('');
    setError('');
    setView('edit');
    persist({ files: next, activePath: path });
  };

  const removeFile = (path: string) => {
    if (files.length <= 1) return setError('Minimal harus ada satu berkas.');
    const previousFiles = files;
    const previousActive = activePath;
    const previousProposal = proposal;
    const next = files.filter((f) => f.path !== path);
    const nextActive = path === activePath ? next[0].path : activePath;
    setFiles(next);
    setActivePath(nextActive);
    setProposal(null);
    persist({ files: next, activePath: nextActive });
    pushUndo('Berkas kode dihapus', () => {
      setFiles(previousFiles);
      setActivePath(previousActive);
      setProposal(previousProposal);
      persist({ files: previousFiles, activePath: previousActive });
    });
  };

  const send = async () => {
    const instruction = input.trim();
    if (!instruction || !active || busy) return;
    setBusy(true);
    setError('');
    setNote('');
    setProposal(null);
    setStream('');
    const target = active;
    const userMsg: AiCodeMessage = { role: 'user', content: instruction, at: Date.now() };
    setChat((c) => [...c, userMsg]);
    const c = new AbortController();
    ctrl.current = c;
    const prompt =
      `Kamu asisten koding di dalam editor kode. Ubah berkas berikut sesuai instruksi.\n` +
      `Berkas aktif: ${target.path}\n` +
      '```\n' + target.content + '\n```\n' +
      `Instruksi: ${instruction}\n\n` +
      'Balas HANYA dengan isi lengkap berkas terbaru dalam satu blok kode, tanpa penjelasan. ' +
      'Jangan memotong isi berkas.';
    try {
      const result = await generateAiCode({
        path: target.path,
        prompt,
        settings,
        signal: c.signal,
        onQuota,
        onDelta: setStream,
        onNote: setNote,
      });
      if (c.signal.aborted) return;
      const code = result.code;
      const nextChat: AiCodeMessage[] = [
        ...chat,
        userMsg,
        {
          role: 'assistant',
          content: code
            ? `Usulan perubahan untuk ${target.path} (${code.split('\n').length} baris). Tekan "Terapkan" untuk memakai atau "Tolak" untuk membuang.`
            : result.raw.trim().slice(0, 4000) || 'AI tidak mengirim jawaban.',
          at: Date.now(),
        },
      ];
      setChat(nextChat);
      if (code) {
        setProposal({ path: target.path, code });
        setNote(
          result.closed
            ? ''
            : 'AI berhenti sebelum berkas selesai — periksa diff baris terakhir sebelum menekan Terapkan.',
        );
      } else {
        setNote('AI tidak mengirim blok kode — jawabannya ditampilkan di panel chat.');
      }
      setInput('');
      persist({ chat: nextChat });
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError' && !c.signal.aborted) {
        setError(e instanceof Error ? e.message : 'Permintaan gagal.');
      }
    } finally {
      setStream('');
      setBusy(false);
      if (ctrl.current === c) ctrl.current = null;
    }
  };

  const stop = () => {
    ctrl.current?.abort();
    ctrl.current = null;
    setBusy(false);
    setStream('');
    setNote('Dihentikan. Berkas tidak berubah.');
  };

  const applyProposal = () => {
    if (!proposal) return;
    const next = files.map((f) => (f.path === proposal.path ? { ...f, content: proposal.code } : f));
    setFiles(next);
    persist({ files: next });
    setNote(`Usulan diterapkan ke ${proposal.path}.`);
    setProposal(null);
    setView('edit');
  };

  const isHtml = Boolean(active && /\.html?$/i.test(active.path));
  const proposalBase = proposal ? (files.find((f) => f.path === proposal.path)?.content ?? '') : '';
  const proposalDiff = proposal ? diffAiCode(proposalBase, proposal.code) : [];
  const addedCount = proposalDiff.filter((l) => l.kind === 'add').length;
  const removedCount = proposalDiff.filter((l) => l.kind === 'del').length;
  const DIFF_LIMIT = 600;

  return (
    <section className="flex h-full min-h-0 flex-col gap-3 p-3 md:p-4">
      <header className="flex flex-wrap items-center gap-2">
        <h2 className="flex items-center gap-2 text-sm font-bold text-white">
          <Code className="h-4 w-4 text-indigo-300" /> Studio Kode AI
        </h2>
        <span className="chip">editor kode + asisten AI</span>
        <span className="ml-auto text-xs text-zinc-500">{files.length} berkas</span>
      </header>

      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(280px,360px)]">
        {/* Kiri: berkas + editor */}
        <div className="flex min-h-0 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-1 rounded-xl border border-white/10 bg-white/[0.03] p-1.5">
            {files.map((f) => (
              <span
                key={f.path}
                className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] ${f.path === active?.path ? 'bg-indigo-500/20 text-indigo-100' : 'text-zinc-400 hover:bg-white/5'}`}
              >
                <button onClick={() => pick(f.path)} className="flex items-center gap-1.5">
                  <FileCode2 className="h-3 w-3" /> {f.path}
                </button>
                <button onClick={() => removeFile(f.path)} title={`Hapus ${f.path}`} className="ml-0.5 text-zinc-500 hover:text-rose-300">
                  <Trash2 className="h-3 w-3" />
                </button>
              </span>
            ))}
            <span className="ml-auto flex items-center gap-1">
              <input
                value={newPath}
                onChange={(e) => setNewPath(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && addFile()}
                placeholder="berkas-baru.js"
                aria-label="Nama berkas baru"
                className="input !w-32 !py-1 font-mono !text-[11px]"
              />
              <button onClick={addFile} title="Tambah berkas" className="btn btn-ghost !px-2 !py-1 text-[11px]">
                <Plus className="h-3 w-3" />
              </button>
            </span>
          </div>

          {active && (
            <div className="flex items-center gap-2">
              <div className="flex overflow-hidden rounded-lg border border-white/10 text-[11px]">
                <button onClick={() => setView('edit')} className={`flex items-center gap-1 px-2.5 py-1 ${view === 'edit' ? 'bg-white/15 text-white' : 'text-zinc-400 hover:bg-white/5'}`}>
                  <PencilLine className="h-3 w-3" /> Editor
                </button>
                <button
                  onClick={() => setView('preview')}
                  disabled={!isHtml}
                  title={isHtml ? 'Pratinjau berkas HTML' : 'Pratinjau hanya untuk berkas HTML'}
                  className={`flex items-center gap-1 px-2.5 py-1 disabled:opacity-30 ${view === 'preview' ? 'bg-white/15 text-white' : 'text-zinc-400 hover:bg-white/5'}`}
                >
                  Pratinjau
                </button>
              </div>
              <span className="truncate text-[11px] text-zinc-500">{active.path}</span>
            </div>
          )}

          {active && view === 'edit' && (
            <div className="min-h-0 flex-1 overflow-y-auto">
              <CoderEditor file={active} disabled={busy} onSave={saveFile} />
            </div>
          )}
          {active && view === 'preview' && isHtml && (
            <div className="min-h-[320px] flex-1 overflow-hidden rounded-xl border border-white/10 bg-white">
              <iframe
                title={`Pratinjau ${active.path}`}
                srcDoc={active.content}
                sandbox="allow-scripts allow-forms allow-modals allow-popups"
                className="h-full min-h-[320px] w-full"
              />
            </div>
          )}

          {proposal && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <b className="text-emerald-200">Usulan perubahan untuk {proposal.path}</b>
                <span className="text-[11px] font-mono">
                  <span className="text-emerald-300">+{addedCount}</span>{' '}
                  <span className="text-rose-300">−{removedCount}</span>
                </span>
                <button onClick={applyProposal} className="btn btn-primary ml-auto !py-1 text-[11px]">
                  <Check className="h-3 w-3" /> Terapkan
                </button>
                <button onClick={() => setProposal(null)} className="btn btn-ghost !py-1 text-[11px] !text-rose-300">
                  <X className="h-3 w-3" /> Tolak
                </button>
              </div>
              {proposalDiff.length === 0 ? (
                <p className="mt-2 text-[11px] text-zinc-400">AI mengusulkan isi yang sama — tidak ada baris yang berubah.</p>
              ) : !addedCount && !removedCount ? (
                <p className="mt-2 text-[11px] text-zinc-400">Tidak ada perubahan baris pada berkas ini.</p>
              ) : (
                <div className="mt-2 max-h-64 overflow-auto rounded-lg bg-black/40 py-1 font-mono text-[10px] leading-relaxed">
                  {proposalDiff.slice(0, DIFF_LIMIT).map((l, i) => (
                    <div
                      key={i}
                      className={
                        l.kind === 'add'
                          ? 'bg-emerald-500/10 text-emerald-200'
                          : l.kind === 'del'
                            ? 'bg-rose-500/10 text-rose-200'
                            : 'text-zinc-500'
                      }
                    >
                      <span className="inline-block w-10 shrink-0 select-none pl-2 text-right text-[10px] text-zinc-600">
                        {l.oldLine ?? ''}
                      </span>
                      <span className="inline-block w-10 shrink-0 select-none pr-1 text-right text-[10px] text-zinc-600">
                        {l.newLine ?? ''}
                      </span>
                      <span className="inline-block w-3 shrink-0 select-none">{l.kind === 'add' ? '+' : l.kind === 'del' ? '−' : ' '}</span>
                      <span className="whitespace-pre-wrap break-words pr-2">{l.text || ' '}</span>
                    </div>
                  ))}
                  {proposalDiff.length > DIFF_LIMIT && (
                    <div className="px-2 pt-1 text-zinc-500">
                      …{proposalDiff.length - DIFF_LIMIT} baris lain disembunyikan; isi usulan tetap utuh.
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {note && <p className="text-[11px] text-teal-200">{note}</p>}
          {error && <p className="text-[11px] text-amber-300">{error}</p>}
        </div>

        {/* Kanan: asisten AI */}
        <aside className="flex min-h-[320px] flex-col overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]">
          <div className="border-b border-white/5 px-3 py-2 text-xs font-semibold text-zinc-200">
            Asisten AI <span className="font-normal text-zinc-500">· mengubah berkas aktif</span>
          </div>
          <div ref={chatEnd} className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3 text-xs">
            {!chat.length && !busy && (
              <p className="text-zinc-500">
                Tulis perintah, misalnya: “tambahkan mode gelap”, “perbaiki tombol yang tidak bereaksi”, atau “pecah gaya ke styles.css”.
                AI akan mengusulkan isi berkas baru, lalu Anda memilih Terapkan atau Tolak.
              </p>
            )}
            {chat.map((m, i) => (
              <div
                key={`${m.at}-${i}`}
                className={`whitespace-pre-wrap break-words rounded-xl px-2.5 py-2 ${m.role === 'user' ? 'ml-6 bg-indigo-500/15 text-indigo-100' : 'mr-6 bg-black/30 text-zinc-300'}`}
              >
                {m.content}
              </div>
            ))}
            {busy && (
              <div className="mr-6 rounded-xl bg-black/30 px-2.5 py-2 text-zinc-400">
                <span className="flex items-center gap-1.5">
                  <Loader2 className="h-3 w-3 animate-spin" /> AI sedang menulis…
                </span>
                {stream && <pre className="mt-1 max-h-24 overflow-hidden whitespace-pre-wrap text-[10px] opacity-60">{stream.slice(-400)}</pre>}
              </div>
            )}
          </div>
          <div className="border-t border-white/5 p-2.5">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void send();
                }
              }}
              rows={3}
              disabled={busy || !active}
              placeholder={`Contoh: tambahkan tombol reset ke ${active?.path ?? 'berkas aktif'}…`}
              aria-label="Perintah untuk asisten AI"
              className="input resize-none text-xs"
            />
            <div className="mt-2 flex items-center gap-1.5">
              <button onClick={() => void send()} disabled={busy || !input.trim() || !active} className="btn btn-primary flex-1 !py-1.5 text-xs disabled:opacity-40">
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />} Kirim
              </button>
              {busy && (
                <button onClick={stop} className="btn btn-ghost !py-1.5 text-xs !text-rose-300">
                  Hentikan
                </button>
              )}
            </div>
            <p className="mt-1.5 text-[10px] text-zinc-600">Enter mengirim, Shift+Enter baris baru. Berkas disimpan di perangkat ini.</p>
          </div>
        </aside>
      </div>
    </section>
  );
}
