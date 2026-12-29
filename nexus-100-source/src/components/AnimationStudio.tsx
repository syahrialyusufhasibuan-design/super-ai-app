'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Clapperboard, Download, FileJson, Film, Images, Loader2, Pause, Play, Plus, RefreshCw, Sparkles, Trash2, Users, Wand2 } from 'lucide-react';
import { useWorkspaceAiAttachments, useWorkspaceAttachments, WorkspaceAttachmentDock } from '@/components/WorkspaceAttachments';
import AttachmentUseButton from '@/components/AttachmentUseButton';
import { promptDariLampiran } from '@/lib/attachment-prompt';
import { genImageOne, postJson } from '@/lib/client';
import { drawFrame, loadImage, renderReel, speak, stopSpeak, ttsSupported, type ReelScene } from '@/lib/browser-ai';
import { usePromptSeed } from '@/lib/hooks';
import { useStudioUndo } from '@/lib/studio-undo';
import { useStudioSendResult } from './SendToServiceBar';
import type { PromptSeed, Settings } from '@/lib/types';
import {
  ANIMATION_GENRES,
  animationToHtml,
  animationToMarkdown,
  cleanAnimationProject,
  genreInfo,
  loadAnimationProject,
  saveAnimationProject,
  type AnimationGenre,
  type AnimationProject,
  type AnimationRatio,
  type AnimationScene,
} from '@/lib/animation';
import { buildZip } from '@/lib/file-zip';
import { formatBytes } from '@/lib/storage-meter';
import { summarizeLocalImages } from '@/lib/image-reference';
import { createAnimationKeyframe, createAnimationKeyframes } from '@/lib/animation-frames';
import ProductionMode, { useProductionState } from './ProductionMode';
import {
  animationAssetChecks,
  animationConcept,
  hashProduction,
  productionManifestJson,
  productionManifestMarkdown,
  recordExport,
  recordTrial,
  runMediaTrial,
} from '@/lib/production';

const sizeFor = (ratio: AnimationRatio) => ratio === '9:16' ? { width: 540, height: 960 } : ratio === '1:1' ? { width: 720, height: 720 } : { width: 960, height: 540 };
const fileSafe = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'animasi';

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Gambar gagal dibaca untuk ekspor HTML.'));
    reader.readAsDataURL(blob);
  });
}

export default function AnimationStudio({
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
  const [prompt, setPrompt] = useState('');
  usePromptSeed(seed, setPrompt, onSeedApplied);
  const { attachments } = useWorkspaceAttachments();
  const { attachments: lampiranAi, errors: galatLampiran } = useWorkspaceAiAttachments();
  const [genre, setGenre] = useState<AnimationGenre>('animasi');
  const [ratio, setRatio] = useState<AnimationRatio>('16:9');
  const [sceneCount, setSceneCount] = useState(6);
  const [seconds, setSeconds] = useState(4);
  const [characterBrief, setCharacterBrief] = useState('Raka | tokoh utama | anak laki-laki, jaket merah, rambut hitam\nNaya | tokoh pendamping | anak perempuan, kacamata, baju kuning');
  const [style, setStyle] = useState('');
  const [penyusun, setPenyusun] = useState<'ai' | 'lokal'>('lokal');
  const [project, setProject] = useState<AnimationProject | null>(null);
  const [keyframes, setKeyframes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [sceneBusy, setSceneBusy] = useState('');
  const [phase, setPhase] = useState('');
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [clip, setClip] = useState('');
  const [trialBusy, setTrialBusy] = useState(false);
  const [produksi, setProduksi] = useProductionState('animation');

  const sourceSig = useMemo(
    () =>
      project
        ? hashProduction(
            JSON.stringify({
              title: project.title, logline: project.logline, genre: project.genre, ratio: project.ratio, style: project.style,
              characters: project.characters,
              scenes: project.scenes.map((scene) => ({
                id: scene.id, beat: scene.beat, characterIds: scene.characterIds, action: scene.action,
                camera: scene.camera, dialogue: scene.dialogue, narration: scene.narration, seconds: scene.seconds, prompt: scene.prompt,
              })),
            }),
          )
        : '',
    [project],
  );
  const defaultConcept = useMemo(() => (project ? animationConcept(project, prompt) : null), [project, prompt]);
  const assetChecks = useMemo(() => (project ? animationAssetChecks(project, keyframes) : []), [project, keyframes]);

  useStudioSendResult({
    studio: 'animation',
    title: project?.title || 'Studio Animasi',
    brief: prompt.slice(0, 4000),
    fileName: `${fileSafe(project?.title || 'animasi')}.md`,
    mime: 'text/markdown',
    content: project ? animationToMarkdown(project) : '',
  });

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const abort = useRef<AbortController | null>(null);
  const previewTimer = useRef<number | null>(null);
  const localUrls = useRef(new Set<string>());
  const clipRef = useRef('');
  const mounted = useRef(true);
  clipRef.current = clip;

  useEffect(() => {
    mounted.current = true;
    const saved = loadAnimationProject();
    if (saved) {
      setProject(saved);
      setPrompt(saved.logline);
      setGenre(saved.genre);
      setRatio(saved.ratio);
      setStyle(saved.style);
      setCharacterBrief(saved.characters.map((c) => `${c.name} | ${c.role} | ${c.appearance}`).join('\n'));
      setKeyframes(createAnimationKeyframes(saved));
      setNote('Keyframe demo lokal dibuat ulang dari storyboard. Tekan "Keyframe AI" bila ingin menggantinya dengan gambar mesin.');
    }
    const urls = localUrls.current;
    return () => {
      mounted.current = false;
      abort.current?.abort();
      if (previewTimer.current) clearInterval(previewTimer.current);
      stopSpeak();
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
      if (clipRef.current) URL.revokeObjectURL(clipRef.current);
    };
  }, []);

  useEffect(() => {
    if (project) {
      try {
        saveAnimationProject(project);
      } catch (e) {
        setNote((old) => `${old}\nProyek terlalu besar untuk disimpan di localStorage: ${(e as Error).message}`.trim());
      }
    }
  }, [project]);

  const stopPreview = () => {
    if (previewTimer.current) clearInterval(previewTimer.current);
    previewTimer.current = null;
    stopSpeak();
  };

  const terapkanProyek = (
    result: { project: AnimationProject; penyusun: 'ai' | 'lokal'; catatan: string },
    signal: AbortSignal,
  ) => {
    if (signal.aborted || !mounted.current) return;
    const cleaned = cleanAnimationProject(result.project);
    if (!cleaned.project) throw new Error(cleaned.problems.join(' '));
    const images = attachments.filter((item) => item.dataUrl?.startsWith('data:image/'));
    const demo = createAnimationKeyframes(cleaned.project);
    const next: Record<string, string> = { ...demo };
    cleaned.project.scenes.forEach((scene, i) => {
      const image = images[i % Math.max(1, images.length)]?.dataUrl;
      if (image) next[scene.id] = image;
    });
    localUrls.current.forEach((url) => URL.revokeObjectURL(url));
    localUrls.current.clear();
    setKeyframes(next);
    setProject(cleaned.project);
    setNote([
      result.catatan,
      images.length ? `${Math.min(images.length, cleaned.project.scenes.length)} gambar lampiran dipakai sebagai keyframe awal.` : '',
      `${cleaned.project.scenes.length - Math.min(images.length, cleaned.project.scenes.length)} keyframe demo lokal dibuat otomatis — pratinjau dan WebM langsung bisa dipakai tanpa kuota.`,
      penyusun === 'lokal' && images.length ? 'Gambar diringkas lokal sebagai metadata warna/ukuran; tidak ada panggilan AI vision.' : '',
    ].filter(Boolean).join('\n'));
    setProgress(1);
    setPhase('');
  };

  const build = async () => {
    if (!prompt.trim() && !lampiranAi.length) return setError('Tulis ide cerita atau pilih lampiran dulu.');
    const ctrl = new AbortController();
    abort.current = ctrl;
    setBusy(true);
    setError('');
    setNote(galatLampiran.map((pesan) => `Lampiran AI dilewati: ${pesan}`).join('\n'));
    setPhase('Membaca lampiran dan menyusun proyek animasi…');
    setClip((old) => {
      if (old) URL.revokeObjectURL(old);
      return '';
    });
    try {
      const lampiranTeks = lampiranAi.filter((item) => item.text);
      const lampiranGambar = lampiranAi.filter((item) => !item.text && item.dataUrl.startsWith('data:image/'));
      const bahanTeks = await promptDariLampiran(prompt, lampiranTeks, {
        mode: 'video',
        settings,
        signal: ctrl.signal,
        instruksi: `Ubah ide dan dokumen menjadi brief animasi genre ${genreInfo(genre).label}. Pertahankan nama, konflik, dialog, gaya, dan urutan yang relevan. Jangan mengarang klaim faktual.`,
        onNote: (pesan) => setNote((old) => [old, pesan].filter(Boolean).join('\n')),
      });
      const acuanGambar = penyusun === 'lokal'
        ? await summarizeLocalImages(lampiranGambar)
        : lampiranGambar.length
          ? await promptDariLampiran(prompt, lampiranGambar, {
              mode: 'video',
              settings,
              signal: ctrl.signal,
              instruksi: `Jelaskan acuan visual untuk animasi genre ${genreInfo(genre).label}. Pertahankan identitas tokoh dan jangan menggabungkan beberapa subjek menjadi satu gambar.`,
              onNote: (pesan) => setNote((old) => [old, pesan].filter(Boolean).join('\n')),
            })
          : '';
      const promptSiap = [bahanTeks, penyusun === 'ai' ? acuanGambar : ''].filter(Boolean).join('\n\n');
      if (ctrl.signal.aborted || !mounted.current) return;
      const result = await postJson<{ project: AnimationProject; penyusun: 'ai' | 'lokal'; catatan: string }>(
        '/api/animation',
        { prompt: promptSiap, genre, ratio, sceneCount, seconds, characterBrief, style, penyusun, settings },
        ctrl.signal,
      );
      terapkanProyek(result, ctrl.signal);
    } catch (e) {
      if (!ctrl.signal.aborted && mounted.current) {
        const err = e as Error & { retryAfterMs?: number };
        if (err.retryAfterMs) onQuota(err.retryAfterMs);
        setError(err.message);
        setPhase('');
      }
    } finally {
      if (mounted.current) setBusy(false);
      if (abort.current === ctrl) abort.current = null;
    }
  };

  const simpanKeyframe = async (url: string, signal?: AbortController['signal']): Promise<string> => {
    const res = await fetch(url, { signal });
    if (!res.ok) throw new Error(`Keyframe membalas HTTP ${res.status}.`);
    const blob = await res.blob();
    if (blob.size < 512 || !/^image\//i.test(blob.type)) throw new Error('Balasan keyframe bukan berkas gambar yang sah.');
    const local = URL.createObjectURL(blob);
    localUrls.current.add(local);
    try {
      await loadImage(local);
      return local;
    } catch (e) {
      localUrls.current.delete(local);
      URL.revokeObjectURL(local);
      throw e;
    }
  };

  const generateScene = async (scene: AnimationScene, allIndex?: number, allTotal?: number) => {
    if (!project || sceneBusy || busy) return;
    const ctrl = new AbortController();
    abort.current = ctrl;
    setSceneBusy(scene.id);
    setError('');
    setPhase(`Membuat keyframe ${scene.index + 1}: ${scene.beat}…`);
    try {
      const result = await genImageOne({ prompt: scene.prompt, style: 'none', ratio: project.ratio, seed: scene.seed }, settings, ctrl.signal);
      const local = await simpanKeyframe(result.url, ctrl.signal);
      if (!mounted.current || ctrl.signal.aborted) return;
      const old = keyframes[scene.id];
      if (old?.startsWith('blob:')) {
        localUrls.current.delete(old);
        URL.revokeObjectURL(old);
      }
      setKeyframes((now) => ({ ...now, [scene.id]: local }));
      if (allIndex !== undefined && allTotal) setProgress((allIndex + 1) / allTotal);
      setPhase(`Keyframe ${scene.index + 1} siap${result.fromCache ? ' dari cache' : ''}.`);
    } catch (e) {
      if (!ctrl.signal.aborted && mounted.current) {
        const err = e as Error & { retryAfterMs?: number };
        if (err.retryAfterMs) onQuota(err.retryAfterMs);
        setError(`Adegan ${scene.index + 1}: ${err.message}`);
      }
    } finally {
      if (mounted.current) {
        setSceneBusy('');
        if (allIndex === undefined) setPhase('');
      }
      if (abort.current === ctrl) abort.current = null;
    }
  };

  const buatDemoLokal = () => {
    if (!project || busy || sceneBusy) return;
    localUrls.current.forEach((url) => URL.revokeObjectURL(url));
    localUrls.current.clear();
    setKeyframes(createAnimationKeyframes(project));
    setError('');
    setNote(`${project.scenes.length} keyframe demo lokal siap. Pratinjau dan WebM bisa langsung dipakai; tombol “Keyframe AI” menggantinya dengan gambar mesin.`);
    setProgress(1);
  };

  const generateAll = async (gantiSemua = false) => {
    if (!project || busy || sceneBusy) return;
    const missing = gantiSemua ? project.scenes : project.scenes.filter((scene) => !keyframes[scene.id]);
    if (!missing.length) return setPhase('Semua keyframe sudah siap.');
    const ctrl = new AbortController();
    abort.current = ctrl;
    setBusy(true);
    setError('');
    const total = project.scenes.length;
    const baseReady = gantiSemua ? 0 : project.scenes.filter((scene) => keyframes[scene.id]).length;
    setProgress(baseReady / total);
    const failures: string[] = [];
    let succeeded = 0;
    for (let i = 0; i < missing.length; i += 1) {
      if (ctrl.signal.aborted) break;
      const scene = missing[i];
      setSceneBusy(scene.id);
      setPhase(`Membuat keyframe ${i + 1}/${missing.length}: ${scene.beat}…`);
      try {
        const result = await genImageOne({ prompt: scene.prompt, style: 'none', ratio: project.ratio, seed: scene.seed }, settings, ctrl.signal);
        const local = await simpanKeyframe(result.url, ctrl.signal);
        if (!mounted.current) return;
        if (ctrl.signal.aborted) break;
        setKeyframes((now) => ({ ...now, [scene.id]: local }));
        succeeded += 1;
      } catch (e) {
        if (ctrl.signal.aborted) break;
        const err = e as Error & { retryAfterMs?: number };
        if (err.retryAfterMs) onQuota(err.retryAfterMs);
        failures.push(`Adegan ${scene.index + 1}: ${err.message}`);
      }
      setProgress((baseReady + succeeded) / total);
    }
    if (mounted.current) {
      setBusy(false);
      setSceneBusy('');
      setPhase(ctrl.signal.aborted ? 'Proses keyframe dibatalkan.' : failures.length ? `${succeeded} dari ${missing.length} keyframe baru siap.` : 'Semua keyframe siap.');
      if (failures.length) setError(failures.join(' · '));
    }
    if (abort.current === ctrl) abort.current = null;
  };

  const updateProject = (patch: Partial<AnimationProject>) => setProject((now) => now ? { ...now, ...patch, updatedAt: Date.now() } : now);
  const updateScene = (id: string, patch: Partial<AnimationScene>) => setProject((now) => now ? { ...now, scenes: now.scenes.map((scene) => scene.id === id ? { ...scene, ...patch } : scene), updatedAt: Date.now() } : now);

  const refreshPrompts = () => {
    if (!project) return;
    const info = genreInfo(project.genre);
    setProject((now) => now ? {
      ...now,
      scenes: now.scenes.map((scene) => {
        const involved = now.characters.filter((c) => scene.characterIds.includes(c.id));
        return {
          ...scene,
          prompt: [
            `${scene.beat} scene for ${info.label} about ${now.logline}`,
            involved.map((c) => `${c.name} (${c.role}): ${c.appearance}`).join('; '),
            scene.action,
            scene.camera,
            info.visual,
            info.palette,
            now.style,
            'consistent characters and setting, clear staging, no text, no watermark',
          ].filter(Boolean).join(', ').slice(0, 1400),
        };
      }),
      updatedAt: Date.now(),
    } : now);
    setNote('Prompt visual disegarkan dari karakter, aksi, kamera, genre, dan gaya terbaru.');
  };

  const addScene = () => {
    if (!project || project.scenes.length >= 16) return;
    const base = project.scenes[project.scenes.length - 1];
    const action = 'Tulis aksi adegan baru di sini.';
    const involved = project.characters.filter((character) => base.characterIds.includes(character.id));
    const scene: AnimationScene = {
      ...base,
      id: `adegan-${Date.now().toString(36)}`,
      index: project.scenes.length,
      beat: 'Adegan baru',
      dialogue: '',
      narration: '',
      action,
      prompt: [
        `Adegan baru for ${genreInfo(project.genre).label} about ${project.logline}`,
        involved.map((character) => `${character.name} (${character.role}): ${character.appearance}`).join('; '),
        action,
        base.camera,
        genreInfo(project.genre).visual,
        project.style,
        'consistent characters and setting, clear staging, no text, no watermark',
      ].filter(Boolean).join(', ').slice(0, 1400),
      seed: (base.seed + 101) % 1_000_000,
    };
    const nextProject = { ...project, scenes: [...project.scenes, scene], updatedAt: Date.now() };
    setProject(nextProject);
    const frame = createAnimationKeyframe(nextProject, scene, scene.index);
    if (frame) setKeyframes((now) => ({ ...now, [scene.id]: frame }));
  };

  const { pushUndo } = useStudioUndo();

  const removeScene = (id: string) => {
    if (!project || project.scenes.length <= 3) return;
    const previousProject = project;
    const previousKeyframes = keyframes;
    const old = keyframes[id];
    if (old?.startsWith('blob:')) {
      localUrls.current.delete(old);
      URL.revokeObjectURL(old);
    }
    updateProject({ scenes: project.scenes.filter((scene) => scene.id !== id).map((scene, index) => ({ ...scene, index })) });
    setKeyframes((now) => {
      const next = { ...now };
      delete next[id];
      return next;
    });
    pushUndo('Adegan dihapus', () => {
      setProject(previousProject);
      // Pulihkan peta keyframe lama secara utuh; lewati blob URL yang sudah dicabut.
      const restored = { ...previousKeyframes };
      if (old?.startsWith('blob:')) delete restored[id];
      setKeyframes(restored);
    });
  };

  const importProject = () => {
    for (const item of attachments) {
      if (!item.text || !/\.json$/i.test(item.path)) continue;
      try {
        const cleaned = cleanAnimationProject(JSON.parse(item.text));
        if (!cleaned.project) continue;
        setProject({ ...cleaned.project, source: 'impor' });
        setKeyframes(createAnimationKeyframes(cleaned.project));
        setPrompt(cleaned.project.logline);
        setGenre(cleaned.project.genre);
        setRatio(cleaned.project.ratio);
        setKeyframes({});
        setNote(`Proyek "${cleaned.project.title}" diimpor dari ${item.path}. Keyframe demo lokal siap diputar.`);
        return;
      } catch {
        // continue
      }
    }
    setError('Tidak ada lampiran JSON proyek animasi yang valid.');
  };

  const readyScenes = () => project?.scenes.filter((scene) => keyframes[scene.id]) ?? [];

  const playPreview = async () => {
    if (!project) return;
    stopPreview();
    setError('');
    try {
      const scenes = readyScenes();
      if (!scenes.length) throw new Error('Belum ada keyframe. Buat keyframe atau pakai gambar lampiran dulu.');
      const images: HTMLImageElement[] = [];
      const reelScenes: ReelScene[] = [];
      for (const scene of scenes) {
        const url = keyframes[scene.id];
        try {
          images.push(await loadImage(url));
          reelScenes.push({ url, caption: scene.dialogue || scene.narration, seconds: scene.seconds, camera: scene.camera });
        } catch {
          // skip
        }
      }
      const canvas = canvasRef.current;
      if (!canvas || !images.length) throw new Error('Keyframe tidak bisa dimuat untuk pratinjau.');
      const size = sizeFor(project.ratio);
      canvas.width = size.width;
      canvas.height = size.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas pratinjau tidak tersedia.');
      const durations = reelScenes.map((scene) => scene.seconds);
      const total = durations.reduce((sum, value) => sum + value, 0);
      drawFrame(ctx, images, reelScenes, durations, 0, Math.min(0.45, total / 8), project.title);
      if (ttsSupported()) speak(reelScenes.map((scene) => scene.caption).join(' '), { lang: 'id-ID' });
      const started = performance.now();
      previewTimer.current = window.setInterval(() => drawFrame(ctx, images, reelScenes, durations, ((performance.now() - started) / 1000) % total, Math.min(0.45, total / 8), project.title), 66);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const renderClip = async () => {
    if (!project) return;
    stopPreview();
    const scenes = readyScenes();
    if (!scenes.length) return setError('Belum ada keyframe untuk dirender.');
    const ctrl = new AbortController();
    abort.current = ctrl;
    setBusy(true);
    setError('');
    setProgress(0);
    setPhase('Merender animatik WebM di browser…');
    try {
      const size = sizeFor(project.ratio);
      const blob = await renderReel({
        scenes: scenes.map((scene) => ({ url: keyframes[scene.id], caption: scene.dialogue || scene.narration, seconds: scene.seconds, camera: scene.camera })),
        width: size.width,
        height: size.height,
        title: project.title,
        onProgress: setProgress,
        signal: ctrl.signal,
      });
      const url = URL.createObjectURL(blob);
      setClip((old) => {
        if (old) URL.revokeObjectURL(old);
        return url;
      });
      setPhase(`WebM selesai: ${scenes.length} adegan · ${formatBytes(blob.size)}. Subtitle tersemat; narasi browser hanya dipakai saat pratinjau.`);
      setProgress(1);
    } catch (e) {
      if (!ctrl.signal.aborted) setError((e as Error).message);
      setPhase('');
    } finally {
      if (mounted.current) setBusy(false);
      if (abort.current === ctrl) abort.current = null;
    }
  };

  const catatEkspor = (label: string) => setProduksi((prev) => recordExport(prev, label));

  const runProductionTrial = async () => {
    if (!project || busy || trialBusy) return;
    setTrialBusy(true);
    setError('');
    try {
      const r = await runMediaTrial('animation', project, keyframes);
      setProduksi((prev) =>
        recordTrial(prev, {
          ok: r.ok,
          summary: r.summary,
          steps: r.steps.map((c) => ({ name: c.label, ok: c.ok, detail: c.detail, blocking: c.blocking })),
        }),
      );
      setNote(`Uji coba produksi: ${r.summary}`);
    } catch (e) {
      setError((e as Error).message || 'Uji coba produksi gagal dijalankan.');
    } finally {
      setTrialBusy(false);
    }
  };

  const unduhLaporanProduksi = () => {
    if (!project) return;
    downloadBlob(
      new Blob([productionManifestMarkdown(produksi, { title: project.title, source: 'Studio Animasi', assetChecks })], { type: 'text/markdown;charset=utf-8' }),
      `${fileSafe(project.title)}-laporan-produksi.md`,
    );
    catatEkspor('Laporan produksi (.md)');
    setNote('Laporan produksi diunduh: konsep, status aset, hasil uji coba, dan riwayat ekspor.');
  };

  const exportJson = () => {
    if (!project) return;
    downloadBlob(new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' }), `${fileSafe(project.title)}.json`);
    catatEkspor('JSON proyek');
  };

  const exportMarkdown = () => {
    if (!project) return;
    downloadBlob(new Blob([animationToMarkdown(project)], { type: 'text/markdown;charset=utf-8' }), `${fileSafe(project.title)}-storyboard.md`);
  };

  const exportHtml = async () => {
    if (!project) return;
    setBusy(true);
    setError('');
    setPhase('Menyematkan keyframe ke HTML mandiri…');
    try {
      const images: (string | undefined)[] = [];
      let bytes = 0;
      let omitted = 0;
      for (const scene of project.scenes) {
        const src = keyframes[scene.id];
        if (!src) { images.push(undefined); continue; }
        try {
          const data = src.startsWith('data:') ? src : await blobToDataUrl(await (await fetch(src)).blob());
          if (bytes + data.length > 12_000_000) { images.push(undefined); omitted += 1; continue; }
          bytes += data.length;
          images.push(data);
        } catch {
          images.push(undefined);
          omitted += 1;
        }
      }
      downloadBlob(new Blob([animationToHtml(project, images)], { type: 'text/html;charset=utf-8' }), `${fileSafe(project.title)}-animatik.html`);
      setNote(omitted ? `${omitted} keyframe tidak disematkan karena batas aman HTML 12 MB; gunakan ZIP untuk membawa gambarnya.` : 'HTML mandiri berisi seluruh keyframe yang tersedia dan bisa dibuka tanpa server.');
      catatEkspor('HTML mandiri');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      setPhase('');
    }
  };

  const exportZip = async () => {
    if (!project) return;
    setBusy(true);
    setError('');
    setPhase('Mengemas proyek dan keyframe…');
    try {
      const enc = new TextEncoder();
      const entries: { path: string; data: Uint8Array }[] = [
        { path: 'proyek.json', data: enc.encode(JSON.stringify(project, null, 2)) },
        { path: 'storyboard.md', data: enc.encode(animationToMarkdown(project)) },
        { path: 'animatik.html', data: enc.encode(animationToHtml(project)) },
      ];
      if (produksi.active) {
        entries.push({ path: 'laporan-produksi.md', data: enc.encode(productionManifestMarkdown(produksi, { title: project.title, source: 'Studio Animasi', assetChecks })) });
        entries.push({ path: 'produksi.json', data: enc.encode(productionManifestJson(produksi, { title: project.title, source: 'Studio Animasi', assetChecks })) });
      }
      for (const scene of project.scenes) {
        const src = keyframes[scene.id];
        if (!src) continue;
        const blob = await (await fetch(src)).blob();
        const ext = blob.type.includes('png') ? 'png' : blob.type.includes('webp') ? 'webp' : 'jpg';
        entries.push({ path: `keyframe/${String(scene.index + 1).padStart(2, '0')}-${fileSafe(scene.beat)}.${ext}`, data: new Uint8Array(await blob.arrayBuffer()) });
      }
      const zip = await buildZip(entries);
      downloadBlob(new Blob([zip as unknown as BlobPart], { type: 'application/zip' }), `${fileSafe(project.title)}-proyek-animasi.zip`);
      setPhase(`ZIP selesai: ${entries.length} berkas · ${formatBytes(zip.length)}.`);
      catatEkspor('ZIP proyek');
    } catch (e) {
      setError((e as Error).message);
      setPhase('');
    } finally {
      setBusy(false);
    }
  };

  const info = project ? genreInfo(project.genre) : genreInfo(genre);
  const ready = readyScenes().length;

  return (
    <section className="flex h-full min-h-0 flex-col bg-[#090B10]">
      <WorkspaceAttachmentDock inline title="Lampiran Studio Animasi" />
      <div className="min-h-0 flex-1 overflow-y-auto p-4 md:p-5">
      <div className="mx-auto max-w-7xl">
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 aria-label="Studio Animasi baru" className="flex items-center gap-2 text-xl font-bold text-white">
            <Clapperboard className="h-5 w-5 text-fuchsia-400" /> Studio Animasi
            <span aria-hidden="true" className="rounded-full border border-fuchsia-400/30 bg-fuchsia-500/10 px-2 py-0.5 text-[9px] uppercase tracking-wider text-fuchsia-200">baru</span>
          </h2>
          <p className="mt-1 max-w-3xl text-sm text-zinc-400">Pembuat animatik untuk animasi 2D, kartun, drama animasi, drakor, anime, dan paper/stop-motion. Upload file/folder, susun karakter & adegan, lalu putar atau render WebM. Keyframe demo lokal dibuat otomatis sehingga tidak menunggu mesin gambar.</p>
        </div>
        {project && <span className="chip">{project.scenes.length} adegan · {ready}/{project.scenes.length} keyframe</span>}
      </header>

      <div className="glass rounded-2xl p-4">
        <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={3} className="input resize-none" placeholder="Contoh: anime 6 adegan tentang anak desa yang menemukan naga kecil, penuh harapan dan aksi ringan" />
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <AttachmentUseButton
            onlyText
            onUse={(text) => setPrompt(text)}
            onUsed={(count) => setNote(`Isi ${count} lampiran dimuat ke prompt animasi.`)}
          />
          <span className="text-[10px] text-zinc-600">Teks lampiran mengisi prompt; gambar lampiran tetap jadi keyframe awal.</span>
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {ANIMATION_GENRES.map((item) => (
            <button key={item.id} onClick={() => setGenre(item.id)} className={`rounded-xl border p-3 text-left transition ${genre === item.id ? 'border-fuchsia-400/60 bg-fuchsia-500/10 ring-1 ring-fuchsia-400/20' : 'border-white/10 bg-black/20 hover:border-white/20'}`}>
              <span className="block text-sm font-semibold text-zinc-100">{item.label}</span>
              <span className="mt-0.5 block text-[10px] text-zinc-500">{item.short}</span>
            </button>
          ))}
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <label className="text-xs text-zinc-400">Rasio<select value={ratio} onChange={(e) => setRatio(e.target.value as AnimationRatio)} className="input mt-1"><option value="16:9">Lanskap 16:9</option><option value="9:16">Vertikal 9:16</option><option value="1:1">Persegi 1:1</option></select></label>
          <label className="text-xs text-zinc-400">Adegan: {sceneCount}<input type="range" min={3} max={16} value={sceneCount} onChange={(e) => setSceneCount(Number(e.target.value))} className="mt-3 w-full accent-fuchsia-400" /></label>
          <label className="text-xs text-zinc-400">Detik/adegan: {seconds}<input type="range" min={2} max={8} value={seconds} onChange={(e) => setSeconds(Number(e.target.value))} className="mt-3 w-full accent-fuchsia-400" /></label>
          <label className="text-xs text-zinc-400">Penyusun<select value={penyusun} onChange={(e) => setPenyusun(e.target.value as 'ai' | 'lokal')} className="input mt-1"><option value="lokal">Rakit lokal (nol kuota)</option><option value="ai">AI (kuota teks)</option></select></label>
          <div className="flex items-end"><button onClick={build} disabled={busy || Boolean(sceneBusy)} className="btn btn-primary w-full disabled:opacity-50">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />} Buat proyek</button></div>
        </div>
        <div className="mt-3 grid gap-3 lg:grid-cols-2">
          <label className="text-xs text-zinc-400">Karakter — satu per baris: Nama | peran | ciri visual<textarea value={characterBrief} onChange={(e) => setCharacterBrief(e.target.value)} rows={3} className="input mt-1 resize-none text-xs" /></label>
          <label className="text-xs text-zinc-400">Gaya tambahan (opsional)<input value={style} onChange={(e) => setStyle(e.target.value)} className="input mt-1" placeholder="mis. pastel lembut, suasana senja, kamera lambat" /></label>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button onClick={importProject} disabled={!attachments.some((item) => /\.json$/i.test(item.path))} className="btn btn-ghost !py-1.5 text-xs disabled:opacity-40"><FileJson className="h-3.5 w-3.5" /> Impor proyek JSON</button>
          <span className="self-center text-[10px] text-zinc-500">Gambar lampiran jadi keyframe awal; PDF/Office/TXT/MD dibaca sebagai brief cerita.</span>
        </div>
        {(phase || progress > 0) && <div className="mt-3"><p className="text-sm text-cyan-200">{phase} {progress > 0 && progress < 1 ? `(${Math.round(progress * 100)}%)` : ''}</p><div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full bg-fuchsia-400 transition-all" style={{ width: `${Math.round(progress * 100)}%` }} /></div></div>}
        {busy && <button onClick={() => { abort.current?.abort(); setBusy(false); setSceneBusy(''); setPhase('Proses dibatalkan.'); }} className="btn btn-ghost mt-2 !py-1.5 text-xs"><Pause className="h-3.5 w-3.5" /> Batalkan proses</button>}
        {note && <p className="mt-3 whitespace-pre-line text-xs leading-relaxed text-amber-200/90">{note}</p>}
        {error && <p className="mt-3 text-sm text-amber-300">{error}</p>}
      </div>

      <ProductionMode
        studio="animation"
        state={produksi}
        onChange={setProduksi}
        hasSource={Boolean(project)}
        sourceSig={sourceSig}
        sourceLabel={project ? `Proyek animasi · ${project.scenes.length} adegan` : 'Belum ada proyek animasi'}
        defaultConcept={defaultConcept}
        assetChecks={assetChecks}
        assetActions={[
          { label: 'Keyframe demo lokal', onClick: buatDemoLokal, disabled: busy || Boolean(sceneBusy), primary: true, title: 'Buat keyframe demo untuk semua adegan tanpa kuota' },
          { label: 'Keyframe AI kurang', onClick: () => { void generateAll(false); }, disabled: busy || Boolean(sceneBusy), title: 'Buat keyframe AI hanya untuk adegan yang belum punya gambar' },
          { label: 'Segarkan prompt', onClick: refreshPrompts, title: 'Bangun ulang prompt visual yang konsisten' },
        ]}
        busy={busy}
        trialBusy={trialBusy}
        onRunTrial={runProductionTrial}
        trialHint="Uji coba memeriksa storyboard, konsistensi prompt, durasi, narasi, lalu benar-benar memuat ulang keyframe yang tersedia di peramban. Uji coba dicatat untuk konsep yang sedang terkunci."
        exportActions={[
          { id: 'zip', label: 'ZIP proyek', hint: 'Storyboard, animatik, keyframe, dan laporan produksi', primary: true, onClick: () => { void exportZip(); } },
          { id: 'html', label: 'HTML mandiri', hint: 'Animatik mandiri dengan keyframe tersemat', onClick: () => { void exportHtml(); } },
          { id: 'json', label: 'JSON proyek', hint: 'Proyek animasi mentah untuk diimpor kembali', onClick: exportJson },
        ]}
        onDownloadManifest={unduhLaporanProduksi}
      />

      {project && (
        <>
          <div className="mt-5 glass rounded-2xl p-4">
            <div className="grid gap-3 lg:grid-cols-[1fr_1.4fr]">
              <label className="text-xs text-zinc-400">Judul proyek<input value={project.title} onChange={(e) => updateProject({ title: e.target.value })} className="input mt-1" /></label>
              <label className="text-xs text-zinc-400">Logline / inti cerita<textarea value={project.logline} onChange={(e) => updateProject({ logline: e.target.value })} rows={2} className="input mt-1 resize-none" /></label>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-[10px] text-zinc-500"><span className="chip">{info.label}</span><span>{project.ratio}</span><span>{project.source === 'ai' ? 'disusun AI' : project.source === 'impor' ? 'diimpor' : 'rakit lokal'}</span><button onClick={refreshPrompts} className="btn btn-ghost !py-1 text-[10px]"><RefreshCw className="h-3 w-3" /> Segarkan prompt visual</button></div>
            <div className="mt-3 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
              {project.characters.map((character) => (
                <div key={character.id} className="rounded-xl border border-white/10 bg-black/20 p-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-zinc-200"><Users className="h-3.5 w-3.5 text-fuchsia-300" />{character.name}</div>
                  <input value={character.role} onChange={(e) => updateProject({ characters: project.characters.map((c) => c.id === character.id ? { ...c, role: e.target.value } : c) })} className="input mt-2 !py-1.5 text-[11px]" aria-label={`Peran ${character.name}`} />
                  <textarea value={character.appearance} onChange={(e) => updateProject({ characters: project.characters.map((c) => c.id === character.id ? { ...c, appearance: e.target.value } : c) })} rows={2} className="input mt-2 resize-none text-[11px]" aria-label={`Ciri visual ${character.name}`} />
                </div>
              ))}
            </div>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <button onClick={buatDemoLokal} disabled={busy || Boolean(sceneBusy)} className="btn btn-primary !py-1.5 text-xs disabled:opacity-40"><Sparkles className="h-3.5 w-3.5" /> Keyframe demo lokal</button>
            <button onClick={() => generateAll(true)} disabled={busy || Boolean(sceneBusy)} className="btn btn-ghost !py-1.5 text-xs disabled:opacity-40"><Images className="h-3.5 w-3.5" /> Ganti dengan keyframe AI</button>
            <button onClick={playPreview} className="btn btn-ghost !py-1.5 text-xs"><Play className="h-3.5 w-3.5" /> Pratinjau + narasi</button>
            <button onClick={stopPreview} className="btn btn-ghost !py-1.5 text-xs"><Pause className="h-3.5 w-3.5" /> Stop</button>
            <button onClick={renderClip} disabled={busy || !ready} className="btn btn-ghost !py-1.5 text-xs disabled:opacity-40"><Film className="h-3.5 w-3.5" /> Render WebM</button>
            <button onClick={exportJson} className="btn btn-ghost !py-1.5 text-xs"><FileJson className="h-3.5 w-3.5" /> JSON</button>
            <button onClick={exportMarkdown} className="btn btn-ghost !py-1.5 text-xs"><Download className="h-3.5 w-3.5" /> Storyboard</button>
            <button onClick={exportHtml} disabled={busy} className="btn btn-ghost !py-1.5 text-xs"><Sparkles className="h-3.5 w-3.5" /> HTML mandiri</button>
            <button onClick={exportZip} disabled={busy} className="btn btn-ghost !py-1.5 text-xs"><Download className="h-3.5 w-3.5" /> ZIP proyek</button>
            {clip && <a href={clip} download={`${fileSafe(project.title)}-animatik.webm`} className="btn btn-primary !py-1.5 text-xs"><Download className="h-3.5 w-3.5" /> Simpan WebM</a>}
          </div>

          <div className="mt-4 grid gap-4 xl:grid-cols-[0.9fr_1.1fr]">
            <div className="glass rounded-2xl p-3">
              <canvas ref={canvasRef} className="w-full rounded-xl border border-white/10 bg-black" />
              {clip && <video src={clip} controls className="mt-3 w-full rounded-xl border border-white/10" />}
              <p className="mt-2 text-[10px] leading-relaxed text-zinc-500">Pratinjau memakai gambar yang sama dengan WebM. Keyframe demo lokal adalah gambar storyboard sederhana; tombol “Keyframe AI” menggantinya dengan gambar mesin. Gerak berasal dari kamera virtual (animatik), bukan rig tulang atau generasi video antar-frame.</p>
            </div>
            <div className="space-y-3">
              {project.scenes.map((scene) => (
                <article key={scene.id} className="rounded-2xl border border-white/10 bg-[#0d121c] p-3">
                  <div className="flex gap-3">
                    <div className="h-24 w-32 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-black/30">
                      {keyframes[scene.id] ? <img src={keyframes[scene.id]} alt={`Keyframe ${scene.index + 1}`} className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center text-[10px] text-zinc-600">belum ada<br />keyframe</div>}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2"><input value={scene.beat} onChange={(e) => updateScene(scene.id, { beat: e.target.value })} className="min-w-0 flex-1 bg-transparent text-sm font-semibold text-white outline-none" aria-label={`Nama adegan ${scene.index + 1}`} /><span className="text-[10px] text-zinc-500">#{scene.index + 1}</span><button onClick={() => removeScene(scene.id)} disabled={project.scenes.length <= 3} className="rounded p-1 text-zinc-600 hover:bg-rose-500/10 hover:text-rose-300 disabled:opacity-20" title="Hapus adegan"><Trash2 className="h-3.5 w-3.5" /></button></div>
                      <div className="mt-2 flex flex-wrap gap-2"><label className="text-[10px] text-zinc-500">Detik<input type="number" min={2} max={8} value={scene.seconds} onChange={(e) => updateScene(scene.id, { seconds: Math.max(2, Math.min(8, Number(e.target.value) || 2)) })} className="input ml-1 !w-16 !py-1 text-[11px]" /></label><button onClick={() => generateScene(scene)} disabled={busy || Boolean(sceneBusy)} className="btn btn-ghost !py-1 text-[10px] disabled:opacity-40">{sceneBusy === scene.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Images className="h-3 w-3" />} {keyframes[scene.id] ? 'Buat ulang' : 'Keyframe'}</button></div>
                    </div>
                  </div>
                  <div className="mt-3 grid gap-2 lg:grid-cols-2">
                    <label className="text-[10px] text-zinc-500">Aksi<textarea value={scene.action} onChange={(e) => updateScene(scene.id, { action: e.target.value })} rows={2} className="input mt-1 resize-none text-xs" /></label>
                    <label className="text-[10px] text-zinc-500">Kamera<input value={scene.camera} onChange={(e) => updateScene(scene.id, { camera: e.target.value })} className="input mt-1 text-xs" /></label>
                    <label className="text-[10px] text-zinc-500">Dialog<textarea value={scene.dialogue} onChange={(e) => updateScene(scene.id, { dialogue: e.target.value })} rows={2} className="input mt-1 resize-none text-xs" /></label>
                    <label className="text-[10px] text-zinc-500">Narasi / subtitle<textarea value={scene.narration} onChange={(e) => updateScene(scene.id, { narration: e.target.value })} rows={2} className="input mt-1 resize-none text-xs" /></label>
                    <label className="text-[10px] text-zinc-500 lg:col-span-2">Prompt visual untuk keyframe<textarea value={scene.prompt} onChange={(e) => updateScene(scene.id, { prompt: e.target.value })} rows={3} className="input mt-1 resize-none text-[11px] leading-relaxed" /></label>
                  </div>
                </article>
              ))}
              <button onClick={addScene} disabled={project.scenes.length >= 16} className="btn btn-ghost w-full justify-center !py-2 text-xs disabled:opacity-30"><Plus className="h-3.5 w-3.5" /> Tambah adegan</button>
            </div>
          </div>
        </>
      )}
      </div>
      </div>
    </section>
  );
}
