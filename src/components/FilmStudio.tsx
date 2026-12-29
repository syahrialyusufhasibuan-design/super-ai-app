'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Clapperboard,
  Download,
  FileJson,
  FileText,
  Film,
  Images,
  Loader2,
  MapPin,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Table2,
  Trash2,
  Users,
  Wand2,
} from 'lucide-react';
import { WorkspaceAttachmentDock, useWorkspaceAiAttachments, useWorkspaceAttachments } from '@/components/WorkspaceAttachments';
import { promptDariLampiran } from '@/lib/attachment-prompt';
import { cloudTts, genImageOne, postJson } from '@/lib/client';
import { drawFrame, loadImage, renderReel, speak, stopSpeak, ttsSupported, type ReelScene } from '@/lib/browser-ai';
import { usePromptSeed } from '@/lib/hooks';
import { useStudioUndo } from '@/lib/studio-undo';
import { useStudioSendResult } from './SendToServiceBar';
import { download } from '@/lib/store';
import { buildZip } from '@/lib/file-zip';
import { formatBytes } from '@/lib/storage-meter';
import { summarizeLocalImages } from '@/lib/image-reference';
import { createAnimationKeyframes } from '@/lib/animation-frames';
import type { AnimationProject } from '@/lib/animation';
import ProductionMode, { useProductionState } from './ProductionMode';
import {
  filmAssetChecks,
  filmConcept,
  hashProduction,
  productionManifestJson,
  productionManifestMarkdown,
  recordExport,
  recordTrial,
  runMediaTrial,
} from '@/lib/production';
import {
  FILM_GENRES,
  cleanFilmProject,
  filmGenre,
  filmShots,
  filmToHtml,
  filmToMarkdown,
  filmToSrt,
  filmToShotCsv,
  loadFilmProject,
  refreshFilmPrompts,
  refreshFilmShotPrompt,
  refreshScenePrompts,
  saveFilmProject,
  type FilmGenre,
  type FilmProject,
  type FilmRatio,
  type FilmScene,
  type FilmShot,
  type ShotSize,
} from '@/lib/film';
import type { WorkspaceTab } from '@/lib/router';
import type { PromptSeed, Settings } from '@/lib/types';

const SHOT_SIZES: ShotSize[] = ['wide', 'medium', 'close-up', 'insert', 'ots'];
const sizeFor = (ratio: FilmRatio) => ratio === '9:16' ? { width: 540, height: 960 } : ratio === '1:1' ? { width: 720, height: 720 } : { width: 960, height: 540 };
const fileSafe = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'film';

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Gambar gagal dibaca untuk ekspor HTML.'));
    reader.readAsDataURL(blob);
  });
}

export default function FilmStudio({
  settings,
  onQuota,
  onSwitchTab,
  seed,
  onSeedApplied,
}: {
  settings: Settings;
  onQuota: (ms: number) => void;
  onSwitchTab?: (tab: WorkspaceTab) => void;
  seed?: PromptSeed | null;
  onSeedApplied?: () => void;
}) {
  const [prompt, setPrompt] = useState('Seorang pedagang muda menemukan surat yang mengubah nasib keluarganya di kota pesisir.');
  usePromptSeed(seed, setPrompt, onSeedApplied);
  const { attachments } = useWorkspaceAttachments();
  const { attachments: lampiranAi, errors: galatLampiran } = useWorkspaceAiAttachments();
  const [genre, setGenre] = useState<FilmGenre>('drama');
  const [ratio, setRatio] = useState<FilmRatio>('16:9');
  const [sceneCount, setSceneCount] = useState(6);
  const [shotsPerScene, setShotsPerScene] = useState(2);
  const [secondsPerShot, setSecondsPerShot] = useState(4);
  const [characterBrief, setCharacterBrief] = useState('Raka | tokoh utama | pria 28 tahun, kemeja linen cokelat, rambut hitam | belajar berani membela keluarga\nNaya | tokoh pendamping | wanita 27 tahun, jaket biru, kacamata | menyimpan rahasia kota');
  const [locationBrief, setLocationBrief] = useState('Rumah Raka | INT. | SIANG | rumah kayu dua lantai, meja makan, foto keluarga\nPelabuhan | EXT. | SENJA | dermaga kayu, perahu, lampu jingga');
  const [style, setStyle] = useState('sinematik realistis, cahaya alami, warna hangat, grain film halus');
  const [tone, setTone] = useState('hangat, tegang, penuh harapan');
  const [penyusun, setPenyusun] = useState<'lokal' | 'ai'>('lokal');
  const [project, setProject] = useState<FilmProject | null>(null);
  const [keyframes, setKeyframes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [shotBusy, setShotBusy] = useState('');
  const [phase, setPhase] = useState('');
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [clip, setClip] = useState('');
  const [trialBusy, setTrialBusy] = useState(false);
  const [produksi, setProduksi] = useProductionState('film');

  const sourceSig = useMemo(
    () =>
      project
        ? hashProduction(
            JSON.stringify({
              title: project.title, logline: project.logline, genre: project.genre, ratio: project.ratio,
              targetDuration: project.targetDuration, style: project.style, tone: project.tone,
              characters: project.characters, locations: project.locations,
              scenes: project.scenes.map((scene) => ({
                id: scene.id, heading: scene.heading, beat: scene.beat, action: scene.action, dialogue: scene.dialogue,
                narration: scene.narration, sound: scene.sound, transition: scene.transition, seconds: scene.seconds,
                shots: scene.shots.map((shot) => ({
                  id: shot.id, size: shot.size, camera: shot.camera, action: shot.action, dialogue: shot.dialogue,
                  narration: shot.narration, sound: shot.sound, seconds: shot.seconds, prompt: shot.prompt,
                })),
              })),
            }),
          )
        : '',
    [project],
  );
  const defaultConcept = useMemo(() => (project ? filmConcept(project, prompt) : null), [project, prompt]);
  const assetChecks = useMemo(() => (project ? filmAssetChecks(project, keyframes) : []), [project, keyframes]);

  useStudioSendResult({
    studio: 'film',
    title: project?.title || 'Studio Film',
    brief: prompt.slice(0, 4000),
    fileName: `${fileSafe(project?.title || 'film')}.md`,
    mime: 'text/markdown',
    content: project ? filmToMarkdown(project) : '',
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
    const saved = loadFilmProject();
    if (saved) {
      setProject(saved);
      setPrompt(saved.logline);
      setGenre(saved.genre);
      setRatio(saved.ratio);
      setSceneCount(saved.scenes.length);
      setShotsPerScene(saved.scenes[0]?.shots.length || 2);
      setSecondsPerShot(saved.scenes[0]?.shots[0]?.seconds || 4);
      setCharacterBrief(saved.characters.map((c) => `${c.name} | ${c.role} | ${c.appearance} | ${c.arc}`).join('\n'));
      setLocationBrief(saved.locations.map((l) => `${l.name} | ${l.setting} | ${l.time} | ${l.description}`).join('\n'));
      setStyle(saved.style);
      setTone(saved.tone);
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
    if (!project) return;
    try {
      saveFilmProject(project);
    } catch {
      setNote((old) => `${old}\nProyek film terlalu besar untuk disimpan di perangkat; ekspor JSON tetap tersedia.`.trim());
    }
  }, [project]);

  const stopPreview = () => {
    if (previewTimer.current) clearInterval(previewTimer.current);
    previewTimer.current = null;
    stopSpeak();
  };

  const lepasSemuaKeyframe = () => {
    localUrls.current.forEach((url) => URL.revokeObjectURL(url));
    localUrls.current.clear();
  };

  const terapkanProyek = (result: { project: FilmProject; penyusun: 'ai' | 'lokal'; catatan: string }, signal: AbortSignal) => {
    if (signal.aborted || !mounted.current) return;
    const cleaned = cleanFilmProject(result.project);
    if (!cleaned.project) throw new Error(cleaned.problems.join(' '));
    const images = attachments.filter((item) => item.dataUrl?.startsWith('data:image/'));
    const shots = filmShots(cleaned.project);
    const next: Record<string, string> = {};
    shots.forEach(({ shot }, i) => {
      const image = images[i % Math.max(1, images.length)]?.dataUrl;
      if (image) next[shot.id] = image;
    });
    lepasSemuaKeyframe();
    setKeyframes(next);
    setProject(cleaned.project);
    setNote([
      result.catatan,
      images.length ? `${Math.min(images.length, shots.length)} gambar lampiran dipakai sebagai keyframe awal.` : '',
      penyusun === 'lokal' && images.length ? 'Gambar diringkas lokal sebagai metadata warna/ukuran; tidak ada panggilan AI vision.' : '',
    ].filter(Boolean).join('\n'));
    setProgress(shots.length ? Object.keys(next).length / shots.length : 0);
    setPhase('');
  };

  const build = async () => {
    if (!prompt.trim() && !lampiranAi.length) return setError('Tulis ide film atau pilih lampiran dulu.');
    const ctrl = new AbortController();
    abort.current = ctrl;
    setBusy(true);
    setError('');
    setNote(galatLampiran.map((item) => `Lampiran dilewati: ${item}`).join('\n'));
    setPhase('Membaca lampiran dan menyusun naskah film…');
    setClip((old) => {
      if (old) URL.revokeObjectURL(old);
      return '';
    });
    try {
      const teks = lampiranAi.filter((item) => item.text);
      const gambar = lampiranAi.filter((item) => !item.text && item.dataUrl.startsWith('data:image/'));
      const bahanTeks = await promptDariLampiran(prompt, teks, {
        mode: 'video',
        settings,
        signal: ctrl.signal,
        instruksi: `Gunakan dokumen sebagai bahan cerita, tokoh, lokasi, atau detail produksi film ${filmGenre(genre).label}. Pertahankan nama, konflik, dialog, dan urutan yang relevan.`,
        onNote: (pesan) => setNote((old) => [old, pesan].filter(Boolean).join('\n')),
      });
      const acuanGambar = penyusun === 'lokal'
        ? await summarizeLocalImages(gambar)
        : gambar.length
          ? await promptDariLampiran(prompt, gambar, {
              mode: 'video',
              settings,
              signal: ctrl.signal,
              instruksi: `Jelaskan acuan visual untuk film ${filmGenre(genre).label}. Pertahankan identitas tokoh dan lokasi.`,
              onNote: (pesan) => setNote((old) => [old, pesan].filter(Boolean).join('\n')),
            })
          : '';
      const promptSiap = [bahanTeks, penyusun === 'ai' ? acuanGambar : ''].filter(Boolean).join('\n\n');
      if (ctrl.signal.aborted || !mounted.current) return;
      const result = await postJson<{ project: FilmProject; penyusun: 'ai' | 'lokal'; catatan: string }>(
        '/api/film',
        { prompt: promptSiap, genre, ratio, sceneCount, secondsPerShot, shotsPerScene, characterBrief, locationBrief, style, tone, penyusun, settings },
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

  const simpanKeyframe = async (url: string, signal?: AbortSignal): Promise<string> => {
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

  const gantiKeyframe = (id: string, url: string) => {
    setKeyframes((now) => {
      const old = now[id];
      if (old?.startsWith('blob:')) {
        localUrls.current.delete(old);
        URL.revokeObjectURL(old);
      }
      return { ...now, [id]: url };
    });
  };

  const generateShot = async (scene: FilmScene, shot: FilmShot) => {
    if (!project || busy || shotBusy) return;
    const ctrl = new AbortController();
    abort.current = ctrl;
    setShotBusy(shot.id);
    setError('');
    setPhase(`Membuat keyframe ${scene.index + 1}.${shot.index + 1}: ${scene.beat}…`);
    try {
      const result = await genImageOne({ prompt: shot.prompt, style: 'none', ratio: project.ratio, seed: shot.seed }, settings, ctrl.signal);
      const local = await simpanKeyframe(result.url, ctrl.signal);
      if (!mounted.current || ctrl.signal.aborted) return;
      gantiKeyframe(shot.id, local);
      setPhase(`Keyframe ${scene.index + 1}.${shot.index + 1} siap${result.fromCache ? ' dari cache' : ''}.`);
    } catch (e) {
      if (!ctrl.signal.aborted && mounted.current) {
        const err = e as Error & { retryAfterMs?: number };
        if (err.retryAfterMs) onQuota(err.retryAfterMs);
        setError(`Shot ${scene.index + 1}.${shot.index + 1}: ${err.message}`);
      }
    } finally {
      if (mounted.current) {
        setShotBusy('');
        setPhase('');
      }
      if (abort.current === ctrl) abort.current = null;
    }
  };

  const generateAll = async () => {
    if (!project || busy || shotBusy) return;
    const missing = filmShots(project).filter(({ shot }) => !keyframes[shot.id]);
    if (!missing.length) return setPhase('Semua keyframe shot sudah siap.');
    const ctrl = new AbortController();
    abort.current = ctrl;
    setBusy(true);
    setError('');
    const total = filmShots(project).length;
    setProgress((total - missing.length) / total);
    const failures: string[] = [];
    let succeeded = 0;
    for (let i = 0; i < missing.length; i += 1) {
      if (ctrl.signal.aborted) break;
      const { scene, shot } = missing[i];
      setShotBusy(shot.id);
      setPhase(`Membuat keyframe ${i + 1}/${missing.length}: adegan ${scene.index + 1}, shot ${shot.index + 1}…`);
      try {
        const result = await genImageOne({ prompt: shot.prompt, style: 'none', ratio: project.ratio, seed: shot.seed }, settings, ctrl.signal);
        const local = await simpanKeyframe(result.url, ctrl.signal);
        if (!mounted.current || ctrl.signal.aborted) return;
        gantiKeyframe(shot.id, local);
        succeeded += 1;
      } catch (e) {
        if (ctrl.signal.aborted) break;
        const err = e as Error & { retryAfterMs?: number };
        if (err.retryAfterMs) onQuota(err.retryAfterMs);
        failures.push(`${scene.index + 1}.${shot.index + 1}: ${err.message}`);
      }
      setProgress((total - missing.length + succeeded) / total);
    }
    if (mounted.current) {
      setBusy(false);
      setShotBusy('');
      setPhase(ctrl.signal.aborted ? 'Proses keyframe dibatalkan.' : failures.length ? `${succeeded} dari ${missing.length} keyframe baru siap.` : 'Semua keyframe shot siap.');
      if (failures.length) setError(failures.join(' · '));
    }
    if (abort.current === ctrl) abort.current = null;
  };

  const updateProject = (patch: Partial<FilmProject>) => setProject((now) => now ? { ...now, ...patch, updatedAt: Date.now() } : now);

  const updateScene = (id: string, patch: Partial<FilmScene>) => setProject((now) => {
    if (!now) return now;
    const index = now.scenes.findIndex((scene) => scene.id === id);
    if (index < 0) return now;
    const scenes = now.scenes.map((scene) => {
      if (scene.id !== id) return scene;
      const next = { ...scene, ...patch };
      return { ...next, seconds: next.shots.reduce((sum, shot) => sum + shot.seconds, 0) };
    });
    return refreshScenePrompts({ ...now, scenes, updatedAt: Date.now() }, index);
  });

  const updateShot = (sceneId: string, shotId: string, patch: Partial<FilmShot>) => setProject((now) => {
    if (!now) return now;
    const sceneIndex = now.scenes.findIndex((scene) => scene.id === sceneId);
    if (sceneIndex < 0) return now;
    const shotIndex = now.scenes[sceneIndex].shots.findIndex((shot) => shot.id === shotId);
    if (shotIndex < 0) return now;
    const scenes = now.scenes.map((scene) => scene.id !== sceneId ? scene : {
      ...scene,
      shots: scene.shots.map((shot) => shot.id === shotId ? { ...shot, ...patch } : shot),
      seconds: scene.shots.reduce((sum, shot) => sum + (shot.id === shotId ? (patch.seconds ?? shot.seconds) : shot.seconds), 0),
    });
    const next = { ...now, scenes, updatedAt: Date.now() };
    return 'prompt' in patch ? next : refreshFilmShotPrompt(next, sceneIndex, shotIndex);
  });

  const addShot = (sceneId: string) => {
    if (!project) return;
    const scene = project.scenes.find((item) => item.id === sceneId);
    if (!scene || scene.shots.length >= 4) return;
    const shot: FilmShot = {
      id: `shot-${Date.now().toString(36)}`,
      index: scene.shots.length,
      size: SHOT_SIZES[scene.shots.length % SHOT_SIZES.length],
      camera: 'static, eye level',
      action: 'Tulis aksi shot baru di sini.',
      dialogue: '',
      narration: '',
      sound: 'room tone',
      seconds: secondsPerShot,
      prompt: '',
      seed: (scene.shots.at(-1)?.seed ?? 1000) + 101,
    };
    updateScene(sceneId, { shots: [...scene.shots, shot] });
  };

  const { pushUndo } = useStudioUndo();

  const removeShot = (sceneId: string, shotId: string) => {
    if (!project) return;
    const scene = project.scenes.find((item) => item.id === sceneId);
    if (!scene || scene.shots.length <= 1) return;
    const previousProject = project;
    const previousKeyframes = keyframes;
    const old = keyframes[shotId];
    if (old?.startsWith('blob:')) {
      localUrls.current.delete(old);
      URL.revokeObjectURL(old);
    }
    setKeyframes((now) => {
      const next = { ...now };
      delete next[shotId];
      return next;
    });
    updateScene(sceneId, { shots: scene.shots.filter((shot) => shot.id !== shotId).map((shot, index) => ({ ...shot, index })) });
    pushUndo('Shot dihapus', () => {
      setProject(previousProject);
      // Pulihkan peta keyframe lama secara utuh; lewati blob URL yang sudah dicabut.
      const restored = { ...previousKeyframes };
      if (old?.startsWith('blob:')) delete restored[shotId];
      setKeyframes(restored);
    });
  };

  const addScene = () => {
    if (!project || project.scenes.length >= 12) return;
    const base = project.scenes.at(-1);
    if (!base) return;
    const count = Math.max(1, base.shots.length);
    const shots: FilmShot[] = Array.from({ length: count }, (_, i) => ({
      id: `shot-${Date.now().toString(36)}-${i}`,
      index: i,
      size: SHOT_SIZES[i % SHOT_SIZES.length],
      camera: i === 0 ? 'wide establishing shot' : 'static, eye level',
      action: i === 0 ? 'Tulis aksi adegan baru di sini.' : `Detail atau reaksi untuk adegan baru, shot ${i + 1}.`,
      dialogue: '',
      narration: '',
      sound: 'room tone',
      seconds: secondsPerShot,
      prompt: '',
      seed: (base.shots[0]?.seed ?? 1000) + 7919,
    }));
    const scene: FilmScene = {
      ...base,
      id: `adegan-${Date.now().toString(36)}`,
      index: project.scenes.length,
      beat: 'Adegan baru',
      action: 'Tulis aksi adegan baru di sini.',
      dialogue: '',
      narration: '',
      transition: 'CUT',
      shots,
      seconds: count * secondsPerShot,
    };
    setProject((now) => now ? refreshScenePrompts({ ...now, scenes: [...now.scenes, scene], updatedAt: Date.now() }, now.scenes.length) : now);
  };

  const removeScene = (id: string) => {
    if (!project || project.scenes.length <= 3) return;
    const previousProject = project;
    const previousKeyframes = keyframes;
    const scene = project.scenes.find((item) => item.id === id);
    const revoked = new Set<string>();
    scene?.shots.forEach((shot) => {
      const old = keyframes[shot.id];
      if (old?.startsWith('blob:')) {
        localUrls.current.delete(old);
        URL.revokeObjectURL(old);
        revoked.add(shot.id);
      }
    });
    setKeyframes((now) => {
      const next = { ...now };
      scene?.shots.forEach((shot) => delete next[shot.id]);
      return next;
    });
    setProject((now) => now ? refreshFilmPrompts({
      ...now,
      scenes: now.scenes.filter((item) => item.id !== id).map((item, index) => ({ ...item, index })),
      updatedAt: Date.now(),
    }) : now);
    pushUndo('Adegan dihapus', () => {
      setProject(previousProject);
      // Pulihkan peta keyframe lama secara utuh; lewati blob URL yang sudah dicabut.
      const restored = { ...previousKeyframes };
      for (const shotId of revoked) {
        if (restored[shotId]?.startsWith('blob:')) delete restored[shotId];
      }
      setKeyframes(restored);
    });
  };

  const importProject = () => {
    for (const item of attachments) {
      if (!item.text || !/\.json$/i.test(item.path)) continue;
      try {
        const cleaned = cleanFilmProject(JSON.parse(item.text));
        if (!cleaned.project) continue;
        lepasSemuaKeyframe();
        setKeyframes({});
        setProject({ ...cleaned.project, source: 'impor' });
        setPrompt(cleaned.project.logline);
        setGenre(cleaned.project.genre);
        setRatio(cleaned.project.ratio);
        setSceneCount(cleaned.project.scenes.length);
        setShotsPerScene(cleaned.project.scenes[0]?.shots.length || 2);
        setSecondsPerShot(cleaned.project.scenes[0]?.shots[0]?.seconds || 4);
        setCharacterBrief(cleaned.project.characters.map((c) => `${c.name} | ${c.role} | ${c.appearance} | ${c.arc}`).join('\n'));
        setLocationBrief(cleaned.project.locations.map((l) => `${l.name} | ${l.setting} | ${l.time} | ${l.description}`).join('\n'));
        setStyle(cleaned.project.style);
        setTone(cleaned.project.tone);
        setNote(`Proyek film "${cleaned.project.title}" diimpor dari ${item.path}.`);
        return;
      } catch {
        // coba lampiran berikutnya
      }
    }
    setError('Tidak ada lampiran JSON proyek film yang valid.');
  };

  const readyShots = () => project ? filmShots(project).filter(({ shot }) => keyframes[shot.id]) : [];
  const totalShots = project ? filmShots(project).length : 0;
  const ready = readyShots().length;

  /** Keyframe cerita lokal dari shot list (kanvas 2D) agar alur produksi bisa jalan tanpa kuota gambar. */
  const buatKeyframeLokal = () => {
    if (!project || busy || shotBusy) return;
    const pseudo = {
      ...project,
      genre: 'animasi',
      characters: project.characters.map((c) => ({ id: c.id, name: c.name, role: c.role, appearance: c.appearance })),
      scenes: project.scenes.flatMap((scene) => scene.shots.map((shot) => ({
        id: shot.id,
        index: shot.index,
        beat: `${scene.beat} · ${shot.size}`.slice(0, 80),
        characterIds: scene.characterIds,
        action: shot.action,
        camera: shot.camera,
        dialogue: shot.dialogue,
        narration: shot.narration || shot.action,
        seconds: shot.seconds,
        prompt: shot.prompt,
        seed: shot.seed,
      }))),
    } as unknown as AnimationProject;
    const frames = createAnimationKeyframes(pseudo);
    localUrls.current.forEach((url) => URL.revokeObjectURL(url));
    localUrls.current.clear();
    setKeyframes(frames);
    setError('');
    setProgress(1);
    setNote(`${Object.keys(frames).length} keyframe cerita lokal dibuat dari shot list. Bisa dipakai untuk pratinjau, uji coba, dan ekspor tanpa kuota; tombol “Buat keyframe kurang” menggantinya dengan gambar AI.`);
  };

  const playPreview = async () => {
    if (!project) return;
    stopPreview();
    setError('');
    try {
      const siap = readyShots();
      if (!siap.length) throw new Error('Belum ada keyframe. Buat keyframe atau pakai gambar lampiran dulu.');
      const images: HTMLImageElement[] = [];
      const scenes: ReelScene[] = [];
      for (const { shot } of siap) {
        try {
          const url = keyframes[shot.id];
          images.push(await loadImage(url));
          scenes.push({ url, caption: shot.dialogue || shot.narration, seconds: shot.seconds, camera: shot.camera });
        } catch {
          // shot dengan gambar rusak dilewati
        }
      }
      const canvas = canvasRef.current;
      if (!canvas || !images.length) throw new Error('Keyframe tidak bisa dimuat untuk pratinjau.');
      const size = sizeFor(project.ratio);
      canvas.width = size.width;
      canvas.height = size.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas pratinjau tidak tersedia.');
      const durations = scenes.map((scene) => scene.seconds);
      const total = durations.reduce((sum, value) => sum + value, 0);
      drawFrame(ctx, images, scenes, durations, 0, Math.min(0.45, total / 8), project.title);
      if (ttsSupported()) speak(scenes.map((scene) => scene.caption).join(' '), { lang: 'id-ID' });
      const started = performance.now();
      previewTimer.current = window.setInterval(() => drawFrame(ctx, images, scenes, durations, ((performance.now() - started) / 1000) % total, Math.min(0.45, total / 8), project.title), 66);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const renderClip = async () => {
    if (!project) return;
    stopPreview();
    const siap = readyShots();
    if (!siap.length) return setError('Belum ada keyframe untuk dirender.');
    const ctrl = new AbortController();
    abort.current = ctrl;
    setBusy(true);
    setError('');
    setProgress(0);
    setPhase('Menyiapkan animatik film…');
    try {
      const size = sizeFor(project.ratio);
      const narration = siap.map(({ shot }) => shot.dialogue || shot.narration).join(' ');
      let audioUrl: string | undefined;
      if (narration) {
        try {
          setPhase('Membuat trek narasi…');
          audioUrl = (await cloudTts(narration, 'Kore', settings)).audio;
        } catch {
          setPhase('Narasi cloud tak tersedia — animatik direkam tanpa suara, subtitle tetap ada.');
        }
      }
      setPhase('Merender animatik WebM di browser…');
      const blob = await renderReel({
        scenes: siap.map(({ shot }) => ({ url: keyframes[shot.id], caption: shot.dialogue || shot.narration, seconds: shot.seconds, camera: shot.camera })),
        width: size.width,
        height: size.height,
        audioUrl,
        title: project.title,
        onProgress: setProgress,
        signal: ctrl.signal,
      });
      const url = URL.createObjectURL(blob);
      setClip((old) => {
        if (old) URL.revokeObjectURL(old);
        return url;
      });
      setPhase(`WebM selesai: ${siap.length} shot · ${formatBytes(blob.size)}. Subtitle tersemat; sound cue lain tetap rencana produksi.`);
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
      const r = await runMediaTrial('film', project, keyframes);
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

  const exportJsonFilm = () => {
    if (!project) return;
    download(`${fileSafe(project.title)}.json`, JSON.stringify(project, null, 2), 'application/json');
    catatEkspor('JSON proyek');
  };

  const unduhLaporanProduksi = () => {
    if (!project) return;
    download(
      `${fileSafe(project.title)}-laporan-produksi.md`,
      productionManifestMarkdown(produksi, { title: project.title, source: 'Studio Film', assetChecks }),
      'text/markdown',
    );
    catatEkspor('Laporan produksi (.md)');
    setNote('Laporan produksi diunduh: konsep, status aset, hasil uji coba, dan riwayat ekspor.');
  };

  const refreshAllPrompts = () => {
    if (!project) return;
    setProject((now) => (now ? refreshFilmPrompts(now) : now));
    setNote('Semua prompt visual disegarkan dari naskah, tokoh, lokasi, kamera, dan sound terbaru.');
  };

  const exportHtml = async () => {
    if (!project) return;
    setBusy(true);
    setError('');
    setPhase('Menyematkan keyframe ke HTML mandiri…');
    try {
      const shots = filmShots(project);
      const images: (string | undefined)[] = [];
      let bytes = 0;
      let omitted = 0;
      for (const { shot } of shots) {
        const src = keyframes[shot.id];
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
      download(`${fileSafe(project.title)}-animatik.html`, filmToHtml(project, images), 'text/html');
      setNote(omitted ? `${omitted} keyframe tidak disematkan karena batas aman HTML 12 MB; gunakan ZIP untuk membawa gambarnya.` : 'HTML mandiri berisi seluruh keyframe yang tersedia.');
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
    setPhase('Mengemas naskah, shot list, dan keyframe…');
    try {
      const enc = new TextEncoder();
      const entries: { path: string; data: Uint8Array }[] = [
        { path: 'proyek.json', data: enc.encode(JSON.stringify(project, null, 2)) },
        { path: 'naskah.md', data: enc.encode(filmToMarkdown(project)) },
        { path: 'shot-list.csv', data: enc.encode(filmToShotCsv(project)) },
        { path: 'subtitle.srt', data: enc.encode(filmToSrt(project)) },
        { path: 'animatik.html', data: enc.encode(filmToHtml(project)) },
      ];
      if (produksi.active) {
        entries.push({ path: 'laporan-produksi.md', data: enc.encode(productionManifestMarkdown(produksi, { title: project.title, source: 'Studio Film', assetChecks })) });
        entries.push({ path: 'produksi.json', data: enc.encode(productionManifestJson(produksi, { title: project.title, source: 'Studio Film', assetChecks })) });
      }
      for (const { scene, shot } of filmShots(project)) {
        const src = keyframes[shot.id];
        if (!src) continue;
        const blob = await (await fetch(src)).blob();
        const ext = blob.type.includes('png') ? 'png' : blob.type.includes('webp') ? 'webp' : 'jpg';
        entries.push({ path: `keyframe/adegan-${String(scene.index + 1).padStart(2, '0')}-shot-${String(shot.index + 1).padStart(2, '0')}.${ext}`, data: new Uint8Array(await blob.arrayBuffer()) });
      }
      const zip = await buildZip(entries);
      download(`${fileSafe(project.title)}-proyek-film.zip`, new Blob([zip as unknown as BlobPart], { type: 'application/zip' }));
      setPhase(`ZIP selesai: ${entries.length} berkas · ${formatBytes(zip.length)}.`);
      catatEkspor('ZIP proyek');
    } catch (e) {
      setError((e as Error).message);
      setPhase('');
    } finally {
      setBusy(false);
    }
  };

  const info = project ? filmGenre(project.genre) : filmGenre(genre);

  return (
    <section className="flex h-full min-h-0 flex-col bg-[#090B10]">
      <WorkspaceAttachmentDock inline title="Lampiran Studio Film" />
      <div className="min-h-0 flex-1 overflow-y-auto p-4 md:p-5">
        <div className="mx-auto max-w-7xl">
          <header className="mb-4">
            <h2 className="flex items-center gap-2 text-xl font-bold text-white"><Film className="h-5 w-5 text-rose-300" /> Studio Film</h2>
            <p className="mt-1 max-w-3xl text-sm text-zinc-400">Dari ide menjadi naskah, tokoh, lokasi, shot list, keyframe, dan animatik WebM. Upload file/folder di dalam Studio. Hasilnya adalah pratinjau produksi berbasis keyframe, bukan film final dengan pemeran sungguhan.</p>
            <p className="mt-2 flex flex-wrap items-center gap-2 text-xs text-zinc-400">
              Butuh naskah drama? Buka Studio Dramina AI.
              {onSwitchTab && (
                <>
                  <button onClick={() => onSwitchTab('dramina')} className="rounded-lg border border-rose-400/40 px-2 py-0.5 text-rose-200 hover:bg-rose-500/10">Buka Studio Dramina AI</button>
                  <button onClick={() => onSwitchTab('voice')} className="rounded-lg border border-orange-400/40 px-2 py-0.5 text-orange-200 hover:bg-orange-500/10">Narasi audio? Buka Studio Suara</button>
                </>
              )}
            </p>
          </header>

          <div className="glass rounded-2xl p-4">
            <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={3} className="input resize-none" placeholder="Cerita inti, konflik, tokoh, lokasi, dan akhir yang diinginkan…" />
            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {FILM_GENRES.map((item) => (
                <button key={item.id} onClick={() => setGenre(item.id)} className={`rounded-xl border p-3 text-left transition ${genre === item.id ? 'border-rose-400/60 bg-rose-500/10 ring-1 ring-rose-400/20' : 'border-white/10 bg-black/20 hover:border-white/20'}`}>
                  <span className="block text-sm font-semibold text-zinc-100">{item.label}</span>
                  <span className="mt-0.5 block text-[10px] text-zinc-500">{item.short}</span>
                </button>
              ))}
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
              <label className="text-xs text-zinc-400">Rasio<select value={ratio} onChange={(e) => setRatio(e.target.value as FilmRatio)} className="input mt-1"><option value="16:9">Lanskap 16:9</option><option value="9:16">Vertikal 9:16</option><option value="1:1">Persegi 1:1</option></select></label>
              <label className="text-xs text-zinc-400">Adegan: {sceneCount}<input type="range" min={3} max={12} value={sceneCount} onChange={(e) => setSceneCount(Number(e.target.value))} className="mt-3 w-full accent-rose-400" /></label>
              <label className="text-xs text-zinc-400">Shot/adegan: {shotsPerScene}<input type="range" min={1} max={4} value={shotsPerScene} onChange={(e) => setShotsPerScene(Number(e.target.value))} className="mt-3 w-full accent-rose-400" /></label>
              <label className="text-xs text-zinc-400">Detik/shot: {secondsPerShot}<input type="range" min={2} max={8} value={secondsPerShot} onChange={(e) => setSecondsPerShot(Number(e.target.value))} className="mt-3 w-full accent-rose-400" /></label>
              <label className="text-xs text-zinc-400">Penyusun<select value={penyusun} onChange={(e) => setPenyusun(e.target.value as 'lokal' | 'ai')} className="input mt-1"><option value="lokal">Rakit lokal (nol kuota)</option><option value="ai">AI (kuota teks)</option></select></label>
              <div className="flex items-end"><button onClick={build} disabled={busy || Boolean(shotBusy)} className="btn btn-primary w-full disabled:opacity-50">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />} Buat proyek film</button></div>
            </div>
            <div className="mt-3 grid gap-3 lg:grid-cols-2">
              <label className="text-xs text-zinc-400">Tokoh — Nama | peran | penampilan | arc<textarea value={characterBrief} onChange={(e) => setCharacterBrief(e.target.value)} rows={3} className="input mt-1 resize-none text-xs" /></label>
              <label className="text-xs text-zinc-400">Lokasi — Nama | INT/EXT | waktu | deskripsi<textarea value={locationBrief} onChange={(e) => setLocationBrief(e.target.value)} rows={3} className="input mt-1 resize-none text-xs" /></label>
              <label className="text-xs text-zinc-400">Gaya visual<input value={style} onChange={(e) => setStyle(e.target.value)} className="input mt-1 text-xs" placeholder={info.visual} /></label>
              <label className="text-xs text-zinc-400">Nada cerita<input value={tone} onChange={(e) => setTone(e.target.value)} className="input mt-1 text-xs" placeholder={info.short} /></label>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button onClick={importProject} disabled={!attachments.some((item) => /\.json$/i.test(item.path))} className="btn btn-ghost !py-1.5 text-xs disabled:opacity-40"><FileJson className="h-3.5 w-3.5" /> Impor proyek JSON</button>
              <span className="self-center text-[10px] text-zinc-500">Gambar jadi keyframe awal; PDF/Office/TXT/MD dibaca sebagai brief.</span>
            </div>
            {(phase || progress > 0) && <div className="mt-3"><p className="text-sm text-rose-200">{phase} {progress > 0 && progress < 1 ? `(${Math.round(progress * 100)}%)` : ''}</p><div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full bg-rose-400 transition-all" style={{ width: `${Math.round(progress * 100)}%` }} /></div></div>}
            {busy && <button onClick={() => { abort.current?.abort(); setBusy(false); setShotBusy(''); setPhase('Proses dibatalkan.'); }} className="btn btn-ghost mt-2 !py-1.5 text-xs"><Pause className="h-3.5 w-3.5" /> Batalkan proses</button>}
            {note && <p className="mt-3 whitespace-pre-line text-xs leading-relaxed text-amber-200/90">{note}</p>}
            {error && <p className="mt-3 text-sm text-amber-300">{error}</p>}
          </div>

          <ProductionMode
            studio="film"
            state={produksi}
            onChange={setProduksi}
            hasSource={Boolean(project)}
            sourceSig={sourceSig}
            sourceLabel={project ? `Proyek film · ${project.scenes.length} adegan` : 'Belum ada proyek film'}
            defaultConcept={defaultConcept}
            assetChecks={assetChecks}
            assetActions={[
              { label: 'Keyframe cerita lokal', onClick: buatKeyframeLokal, disabled: busy || Boolean(shotBusy), primary: true, title: 'Buat keyframe cerita dari shot list tanpa kuota' },
              { label: 'Keyframe AI kurang', onClick: () => { void generateAll(); }, disabled: busy || Boolean(shotBusy), title: 'Buat keyframe AI untuk shot yang belum punya gambar' },
              { label: 'Segarkan prompt', onClick: refreshAllPrompts, title: 'Bangun ulang prompt visual dengan CONTINUITY dan NEGATIVE' },
              { label: 'Putar pratinjau', onClick: () => { void playPreview(); }, disabled: !ready, title: 'Putar animatik dari keyframe yang tersedia' },
            ]}
            busy={busy}
            trialBusy={trialBusy}
            onRunTrial={runProductionTrial}
            trialHint="Uji coba memeriksa naskah, kontinuitas prompt, durasi, sound cue, lalu benar-benar memuat ulang keyframe yang tersedia di peramban. Uji coba dicatat untuk konsep yang sedang terkunci."
            exportActions={[
              { id: 'zip', label: 'ZIP proyek', hint: 'Naskah, shot list, SRT, animatik, keyframe, dan laporan produksi', primary: true, onClick: () => { void exportZip(); } },
              { id: 'html', label: 'HTML mandiri', hint: 'Animatik mandiri dengan keyframe tersemat', onClick: () => { void exportHtml(); } },
              { id: 'json', label: 'JSON proyek', hint: 'Proyek film mentah untuk diimpor kembali', onClick: exportJsonFilm },
            ]}
            onDownloadManifest={unduhLaporanProduksi}
          />

          {project && (
            <>
              <div className="mt-4 glass rounded-2xl p-4">
                <div className="grid gap-3 lg:grid-cols-[1fr_1.4fr]">
                  <label className="text-xs text-zinc-400">Judul film<input value={project.title} onChange={(e) => updateProject({ title: e.target.value })} className="input mt-1" /></label>
                  <label className="text-xs text-zinc-400">Logline<textarea value={project.logline} onChange={(e) => updateProject({ logline: e.target.value })} rows={2} className="input mt-1 resize-none" /></label>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2 text-[10px] text-zinc-500"><span className="chip">{info.label}</span><span>{project.ratio}</span><span>{project.scenes.length} adegan</span><span>{totalShots} shot</span><span>{project.scenes.reduce((sum, scene) => sum + scene.seconds, 0)} detik</span><button onClick={refreshAllPrompts} className="btn btn-ghost !py-1 text-[10px]"><RefreshCw className="h-3 w-3" /> Segarkan prompt</button></div>
                <div className="mt-3 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
                  {project.characters.map((character) => (
                    <div key={character.id} className="rounded-xl border border-white/10 bg-black/20 p-3">
                      <div className="flex items-center gap-2 text-xs font-semibold text-zinc-200"><Users className="h-3.5 w-3.5 text-rose-300" />{character.name}</div>
                      <input value={character.role} onChange={(e) => updateProject({ characters: project.characters.map((c) => c.id === character.id ? { ...c, role: e.target.value } : c) })} className="input mt-2 !py-1.5 text-[11px]" aria-label={`Peran ${character.name}`} />
                      <textarea value={character.appearance} onChange={(e) => updateProject({ characters: project.characters.map((c) => c.id === character.id ? { ...c, appearance: e.target.value } : c) })} rows={2} className="input mt-2 resize-none text-[11px]" aria-label={`Penampilan ${character.name}`} />
                      <textarea value={character.arc} onChange={(e) => updateProject({ characters: project.characters.map((c) => c.id === character.id ? { ...c, arc: e.target.value } : c) })} rows={2} className="input mt-2 resize-none text-[11px]" aria-label={`Arc ${character.name}`} placeholder="Arc tokoh" />
                    </div>
                  ))}
                </div>
                <div className="mt-2 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
                  {project.locations.map((location) => (
                    <div key={location.id} className="rounded-xl border border-white/10 bg-black/20 p-3">
                      <div className="flex items-center gap-2 text-xs font-semibold text-zinc-200"><MapPin className="h-3.5 w-3.5 text-rose-300" />{location.name}</div>
                      <div className="mt-2 grid grid-cols-2 gap-2"><input value={location.setting} onChange={(e) => updateProject({ locations: project.locations.map((l) => l.id === location.id ? { ...l, setting: e.target.value } : l) })} className="input !py-1.5 text-[11px]" aria-label={`INT EXT ${location.name}`} /><input value={location.time} onChange={(e) => updateProject({ locations: project.locations.map((l) => l.id === location.id ? { ...l, time: e.target.value } : l) })} className="input !py-1.5 text-[11px]" aria-label={`Waktu ${location.name}`} /></div>
                      <textarea value={location.description} onChange={(e) => updateProject({ locations: project.locations.map((l) => l.id === location.id ? { ...l, description: e.target.value } : l) })} rows={2} className="input mt-2 resize-none text-[11px]" aria-label={`Deskripsi ${location.name}`} />
                    </div>
                  ))}
                </div>
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                <button onClick={generateAll} disabled={busy || Boolean(shotBusy) || ready === totalShots} className="btn btn-primary !py-1.5 text-xs disabled:opacity-40"><Images className="h-3.5 w-3.5" /> {ready ? 'Buat keyframe tersisa' : 'Buat semua keyframe'}</button>
                <button onClick={playPreview} className="btn btn-ghost !py-1.5 text-xs"><Play className="h-3.5 w-3.5" /> Pratinjau + narasi</button>
                <button onClick={stopPreview} className="btn btn-ghost !py-1.5 text-xs"><Pause className="h-3.5 w-3.5" /> Stop</button>
                <button onClick={renderClip} disabled={busy || !ready} className="btn btn-ghost !py-1.5 text-xs disabled:opacity-40"><Film className="h-3.5 w-3.5" /> Render WebM</button>
                <button onClick={exportJsonFilm} className="btn btn-ghost !py-1.5 text-xs"><FileJson className="h-3.5 w-3.5" /> JSON</button>
                <button onClick={() => project && download(`${fileSafe(project.title)}-naskah.md`, filmToMarkdown(project), 'text/markdown')} className="btn btn-ghost !py-1.5 text-xs"><FileText className="h-3.5 w-3.5" /> Naskah</button>
                <button onClick={() => project && download(`${fileSafe(project.title)}-shot-list.csv`, filmToShotCsv(project), 'text/csv')} className="btn btn-ghost !py-1.5 text-xs"><Table2 className="h-3.5 w-3.5" /> Shot list</button>
                <button onClick={() => project && download(`${fileSafe(project.title)}.srt`, filmToSrt(project), 'application/x-subrip')} className="btn btn-ghost !py-1.5 text-xs"><FileText className="h-3.5 w-3.5" /> SRT</button>
                <button onClick={exportHtml} disabled={busy} className="btn btn-ghost !py-1.5 text-xs disabled:opacity-40"><FileText className="h-3.5 w-3.5" /> HTML</button>
                <button onClick={exportZip} disabled={busy} className="btn btn-primary !py-1.5 text-xs disabled:opacity-40"><Archive className="h-3.5 w-3.5" /> ZIP proyek</button>
                {clip && <a href={clip} download={`${fileSafe(project.title)}-animatik.webm`} className="btn btn-primary !py-1.5 text-xs"><Download className="h-3.5 w-3.5" /> Simpan WebM</a>}
              </div>

              <div className="mt-4 grid gap-4 xl:grid-cols-[0.9fr_1.1fr]">
                <div className="glass rounded-2xl p-3">
                  <canvas ref={canvasRef} className="w-full rounded-xl border border-white/10 bg-black" />
                  {clip && <video src={clip} controls className="mt-3 w-full rounded-xl" />}
                  <p className="mt-2 text-[10px] leading-relaxed text-zinc-500">Pratinjau dan WebM memakai keyframe yang sama. Gerak berasal dari kamera virtual; sound cue adalah rencana produksi, bukan desain suara final.</p>
                </div>
                <div className="space-y-3">
                  {project.scenes.map((scene) => (
                    <article key={scene.id} className="rounded-2xl border border-white/10 bg-[#0d121c] p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <input value={scene.heading} onChange={(e) => updateScene(scene.id, { heading: e.target.value })} className="min-w-0 flex-1 bg-transparent text-sm font-semibold text-white outline-none" aria-label={`Slugline adegan ${scene.index + 1}`} />
                        <span className="text-[10px] text-zinc-500">#{scene.index + 1} · {scene.seconds}s</span>
                        <button onClick={() => removeScene(scene.id)} disabled={project.scenes.length <= 3} className="rounded p-1 text-zinc-600 hover:bg-rose-500/10 hover:text-rose-300 disabled:opacity-20" title="Hapus adegan"><Trash2 className="h-3.5 w-3.5" /></button>
                      </div>
                      <div className="mt-2 grid gap-2 sm:grid-cols-3">
                        <label className="text-[10px] text-zinc-500">Lokasi<select value={scene.locationId} onChange={(e) => updateScene(scene.id, { locationId: e.target.value })} className="input mt-1 !py-1.5 text-[11px]">{project.locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select></label>
                        <label className="text-[10px] text-zinc-500">Waktu<input value={scene.time} onChange={(e) => updateScene(scene.id, { time: e.target.value })} className="input mt-1 !py-1.5 text-[11px]" /></label>
                        <label className="text-[10px] text-zinc-500">Transisi<select value={scene.transition} onChange={(e) => updateScene(scene.id, { transition: e.target.value })} className="input mt-1 !py-1.5 text-[11px]"><option value="CUT">CUT</option><option value="FADE IN">FADE IN</option><option value="FADE OUT">FADE OUT</option><option value="DISSOLVE">DISSOLVE</option><option value="SMASH CUT">SMASH CUT</option></select></label>
                      </div>
                      <label className="mt-2 block text-[10px] text-zinc-500">Beat<input value={scene.beat} onChange={(e) => updateScene(scene.id, { beat: e.target.value })} className="input mt-1 !py-1.5 text-[11px]" /></label>
                      <div className="mt-2 grid gap-2 lg:grid-cols-2">
                        <label className="text-[10px] text-zinc-500">Aksi adegan<textarea value={scene.action} onChange={(e) => updateScene(scene.id, { action: e.target.value })} rows={2} className="input mt-1 resize-none text-xs" /></label>
                        <label className="text-[10px] text-zinc-500">Dialog adegan<textarea value={scene.dialogue} onChange={(e) => updateScene(scene.id, { dialogue: e.target.value })} rows={2} className="input mt-1 resize-none text-xs" /></label>
                        <label className="text-[10px] text-zinc-500">Narasi<textarea value={scene.narration} onChange={(e) => updateScene(scene.id, { narration: e.target.value })} rows={2} className="input mt-1 resize-none text-xs" /></label>
                        <label className="text-[10px] text-zinc-500">Sound cue<textarea value={scene.sound} onChange={(e) => updateScene(scene.id, { sound: e.target.value })} rows={2} className="input mt-1 resize-none text-xs" /></label>
                      </div>
                      <div className="mt-3 space-y-2">
                        {scene.shots.map((shot) => (
                          <div key={shot.id} className="rounded-xl border border-white/10 bg-black/25 p-2.5">
                            <div className="flex gap-3">
                              <div className="h-20 w-28 shrink-0 overflow-hidden rounded-lg border border-white/10 bg-black/40">
                                {keyframes[shot.id] ? <img src={keyframes[shot.id]} alt={`Keyframe ${scene.index + 1}.${shot.index + 1}`} className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center text-[10px] text-zinc-600">belum ada<br />keyframe</div>}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2"><span className="text-xs font-semibold text-zinc-200">Shot {shot.index + 1}</span><select value={shot.size} onChange={(e) => updateShot(scene.id, shot.id, { size: e.target.value as ShotSize })} className="rounded-lg bg-white/5 px-2 py-1 text-[10px] text-zinc-300 outline-none ring-1 ring-white/10">{SHOT_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}</select><label className="text-[10px] text-zinc-500">Detik<input type="number" min={2} max={8} value={shot.seconds} onChange={(e) => updateShot(scene.id, shot.id, { seconds: Math.max(2, Math.min(8, Number(e.target.value) || 2)) })} className="input ml-1 !w-14 !py-1 text-[10px]" /></label><button onClick={() => generateShot(scene, shot)} disabled={busy || Boolean(shotBusy)} className="btn btn-ghost !px-2 !py-1 text-[10px] disabled:opacity-40">{shotBusy === shot.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Images className="h-3 w-3" />} {keyframes[shot.id] ? 'Buat ulang' : 'Keyframe'}</button><button onClick={() => removeShot(scene.id, shot.id)} disabled={scene.shots.length <= 1} className="ml-auto rounded p-1 text-zinc-600 hover:bg-rose-500/10 hover:text-rose-300 disabled:opacity-20" title="Hapus shot"><Trash2 className="h-3 w-3" /></button></div>
                                <label className="mt-2 block text-[10px] text-zinc-500">Kamera<input value={shot.camera} onChange={(e) => updateShot(scene.id, shot.id, { camera: e.target.value })} className="input mt-1 !py-1.5 text-[11px]" /></label>
                              </div>
                            </div>
                            <div className="mt-2 grid gap-2 lg:grid-cols-2">
                              <label className="text-[10px] text-zinc-500">Aksi shot<textarea value={shot.action} onChange={(e) => updateShot(scene.id, shot.id, { action: e.target.value })} rows={2} className="input mt-1 resize-none text-[11px]" /></label>
                              <label className="text-[10px] text-zinc-500">Dialog shot<textarea value={shot.dialogue} onChange={(e) => updateShot(scene.id, shot.id, { dialogue: e.target.value })} rows={2} className="input mt-1 resize-none text-[11px]" /></label>
                              <label className="text-[10px] text-zinc-500">Narasi shot<textarea value={shot.narration} onChange={(e) => updateShot(scene.id, shot.id, { narration: e.target.value })} rows={2} className="input mt-1 resize-none text-[11px]" /></label>
                              <label className="text-[10px] text-zinc-500">Sound shot<textarea value={shot.sound} onChange={(e) => updateShot(scene.id, shot.id, { sound: e.target.value })} rows={2} className="input mt-1 resize-none text-[11px]" /></label>
                            </div>
                            <label className="mt-2 block text-[10px] text-zinc-500">Prompt visual<textarea value={shot.prompt} onChange={(e) => updateShot(scene.id, shot.id, { prompt: e.target.value })} rows={4} className="input mt-1 resize-y font-mono text-[10px] leading-relaxed" /></label>
                          </div>
                        ))}
                        <button onClick={() => addShot(scene.id)} disabled={scene.shots.length >= 4} className="btn btn-ghost w-full justify-center !py-1.5 text-[10px] disabled:opacity-30"><Plus className="h-3 w-3" /> Tambah shot</button>
                      </div>
                    </article>
                  ))}
                  <button onClick={addScene} disabled={project.scenes.length >= 12} className="btn btn-ghost w-full justify-center !py-2 text-xs disabled:opacity-30"><Plus className="h-3.5 w-3.5" /> Tambah adegan</button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
