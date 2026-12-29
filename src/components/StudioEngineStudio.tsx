'use client';

import { useEffect, useState } from 'react';
import { Download, ExternalLink, Loader2, RefreshCw, Sparkles, Trash2 } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { studioEngineHtml, type StudioEngineKind, type StudioEngineResult } from '@/lib/studio-engines';
import { downloadReport } from '@/lib/file-io';
import { clearStudioResult, loadStudioInputs, loadStudioResult, saveStudioInputs, saveStudioResult } from '@/lib/studio-save';
import { usePromptSeed } from '@/lib/hooks';
import StudioFileBar from './StudioFileBar';
import { useStudioUndo } from '@/lib/studio-undo';
import { WorkspaceAttachmentDock } from '@/components/WorkspaceAttachments';
import AttachmentUseButton from '@/components/AttachmentUseButton';
import type { PromptSeed, Settings } from '@/lib/types';

interface Props {
  kind: StudioEngineKind;
  title: string;
  subtitle: string;
  placeholder: string;
  icon: LucideIcon;
  iconClass?: string;
  settings?: Settings;
  seed?: PromptSeed | null;
  onSeedApplied?: () => void;
}

/** Studio dengan mesin lokal: brief langsung menghasilkan berkas HTML nyata yang bisa dimainkan/dilihat dan diunduh. */
export default function StudioEngineStudio({
  kind,
  title,
  subtitle,
  placeholder,
  icon: Icon,
  iconClass = 'text-indigo-400',
  seed,
  onSeedApplied,
}: Props) {
  const [brief, setBrief] = useState(() => loadStudioInputs(kind).brief ?? '');
  const [result, setResult] = useState<StudioEngineResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const { pushUndo } = useStudioUndo();

  useEffect(() => {
    saveStudioInputs(kind, { brief });
  }, [kind, brief]);

  useEffect(() => {
    const saved = loadStudioResult(kind);
    if (!saved) return;
    const b = loadStudioInputs(kind).brief ?? '';
    const meta = studioEngineHtml(kind, b);
    setResult({ ...meta, html: saved });
  }, [kind]);

  usePromptSeed(seed, (text) => setBrief(text), onSeedApplied);

  const buat = async () => {
    if (!brief.trim() || busy) return;
    setBusy(true);
    setNotice('');
    try {
      // Beri satu tick agar UI menampilkan status memproses; pembuatan berjalan lokal dan cepat.
      await new Promise((r) => setTimeout(r, 30));
      const next = studioEngineHtml(kind, brief.trim());
      setResult(next);
      saveStudioResult(kind, next.html);
      setNotice(`${next.summary} Berkas siap dipakai dan bisa diunduh sebagai ${next.filename}.`);
    } finally {
      setBusy(false);
    }
  };

  const unduh = () => {
    if (!result) return;
    downloadReport(
      result.filename,
      result.html,
      'text/html;charset=utf-8',
      (msg) => {
        if (!msg) return;
        setNotice(msg.kind === 'ok' ? `Berkas ${result.filename} diunduh. ${msg.text}` : msg.text);
      },
      `Berkas ${result.filename} berhasil diunduh.`,
    );
  };

  const bukaTab = () => {
    if (!result) return;
    const url = URL.createObjectURL(new Blob([result.html], { type: 'text/html;charset=utf-8' }));
    window.open(url, '_blank', 'noopener,noreferrer');
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  const hapus = () => {
    const previousBrief = brief;
    const previousResult = result;
    setBrief('');
    setResult(null);
    setNotice('');
    clearStudioResult(kind);
    pushUndo('Hasil studio dihapus', () => {
      setBrief(previousBrief);
      setResult(previousResult);
      if (previousResult) saveStudioResult(kind, previousResult.html);
      setNotice('Hasil dikembalikan.');
    });
  };

  return (
    <section className="h-full overflow-y-auto p-5">
      <WorkspaceAttachmentDock inline title={`Lampiran ${title}`} />
      <header className="mb-4">
        <h2 className="mb-1 flex items-center gap-2 text-xl font-bold text-white">
          <Icon className={`h-5 w-5 ${iconClass}`} /> {title}
        </h2>
        <p className="text-[11px] text-zinc-500">{subtitle}</p>
      </header>

      <div className="grid gap-3">
        <textarea
          value={brief}
          onChange={(e) => setBrief(e.target.value)}
          rows={3}
          placeholder={placeholder}
          className="input"
        />
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={buat} disabled={busy || !brief.trim()} className="btn btn-primary">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {busy ? 'Merakit…' : 'Buat sekarang'}
          </button>
          <AttachmentUseButton onlyText onUse={(text) => setBrief(text)} />
          {result && (
            <button type="button" onClick={buat} disabled={busy} className="btn btn-ghost text-xs">
              <RefreshCw className="h-3.5 w-3.5" /> Buat ulang
            </button>
          )}
          <span className="text-[10.5px] text-zinc-600">Dibuat lokal di browser — tanpa antrean, tanpa kuota.</span>
        </div>
      </div>

      {notice && <p className="mt-3 text-[11px] text-emerald-300">{notice}</p>}

      {result && (
        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-zinc-200">Hasil nyata — {result.filename}</span>
            <button type="button" onClick={unduh} className="btn btn-ghost !py-1.5 text-xs">
              <Download className="h-3.5 w-3.5" /> Unduh .html
            </button>
            <button type="button" onClick={bukaTab} className="btn btn-ghost !py-1.5 text-xs">
              <ExternalLink className="h-3.5 w-3.5" /> Buka di tab baru
            </button>
            <button type="button" onClick={hapus} className="btn btn-ghost !py-1.5 text-xs text-rose-300">
              <Trash2 className="h-3.5 w-3.5" /> Hapus
            </button>
          </div>
                      <iframe
            key={result.filename}
            title={`Pratinjau ${title}`}
            srcDoc={result.html}
            className="h-[560px] w-full rounded-2xl border border-white/10 bg-black"
            sandbox="allow-scripts"
          />
          <p className="text-[11px] leading-relaxed text-zinc-500">{result.summary}</p>
        </div>
      )}

      {!result && !busy && (
        <p className="mt-4 rounded-xl border border-dashed border-white/10 p-4 text-[11px] text-zinc-500">
          Tulis ide lalu tekan &quot;Buat sekarang&quot;. Studio ini langsung membuat berkas HTML berisi game atau animasi yang
          bisa dimainkan/dilihat di pratinjau, lalu diunduh sebagai satu berkas mandiri.
        </p>
      )}

      <StudioFileBar
        studio={kind}
        title={title}
        brief={brief}
        inputs={{ brief }}
        result={result?.html ?? ''}
        onLoad={(d) => {
          const nextBrief = d.brief ?? d.inputs?.brief ?? '';
          setBrief(nextBrief);
          const meta = studioEngineHtml(kind, nextBrief);
          setResult({ ...meta, html: d.result });
          saveStudioResult(kind, d.result);
        }}
      />
      <p className="mt-3 text-[10.5px] text-zinc-600">
        Berkas tersimpan otomatis di perangkat ini. Nama unduhan: {result?.filename ?? '—'}.
      </p>
    </section>
  );
}
