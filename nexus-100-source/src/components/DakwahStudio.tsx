'use client';

import { useEffect, useRef, useState } from 'react';
import { BookOpen, Loader2, Sparkles, Trash2 } from 'lucide-react';
import { usePromptSeed } from '@/lib/hooks';
import { useStudioSendResult } from '@/components/SendToServiceBar';
import { WorkspaceAttachmentDock } from '@/components/WorkspaceAttachments';
import AttachmentUseButton from '@/components/AttachmentUseButton';
import { clearStudioResult, loadStudioInputsWith, loadStudioResult, saveStudioInputs, saveStudioResult } from '@/lib/studio-save';
import { useStudioUndo } from '@/lib/studio-undo';
import { quickText } from '@/lib/providers';
import StudioPresetBar from '@/components/StudioPresetBar';
import { studioContextRaw } from '@/lib/side-chat';
import { useStudioContext } from '@/lib/studio-context';
import type { PromptSeed, Settings } from '@/lib/types';

export default function DakwahStudio({
  settings,
  seed,
  onSeedApplied,
}: {
  settings: Settings;
  seed?: PromptSeed | null;
  onSeedApplied?: () => void;
}) {
  const [input, setInput] = useState('');
  const [audience, setAudience] = useState('');
  const [duration, setDuration] = useState('');
  const [result, setResult] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const aiAbort = useRef<AbortController | null>(null);

  usePromptSeed(seed, (t) => setInput(t), onSeedApplied);

  useStudioSendResult({ studio: 'dakwah', title: 'Naskah Dakwah', content: result });
  // Side chat membaca isian yang sedang diketik dan naskah terbaru, bukan hanya simpanan di perangkat.
  useStudioContext('dakwah', () => studioContextRaw('dakwah', { inputs: { input, audience, duration }, result }));

  useEffect(() => {
    const saved = loadStudioInputsWith('dakwah', { input: '', audience: '', duration: '' });
    setInput(saved.input || '');
    setAudience(saved.audience || '');
    setDuration(saved.duration || '');
    const r = loadStudioResult('dakwah');
    if (r) setResult(r);
  }, []);

  useEffect(() => {
    saveStudioInputs('dakwah', { input, audience, duration });
  }, [input, audience, duration]);

  /** Template lokal cepat: tidak butuh jaringan dan tidak pernah menunggu. */
  const naskahLokal = (topik: string, sasaran: string, durasi: string) => {
    const aud = sasaran.trim();
    const lama = durasi.trim();
    return `# Naskah Dakwah

## Topik
${topik}
${aud ? `\n## Sasaran Audiens\n${aud}\n` : ''}${lama ? `\n## Durasi\n${lama}\n` : ''}
## Pembukaan
Assalamu'alaikum warahmatullahi wabarakatuh. Alhamdulillah, pada kesempatan ini kita akan membahas ${topik}${aud ? ` untuk ${aud}` : ''}.

## Isi
1. Poin pertama yang relevan dengan topik${aud ? ` dan kebutuhan ${aud}` : ''}.
2. Poin kedua dengan dalil atau contoh.
3. Poin ketiga sebagai penutup.

## Penutup
Semoga bermanfaat${aud ? ` bagi ${aud}` : ''}. Wassalamu'alaikum warahmatullahi wabarakatuh.${lama ? `\n\n_Alokasi waktu: ${lama}._` : ''}`;
  };

  const proses = () => {
    const topik = input.trim();
    if (!topik) return setNote('Tulis topik atau ide dakwah terlebih dahulu.');
    const out = naskahLokal(topik, audience, duration);
    setResult(out);
    saveStudioResult('dakwah', out);
    saveStudioInputs('dakwah', { input: topik, audience, duration });
    setNote('Naskah draf lokal selesai dibuat. Tekan "Perbaiki dengan AI" bila ingin versi AI.');
  };

  /** Opsional: minta AI memperbaiki draf lokal. Draf lokal tetap utuh bila gagal atau dibatalkan. */
  const perbaikiAi = async () => {
    const topik = input.trim();
    if (!topik) return setNote('Tulis topik atau ide dakwah terlebih dahulu.');
    const ctrl = new AbortController();
    aiAbort.current = ctrl;
    setBusy(true);
    setNote('Meminta AI memperbaiki draf...');
    try {
      const prompt = `Buat naskah dakwah (ceramah/pembelajaran) tentang: ${topik}.
${audience.trim() ? `Sasaran audiens: ${audience.trim()}.\n` : ''}${duration.trim() ? `Durasi: ${duration.trim()}.\n` : ''}
Format markdown:
# Naskah Dakwah
## Topik
[ringkas topik]
## Pembukaan
[salam dan pembukaan]
## Isi
1. [poin pertama dengan dalil/contoh]
2. [poin kedua dengan dalil/contoh]
3. [poin ketiga sebagai penutup]
## Penutup
[salam penutup]

Bahasa Indonesia, hangat, jelas, dan hormat.`;
      const out = await quickText(prompt, settings, 'Kamu adalah penulis naskah dakwah yang hangat, jelas, dan hormat.', ctrl.signal);
      setResult(out);
      saveStudioResult('dakwah', out);
      setNote('Naskah versi AI selesai dibuat.');
    } catch (e) {
      setNote(
        ctrl.signal.aborted
          ? 'Permintaan AI dibatalkan. Draf lokal tetap tersedia.'
          : e instanceof Error
            ? e.message
            : 'Gagal memperbaiki dengan AI. Draf lokal tetap tersedia.',
      );
    } finally {
      if (aiAbort.current === ctrl) aiAbort.current = null;
      setBusy(false);
    }
  };

  const { pushUndo } = useStudioUndo();

  const hapus = () => {
    const previous = result;
    clearStudioResult('dakwah');
    setResult('');
    setNote('Hasil dihapus.');
    pushUndo('Hasil naskah dihapus', () => { setResult(previous); });
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 p-4">
      <WorkspaceAttachmentDock inline title="Lampiran Studio Naskah Dakwah" />
      <div className="flex items-center gap-2">
        <BookOpen className="h-5 w-5 text-emerald-300" />
        <h2 className="text-lg font-semibold text-zinc-100">Studio Naskah Dakwah</h2>
      </div>
      <textarea
        value={input}
        onChange={(e) => setInput(e.target.value)}
        placeholder="Tulis topik atau ide dakwah..."
        className="min-h-[120px] w-full rounded-xl border border-white/10 bg-black/30 p-3 text-sm text-zinc-100"
      />
      <div className="flex flex-wrap gap-2">
        <input
          value={audience}
          onChange={(e) => setAudience(e.target.value)}
          placeholder="Sasaran audiens (opsional), mis. remaja masjid"
          className="input flex-1 !py-2 text-xs"
          aria-label="Sasaran audiens"
        />
        <input
          value={duration}
          onChange={(e) => setDuration(e.target.value)}
          placeholder="Durasi (opsional), mis. 7 menit"
          className="input w-56 !py-2 text-xs"
          aria-label="Durasi naskah"
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <button onClick={proses} disabled={!input.trim()} className="btn btn-primary text-xs disabled:opacity-50">
          Buat naskah
        </button>
        <button onClick={() => void perbaikiAi()} disabled={busy || !input.trim()} className="btn btn-ghost text-xs disabled:opacity-50">
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />} Perbaiki dengan AI
        </button>
        {busy && (
          <button type="button" onClick={() => aiAbort.current?.abort()} className="btn btn-ghost text-xs">
            Batalkan
          </button>
        )}
        <AttachmentUseButton
          onlyText
          onUse={(text) => setInput(text)}
          onUsed={(count) => setNote(`Isi ${count} lampiran dimuat ke topik.`)}
        />
        <button onClick={hapus} className="btn btn-ghost text-xs">
          <Trash2 className="h-3.5 w-3.5" /> Hapus
        </button>
      </div>
      <StudioPresetBar
        studio="dakwah"
        defaultName="Naskah Dakwah"
        values={{ input, audience, duration }}
        result={result}
        onApply={(p) => {
          setInput(p.values.input || '');
          setAudience(p.values.audience || '');
          setDuration(p.values.duration || '');
          if (p.result) setResult(p.result);
        }}
      />
      {note && <div className="text-xs text-zinc-400">{note}</div>}
      {result && (
        <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-white/10 bg-black/20 p-3">
          <pre className="whitespace-pre-wrap text-sm text-zinc-200">{result}</pre>
        </div>
      )}
    </div>
  );
}
