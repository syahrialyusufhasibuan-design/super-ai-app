'use client';

import { useState, useRef, useEffect } from 'react';
import { Video, Download, Trash, ArrowRight, Copy, Send } from 'lucide-react';
import StudioFileBar from './StudioFileBar';
import { StudioEmpty, StudioLoading } from './StudioStates';
import { WorkspaceAttachmentDock } from '@/components/WorkspaceAttachments';
import AttachmentUseButton from '@/components/AttachmentUseButton';
import { loadStudioResult, saveStudioResult, clearStudioResult, loadStudioInputsWith, saveStudioInputs, applyKnownInputs } from '@/lib/studio-save';
import { quickText } from '@/lib/providers';
import { downloadReport, safeFileName } from '@/lib/file-io';
import { buildSrt } from '@/lib/srt';
import { useCopied } from '@/lib/use-copied';
import { useStudioUndo } from '@/lib/studio-undo';
import { parseEdit, type EditPlan, type EditSegment, EMPTY_PLAN } from '@/lib/studio-parse';
import type { PromptSeed, Settings } from '@/lib/types';

const VE_DEFAULTS = { brief: '', style: 'dinamis', format: '16:9 (YouTube/TV)', duration: '30 detik' };
type VeInput = typeof VE_DEFAULTS;


function videoBrief(plan: EditPlan, fallback: string): string {
  const lines: string[] = [];
  const goal = plan.goal.trim() || fallback.trim();
  if (goal) lines.push(goal);
  for (const s of plan.segments) {
    const notes = [s.textOnScreen && `teks: ${s.textOnScreen}`, s.audio && `narasi: ${s.audio}`].filter(Boolean).join(' — ');
    lines.push(`${s.time} → ${s.visual || 'visual'}${notes ? ` (${notes})` : ''}`);
  }
  if (plan.audio) lines.push(`Audio: ${plan.audio}`);
  if (plan.export) lines.push(`Ekspor: ${plan.export}`);
  return lines.join('\n');
}

interface Props {
  settings: Settings;
  seed?: PromptSeed | null;
  onSeedApplied?: () => void;
  onSendToVideo?: (brief: string) => void;
}

export default function VideoEditorStudio({ settings, seed, onSeedApplied, onSendToVideo }: Props) {
  const [input, setInput] = useState<VeInput>(() => loadStudioInputsWith('videoeditor', VE_DEFAULTS));
  const brief = input.brief;
  const style = input.style;
  const format = input.format;
  const duration = input.duration;
  const setBrief = (v: string) => setInput((p) => ({ ...p, brief: v }));
  const setStyle = (v: string) => setInput((p) => ({ ...p, style: v }));
  const setFormat = (v: string) => setInput((p) => ({ ...p, format: v }));
  const setDuration = (v: string) => setInput((p) => ({ ...p, duration: v }));
  const [out, setOut] = useState('');
  const [plan, setPlan] = useState<EditPlan>(EMPTY_PLAN);
  const [loading, setLoading] = useState(false);
  const [fromKlipper, setFromKlipper] = useState(false);
  const [err, setErr] = useState('');
  const [downloadMsg, setDownloadMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const { copied, copy } = useCopied();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const aiAbort = useRef<AbortController | null>(null);
  const { pushUndo } = useStudioUndo();

  const applyResult = (text: string, handoff = false) => {
    setOut(text);
    setPlan(parseEdit(text));
    setFromKlipper(handoff);
  };

  // Simpan input + pengaturan (gaya, rasio, durasi) ke localStorage.
  useEffect(() => {
    saveStudioInputs('videoeditor', input);
  }, [input]);

  // Terima serahan dari Studio Klipper: isi brief, daftar adegan, dan narasi.
  useEffect(() => {
    if (!seed) return;
    const segs: EditSegment[] = (seed.scenes ?? []).map((s) => ({
      time: s.time,
      visual: s.visual || s.textOnScreen || '',
      textOnScreen: s.textOnScreen || '',
      audio: s.audio || seed.voiceover || '',
      transition: 'potong',
    }));
    const voice = seed.voiceover ?? '';
    setInput((p) => applyKnownInputs({ ...p, ...(seed.text ? { brief: seed.text } : {}) }, seed.inputs));
    setErr('');
    if (segs.length || voice) {
      const parts = [`# Tujuan:\n${seed.title || 'Rencana edit dari Studio Klipper'}`];
      for (const s of segs) {
        parts.push(`# ${s.time} → ${s.visual || 'visual'}\n${s.textOnScreen ? `${s.textOnScreen}\n` : ''}${s.audio || ''}`);
      }
      if (voice) parts.push(`# Audio:\n${voice}`);
      const composed = parts.join('\n\n');
      applyResult(composed, true);
      saveStudioResult('videoeditor', composed);
    } else {
      applyResult('', true);
    }
    onSeedApplied?.();
    setTimeout(() => textareaRef.current?.focus(), 50);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed?.at]);

  useEffect(() => {
    if (seed) return;
    const saved = loadStudioResult('videoeditor');
    if (saved) applyResult(saved);
    // hanya saat mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const run = async () => {
    if (!brief.trim() && !out) return;
    const ctrl = new AbortController();
    aiAbort.current = ctrl;
    setLoading(true);
    setErr('');
    try {
      const prompt = `Buat rencana edit video untuk brief: ${brief.trim()}.
Gaya: ${style}.
Rasio/aspek: ${format}. Durasi target: ${duration}.

Tulis dalam format ketat:

# Tujuan:
[Target video akhir]

# 0:00 → [visual]
[Teks on-screen / teks overlay]
[Narasi atau audio]

# 0:X → [visual]
[Teks on-screen]
[Narasi]

# Audio:
[rekomendasi musik, tempo, suara, volume]

# Ekspor:
[format, resolusi, durasi target]

Tulis dalam Bahasa Indonesia.`;

      const res = await quickText(
        prompt,
        settings,
        'Kamu adalah editor video profesional yang hanya menjawab pakai format di atas.',
        ctrl.signal,
      );
      applyResult(res);
      saveStudioResult('videoeditor', res);
      setTimeout(() => textareaRef.current?.focus(), 50);
    } catch (e) {
      setErr(ctrl.signal.aborted ? 'Permintaan AI dibatalkan.' : e instanceof Error ? e.message : 'Gagal membuat rencana edit.');
      if (!ctrl.signal.aborted) setPlan(EMPTY_PLAN);
    } finally {
      if (aiAbort.current === ctrl) aiAbort.current = null;
      setLoading(false);
    }
  };

  const hapusDaftarAdegan = () => {
    const previousPlan = plan;
    setPlan({ ...plan, segments: [] });
    pushUndo('Daftar adegan dihapus', () => setPlan(previousPlan));
  };

  const clear = () => {
    const previousInput = input;
    const previousOut = out;
    const previousPlan = plan;
    const previousFromKlipper = fromKlipper;
    setInput({ ...VE_DEFAULTS });
    setOut('');
    setErr('');
    setPlan(EMPTY_PLAN);
    setFromKlipper(false);
    clearStudioResult('videoeditor');
    pushUndo('Rencana edit dihapus', () => {
      setInput(previousInput);
      setOut(previousOut);
      setPlan(previousPlan);
      setFromKlipper(previousFromKlipper);
      if (previousOut) saveStudioResult('videoeditor', previousOut);
    });
  };

  return (
    <section className="h-full overflow-y-auto p-5">
      <WorkspaceAttachmentDock inline title="Lampiran Studio Video Editor" />
      <h2 className="mb-1 flex items-center gap-2 text-xl font-bold text-white">
        <Video className="h-5 w-5 text-cyan-400" /> Studio Video Editor
      </h2>
      <p className="mb-4 text-[11px] text-zinc-500">Rancang rencana edit video dengan urutan klip, transisi, teks overlay, audio, dan format ekspor. Download hasil sebagai teks terstruktur.</p>

      <div className="grid gap-3">
        <textarea
          value={brief}
          onChange={(e) => setBrief(e.target.value)}
          rows={4}
          placeholder="Brief video, mis. iklan produk sehat 30 detik dengan testimoni"
          className="input"
          ref={textareaRef}
        />
        <div className="flex gap-3">
          <input
            value={style}
            onChange={(e) => setStyle(e.target.value)}
            placeholder="Gaya: dinamis, minimalis, cinematic, fungsional…"
            className="input flex-1"
          />
          <button onClick={run} disabled={loading || !brief.trim()} className="btn btn-primary">
            {loading ? 'Menyusun…' : 'Buat rencana edit'}
          </button>
          {loading && (
            <button type="button" onClick={() => aiAbort.current?.abort()} className="btn btn-ghost text-xs">
              Batalkan
            </button>
          )}
          <AttachmentUseButton onlyText onUse={(text) => setBrief(text)} />
        </div>
        <div className="flex flex-wrap gap-3">
          <select value={format} onChange={(e) => setFormat(e.target.value)} className="input flex-1">
            <option>16:9 (YouTube/TV)</option>
            <option>9:16 (Reels/TikTok/Shorts)</option>
            <option>1:1 (Feed)</option>
            <option>4:5 (Feed vertikal)</option>
          </select>
          <select value={duration} onChange={(e) => setDuration(e.target.value)} className="input flex-1">
            <option>15 detik</option>
            <option>30 detik</option>
            <option>60 detik</option>
            <option>3 menit</option>
            <option>10 menit</option>
          </select>
        </div>
      </div>

      {err && <p className="mt-3 text-[11px] text-rose-300">{err}</p>}
      {loading && <StudioLoading label="Menyusun rencana edit: tujuan, adegan, audio, ekspor…" color="text-cyan-400" />}

      {out && !loading && (
        <div className="mt-4 space-y-3">
          {plan.goal && (
            <div className="rounded-xl border border-cyan-500/20 bg-cyan-500/[0.04] p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                <span className="h-2 w-2 rounded-full bg-cyan-400" /> Tujuan
              </div>
              <p className="mt-1 text-[12px] text-zinc-300">{plan.goal}</p>
            </div>
          )}

          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
            <div className="flex items-center justify-between text-sm font-semibold text-zinc-100">
              <span className="flex items-center gap-2">
                <Video className="h-4 w-4 text-cyan-300" /> Adegan
              </span>
              <button
                type="button"
                onClick={hapusDaftarAdegan}
                className="rounded p-1 text-zinc-500 hover:bg-white/10 hover:text-rose-300"
                title="Hapus daftar adegan"
              >
                <Trash className="h-3.5 w-3.5" />
              </button>
            </div>
            <ul className="mt-2 space-y-2 text-[11.5px]">
              {plan.segments.map((s, i) => (
                <li key={i} className="rounded-lg border border-white/5 bg-white/[0.02] p-3">
                  <div className="flex items-center gap-2 font-semibold text-cyan-300">
                    {s.time} <span className="text-zinc-500">→</span> {s.transition}
                  </div>
                  <div className="mt-1 text-zinc-400">{s.visual}</div>
                  {s.textOnScreen ? (
                    <div className="mt-1 font-mono text-[10.5px] text-emerald-300">ON-SCREEN: {s.textOnScreen}</div>
                  ) : null}
                  {s.audio && <div className="mt-1 text-[11px] text-zinc-300">AUDIO: {s.audio}</div>}
                </li>
              ))}
              {plan.segments.length === 0 && (
                <p className="text-[11px] text-zinc-500">Belum ada adegan yang terurai.</p>
              )}
            </ul>
          </div>

          {plan.audio && (
            <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                <span className="h-2 w-2 rounded-full bg-violet-400" /> Audio &amp; musik
              </div>
              <p className="mt-1 whitespace-pre-wrap text-[12px] text-zinc-300">{plan.audio}</p>
            </div>
          )}

          {plan.export && (
            <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                <span className="h-2 w-2 rounded-full bg-amber-400" /> Ekspor
              </div>
              <p className="mt-1 whitespace-pre-wrap text-[12px] text-zinc-300">{plan.export}</p>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            {onSendToVideo && (plan.goal || plan.segments.length > 0) && (
              <button type="button" onClick={() => onSendToVideo(videoBrief(plan, brief))} className="btn btn-primary text-xs">
                <Send className="h-3.5 w-3.5" /> Kirim ke Studio Video
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                void copy(
                  'shot',
                  plan.segments
                    .map((s, i) => `${i + 1}. [${s.time}] ${s.visual || '-'}${s.textOnScreen ? ` | ON-SCREEN: ${s.textOnScreen}` : ''}${s.audio ? ` | AUDIO: ${s.audio}` : ''}`)
                    .join('\n'),
                )
              }
              disabled={!plan.segments.length}
              className="btn btn-ghost text-xs"
            >
              <Copy className="h-3.5 w-3.5" /> {copied === 'shot' ? 'Tersalin' : 'Salin shot list'}
            </button>
            <button
              type="button"
              onClick={() => downloadReport(safeFileName(brief, 'edit-video') + '.txt', out, 'text/plain', setDownloadMsg, 'Txt berhasil diunduh.')}
              className="btn btn-ghost text-xs"
            >
              <Download className="h-3.5 w-3.5" />Download txt
            </button>
            {plan.segments.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  downloadReport(
                    safeFileName(brief, 'edit-video') + '.srt',
                    buildSrt(plan.segments.map((s) => ({ time: s.time, text: [s.textOnScreen, s.audio].filter(Boolean).join('\n') || s.visual }))),
                    'text/plain',
                    setDownloadMsg,
                    'Subtitle berhasil diunduh.',
                  )
                }
                className="btn btn-ghost text-xs"
              >
                <Download className="h-3.5 w-3.5" /> Subtitle (.srt)
              </button>
            )}
            {downloadMsg && (
              <span className={`text-[10.5px] ${downloadMsg.kind === 'ok' ? 'text-emerald-300' : 'text-rose-300'}`}>{downloadMsg.text}</span>
            )}
            <button type="button" onClick={clear} className="btn btn-ghost text-xs text-rose-300">
              <Trash className="h-3.5 w-3.5" />Hapus
            </button>
          </div>
        </div>
      )}

      {!out && !loading && (
        <StudioEmpty
          icon={Video}
          title="Belum ada rencana edit"
          hint="Isi brief dan gaya, lalu tekan Buat rencana edit. Hasil terakhir tersimpan di perangkat, jadi tetap ada saat pindah tab."
        />
      )}

      {!loading && (
        <>
          <StudioFileBar
            studio="videoeditor"
            title="Studio Video Editor"
            brief={brief}
            inputs={input}
            result={out}
            onLoad={(d) => {
              setInput((p) => applyKnownInputs({ ...p, ...(d.brief ? { brief: d.brief } : {}) }, d.inputs));
              applyResult(d.result);
              saveStudioResult('videoeditor', d.result);
            }}
          />
          <p className="mt-4 text-[10.5px] text-zinc-600">Rencana edit dapat dikirim ke Studio Video untuk diveksi. Subtitle .srt dan berkas proyek .json juga bisa diunduh ulang.</p>
        </>
      )}
    </section>
  );
}
