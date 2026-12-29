'use client';

/**
 * DocForge — generator deck PPTX & laporan PDF tanpa API key.
 * Model menulis struktur JSON (kontrak tetap), klien merender pratinjau hidup
 * dan mengekspor lewat pptxgenjs / pdf-lib. Ganti model: ekspor tetap sama.
 */
import { useMemo, useState } from 'react';
import { Download, FileText, Loader2, Presentation, Wand2 } from 'lucide-react';
import { streamChat } from '@/lib/client';
import { download } from '@/lib/store';
import { exportPptx, exportPdfLibReport } from '@/lib/studio-export';
import type { DeckIn, ReportIn, SlideIn } from '@/lib/studio-export';
import { saveReport } from '@/lib/reports-store';
import { parseContract } from '@/lib/contract';
import { runDocWorker } from '@/lib/workers';
import LiveCanvas from './LiveCanvas';
import { usePromptSeed } from '@/lib/hooks';
import { useWorkspaceAiAttachments, WorkspaceAttachmentDock } from './WorkspaceAttachments';
import { useStudioSendResult } from './SendToServiceBar';
import type { PromptSeed, Settings } from '@/lib/types';

type Kind = 'ppt' | 'pdf';
type Slide = SlideIn;
type Deck = DeckIn;
type Report = ReportIn;

const PPT_SYSTEM =
  'Kamu adalah DocForge. Balas HANYA JSON valid tanpa markdown. Schema: ' +
  '{"title":string,"subtitle":string,"slides":[{"title":string,"layout":"bullets|two-column|kpi|chart","bullets":string[],"bulletsRight":string[],"kpis":[{"label":string,"value":string}],"chart":{"type":"bar|line|pie","title":string,"series":[{"name":string,"labels":string[],"values":number[]}]},"notes":string}]}. ' +
  'Buat 4-6 slide. Variasikan layout: bullets, two-column (bullets + bulletsRight), kpi (2-4 kartu), chart (data numerik nyata). Bullet maksimal 4, tiap bullet maksimal 90 karakter. Jangan menulis teks di luar JSON.';

const PDF_SYSTEM =
  'Kamu adalah DocForge. Balas HANYA JSON valid tanpa markdown: ' +
  '{"title":string,"sections":[{"heading":string,"body":string}]}. ' +
  'Buat laporan 4-6 bagian, bahasa Indonesia formal, paragraf siap cetak, tiap body 60-140 kata. Jangan menulis teks di luar JSON.';

const SHORT_RETRY =
  '\n\nPERINTAH: jawaban sebelumnya terpotong. Perpendek — maksimal 4 slide/bagian, bullet maksimal 3, tanpa catatan panjang. Tetap HANYA JSON.';

const txt = (s: unknown, max: number) => String(s ?? '').trim().slice(0, max);

function cleanDeck(d: Deck): Deck {
  const slides: Slide[] = (Array.isArray(d.slides) ? d.slides : [])
    .slice(0, 14)
    .map((s) => {
      const list = (arr?: string[]) => (Array.isArray(arr) ? arr.filter(Boolean).slice(0, 6).map((b) => txt(b, 180)) : undefined);
      const chart = s.chart && Array.isArray(s.chart.series) && s.chart.series.length
        ? {
            type: (['bar', 'line', 'pie', 'area'].includes(String(s.chart.type)) ? String(s.chart.type) : 'bar') as NonNullable<Slide['chart']>['type'],
            title: txt(s.chart.title, 80) || undefined,
            series: s.chart.series.slice(0, 4).map((x) => ({
              name: txt(x?.name, 40) || 'Seri',
              labels: (Array.isArray(x?.labels) ? x.labels : []).slice(0, 12).map((l) => txt(l, 24)),
              values: (Array.isArray(x?.values) ? x.values : []).slice(0, 12).map((v) => Number(v) || 0),
            })),
          }
        : undefined;
      const layouts = ['bullets', 'two-column', 'kpi', 'chart'];
      const layout = layouts.includes(String(s.layout))
        ? (s.layout as Slide['layout'])
        : chart
          ? 'chart'
          : s.kpis?.length
            ? 'kpi'
            : s.bulletsRight?.length
              ? 'two-column'
              : 'bullets';
      return {
        title: txt(s.title, 120) || 'Slide',
        bullets: list(s.bullets),
        bulletsRight: list(s.bulletsRight),
        kpis: Array.isArray(s.kpis) ? s.kpis.slice(0, 4).map((k) => ({ label: txt(k?.label, 40), value: txt(k?.value, 24) })) : undefined,
        notes: txt(s.notes, 400) || undefined,
        layout,
        chart,
      };
    });
  return { title: txt(d.title, 120) || 'Presentasi', subtitle: txt(d.subtitle, 160) || undefined, slides };
}

function cleanReport(r: Report): Report {
  return {
    title: txt(r.title, 140) || 'Laporan',
    sections: (Array.isArray(r.sections) ? r.sections : []).slice(0, 20).map((s) => ({
      heading: txt(s.heading, 120) || 'Bagian',
      body: txt(s.body, 4000),
    })),
  };
}

// ——— Pratinjau: satu layout per renderer supaya canvas == hasil ekspor ———

function chartSvg(c: NonNullable<Slide['chart']>): string {
  const series = c.series || [];
  const labels = series[0]?.labels || [];
  const max = Math.max(1, ...series.flatMap((s) => s.values.map((v) => Math.abs(v) || 0)));
  const W = 640;
  const H = 300;
  const pad = 34;
  const colors = ['#38BDF8', '#A78BFA', '#34D399', '#FBBF24', '#F472B6'];
  const type = c.type || 'bar';
  if (type === 'pie' && series.length) {
    const vals = series[0].values.map((v) => Math.abs(v) || 0);
    const total = vals.reduce((a, b) => a + b, 0) || 1;
    let acc = 0;
    const cx = W / 2;
    const cy = H / 2;
    const r = 110;
    const arcs = vals
      .map((v, i) => {
        const a0 = (acc / total) * Math.PI * 2 - Math.PI / 2;
        acc += v;
        const a1 = (acc / total) * Math.PI * 2 - Math.PI / 2;
        const big = a1 - a0 > Math.PI ? 1 : 0;
        return `<path d="M${cx} ${cy} L${(cx + r * Math.cos(a0)).toFixed(1)} ${(cy + r * Math.sin(a0)).toFixed(1)} A${r} ${r} 0 ${big} 1 ${
          (cx + r * Math.cos(a1)).toFixed(1)
        } ${(cy + r * Math.sin(a1)).toFixed(1)} Z" fill="${colors[i % colors.length]}"/>`;
      })
      .join('');
    const legend = labels
      .map((l, i) => `<tspan x="0" dy="16">${i + 1}. ${escapeHtml(l)}</tspan><tspan fill="${colors[i % colors.length]}">■</tspan>`)
      .join('');
    return `<svg viewBox="0 0 ${W} ${H}" width="100%" height="260">${arcs}</svg><div style="font-size:12px;color:#94a3b8">${legend}</div>`;
  }
  const groups = labels.length || 1;
  const bw = (W - pad * 2) / groups;
  const points = series
    .map((s, si) => {
      const path = s.values
        .map((v, i) => `${pad + i * bw + bw / 2},${H - pad - (Math.abs(v) / max) * (H - pad * 2)}`)
        .join(' ');
      return type === 'line' || type === 'area'
        ? `<polyline fill="${type === 'area' ? colors[si % colors.length] + '33' : 'none'}" stroke="${colors[si % colors.length]}" stroke-width="2" points="${path}"/>`
        : '';
    })
    .join('');
  const bars =
    type === 'bar'
      ? series
          .map((s, si) =>
            s.values
              .map((v, i) => {
                const h = (Math.abs(v) / max) * (H - pad * 2);
                const w = Math.max(4, (bw - 10) / series.length);
                return `<rect x="${(pad + i * bw + 5 + si * w).toFixed(1)}" y="${(H - pad - h).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(
                  1,
                )}" fill="${colors[si % colors.length]}"/>`;
              })
              .join('')
          )
          .join('')
      : '';
  const axis = labels.map((l, i) => `<text x="${pad + i * bw + bw / 2}" y="${H - 10}" fill="#64748b" font-size="11" text-anchor="middle">${escapeHtml(l)}</text>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" height="280"><line x1="${pad}" y1="${H - pad}" x2="${W - pad}" y2="${H - pad}" stroke="#334155"/>${bars}${points}${axis}</svg>`;
}

function deckToHtml(d: Deck): string {
  const slides = d.slides
    .map((s, i) => {
      const li = (arr?: string[]) => (arr || []).map((b) => `<li>${escapeHtml(b)}</li>`).join('');
      let inner = '';
      if (s.layout === 'two-column') {
        inner = `<div class="cols"><ul>${li(s.bullets)}</ul><ul>${li(s.bulletsRight)}</ul></div>`;
      } else if (s.layout === 'kpi' && s.kpis?.length) {
        inner = `<div class="kpis">${s.kpis
          .map((k) => `<div class="kpi"><b>${escapeHtml(k.value)}</b><span>${escapeHtml(k.label)}</span></div>`)
          .join('')}</div>${s.bullets?.length ? `<ul>${li(s.bullets)}</ul>` : ''}`;
      } else if (s.layout === 'chart' && s.chart) {
        inner = chartSvg(s.chart);
      } else {
        inner = `<ul>${li(s.bullets)}</ul>`;
      }
      return `<section class="slide">
      <div class="num">${i + 1} / ${d.slides.length} · ${s.layout || 'bullets'}</div>
      <h2>${escapeHtml(s.title)}</h2>
      ${inner}
      ${s.notes ? `<p class="notes">${escapeHtml(s.notes)}</p>` : ''}
    </section>`;
    })
    .join('');
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>${escapeHtml(d.title)}</title>
<style>
  body{font-family:system-ui,sans-serif;background:#0b0e17;color:#e2e8f0;margin:0;padding:24px}
  h1{font-size:28px;margin:0 0 4px} .sub{color:#94a3b8;margin-bottom:24px}
  .slide{background:#121826;border:1px solid #1e293b;border-radius:16px;padding:28px;margin-bottom:16px;min-height:220px}
  .num{font-size:11px;color:#64748b;letter-spacing:.12em;text-transform:uppercase}
  h2{font-size:22px;margin:8px 0 12px} ul{margin:0;padding-left:20px;line-height:1.55}
  .cols{display:grid;grid-template-columns:1fr 1fr;gap:18px}
  .kpis{display:flex;gap:12px;flex-wrap:wrap;margin:10px 0 16px}
  .kpi{background:#1e293b;border-radius:14px;padding:16px 20px;min-width:120px;box-shadow:0 8px 20px #0006}
  .kpi b{display:block;font-size:26px;color:#38bdf8} .kpi span{font-size:12px;color:#94a3b8}
  .notes{margin-top:12px;font-size:12px;color:#94a3b8}
  svg{background:#0f141e;border-radius:12px;padding:8px}
  @media print{.slide{break-after:page;border:none}}
</style></head><body>
  <h1>${escapeHtml(d.title)}</h1>
  ${d.subtitle ? `<p class="sub">${escapeHtml(d.subtitle)}</p>` : ''}
  ${slides}
</body></html>`;
}

function reportToHtml(r: Report): string {
  const sections = r.sections
    .map(
      (s) => `
    <section>
      <h2>${escapeHtml(s.heading)}</h2>
      <p>${escapeHtml(s.body).replace(/\n/g, '<br/>')}</p>
    </section>`,
    )
    .join('');
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>${escapeHtml(r.title)}</title>
<style>
  body{font-family:Georgia,serif;max-width:720px;margin:40px auto;padding:0 20px;color:#0f172a;line-height:1.65}
  h1{font-size:28px;border-bottom:2px solid #0ea5e9;padding-bottom:8px}
  h2{font-size:18px;margin-top:28px;color:#0369a1}
  @media print{body{margin:0}}
</style></head><body>
  <h1>${escapeHtml(r.title)}</h1>
  ${sections}
</body></html>`;
}

function escapeHtml(s: unknown) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export default function DocForge({
  settings,
  onQuota,
  seed,
  onSeedApplied,
}: {
  settings: Settings;
  onQuota?: (ms: number) => void;
  seed?: PromptSeed | null;
  onSeedApplied?: () => void;
}) {
  usePromptSeed(seed, (t) => setPrompt(t), onSeedApplied);
  const { attachments: lampiran, errors: lampiranErrors } = useWorkspaceAiAttachments();
  const [kind, setKind] = useState<Kind>('ppt');
  const [prompt, setPrompt] = useState('Presentasi strategi digitalisasi UMKM 2026: peluang, tantangan, roadmap 3 fase.');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [deck, setDeck] = useState<Deck | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [raw, setRaw] = useState('');

  const previewHtml = useMemo(() => {
    if (kind === 'ppt' && deck) return deckToHtml(deck);
    if (kind === 'pdf' && report) return reportToHtml(report);
    return '';
  }, [kind, deck, report]);

  useStudioSendResult({
    studio: 'doc',
    title: kind === 'ppt' ? deck?.title || 'Deck DocForge' : report?.title || 'Laporan DocForge',
    brief: prompt.slice(0, 4000),
    fileName: `docforge-${kind}.html`,
    mime: 'text/html',
    content: previewHtml,
  });

  const generate = async () => {
    if (!prompt.trim() || busy) return;
    setBusy(true);
    setError(lampiranErrors.join('\n'));
    setNote('');
    setRaw('');
    // Dokumen JSON panjang: butuh anggaran jawaban lebih besar daripada chat biasa.
    const docSettings = { ...settings, maxTokens: Math.max(settings.maxTokens || 0, 3600) };
    const ask = async (extra: string): Promise<string> => {
      let acc = '';
      let fail = '';
      await streamChat(
        {
          messages: [{ role: 'user', content: `${kind === 'ppt' ? PPT_SYSTEM : PDF_SYSTEM}\n\nTopik:\n${prompt}${extra}` }],
          mode: 'agent',
          settings: docSettings,
          attachments: lampiran,
        },
        {
          onDelta: (chunk) => {
            acc += chunk;
            setRaw(acc);
          },
          onError: (message, retryAfterMs) => {
            fail = message;
            if (retryAfterMs && onQuota) onQuota(retryAfterMs);
          },
          onDone: () => {},
        },
        // Dokumen panjang: boleh berjalan lama, tapi jangan menggantung selamanya.
        AbortSignal.timeout(180_000),
      );
      if (fail) throw new Error(fail);
      return acc;
    };
    try {
      let acc = await ask('');
      let parsed = kind === 'ppt' ? parseContract<Deck>(acc) : parseContract<Report>(acc);
      const empty = kind === 'ppt' ? !(parsed as Deck)?.slides?.length : !(parsed as Report)?.sections?.length;
      if (empty) {
        setNote('Struktur JSON belum lengkap — mencoba ulang dengan versi ringkas…');
        acc = await ask(SHORT_RETRY);
        parsed = kind === 'ppt' ? parseContract<Deck>(acc) : parseContract<Report>(acc);
      }
      if (kind === 'ppt') {
        const d = cleanDeck((parsed as Deck) || { title: '', slides: [] });
        if (!d.slides.length) throw new Error('Model tidak menghasilkan struktur deck. Ganti model di Pengaturan lalu coba lagi.');
        setDeck(d);
        setReport(null);
        setNote(`${d.slides.length} slide siap diekspor.`);
      } else {
        const r = cleanReport((parsed as Report) || { title: '', sections: [] });
        if (!r.sections.length) throw new Error('Model tidak menghasilkan struktur laporan. Ganti model di Pengaturan lalu coba lagi.');
        setReport(r);
        setDeck(null);
        setNote(`${r.sections.length} bagian siap diekspor.`);
      }
    } catch (e) {
      setError((e as Error).message || 'Gagal generate');
    } finally {
      setBusy(false);
    }
  };

  const exportHtml = () => {
    if (!previewHtml) return;
    download(
      kind === 'ppt' ? `deck-${Date.now()}.html` : `laporan-${Date.now()}.html`,
      previewHtml,
      'text/html',
    );
  };

  const exportPptxFile = async () => {
    if (!deck) return;
    setBusy(true);
    setError('');
    try {
      const v = await runDocWorker({ type: 'validate-deck', deck });
      if (!v.ok && v.issues?.length) setNote('Catatan validasi: ' + v.issues.join('; '));
      await exportPptx(deck);
      setNote('PPTX dikirim ke unduhan peramban.');
    } catch (e) {
      setError((e as Error).message || 'Ekspor PPTX gagal.');
    } finally {
      setBusy(false);
    }
  };

  const exportPdfFile = async () => {
    if (!report) return;
    setBusy(true);
    setError('');
    try {
      await exportPdfLibReport(report);
      saveReport(report);
      setNote('PDF jadi dan tersimpan di Artefak (bisa digabung).');
    } catch (e) {
      setError((e as Error).message || 'Ekspor PDF gagal.');
    } finally {
      setBusy(false);
    }
  };

  const exportJson = () => {
    const data = kind === 'ppt' ? deck : report;
    if (!data) return;
    download(`${kind}-${Date.now()}.json`, JSON.stringify(data, null, 2), 'application/json');
  };

  return (
    <section className="flex h-full min-h-0 flex-col bg-[#090B10]">
      <WorkspaceAttachmentDock inline title="Lampiran DocForge" />
      <header className="flex flex-wrap items-center gap-2 border-b border-white/5 px-4 py-3">
        <FileText className="h-5 w-5 text-sky-400" />
        <div>
          <h2 className="text-sm font-semibold">DocForge</h2>
          <p className="text-[11px] text-zinc-500">Deck PPTX 4 tata letak · laporan PDF — buat, pratinjau, ekspor</p>
        </div>
        <div className="ml-auto flex gap-1">
          <button
            onClick={() => setKind('ppt')}
            className={`flex items-center gap-1 rounded-full px-3 py-1 text-xs ${
              kind === 'ppt' ? 'bg-sky-600 text-white' : 'bg-white/5 text-zinc-400'
            }`}
          >
            <Presentation className="h-3.5 w-3.5" /> PPT
          </button>
          <button
            onClick={() => setKind('pdf')}
            className={`flex items-center gap-1 rounded-full px-3 py-1 text-xs ${
              kind === 'pdf' ? 'bg-sky-600 text-white' : 'bg-white/5 text-zinc-400'
            }`}
          >
            <FileText className="h-3.5 w-3.5" /> PDF
          </button>
        </div>
      </header>

      <div className="grid min-h-0 flex-1 gap-0 lg:grid-cols-2">
        <div className="flex flex-col border-r border-white/5 p-4">
          <label className="mb-1 text-[11px] uppercase tracking-wider text-zinc-500">Naskah</label>
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={6}
            className="input w-full resize-none text-sm"
            placeholder="Topik presentasi atau isi laporan…"
          />
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              onClick={generate}
              disabled={busy}
              className="btn btn-primary flex items-center gap-2"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
              {kind === 'ppt' ? 'Buat deck' : 'Buat laporan'}
            </button>
            <button onClick={exportHtml} disabled={!previewHtml} className="btn btn-ghost flex items-center gap-1 disabled:opacity-40">
              <Download className="h-3.5 w-3.5" /> HTML
            </button>
            {kind === 'ppt' && (
              <button onClick={exportPptxFile} disabled={!deck || busy} className="btn btn-ghost flex items-center gap-1 disabled:opacity-40">
                <Download className="h-3.5 w-3.5" /> PPTX
              </button>
            )}
            {kind === 'pdf' && (
              <button onClick={exportPdfFile} disabled={!report || busy} className="btn btn-ghost flex items-center gap-1 disabled:opacity-40">
                <Download className="h-3.5 w-3.5" /> PDF
              </button>
            )}
            <button onClick={exportJson} disabled={!(deck || report)} className="btn btn-ghost flex items-center gap-1 disabled:opacity-40">
              <Download className="h-3.5 w-3.5" /> JSON
            </button>
          </div>
          {error && <p className="mt-2 whitespace-pre-line text-xs text-red-400">{error}</p>}
          {note && <p className="mt-2 text-xs text-cyan-300/90">{note}</p>}
          {busy && raw && (
            <pre className="mt-3 max-h-40 overflow-auto rounded-lg bg-black/40 p-2 text-[10px] text-zinc-500">{raw.slice(-800)}</pre>
          )}
          <p className="mt-4 text-[11px] leading-relaxed text-zinc-600">
            Kontrak keluaran tetap (JSON deck / laporan), jadi model boleh diganti kapan saja — pratinjau, ekspor PPTX
            dan PDF tidak berubah. PDF laporan otomatis masuk ke tab <strong>Artefak</strong> untuk digabung.
          </p>
        </div>

        <div className="min-h-0 overflow-auto bg-[#0B0E17] p-3">
          <LiveCanvas title="Kanvas dokumen" html={previewHtml || undefined} emptyHint="Pratinjau slide / laporan muncul di sini" />
        </div>
      </div>
    </section>
  );
}
