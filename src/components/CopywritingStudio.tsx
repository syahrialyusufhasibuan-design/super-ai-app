'use client';

import { useState, useEffect, useRef } from 'react';
import { PenTool, Copy, Trash2 as Trash, Download, Send, Check } from 'lucide-react';
import { quickText } from '@/lib/providers';
import { downloadReport, safeFileName } from '@/lib/file-io';
import { loadStudioResult, saveStudioResult, clearStudioResult, loadStudioInputsWith, saveStudioInputs, applyKnownInputs } from '@/lib/studio-save';
import { useCopied } from '@/lib/use-copied';
import StudioFileBar from './StudioFileBar';
import { StudioEmpty, StudioLoading } from './StudioStates';
import { WorkspaceAttachmentDock } from '@/components/WorkspaceAttachments';
import AttachmentUseButton from '@/components/AttachmentUseButton';
import { useStudioUndo } from '@/lib/studio-undo';
import type { PromptSeed, SeedVariant, Settings } from '@/lib/types';
import { parseVariants } from '@/lib/studio-parse';
import { studioContextRaw } from '@/lib/side-chat';
import { useStudioContext } from '@/lib/studio-context';

const COPY_DEFAULTS = { brief: '', channel: 'Instagram/Facebook Ads', audience: '', tone: 'percakapan santai' };
const PROMPT_LIMIT = 1200;
type CopyInput = typeof COPY_DEFAULTS;

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

type Variant = SeedVariant;

function variantText(v: Variant): string {
  return [
    v.headline ? `Headline: ${v.headline}` : '',
    v.subheadline ? `Subheadline: ${v.subheadline}` : '',
    v.body ? `Body:\n${v.body}` : '',
    v.cta ? `CTA: ${v.cta}` : '',
    v.platform ? `Platform: ${v.platform}` : '',
    v.hashtags?.length ? `Hashtags: ${v.hashtags.join(' ')}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

interface Props {
  settings: Settings;
  seed?: PromptSeed | null;
  onSeedApplied?: () => void;
  onSendToWhatsApp?: (payload: { variant: SeedVariant; product: string; channel: string; tone: string }) => void;
  onSendToLanding?: (payload: { brief: string; business: string; cta: string }) => void;
}

export default function CopywritingStudio({ settings, seed, onSeedApplied, onSendToWhatsApp, onSendToLanding }: Props) {
  const [input, setInput] = useState<CopyInput>(() => loadStudioInputsWith('copywriting', COPY_DEFAULTS));
  const product = input.brief;
  const channel = input.channel;
  const audience = input.audience;
  const tone = input.tone;
  const setProduct = (v: string) => setInput((p) => ({ ...p, brief: v }));
  const setChannel = (v: string) => setInput((p) => ({ ...p, channel: v }));
  const setAudience = (v: string) => setInput((p) => ({ ...p, audience: v }));
  const setTone = (v: string) => setInput((p) => ({ ...p, tone: v }));
  const [variants, setVariants] = useState<Variant[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [raw, setRaw] = useState('');
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const { copied, copy } = useCopied();
  const [downloadMsg, setDownloadMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const aiAbort = useRef<AbortController | null>(null);
  // Side chat membaca isian dan teks mentah terbaru, bukan hanya simpanan di perangkat.
  useStudioContext('copywriting', () => studioContextRaw('copywriting', { inputs: input, result: raw }));

  const applyRaw = (text: string) => {
    setRaw(text);
    const parsed = parseVariants(text);
    setVariants(parsed);
    setSelected(parsed.length === 1 ? 0 : null);
  };

  const { pushUndo } = useStudioUndo();

  const clear = () => {
    const previousRaw = raw;
    const previousVariants = variants;
    setInput({ ...COPY_DEFAULTS });
    setVariants([]);
    setSelected(null);
    setRaw('');
    setErr('');
    setDownloadMsg(null);
    clearStudioResult('copywriting');
    pushUndo('Copy dihapus', () => { setRaw(previousRaw); setVariants(previousVariants); });
  };

  useEffect(() => {
    const saved = loadStudioResult('copywriting');
    if (saved) applyRaw(saved);
  }, []);

  // Simpan input + pengaturan (kanal, audiens, nada) ke localStorage.
  useEffect(() => {
    saveStudioInputs('copywriting', input);
  }, [input]);

  // Seed: isi brief dan pengaturan yang dikenal.
  useEffect(() => {
    if (!seed) return;
    setInput((p) => applyKnownInputs({ ...p, ...(seed.text ? { brief: seed.text } : {}) }, seed.inputs));
    onSeedApplied?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed?.at]);

  const run = async () => {
    if (!product.trim() && !raw.trim()) return;
    const ctrl = new AbortController();
    aiAbort.current = ctrl;
    setLoading(true);
    setErr('');
    try {
      const briefPrompt = product.trim().slice(0, PROMPT_LIMIT);
      const prompt = `Tulis 3 variasi copy untuk produk/layanan berikut:
${briefPrompt || raw.slice(0, PROMPT_LIMIT)}
${product.trim() && raw.trim() ? `\nData tambahan:\n${raw.slice(0, 1200)}` : ''}
Kanal: ${channel || 'umum'}.
Target audiens: ${audience || 'umum'}.
Nada bahasa: ${tone || 'natural'}.

Tulis dalam Bahasa Indonesia. Pisahkan tiap variasi dengan format ketat:
# Headline: ...
# Subheadline: ...
# Body: ...
# CTA: ...
# Platform: ...
# Hashtags: ...`;
      const res = await quickText(
        prompt,
        settings,
        'Kamu adalah copywriter yang hanya menjawab dalam format:\n# Headline: ...\n# Subheadline: ...\n# Body: ...\n# CTA: ...\n# Platform: ...\n# Hashtags: ...',
        ctrl.signal,
      );
      applyRaw(res);
      saveStudioResult('copywriting', res);
    } catch (e) {
      setErr(ctrl.signal.aborted ? 'Permintaan AI dibatalkan.' : e instanceof Error ? e.message : 'Gagal membuat copy.');
    } finally {
      if (aiAbort.current === ctrl) aiAbort.current = null;
      setLoading(false);
    }
  };

  const chosen = selected !== null ? variants[selected] : variants.find((v) => v.platform?.toLowerCase().includes('landing')) ?? variants[0];

  const landingBrief = (v: Variant) =>
    [
      product.trim() && `Produk: ${product.trim()}`,
      v.headline && `Headline: ${v.headline}`,
      v.subheadline && `Subheadline: ${v.subheadline}`,
      v.body && `Isi: ${v.body}`,
      v.cta && `CTA: ${v.cta}`,
    ]
      .filter(Boolean)
      .join('\n');

  const sandiri = () => {
    const wanted = chosen;
    if (!wanted) return '';
    return `<section style="max-width:640px;margin:0 auto;padding:24px;font-family:system-ui"><h2>${escapeHtml(wanted.headline || '[Headline]')}</h2>\n<p>${escapeHtml(wanted.subheadline || '')}</p>\n${wanted.body ? `<div style="margin-top:12px;color:#333">${escapeHtml(wanted.body).split('\n').filter(Boolean).map((l) => `<p>${escapeHtml(l)}</p>`).join('')}</div>` : ''}\n${wanted.cta ? `<div style="margin-top:18px">\n<a href="#" style="background:#2563eb;color:#fff;padding:10px 18px;border-radius:8px;font-weight:600;text-decoration:none">${escapeHtml(wanted.cta)}</a>\n</div>` : ''}\n</section>`;
  };

  return (
    <section className="h-full overflow-y-auto p-5">
      <WorkspaceAttachmentDock inline title="Lampiran Studio Copywriting" />
      <h2 className="mb-1 flex items-center gap-2 text-xl font-bold text-white">
        <PenTool className="h-5 w-5 text-violet-400" /> Studio Copywriting
      </h2>
      <p className="mb-4 text-[11px] text-zinc-500">Buat teks penjualan (headline, body, CTA, hashtag) untuk produk dan kanal berbeda. Pilih satu variasi lalu kirim ke Studio WhatsApp Admin.</p>
      <div className="grid gap-3">
        <textarea
          value={product}
          onChange={(e) => setProduct(e.target.value)}
          placeholder="Produk / layanan, mis. kopi susu gula aren untuk karyawan kantor"
          rows={3}
          className="input resize-y"
        />
        <div className="-mt-1 flex items-center justify-between gap-2 text-[10px] text-zinc-500">
          <span className={product.length > PROMPT_LIMIT ? 'text-amber-300' : ''}>
            {product.length > PROMPT_LIMIT
              ? `Teks ${product.length.toLocaleString('id-ID')} karakter; hanya ${PROMPT_LIMIT.toLocaleString('id-ID')} karakter pertama yang dipakai di prompt.`
              : ''}
          </span>
          <span className="shrink-0">{product.length.toLocaleString('id-ID')} karakter</span>
        </div>
        <div className="flex flex-wrap gap-3">
          <input value={channel} onChange={(e) => setChannel(e.target.value)} placeholder="Kanal: IG Ads, email, landing, WhatsApp…" className="input flex-1" />
          <input value={audience} onChange={(e) => setAudience(e.target.value)} placeholder="Target audiens (opsional)" className="input flex-1" />
          <input value={tone} onChange={(e) => setTone(e.target.value)} placeholder="Nada: santai, formal, tegas…" className="input flex-1" />
        </div>
        <textarea
          value={raw}
          onChange={(e) => applyRaw(e.target.value)}
          placeholder="Teks mentah atau hasil sebelumnya…"
          rows={4}
          className="input font-mono text-[11px] leading-relaxed"
          spellCheck={false}
        />
        <div className="flex gap-2">
          <button onClick={run} disabled={loading || (!product.trim() && !raw.trim())} className="btn btn-primary">
            {loading ? 'Menulis copy…' : 'Buat copy'}
          </button>
          {loading && (
            <button type="button" onClick={() => aiAbort.current?.abort()} className="btn btn-ghost text-xs">
              Batalkan
            </button>
          )}
          <AttachmentUseButton onUse={setProduct} />
          <button type="button" onClick={clear} className="btn btn-ghost text-xs text-rose-300">
            <Trash className="h-3.5 w-3.5" /> Hapus
          </button>
        </div>
      </div>

      {err && <p className="mt-3 text-[11px] text-rose-300">{err}</p>}
      {loading && <StudioLoading label="Menulis 3 variasi copy…" color="text-violet-400" />}
      {!loading && !raw && (
        <StudioEmpty
          icon={PenTool}
          title="Belum ada copy"
          hint="Tulis produk atau tempel teks mentah, lalu tekan Buat copy. Hasil terakhir tersimpan di perangkat dan tetap ada setelah pindah tab."
        />
      )}

      {!loading && variants.length > 0 && (
        <div className="mt-4 space-y-3">
          <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-zinc-500">
            {variants.length} variasi — pilih satu
          </div>
          {variants.map((v, i) => {
            const on = selected === i;
            return (
              <div
                key={i}
                className={`rounded-xl border p-4 transition ${
                  on ? 'border-violet-500/60 bg-violet-500/10' : 'border-white/10 bg-white/[0.02] hover:border-white/20'
                }`}
              >
                <button type="button" onClick={() => setSelected(i)} className="block w-full text-left">
                  <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                    <span className={`flex h-4 w-4 items-center justify-center rounded-full border ${on ? 'border-violet-400 bg-violet-500' : 'border-white/20'}`}>
                      {on && <Check className="h-3 w-3 text-white" />}
                    </span>
                    Variasi {i + 1}
                    {v.platform ? <span className="chip !py-0 !text-[10px]">{v.platform}</span> : null}
                  </div>
                  {v.headline && <div className="mt-2 text-[13px] font-bold text-white">{v.headline}</div>}
                  {v.subheadline && <div className="mt-0.5 text-[11.5px] text-zinc-400">{v.subheadline}</div>}
                  {v.body && <p className="mt-2 whitespace-pre-wrap text-[11.5px] text-zinc-300">{v.body}</p>}
                  {v.cta && <div className="mt-2 text-[11px] text-amber-300">CTA: {v.cta}</div>}
                  {v.hashtags?.length ? <div className="mt-1 text-[10.5px] text-zinc-500">{v.hashtags.join(' ')}</div> : null}
                </button>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void copy(`variasi-${i}`, variantText(v))}
                    className="btn btn-ghost text-xs"
                  >
                    <Copy className="h-3.5 w-3.5" /> {copied === `variasi-${i}` ? 'Tersalin' : 'Salin variasi'}
                  </button>
                  {onSendToWhatsApp && (
                    <button
                      type="button"
                      onClick={() => onSendToWhatsApp({ variant: v, product, channel, tone })}
                      className="btn btn-primary text-xs"
                    >
                      <Send className="h-3.5 w-3.5" /> Kirim ke WhatsApp Admin
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.04] p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm font-semibold text-zinc-100">
              <span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-emerald-400" /> HTML landing page (variasi terpilih)</span>
              <div className="flex items-center gap-1.5">
                <button type="button" onClick={() => void copy('html', sandiri())} className="btn btn-ghost !px-2 !py-1 text-[11px]">
                  <Copy className="h-3.5 w-3.5" /> {copied === 'html' ? 'Tersalin' : 'Salin HTML'}
                </button>
                                  {onSendToLanding && chosen && (
                    <button
                      type="button"
                      onClick={() => {
                        const brief = landingBrief(chosen);
                        onSendToLanding({ brief, business: product.trim(), cta: chosen.cta?.trim() ?? '' });
                      }}
                      className="btn btn-primary !px-2 !py-1 text-[11px]"
                      title="Kirim brief, nama bisnis, dan CTA ke Studio Landing Page"
                    >
                      <Send className="h-3.5 w-3.5" /> Kirim ke Landing Page
                    </button>
                  )}
              </div>
            </div>
            <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-words font-mono text-[11px] text-zinc-300">{sandiri()}</pre>
          </div>

          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => downloadReport(safeFileName(product, 'copy') + '.txt', raw, 'text/plain', setDownloadMsg, 'Download semua berhasil.')} className="btn btn-ghost text-xs">
              <Download className="h-3.5 w-3.5" /> Download semua (txt)
            </button>
            <button type="button" onClick={() => downloadReport(safeFileName(product, 'copy') + '.json', JSON.stringify({ product, channel, audience, tone, variants }, null, 2), 'application/json', setDownloadMsg, 'Variasi berhasil diunduh.')} className="btn btn-ghost text-xs">
              <Download className="h-3.5 w-3.5" /> Unduh variasi (.json)
            </button>
            {downloadMsg && (
              <span className={`text-[10.5px] ${downloadMsg.kind === 'ok' ? 'text-emerald-300' : 'text-rose-300'}`}>{downloadMsg.text}</span>
            )}
          </div>
        </div>
      )}

      {!loading && (
        <StudioFileBar
          studio="copywriting"
          title="Studio Copywriting"
          brief={product}
          inputs={input}
          result={raw}
          onLoad={(d) => {
            setInput((p) => applyKnownInputs({ ...p, ...(d.brief ? { brief: d.brief } : {}) }, d.inputs));
            applyRaw(d.result);
            saveStudioResult('copywriting', d.result);
          }}
        />
      )}

      <p className="mt-4 text-[10.5px] text-zinc-600">Pilih satu variasi lalu kirim ke Studio WhatsApp Admin untuk dijadikan template pesan.</p>
    </section>
  );
}
