'use client';

import { useEffect, useRef, useState } from 'react';
import { Megaphone, Copy, Download, Trash, Send } from 'lucide-react';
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
import { parseCampaign, type AdCreative, type Campaign } from '@/lib/meta-ads-parse';

const META_DEFAULTS = { brief: '', objective: 'konversi', budget: '', audienceHint: '', offer: '' };
type MetaInput = typeof META_DEFAULTS;

const OBJECTIVES = ['konversi', 'leads', 'traffic', 'awareness', 'engagement', 'traffic ke WhatsApp'];

interface Props {
  settings: Settings;
  seed?: PromptSeed | null;
  onSeedApplied?: () => void;
  onSendToLanding?: (payload: { brief: string; business: string; cta: string }) => void;
}

export default function MetaAdsStudio({ settings, seed, onSeedApplied, onSendToLanding }: Props) {
  const [input, setInput] = useState<MetaInput>(() => loadStudioInputsWith('metaads', META_DEFAULTS));
  const product = input.brief;
  const objective = input.objective;
  const budget = input.budget;
  const audienceHint = input.audienceHint;
  const offer = input.offer;
  const setProduct = (v: string) => setInput((p) => ({ ...p, brief: v }));
  const setObjective = (v: string) => setInput((p) => ({ ...p, objective: v }));
  const setBudget = (v: string) => setInput((p) => ({ ...p, budget: v }));
  const setAudienceHint = (v: string) => setInput((p) => ({ ...p, audienceHint: v }));
  const setOffer = (v: string) => setInput((p) => ({ ...p, offer: v }));
  const [campaign, setCampaign] = useState<Campaign | null>(null);
  const [raw, setRaw] = useState('');
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const [downloadMsg, setDownloadMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const { copied, copy } = useCopied();
  const { pushUndo } = useStudioUndo();
  const aiAbort = useRef<AbortController | null>(null);

  useEffect(() => {
    const saved = loadStudioResult('metaads');
    if (saved) {
      setRaw(saved);
      setCampaign(parseCampaign(saved));
    }
  }, []);

  // Simpan input + pengaturan (tujuan, budget, audiens, penawaran) ke localStorage.
  useEffect(() => {
    saveStudioInputs('metaads', input);
  }, [input]);

  // Seed: isi brief dan pengaturan yang dikenal.
  useEffect(() => {
    if (!seed) return;
    setInput((p) => applyKnownInputs({ ...p, ...(seed.text ? { brief: seed.text } : {}) }, seed.inputs));
    onSeedApplied?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed?.at]);

  const run = async () => {
    if (!product.trim()) return;
    const ctrl = new AbortController();
    aiAbort.current = ctrl;
    setLoading(true);
    setErr('');
    try {
      const prompt = `Buat kampanye Meta Ads (Facebook/Instagram) untuk produk: ${product.trim()}.
Tujuan: ${objective}.
Budget: ${budget || 'fleksibel'}.
Audiens / demografi hint: ${audienceHint || 'tidak ada batasan khusus'}.
Penawaran: ${offer || 'jelaskan nilai utama produk'}.

Tulis dalam format markdown ketat:

# Tujuan:
[objective dalam Bahasa Indonesia]

# Kampanye:
[ringkasan strategi, 3–5 kalimat]

# Ad Set 1
## Audiens:
[list demografi / minat / perilaku]
## Penempatan:
[list feed, stories, reels, dsb.]
## Budget:
[anggaran per ad set atau total]

# Ad Set 2
(sama seperti di atas jika ada)

# Teks Utama:
[primary text, 2–4 kalimat]

# Headline:
[headline singkat]

# Deskripsi:
[deskripsi singkat]

# CTA:
[kata kunci CTA]

# KPI:
[list metrik: CPA, CTR, ROAS, Reach, dsb.]

# Caveat:
[catatan kuota, persaingan, atau syarat khusus]

Tulis dalam Bahasa Indonesia.`;

      const res = await quickText(prompt, settings, 'Kamu adalah spesialis Meta Ads yang selalu menjawab pakai format di atas.', ctrl.signal);
      setRaw(res);
      setCampaign(parseCampaign(res));
      saveStudioResult('metaads', res);
    } catch (e) {
      setErr(ctrl.signal.aborted ? 'Permintaan AI dibatalkan.' : e instanceof Error ? e.message : 'Gagal membuat kampanye.');
      if (!ctrl.signal.aborted) setCampaign(null);
    } finally {
      if (aiAbort.current === ctrl) aiAbort.current = null;
      setLoading(false);
    }
  };

  const clear = () => {
    const sebelum = { input, raw, campaign, err };
    setInput({ ...META_DEFAULTS });
    setCampaign(null);
    setRaw('');
    setErr('');
    clearStudioResult('metaads');
    pushUndo('Kampanye Meta Ads dihapus', () => {
      setInput(sebelum.input);
      setRaw(sebelum.raw);
      setCampaign(sebelum.campaign);
      setErr(sebelum.err);
      if (sebelum.raw) saveStudioResult('metaads', sebelum.raw);
      else clearStudioResult('metaads');
    });
  };

  const creativeText = (c: AdCreative) =>
    [c.primaryText, c.headline && `Headline: ${c.headline}`, c.description && `Deskripsi: ${c.description}`, c.cta && `CTA: ${c.cta}`]
      .filter(Boolean)
      .join('\n');

  return (
    <section className="h-full overflow-y-auto p-5">
      <WorkspaceAttachmentDock inline title="Lampiran Studio Meta Ads" />
      <h2 className="mb-1 flex items-center gap-2 text-xl font-bold text-white">
        <Megaphone className="h-5 w-5 text-blue-400" /> Studio Meta Ads
      </h2>
      <p className="mb-4 text-[11px] text-zinc-500">Rancang kampanye Facebook/Instagram: strategi, ad set, audiens, penempatan, teks iklan, headline, CTA, dan KPI.</p>

      <div className="grid gap-3">
        <input value={product} onChange={(e) => setProduct(e.target.value)} placeholder="Produk / layanan…" className="input" />
        <div className="flex flex-wrap gap-1.5">
          {OBJECTIVES.map((o) => (
            <button
              key={o}
              type="button"
              onClick={() => setObjective(o)}
              className={`rounded-full border px-2.5 py-1 text-[11px] transition ${
                objective === o ? 'border-blue-400/60 bg-blue-500/15 text-blue-200' : 'border-white/10 bg-white/[0.02] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {o}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-3">
          <input value={objective} onChange={(e) => setObjective(e.target.value)} placeholder="Tujuan…" className="input flex-1" />
          <input value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="Budget (opsional), mis. Rp300.000/hari" className="input flex-1" />
        </div>
        <input value={audienceHint} onChange={(e) => setAudienceHint(e.target.value)} placeholder="Hint audiens, mis. usia 25–34, ibu pekerja, minat parenting…" className="input" />
        <input value={offer} onChange={(e) => setOffer(e.target.value)} placeholder="Penawaran, mis. diskon 30% + gratis ongkir akhir pekan" className="input" />
        <div className="flex flex-wrap gap-2">
          <button onClick={run} disabled={loading || !product.trim()} className="btn btn-primary">
            {loading ? 'Menyusun…' : 'Buat kampanye'}
          </button>
          {loading && (
            <button type="button" onClick={() => aiAbort.current?.abort()} className="btn btn-ghost text-xs">
              Batalkan
            </button>
          )}
          <AttachmentUseButton onlyText onUse={(text) => setProduct(text)} />
        </div>
      </div>

      {err && <p className="mt-3 text-[11px] text-rose-300">{err}</p>}
      {loading && <StudioLoading label="Menyusun kampanye: tujuan, ad set, kreatif, KPI…" color="text-blue-400" />}

      {campaign && !loading && (
        <div className="mt-4 space-y-3">
          {campaign.objective && (
            <div className="rounded-xl border border-blue-500/20 bg-blue-500/[0.04] p-4">
              <div className="flex items-center justify-between gap-2 text-sm font-semibold text-zinc-100">
                <span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-blue-400" /> Tujuan</span>
                <button type="button" onClick={() => void copy('tujuan', campaign.objective)} className="btn btn-ghost !px-2 !py-1 text-[11px]">
                  <Copy className="h-3.5 w-3.5" /> {copied === 'tujuan' ? 'Tersalin' : 'Salin tujuan'}
                </button>
              </div>
              <p className="mt-1 text-[12px] text-zinc-300">{campaign.objective}</p>
            </div>
          )}

          {campaign.summary && (
            <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                <span className="h-2 w-2 rounded-full bg-cyan-400" /> Strategi kampanye
              </div>
              <p className="mt-1 whitespace-pre-wrap text-[12px] text-zinc-300">{campaign.summary}</p>
            </div>
          )}

          {campaign.kpi.length > 0 && (
            <div className="rounded-xl border border-amber-500/20 bg-amber-500/[0.04] p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                <span className="h-2 w-2 rounded-full bg-amber-400" /> KPI
              </div>
              <div className="mt-1 flex flex-wrap gap-2 text-[11px]">
                {campaign.kpi.map((k) => (
                  <span key={k} className="rounded-full bg-white/5 px-2 py-0.5 text-zinc-300">{k}</span>
                ))}
              </div>
            </div>
          )}

          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
            <div className="flex items-center justify-between text-sm font-semibold text-zinc-100">
              <span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-violet-400" /> Ad Set</span>
              <span className="text-zinc-500">{campaign.adSets.length}</span>
            </div>
            <div className="mt-2 space-y-2">
              {campaign.adSets.map((ad, i) => (
                <div key={i} className="rounded-lg border border-white/5 bg-white/[0.02] p-3">
                  <div className="font-semibold text-blue-300">{ad.name}</div>
                  <div className="mt-1 text-[11px] text-zinc-400">
                    <span className="text-zinc-500">Audiens:</span> {ad.audiences.length ? ad.audiences.join(', ') : '[belum diisi]'}
                  </div>
                  <div className="mt-1 text-[11px] text-zinc-400">
                    <span className="text-zinc-500">Penempatan:</span> {ad.placements.length ? ad.placements.join(', ') : '[belum diisi]'}
                  </div>
                  {ad.budget && <div className="mt-1 text-[11px] text-zinc-400"><span className="text-zinc-500">Budget:</span> {ad.budget}</div>}
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
              <span className="h-2 w-2 rounded-full bg-emerald-400" /> Kreatif iklan
            </div>
            <div className="mt-2 space-y-2">
              {campaign.creative.map((c, i) => (
                <div key={i} className="rounded-lg border border-white/5 bg-white/[0.02] p-3 text-[11.5px]">
                  {c.primaryText && <div><span className="font-semibold text-zinc-500">Teks utama</span><br />{c.primaryText}</div>}
                  {c.headline && <div className="mt-1"><span className="font-semibold text-zinc-500">Headline</span><br />{c.headline}</div>}
                  {c.description && <div className="mt-1"><span className="font-semibold text-zinc-500">Deskripsi</span><br />{c.description}</div>}
                  {c.cta && <div className="mt-1"><span className="font-semibold text-amber-300">CTA</span><br />{c.cta}</div>}
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button type="button" onClick={() => void copy(`kreatif-${i}`, creativeText(c))} className="btn btn-ghost text-xs">
                      <Copy className="h-3.5 w-3.5" /> {copied === `kreatif-${i}` ? 'Tersalin' : 'Salin kreatif'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {campaign.caveat && (
            <div className="rounded-xl border border-rose-500/20 bg-rose-500/[0.04] p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                <span className="h-2 w-2 rounded-full bg-rose-400" /> Catatan
              </div>
              <p className="mt-1 text-[11.5px] text-rose-200">{campaign.caveat}</p>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            {onSendToLanding && (
              <button
                type="button"
                onClick={() =>
                  onSendToLanding({
                    brief: [
                      product.trim(),
                      offer.trim() && `Penawaran: ${offer.trim()}`,
                      audienceHint.trim() && `Target audiens: ${audienceHint.trim()}`,
                      campaign.summary.trim() && `Strategi: ${campaign.summary.trim()}`,
                    ]
                      .filter(Boolean)
                      .join('. '),
                    business: product.trim(),
                    cta: campaign.creative.find((c) => c.cta.trim())?.cta.trim() ?? '',
                  })
                }
                className="btn btn-primary text-xs"
              >
                <Send className="h-3.5 w-3.5" /> Kirim ke Landing Page
              </button>
            )}
            <button
              type="button"
              onClick={() => downloadReport(
                safeFileName(product, 'meta-ads') + '.json',
                JSON.stringify({ product, objective, budget, offer, audienceHint, campaign, raw }, null, 2),
                'application/json',
                setDownloadMsg,
                'Kampanye berhasil diunduh.'
              )}
              className="btn btn-ghost text-xs"
            >
              <Download className="h-3.5 w-3.5" /> Unduh kampanye (.json)
            </button>
            <button
              type="button"
              onClick={() => downloadReport(
                safeFileName(product, 'meta-ads') + '.txt',
                raw,
                'text/plain',
                setDownloadMsg,
                'Brief kampanye berhasil diunduh.'
              )}
              className="btn btn-ghost text-xs"
            >
              <Download className="h-3.5 w-3.5" /> Download txt
            </button>
            <button type="button" onClick={clear} className="btn btn-ghost text-xs text-rose-300">
              <Trash className="h-3.5 w-3.5" /> Hapus
            </button>
          </div>

        </div>
      )}

      {!campaign && !loading && (
        <div className="mt-4">
          <StudioEmpty
            icon={Megaphone}
            title="Belum ada kampanye"
            hint="Isi produk, tujuan, dan audiens, lalu tekan Buat kampanye. Hasil terakhir tersimpan di perangkat dan tetap ada setelah pindah tab."
          />
        </div>
      )}

      {!loading && (
        <StudioFileBar
          studio="metaads"
          title="Studio Meta Ads"
          brief={product}
          inputs={input}
          result={raw}
          onLoad={(d) => {
            const sebelum = { input, raw, campaign, err };
            setInput((p) => applyKnownInputs({ ...p, ...(d.brief ? { brief: d.brief } : {}) }, d.inputs));
            setRaw(d.result);
            setCampaign(parseCampaign(d.result));
            setErr('');
            saveStudioResult('metaads', d.result);
            if (raw) {
              pushUndo('Hasil diganti dari berkas proyek', () => {
                setInput(sebelum.input);
                setRaw(sebelum.raw);
                setCampaign(sebelum.campaign);
                setErr(sebelum.err);
                saveStudioResult('metaads', sebelum.raw);
              });
            }
          }}
        />
      )}
    </section>
  );
}
