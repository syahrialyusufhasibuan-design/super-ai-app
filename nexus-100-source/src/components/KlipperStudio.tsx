'use client';

import { useState, useRef, useEffect } from 'react';
import { Clapperboard, Eye, Trash2 as Trash, Download, Send, Copy } from 'lucide-react';
import StudioFileBar from './StudioFileBar';
import { StudioEmpty, StudioLoading } from './StudioStates';
import { WorkspaceAttachmentDock } from '@/components/WorkspaceAttachments';
import AttachmentUseButton from '@/components/AttachmentUseButton';
import { quickText } from '@/lib/providers';
import { downloadReport, safeFileName } from '@/lib/file-io';
import { loadStudioResult, saveStudioResult, clearStudioResult, loadStudioInputsWith, saveStudioInputs, applyKnownInputs } from '@/lib/studio-save';
import { buildSrt } from '@/lib/srt';
import { useCopied } from '@/lib/use-copied';
import { useStudioUndo } from '@/lib/studio-undo';
import { parseKlip, type KlipParts, type KlipScene, EMPTY_KLIP } from '@/lib/studio-parse';
import type { PromptSeed, SeedScene, Settings } from '@/lib/types';

const KLIPPER_DEFAULTS = { brief: '', tone: 'seru', platform: 'TikTok/Reels', duration: '30 detik' };
type KlipperInput = typeof KLIPPER_DEFAULTS;


interface Props {
  settings: Settings;
  seed?: PromptSeed | null;
  onSeedApplied?: () => void;
  onSendToVideoEditor?: (handoff: { brief: string; scenes: SeedScene[]; voice: string }) => void;
}

export default function KlipperStudio({ settings, seed, onSeedApplied, onSendToVideoEditor }: Props) {
  const [input, setInput] = useState<KlipperInput>(() => loadStudioInputsWith('klipper', KLIPPER_DEFAULTS));
  const topic = input.brief;
  const tone = input.tone;
  const platform = input.platform;
  const duration = input.duration;
  const setTopic = (v: string) => setInput((p) => ({ ...p, brief: v }));
  const setTone = (v: string) => setInput((p) => ({ ...p, tone: v }));
  const setPlatform = (v: string) => setInput((p) => ({ ...p, platform: v }));
  const setDuration = (v: string) => setInput((p) => ({ ...p, duration: v }));

  const [out, setOut] = useState('');
  const [parts, setParts] = useState<KlipParts>(EMPTY_KLIP);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);
  const [downloadMsg, setDownloadMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const { copied, copy } = useCopied();
  const { pushUndo } = useStudioUndo();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const aiAbort = useRef<AbortController | null>(null);

  const applyResult = (text: string) => {
    setOut(text);
    setParts(parseKlip(text));
  };

  // Simpan input + pengaturan ke localStorage agar reload mengembalikan kondisi penuh.
  useEffect(() => {
    saveStudioInputs('klipper', input);
  }, [input]);

  // Seed: isi brief dan pengaturan yang dikenal (tone, platform, durasi).
  useEffect(() => {
    if (!seed) return;
    setInput((p) => applyKnownInputs({ ...p, ...(seed.text ? { brief: seed.text } : {}) }, seed.inputs));
    onSeedApplied?.();
    setTimeout(() => textareaRef.current?.focus(), 50);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed?.at]);

  const run = async () => {
    if (!topic.trim() && !out) return;
    const ctrl = new AbortController();
    aiAbort.current = ctrl;
    setLoading(true);
    setErr('');
    try {
      const prompt = `Buat klip pendek ${topic.trim()} dengan nada ${tone}.
Platform: ${platform}. Durasi target: ${duration}.
Format markdown yang ketat:

# Hook:
[Satu kalimat menarik 3 detik]

# Voice:
[Narasi penuh untuk whole klip]

# 0:00 → [visual]
[Teks on-screen]
[Visual deskriptif]

# 0:X → [visual]
[Teks on-screen]
[Visual deskriptif]

# Caption:
[Caption singkat]

# CTA:
[Panggilan tindakan]

# Hashtags:
[5–8 tag dipisah spasi]`;

      const res = await quickText(
        prompt,
        settings,
        'Kamu adalah editor klip pendek yang hanya menjawab dalam format di atas.',
        ctrl.signal,
      );
      applyResult(res);
      saveStudioResult('klipper', res);
      setTimeout(() => textareaRef.current?.focus(), 50);
    } catch (e) {
      setErr(ctrl.signal.aborted ? 'Permintaan AI dibatalkan.' : e instanceof Error ? e.message : 'Gagal membuat klip.');
      if (!ctrl.signal.aborted) setParts(EMPTY_KLIP);
    } finally {
      if (aiAbort.current === ctrl) aiAbort.current = null;
      setLoading(false);
    }
  };

  const clear = () => {
    const sebelum = { input, out, err };
    setInput({ ...KLIPPER_DEFAULTS });
    setOut('');
    setErr('');
    setParts(EMPTY_KLIP);
    clearStudioResult('klipper');
    pushUndo('Klip dihapus', () => {
      setInput(sebelum.input);
      setErr(sebelum.err);
      applyResult(sebelum.out);
      if (sebelum.out) saveStudioResult('klipper', sebelum.out);
      else clearStudioResult('klipper');
    });
  };

  useEffect(() => {
    const saved = loadStudioResult('klipper');
    if (saved) applyResult(saved);
  }, []);

  const kirimKeVideoEditor = () => {
    if (!onSendToVideoEditor) return;
    const voice = parts.voice || parts.scenes.map((s) => s.voice).filter(Boolean).join(' ');
    const scenes: SeedScene[] = parts.scenes.map((s: KlipScene) => ({
      time: s.time,
      visual: s.visual,
      textOnScreen: s.textOnScreen,
      audio: s.voice || voice,
    }));
    const brief = topic.trim() || parts.hook || 'Klip pendek dari Studio Klipper';
    onSendToVideoEditor({ brief, scenes, voice });
  };

  return (
    <section className="h-full overflow-y-auto p-5">
      <WorkspaceAttachmentDock inline title="Lampiran Studio Klipper" />
      <h2 className="mb-1 flex items-center gap-2 text-xl font-bold text-white">
        <Clapperboard className="h-5 w-5 text-cyan-400" /> Studio Klipper
      </h2>
      <p className="mb-4 text-[11px] text-zinc-500">Rancang klip pendek (Reels/Shorts/TikTok) dengan hook, narasi, visual, dan CTA. Kirim hasilnya ke Studio Video Editor untuk rencana edit.</p>

      <div className="grid gap-3">
        <input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="Topik klip, mis. tips cashflow karyawan" className="input" />
        <div className="flex gap-3">
          <input
            value={tone}
            onChange={(e) => setTone(e.target.value)}
            placeholder="Nada: seru, edukatif, galak, santai…"
            className="input flex-1"
          />
          <button onClick={run} disabled={loading || !topic.trim()} className="btn btn-primary">
            {loading ? 'Membuat…' : 'Buat klip'}
          </button>
          {loading && (
            <button type="button" onClick={() => aiAbort.current?.abort()} className="btn btn-ghost text-xs">
              Batalkan
            </button>
          )}
          <AttachmentUseButton onlyText onUse={(text) => setTopic(text)} />
        </div>
        <div className="flex flex-wrap gap-3">
          <select value={platform} onChange={(e) => setPlatform(e.target.value)} className="input flex-1">
            <option>TikTok/Reels</option>
            <option>YouTube Shorts</option>
            <option>Instagram Feed</option>
            <option>YouTube</option>
          </select>
          <select value={duration} onChange={(e) => setDuration(e.target.value)} className="input flex-1">
            <option>15 detik</option>
            <option>30 detik</option>
            <option>45 detik</option>
            <option>60 detik</option>
          </select>
        </div>
      </div>

      {err && <p className="mt-3 text-[11px] text-rose-300">{err}</p>}

      {out && !loading && (
        <div className="mt-4 grid gap-3">
          <div className="rounded-xl border border-cyan-500/20 bg-cyan-500/[0.04] p-4">
            <div className="flex items-center justify-between gap-2 text-sm font-semibold text-zinc-100">
              <span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-cyan-400" /> Hook 3 detik</span>
              <button
                type="button"
                onClick={() => void copy('hook', parts.hook)}
                className="btn btn-ghost !px-2 !py-1 text-[11px]"
              >
                <Copy className="h-3.5 w-3.5" /> {copied === 'hook' ? 'Tersalin' : 'Salin hook'}
              </button>
            </div>
            <p className="mt-1 text-[12px] text-zinc-300">{parts.hook}</p>
          </div>

          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
              <span className="h-2 w-2 rounded-full bg-cyan-400" /> Narasi / voiceover
            </div>
            <p className="mt-1 whitespace-pre-wrap text-[12px] text-zinc-300">{parts.voice || 'Narasi belum dibuat.'}</p>
          </div>

          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
            <div className="flex items-center justify-between text-sm font-semibold text-zinc-100">
              <span className="flex items-center gap-2">
                <Eye className="h-4 w-4 text-cyan-300" /> Adegan
              </span>
              <button
                type="button"
                onClick={() => setParts({ ...parts, scenes: [] })}
                className="rounded p-1 text-zinc-500 hover:bg-white/10 hover:text-rose-300"
                title="Hapus daftar adegan"
              >
                <Trash className="h-3.5 w-3.5" />
              </button>
            </div>
            <ul className="mt-2 space-y-2 text-[11.5px]">
              {parts.scenes.map((s, i) => (
                <li key={i} className="rounded-lg border border-white/5 bg-white/[0.02] p-3">
                  <div className="flex items-center gap-2 font-semibold text-cyan-300">{s.time}</div>
                  <div className="mt-1 text-zinc-400">{s.visual}</div>
                  {s.textOnScreen ? (
                    <div className="mt-1 font-mono text-[10.5px] text-emerald-300">ON-SCREEN: {s.textOnScreen}</div>
                  ) : null}
                </li>
              ))}
              {parts.scenes.length === 0 && (
                <p className="text-[11px] text-zinc-500">Belum ada adegan yang terurai. Minta ulang dengan judul yang lebih spesifik.</p>
              )}
            </ul>
          </div>

          {parts.caption && (
            <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                <span className="h-2 w-2 rounded-full bg-violet-400" /> Caption
              </div>
              <div className="mt-1 whitespace-pre-wrap text-[12px] text-zinc-300">{parts.caption}</div>
              {parts.hashtags.length > 0 && <div className="mt-2 text-[11px] text-zinc-500">{parts.hashtags.join(' ')}</div>}
              {parts.cta ? (
                <div className="mt-2 rounded-lg border border-amber-500/20 bg-amber-500/[0.04] p-2 text-[11.5px] text-amber-300">
                  CTA: {parts.cta}
                </div>
              ) : null}
              <button
                type="button"
                onClick={() => void copy('caption', [parts.caption, parts.cta && `CTA: ${parts.cta}`, parts.hashtags.join(' ')].filter(Boolean).join('\n\n'))}
                className="btn btn-ghost mt-2 text-xs"
              >
                <Copy className="h-3.5 w-3.5" /> {copied === 'caption' ? 'Tersalin' : 'Salin caption + CTA + tag'}
              </button>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            {onSendToVideoEditor && (
              <button type="button" onClick={kirimKeVideoEditor} className="btn btn-primary text-xs">
                <Send className="h-3.5 w-3.5" /> Kirim ke Video Editor
              </button>
            )}
            <button
              type="button"
              onClick={() => downloadReport(safeFileName(topic, 'klip') + '.txt', out, 'text/plain', setDownloadMsg, 'Txt berhasil diunduh.')}
              className="btn btn-ghost text-xs"
            >
              <Download className="h-3.5 w-3.5" />Download txt
            </button>
            {parts.scenes.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  downloadReport(
                    safeFileName(topic, 'klip') + '.srt',
                    buildSrt(parts.scenes.map((s) => ({ time: s.time, text: [s.voice, s.textOnScreen].filter(Boolean).join('\n') || s.visual }))),
                    'text/plain',
                    setDownloadMsg,
                    'Subtitle berhasil diunduh.',
                  )
                }
                className="btn btn-ghost text-xs"
              >
                <Download className="h-3.5 w-3.5" /> Unduh subtitle (.srt)
              </button>
            )}
            {downloadMsg && (
              <span className={`text-[10.5px] ${downloadMsg.kind === 'ok' ? 'text-emerald-300' : 'text-rose-300'}`}>{downloadMsg.text}</span>
            )}
            <button type="button" onClick={clear} className="btn btn-ghost text-xs text-rose-300">
              <Trash className="h-3.5 w-3.5" /> Hapus
            </button>
          </div>
        </div>
      )}

      {loading && <StudioLoading label="Menyusun klip: hook, narasi, adegan, caption…" color="text-cyan-400" />}

      {!loading && (
        <>
          <StudioFileBar
            studio="klipper"
            title="Studio Klipper"
            brief={topic}
            inputs={input}
            result={out}
            onLoad={(d) => {
              setInput((p) => applyKnownInputs({ ...p, ...(d.brief ? { brief: d.brief } : {}) }, d.inputs));
              applyResult(d.result);
              saveStudioResult('klipper', d.result);
            }}
          />
          <p className="mt-4 text-[10.5px] text-zinc-600">Hasil dapat dikirim ke Studio Video Editor beserta daftar adegan dan narasinya. Subtitle .srt dan berkas proyek .json bisa diunduh ulang.</p>
        </>
      )}
    </section>
  );
}
