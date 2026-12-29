'use client';
import { useEffect, useRef, useState } from 'react';
import { useWorkspaceAiAttachments, useWorkspaceAttachments, WorkspaceAttachmentDock } from '@/components/WorkspaceAttachments';
import { promptDariLampiran } from '@/lib/attachment-prompt';
import { Clapperboard, Download, Film, FlaskConical, Images, Loader2, Play, Square, Wand2 } from 'lucide-react';
import PixazoTestPanel from '@/components/PixazoTestPanel';
import { cloudTts, genStoryboard, genImageOne, genPixazoVideo } from '@/lib/client';
import { drawFrame, loadImage, renderReel, speak, stopSpeak, ttsSupported } from '@/lib/browser-ai';
import { seedOfProxy } from '@/lib/media';
import type { ReelScene } from '@/lib/browser-ai';
import { loadGallery } from '@/lib/gallery';
import { download } from '@/lib/store';
import { buildZip } from '@/lib/file-zip';
import { storyboardToCsv, storyboardToMarkdown, storyboardToSrt } from '@/lib/storyboard';
import { usePromptSeed } from '@/lib/hooks';
import { useStudioSendResult } from './SendToServiceBar';
import type { PromptSeed, Settings } from '@/lib/types';

interface Scene {
  index: number;
  prompt: string;
  narration: string;
  seconds: number;
  url: string;
  /** Salinan byte di memori perangkat (blob:). Selama ini <img> mengambil ulang URL proxy yang dibatasi kuota. */
  local?: string;
}

export default function VideoStudio({
  settings,
  onQuota,
  seed,
  onSeedApplied,
}: {
  settings: Settings;
  onQuota: (ms: number) => void;
  seed?: PromptSeed | null;
  onSeedApplied?: () => void;
}) {
  const { attachments } = useWorkspaceAttachments();
  const { attachments: lampiranAi, errors: galatLampiranAi } = useWorkspaceAiAttachments();
  const [prompt, setPrompt] = useState('');
  usePromptSeed(seed, (t) => setPrompt(t), onSeedApplied);
  const [ratio, setRatio] = useState('16:9');
  const [scenes, setScenes] = useState(4);
  const [per, setPer] = useState(4);
  const [penyusun, setPenyusun] = useState<'ai' | 'lokal'>('ai');
  const [story, setStory] = useState<{ title: string; list: Scene[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState('');
  const [progress, setProgress] = useState(0);
  const [recording, setRecording] = useState(false);
  const [clip, setClip] = useState('');
  const [error, setError] = useState('');
  const [catatan, setCatatan] = useState('');
  const [gerakAi, setGerakAi] = useState(false);
  const [showPixazoTest, setShowPixazoTest] = useState(false);

  useStudioSendResult({
    studio: 'video',
    title: story?.title || 'Studio Video',
    brief: prompt.slice(0, 4000),
    fileName: 'storyboard-video.json',
    mime: 'application/json',
    content: story ? JSON.stringify({ title: story.title, ratio, scenes: story.list }, null, 2) : '',
  });
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const abort = useRef<AbortController | null>(null);
  const preview = useRef<number | null>(null);

  // Ref cermin supaya pembersihan saat pindah tab bisa melepas blob yang masih dipegang state.
  const hidup = useRef<{ clip: string; list: Scene[] }>({ clip: '', list: [] });
  const urlLokal = useRef(new Set<string>());
  const mounted = useRef(true);
  hidup.current = { clip, list: story?.list ?? [] };

  const lacakLokal = (url: string) => {
    urlLokal.current.add(url);
    return url;
  };

  const lepasLokal = (url: string) => {
    urlLokal.current.delete(url);
    URL.revokeObjectURL(url);
  };

  useEffect(
    () => {
      mounted.current = true;
      const urls = urlLokal.current;
      return () => {
        mounted.current = false;
        abort.current?.abort();
        if (preview.current) clearInterval(preview.current);
        stopSpeak();
        if (hidup.current.clip) URL.revokeObjectURL(hidup.current.clip);
        urls.forEach((url) => URL.revokeObjectURL(url));
        urls.clear();
      };
    },
    [],
  );

  const size = () => (ratio === '9:16' ? { w: 720, h: 1280 } : ratio === '1:1' ? { w: 900, h: 900 } : { w: 1280, h: 720 });

  const gambarLampiranKeLokal = async (dataUrl: string): Promise<string> => {
    await loadImage(dataUrl);
    if (!mounted.current) throw new Error('Pembuatan storyboard dibatalkan.');
    const blob = await (await fetch(dataUrl)).blob();
    if (!mounted.current) throw new Error('Pembuatan storyboard dibatalkan.');
    const local = lacakLokal(URL.createObjectURL(blob));
    try {
      await loadImage(local);
      return local;
    } catch (e) {
      lepasLokal(local);
      throw e;
    }
  };

  const build = async () => {
    const gambarLampiran = attachments.filter((item) => item.dataUrl?.startsWith('data:image/'));
    if (!prompt.trim() && !lampiranAi.length && !gambarLampiran.length) return setError('Tulis ide video atau pilih lampiran dulu.');
    const ctrl = new AbortController();
    abort.current = ctrl;
    const catatanLampiran: string[] = galatLampiranAi.map((pesan) => `Lampiran AI dilewati: ${pesan}`);
    setBusy(true);
    setError('');
    setCatatan(catatanLampiran.join('\n'));
    setStory((prev) => {
      // Storyboard baru berarti keyframe lama tidak dipakai lagi — blob-nya dilepas.
      prev?.list.forEach((s) => s.local && lepasLokal(s.local));
      return null;
    });
    setClip((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return '';
    });
    setPhase(lampiranAi.length ? 'Membaca lampiran untuk konteks storyboard…' : penyusun === 'lokal' ? 'Merakit storyboard lokal (nol kuota)…' : 'Menyusun storyboard dengan AI…');
    let list: Scene[] = [];
    try {
      const promptSiap = await promptDariLampiran(prompt, lampiranAi, {
        mode: 'video',
        settings,
        signal: ctrl.signal,
        instruksi: 'Satukan ide pengguna dengan dokumen dan gambar lampiran menjadi prompt storyboard video yang konkret. Pertahankan nama, angka, gaya, dan urutan yang relevan; jangan mengarang fakta yang tidak ada.',
        onNote: (pesan) => {
          catatanLampiran.push(pesan);
          if (mounted.current) setCatatan(catatanLampiran.join('\n'));
        },
      });
      if (ctrl.signal.aborted || !mounted.current) return;
      setPhase(penyusun === 'lokal' ? 'Merakit storyboard lokal (nol kuota)…' : 'Menyusun storyboard dengan AI…');
      const res = await genStoryboard({ prompt: promptSiap, ratio, scenes, secondsPerScene: per, penyusun }, settings);
      if (ctrl.signal.aborted || !mounted.current) return;

      const gambarDipakai = gambarLampiran.slice(0, res.scenes.length);
      const lokalPerGambar = new Map<string, string | null>();
      for (const item of gambarDipakai) {
        const dataUrl = item.dataUrl!;
        if (lokalPerGambar.has(dataUrl)) continue;
        try {
          lokalPerGambar.set(dataUrl, await gambarLampiranKeLokal(dataUrl));
        } catch (e) {
          lokalPerGambar.set(dataUrl, null);
          catatanLampiran.push(`Gambar ${item.path} gagal dipakai sebagai keyframe: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
      if (gambarDipakai.length) {
        const berhasil = new Set(gambarDipakai.map((item) => item.dataUrl).filter((dataUrl) => dataUrl && lokalPerGambar.get(dataUrl))).size;
        catatanLampiran.push(`${berhasil} dari ${gambarDipakai.length} gambar lampiran berhasil dipakai sebagai keyframe lokal${res.scenes.length > gambarDipakai.length ? '; gambar yang berhasil diulang sesuai urutan adegan' : ''}.`);
      }
      if (gambarLampiran.length > gambarDipakai.length) {
        catatanLampiran.push(`${gambarLampiran.length - gambarDipakai.length} gambar lampiran tidak dipakai karena jumlah adegan lebih sedikit.`);
      }

      list = res.scenes.map((scene, i) => {
        const dataUrl = gambarDipakai.length ? gambarDipakai[i % gambarDipakai.length].dataUrl : undefined;
        return { ...scene, local: dataUrl ? lokalPerGambar.get(dataUrl) || undefined : undefined };
      });
      setStory({ title: res.title, list });
      setCatatan([...catatanLampiran, res.catatan].filter(Boolean).join('\n'));
      setPhase('');
    } catch (e) {
      if (!ctrl.signal.aborted && mounted.current) {
        const err = e as Error & { retryAfterMs?: number };
        if (err.retryAfterMs) onQuota(err.retryAfterMs);
        setError(err.message);
        setPhase('');
      }
    } finally {
      setBusy(false);
      if (abort.current === ctrl) abort.current = null;
    }
    // Dimuat berurutan: panggilan paralel membuat antrean 45 detik jebol dan keyframe ada yang gagal.
    if (list.length && mounted.current) {
      if (list.every((s) => s.local)) {
        setProgress(1);
        setPhase(`Semua ${list.length} keyframe siap dan tersimpan di perangkat.`);
      } else {
        await warmList(list);
      }
    }
  };

  /**
   * Unduh keyframe sekali lalu pegang byte-nya di memori perangkat. Tanpa ini, <img> dan render
   * mengambil ulang URL proxy yang dibatasi kuota ±1 gambar/45 detik — thumbnail bisa rusak
   * walaupun saat diantre gambarnya berhasil dimuat.
   */
  const simpanLokal = async (url: string, signal?: AbortSignal): Promise<string> => {
    const res = await fetch(url, { signal });
    if (!res.ok) throw new Error(`Keyframe membalas HTTP ${res.status}.`);
    const blob = await res.blob();
    if (blob.size < 1024 || !/^image\//i.test(blob.type)) {
      throw new Error(`Balasan keyframe bukan gambar (${blob.size} B, ${blob.type || 'tanpa tipe konten'}).`);
    }
    if (!mounted.current) throw new Error('Pemuatan keyframe dibatalkan.');
    const objek = lacakLokal(URL.createObjectURL(blob));
    try {
      await loadImage(objek);
    } catch (e) {
      lepasLokal(objek);
      throw e;
    }
    return objek;
  };

  /**
   * Keyframe diantrekan lewat POST (server yang menahan kuota ±45 detik dan menyimpan hasilnya),
   * bukan lewat <img> yang menggantung sampai koneksi browsernya putus.
   */
  const warmList = async (list: Scene[]) => {
    const ctrl = new AbortController();
    abort.current = ctrl;
    setBusy(true);
    setError('');
    const next = list.map((s) => ({ ...s }));
    const total = next.length;
    const riuh: string[] = [];
    for (let i = 0; i < total; i++) {
      if (ctrl.signal.aborted) break;
      const sudah = Boolean(next[i].local);
      setProgress(total ? next.filter((s) => s.local).length / total : 0);
      if (sudah) continue;
      setPhase(`Mengantre keyframe ${i + 1}/${total}…`);
      const seed = seedOfProxy(next[i].url);
      let attempt = 0;
      for (;;) {
        try {
          const res = await genImageOne({ prompt: next[i].prompt, style: 'none', ratio, seed }, settings);
          const lama = next[i].local;
          if (lama) lepasLokal(lama);
          next[i] = { ...next[i], url: res.url, local: await simpanLokal(res.url, ctrl.signal) };
          break;
        } catch (e) {
          if (ctrl.signal.aborted) break;
          const err = e as Error & { retryAfterMs?: number };
          const wait = Math.min(err.retryAfterMs ?? 0, 90_000);
          if (wait && attempt < 2) {
            attempt += 1;
            setPhase(`Kuota gambar penuh: menunggu ${Math.round(wait / 1000)} detik, coba ulang keyframe ${i + 1}.`);
            await new Promise((r) => setTimeout(r, wait + 500));
            continue;
          }
          if (err.retryAfterMs) onQuota(err.retryAfterMs);
          riuh.push(`Adegan ${i + 1}: ${err.message}`);
          break;
        }
      }
      setStory((prev) => (prev ? { ...prev, list: next.map((s) => ({ ...s })) } : prev));
    }
    const siap = next.filter((s) => s.local).length;
    setProgress(total ? siap / total : 0);
    setPhase(
      siap === total
        ? `Semua ${total} keyframe siap dan tersimpan di perangkat.`
        : `${siap} dari ${total} keyframe siap — sisanya belum termuat, tekan "Muat keyframe" lagi.`,
    );
    if (riuh.length) setError(riuh.join(' · '));
    setBusy(false);
    abort.current = null;
  };

  const warm = () => (story ? warmList(story.list) : Promise.resolve());

  const useGallery = async () => {
    if (!story) return;
    const g = loadGallery();
    if (!g.length) return setError('Galeri masih kosong. Buat beberapa gambar di Studio Gambar dulu.');
    setBusy(true);
    setError('');
    const next: Scene[] = [];
    const riuh: string[] = [];
    for (let i = 0; i < story.list.length; i++) {
      const asal = story.list[i];
      const url = g[i % g.length].url;
      if (asal.local) lepasLokal(asal.local);
      try {
        next.push({ ...asal, url, local: await simpanLokal(url) });
      } catch (e) {
        next.push({ ...asal, url });
        riuh.push(`Adegan ${i + 1}: ${e instanceof Error ? e.message : 'gagal diambil dari galeri'}`);
      }
      setStory((prev) => (prev ? { ...prev, list: next.map((s) => ({ ...s })) } : prev));
    }
    const siap = next.filter((s) => s.local).length;
    setPhase(
      siap === next.length
        ? `${siap} keyframe diambil dari galeri perangkat — tanpa antrean kuota.`
        : `${siap} dari ${next.length} keyframe berhasil diambil dari galeri; sisanya perlu jaringan.`,
    );
    if (riuh.length) setError(riuh.join(' · '));
    setBusy(false);
  };

  const drawPreview = async () => {
    if (!story) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const { w, h } = size();
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const scenes: ReelScene[] = [];
    const imgs: HTMLImageElement[] = [];
    for (const s of story.list) {
      try {
        const sumber = s.local || s.url;
        imgs.push(await loadImage(sumber));
        scenes.push({ url: sumber, caption: s.narration, seconds: s.seconds });
      } catch {
        /* keyframe belum tersimpan lokal, dilewati dan dilaporkan lewat progres */
      }
    }
    if (!imgs.length) throw new Error('Keyframe belum termuat. Tekan Muat keyframe atau Dari galeri lebih dulu.');
    const durations = scenes.map((s) => Math.max(1.6, s.seconds));
    const total = durations.reduce((a, b) => a + b, 0);
    const fade = Math.min(0.5, total / 4);
    const storyTitle = story.title;
    drawFrame(ctx, imgs, scenes, durations, 0, fade, storyTitle);
    if (preview.current) clearInterval(preview.current);
    const t0 = performance.now();
    // setInterval, bukan requestAnimationFrame: pratinjau tetap jalan saat tab di latar belakang.
    preview.current = window.setInterval(() => {
      drawFrame(ctx, imgs, scenes, durations, ((performance.now() - t0) / 1000) % total, fade, storyTitle);
    }, 66);
  };

  const playPreview = async () => {
    setError('');
    try {
      if (ttsSupported()) speak(story?.list.map((s) => s.narration).join(' ') ?? '', { lang: 'id-ID' });
      await drawPreview();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Pratinjau gagal — muat keyframe lebih dulu.');
    }
  };

  const stopPreview = () => {
    if (preview.current) clearInterval(preview.current);
    preview.current = null;
    stopSpeak();
  };

  const record = async () => {
    if (!story) return;
    stopPreview();
    setRecording(true);
    setError('');
    setProgress(0);
    const ctrl = new AbortController();
    abort.current = ctrl;
    try {
      setPhase('Menyiapkan keyframe di memori…');
      const siap: Scene[] = [];
      const lewat: number[] = [];
      for (let i = 0; i < story.list.length; i++) {
        const s = story.list[i];
        try {
          await loadImage(s.local || s.url);
          siap.push(s);
        } catch {
          lewat.push(i + 1);
        }
      }
      if (!siap.length) throw new Error('Belum ada keyframe yang bisa dimuat. Tekan "Muat keyframe" atau ambil dari galeri lebih dulu.');

      // Pixazo image-to-video: gerak nyata berbasis keyframe pertama. Gagal → jatuh ke animatik lokal.
      if (gerakAi) {
        try {
          setPhase('Membuat video bergerak dengan Pixazo AI…');
          const blobKeDataUrl = async (url: string) => {
            const res = await fetch(url, { signal: ctrl.signal });
            if (!res.ok) throw new Error(`Keyframe membalas HTTP ${res.status}.`);
            const blob = await res.blob();
            return await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(String(reader.result || ''));
              reader.onerror = () => reject(new Error('Gagal membaca keyframe.'));
              reader.readAsDataURL(blob);
            });
          };
          const dataUrl = await blobKeDataUrl(siap[0].local || siap[0].url);
          const hasil = await genPixazoVideo(
            { image: dataUrl, prompt: siap[0].prompt || siap[0].narration, duration: 4 },
            settings,
            ctrl.signal,
          );
          setClip((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return hasil.url;
          });
          setProgress(1);
          setPhase('Video Pixazo selesai. Gunakan "Simpan klip" untuk mengunduh.');
          setRecording(false);
          abort.current = null;
          return;
        } catch (e) {
          if (ctrl.signal.aborted) throw e;
          const err = e as Error & { retryAfterMs?: number };
          if (err.retryAfterMs) onQuota(err.retryAfterMs);
          setError(`Pixazo gagal: ${err.message}. Beralih ke animatik lokal.`);
        }
      }

      let audioUrl: string | undefined;
      const narration = siap.map((s) => s.narration).join(' ');
      if (narration) {
        try {
          setPhase('Membuat trek narasi…');
          audioUrl = (await cloudTts(narration, 'Kore', settings)).audio;
        } catch {
          setPhase('Narasi cloud tak tersedia — klip direkam tanpa suara (subtitle tetap ada).');
        }
      }
      setPhase('Merekam klip di browser…');
      const blob = await renderReel({
        scenes: siap.map((s) => ({ url: s.local || s.url, caption: s.narration, seconds: s.seconds })),
        width: size().w,
        height: size().h,
        audioUrl,
        title: story.title,
        onProgress: setProgress,
        signal: ctrl.signal,
      });
      const url = URL.createObjectURL(blob);
      // Blob klip lama dibuang supaya render berulang tidak menumpuk di memori.
      setClip((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return url;
      });
      const secs = siap.reduce((a, s) => a + Math.max(1.6, s.seconds), 0);
      setPhase(
        `Klip ±${Math.round(secs)} detik · ${siap.length} adegan · ${Math.round(blob.size / 1024)} KB selesai dirender. Tekan "Simpan klip" untuk mengunduh.` +
          (lewat.length ? ` Adegan ${lewat.join(', ')} dilewati karena keyframe-nya belum termuat.` : ''),
      );
    } catch (e) {
      if (!ctrl.signal.aborted) setError(e instanceof Error ? e.message : 'Rekaman gagal');
      setPhase('');
    } finally {
      setRecording(false);
      abort.current = null;
    }
  };

  const storyboardScenes = () => story?.list.map((s) => ({
    index: s.index,
    prompt: s.prompt,
    narration: s.narration,
    seconds: s.seconds,
  })) ?? [];

  const storyboardName = () =>
    (story?.title || 'storyboard').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'storyboard';

  const exportStoryboard = (kind: 'json' | 'md' | 'srt' | 'csv') => {
    if (!story) return;
    const name = storyboardName();
    const list = storyboardScenes();
    if (kind === 'json') {
      download(`${name}.json`, JSON.stringify({ v: 1, title: story.title, ratio, scenes: list }, null, 2), 'application/json');
    } else if (kind === 'md') {
      download(`${name}.md`, storyboardToMarkdown(story.title, ratio, list), 'text/markdown');
    } else if (kind === 'srt') {
      download(`${name}.srt`, storyboardToSrt(list), 'application/x-subrip');
    } else {
      download(`${name}.csv`, storyboardToCsv(list), 'text/csv');
    }
  };

  const exportStoryboardZip = async () => {
    if (!story || busy) return;
    setBusy(true);
    setError('');
    const name = storyboardName();
    const list = storyboardScenes();
    const files: { path: string; data: Uint8Array }[] = [];
    let skipped = 0;
    for (const scene of story.list) {
      if (!scene.local) { skipped++; continue; }
      try {
        const res = await fetch(scene.local);
        if (!res.ok) throw new Error(String(res.status));
        const blob = await res.blob();
        const ext = blob.type.includes('png') ? 'png' : blob.type.includes('webp') ? 'webp' : 'jpg';
        files.push({ path: `keyframe/adegan-${String(scene.index).padStart(2, '0')}.${ext}`, data: new Uint8Array(await blob.arrayBuffer()) });
      } catch {
        skipped++;
      }
    }
    const encoder = new TextEncoder();
    const project = { v: 1, title: story.title, ratio, scenes: story.list.map((s) => ({
      ...list.find((item) => item.index === s.index),
      keyframe: files.find((f) => f.path.includes(`adegan-${String(s.index).padStart(2, '0')}.`))?.path ?? null,
    })) };
    const entries = [
      { path: 'proyek.json', data: encoder.encode(JSON.stringify(project, null, 2)) },
      { path: 'storyboard.md', data: encoder.encode(storyboardToMarkdown(story.title, ratio, list)) },
      { path: 'storyboard.srt', data: encoder.encode(storyboardToSrt(list)) },
      { path: 'storyboard.csv', data: encoder.encode(storyboardToCsv(list)) },
      ...files,
    ];
    try {
      const bytes = await buildZip(entries);
      download(`${name}.zip`, new Blob([bytes as unknown as BlobPart], { type: 'application/zip' }));
      if (skipped) setError(`${skipped} keyframe belum tersimpan di perangkat sehingga tidak dimasukkan ke ZIP.`);
    } catch {
      setError('ZIP gagal dibuat. Unduh dokumen storyboard satu per satu.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="h-full overflow-y-auto p-5">
      <WorkspaceAttachmentDock inline title="Lampiran Studio Video" />
      <header className="mb-4">
        <h2 className="flex items-center gap-2 text-xl font-bold text-white">
          <Clapperboard className="h-5 w-5 text-cyan-400" /> Studio Video
        </h2>
        <p className="text-sm text-zinc-400">AI menyusun storyboard, membuat keyframe, lalu browser merender klip bergerak + subtitle. Tanpa API key.</p>
        {catatan && <p className="mt-1 whitespace-pre-line text-xs text-amber-300">{catatan}</p>}
      </header>

      <div className="glass rounded-2xl p-4">
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          rows={2}
          placeholder="Contoh: video promosi 20 detik tentang layanan digital Dinas Sosial, gaya sinematik hangat"
          className="input resize-none"
        />
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <label className="text-xs text-zinc-400">
            Rasio
            <select value={ratio} onChange={(e) => setRatio(e.target.value)} className="input mt-1">
              <option value="16:9">Lanskap 16:9</option>
              <option value="9:16">Vertikal 9:16</option>
              <option value="1:1">Persegi 1:1</option>
            </select>
          </label>
          <label className="text-xs text-zinc-400">
            Adegan: {scenes}
            <input type="range" min={3} max={16} value={scenes} onChange={(e) => setScenes(Number(e.target.value))} className="mt-3 w-full accent-cyan-400" />
          </label>
          <label className="text-xs text-zinc-400">
            Detik/adegan: {per}
            <input type="range" min={2} max={8} value={per} onChange={(e) => setPer(Number(e.target.value))} className="mt-3 w-full accent-cyan-400" />
          </label>
          <label className="text-xs text-zinc-400">
            Penyusun storyboard
            <select value={penyusun} onChange={(e) => setPenyusun(e.target.value === 'lokal' ? 'lokal' : 'ai')} className="input mt-1">
              <option value="ai">AI (butuh kuota teks)</option>
              <option value="lokal">Rakit lokal (nol kuota)</option>
            </select>
          </label>
          <div className="flex items-end">
            <button onClick={build} disabled={busy || recording} className="btn btn-primary w-full disabled:opacity-50">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />} Buat storyboard
            </button>
          </div>
        </div>
        {phase && (
          <div className="mt-3">
            <p className="text-sm text-cyan-200">
              {phase} {progress > 0 ? `(${Math.round(progress * 100)}%)` : ''}
            </p>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div className="h-full bg-cyan-400 transition-all" style={{ width: `${Math.round(progress * 100)}%` }} />
            </div>
          </div>
        )}
        {error && <p className="mt-3 text-sm text-amber-300">{error}</p>}
        <div className="mt-3 border-t border-white/10 pt-2">
          <button onClick={() => setShowPixazoTest((v) => !v)} className="btn btn-ghost !py-1.5 text-[11px] text-amber-200">
            <FlaskConical className="h-3.5 w-3.5" /> {showPixazoTest ? 'Tutup panel uji sementara Pixazo' : 'Uji sementara Pixazo (kunci asli & fallback)'}
          </button>
          {showPixazoTest && <PixazoTestPanel settings={settings} onQuota={onQuota} />}
        </div>
      </div>

      {story && (
        <div className="mt-5 grid gap-4 lg:grid-cols-[1.05fr_0.95fr]">
          <div className="glass rounded-2xl p-3">
            <div className="mb-2 flex flex-wrap gap-2">
              {story.list.some((s) => !s.local) && (
                <button onClick={warm} disabled={busy || recording} className="btn btn-primary !py-1.5 text-xs disabled:opacity-50">
                  <Images className="h-3.5 w-3.5" /> {story.list.some((s) => s.local) ? 'Muat keyframe yang tersisa' : 'Muat keyframe'}
                </button>
              )}
              <button onClick={useGallery} className="btn btn-ghost !py-1.5 text-xs" title="Hemat kuota: pakai gambar yang sudah ada di galeri">
                <Images className="h-3.5 w-3.5" /> Dari galeri
              </button>
              <div className="flex flex-wrap gap-1 rounded-lg border border-white/10 bg-black/20 p-1" aria-label="Ekspor storyboard">
                {(['json', 'md', 'srt', 'csv'] as const).map((kind) => (
                  <button key={kind} onClick={() => exportStoryboard(kind)} className="rounded px-2 py-1 text-[11px] text-zinc-300 hover:bg-white/10" title={`Unduh storyboard .${kind}`}>
                    {kind.toUpperCase()}
                  </button>
                ))}
                <button onClick={exportStoryboardZip} disabled={busy || recording} className="rounded px-2 py-1 text-[11px] text-cyan-200 hover:bg-white/10 disabled:opacity-40" title="ZIP berisi proyek, dokumen, dan keyframe lokal">
                  {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : 'ZIP'}
                </button>
              </div>
              <button onClick={playPreview} className="btn btn-ghost !py-1.5 text-xs">
                <Play className="h-3.5 w-3.5" /> Pratinjau
              </button>
              <button onClick={stopPreview} className="btn btn-ghost !py-1.5 text-xs">
                <Square className="h-3.5 w-3.5" /> Stop
              </button>
              <label className="flex items-center gap-2 rounded-lg border border-white/10 bg-black/20 px-2 py-1.5 text-xs text-zinc-300">
                <input type="checkbox" checked={gerakAi} onChange={(e) => setGerakAi(e.target.checked)} className="accent-cyan-400" />
                Gerak AI (Pixazo, eksperimental)
              </label>
              {recording ? (
                <button onClick={() => abort.current?.abort()} className="btn bg-rose-600 !py-1.5 text-xs text-white">
                  <Square className="h-3.5 w-3.5" /> Batal
                </button>
              ) : (
                <button onClick={record} disabled={busy} className="btn btn-primary !py-1.5 text-xs disabled:opacity-50">
                  <Film className="h-3.5 w-3.5" /> Render klip
                </button>
              )}
              {clip && (
                <a href={clip} download="superai-reel.webm" className="btn btn-primary !py-1.5 text-xs">
                  <Download className="h-3.5 w-3.5" /> Simpan klip
                </a>
              )}
            </div>
            <canvas ref={canvasRef} className="w-full rounded-xl border border-white/10 bg-black" />
            {clip && <video src={clip} controls className="mt-3 w-full rounded-xl border border-white/10" />}
          </div>

          <ol className="space-y-2">
            <li className="text-sm font-semibold text-white">{story.title}</li>
            {story.list.map((s, i) => (
              <li key={s.index} className="rise flex gap-3 rounded-xl border border-white/10 bg-black/30 p-2">
                {s.local ? (
                  <img src={s.local} alt={`Keyframe adegan ${i + 1}`} className="h-20 w-28 shrink-0 rounded-lg bg-white/5 object-cover" />
                ) : (
                  <div
                    className="flex h-20 w-28 shrink-0 flex-col items-center justify-center gap-1 rounded-lg bg-white/5 text-center text-[9px] text-zinc-500"
                    title={busy ? 'Keyframe masih di antrean penyedia' : 'Keyframe belum tersimpan di perangkat — tekan Muat keyframe'}
                  >
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Images className="h-4 w-4" />}
                    belum termuat
                  </div>
                )}
                <div className="min-w-0 text-xs">
                  <div className="font-medium text-zinc-200">
                    Adegan {i + 1} · {s.seconds}s
                  </div>
                  <p className="mt-0.5 text-zinc-400">{s.narration || '—'}</p>
                  <p className="mt-1 line-clamp-2 text-[10px] text-zinc-600">{s.prompt}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}
