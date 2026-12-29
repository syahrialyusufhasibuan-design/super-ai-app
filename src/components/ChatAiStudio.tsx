'use client';

import { useEffect, useRef, useState } from 'react';
import { CircleStop, Loader2, MessageCircle, Send, Trash2 } from 'lucide-react';
import { Markdown } from './Markdown';
import { buildApiMessages, streamChat } from '@/lib/client';
import { usePromptSeed } from '@/lib/hooks';
import { clearStudioResult, loadStudioResult, saveStudioResult } from '@/lib/studio-save';
import { uid } from '@/lib/store';
import type { PromptSeed, Settings, UIMessage } from '@/lib/types';

const STORE = 'chatai';
const SARAN = [
  'Jelaskan apa itu kecerdasan buatan dengan bahasa sehari-hari.',
  'Buatkan rencana belajar 7 hari untuk pemula desain.',
  'Tulis ringkasan singkat tentang manfaat berolahraga pagi.',
];

const SYSTEM = 'Kamu adalah asisten chat yang ramah, jelas, dan akurat. Jawab dalam bahasa Indonesia dengan Markdown singkat.';

function muatPesan(): UIMessage[] {
  const raw = loadStudioResult(STORE);
  if (!raw) return [];
  try {
    const data = JSON.parse(raw) as unknown;
    if (!Array.isArray(data)) return [];
    return data.filter(
      (m): m is UIMessage =>
        Boolean(m) &&
        (m.role === 'user' || m.role === 'assistant') &&
        typeof m.content === 'string' &&
        typeof m.id === 'string',
    );
  } catch {
    return [];
  }
}

/** Chat AI: obrolan ringkas dengan AI memakai rantai penyedia aplikasi; riwayat tersimpan di perangkat. */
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
  const [pesan, setPesan] = useState<UIMessage[]>(() => muatPesan());
  const [draft, setDraft] = useState('');
  const [stream, setStream] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [provider, setProvider] = useState('');
  const abortRef = useRef<AbortController | null>(null);
  const scroller = useRef<HTMLDivElement>(null);

  usePromptSeed(seed, (text) => setDraft(text), onSeedApplied);

  useEffect(() => {
    if (pesan.length) saveStudioResult(STORE, JSON.stringify(pesan));
    else clearStudioResult(STORE);
  }, [pesan]);

  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [pesan.length, stream, error]);

  const kirim = async (teks?: string) => {
    const isi = (teks ?? draft).trim();
    if (!isi || busy) return;
    setError('');
    const userMsg: UIMessage = { id: uid(), role: 'user', content: isi, mode: 'chat', ts: Date.now() };
    const riwayat = [...pesan, userMsg];
    setPesan(riwayat);
    setDraft('');
    setBusy(true);
    setStream('');
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    let acc = '';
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
            setStream(acc);
          },
          onDone: (done) => {
            if (done?.provider) {
              namaPenyedia = done.provider;
              setProvider(namaPenyedia);
              onProvider?.(namaPenyedia);
            }
            const balasan: UIMessage = {
              id: uid(),
              role: 'assistant',
              content: acc || '(jawaban kosong — coba kirim ulang)',
              mode: 'chat',
              ts: Date.now(),
              provider: namaPenyedia || undefined,
            };
            setPesan((prev) => [...prev, balasan]);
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
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError') setError(e instanceof Error ? e.message : 'Koneksi ke AI terputus.');
    } finally {
      setBusy(false);
    }
  };

  const hentikan = () => {
    abortRef.current?.abort();
    if (stream) {
      setPesan((prev) => [...prev, { id: uid(), role: 'assistant', content: `${stream}\n\n_(dihentikan pengguna)_`, mode: 'chat', ts: Date.now() }]);
    }
    setStream('');
    setBusy(false);
  };

  const baru = () => {
    if (busy) return;
    setPesan([]);
    setDraft('');
    setStream('');
    setError('');
    clearStudioResult(STORE);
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
        <button onClick={baru} disabled={busy || (!pesan.length && !stream && !draft)} className="btn btn-ghost ml-auto !py-1.5 text-xs disabled:opacity-40">
          <Trash2 className="h-3.5 w-3.5" /> Chat baru
        </button>
      </header>

      <div ref={scroller} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4">
        {!pesan.length && !stream && (
          <div className="mx-auto mt-6 max-w-xl text-center">
            <MessageCircle className="mx-auto h-8 w-8 text-emerald-300" />
            <p className="mt-3 text-sm text-zinc-300">Mulai obrolan dengan menulis pertanyaan di bawah, atau pakai saran ini.</p>
            <div className="mt-4 grid gap-2 text-left">
              {SARAN.map((s) => (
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
              className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                m.role === 'user' ? 'bg-indigo-600/80 text-white' : 'glass text-zinc-200'
              }`}
            >
              {m.role === 'assistant' ? <Markdown text={m.content} /> : <p className="whitespace-pre-wrap break-words">{m.content}</p>}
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
    </section>
  );
}
