'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Copy, Download, FileJson, Layers, Plus, Presentation, Save, Sparkles, Trash2, Wand2 } from 'lucide-react';
import { WorkspaceAttachmentDock, useWorkspaceAiAttachments } from '@/components/WorkspaceAttachments';
import { useStudioSendResult } from '@/components/SendToServiceBar';
import { usePromptSeed } from '@/lib/hooks';
import { postJson } from '@/lib/client';
import { download } from '@/lib/store';
import { pptxBytes, exportPdfLibReport, type SlideIn } from '@/lib/studio-export';
import {
  SLIDE_LAYOUTS, cleanSlideProject, defaultSlideProject, duplicateSlide, loadSlides, moveSlide, saveSlides, slidesFromText,
  type SlideProject,
} from '@/lib/slide-studio';
import { studioContextRaw } from '@/lib/side-chat';
import { useStudioContext } from '@/lib/studio-context';
import type { PromptSeed, Settings } from '@/lib/types';
import { useStudioUndo } from '@/lib/studio-undo';

const safeName = (value: string) => (value || 'presentasi').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').replace(/[. ]+$/g, '').slice(0, 80) || 'presentasi';
const lines = (value: string) => value.split('\n').map((line) => line.trim()).filter(Boolean);

function slideBody(slide: SlideIn): string {
  const parts = [slide.title];
  if (slide.bullets?.length) parts.push(slide.bullets.map((item) => `• ${item}`).join('\n'));
  if (slide.bulletsRight?.length) parts.push(slide.bulletsRight.map((item) => `• ${item}`).join('\n'));
  if (slide.kpis?.length) parts.push(slide.kpis.map((item) => `${item.label}: ${item.value}`).join('\n'));
  if (slide.chart?.series.length) parts.push(slide.chart.series.map((series) => `${series.name}: ${series.values.join(', ')}`).join('\n'));
  if (slide.notes) parts.push(`Catatan: ${slide.notes}`);
  return parts.join('\n\n');
}

export default function SlideStudio({ profileId, settings, onQuota, seed, onSeedApplied }: { profileId: string; settings: Settings; onQuota: (ms: number) => void; seed?: PromptSeed | null; onSeedApplied?: () => void }) {
  const [project, setProject] = useState<SlideProject>(() => defaultSlideProject());
  const [selected, setSelected] = useState(0);
  const [ready, setReady] = useState(false);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [brief, setBrief] = useState('');
  const [showBrief, setShowBrief] = useState(false);
  const { pushUndo } = useStudioUndo();
  const importRef = useRef<HTMLInputElement>(null);
  const { attachments, errors } = useWorkspaceAiAttachments();

  usePromptSeed(seed, (text) => { setBrief(text); setShowBrief(true); }, onSeedApplied);

  useEffect(() => {
    setReady(false);
    const stored = loadSlides();
    if (stored) setProject(stored);
    else setProject(defaultSlideProject());
    setSelected(0);
    setReady(true);
  }, [profileId]);

  useEffect(() => {
    if (!ready) return;
    setSaved(false);
    const timer = setTimeout(() => {
      try { saveSlides(project); setSaved(true); }
      catch { setError('Presentasi tidak dapat disimpan di perangkat ini.'); }
    }, 500);
    return () => clearTimeout(timer);
  }, [project, ready]);

  const slide = project.slides[Math.min(selected, project.slides.length - 1)];
  // Side chat membaca proyek slide yang sedang diedit, bukan simpanan 500 ms yang mungkin tertinggal.
  useStudioContext('slide', () => studioContextRaw('slide', { slides: project }));
  const preview = useMemo(() => project.slides.map((item, index) => ({ item, index, body: slideBody(item) })), [project.slides]);
  const textAttachments = attachments.filter((item) => item.text?.trim());

  useStudioSendResult({
    studio: 'slide',
    title: project.title || 'Presentasi',
    brief: brief || project.title,
    fileName: `${safeName(project.title)}.md`,
    mime: 'text/markdown',
    content: project.slides
      .map((item, index) => `# ${index + 1}. ${item.title}\n\n${slideBody(item)}`)
      .join('\n\n'),
  });

  const update = (patch: Partial<SlideProject>) => setProject((old) => ({ ...old, ...patch, updatedAt: Date.now() }));
  const updateSlide = (patch: Partial<SlideIn>) => setProject((old) => ({
    ...old,
    slides: old.slides.map((item, index) => index === selected ? { ...item, ...patch } : item),
    updatedAt: Date.now(),
  }));
  const addSlide = () => {
    if (project.slides.length >= 40) return setError('Presentasi dibatasi maksimal 40 slide.');
    const next = { title: `Slide ${project.slides.length + 1}`, layout: 'bullets' as const, bullets: ['Poin pertama', 'Poin kedua', 'Poin ketiga'], notes: '' };
    update({ slides: [...project.slides, next] });
    setSelected(project.slides.length);
  };
  const removeSlide = () => {
    if (project.slides.length <= 1) return setError('Presentasi harus menyisakan minimal satu slide.');
    const previousProject = project;
    const previousSelected = selected;
    update({ slides: project.slides.filter((_, index) => index !== selected) });
    setSelected(Math.max(0, selected - 1));
    pushUndo('Slide dihapus', () => {
      setProject(previousProject);
      setSelected(previousSelected);
      try { saveSlides(previousProject); } catch { /* penyimpanan penuh */ }
    });
  };
  const duplicate = () => {
    if (project.slides.length >= 40) return setError('Presentasi dibatasi maksimal 40 slide.');
    const next = duplicateSlide(project, selected);
    update(next);
    setSelected(selected + 1);
  };
  const move = (direction: -1 | 1) => {
    const target = selected + direction;
    if (target < 0 || target >= project.slides.length) return;
    update(moveSlide(project, selected, target));
    setSelected(target);
  };
  const rakitDariTeks = () => {
    const source = textAttachments.length ? `${brief}\n\n${textAttachments.map((item) => item.text).join('\n\n')}` : brief;
    const next = slidesFromText(source);
    setProject(next);
    setSelected(0);
    setShowBrief(false);
  };
  const susunAI = async () => {
    const source = brief.trim() || textAttachments.map((item) => item.text).filter(Boolean).join('\n\n');
    if (!source.trim()) return setError('Tulis brief atau pilih lampiran teks terlebih dahulu.');
    setBusy(true); setError(''); setNote('');
    try {
      const result = await postJson<{ project: SlideProject; penyusun: 'ai' | 'lokal'; catatan: string }>('/api/slide', { brief: source, settings }, undefined);
      setProject(result.project);
      setSelected(0);
      setShowBrief(false);
      setNote(result.catatan);
    } catch (e) {
      const err = e as Error & { retryAfterMs?: number };
      if (err.retryAfterMs) onQuota(err.retryAfterMs);
      setError(`AI presentasi gagal: ${err.message}`);
    } finally { setBusy(false); }
  };
  const eksporPptx = async () => {
    setBusy(true); setError('');
    try {
      const blob = await pptxBytes(project);
      download(`${safeName(project.title)}.pptx`, blob, 'application/vnd.openxmlformats-officedocument.presentationml.presentation');
    } catch (e) { setError(`PPTX gagal: ${(e as Error).message}`); }
    finally { setBusy(false); }
  };
  const eksporPdf = async () => {
    setBusy(true); setError('');
    try {
      await exportPdfLibReport({ title: project.title, sections: project.slides.map((item, index) => ({ heading: `${index + 1}. ${item.title}`, body: slideBody(item) })) }, safeName(project.title));
    } catch (e) { setError(`PDF gagal: ${(e as Error).message}`); }
    finally { setBusy(false); }
  };
  const imporJson = async (file?: File) => {
    if (!file) return;
    try {
      const parsed = cleanSlideProject(JSON.parse(await file.text()));
      if (!parsed.project) throw new Error(parsed.problems.join(' '));
      setProject(parsed.project); setSelected(0); setError('');
    } catch (e) { setError(`JSON tidak dapat diimpor: ${(e as Error).message}`); }
  };

  return (
    <section className="flex h-full min-h-0 flex-col bg-[#090B10]">
      <div className="min-h-0 flex-1 overflow-y-auto p-4 md:p-5">
        <div className="mx-auto max-w-7xl">
          <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="flex items-center gap-2 text-xl font-bold text-white"><Presentation className="h-5 w-5 text-violet-300" /> Studio Slide</h1>
              <p className="mt-1 max-w-3xl text-sm text-zinc-400">Susun presentasi slide per slide, pilih layout, lalu ekspor PPTX yang benar-benar bisa dibuka di PowerPoint, LibreOffice, atau Google Slides.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <span className="chip"><Save className="mr-1 inline h-3 w-3" />{saved ? 'Tersimpan' : 'Menyimpan…'}</span>
              <button onClick={() => setShowBrief(true)} className="btn btn-ghost !py-1.5 text-xs"><Wand2 className="h-3.5 w-3.5" /> Rakit dari teks</button>
              <button onClick={susunAI} disabled={busy} className="btn !py-1.5 text-xs text-violet-100 hover:bg-violet-500/15 disabled:opacity-40"><Sparkles className="h-3.5 w-3.5" /> AI Susun</button>
              <button onClick={eksporPptx} disabled={busy} className="btn btn-primary !py-1.5 text-xs"><Download className="h-3.5 w-3.5" /> PPTX</button>
              <button onClick={eksporPdf} disabled={busy} title="PDF dokumen A4, bukan satu halaman slide 16:9" className="btn btn-ghost !py-1.5 text-xs"><Download className="h-3.5 w-3.5" /> PDF</button>
            </div>
          </header>
          {error && <p className="mb-3 rounded-xl bg-rose-500/10 p-2 text-xs text-rose-200">{error}</p>}
          {note && <p className="mb-3 rounded-xl bg-violet-500/10 p-2 text-xs text-violet-200">{note}</p>}

          <div className="grid gap-4 lg:grid-cols-[240px_minmax(0,1fr)]">
            <aside className="flex min-h-[320px] flex-col rounded-2xl border border-white/5 bg-[#0F141E] p-3 lg:min-h-0">
              <div className="flex items-center gap-2"><Layers className="h-4 w-4 text-violet-300" /><h2 className="text-sm font-semibold text-white">Daftar slide</h2><span className="ml-auto text-[10px] text-zinc-500">{project.slides.length}</span></div>
              <div className="mt-3 min-h-0 flex-1 space-y-2 overflow-y-auto">
                {project.slides.map((item, index) => (
                  <button key={index} onClick={() => setSelected(index)} className={`w-full rounded-xl border p-2.5 text-left ${selected === index ? 'border-violet-400/60 bg-violet-500/10' : 'border-white/5 bg-black/20 hover:border-white/15'}`}>
                    <span className="block text-[10px] text-zinc-500">Slide {index + 1}</span>
                    <span className="mt-0.5 block truncate text-xs font-medium text-zinc-100">{item.title}</span>
                    <span className="mt-1 block text-[9px] uppercase tracking-wide text-violet-300/70">{SLIDE_LAYOUTS.find((layout) => layout.id === item.layout)?.title}</span>
                  </button>
                ))}
              </div>
              <div className="mt-3 rounded-xl border border-white/5 bg-black/20 p-2">
                <WorkspaceAttachmentDock embedded title="Lampiran bahan presentasi" />
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button onClick={addSlide} className="btn btn-ghost !py-1.5 text-[11px]"><Plus className="h-3.5 w-3.5" /> Tambah</button>
                <button onClick={duplicate} className="btn btn-ghost !py-1.5 text-[11px]"><Copy className="h-3.5 w-3.5" /> Duplikat</button>
                <button onClick={() => move(-1)} disabled={selected === 0} className="btn btn-ghost !py-1.5 text-[11px] disabled:opacity-35"><ArrowUp className="h-3.5 w-3.5" /> Naik</button>
                <button onClick={() => move(1)} disabled={selected === project.slides.length - 1} className="btn btn-ghost !py-1.5 text-[11px] disabled:opacity-35"><ArrowDown className="h-3.5 w-3.5" /> Turun</button>
                <button onClick={removeSlide} className="btn col-span-2 !py-1.5 text-[11px] text-rose-300 hover:bg-rose-500/10"><Trash2 className="h-3.5 w-3.5" /> Hapus slide</button>
              </div>
            </aside>

            <main className="min-w-0 space-y-4">
              <section className="glass rounded-2xl p-4">
                <div className="grid gap-3 sm:grid-cols-[1fr_0.7fr]">
                  <label className="text-xs text-zinc-400">Judul presentasi<input value={project.title} onChange={(e) => update({ title: e.target.value })} className="input mt-1 text-sm font-semibold" /></label>
                  <label className="text-xs text-zinc-400">Subjudul / penyaji<input value={project.subtitle} onChange={(e) => update({ subtitle: e.target.value })} className="input mt-1 text-xs" /></label>
                </div>
              </section>

              <section className="glass rounded-2xl p-4">
                <div className="flex flex-wrap items-center gap-2"><h2 className="text-sm font-semibold text-white">Edit slide {selected + 1}</h2><span className="ml-auto text-[10px] text-zinc-500">Perubahan tersimpan otomatis</span></div>
                <label className="mt-3 block text-xs text-zinc-400">Judul slide<input value={slide.title} onChange={(e) => updateSlide({ title: e.target.value })} className="input mt-1 text-sm" /></label>
                <div className="mt-3 grid gap-2 sm:grid-cols-4">
                  {SLIDE_LAYOUTS.map((layout) => <button key={layout.id} onClick={() => updateSlide({ layout: layout.id })} className={`rounded-xl border p-2 text-left ${slide.layout === layout.id ? 'border-violet-400/60 bg-violet-500/10' : 'border-white/10 bg-black/20'}`}><span className="block text-[11px] font-semibold text-zinc-100">{layout.title}</span><span className="mt-0.5 block text-[9px] leading-snug text-zinc-500">{layout.description}</span></button>)}
                </div>
                {(slide.layout === 'bullets' || slide.layout === 'two-column') && (
                  <div className={`mt-3 grid gap-3 ${slide.layout === 'two-column' ? 'sm:grid-cols-2' : ''}`}>
                    <label className="text-xs text-zinc-400">Poin kolom kiri<textarea value={(slide.bullets ?? []).join('\n')} onChange={(e) => updateSlide({ bullets: lines(e.target.value) })} rows={6} className="input mt-1 resize-none text-xs" /></label>
                    {slide.layout === 'two-column' && <label className="text-xs text-zinc-400">Poin kolom kanan<textarea value={(slide.bulletsRight ?? []).join('\n')} onChange={(e) => updateSlide({ bulletsRight: lines(e.target.value) })} rows={6} className="input mt-1 resize-none text-xs" /></label>}
                  </div>
                )}
                {slide.layout === 'kpi' && <label className="mt-3 block text-xs text-zinc-400">Kartu angka — format: Label | Nilai<textarea value={(slide.kpis ?? []).map((item) => `${item.label} | ${item.value}`).join('\n')} onChange={(e) => updateSlide({ kpis: lines(e.target.value).map((line) => { const [label, value] = line.split('|'); return { label: label?.trim() || 'Indikator', value: value?.trim() || '0' }; }) })} rows={6} className="input mt-1 resize-none text-xs" /></label>}
                {slide.layout === 'chart' && (
                  <div className="mt-3">
                    <label className="block text-xs text-zinc-400">Jenis grafik<select value={slide.chart?.type ?? 'bar'} onChange={(e) => updateSlide({ chart: { ...(slide.chart ?? { series: [] }), type: e.target.value as 'bar' | 'line' | 'pie' | 'area', title: slide.title } })} className="input mt-1 !w-auto text-xs"><option value="bar">Batang</option><option value="line">Garis</option><option value="pie">Lingkaran</option><option value="area">Area</option></select></label>
                    <label className="mt-3 block text-xs text-zinc-400">Data grafik — format: Label,Nilai<textarea value={(slide.chart?.series[0]?.labels ?? []).map((label, index) => `${label},${slide.chart?.series[0]?.values[index] ?? 0}`).join('\n')} onChange={(e) => { const rows = lines(e.target.value).map((line) => line.split(',')); updateSlide({ chart: { type: slide.chart?.type ?? 'bar', title: slide.title, series: [{ name: 'Nilai', labels: rows.map((row) => row[0]?.trim() || ''), values: rows.map((row) => Number(row[1]) || 0) }] } }); }} rows={6} className="input mt-1 resize-none text-xs font-mono" /></label>
                  </div>
                )}
                <label className="mt-3 block text-xs text-zinc-400">Catatan penyaji<textarea value={slide.notes ?? ''} onChange={(e) => updateSlide({ notes: e.target.value })} rows={3} className="input mt-1 resize-none text-xs" /></label>
              </section>

              <section className="glass rounded-2xl p-4">
                <div className="flex flex-wrap items-center gap-2"><h2 className="text-sm font-semibold text-white">Pratinjau seluruh slide</h2><div className="ml-auto flex gap-2"><button onClick={() => download(`${safeName(project.title)}.json`, JSON.stringify(project, null, 2), 'application/json')} className="btn btn-ghost !py-1.5 text-xs"><FileJson className="h-3.5 w-3.5" /> JSON</button><button onClick={() => importRef.current?.click()} className="btn btn-ghost !py-1.5 text-xs"><FileJson className="h-3.5 w-3.5" /> Impor JSON</button></div></div>
                <input ref={importRef} type="file" accept=".json,application/json" className="hidden" onChange={(e) => { void imporJson(e.target.files?.[0]); e.target.value = ''; }} />
                <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {preview.map(({ item, index, body }) => <button key={index} onClick={() => setSelected(index)} className={`aspect-video overflow-hidden rounded-xl border bg-gradient-to-br from-[#171329] to-[#0c1020] p-4 text-left ${selected === index ? 'border-violet-400/70' : 'border-white/10'}`}><div className="text-sm font-bold text-white">{item.title}</div><div className="mt-2 whitespace-pre-line text-[10px] leading-relaxed text-zinc-300">{body.split('\n').slice(1, 8).join('\n')}</div></button>)}
                </div>
              </section>
            </main>
          </div>
        </div>
      </div>

      {showBrief && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowBrief(false); }}>
          <div className="w-full max-w-2xl rounded-2xl border border-white/10 bg-[#101620] p-5 shadow-2xl">
            <div className="flex items-center gap-2"><Wand2 className="h-5 w-5 text-violet-300" /><h3 className="text-base font-semibold text-white">Rakit presentasi dari teks</h3><button onClick={() => setShowBrief(false)} className="ml-auto text-zinc-500 hover:text-white">Tutup</button></div>
            <p className="mt-2 text-xs leading-relaxed text-zinc-500">Baris pertama menjadi judul. Awali baris dengan “Slide 1:” atau “#” untuk memulai slide baru; baris berawalan tanda hubung menjadi poin.</p>
            <textarea value={brief} onChange={(e) => setBrief(e.target.value)} rows={12} className="input mt-3 resize-none text-sm" placeholder="Judul presentasi\n\nSlide 1: Latar belakang\n- Kondisi awal\n- Mengaksi penting\n\nSlide 2: Rencana\n- Tahap pertama\n- Tahap kedua" />
            {textAttachments.length > 0 && <p className="mt-2 text-[11px] text-cyan-200">{textAttachments.length} lampiran teks akan ikut digunakan sebagai bahan.</p>}
            {errors.length > 0 && <p className="mt-2 text-[11px] text-amber-200">{errors.join(' ')}</p>}
            <div className="mt-4 flex justify-end gap-2"><button onClick={() => setShowBrief(false)} className="btn btn-ghost !py-1.5 text-xs">Batal</button><button onClick={rakitDariTeks} disabled={!brief.trim() && !textAttachments.length} className="btn btn-primary !py-1.5 text-xs disabled:opacity-40"><Wand2 className="h-3.5 w-3.5" /> Rakit slide</button></div>
          </div>
        </div>
      )}
    </section>
  );
}
