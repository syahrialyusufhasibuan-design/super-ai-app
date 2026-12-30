'use client';

import { useState, useEffect, useRef } from 'react';
import { MessagesSquare, Copy, Download, Trash, ArrowRight, Film } from 'lucide-react';
import { quickText } from '@/lib/providers';
import { downloadReport, safeFileName } from '@/lib/file-io';
import { loadStudioResult, saveStudioResult, clearStudioResult, loadStudioInputsWith, saveStudioInputs, applyKnownInputs } from '@/lib/studio-save';
import { useCopied } from '@/lib/use-copied';
import { useStudioUndo } from '@/lib/studio-undo';
import StudioFileBar from './StudioFileBar';
import { StudioEmpty, StudioLoading } from './StudioStates';
import { WorkspaceAttachmentDock } from '@/components/WorkspaceAttachments';
import AttachmentUseButton from '@/components/AttachmentUseButton';
import type { PromptSeed, Settings } from '@/lib/types';
import { parseTemplates, type MessageTemplate } from '@/lib/whatsapp-parse';

const WA_DEFAULTS = { brief: '', channel: 'whatsapp bisnis', business: '', tone: 'ramah dan singkat' };
type WaInput = typeof WA_DEFAULTS;

function templateText(t: MessageTemplate): string {
  return `# ${t.name}\nSapaan: ${t.greeting}\nIsi:\n${t.body}\nCTA: ${t.cta}\nQuick reply: ${t.quickReplies.join(', ')}\nPenutup: ${t.closing}`;
}

interface Props {
  settings: Settings;
  seed?: PromptSeed | null;
  onSeedApplied?: () => void;
  onOpenVideo?: () => void;
}

export default function WhatsappAdminStudio({ settings, seed, onSeedApplied, onOpenVideo }: Props) {
  const openVideoStudio = () => {
    if (onOpenVideo) onOpenVideo();
    else if (typeof window !== 'undefined') {
      // Cadangan bila dipasang tanpa induk: buka tab Video lewat tautan biasa.
      const a = document.createElement('a');
      a.href = '/?tab=video';
      a.click();
    }
  };
  const [input, setInput] = useState<WaInput>(() => loadStudioInputsWith('whatsappadmin', WA_DEFAULTS));
  const scenario = input.brief;
  const channel = input.channel;
  const business = input.business;
  const tone = input.tone;
  const setScenario = (v: string) => setInput((p) => ({ ...p, brief: v }));
  const setChannel = (v: string) => setInput((p) => ({ ...p, channel: v }));
  const setBusiness = (v: string) => setInput((p) => ({ ...p, business: v }));
  const setTone = (v: string) => setInput((p) => ({ ...p, tone: v }));
  const [fromCopy, setFromCopy] = useState(false);
  const [templates, setTemplates] = useState<MessageTemplate[]>([]);
  const [raw, setRaw] = useState('');
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const [clipCt, setClipCt] = useState(0);
  const [downloadMsg, setDownloadMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const { copied, copy } = useCopied();
  const { pushUndo } = useStudioUndo();
  const aiAbort = useRef<AbortController | null>(null);

  useEffect(() => {
    const saved = loadStudioResult('whatsappadmin');
    if (saved) {
      setRaw(saved);
      setTemplates(parseTemplates(saved));
    }
  }, []);

  // Simpan input + pengaturan (kanal, nama bisnis, nada) ke localStorage.
  useEffect(() => {
    saveStudioInputs('whatsappadmin', input);
  }, [input]);

  // Terima variasi copy terpilih dari Studio Copywriting sebagai skenario, plus produk, kanal, dan nada.
  useEffect(() => {
    if (!seed) return;
    const v = seed.variant;
    const product = seed.product?.trim();
    const channelHint = seed.channel?.trim();
    let nextBrief = seed.text || '';
        if (v) {
      const parts: string[] = [];
      if (v.headline) parts.push(product ? `Promosi "${v.headline}" untuk ${product}` : `Promosi "${v.headline}"`);
      else if (product) parts.push(`Promosi ${product}`);
      if (channelHint) parts.push(`Kanal: ${channelHint}`);
      if (v.subheadline) parts.push(v.subheadline);
      if (v.body) parts.push(v.body);
      if (v.cta) parts.push(v.cta.replace(/\.{2,}\s*$/, '').trim());
      if (v.platform) parts.push(`Platform: ${v.platform}`);
      if (v.hashtags?.length) parts.push(`Tag: ${v.hashtags.join(' ')}`);
      nextBrief = parts.join('. ');
      setFromCopy(true);
    }
    setInput((p) => applyKnownInputs({ ...p, ...(nextBrief ? { brief: nextBrief } : {}) }, seed.inputs));
    onSeedApplied?.();
  }, [seed?.at, seed, onSeedApplied]);

  const run = async () => {
    if (!scenario.trim() && !raw) return;
    const ctrl = new AbortController();
    aiAbort.current = ctrl;
    setLoading(true);
    setErr('');
    try {
      const prompt = `Buat template pesan WhatsApp admin untuk skenario: ${scenario.trim()}.
Saluran: ${channel}.
Nama bisnis: ${business || '—'}.
Nada bahasa: ${tone || 'ramah dan singkat'}.

Tulis dalam format markdown ketat:

# Template 1
## Nama template:
[ nama ]
## Sapaan:
[ salam pembuka ]
## Isi:
[ teks utama ]
## CTA:
[ panggilan tindakan ]
## Quick reply:
[1. ..., 2. ..., 3. ...]
## Penutup:
[ salam penutup ]

# Template 2
(sama seperti di atas jika ada)

Tulis dalam Bahasa Indonesia.`;

      const res = await quickText(prompt, settings, 'Kamu adalah admin WhatsApp bisnis yang selalu menjawab pakai format di atas.', ctrl.signal);
      setRaw(res);
      setTemplates(parseTemplates(res));
      saveStudioResult('whatsappadmin', res);
    } catch (e) {
      setErr(ctrl.signal.aborted ? 'Permintaan AI dibatalkan.' : e instanceof Error ? e.message : 'Gagal membuat template.');
      if (!ctrl.signal.aborted) setTemplates([]);
    } finally {
      if (aiAbort.current === ctrl) aiAbort.current = null;
      setLoading(false);
    }
  };

    const copyText = async (label: string, text: string) => {
    if (await copy(label, text)) setClipCt((prev) => prev + 1);
  };

  const clear = () => {
    const sebelum = { input, templates, raw, err, clipCt };
    setInput({ ...WA_DEFAULTS });
    setTemplates([]);
    setRaw('');
    setErr('');
    setClipCt(0);
    clearStudioResult('whatsappadmin');
    pushUndo('Template WhatsApp dihapus', () => {
      setInput(sebelum.input);
      setTemplates(sebelum.templates);
      setRaw(sebelum.raw);
      setErr(sebelum.err);
      setClipCt(sebelum.clipCt);
      if (sebelum.raw) saveStudioResult('whatsappadmin', sebelum.raw);
      else clearStudioResult('whatsappadmin');
    });
  };

  return (
    <section className="h-full overflow-y-auto p-5">
      <WorkspaceAttachmentDock inline title="Lampiran Studio WhatsApp Admin" />
      <h2 className="mb-1 flex items-center gap-2 text-xl font-bold text-white">
        <MessagesSquare className="h-5 w-5 text-emerald-400" /> Studio WhatsApp Admin
      </h2>
      <p className="mb-4 text-[11px] text-zinc-500">Buat template pesan WhatsApp (sapaan, isi, CTA, quick reply, penutup) untuk skenario admin. Salin satu template atau beberapa pesan cepat.</p>

      <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-zinc-700/60 bg-zinc-800/40 px-3 py-2 text-[11px] text-zinc-300">
        <Film className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
        <span className="flex-1 min-w-0">Studio ini hanya membuat teks (template pesan). Hasil video tidak dibuat di sini; gunakan Studio Video untuk video.</span>
        <button type="button" onClick={openVideoStudio} className="btn btn-ghost text-xs shrink-0">
          <Film className="h-3.5 w-3.5" /> Buka Studio Video
        </button>
      </div>

      <div className="grid gap-3">
        <input
          value={scenario}
          onChange={(e) => setScenario(e.target.value)}
          placeholder="Skenario, mis. ucapan selamat datang pelanggan baru + tawaran konsultasi 15 menit"
          className="input"
        />
        <div className="flex flex-wrap gap-3">
          <input
            value={channel}
            onChange={(e) => setChannel(e.target.value)}
            placeholder="Saluran: whatsapp bisnis, sms, line…"
            className="input flex-1"
          />
          <input
            value={business}
            onChange={(e) => setBusiness(e.target.value)}
            placeholder="Nama bisnis (opsional)"
            className="input flex-1"
          />
          <input
            value={tone}
            onChange={(e) => setTone(e.target.value)}
            placeholder="Nada: ramah, formal, singkat…"
            className="input flex-1"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={run} disabled={loading || !scenario.trim()} className="btn btn-primary">
            {loading ? 'Membuat…' : 'Buat template'}
          </button>
          {loading && (
            <button type="button" onClick={() => aiAbort.current?.abort()} className="btn btn-ghost text-xs">
              Batalkan
            </button>
          )}
          <AttachmentUseButton onlyText onUse={(text) => setScenario(text)} />
        </div>
      </div>

      {fromCopy && (
        <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-200">
          <ArrowRight className="h-3.5 w-3.5 shrink-0" />
          Variasi terpilih diterima dari Studio Copywriting. Tekan Buat template untuk membuat pesan WhatsApp.
        </div>
      )}

            {err && <p className="mt-3 text-[11px] text-rose-300">{err}</p>}
      {loading && <StudioLoading label="Menyusun template WhatsApp: sapaan, isi, CTA…" color="text-emerald-400" />}

      {templates.length && !loading && (
        <div className="mt-4 space-y-3">
          {templates.map((t, i) => (
            <details key={i} className="group rounded-xl border border-emerald-500/20 bg-emerald-500/[0.04] p-4">
              <summary className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-zinc-100 list-none">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
                <span className="truncate">{t.name || `Template ${i + 1}`}</span>
              </summary>

              <div className="mt-2 space-y-2 text-[11.5px]">
                {t.greeting && <div><span className="font-semibold text-zinc-500">Sapaan</span><br />{t.greeting}</div>}
                {t.body && <div><span className="font-semibold text-zinc-500">Isi</span><br />{t.body}</div>}
                {t.cta && <div><span className="font-semibold text-amber-300">CTA</span><br />{t.cta}</div>}
                <div>
                  <span className="font-semibold text-zinc-500">Quick reply</span>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {t.quickReplies.length ? t.quickReplies.map((q, qi) => (
                      <button
                        key={qi}
                        type="button"
                        onClick={() => void copyText(`q-${i}-${qi}`, q)}
                        className="rounded-full border border-white/10 bg-white/[0.02] px-2.5 py-1 text-[10.5px] text-zinc-300 hover:bg-white/10 hover:text-emerald-300"
                      >
                        {q}
                      </button>
                    )) : (
                      <span className="text-zinc-500">belum ada opsi balas cepat</span>
                    )}
                  </div>
                </div>
                {t.closing && <div><span className="font-semibold text-zinc-500">Penutup</span><br />{t.closing}</div>}
              </div>

              <div className="mt-2 flex gap-2">
                <button type="button" onClick={() => void copyText(`template-${i}`, templateText(t))} className="btn btn-ghost text-xs">
                  <Copy className="h-3.5 w-3.5" /> {copied === `template-${i}` ? 'Tersalin' : 'Salin template'}
                </button>
                <button
                  type="button"
                  onClick={() => void copyText(`quick-${i}`, t.quickReplies.join('\n'))}
                  disabled={!t.quickReplies.length}
                  className="btn btn-ghost text-xs"
                >
                  <Copy className="h-3.5 w-3.5" /> {copied === `quick-${i}` ? 'Tersalin' : 'Salin quick reply'}
                </button>
              </div>
            </details>
          ))}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void copyText('semua', templates.map(templateText).join('\n\n'))}
              className="btn btn-ghost text-xs"
            >
              <Copy className="h-3.5 w-3.5" /> {copied === 'semua' ? 'Tersalin' : 'Salin semua'}
            </button>
            <button
              type="button"
              onClick={() => downloadReport(
                safeFileName(scenario, 'wa-template') + '.txt',
                raw,
                'text/plain',
                setDownloadMsg,
                'Brief template berhasil diunduh.'
              )}
              className="btn btn-ghost text-xs"
            >
              <Download className="h-3.5 w-3.5" />Download txt
            </button>
            <button
              type="button"
              onClick={() => downloadReport(
                safeFileName(scenario, 'wa-template') + '.json',
                JSON.stringify({ scenario, channel, business, tone, templates }, null, 2),
                'application/json',
                setDownloadMsg,
                'Template WhatsApp berhasil diunduh.'
              )}
              className="btn btn-ghost text-xs"
            >
              <Download className="h-3.5 w-3.5" /> Unduh template (.json)
            </button>
            <button type="button" onClick={clear} className="btn btn-ghost text-xs text-rose-300">
              <Trash className="h-3.5 w-3.5" />Hapus
            </button>
            {clipCt > 0 && <span className="self-center text-[10.5px] text-emerald-300">{clipCt}× disalin ke clipboard</span>}
            {downloadMsg && (
              <span className={`self-center text-[10.5px] ${downloadMsg.kind === 'ok' ? 'text-emerald-300' : 'text-rose-300'}`}>{downloadMsg.text}</span>
            )}
          </div>
        </div>
      )}

      {!templates.length && !loading && (
        <StudioEmpty
          icon={MessagesSquare}
          title="Belum ada template"
          hint="Isi skenario dan saluran, lalu tekan Buat template. Hasil terakhir tersimpan di perangkat dan tetap ada setelah pindah tab."
        />
      )}

      {!loading && (
        <>
          <StudioFileBar
            studio="whatsappadmin"
            title="Studio WhatsApp Admin"
            brief={scenario}
            inputs={input}
            result={raw}
            onLoad={(d) => {
              setInput((p) => applyKnownInputs({ ...p, ...(d.brief ? { brief: d.brief } : {}) }, d.inputs));
              setRaw(d.result);
              setTemplates(parseTemplates(d.result));
              saveStudioResult('whatsappadmin', d.result);
            }}
          />
          <p className="mt-4 text-[10.5px] text-zinc-600">Template dapat disalin atau diunduh ulang. Berkas proyek .json juga bisa dimuat kembali setelah Hapus.</p>
        </>
      )}
    </section>
  );
}


