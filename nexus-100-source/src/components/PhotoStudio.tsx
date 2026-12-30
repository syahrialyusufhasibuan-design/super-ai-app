'use client';

import { useEffect, useRef, useState } from 'react';
import { Download, FlipHorizontal2, FlipVertical2, ImagePlus, Redo2, RotateCcw, RotateCw, SlidersHorizontal, Undo2 } from 'lucide-react';
import { WorkspaceAttachmentDock, useWorkspaceAttachments, useWorkspaceAiAttachments } from '@/components/WorkspaceAttachments';
import { usePromptSeed } from '@/lib/hooks';
import { useStudioUndo } from '@/lib/studio-undo';
import { useStudioSendResult } from './SendToServiceBar';
import type { PromptSeed, Settings } from '@/lib/types';
import { DEFAULT_PHOTO_EDITS, PHOTO_PRESETS, applyPhotoPreset, canvasBlob, clampPhotoDimension, defaultPhotoEdits, nearestPhotoRatio, renderPhotoAsync, type PhotoEdits, type PhotoPresetId } from '@/lib/photo-editor';
import { download } from '@/lib/store';
import { genImageOne } from '@/lib/client';
import { promptDariLampiran } from '@/lib/attachment-prompt';

const safeName = (value: string) => (value || 'foto').replace(/\.[^.]+$/, '').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').slice(0, 80) || 'foto';

export default function PhotoStudio({ settings, seed, onSeedApplied }: { settings?: Settings; seed?: PromptSeed | null; onSeedApplied?: () => void }) {
  const { pushUndo } = useStudioUndo();
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [sourceName, setSourceName] = useState('');
  const [edits, setEdits] = useState<PhotoEdits>(DEFAULT_PHOTO_EDITS);
  const [past, setPast] = useState<PhotoEdits[]>([]);
  const [future, setFuture] = useState<PhotoEdits[]>([]);
  const editsRef = useRef(edits);
  const [lockRatio, setLockRatio] = useState(true);
  const [format, setFormat] = useState<'image/png' | 'image/jpeg'>('image/jpeg');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const loadingRef = useRef(false);
  const { attachments } = useWorkspaceAttachments();
  const { attachments: aiAttachments } = useWorkspaceAiAttachments();
  const images = attachments.filter((item) => item.dataUrl?.startsWith('data:image/'));
  const firstImage = images[0];
  const [repairing, setRepairing] = useState(false);
  const [repairResult, setRepairResult] = useState<string | null>(null);
  const [repairError, setRepairError] = useState('');
  const [repairNote, setRepairNote] = useState('');

  useStudioSendResult({
    studio: 'photo',
    title: sourceName || 'Studio Edit Foto',
    brief: sourceName,
    fileName: 'foto-edit.json',
    mime: 'application/json',
    content: repairResult
      ? JSON.stringify({ source: sourceName, aiResult: repairResult }, null, 2)
      : image
        ? JSON.stringify({ source: sourceName, format, width: edits.width, height: edits.height, edits }, null, 2)
        : '',
  });

  usePromptSeed(
    seed,
    (text) =>
      setError(
        `Permintaan dari Satu Studio: «${text}». Modul ini bekerja pada foto, bukan teks. Pilih foto lewat tombol Lampiran di atas, lalu atur putar, potong, ukuran, dan cahaya.`,
      ),
    onSeedApplied,
  );

  const muat = async (dataUrl: string, name: string) => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    setError('');
    try {
      const img = new Image();
      img.src = dataUrl;
      await img.decode();
      setImage(img);
      setSourceName(name);
      const next = defaultPhotoEdits(img);
      editsRef.current = next;
      setEdits(next);
      setPast([]);
      setFuture([]);
    } catch {
      setError('Gambar tidak dapat dibaca. Coba JPG, PNG, atau WebP.');
    } finally {
      loadingRef.current = false;
    }
  };

  const commitEdits = (value: PhotoEdits | ((old: PhotoEdits) => PhotoEdits)) => {
    const old = editsRef.current;
    const next = typeof value === 'function' ? value(old) : value;
    if (JSON.stringify(next) === JSON.stringify(old)) return;
    setPast((items) => [...items.slice(-29), old]);
    setFuture([]);
    editsRef.current = next;
    setEdits(next);
  };
  const undo = () => {
    if (!past.length) return;
    const previous = past[past.length - 1];
    setPast((items) => items.slice(0, -1));
    setFuture((items) => [editsRef.current, ...items]);
    editsRef.current = previous;
    setEdits(previous);
  };
  const redo = () => {
    if (!future.length) return;
    const next = future[0];
    setFuture((items) => items.slice(1));
    setPast((items) => [...items, editsRef.current]);
    editsRef.current = next;
    setEdits(next);
  };

  useEffect(() => {
    if (!image && images[0]?.dataUrl) void muat(images[0].dataUrl, images[0].path);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attachments]);

  // Pratinjau dirender bertahap; render lama dibatalkan saat pengaturan berubah agar tidak saling menimpa.
  useEffect(() => {
    if (!image || !canvasRef.current) return;
    const ctrl = new AbortController();
    renderPhotoAsync(canvasRef.current, image, edits, ctrl.signal).catch((e) => {
      if (!ctrl.signal.aborted) setError(e instanceof Error ? e.message : 'Gagal menampilkan pratinjau foto.');
    });
    return () => ctrl.abort();
  }, [image, edits]);

  const ubahUkuran = (key: 'width' | 'height', value: number) => {
    const next = clampPhotoDimension(value);
    if (!lockRatio || !image) return commitEdits((old) => ({ ...old, [key]: next }));
    const quarterTurn = Math.abs(edits.rotation % 180) === 90;
    const ratio = quarterTurn ? image.naturalHeight / Math.max(1, image.naturalWidth) : image.naturalWidth / Math.max(1, image.naturalHeight);
    commitEdits((old) => key === 'width' ? { ...old, width: next, height: Math.max(1, Math.round(next / ratio)) } : { ...old, height: next, width: Math.max(1, Math.round(next * ratio)) });
  };
  const putar = (delta: -90 | 90) => commitEdits((old) => ({ ...old, rotation: (old.rotation + delta + 360) % 360, width: old.height, height: old.width }));
  const reset = () => {
    if (!image) return;
    const previous = editsRef.current;
    commitEdits(defaultPhotoEdits(image));
    pushUndo('Reset foto dibatalkan', () => {
      editsRef.current = previous;
      setEdits(previous);
    });
  };
  const terapkanPreset = (preset: PhotoPresetId) => commitEdits(applyPhotoPreset(editsRef.current, preset));
  const ekspor = async () => {
    if (!canvasRef.current || !image) return;
    setBusy(true); setError('');
    try {
      const blob = await canvasBlob(canvasRef.current, format);
      download(`${safeName(sourceName)}-edit.${format === 'image/png' ? 'png' : 'jpg'}`, blob, format);
    } catch (e) { setError(`Foto gagal diekspor: ${(e as Error).message}`); }
    finally { setBusy(false); }
  };

  const perbaikiAI = async () => {
    if (!image || !settings) return;
    setRepairing(true);
    setRepairError('');
    setRepairResult(null);
    setRepairNote('');
    try {
      const mime = (image.src.startsWith('data:') ? image.src.slice(5).split(';')[0] : '') || 'image/jpeg';
      const attachment = { name: sourceName || 'foto.jpg', mime, dataUrl: image.src, text: '' };
      const attachments = [attachment, ...aiAttachments];
      const prompt = await promptDariLampiran(
        'Perbaiki dan tingkatkan kualitas foto ini: hapus kerusakan, kurangi blur, kurangi noise, tingkatkan ketajaman dan detail, perbaiki pencahayaan.',
        attachments,
        {
          mode: 'image',
          settings,
          instruksi: 'Baca gambar acuan dan buat prompt pembuatan gambar yang memperbaiki dan meningkatkan kualitas foto: hapus kerusakan, kurangi blur, kurangi noise, tingkatkan ketajaman dan detail, perbaiki pencahayaan. Jangan mengaku bisa menyalin gambar secara identik. Jangan menambah atau mengarang subjek, jenis kelamin, jumlah orang, atau objek yang tidak diminta.',
          onNote: setRepairNote,
        },
      );
      const res = await genImageOne(
        {
          prompt: prompt || 'foto yang diperbaiki dan ditingkatkan kualitasnya, tajam, jernih, detail tinggi',
          style: 'photo',
          ratio: nearestPhotoRatio(image.naturalWidth, image.naturalHeight),
        },
        settings,
      );
      setRepairResult(res.url);
      if (res.catatan) setRepairNote(res.catatan);
    } catch (e) {
      const err = e as Error & { retryAfterMs?: number };
      setRepairError(err.message || 'Gagal membuat ulang foto dengan AI.');
    } finally {
      setRepairing(false);
    }
  };

  return (
    <section className="flex h-full min-h-0 flex-col bg-[#090B10]">
      <div className="min-h-0 flex-1 overflow-y-auto p-4 md:p-5">
        <div className="mx-auto max-w-7xl">
          <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="flex items-center gap-2 text-xl font-bold text-white"><ImagePlus className="h-5 w-5 text-emerald-300" /> Studio Edit Foto</h1>
              <p className="mt-1 max-w-3xl text-sm text-zinc-400">Putar, balik, ubah ukuran, dan sesuaikan cahaya foto langsung di browser. File asal tidak berubah sampai Anda mengekspornya.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <select value={format} onChange={(e) => setFormat(e.target.value as 'image/png' | 'image/jpeg')} className="input !w-auto !py-1.5 text-xs"><option value="image/jpeg">JPG</option><option value="image/png">PNG</option></select>
              <button onClick={ekspor} disabled={!image || busy} className="btn btn-primary !py-1.5 text-xs disabled:opacity-40"><Download className="h-3.5 w-3.5" /> Unduh foto</button>
            </div>
          </header>
          {error && <p className="mb-3 rounded-xl bg-rose-500/10 p-2 text-xs text-rose-200">{error}</p>}

          {!image ? (
            <div className="rounded-3xl border border-dashed border-white/15 bg-[#0F141E] p-10 text-center">
              <div className="mx-auto max-w-sm rounded-xl border border-white/5 bg-black/20 p-2 text-left">
                <WorkspaceAttachmentDock embedded title="Lampiran foto" />
              </div>
              <ImagePlus className="mx-auto mt-6 h-12 w-12 text-emerald-300/70" />
              <h2 className="mt-4 text-lg font-semibold text-white">Pilih foto untuk mulai mengedit</h2>
              <p className="mx-auto mt-2 max-w-md text-sm text-zinc-500">Gunakan tombol Lampiran pada kartu ini untuk memilih file atau folder. Format JPG, PNG, dan WebP didukung.</p>
              {firstImage?.dataUrl && <button onClick={() => void muat(firstImage.dataUrl!, firstImage.path)} className="btn btn-primary mt-5 !py-2 text-xs">Gunakan {firstImage.path}</button>}
            </div>
          ) : (
            <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
              <aside className="space-y-4">
                <section className="glass rounded-2xl p-4">
                  <h2 className="text-sm font-semibold text-white">Sumber foto</h2>
                  <div className="mt-3 rounded-xl border border-white/5 bg-black/20 p-2">
                    <WorkspaceAttachmentDock embedded title="Lampiran foto" />
                  </div>
                </section>
                <section className="glass rounded-2xl p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="flex items-center gap-2 text-sm font-semibold text-white"><SlidersHorizontal className="h-4 w-4 text-emerald-300" /> Transformasi</h2>
                    <div className="flex gap-1">
                      <button onClick={undo} disabled={!past.length} className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 disabled:opacity-30" title="Undo"><Undo2 className="h-3.5 w-3.5" /></button>
                      <button onClick={redo} disabled={!future.length} className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 disabled:opacity-30" title="Redo"><Redo2 className="h-3.5 w-3.5" /></button>
                    </div>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <button onClick={() => putar(-90)} className="btn btn-ghost !py-1.5 text-xs"><RotateCcw className="h-3.5 w-3.5" /> Kiri</button>
                    <button onClick={() => putar(90)} className="btn btn-ghost !py-1.5 text-xs"><RotateCw className="h-3.5 w-3.5" /> Kanan</button>
                    <button onClick={() => commitEdits((old) => ({ ...old, flipH: !old.flipH }))} className={`btn !py-1.5 text-xs ${edits.flipH ? 'bg-emerald-500/20 text-emerald-100' : 'btn-ghost'}`}><FlipHorizontal2 className="h-3.5 w-3.5" /> Horizontal</button>
                    <button onClick={() => commitEdits((old) => ({ ...old, flipV: !old.flipV }))} className={`btn !py-1.5 text-xs ${edits.flipV ? 'bg-emerald-500/20 text-emerald-100' : 'btn-ghost'}`}><FlipVertical2 className="h-3.5 w-3.5" /> Vertikal</button>
                  </div>
                  <button onClick={reset} className="btn btn-ghost mt-2 w-full !py-1.5 text-xs"><RotateCcw className="h-3.5 w-3.5" /> Reset semua</button>
                </section>

                <section className="glass rounded-2xl p-4">
                  <h2 className="text-sm font-semibold text-white">Preset gaya</h2>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    {PHOTO_PRESETS.map((preset) => <button key={preset.id} onClick={() => terapkanPreset(preset.id)} className={`rounded-xl border px-2 py-2 text-[11px] ${edits.preset === preset.id ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-100' : 'border-white/10 bg-black/20 text-zinc-400'}`}>{preset.label}</button>)}
                  </div>
                </section>

                <section className="glass rounded-2xl p-4">
                  <h2 className="text-sm font-semibold text-white">Ukuran & cahaya</h2>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <label className="text-[11px] text-zinc-400">Lebar<input type="number" min={1} max={4000} value={edits.width} onChange={(e) => ubahUkuran('width', Number(e.target.value))} className="input mt-1 !py-1.5 text-xs" /></label>
                    <label className="text-[11px] text-zinc-400">Tinggi<input type="number" min={1} max={4000} value={edits.height} onChange={(e) => ubahUkuran('height', Number(e.target.value))} className="input mt-1 !py-1.5 text-xs" /></label>
                  </div>
                  <label className="mt-3 flex items-center gap-2 text-[11px] text-zinc-400"><input type="checkbox" checked={lockRatio} onChange={(e) => setLockRatio(e.target.checked)} className="accent-emerald-400" /> Pertahankan rasio</label>
                  <label className="mt-4 block text-[11px] text-zinc-400">Kecerahan {edits.brightness}%<input type="range" min={30} max={180} value={edits.brightness} onChange={(e) => commitEdits((old) => ({ ...old, brightness: Number(e.target.value) }))} className="mt-2 w-full accent-emerald-400" /></label>
                  <label className="mt-4 block text-[11px] text-zinc-400">Kontras {edits.contrast}%<input type="range" min={30} max={180} value={edits.contrast} onChange={(e) => commitEdits((old) => ({ ...old, contrast: Number(e.target.value) }))} className="mt-2 w-full accent-emerald-400" /></label>
                  <label className="mt-4 block text-[11px] text-zinc-400">Saturasi {edits.saturation}%<input type="range" min={0} max={200} value={edits.saturation} onChange={(e) => commitEdits((old) => ({ ...old, saturation: Number(e.target.value), preset: 'natural' }))} className="mt-2 w-full accent-emerald-400" /></label>
                  <label className="mt-4 flex items-center gap-2 text-[11px] text-zinc-400"><input type="checkbox" checked={edits.autoEnhance} onChange={(e) => commitEdits((old) => ({ ...old, autoEnhance: e.target.checked }))} className="accent-emerald-400" /> Perbaiki otomatis (cahaya & kontras)</label>
                  <label className="mt-4 block text-[11px] text-zinc-400">Ketajaman {edits.sharpen}%<input type="range" min={0} max={100} value={edits.sharpen} onChange={(e) => commitEdits((old) => ({ ...old, sharpen: Number(e.target.value) }))} className="mt-2 w-full accent-emerald-400" /></label>
                  <label className="mt-4 block text-[11px] text-zinc-400">Kurangi noise {edits.denoise}%<input type="range" min={0} max={100} value={edits.denoise} onChange={(e) => commitEdits((old) => ({ ...old, denoise: Number(e.target.value) }))} className="mt-2 w-full accent-emerald-400" /></label>
                </section>

                <section className="glass rounded-2xl p-4 text-[11px] leading-relaxed text-zinc-500">
                  <strong className="text-zinc-300">Sumber:</strong> {sourceName}<br />
                  Asli: {image.naturalWidth}×{image.naturalHeight} px<br />
                  Hasil: {edits.width}×{edits.height} px
                </section>
              </aside>

              <main className="min-w-0 space-y-4">
                <section className="glass rounded-2xl p-3">
                  <div className="mb-2 flex items-center justify-between"><h2 className="text-sm font-semibold text-white">Hasil edit</h2><span className="text-[10px] text-zinc-500">Pratinjau langsung</span></div>
                  <div className="flex min-h-[360px] items-center justify-center overflow-auto rounded-xl bg-[radial-gradient(circle_at_center,#1f2937_1px,transparent_1px)] bg-[length:18px_18px] p-3">
                    <canvas ref={canvasRef} className="h-auto w-auto max-h-[65vh] max-w-full rounded-lg bg-white object-contain shadow-xl" />
                  </div>
                </section>
                <section className="glass rounded-2xl p-3">
                  <h2 className="mb-2 text-sm font-semibold text-white">Foto asli</h2>
                  <img src={image.src} alt={sourceName} className="max-h-[40vh] w-full rounded-lg object-contain" />
                </section>

                <section className="glass rounded-2xl p-3">
                  <h2 className="mb-2 text-sm font-semibold text-white">Buat ulang dengan AI</h2>
                  <p className="mb-3 text-[11px] leading-relaxed text-zinc-500">
                    AI membuat gambar <strong className="text-zinc-300">baru</strong> yang terinspirasi dari foto asli. Ini bukan pemulihan asli: hasilnya bisa berbeda dari foto aslinya, misalnya wajah, teks, atau objek ikut berubah.
                  </p>
                  <button onClick={() => void perbaikiAI()} disabled={repairing || !settings} className="btn btn-primary !py-1.5 text-xs disabled:opacity-40">
                    {repairing ? <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/30 border-t-white" /> : null}
                    {repairing ? 'Membuat ulang…' : 'Buat ulang dengan AI'}
                  </button>
                  {repairNote && <p className="mt-2 text-[11px] text-cyan-200">{repairNote}</p>}
                  {repairError && <p className="mt-2 text-[11px] text-rose-200">{repairError}</p>}
                  {repairResult && (
                    <div className="mt-3">
                      <img src={repairResult} alt="Hasil buat ulang AI" className="max-h-[40vh] w-full rounded-lg object-contain" />
                      <a href={repairResult} download={`${safeName(sourceName)}-ai-baru.jpg`} className="btn btn-ghost mt-2 !py-1.5 text-xs"><Download className="h-3.5 w-3.5" /> Unduh hasil AI</a>
                    </div>
                  )}
                </section>
              </main>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
