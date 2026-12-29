'use client';

import { useEffect, useRef, useState } from 'react';
import { Download, Loader2, Sparkles, Trash2, Upload } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { quickText } from '@/lib/providers';
import { clearStudioResult, loadStudioInputs, loadStudioResult, saveStudioInputs, saveStudioResult } from '@/lib/studio-save';
import { parseStudioFile, serializeStudioFile } from '@/lib/studio-file';
import { downloadReport, safeFileName } from '@/lib/file-io';
import { useStudioUndo } from '@/lib/studio-undo';
import { WorkspaceAttachmentDock } from '@/components/WorkspaceAttachments';
import AttachmentUseButton from '@/components/AttachmentUseButton';
import type { PromptSeed, Settings } from '@/lib/types';

interface Props {
  settings: Settings;
  id: string;
  title: string;
  subtitle: string;
  placeholder: string;
  icon: LucideIcon;
  iconClass?: string;
  system: string;
  buildPrompt: (brief: string) => string;
  seed?: PromptSeed | null;
  onSeedApplied?: () => void;
}

/** Studio serba-bisa: brief → jawaban AI terformat, hasil disimpan di perangkat dan bisa diekspor/dimuat. */
export default function ExtraStudio({
  settings,
  id,
  title,
  subtitle,
  placeholder,
  icon: Icon,
  iconClass = 'text-indigo-400',
  system,
  buildPrompt,
  seed,
  onSeedApplied,
}: Props) {
  const [brief, setBrief] = useState(() => loadStudioInputs(id).brief ?? '');
  const [out, setOut] = useState(() => loadStudioResult(id) ?? '');
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const [notice, setNotice] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const aiAbort = useRef<AbortController | null>(null);
  const { pushUndo } = useStudioUndo();

  // Simpan brief ke localStorage agar reload mengembalikan isian input.
  useEffect(() => {
    saveStudioInputs(id, { brief });
  }, [id, brief]);

  // Seed: isi brief dari modul/serahan studio lain.
  useEffect(() => {
    if (!seed) return;
    setBrief(seed.inputs?.brief || seed.text || '');
    onSeedApplied?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed?.at]);

  const run = async () => {
    if (!brief.trim() || loading) return;
    const ctrl = new AbortController();
    aiAbort.current = ctrl;
    setLoading(true);
    setErr('');
    setNotice('');
    try {
      const res = await quickText(buildPrompt(brief.trim()), settings, system, ctrl.signal);
      setOut(res);
      saveStudioResult(id, res);
    } catch (e) {
      setErr(ctrl.signal.aborted ? 'Permintaan AI dibatalkan.' : e instanceof Error ? e.message : 'Gagal membuat hasil.');
    } finally {
      if (aiAbort.current === ctrl) aiAbort.current = null;
      setLoading(false);
    }
  };

  const simpanKeFile = () => {
    if (!out) return;
    const data = serializeStudioFile({ studio: id, title, brief, result: out });
    downloadReport(
      `${safeFileName(brief || title, id)}-${id}.json`,
      data,
      'application/json',
      (msg) => {
        if (!msg) return;
        if (msg.kind === 'ok') {
          setNotice('Berkas proyek disimpan. Muat kembali kapan saja tanpa membuat ulang.');
          setErr('');
        } else {
          setNotice('');
          setErr(msg.text);
        }
      },
      'Berkas proyek berhasil disimpan.',
    );
  };

  const muatDariFile = async (file: File | undefined) => {
    if (!file) return;
    setErr('');
    setNotice('');
    try {
      const raw = await file.text();
      const data = parseStudioFile(raw, id);
      setBrief(data.brief ?? '');
      setOut(data.result);
      saveStudioResult(id, data.result);
      setNotice('Berkas proyek dimuat. Hasil lama tampil lagi tanpa membuat ulang.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Gagal memuat berkas.');
    }
  };

  const clear = () => {
    const previousBrief = brief;
    const previousOut = out;
    setBrief('');
    setOut('');
    setErr('');
    setNotice('');
    clearStudioResult(id);
    pushUndo('Hasil studio dihapus', () => {
      setBrief(previousBrief);
      setOut(previousOut);
      setErr('');
      if (previousOut) saveStudioResult(id, previousOut);
    });
  };

  return (
    <section className="h-full overflow-y-auto p-5">
      <WorkspaceAttachmentDock inline title={`Lampiran ${title}`} />
      <h2 className="mb-1 flex items-center gap-2 text-xl font-bold text-white">
        <Icon className={`h-5 w-5 ${iconClass}`} /> {title}
      </h2>
      <p className="mb-4 text-[11px] text-zinc-500">{subtitle}</p>

      <div className="grid gap-3">
        <textarea
          value={brief}
          onChange={(e) => setBrief(e.target.value)}
          rows={4}
          placeholder={placeholder}
          className="input"
        />
        <div className="flex flex-wrap gap-2">
          <button onClick={run} disabled={loading || !brief.trim()} className="btn btn-primary">
            {loading ? 'Membuat…' : 'Buat sekarang'}
          </button>
          {loading && (
            <button type="button" onClick={() => aiAbort.current?.abort()} className="btn btn-ghost text-xs">
              Batalkan
            </button>
          )}
          <AttachmentUseButton onlyText onUse={(text) => setBrief(text)} />
        </div>
      </div>

      {err && <p className="mt-3 text-[11px] text-rose-300">{err}</p>}
      {notice && <p className="mt-3 text-[11px] text-emerald-300">{notice}</p>}

      {loading && !out && (
        <div className="mt-4 flex items-center gap-2 text-sm text-zinc-400">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-400" /> AI sedang menyusun hasil…
        </div>
      )}

      {out && (
        <div className="mt-4 space-y-3">
          <pre className="whitespace-pre-wrap rounded-xl border border-white/10 bg-white/[0.02] p-3 font-mono text-[12px] leading-relaxed text-zinc-200">
            {out}
          </pre>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={simpanKeFile} className="btn btn-ghost text-xs">
              <Download className="h-3.5 w-3.5" /> Simpan ke file (.json)
            </button>
            <button type="button" onClick={clear} className="btn btn-ghost text-xs text-rose-300">
              <Trash2 className="h-3.5 w-3.5" /> Hapus
            </button>
          </div>
        </div>
      )}

      {!out && !loading && (
        <p className="mt-4 flex items-center gap-1.5 text-[11px] text-zinc-500">
          <Sparkles className="h-3.5 w-3.5" /> Hasil muncul setelah tombol ditekan, atau muat berkas proyek tersimpan.
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/5 pt-3">
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => {
            void muatDariFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <button type="button" onClick={() => fileRef.current?.click()} className="btn btn-ghost text-xs">
          <Upload className="h-3.5 w-3.5" /> Muat dari file (.json)
        </button>
        <span className="text-[10.5px] text-zinc-600">Berkas proyek kecil &amp; terstruktur. Hasil lama terbuka tanpa membuat ulang.</span>
      </div>
    </section>
  );
}
