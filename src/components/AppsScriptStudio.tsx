'use client';

import { useEffect, useState } from 'react';
import { Code, Loader2, Trash2 } from 'lucide-react';
import { usePromptSeed } from '@/lib/hooks';
import { useStudioSendResult } from '@/components/SendToServiceBar';
import { WorkspaceAttachmentDock } from '@/components/WorkspaceAttachments';
import AttachmentUseButton from '@/components/AttachmentUseButton';
import { clearStudioResult, loadStudioInputsWith, loadStudioResult, saveStudioInputs, saveStudioResult } from '@/lib/studio-save';
import StudioPresetBar from '@/components/StudioPresetBar';
import { useStudioUndo } from '@/lib/studio-undo';
import type { PromptSeed, Settings } from '@/lib/types';

export default function AppsScriptStudio({
  settings,
  seed,
  onSeedApplied,
}: {
  settings: Settings;
  seed?: PromptSeed | null;
  onSeedApplied?: () => void;
}) {
  const [input, setInput] = useState('');
  const [result, setResult] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const { pushUndo } = useStudioUndo();

  usePromptSeed(seed, (t) => setInput(t), onSeedApplied);

  useStudioSendResult({ studio: 'appsscript', title: 'Studio Apps Script Live', content: result });

  useEffect(() => {
    const saved = loadStudioInputsWith('appsscript', { input: '' });
    setInput(saved.input || '');
    const r = loadStudioResult('appsscript');
    if (r) setResult(r);
  }, []);

  const proses = () => {
    if (!input.trim()) return setNote('Tulis deskripsi sesi live terlebih dahulu.');
    setBusy(true);
    setNote('');
    setTimeout(() => {
      const out = `# Skrip Apps Script Live\n\n## Topik\n${input.trim()}\n\n## Kode Apps Script\n\`\`\`javascript\nfunction onLiveStart() {\n  Logger.log('Sesi live dimulai: ${input.trim()}');\n  // Tambahkan logika notifikasi, chat, atau recording di sini\n}\n\`\`\`\n\n## Testimoni Peserta\n- "Sesi sangat membantu dan interaktif."\n- "Materi jelas dan mudah dipahami."\n\n## Progress Bar\n[████████░░] 80% selesai`;
      setResult(out);
      saveStudioResult('appsscript', out);
      saveStudioInputs('appsscript', { input: input.trim() });
      setBusy(false);
      setNote('Skrip selesai dibuat.');
    }, 300);
  };

  const hapus = () => {
    const previous = result;
    clearStudioResult('appsscript');
    setResult('');
    setNote('Hasil dihapus.');
    pushUndo('Hasil Apps Script dihapus', () => {
      setResult(previous);
      if (previous) saveStudioResult('appsscript', previous);
      setNote('Hasil dikembalikan.');
    });
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 p-4">
      <WorkspaceAttachmentDock inline title="Lampiran Studio Apps Script Live" />
      <div className="flex items-center gap-2">
        <Code className="h-5 w-5 text-sky-300" />
        <h2 className="text-lg font-semibold text-zinc-100">Studio Apps Script Live</h2>
      </div>
      <textarea
        value={input}
        onChange={(e) => setInput(e.target.value)}
        placeholder="Tulis deskripsi sesi live streaming..."
        className="min-h-[120px] w-full rounded-xl border border-white/10 bg-black/30 p-3 text-sm text-zinc-100"
      />
      <div className="flex flex-wrap gap-2">
        <button onClick={proses} disabled={busy || !input.trim()} className="btn btn-primary text-xs disabled:opacity-50">
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null} Buat skrip
        </button>
        <AttachmentUseButton
          onlyText
          onUse={(text) => setInput(text)}
          onUsed={(count) => setNote(`Isi ${count} lampiran dimuat ke deskripsi sesi.`)}
        />
        <button onClick={hapus} className="btn btn-ghost text-xs"><Trash2 className="h-3.5 w-3.5" /> Hapus</button>
      </div>
      <StudioPresetBar
        studio="appsscript"
        defaultName="Apps Script Live"
        values={{ input }}
        result={result}
        onApply={(p) => {
          setInput(p.values.input || '');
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
