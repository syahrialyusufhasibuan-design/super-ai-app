'use client';

/**
 * Studio Game: rakit game 3D, lalu mainkan di perangkat ini juga.
 *
 * Model hanya mengisi spesifikasi (genre, dunia, pemain, tujuan). Mesin WebGL-nya sudah ada di
 * src/lib/game-engine.ts dan berjalan sungguhan di iframe, jadi fitur ini tetap gratis: tanpa AI
 * pun spesifikasi dirakit dari kata kunci. "Uji Game" memeriksa bahwa kanvas benar-benar bergerak,
 * input diterima, dan jam permainan maju — bukan hanya bahwa HTML-nya dimuat.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Boxes,
  Check,
  Copy,
  Download,
  FileJson,
  FileText,
  FolderOpen,
  Gamepad2,
  Gauge,
  Link2,
  Loader2,
  Maximize2,
  Palette,
  Paperclip,
  Pause,
  Play,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { attachmentsOf, streamChat } from '@/lib/client';
import { attachmentName, filesFromDataTransfer, mergeAttachments, readAttachments, type PickedAttachment } from '@/lib/attachments';
import { useWorkspaceAttachments, WorkspaceAttachmentDock } from './WorkspaceAttachments';
import AttachmentUseButton from '@/components/AttachmentUseButton';
import { parseContract } from '@/lib/contract';
import {
  GENRES,
  GAME_STARTERS,
  THEMES,
  cleanGame,
  gameHtml,
  pfJarak,
  pfJangkau,
  pfKoin,
  specFromPrompt,
  specSummary,
  type GameGenre,
  type GamePalette,
  type GameSpec,
  type GameTheme,
} from '@/lib/game';
import { gameQaHeadline, runGameQa } from '@/lib/game-qa';
import type { QaStep } from '@/lib/app-qa';
import { loadGames, recordGameScore, removeGame, restoreGame, saveGame, type SavedGame } from '@/lib/game-store';
import { useStudioUndo } from '@/lib/studio-undo';
import { makePreviewDoc, openBridge, runInPreview } from '@/lib/app-bridge';
import { download } from '@/lib/store';
import { makeShareLink } from '@/lib/share';
import { usePromptSeed } from '@/lib/hooks';
import { useStudioSendResult } from './SendToServiceBar';
import ProductionMode, { useProductionState } from './ProductionMode';
import {
  gameAssetChecks,
  gameConcept,
  hashProduction,
  productionManifestMarkdown,
  recordExport,
  recordTrial,
  type ProductionTrialStep,
} from '@/lib/production';
import { fileToText, loadImage } from '@/lib/browser-ai';
import { formatBytes } from '@/lib/storage-meter';
import type { PromptSeed, Settings } from '@/lib/types';

interface LiveState {
  genre: string;
  state: string;
  score: number;
  best: number;
  hp: number;
  maxHp: number;
  wave: number;
  lap: number;
  cp: number;
  coins: number;
  time: number;
  fps: number;
  mult: number;
  speed: number;
  opp: number | null;
  oppMax: number | null;
  meter: number | null;
  round: number | null;
  wins: number[] | null;
  combo: number | null;
  petak: number | null;
  pijak: number | null;
  jatuh: number | null;
  injak: number | null;
  kunci: boolean | null;
  tanah: boolean | null;
}

const MAKS_LAMPIRAN = 8;
const MAKS_TOTAL_LAMPIRAN = 6 * 1024 * 1024;
const PALET_LABEL: { key: keyof GamePalette; label: string }[] = [
  { key: 'sky', label: 'Langit' },
  { key: 'fog', label: 'Kabut' },
  { key: 'ground', label: 'Tanah' },
  { key: 'accent', label: 'Aksen' },
];
const PROFIL_PERFORMA = [
  { id: 'ringan', label: 'Ringan', quality: 'rendah', density: 0.5, viewDistance: 110, note: 'HP/laptop lemah' },
  { id: 'seimbang', label: 'Seimbang', quality: 'sedang', density: 0.8, viewDistance: 210, note: 'Default nyaman' },
  { id: 'sinematik', label: 'Sinematik', quality: 'tinggi', density: 1, viewDistance: 320, note: 'Perangkat kuat' },
] as const;

const WEATHER: { id: string; label: string }[] = [
  { id: 'clear', label: 'Cerah' },
  { id: 'rain', label: 'Hujan' },
  { id: 'snow', label: 'Salju' },
];

/** Dunia mana pun yang dibaca mesin; caption ini menyebut efek nyatanya per genre. */
const catatanDunia: Record<GameGenre, string> = {
  arena: 'Ukuran dunia = diameter arena (R). Perbukitan membentuk kontur, kepadatan menebar properti (maks 1400 × nilai × kualitas), jarak pandang memotong kabut.',
  runner: 'Ukuran dunia menentukan panjang lintasan (loop ≈ 0,55 × setengahnya); perbukitan membuat tebing naik-turun, kepadatan menebar properti di tepi jalur.',
  race: 'Ukuran dunia = diameter sirkuit (radius tikungan ≈ 0,62 × setengahnya). Perbukitan menambah kemiringan trek, kepadatan menebar properti di sekeliling trek.',
  explore: 'Ukuran dunia = lebar peta terbuka; kristal dan drone disebar di dalam radius ini, jadi memperkecil dunia merapatkan semuanya.',
  duel: 'Panggung duel selebar ±batas panggung; ukuran dunia hanya menentukan seberapa jauh latar belakang terisi, perbukitan memiringkan lantai duel.',
  platform: 'Ukuran dunia harus menampung lintasan (≈ jumlah pijakan × jarak antar papan + 16 m). Nilai di bawah itu dinaikkan sendiri oleh pembersih spesifikasi.',
};

const slug = (s: string) =>
  (
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'game'
  );

const numSet = (v: string, lo: number, hi: number, dflt: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt;
};

function looksLikeGameSpec(text: string): boolean {
  const raw = parseContract<unknown>(text);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  return ['genre', 'world', 'player', 'enemies'].some((k) => k in raw);
}

const rgbHex = (r: number, g: number, b: number) =>
  `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;

function parseHex(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function campurHex(a: string, b: string, t: number): string {
  const x = parseHex(a);
  const y = parseHex(b);
  return rgbHex(x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t);
}

function terangHex(hex: string, faktor: number): string {
  return rgbHex(...(parseHex(hex).map((v) => v * faktor) as [number, number, number]));
}

async function paletteDariGambar(src: string): Promise<GamePalette> {
  const img = await loadImage(src);
  const canvas = document.createElement('canvas');
  canvas.width = 48;
  canvas.height = 48;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Kanvas palet tidak tersedia.');
  ctx.drawImage(img, 0, 0, 48, 48);
  const data = ctx.getImageData(0, 0, 48, 48).data;
  const buckets = new Map<number, { n: number; r: number; g: number; b: number }>();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 180) continue;
    const r = Math.min(7, Math.round(data[i] / 32));
    const g = Math.min(7, Math.round(data[i + 1] / 32));
    const b = Math.min(7, Math.round(data[i + 2] / 32));
    const key = (r << 6) | (g << 3) | b;
    const row = buckets.get(key) || { n: 0, r: 0, g: 0, b: 0 };
    row.n++;
    row.r += data[i];
    row.g += data[i + 1];
    row.b += data[i + 2];
    buckets.set(key, row);
  }
  const kandidat = Array.from(buckets.values())
    .sort((a, b) => b.n - a.n)
    .map((v) => rgbHex(v.r / v.n, v.g / v.n, v.b / v.n));
  if (!kandidat.length) throw new Error('Gambar tidak memiliki warna yang bisa dipakai.');
  const pilihan: string[] = [];
  for (const hex of kandidat) {
    const rgb = parseHex(hex);
    if (pilihan.every((p) => {
      const q = parseHex(p);
      return Math.hypot(rgb[0] - q[0], rgb[1] - q[1], rgb[2] - q[2]) > 42;
    })) pilihan.push(hex);
    if (pilihan.length === 4) break;
  }
  while (pilihan.length < 4) pilihan.push(campurHex(pilihan[0], '#dbeafe', pilihan.length * 0.18));
  const terang = (hex: string) => {
    const [r, g, b] = parseHex(hex);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const urut = [...pilihan].sort((a, b) => terang(a) - terang(b));
  const ground = terangHex(urut[0], 0.78);
  const sky = terangHex(urut[urut.length - 1], 1.12);
  const accent = [...pilihan].sort((a, b) => {
    const sat = (hex: string) => {
      const rgb = parseHex(hex);
      return Math.max(...rgb) - Math.min(...rgb);
    };
    return sat(b) - sat(a);
  })[0];
  return { sky, fog: campurHex(sky, '#dbeafe', 0.24), ground, accent };
}

export default function GameStudio({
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
  const { attachments, setAttachments } = useWorkspaceAttachments();
  const [prompt, setPrompt] = useState('Game lari tanpa akhir di kota neon, hujan, hindari rintangan, kumpulkan koin.');
  const [spec, setSpec] = useState<GameSpec | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [problems, setProblems] = useState<string[]>([]);
  const [live, setLive] = useState<string>('');
  const [state, setState] = useState<LiveState | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const [qa, setQa] = useState<{ steps: QaStep[]; errors: string[]; headline: string } | null>(null);
  const [qaBusy, setQaBusy] = useState(false);
  const [saved, setSaved] = useState<SavedGame[]>([]);
  const { pushUndo } = useStudioUndo();
  const [readingFiles, setReadingFiles] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [produksi, setProduksi] = useProductionState('game');

  const sourceSig = useMemo(
    () =>
      spec
        ? hashProduction(
            JSON.stringify({
              title: spec.title, genre: spec.genre, objective: spec.objective, goal: spec.goal, timeLimit: spec.timeLimit,
              difficulty: spec.difficulty, powerups: spec.powerups, quality: spec.quality, world: spec.world,
              player: spec.player, enemies: spec.enemies, fight: spec.fight, platform: spec.platform,
            }),
          )
        : '',
    [spec],
  );
  const defaultConcept = useMemo(() => (spec ? gameConcept(spec, prompt) : null), [spec, prompt]);
  const assetChecks = useMemo(() => (spec ? gameAssetChecks(spec, Boolean(live)) : []), [spec, live]);

  useStudioSendResult({
    studio: 'game',
    title: spec?.title || 'Studio Game',
    brief: prompt.slice(0, 4000),
    fileName: `${slug(spec?.title || 'game')}.html`,
    mime: 'text/html',
    content: spec ? gameHtml(spec) : '',
  });
  const frame = useRef<HTMLIFrameElement | null>(null);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const folderInput = useRef<HTMLInputElement | null>(null);
  const jsonInput = useRef<HTMLInputElement | null>(null);
  const autoStart = useRef(false);
  const prevStatus = useRef('siap');

  const files = useMemo(() => {
    let total = 0;
    const picked: PickedAttachment[] = [];
    for (const item of attachments) {
      if (!item.dataUrl && !item.text) continue;
      if (picked.length >= MAKS_LAMPIRAN || total + item.file.size > MAKS_TOTAL_LAMPIRAN) continue;
      total += item.file.size;
      picked.push(item);
    }
    return picked;
  }, [attachments]);

  useEffect(() => setSaved(loadGames()), []);

  const hapusLampiran = (item: PickedAttachment) => {
    const previous = attachments;
    setAttachments((prev) => prev.filter((x) => x !== item));
    pushUndo('Lampiran game dihapus', () => setAttachments(previous));
  };

  const hapusGame = (game: SavedGame) => {
    setSaved(removeGame(game.id));
    pushUndo('Game tersimpan dihapus', () => {
      setSaved(restoreGame(game));
    });
  };

  // Spesifikasi terakhir dibuka lagi supaya panel tidak mulai dari kosong.
  useEffect(() => {
    const list = loadGames();
    if (list.length && !spec) {
      const { spec: s } = cleanGame(list[0].spec);
      if (s) setSpec(s);
    }
  }, [spec]);

  /** Main Cepat memasang pratinjau seketika; perubahan slider lain tetap ditahan supaya tidak memotong permainan. */
  useEffect(() => {
    if (!spec) return;
    const mount = () => {
      setLive(makePreviewDoc(gameHtml(spec), { ls: {}, ss: {} }));
      setState(null);
      setLogs([]);
      setQa(null);
    };
    if (autoStart.current) {
      mount();
      return;
    }
    const t = setTimeout(mount, 420);
    return () => clearTimeout(t);
  }, [spec]);

  const commandPreview = useCallback((source: string) => {
    const win = frame.current?.contentWindow;
    if (!win) return;
    void runInPreview(win, source, 5_000)
      .then((r) => {
        if (!r.ok) setError(`Pratinjau belum merespons: ${r.detail}`);
      })
      .catch((e: unknown) => setError((e as Error).message || 'Perintah pratinjau gagal.'));
  }, []);

  const handlePreviewLoad = () => {
    if (!autoStart.current) return;
    autoStart.current = false;
    window.setTimeout(() => {
      commandPreview(`(function () { var g = window.game; if (!g || !g.start) return 'mesin belum siap'; g.start(); return 'main'; })()`);
    }, 80);
  };

  useEffect(() => {
    const close = openBridge(() => frame.current?.contentWindow || null, {
      onLog: (e) => setLogs((l) => [...l.slice(-40), `${e.level}: ${e.text}`]),
      onError: (t) => setLogs((l) => [...l.slice(-40), `error: ${t}`]),
    });
    const msg = (ev: MessageEvent) => {
      const d = ev.data as { superaiGame?: LiveState } | null;
      if (d && d.superaiGame) setState(d.superaiGame);
    };
    window.addEventListener('message', msg);
    return () => {
      close();
      window.removeEventListener('message', msg);
    };
  }, []);

  const addFiles = async (list: FileList | File[] | null) => {
    if (!list?.length || readingFiles) return;
    setReadingFiles(true);
    try {
      const used = files.reduce((n, item) => n + item.file.size, 0);
      const result = await readAttachments(list, {
        maxFiles: Math.max(0, MAKS_LAMPIRAN - files.length),
        maxTotalBytes: Math.max(0, MAKS_TOTAL_LAMPIRAN - used),
        allowBinary: false,
      });
      setAttachments((now) => mergeAttachments(now, result.items));
      setError(result.errors.join('\n'));
    } catch (e) {
      setError((e as Error).message || 'Lampiran game gagal dibaca.');
    } finally {
      setReadingFiles(false);
    }
  };

  const importSpecText = (text: string, nama = 'spesifikasi') => {
    if (!looksLikeGameSpec(text)) {
      setError(`«${nama}» bukan spesifikasi game. Gunakan JSON ekspor yang memiliki genre/world/player.`);
      return;
    }
    const { spec: s, problems: p } = cleanGame(parseContract<unknown>(text));
    if (!s) {
      setError(`Spesifikasi «${nama}» tidak bisa dibersihkan oleh mesin.`);
      return;
    }
    autoStart.current = false;
    setSpec(s);
    setProblems(p);
    setError('');
    setNote(`Spesifikasi «${nama}» diimpor.`);
  };

  const applyImagePalette = async () => {
    if (!spec) return;
    const image = files.find((a) => a.dataUrl);
    if (!image?.dataUrl) {
      setError('Unggah gambar dulu, lalu palet warnanya bisa diambil di sini.');
      return;
    }
    try {
      const palette = await paletteDariGambar(image.dataUrl);
      onSpec({ ...spec, world: { ...spec.world, palette } });
      setNote(`Palet diambil dari «${attachmentName(image)}».`);
    } catch (e) {
      setError((e as Error).message || 'Warna gambar tidak bisa dibaca.');
    }
  };

  const assembleLocal = async (): Promise<{ spec: GameSpec; catatan: string }> => {
    const json = files.find((a) => /\.json$/i.test(a.file.name) && a.text && looksLikeGameSpec(a.text));
    let next: GameSpec;
    if (json?.text) {
      const { spec: s } = cleanGame(parseContract<unknown>(json.text));
      if (!s) throw new Error(`JSON «${json.file.name}» tidak valid.`);
      next = s;
    } else {
      const namaPrompt = prompt.trim() || (files.length === 1 ? files[0].file.name.replace(/\.[^.]+$/, '') : 'Game dari lampiran');
      const bahan = files.flatMap((a) => (a.text ? [`LAMPIRAN ${attachmentName(a)}:\n${a.text}`] : []));
      next = specFromPrompt([namaPrompt, ...bahan].join('\n\n').slice(0, 60_000));
    }
    const image = files.find((a) => a.dataUrl);
    if (image?.dataUrl) {
      try {
        next = { ...next, world: { ...next.world, palette: await paletteDariGambar(image.dataUrl) } };
      } catch {
        /* Prompt tetap dipakai mesin; kegagalan sampel warna tidak boleh membatalkan game. */
      }
    }
    return {
      spec: next,
      catatan: json?.text
        ? `«${next.title}» diimpor dari ${attachmentName(json)}${image ? ' dengan palet gambar' : ''}.`
        : `«${next.title}» dirakit lokal${image ? ' dengan palet gambar' : ''}, nol kuota.`,
    };
  };

  const ask = useCallback(
    async (extra: string): Promise<string> => {
      let acc = '';
      let fail = '';
      await streamChat(
        {
          messages: [{ role: 'user', content: `IDE GAME:\n${prompt.trim()}${extra}` }],
          mode: 'game',
          settings: { ...settings, maxTokens: Math.max(settings.maxTokens || 0, 1600) },
          attachments: attachmentsOf(files),
        },
        {
          onDelta: (chunk) => {
            acc += chunk;
          },
          onError: (message, retryAfterMs) => {
            fail = message;
            if (retryAfterMs && onQuota) onQuota(retryAfterMs);
          },
          onDone: () => {},
        },
        AbortSignal.timeout(90_000),
      );
      if (fail) throw new Error(fail);
      return acc;
    },
    [prompt, settings, onQuota, files],
  );

  const build = async () => {
    if ((!prompt.trim() && !files.length) || busy || readingFiles) return;
    setBusy(true);
    autoStart.current = false;
    setError('');
    setNote('');
    setProblems([]);
    try {
      let raw = '';
      try {
        raw = await ask('');
      } catch (e) {
        const local = await assembleLocal();
        setSpec(local.spec);
        setProblems([`AI tidak tersedia (${(e as Error).message}). Spesifikasi dirakit dari prompt dan lampiran.`]);
        setNote(`${local.catatan} Siap dimainkan tanpa AI.`);
        return;
      }
      const { spec: s, problems: p } = cleanGame(parseContract<unknown>(raw));
      setSpec(s);
      setProblems(p);
      setNote(s ? `«${s.title}» dirakit AI. Klik kanvas lalu mainkan.` : 'Spesifikasi tidak terbaca.');
    } catch (e) {
      setError((e as Error).message || 'Gagal merakit game.');
    } finally {
      setBusy(false);
    }
  };

  const buildLocal = async () => {
    if ((!prompt.trim() && !files.length) || busy || readingFiles) return;
    setBusy(true);
    setError('');
    try {
      const local = await assembleLocal();
      autoStart.current = false;
      setSpec(local.spec);
      setProblems([]);
      setNote(local.catatan);
    } catch (e) {
      setError((e as Error).message || 'Gagal merakit lokal.');
    } finally {
      setBusy(false);
    }
  };

  const quickRun = async () => {
    if ((!prompt.trim() && !files.length) || busy || readingFiles) return;
    setBusy(true);
    setError('');
    setProblems([]);
    try {
      const local = await assembleLocal();
      autoStart.current = true;
      setSpec(local.spec);
      setNote(`${local.catatan} Main Cepat membukanya langsung.`);
    } catch (e) {
      setError((e as Error).message || 'Main Cepat gagal menyiapkan game.');
    } finally {
      setBusy(false);
    }
  };

  const revise = async () => {
    if (!spec || busy || readingFiles) return;
    setBusy(true);
    autoStart.current = false;
    setError('');
    try {
      const raw = await ask(`\n\nSPESIFIKASI SEKARANG (ubah sesuai permintaan di atas, kirim utuh):\n${JSON.stringify(spec, null, 1)}`);
      const { spec: s, problems: p } = cleanGame(parseContract<unknown>(raw));
      setSpec(s);
      setProblems(p);
      setNote(s ? 'Spesifikasi direvisi AI.' : 'Revisi tidak terbaca; spesifikasi lama dipakai.');
    } catch (e) {
      setError((e as Error).message || 'Revisi gagal.');
    } finally {
      setBusy(false);
    }
  };

  const patch = (p: Partial<GameSpec>) => setSpec((s) => (s ? { ...s, ...p } : s));

  /**
   * Semua perubahan angka lewat cleanGame supaya tampilan tidak pernah menampilkan keadaan yang
   * diam-diam ditambal mesin (target koin > koin yang disebar, celah > jangkauan lompatan, dll).
   */
  const onSpec = (next: GameSpec) => {
    const { spec: bersih, problems } = cleanGame(next);
    if (!bersih) return;
    setSpec(bersih);
    setProblems(problems);
  };

  const runQa = async () => {
    if (!spec || qaBusy) return;
    setQaBusy(true);
    try {
      const r = await runGameQa(frame.current?.contentWindow || null);
      const headline = gameQaHeadline(r.steps, r.errors);
      setQa({ steps: r.steps, errors: r.errors, headline });
      const steps: ProductionTrialStep[] = r.steps.map((s) => ({ name: s.name, ok: s.ok, detail: s.detail, blocking: s.kind !== 'info' }));
      if (r.errors.length) steps.push({ name: 'Galat konsol', ok: false, detail: r.errors.slice(0, 3).join(' · '), blocking: true });
      const ok = steps.every((s) => (s.blocking === false ? true : s.ok));
      setProduksi((prev) => {
        // Uji dari toolbar hanya dicatat saat mode produksi aktif di tahap Uji coba dan konsep terkunci.
        if (!prev.active || !prev.conceptLockedAt || prev.stage !== 'uji') return prev;
        return recordTrial(prev, { ok, summary: headline, steps });
      });
    } finally {
      setQaBusy(false);
    }
  };

  // Skor terbaik dicatat saat permainan selesai, bukan tiap detik.
  useEffect(() => {
    if (!state || !spec) return;
    if (state.state !== prevStatus.current && (state.state === 'kalah' || state.state === 'menang')) {
      recordGameScore(spec, Math.max(state.best, state.score));
      setSaved(loadGames());
      setNote(`Permainan selesai (${state.state}). Skor ${state.score}, terbaik ${Math.max(state.best, state.score)}.`);
    }
    prevStatus.current = state.state;
  }, [state, spec]);

  const genre = GENRES.find((g) => g.id === (spec?.genre as GameGenre)) || GENRES[0];
  const playing = state && state.state === 'main';

  const unduhGameHtml = () => {
    if (!spec) return;
    download(`${slug(spec.title)}.html`, gameHtml(spec), 'text/html');
    setNote('Berkas HTML mandiri diunduh: gamenya tetap jalan offline tanpa server.');
    setProduksi((prev) => recordExport(prev, 'Game HTML mandiri'));
  };

  const unduhLaporanProduksi = () => {
    if (!spec) return;
    const md = productionManifestMarkdown(produksi, {
      title: spec.title,
      source: `Spesifikasi game ${genre.label} · ${spec.world.size} m`,
      assetChecks,
    });
    download(`${slug(spec.title)}-laporan-produksi.md`, md, 'text/markdown');
    setProduksi((prev) => recordExport(prev, 'Laporan produksi (.md)'));
    setNote('Laporan produksi diunduh: konsep, status aset, hasil uji coba, dan riwayat ekspor.');
  };

  const chips = useMemo(() => {
    if (!state) return [];
    const out: { k: string; v: string }[] = [
      { k: 'status', v: state.state },
      { k: 'skor', v: String(state.score) },
      { k: 'terbaik', v: String(state.best) },
      { k: 'nyawa', v: `${state.hp}/${state.maxHp}` },
      { k: 'waktu', v: `${state.time.toFixed(1)} dtk` },
      { k: 'fps', v: String(state.fps) },
    ];
    if (state.genre === 'arena') out.push({ k: 'gelombang', v: String(state.wave) }, { k: 'kali', v: `x${state.mult}` });
    if (state.genre === 'runner') out.push({ k: 'meter', v: String(Math.floor(state.score / 10)) }, { k: 'koin', v: String(state.coins) });
    if (state.genre === 'race') out.push({ k: 'putaran', v: String(state.lap) }, { k: 'checkpoint', v: `${state.cp}/10` }, { k: 'kecepatan', v: `${state.speed} km/j` });
    if (state.genre === 'explore') out.push({ k: 'kristal', v: String(state.coins) });
    if (state.genre === 'platform')
      out.push(
        { k: 'pijak', v: `${state.pijak ?? 0}/${state.petak ?? 0}` },
        { k: 'jatuh', v: String(state.jatuh ?? 0) },
        { k: 'slime diinjak', v: String(state.injak ?? 0) },
        { k: 'gerbang', v: state.kunci ? 'terbuka' : 'terkunci' },
      );
    if (state.genre === 'duel')
      out.push(
        { k: 'nyawa lawan', v: `${state.opp ?? '-'}/${state.oppMax ?? '-'}` },
        { k: 'ronde', v: String(state.round) },
        { k: 'dimenangkan', v: (state.wins || []).join(' : ') },
        { k: 'meter jurus', v: `${state.meter ?? 0}%` },
        { k: 'kombo', v: `x${state.combo ?? 0}` },
      );
    return out;
  }, [state]);

  return (
    <section className="flex h-full min-h-0 flex-col bg-[#090B10]">
      <WorkspaceAttachmentDock inline title="Lampiran Studio Game" />
      <header className="flex items-center gap-2 border-b border-white/5 px-4 py-3">
        <Gamepad2 className="h-5 w-5 text-orange-400" />
        <div>
          <h2 className="text-sm font-semibold tracking-tight">Studio Game</h2>
          <p className="text-[11px] text-zinc-500">Mesin 3D WebGL tanpa dependensi — dirakit dari prompt, dimainkan dan diuji di perangkat ini</p>
        </div>
        {spec && <span className="ml-auto rounded-full bg-white/5 px-2.5 py-1 text-[11px] text-zinc-300">{genre.label}</span>}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <div className="mx-auto grid max-w-7xl gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
          <div className="space-y-3">
            <div className="rounded-2xl border border-white/5 bg-[#0F141E] p-3">
              <textarea
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                rows={3}
                placeholder="Ceritakan gamenya: dunia, tujuan, suasana, tingkat kesulitan."
                className="input w-full resize-none text-sm"
              />
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <AttachmentUseButton
                  onlyText
                  onUse={(text) => setPrompt(text)}
                  onUsed={(count) => setNote(`Isi ${count} lampiran dimuat ke prompt game.`)}
                />
                <span className="text-[10px] text-zinc-600">Teks lampiran mengisi prompt; gambar tetap jadi aset game.</span>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {GAME_STARTERS.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => {
                      setPrompt(s.hint + ' — ' + s.label);
                      const { spec: built } = cleanGame(s.spec as unknown);
                      if (built) setSpec(built);
                    }}
                    className="rounded-full bg-white/5 px-2.5 py-1 text-[11px] text-zinc-300 ring-1 ring-white/10 hover:bg-white/10"
                    title={s.hint}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button
                  onClick={quickRun}
                  disabled={busy || readingFiles || (!prompt.trim() && !files.length)}
                  className="btn flex items-center gap-1.5 bg-emerald-500 text-xs text-emerald-950 hover:bg-emerald-400 disabled:opacity-40"
                  title="Rakit lokal lalu langsung memulai permainan tanpa menunggu AI"
                >
                  {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />} Main Cepat
                </button>
                <button onClick={build} disabled={busy || readingFiles || (!prompt.trim() && !files.length)} className="btn btn-primary flex items-center gap-1.5 text-xs disabled:opacity-40">
                  {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wand2 className="h-3.5 w-3.5" />} Rakit dengan AI
                </button>
                <button onClick={buildLocal} disabled={busy || readingFiles || (!prompt.trim() && !files.length)} className="btn btn-ghost flex items-center gap-1.5 text-xs disabled:opacity-40">
                  <Sparkles className="h-3.5 w-3.5" /> Rakit lokal (nol kuota)
                </button>
                {spec && (
                  <button onClick={revise} disabled={busy || readingFiles} className="btn btn-ghost flex items-center gap-1.5 text-xs disabled:opacity-40">
                    <RefreshCw className="h-3.5 w-3.5" /> Revisi
                  </button>
                )}
              </div>

              <div
                onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  if (readingFiles) return;
                  setReadingFiles(true);
                  void filesFromDataTransfer(e.dataTransfer)
                    .then((dropped) => addFiles(dropped))
                    .catch((e) => setError((e as Error).message || 'Folder gagal dibaca.'))
                    .finally(() => setReadingFiles(false));
                }}
                className={`mt-3 rounded-xl border border-dashed px-3 py-2.5 transition ${dragging ? 'border-orange-400 bg-orange-500/10' : 'border-white/10 bg-black/10'}`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <button onClick={() => fileInput.current?.click()} disabled={readingFiles} className="btn btn-ghost flex items-center gap-1.5 text-[11px] disabled:opacity-40">
                    {readingFiles ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Paperclip className="h-3.5 w-3.5" />} Unggah file
                  </button>
                  <button onClick={() => folderInput.current?.click()} disabled={readingFiles} className="btn btn-ghost flex items-center gap-1.5 text-[11px] disabled:opacity-40">
                    <FolderOpen className="h-3.5 w-3.5" /> Unggah folder
                  </button>
                  <span className="text-[10px] text-zinc-600">Sinkron dengan Lampiran global · maks {MAKS_LAMPIRAN} berkas / {formatBytes(MAKS_TOTAL_LAMPIRAN)}</span>
                  <input
                    ref={fileInput}
                    type="file"
                    multiple
                    className="sr-only"
                    aria-label="Unggah file lampiran game"
                    accept="image/*,.pdf,.docx,.xlsx,.pptx,.odt,.ods,.odp,.rtf,.txt,.md,.csv,.json,.xml,.yaml,.yml"
                    onChange={(e) => { void addFiles(e.target.files); e.target.value = ''; }}
                  />
                  <input
                    ref={(node) => {
                      folderInput.current = node;
                      node?.setAttribute('webkitdirectory', '');
                      node?.setAttribute('directory', '');
                    }}
                    type="file"
                    multiple
                    className="sr-only"
                    aria-label="Unggah folder lampiran game"
                    onChange={(e) => { void addFiles(e.target.files); e.target.value = ''; }}
                  />
                </div>
                {files.length > 0 && (
                  <ul className="mt-2 space-y-1.5">
                    {files.map((a, i) => (
                      <li key={`${a.path}-${a.file.size}-${i}`} className="flex items-center gap-2 rounded-lg bg-white/5 px-2 py-1.5">
                        {a.dataUrl ? (
                          <span className="h-8 w-8 shrink-0 rounded-md border border-white/10 bg-cover bg-center" style={{ backgroundImage: `url(${a.dataUrl})` }} />
                        ) : /\.json$/i.test(a.file.name) ? (
                          <FileJson className="h-4 w-4 shrink-0 text-amber-300" />
                        ) : (
                          <FileText className="h-4 w-4 shrink-0 text-cyan-300" />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[11px] text-zinc-200" title={attachmentName(a)}>{attachmentName(a)}</p>
                          <p className="text-[10px] text-zinc-600">{formatBytes(a.file.size)} · {a.dataUrl ? 'acuan visual' : `${a.text?.length || 0} karakter terbaca`}</p>
                        </div>
                        {/\.json$/i.test(a.file.name) && a.text && (
                          <button onClick={() => a.text && importSpecText(a.text, attachmentName(a))} className="rounded-md bg-amber-500/15 px-2 py-1 text-[10px] text-amber-200 ring-1 ring-amber-400/20 hover:bg-amber-500/25">
                            Jadikan game
                          </button>
                        )}
                        <button onClick={() => hapusLampiran(a)} className="rounded-md p-1 text-zinc-500 hover:bg-white/10 hover:text-rose-300" title="Hapus lampiran">
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="mt-1.5 text-[10px] leading-relaxed text-zinc-600">
                  AI membaca gambar dan teks dokumen. Jalur lokal memakai kata kunci dokumen; gambar hanya diambil palet warnanya, bukan isi visualnya.
                </p>
              </div>
            </div>

            {error && (
              <p className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[12px] text-rose-200">
                <X className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {error}
              </p>
            )}
            {note && <p className="rounded-xl border border-cyan-500/25 bg-cyan-500/10 px-3 py-2 text-[12px] text-cyan-200">{note}</p>}
            {problems.map((p, i) => (
              <p key={i} className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[12px] text-amber-200">
                {p}
              </p>
            ))}

            <ProductionMode
              studio="game"
              state={produksi}
              onChange={setProduksi}
              hasSource={Boolean(spec)}
              sourceSig={sourceSig}
              sourceLabel={spec ? `Spesifikasi game · ${spec.world.size} m` : 'Belum ada spesifikasi'}
              defaultConcept={defaultConcept}
              assetChecks={assetChecks}
              trialBusy={qaBusy}
              onRunTrial={runQa}
              trialHint="Uji Game menjalankan mesin di bingkai tersembunyi: kanvas, WebGL, input, waktu, skor, dan galat konsol. Hasilnya dicatat untuk konsep yang sedang terkunci."
              exportActions={[
                { id: 'html', label: 'Unduh HTML mandiri', hint: 'Game lengkap dan mesin 3D dalam satu berkas', primary: true, onClick: unduhGameHtml },
              ]}
              onDownloadManifest={unduhLaporanProduksi}
            />

            {spec && (
              <>
                <div className="rounded-2xl border border-white/5 bg-[#0F141E] p-3">
                  <h3 className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">Jenis &amp; tujuan</h3>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {GENRES.map((g) => (
                      <button
                        key={g.id}
                        onClick={() => {
                          const { spec: rebuilt } = cleanGame({ ...spec, genre: g.id, goal: g.id === spec.genre ? spec.goal : undefined });
                          if (rebuilt) setSpec({ ...rebuilt, title: spec.title });
                        }}
                        className={`rounded-xl px-2.5 py-1.5 text-[11px] ring-1 ${
                          spec.genre === g.id ? 'bg-orange-500/20 text-orange-200 ring-orange-400/40' : 'bg-white/5 text-zinc-300 ring-white/10 hover:bg-white/10'
                        }`}
                        title={g.blurb}
                      >
                        {g.label}
                      </button>
                    ))}
                  </div>
                  <input
                    value={spec.title}
                    onChange={(e) => patch({ title: e.target.value.slice(0, 60) })}
                    className="input mt-2 w-full text-sm"
                    placeholder="Judul game"
                  />
                  <input
                    value={spec.objective}
                    onChange={(e) => patch({ objective: e.target.value.slice(0, 160) })}
                    className="input mt-1 w-full text-xs"
                    placeholder="Kalimat tujuan yang dilihat pemain"
                  />
                  <div className="mt-2 grid grid-cols-2 gap-2 text-[11px]">
                    <label className="space-y-1">
                      <span className="text-zinc-500">{genre.goalLabel}</span>
                      <input
                        type="number"
                        value={spec.goal}
                        min={1}
                        max={99999}
                        onChange={(e) => onSpec({ ...spec, goal: numSet(e.target.value, 1, 99999, spec.goal) })}
                        className="input w-full text-xs"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-zinc-500">{spec.genre === 'duel' ? 'Detik tiap ronde' : 'Batas waktu (0 = tanpa)'}</span>
                      <input
                        type="number"
                        value={spec.timeLimit}
                        min={0}
                        max={900}
                        onChange={(e) => onSpec({ ...spec, timeLimit: numSet(e.target.value, 0, 900, 0) })}
                        className="input w-full text-xs"
                      />
                    </label>
                  </div>
                  <p className="mt-2 text-[10px] text-zinc-600">Kendali: {genre.controls}</p>
                </div>

                <AturanPanel spec={spec} onSpec={onSpec} />

                <details className="group rounded-2xl border border-white/5 bg-[#0F141E] p-3">
                  <summary className="flex cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden">
                    <Palette className="h-3.5 w-3.5 text-fuchsia-300" />
                    <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">Panel lanjutan</span>
                    <span className="ml-auto text-[10px] text-zinc-600">palet · performa · JSON</span>
                    <span className="text-zinc-500 transition group-open:rotate-90">›</span>
                  </summary>
                  <div className="mt-3 space-y-3 border-t border-white/5 pt-3">
                    <div>
                      <div className="grid grid-cols-4 gap-2">
                        {PALET_LABEL.map((p) => (
                          <label key={p.key} className="space-y-1 text-[10px] text-zinc-500">
                            <span>{p.label}</span>
                            <input
                              type="color"
                              value={spec.world.palette[p.key]}
                              onChange={(e) => onSpec({ ...spec, world: { ...spec.world, palette: { ...spec.world.palette, [p.key]: e.target.value } } })}
                              className="h-8 w-full rounded-lg bg-transparent"
                            />
                          </label>
                        ))}
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        <button
                          onClick={() => {
                            const theme = THEMES.find((t) => t.id === spec.world.theme) || THEMES[0];
                            onSpec({ ...spec, world: { ...spec.world, palette: { ...theme.palette } } });
                          }}
                          className="btn btn-ghost text-[11px]"
                        >
                          <RefreshCw className="h-3 w-3" /> Samakan dengan tema
                        </button>
                        <button onClick={applyImagePalette} disabled={!files.some((a) => a.dataUrl)} className="btn btn-ghost text-[11px] disabled:opacity-40">
                          <Palette className="h-3 w-3" /> Ambil palet dari gambar
                        </button>
                      </div>
                      <p className="mt-1.5 text-[10px] leading-relaxed text-zinc-600">Keempat warna ini dipakai langsung untuk langit, kabut, tanah, dan aksen emissif mesin.</p>
                    </div>

                    <div>
                      <div className="flex items-center gap-1.5 text-[10px] text-zinc-500"><Gauge className="h-3.5 w-3.5" /> Profil performa</div>
                      <div className="mt-2 grid grid-cols-3 gap-1.5">
                        {PROFIL_PERFORMA.map((p) => (
                          <button
                            key={p.id}
                            onClick={() => onSpec({ ...spec, quality: p.quality, world: { ...spec.world, density: p.density, viewDistance: p.viewDistance } })}
                            className={`rounded-lg px-2 py-1.5 text-left ring-1 ${spec.quality === p.quality && spec.world.density === p.density && spec.world.viewDistance === p.viewDistance ? 'bg-fuchsia-500/15 text-fuchsia-200 ring-fuchsia-400/30' : 'bg-white/5 text-zinc-300 ring-white/10 hover:bg-white/10'}`}
                          >
                            <b className="block text-[11px]">{p.label}</b>
                            <span className="text-[9px] text-zinc-500">{p.note}</span>
                          </button>
                        ))}
                      </div>
                      <p className="mt-1.5 text-[10px] leading-relaxed text-zinc-600">Mengatur resolusi/partikel, kepadatan properti, dan jarak pandang sekaligus — semuanya dibaca mesin.</p>
                    </div>

                    <div className="border-t border-white/5 pt-3">
                      <div className="flex flex-wrap gap-1.5">
                        <button onClick={() => jsonInput.current?.click()} className="btn btn-ghost text-[11px]">
                          <Upload className="h-3 w-3" /> Impor JSON
                        </button>
                        <button
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(JSON.stringify(spec, null, 2));
                              setNote('Spesifikasi JSON disalin ke papan klip.');
                            } catch {
                              setError('Papan klip tidak diizinkan browser. Spesifikasi tetap ada di pratinjau dan tombol Unduh HTML.');
                            }
                          }}
                          className="btn btn-ghost text-[11px]"
                        >
                          <Copy className="h-3 w-3" /> Salin spesifikasi
                        </button>
                        <input
                          ref={jsonInput}
                          type="file"
                          accept=".json,application/json"
                          className="hidden"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            if (!file) return;
                            try {
                              const text = await fileToText(file);
                              if (text === undefined) throw new Error('JSON terlalu besar atau tidak dikenali.');
                              importSpecText(text, file.name);
                            } catch (err) {
                              setError((err as Error).message || 'JSON gagal dibaca.');
                            }
                          }}
                        />
                      </div>
                      <p className="mt-1.5 flex items-start gap-1.5 text-[10px] leading-relaxed text-zinc-600"><FileJson className="mt-0.5 h-3 w-3 shrink-0" /> Impor memakai pembersih kontrak yang sama dengan AI, jadi nilai berbahaya dan rentang mustahil ditolak.</p>
                    </div>
                  </div>
                </details>

                <div className="rounded-2xl border border-white/5 bg-[#0F141E] p-3">
                  <h3 className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">Dunia</h3>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {THEMES.map((t) => (
                      <button
                        key={t.id}
                        onClick={() => onSpec({ ...spec, world: { ...spec.world, theme: t.id as GameTheme, palette: { ...t.palette } } })}
                        className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[11px] ring-1 ${
                          spec.world.theme === t.id ? 'bg-white/15 text-white ring-white/25' : 'bg-white/5 text-zinc-300 ring-white/10 hover:bg-white/10'
                        }`}
                      >
                        <span className="h-2.5 w-2.5 rounded-full" style={{ background: t.palette.accent }} />
                        {t.label}
                      </button>
                    ))}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {WEATHER.map((w) => (
                      <button
                        key={w.id}
                        onClick={() => onSpec({ ...spec, world: { ...spec.world, weather: w.id as GameSpec['world']['weather'] } })}
                        className={`rounded-full px-2.5 py-1 text-[11px] ring-1 ${
                          spec.world.weather === w.id ? 'bg-cyan-500/15 text-cyan-200 ring-cyan-400/30' : 'bg-white/5 text-zinc-400 ring-white/10'
                        }`}
                      >
                        {w.label}
                      </button>
                    ))}
                  </div>
                  <div className="mt-3 space-y-2 text-[11px]">
                    <Slider label="Ukuran dunia (m)" value={spec.world.size} min={60} max={400} step={20} onChange={(v) => onSpec({ ...spec, world: { ...spec.world, size: v } })} />
                    <Slider label="Perbukitan" value={spec.world.hills} min={0} max={1} step={0.05} onChange={(v) => onSpec({ ...spec, world: { ...spec.world, hills: v } })} />
                    <Slider label="Kepadatan properti" value={spec.world.density} min={0} max={1} step={0.05} onChange={(v) => onSpec({ ...spec, world: { ...spec.world, density: v } })} />
                    <Slider label="Waktu (0 malam · 1 siang)" value={spec.world.time} min={0} max={1} step={0.05} onChange={(v) => onSpec({ ...spec, world: { ...spec.world, time: v } })} />
                    <Slider label="Jarak pandang (m)" value={spec.world.viewDistance} min={70} max={380} step={10} onChange={(v) => onSpec({ ...spec, world: { ...spec.world, viewDistance: v } })} />
                  </div>
                  <p className="mt-2 text-[10px] leading-relaxed text-zinc-600">{catatanDunia[spec.genre as GameGenre]}</p>
                  <div className="mt-2 flex items-center gap-2">
                    {(['rendah', 'sedang', 'tinggi'] as const).map((q) => (
                      <button
                        key={q}
                        onClick={() => onSpec({ ...spec, quality: q })}
                        className={`rounded-lg px-2 py-1 text-[11px] ring-1 ${
                          spec.quality === q ? 'bg-yellow-500/15 text-yellow-200 ring-yellow-400/30' : 'bg-white/5 text-zinc-400 ring-white/10'
                        }`}
                        title={q === 'tinggi' ? 'Resolusi penuh, partikel 1900 — butuh perangkat kuat' : 'Turunkan bila fps rendah'}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-2xl border border-white/5 bg-[#0F141E] p-3">
                  <h3 className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">Pemain</h3>
                  <div className="mt-2 grid grid-cols-2 gap-2 text-[11px]">
                    <label className="space-y-1">
                      <span className="text-zinc-500">Nama (di HUD)</span>
                      <input
                        value={spec.player.name}
                        onChange={(e) => onSpec({ ...spec, player: { ...spec.player, name: e.target.value.slice(0, 24) } })}
                        className="input w-full text-xs"
                      />
                    </label>
                    <label className="space-y-1 flex flex-col">
                      <span className="text-zinc-500">Warna tubuh</span>
                      <input
                        type="color"
                        value={spec.player.color}
                        onChange={(e) => onSpec({ ...spec, player: { ...spec.player, color: e.target.value } })}
                        className="h-8 w-full rounded-lg bg-transparent"
                      />
                    </label>
                  </div>
                  <p className="mt-2 text-[10px] text-zinc-600">{specSummary(spec)}</p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => {
                      const g = saveGame(spec, prompt);
                      setSaved(loadGames());
                      setNote(`«${g.spec.title}» tersimpan di Artefak.`);
                    }}
                    className="btn btn-ghost flex items-center gap-1.5 text-xs"
                  >
                    <Save className="h-3.5 w-3.5" /> Simpan ke Artefak
                  </button>
                  <button
                    onClick={async () => {
                      const link = makeShareLink('game', spec.title, spec);
                      if (!link) {
                        setNote('Spesifikasi terlalu besar untuk ditautkan; simpan ke Artefak saja.');
                        return;
                      }
                      try {
                        await navigator.clipboard.writeText(link);
                        setNote('Tautan game disalin. Penerima membuka tautan, gamenya masuk ke Studio Game-nya.');
                      } catch {
                        download('tautan-game.txt', link, 'text/plain');
                        setNote('Papan klip tidak diizinkan browser, tautan disimpan sebagai berkas.');
                      }
                    }}
                    className="btn btn-ghost flex items-center gap-1.5 text-xs"
                  >
                    <Link2 className="h-3.5 w-3.5" /> Tautan game
                  </button>
                  <button onClick={unduhGameHtml} className="btn btn-ghost flex items-center gap-1.5 text-xs">
                    <Download className="h-3.5 w-3.5" /> Unduh HTML mandiri
                  </button>
                  <button
                    onClick={() => {
                      const el = frame.current;
                      if (!el) return;
                      if (document.fullscreenElement) document.exitFullscreen();
                      else el.requestFullscreen?.();
                    }}
                    className="btn btn-ghost flex items-center gap-1.5 text-xs"
                  >
                    <Maximize2 className="h-3.5 w-3.5" /> Layar penuh
                  </button>
                </div>
              </>
            )}

            {saved.length > 0 && (
              <div className="rounded-2xl border border-white/5 bg-[#0F141E] p-3">
                <h3 className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">Game tersimpan</h3>
                <ul className="mt-2 space-y-1">
                  {saved.map((g) => (
                    <li key={g.id} className="flex items-center gap-2 text-[11px]">
                      <button
                        onClick={() => {
                          const { spec: s } = cleanGame(g.spec);
                          if (s) {
                            setSpec(s);
                            setNote(`«${s.title}» dibuka lagi.`);
                          }
                        }}
                        className="min-w-0 flex-1 truncate rounded-lg px-2 py-1 text-left text-zinc-300 hover:bg-white/5"
                        title={g.prompt}
                      >
                        {g.spec.title} <span className="text-zinc-600">· {g.spec.genre} · terbaik {g.best}</span>
                      </button>
                      <button
                        onClick={() => hapusGame(g)}
                        className="text-zinc-600 hover:text-rose-400"
                        title="Hapus"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="space-y-3">
            <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0B0E17]">
              <div className="flex items-center gap-2 border-b border-white/5 px-3 py-2">
                <span className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-300">
                  <span className={`h-1.5 w-1.5 rounded-full ${playing ? 'bg-emerald-400' : live ? 'bg-amber-400' : 'bg-zinc-600'}`} />
                  {spec ? 'Pratinjau main' : 'Belum ada game'}
                </span>
                <button
                  onClick={() => {
                    autoStart.current = false;
                    if (spec) setLive(makePreviewDoc(gameHtml(spec), { ls: {}, ss: {} }));
                  }}
                  disabled={!spec}
                  className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 disabled:opacity-30"
                  title="Muat ulang ke layar siap"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => commandPreview(`(function () { var g = window.game; if (!g || !g.pause) return 'mesin belum siap'; g.pause(); return 'ok'; })()`)}
                  disabled={!live}
                  className="flex items-center gap-1 rounded-lg bg-white/5 px-2 py-1 text-[11px] text-zinc-300 ring-1 ring-white/10 hover:bg-white/10 disabled:opacity-40"
                  title="Jeda atau lanjutkan permainan"
                >
                  {state?.state === 'jeda' ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />} {state?.state === 'jeda' ? 'Lanjut' : 'Jeda'}
                </button>
                <button
                  onClick={() => commandPreview(`(function () { var g = window.game; if (!g || !g.restart) return 'mesin belum siap'; g.restart(); return 'main'; })()`)}
                  disabled={!live}
                  className="flex items-center gap-1 rounded-lg bg-white/5 px-2 py-1 text-[11px] text-zinc-300 ring-1 ring-white/10 hover:bg-white/10 disabled:opacity-40"
                  title="Ulangi dari awal"
                >
                  <Play className="h-3 w-3" /> Ulang
                </button>
                <button
                  onClick={runQa}
                  disabled={!spec || qaBusy}
                  className="ml-auto flex items-center gap-1.5 rounded-lg bg-orange-500/20 px-2.5 py-1 text-[11px] text-orange-200 ring-1 ring-orange-400/30 hover:bg-orange-500/30 disabled:opacity-40"
                >
                  {qaBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Boxes className="h-3.5 w-3.5" />} Uji Game
                </button>
              </div>
              <div className="relative h-[420px] bg-black">
                {live ? (
                  <iframe
                    ref={frame}
                    title="superai-game"
                    srcDoc={live}
                    onLoad={handlePreviewLoad}
                    sandbox="allow-scripts allow-forms allow-modals allow-popups"
                    className="h-full w-full"
                  />
                ) : (
                  <div className="flex h-full flex-col items-center justify-center gap-2 text-zinc-500">
                    <Gamepad2 className="h-9 w-9 text-orange-500/40" />
                    <p className="max-w-xs text-center text-[12px]">
                      {busy ? 'Model sedang menyusun spesifikasi…' : 'Rakit game dulu (AI atau lokal), lalu playground 3D-nya muncul di sini.'}
                    </p>
                  </div>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5 border-t border-white/5 px-3 py-2">
                {chips.map((c) => (
                  <span key={c.k} className="rounded bg-white/5 px-2 py-0.5 text-[10px] text-zinc-400">
                    {c.k} <b className="text-zinc-200">{c.v}</b>
                  </span>
                ))}
                {!chips.length && <span className="text-[10px] text-zinc-600">Klik kanvas game agar keyboard diterima, lalu tekan MAIN.</span>}
              </div>
            </div>

            {qa && (
              <div className="rounded-2xl border border-white/5 bg-[#0F141E] p-3">
                <h3 className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">Uji Game</h3>
                <p className={`mt-1 text-[12px] ${qa.errors.length || qa.steps.some((s) => !s.ok && s.kind !== 'info') ? 'text-amber-200' : 'text-emerald-200'}`}>
                  {qa.headline}
                </p>
                <ul className="mt-2 space-y-1 text-[11px]">
                  {qa.steps.map((s, i) => (
                    <li key={i} className="flex flex-wrap items-start gap-2">
                      {s.ok ? <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" /> : <X className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />}
                      <span className="text-zinc-300">{s.name}</span>
                      <span className="text-zinc-600">{s.detail}</span>
                    </li>
                  ))}
                </ul>
                {qa.errors.length > 0 && (
                  <p className="mt-2 rounded-lg bg-rose-500/10 px-2 py-1 font-mono text-[10px] text-rose-200">{qa.errors.join(' · ')}</p>
                )}
              </div>
            )}

            {logs.length > 0 && (
              <div className="rounded-2xl border border-white/5 bg-[#0F141E] p-3">
                <h3 className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">Log pratinjau</h3>
                <pre className="mt-1 max-h-32 overflow-auto whitespace-pre-wrap text-[10px] text-zinc-400">{logs.join('\n')}</pre>
              </div>
            )}

            {!spec && (
              <p className="rounded-2xl border border-dashed border-white/10 px-4 py-8 text-center text-[12px] leading-relaxed text-zinc-500">
                Mesinnya ditulis tangan di WebGL: terrain hasil noise, kabut eksponensial, partikel, audio WebAudio, dan enam loop
                permainan (arena, lari tanpa akhir, balap, jelajah, duel, platformer). Klik <b className="text-zinc-300">Main Cepat</b> untuk
                langsung bermain, atau unggah gambar/dokumen sebagai acuan. Semuanya bisa jalan tanpa API key.
              </p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

function Pill({
  on,
  label,
  onWord = 'ada',
  offWord = 'mati',
  onClick,
}: {
  on: boolean;
  label: string;
  onWord?: string;
  offWord?: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`rounded-full px-2.5 py-1 text-[11px] ring-1 ${on ? 'bg-emerald-500/15 text-emerald-300 ring-emerald-400/30' : 'bg-white/5 text-zinc-400 ring-white/10'}`}
    >
      {label}: {on ? onWord : offWord}
    </button>
  );
}

/** Keterangan kecil di bawah slider: apa yang benar-benar dilakukan angka ini di dalam mesin. */
function Ket({ children }: { children: string }) {
  return <p className="mt-0.5 text-[10px] leading-relaxed text-zinc-600">{children}</p>;
}

/**
 * Panel aturan main — satu susunan kontrol per genre.
 *
 * Setiap baris di sini punya padanan yang dibaca createGame(): tidak ada slider yang angkanya
 * dibuang mesin, dan rentang/penjepitnya ditulis persis seperti penjepit di engine supaya angka di
 * layar selalu sama dengan angka yang dipakai bermain.
 */
function AturanPanel({ spec, onSpec }: { spec: GameSpec; onSpec: (next: GameSpec) => void }) {
  const genreId = spec.genre as GameGenre;
  const set = (p: Partial<GameSpec>) => onSpec({ ...spec, ...p });
  const setPlayer = (p: Partial<GameSpec['player']>) => onSpec({ ...spec, player: { ...spec.player, ...p } });
  const setEnemies = (p: Partial<GameSpec['enemies']>) => onSpec({ ...spec, enemies: { ...spec.enemies, ...p } });
  const pl: NonNullable<GameSpec['platform']> = spec.platform || { petak: 18, celah: 1, lompat: 11, gerak: true };
  const setPlatform = (p: Partial<NonNullable<GameSpec['platform']>>) => onSpec({ ...spec, platform: { ...pl, ...p } });
  const duel = spec.fight || { lawan: 'Rival Bayangan', warna: '#a855f7', jurus: 'Hantam Badai' };
  const setDuel = (p: Partial<NonNullable<GameSpec['fight']>>) => onSpec({ ...spec, fight: { ...duel, ...p } });

  const kaliCount = spec.difficulty === 'santai' ? 0.6 : spec.difficulty === 'gahar' ? 1.6 : 1;
  const kaliLaju = spec.difficulty === 'santai' ? 0.7 : spec.difficulty === 'gahar' ? 1.5 : 1;
  const lajuLawan = Math.round(spec.enemies.speed * kaliLaju * 10) / 10;
  const petak = Math.round(pl.petak);
  const slimeMuat = Math.max(0, Math.floor((petak - 3) / 2));
  const slimePasang = Math.min(Math.max(0, Math.round(spec.enemies.count)), slimeMuat);
  const koinMuat = pfKoin(petak);
  const lintasan = pfJangkau(spec.player.speed, pl.lompat);
  const jarak = pfJarak(pl.celah, spec.player.speed, pl.lompat);
  const laju = <Slider label="Kecepatan pemain (m/s)" value={spec.player.speed} min={6} max={48} step={1} onChange={(v) => setPlayer({ speed: v })} />;
  const nyawa = <Slider label="Nyawa pemain (hati)" value={spec.player.hp} min={1} max={9} step={1} onChange={(v) => setPlayer({ hp: v })} />;

  const judul: Record<GameGenre, string> = {
    arena: 'Aturan Arena 3D',
    runner: 'Aturan Lari Tanpa Akhir',
    race: 'Aturan Balapan',
    explore: 'Aturan Jelajah',
    duel: 'Aturan Duel Beladiri',
    platform: 'Aturan Platformer 3D',
  };
  const namaPower: Record<GameGenre, string> = {
    arena: 'Hati tiap gelombang',
    runner: 'Papan nitro',
    race: 'Pad nitro',
    explore: 'Hati tersebar',
    duel: '',
    platform: 'Hati pemulihan',
  };
  const catatanSusah: Record<GameGenre, string> = {
    arena: `santai/gahar mengalikan kerumunan ×${kaliCount} dan kecepatan kejar ×${kaliLaju}.`,
    runner: `santai/gahar hanya mengalikan jumlah rintangan (×${kaliCount}); rintangan tidak bergerak, jadi kecepatan lawan tidak dipakai genre ini.`,
    race: `santai/gahar hanya mengalikan jumlah kerucut (×${kaliCount}); kecepatan dan nyawa lawan tidak dipakai genre ini.`,
    explore: `santai/gahar mengalikan jumlah drone (×${kaliCount}, dipotong ke 10) dan kecepatan drone (×${kaliLaju}).`,
    duel: `santai/gahar mengalikan kelajuan dasar lawan (×${kaliLaju}); jumlah lawan selalu 1 dan power-up tidak ada di duel.`,
    platform: `santai/gahar mengalikan kecepatan patrol slime (×${kaliLaju}); jumlah slime dan nyawanya (selalu 1) tidak dikalikan.`,
  };

  const isi = (() => {
    if (genreId === 'arena')
      return (
        <>
          {nyawa}
          {laju}
          <div>
            <Slider label="Kerumunan dasar" value={spec.enemies.count} min={0} max={60} step={1} onChange={(v) => setEnemies({ count: v })} />
            <Ket>{`Tiap gelombang terisi min(18, 3 + 2 × nomor gelombang + ⌊kerumunan ÷ 6⌋) drone/crawler. Kerumunan dikali kesulitan lebih dulu (${Math.round(spec.enemies.count * kaliCount)}).`}</Ket>
          </div>
          <div>
            <Slider label="Nyawa tiap lawan" value={spec.enemies.hp} min={1} max={6} step={1} onChange={(v) => setEnemies({ hp: v })} />
            <Ket>Mesin menambahkan +1 nyawa setiap tiga gelombang.</Ket>
          </div>
          <div>
            <Slider label="Kecepatan kejar lawan (m/s)" value={spec.enemies.speed} min={0} max={26} step={1} onChange={(v) => setEnemies({ speed: v })} />
            <Ket>{`Dipakai mesin sebagai ${lajuLawan} m/s setelah pengali kesulitan.`}</Ket>
          </div>
        </>
      );
    if (genreId === 'runner')
      return (
        <>
          {nyawa}
          {laju}
          <div>
            <Slider label="Jumlah rintangan" value={spec.enemies.count} min={0} max={40} step={1} onChange={(v) => setEnemies({ count: v })} />
            <Ket>{`Mesin menjepit (kerumunan ×${kaliCount}) ke 6–48 rintangan per putaran lintasan — saat ini ${Math.max(6, Math.min(48, Math.round(spec.enemies.count * kaliCount)) || 26)}. Angka 0 berarti bawaan 26. 42% di antaranya diganti mesin menjadi koin.`}</Ket>
          </div>
          <Ket>{`Menang otomatis pada jarak ${spec.goal} m (skor ÷ 10). Kecepatan naik sendiri seiring skor, jadi slider kecepatan hanya mengatur kecepatan awal.`}</Ket>
        </>
      );
    if (genreId === 'race')
      return (
        <>
          {nyawa}
          {laju}
          <div>
            <Slider label="Jumlah kerucut" value={spec.enemies.count} min={0} max={40} step={1} onChange={(v) => setEnemies({ count: v })} />
            <Ket>{`Mesin menjepit (kerumunan ×${kaliCount}) ke 0–48 — saat ini ${Math.max(0, Math.min(48, Math.round(spec.enemies.count * kaliCount)) || 26)} kerucut. Tiap sentuhan: 0,34 hati hilang dan kecepatan potong 45%.`}</Ket>
          </div>
          <Ket>{`Menang setelah ${spec.goal} putaran penuh (10 checkpoint tiap putaran) sebelum ${spec.timeLimit || 'tanpa'} detik. Nyawa lawan tidak dipakai genre ini.`}</Ket>
        </>
      );
    if (genreId === 'explore')
      return (
        <>
          {nyawa}
          {laju}
          <div>
            <Slider label="Jumlah drone" value={spec.enemies.count} min={0} max={10} step={1} onChange={(v) => setEnemies({ count: v })} />
            <Ket>{`Mesin menebar minimal (kerumunan ×${kaliCount}) tetapi tidak lebih dari 10 drone.`}</Ket>
          </div>
          <div>
            <Slider label="Nyawa drone" value={spec.enemies.hp} min={1} max={6} step={1} onChange={(v) => setEnemies({ hp: v })} />
            <Ket>Bisa ditembak jatuh (SPASI) — tiap tembakan mengurangi 1.</Ket>
          </div>
          <div>
            <Slider label="Kecepatan drone (m/s)" value={spec.enemies.speed} min={0} max={26} step={1} onChange={(v) => setEnemies({ speed: v })} />
            <Ket>{`Dipakai mesin sebagai ${lajuLawan} m/s setelah pengali kesulitan.`}</Ket>
          </div>
          <Ket>{`Kristal sejumlah target (${spec.goal}) disebar sejak awal; kumpulkan semua sebelum ${spec.timeLimit || 'tanpa'} detik habis.`}</Ket>
        </>
      );
    if (genreId === 'duel')
      return (
        <>
          <div>
            <Slider label="Poin bilah nyawa pemain" value={spec.player.hp} min={20} max={200} step={5} onChange={(v) => setPlayer({ hp: v })} />
            <Ket>Duel memakai bilah nyawa (bukan hati): pukulan 6 poin, tendangan 9, jurus khusus 18.</Ket>
          </div>
          <div>
            <Slider label="Poin bilah nyawa lawan" value={spec.enemies.hp} min={20} max={200} step={5} onChange={(v) => setEnemies({ hp: v })} />
            <Ket>Bilah lawan di HUD memakai angka ini; jumlah lawan selalu satu.</Ket>
          </div>
          <div>
            <Slider label="Kelajuan dasar lawan (m/s)" value={spec.enemies.speed} min={4} max={20} step={1} onChange={(v) => setEnemies({ speed: v })} />
            <Ket>{`AI melangkah pada ${Math.round(lajuLawan * 0.78 * 10) / 10} m/s (×0,78 dari kelajuan dasar, lalu ×${kaliLaju} kesulitan).`}</Ket>
          </div>
          {laju}
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="text-zinc-500">Nama lawan (di HUD)</span>
              <input value={duel.lawan} onChange={(e) => setDuel({ lawan: e.target.value.slice(0, 18) })} className="input w-full text-xs" />
            </label>
            <label className="space-y-1">
              <span className="text-zinc-500">Nama jurus khusus</span>
              <input value={duel.jurus} onChange={(e) => setDuel({ jurus: e.target.value.slice(0, 18) })} className="input w-full text-xs" />
            </label>
          </div>
          <label className="flex items-center gap-2">
            <span className="text-zinc-500">Warna tubuh lawan</span>
            <input type="color" value={duel.warna} onChange={(e) => setDuel({ warna: e.target.value })} className="h-8 w-14 rounded-lg bg-transparent" />
          </label>
          <Ket>{`Menang ${spec.goal} ronde, tiap ronde ${spec.timeLimit} detik. Jurus khusus lepas saat meter 100%; power-up tidak ada di genre duel.`}</Ket>
        </>
      );
    return (
      <>
        <div>
          <Slider label="Jumlah pijakan" value={petak} min={6} max={40} step={1} onChange={(v) => setPlatform({ petak: v })} />
          <Ket>{`Lintasan ${petak} papan (≈ ${Math.round(petak * jarak)} m): papan tengah menyimpan ${koinMuat} koin, papan bernomor ganjil (${slimeMuat} slot) muat slime, tiap papan ke-6 mendapat hati bila power-up aktif.`}</Ket>
        </div>
        <div>
          <Slider label="Jarak antar pijakan (×lintasan lompat)" value={pl.celah} min={0.6} max={1.3} step={0.05} onChange={(v) => setPlatform({ celah: v })} />
          <Ket>{`Mesin menaruh pusat pijakan berikutnya ${jarak.toFixed(2)} m dari sekarang. Lompatan penuh (tahan ke depan) menempuh ${lintasan.toFixed(2)} m; kurang dari itu berarti memakai papan yang dilewati sebagai batu loncat.`}</Ket>
        </div>
        <div>
          <Slider label="Daya lompat" value={pl.lompat} min={8} max={18} step={0.5} onChange={(v) => setPlatform({ lompat: v })} />
          <Ket>{`Puncak ${((pl.lompat * pl.lompat) / 52).toFixed(1)} m, melayang ${((2 * pl.lompat) / 26).toFixed(2)} detik. Kenaikan antar papan dibatasi setengah puncaknya. Di udara kuasa kemudi tinggal separuh.`}</Ket>
        </div>
        <Pill on={pl.gerak} label="Pijakan bergeser" onWord="ya" offWord="tidak" onClick={() => setPlatform({ gerak: !pl.gerak })} />
        <div>
          <Slider label="Kecepatan slime (m/s)" value={spec.enemies.speed} min={0} max={26} step={1} onChange={(v) => setEnemies({ speed: v })} />
          <Ket>{`Slime berpatroli ${Math.round(lajuLawan * 0.5 * 10) / 10} m/s (setengah kelajuan) di atas papannya. Mendarat dari atas menghancurkannya dan memantulkan pemain; menyenggolnya sambil berjalan = 1 hati hilang.`}</Ket>
        </div>
        {nyawa}
        <div>
          {laju}
          <Ket>{`Panjang lintasan lompatan = ${lintasan.toFixed(2)} m pada kecepatan ini. SHIFT dorong menambah 55% (sempat melompat lebih jauh).`}</Ket>
        </div>
        <Ket>{`Jatuh ke dasar jurang = 1 hati, bangkit di papan terakhir (progres tidak hilang). Gerbang finis terbuka pada ${spec.goal} koin (maksimum ${koinMuat} di lintasan ini). Mesin menempatkan ${slimePasang} slime pada ${slimeMuat} slot papan ganjil; slime mati sekali injak dan tidak bisa ditembak, jadi satu-satunya senjata adalah waktu lompatan.`}</Ket>
      </>
    );
  })();

  return (
    <div className="rounded-2xl border border-white/5 bg-[#0F141E] p-3">
      <h3 className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">{judul[genreId]}</h3>
      <div className="mt-2 space-y-2 text-[11px]">{isi}</div>
      <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-white/5 pt-3">
        {(['santai', 'normal', 'gahar'] as const).map((d) => (
          <button
            key={d}
            onClick={() => set({ difficulty: d })}
            className={`rounded-full px-2.5 py-1 text-[11px] ring-1 ${
              spec.difficulty === d ? 'bg-white/15 text-white ring-white/25' : 'bg-white/5 text-zinc-400 ring-white/10'
            }`}
          >
            {d}
          </button>
        ))}
        {genreId !== 'duel' && <Pill on={spec.powerups} label={namaPower[genreId]} onClick={() => set({ powerups: !spec.powerups })} />}
      </div>
      <Ket>{catatanSusah[genreId]}</Ket>
    </div>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="block">
      <span className="flex items-center justify-between text-[10px] text-zinc-500">
        {label}
        <b className="text-zinc-300">{Math.round(value * 100) / 100}</b>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="mt-0.5 h-1.5 w-full cursor-pointer appearance-none rounded-full bg-white/10 accent-orange-400"
      />
    </label>
  );
}
