'use client';
import { useState } from 'react';
import { ArrowRight, Globe, Loader2, Search, Sparkles } from 'lucide-react';
import Markdown from './Markdown';
import { searchWeb, streamChat } from '@/lib/client';
import { buildApiMessages } from '@/lib/client';
import { usePromptSeed } from '@/lib/hooks';
import { useWorkspaceAiAttachments, WorkspaceAttachmentDock } from './WorkspaceAttachments';
import { useStudioSendResult } from './SendToServiceBar';
import type { PromptSeed, Settings, Source } from '@/lib/types';

export default function SearchPanel({
  settings,
  seed,
  onSeedApplied,
}: {
  settings: Settings;
  seed?: PromptSeed | null;
  onSeedApplied?: () => void;
}) {
  usePromptSeed(seed, (t) => setQ(t), onSeedApplied);
  const { attachments: lampiran, errors: lampiranErrors } = useWorkspaceAiAttachments();
  const [q, setQ] = useState('');
  const [sources, setSources] = useState<Source[]>([]);
  const [provider, setProvider] = useState('');
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useStudioSendResult({
    studio: 'search',
    title: 'Riset Web',
    brief: q,
    fileName: 'riset-web.md',
    mime: 'text/markdown',
    content: answer
      ? `${answer}${sources.length ? `\n\nSumber:\n${sources.map((s, i) => `[${i + 1}] ${s.title} — ${s.url}`).join('\n')}` : ''}`
      : '',
  });

  const run = async () => {
    if (!q.trim()) return;
    setBusy(true);
    setError(lampiranErrors.join('\n'));
    setAnswer('');
    try {
      const res = await searchWeb(q, true);
      setSources(res.sources);
      setProvider(res.provider);
      const daftar = res.sources.map((s, i) => `[${i + 1}] ${s.title} — ${s.url}\n${s.excerpt || s.snippet}`).join('\n\n');
      let acc = '';
      await streamChat(
        {
          messages: buildApiMessages([
            {
              id: 'x',
              role: 'user',
              content: `${q}\n\nHasil pencarian web (sumber: ${res.provider}):\n\n${daftar}\n\nJawab hanya berdasarkan sumber web dan lampiran yang diberikan; sebut rujukan web bernomor seperti [1].`,
              mode: 'research',
              ts: Date.now(),
            },
          ]),
          mode: 'research',
          settings,
          attachments: lampiran,
        },
        {
          onDelta: (t) => {
            acc += t;
            setAnswer(acc);
          },
          onError: (m) => setError(m),
          onDone: () => undefined,
        },
        new AbortController().signal,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Pencarian gagal');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="h-full overflow-y-auto p-5">
      <WorkspaceAttachmentDock inline title="Lampiran Riset Web" />
      <header className="mb-4">
        <h2 className="flex items-center gap-2 text-xl font-bold text-white">
          <Globe className="h-5 w-5 text-emerald-400" /> Riset Web
        </h2>
        <p className="text-sm text-zinc-400">Mesin pencarian tanpa API key + ringkasan AI dengan rujukan yang bisa diklik.</p>
      </header>

      <div className="glass flex gap-2 rounded-2xl p-2">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && run()}
          placeholder="Contoh: tren harga beras Indonesia November 2026"
          className="input !border-0 !bg-transparent focus:!shadow-none"
        />
        <button onClick={run} disabled={busy} className="btn btn-primary disabled:opacity-50">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />} Cari
        </button>
      </div>
      {error && <p className="mt-3 whitespace-pre-line text-sm text-amber-300">{error}</p>}

      <div className="mt-4 grid gap-4 lg:grid-cols-[0.9fr_1.1fr]">
        <ol className="space-y-2">
          <li className="text-xs uppercase tracking-wider text-zinc-500">Sumber {provider ? `· ${provider}` : ''}</li>
          {sources.map((s, i) => (
            <li key={s.url + i} className="rise rounded-xl border border-white/10 bg-black/30 p-3">
              <a href={s.url} target="_blank" rel="noreferrer" className="group flex items-start gap-2">
                <span className="chip !text-[10px]">{i + 1}</span>
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-zinc-100 group-hover:text-emerald-300">{s.title}</span>
                  <span className="mt-1 block text-xs leading-relaxed text-zinc-400">{s.snippet}</span>
                  <span className="mt-1 flex items-center gap-1 text-[11px] text-emerald-400/80">
                    buka situs <ArrowRight className="h-3 w-3" />
                  </span>
                </span>
              </a>
            </li>
          ))}
          {!sources.length && !busy && <li className="text-sm text-zinc-500">Belum ada pencarian.</li>}
        </ol>

        <div className="glass min-h-[180px] rounded-2xl p-4">
          <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-white">
            <Sparkles className="h-4 w-4 text-emerald-400" /> Ringkasan AI
          </h3>
          {answer ? <Markdown text={answer} /> : <p className="text-sm text-zinc-500">Jawaban akan muncul di sini setelah pencarian selesai.</p>}
        </div>
      </div>
    </section>
  );
}
