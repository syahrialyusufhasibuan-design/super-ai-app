'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { CircleStop, Loader2, MessageCircle, Plus, Send, Trash2 } from 'lucide-react';
import { Markdown } from './Markdown';
import PrivacyNotice from './PrivacyNotice';
import { scanPrivacy } from '@/lib/privacy-guard';
import { buildApiMessages, streamChat } from '@/lib/client';
import { usePromptSeed } from '@/lib/hooks';
import { uid } from '@/lib/store';
import { recordStudioHistory, registerStudioHistoryAdapter } from '@/lib/studio-save';
import { publishArtifact } from '@/lib/shared-bus';
import { executeStudioTools, parseToolCalls, stripToolCalls, type ToolCall } from '@/lib/studio-tools';
import ChatToolCards from './ChatToolCards';
import { useStudioSendResult } from '@/components/SendToServiceBar';
import type { PromptSeed, Settings, UIMessage } from '@/lib/types';

const STORE = 'chatai';
const STORE_KEY = 'superai.chatai.convs.v1';
const SYSTEM = 'Kamu adalah asisten chat yang ramah, jelas, dan akurat. Jawab dalam bahasa Indonesia dengan Markdown singkat.';

interface ChatAiConv {
  id: string;
  title: string;
  messages: UIMessage[];
  updatedAt: number;
}

function muatKonv(): ChatAiConv[] {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr) && arr.length) {
        return arr.filter((c) => c && typeof c.id === 'string' && Array.isArray(c.messages));
      }
    }
  } catch {
    /* ignore */
  }
  // Migrasi format lama: satu daftar pesan di superai.studio-results.v1.
  try {
    const legacyRaw = localStorage.getItem('superai.studio-results.v1');
    if (legacyRaw) {
      const arr = JSON.parse(legacyRaw);
      const entry = Array.isArray(arr) ? arr.find((r) => r?.studio === STORE && typeof r?.data === 'string') : null;
      if (entry) {
        const msgs = JSON.parse(entry.data);
        if (Array.isArray(msgs) && msgs.length) {
          const conv: ChatAiConv = { id: uid(), title: judulDariPesan(msgs), messages: msgs, updatedAt: Date.now() };
          localStorage.setItem(STORE_KEY, JSON.stringify([conv]));
          return [conv];
        }
      }
    }
  } catch {
    /* ignore */
  }
  return [];
}

function simpanKonv(list: ChatAiConv[]) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(list));
  } catch {
    /* ignore */
  }
}

function judulDariPesan(msgs: UIMessage[]): string {
  const first = msgs.find((m) => m.role === 'user');
  const teks = (first?.content ?? '').trim();
  return teks ? teks.slice(0, 40) : 'Obrolan baru';
}

function convBaru(): ChatAiConv {
  return { id: uid(), title: 'Obrolan baru', messages: [], updatedAt: Date.now() };
}

export default function ChatAiStudio({
  settings,
  onQuota,
  onProvider,
  seed,
  onSeedApplied,
}: {
  settings: Settings;
  onQuota?: (ms: number) => void;
  onProvider?: (label: string) => void;
  seed?: PromptSeed | null;
  onSeedApplied?: () => void;
}) {
  const [konvList, setKonvList] = useState<ChatAiConv[]>(() => {
    const loaded = muatKonv();
    if (loaded.length) return loaded;
    const c = convBaru();
    simpanKonv([c]);
    return [c];
  });
  // Pakai percakapan pertama dari daftar yang baru dimuat; jangan baca localStorage dua kali.
  const [activeId, setActiveId] = useState<string>(() => konvList[0]?.id ?? '');
  // pastikan activeId valid
  useEffect(() => {
    if (!konvList.some((c) => c.id === activeId) && konvList.length) {
      setActiveId(konvList[0].id);
    }
  }, [konvList, activeId]);

  const active = konvList.find((c) => c.id === activeId) ?? konvList[0];
  const pesan = active?.messages ?? [];

  const [draft, setDraft] = useState('');
  const [stream, setStream] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [provider, setProvider] = useState('');
  const privacy = useMemo(() => scanPrivacy(draft), [draft]);
  const abortRef = useRef<AbortController | null>(null);
  const scroller = useRef<HTMLDivElement>(null);

  usePromptSeed(seed, (text) => setDraft(text), onSeedApplied);

  // Chat AI menyimpan percakapannya sendiri; daftarkan cara baca/tulis untuk riwayat versi.
  useEffect(
    () =>
      registerStudioHistoryAdapter(STORE, {
        read: () => {
          try {
            return localStorage.getItem(STORE_KEY);
          } catch {
            return null;
          }
        },
        write: (data) => {
          try {
            localStorage.setItem(STORE_KEY, data);
          } catch {
            /* ignore */
          }
        },
      }),
    [],
  );

  // simpan setiap perubahan; versi sebelumnya dicatat agar bisa di-undo
  const snapRef = useRef<string | null>(null);
  useEffect(() => {
    const snap = JSON.stringify(konvList);
    simpanKonv(konvList);
    if (snapRef.current !== null && snapRef.current !== snap) recordStudioHistory(STORE, snapRef.current);
    snapRef.current = snap;
  }, [konvList]);

  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [pesan.length, stream, error, activeId]);

  // Daftarkan hasil terakhir agar bisa dikirim ke studio lain.
  const lastAssistant = [...pesan].reverse().find((m) => m.role === 'assistant')?.content ?? '';
  const transcript = pesan.map((m) => `${m.role === 'user' ? 'Pengguna' : 'AI'}: ${m.content}`).join('\n\n');
  useStudioSendResult({
    studio: 'chatai',
    title: active?.title || 'Chat AI',
    content: lastAssistant || transcript,
  });

  const kirim = async (teks?: string) => {
    const isi = (teks ?? draft).trim();
    if (!isi || busy || !active) return;
    setError('');
    const userMsg: UIMessage = { id: uid(), role: 'user', content: isi, mode: 'chat', ts: Date.now() };
    const riwayat = [...pesan, userMsg];
    void publishArtifact({ from: 'chat', to: 'chatai', type: 'chat', kind: 'chatai', data: { role: 'user', content: userMsg.content, conversationId: activeId } }).catch(() => {});
    // update title on first message
    setKonvList((prev) =>
      prev.map((c) =>
        c.id === activeId
          ? { ...c, messages: riwayat, updatedAt: Date.now(), title: c.messages.length === 0 ? judulDariPesan(riwayat) : c.title }
          : c,
      ),
    );
    setDraft('');
    setBusy(true);
    setStream('');
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    let acc = '';
    let toolCalls: ToolCall[] = [];
    let toolMsgId = '';
    let namaPenyedia = '';
    try {
      await streamChat(
        { messages: buildApiMessages(riwayat), mode: 'chat', settings, memory: SYSTEM },
        {
          onMeta: (m) => {
            namaPenyedia = m.provider || '';
            setProvider(namaPenyedia);
            if (namaPenyedia) onProvider?.(namaPenyedia);
          },
          onDelta: (t) => {
            acc += t;
            setStream(stripToolCalls(acc));
          },
          onDone: (done) => {
            if (done?.provider) {
              namaPenyedia = done.provider;
              setProvider(namaPenyedia);
              onProvider?.(namaPenyedia);
            }
            const { calls: panggilanAlat, clean: hasilBersih } = parseToolCalls(acc);
            toolCalls = panggilanAlat;
            const balasan: UIMessage = {
              id: uid(),
              role: 'assistant',
              content: hasilBersih || (panggilanAlat.length ? 'Siap, saya kerjakan lewat studio:' : '(jawaban kosong — coba kirim ulang)'),
              mode: 'chat',
              ts: Date.now(),
              provider: namaPenyedia || undefined,
            };
            setKonvList((prev) =>
              prev.map((c) => (c.id === activeId ? { ...c, messages: [...riwayat, balasan], updatedAt: Date.now() } : c)),
            );
            if (panggilanAlat.length) toolMsgId = balasan.id;
            void publishArtifact({ from: 'chatai', to: 'chat', type: 'ai', kind: 'chatai', data: { role: 'assistant', content: balasan.content, provider: balasan.provider, conversationId: activeId } }).catch(() => {});
            setStream('');
            setBusy(false);
          },
          onError: (msg, retryAfterMs) => {
            if (retryAfterMs) onQuota?.(retryAfterMs);
            setError(msg);
            setStream('');
            setBusy(false);
          },
        },
        ctrl.signal,
      );
      if (toolMsgId && toolCalls.length) {
        const hasilAlat = await executeStudioTools(toolCalls, {
          settings,
          messageId: toolMsgId,
          onQuota: onQuota ? (ms: number) => onQuota(ms) : undefined,
        }).catch(() => []);
        if (hasilAlat.length) {
          const id = toolMsgId;
          setKonvList((prev) =>
            prev.map((c) =>
              c.id === activeId
                ? { ...c, messages: c.messages.map((m) => (m.id === id ? { ...m, toolResults: [...(m.toolResults ?? []), ...hasilAlat] } : m)) }
                : c,
            ),
          );
        }
        toolMsgId = '';
        toolCalls = [];
      }
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError') setError(e instanceof Error ? e.message : 'Koneksi ke AI terputus.');
    } finally {
      setBusy(false);
    }
  };

  const hentikan = () => {
    abortRef.current?.abort();
    if (stream) {
      setKonvList((prev) =>
        prev.map((c) =>
          c.id === activeId
            ? { ...c, messages: [...pesan, { id: uid(), role: 'assistant', content: `${stream}\n\n_(dihentikan pengguna)_`, mode: 'chat', ts: Date.now() }], updatedAt: Date.now() }
            : c,
        ),
      );
    }
    setStream('');
    setBusy(false);
  };

  const baru = () => {
    if (busy) return;
    const c = convBaru();
    setKonvList((prev) => [c, ...prev]);
    setActiveId(c.id);
    setDraft('');
    setStream('');
    setError('');
  };

  const hapus = (id: string) => {
    const next = konvList.filter((c) => c.id !== id);
    if (next.length === 0) {
      const c = convBaru();
      setKonvList([c]);
      setActiveId(c.id);
      return;
    }
    setKonvList(next);
    if (activeId === id) setActiveId(next[0].id);
  };

  return (
    <section className="flex h-full min-h-0 flex-col bg-[#090B10]">
      <header className="flex flex-wrap items-center gap-2 border-b border-white/5 px-5 py-3">
        <h2 className="flex items-center gap-2 text-xl font-bold text-white">
          <MessageCircle className="h-5 w-5 text-emerald-300" /> Chat AI
        </h2>
        <span className="text-[11px] text-zinc-500">
          {provider ? `Penyedia: ${provider}` : 'Obrolan cepat · riwayat tersimpan di perangkat'}
        </span>
        <button onClick={baru} disabled={busy} className="btn btn-ghost ml-auto !py-1.5 text-xs disabled:opacity-40">
          <Plus className="h-3.5 w-3.5" /> Obrolan baru
        </button>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* Daftar percakapan */}
        <aside className="w-56 shrink-0 border-r border-white/5 overflow-y-auto p-2">
          <ul className="space-y-1">
            {konvList.map((c) => (
              <li key={c.id}>
                <button
                  onClick={() => setActiveId(c.id)}
                  className={`w-full truncate rounded-lg px-3 py-2 text-left text-xs ${c.id === activeId ? 'bg-emerald-500/15 text-emerald-200' : 'text-zinc-300 hover:bg-white/5'}`}
                  title={c.title}
                >
                  {c.title}
                </button>
                {konvList.length > 1 && (
                  <button
                    onClick={() => hapus(c.id)}
                    className="ml-1 text-[10px] text-zinc-500 hover:text-rose-300"
                    aria-label={`Hapus ${c.title}`}
                  >
                    ×
                  </button>
                )}
              </li>
            ))}
          </ul>
        </aside>

        <div className="flex min-h-0 flex-1 flex-col">
          <div ref={scroller} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4">
            {!pesan.length && !stream && (
              <div className="mx-auto mt-6 max-w-xl text-center">
                <MessageCircle className="mx-auto h-8 w-8 text-emerald-300" />
                <p className="mt-3 text-sm text-zinc-300">Mulai obrolan dengan menulis pertanyaan di bawah, atau pakai saran ini.</p>
                <div className="mt-4 grid gap-2 text-left">
                  {['Jelaskan apa itu kecerdasan buatan dengan bahasa sehari-hari.', 'Buatkan rencana belajar 7 hari untuk pemula desain.', 'Tulis ringkasan singkat tentang manfaat berolahraga pagi.'].map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setDraft(s)}
                      className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-left text-xs text-zinc-300 hover:border-emerald-500/30 hover:bg-emerald-500/10"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {pesan.map((m) => (
              <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${m.role === 'user' ? 'bg-indigo-600/80 text-white' : 'glass text-zinc-200'}`}
                >
                  {m.role === 'assistant' ? (
                    <>
                      <Markdown text={m.content} />
                      <ChatToolCards results={m.toolResults} publishSettings={{ netlifyToken: settings.netlifyToken, onQuota: onQuota ? (ms: number) => onQuota(ms) : undefined } as any} onOpenAppStudio={() => {}} />
                    </>
                  ) : (
                    <p className="whitespace-pre-wrap break-words">{m.content}</p>
                  )}
                </div>
              </div>
            ))}

            {stream && (
              <div className="flex justify-start">
                <div className="glass max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed text-zinc-200">
                  <Markdown text={stream} />
                </div>
              </div>
            )}

            {busy && !stream && (
              <p className="flex items-center gap-2 text-xs text-zinc-400">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Menunggu jawaban…
              </p>
            )}
          </div>

          {privacy.length > 0 && (
            <div className="mx-5 mb-2">
              <PrivacyNotice findings={privacy} testId="chatai-privacy-warning" />
            </div>
          )}

          {error && (
            <p role="alert" className="mx-5 mb-2 rounded-lg border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-100">
              {error}
            </p>
          )}

          <div className="border-t border-white/5 p-3">
            <div className="flex items-end gap-2">
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void kirim();
                  }
                }}
                rows={2}
                placeholder="Tulis pesan untuk Chat AI… (Enter untuk kirim, Shift+Enter baris baru)"
                aria-label="Tulis pesan Chat AI"
                className="input min-h-[52px] flex-1 resize-none text-sm leading-relaxed"
              />
              {busy ? (
                <button onClick={hentikan} className="btn btn-ghost !py-2 text-xs text-rose-300">
                  <CircleStop className="h-4 w-4" /> Hentikan
                </button>
              ) : (
                <button onClick={() => void kirim()} disabled={!draft.trim()} className="btn btn-primary !py-2 text-xs disabled:opacity-40">
                  <Send className="h-4 w-4" /> Kirim
                </button>
              )}
            </div>
            <p className="mt-1.5 text-[10px] text-zinc-600">
              Chat AI memakai penyedia AI di Pengaturan. Tanpa kunci, aplikasi memakai penyedia gratis yang tersedia.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
