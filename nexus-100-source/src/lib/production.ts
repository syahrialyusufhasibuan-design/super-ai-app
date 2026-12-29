/**
 * Mode produksi bertahap untuk Studio Game, Studio Film, dan Studio Animasi.
 *
 * Satu proyek melewati empat tahap: Konsep → Aset → Uji coba → Ekspor. Konsep dikunci lebih
 * dulu, aset diperiksa terhadap konsep itu, uji coba harus lulus pada versi proyek yang sama,
 * baru ekspor dibuka. Dengan begitu hasil akhir bukan satu jawaban AI yang langsung diekspor,
 * tetapi rangkaian keputusan yang bisa diperiksa dan diulang.
 *
 * Modul ini murni (tanpa impor runtime) supaya bisa diuji tanpa browser. Penyimpanan memakai
 * kunci yang diberikan komponen (workspaceKey), dan semua data tetap di perangkat pengguna.
 */
import type { AnimationProject } from './animation';
import type { FilmProject } from './film';
import type { GameSpec } from './game';

export type ProductionStudio = 'game' | 'film' | 'animation';
export type ProductionStageId = 'konsep' | 'aset' | 'uji' | 'ekspor';

export interface ProductionStageInfo {
  id: ProductionStageId;
  no: number;
  label: string;
  desc: string;
}

export const PRODUCTION_STAGES: ProductionStageInfo[] = [
  { id: 'konsep', no: 1, label: 'Konsep', desc: 'Tetapkan premis, pilar, audiens, dan batasan produksi.' },
  { id: 'aset', no: 2, label: 'Aset', desc: 'Siapkan dan periksa semua bahan yang dibutuhkan konsep.' },
  { id: 'uji', no: 3, label: 'Uji coba', desc: 'Jalankan pemeriksaan pada proyek versi terkunci.' },
  { id: 'ekspor', no: 4, label: 'Ekspor', desc: 'Unduh paket final beserta laporan produksi.' },
];

export const PRODUCTION_STUDIO_LABEL: Record<ProductionStudio, string> = {
  game: 'Studio Game 3D',
  film: 'Studio Film',
  animation: 'Studio Animasi 2D',
};

export interface ProductionConcept {
  title: string;
  logline: string;
  genre: string;
  audience: string;
  pillars: string[];
  visual: string;
  scope: string;
  constraints: string[];
}

export interface ProductionCheck {
  id: string;
  label: string;
  ok: boolean;
  detail: string;
  /** false berarti catatan informasi; tidak menghalangi tahap berikutnya. */
  blocking?: boolean;
}

export interface ProductionTrialStep {
  name: string;
  ok: boolean;
  detail: string;
  blocking?: boolean;
}

export interface ProductionTrial {
  at: number;
  ok: boolean;
  summary: string;
  sig: string;
  steps: ProductionTrialStep[];
}

export interface ProductionExport {
  at: number;
  label: string;
}

export interface ProductionState {
  v: 1;
  studio: ProductionStudio;
  active: boolean;
  stage: ProductionStageId;
  concept: ProductionConcept;
  conceptLockedAt: number | null;
  conceptSig: string;
  trial: ProductionTrial | null;
  exports: ProductionExport[];
  updatedAt: number;
}

export interface ProductionExtras {
  title: string;
  source: string;
  assetChecks: ProductionCheck[];
}

const STAGE_IDS: ProductionStageId[] = ['konsep', 'aset', 'uji', 'ekspor'];
const STUDIOS: ProductionStudio[] = ['game', 'film', 'animation'];
const MAX_EXPORTS = 12;

const text = (value: unknown, max: number, fallback = ''): string =>
  typeof value === 'string' ? value.trim().slice(0, max) : fallback;
const stringList = (value: unknown, maxItems: number, maxLen: number): string[] =>
  Array.isArray(value) ? value.slice(0, maxItems).map((item) => text(item, maxLen)).filter(Boolean) : [];

export function emptyConcept(): ProductionConcept {
  return { title: '', logline: '', genre: '', audience: '', pillars: ['', '', ''], visual: '', scope: '', constraints: [] };
}

export function emptyProduction(studio: ProductionStudio): ProductionState {
  return {
    v: 1,
    studio,
    active: true,
    stage: 'konsep',
    concept: emptyConcept(),
    conceptLockedAt: null,
    conceptSig: '',
    trial: null,
    exports: [],
    updatedAt: Date.now(),
  };
}

function cleanConcept(value: unknown): ProductionConcept {
  const raw = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const pillars = stringList(raw.pillars, 3, 180);
  while (pillars.length < 3) pillars.push('');
  return {
    title: text(raw.title, 90),
    logline: text(raw.logline, 320),
    genre: text(raw.genre, 90),
    audience: text(raw.audience, 140),
    pillars,
    visual: text(raw.visual, 320),
    scope: text(raw.scope, 240),
    constraints: stringList(raw.constraints, 6, 160),
  };
}

/** Bersihkan state produksi dari penyimpanan atau impor; state rusak jatuh ke nilai awal. */
export function cleanProduction(value: unknown, studio: ProductionStudio): ProductionState {
  const base = emptyProduction(studio);
  if (!value || typeof value !== 'object') return base;
  const raw = value as Record<string, unknown>;
  const stage = STAGE_IDS.includes(raw.stage as ProductionStageId) ? (raw.stage as ProductionStageId) : 'konsep';
  const trialRaw = raw.trial && typeof raw.trial === 'object' ? (raw.trial as Record<string, unknown>) : null;
  const trialSteps = trialRaw && Array.isArray(trialRaw.steps)
    ? trialRaw.steps.filter((entry) => entry && typeof entry === 'object').slice(0, 40).map((entry) => {
        const s = entry as Record<string, unknown>;
        return {
          name: text(s.name, 120, 'Pemeriksaan'),
          ok: Boolean(s.ok),
          detail: text(s.detail, 400),
          blocking: s.blocking === false ? false : true,
        } satisfies ProductionTrialStep;
      })
    : [];
  const trial: ProductionTrial | null = trialRaw
    ? {
        at: Number.isFinite(Number(trialRaw.at)) ? Number(trialRaw.at) : 0,
        ok: Boolean(trialRaw.ok),
        summary: text(trialRaw.summary, 300),
        sig: text(trialRaw.sig, 80),
        steps: trialSteps,
      }
    : null;
  const exports: ProductionExport[] = Array.isArray(raw.exports)
    ? raw.exports.filter((entry) => entry && typeof entry === 'object').slice(0, MAX_EXPORTS).map((entry) => {
        const e = entry as Record<string, unknown>;
        return { at: Number.isFinite(Number(e.at)) ? Number(e.at) : 0, label: text(e.label, 120, 'Ekspor') };
      })
    : [];
  return {
    v: 1,
    studio,
    active: raw.active !== false,
    stage,
    concept: cleanConcept(raw.concept),
    conceptLockedAt: raw.conceptLockedAt && Number.isFinite(Number(raw.conceptLockedAt)) ? Number(raw.conceptLockedAt) : null,
    conceptSig: text(raw.conceptSig, 80),
    trial,
    exports,
    updatedAt: Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : Date.now(),
  };
}

export function productionKey(studio: ProductionStudio): string {
  return `superai.production.${studio}.v1`;
}

export function loadProduction(studio: ProductionStudio, key = productionKey(studio)): ProductionState {
  if (typeof window === 'undefined') return emptyProduction(studio);
  try {
    const raw = localStorage.getItem(key);
    return raw ? cleanProduction(JSON.parse(raw), studio) : emptyProduction(studio);
  } catch {
    return emptyProduction(studio);
  }
}

export function saveProduction(state: ProductionState, key = productionKey(state.studio)): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(state));
  } catch {
    /* penyimpanan perangkat penuh: state tetap hidup di memori */
  }
}

/** Hash FNV-1a pendek; dipakai untuk sidik proyek dan konsep. */
export function hashProduction(value: string): string {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

/** Sidik versi proyek + konsep. Uji coba dan ekspor hanya sah untuk sidik yang sama. */
export function productionSignature(sourceSig: string, concept: ProductionConcept): string {
  return hashProduction(
    [
      sourceSig,
      concept.title,
      concept.logline,
      concept.genre,
      concept.audience,
      concept.visual,
      concept.scope,
      ...concept.pillars,
      ...concept.constraints,
    ].join('\n'),
  );
}

export function conceptChecks(concept: ProductionConcept): ProductionCheck[] {
  const pillars = concept.pillars.map((p) => p.trim());
  return [
    {
      id: 'judul',
      label: 'Judul dan genre',
      ok: concept.title.trim().length >= 2 && concept.genre.trim().length >= 2,
      detail: concept.title.trim() ? `${concept.title.trim()} · ${concept.genre.trim() || 'genre belum diisi'}` : 'Isi judul dan genre proyek.',
    },
    {
      id: 'premis',
      label: 'Premis / logline',
      ok: concept.logline.trim().length >= 12,
      detail: concept.logline.trim().length >= 12 ? 'Premis cukup jelas untuk dijadikan acuan.' : 'Tulis premis minimal 12 karakter.',
    },
    {
      id: 'pilar',
      label: 'Tiga pilar utama',
      ok: pillars.length >= 3 && pillars.slice(0, 3).every((p) => p.length >= 4),
      detail: pillars.slice(0, 3).every((p) => p.length >= 4) ? 'Tujuan, dunia/konflik, dan gaya sudah terisi.' : 'Isi ketiga pilar; masing-masing minimal 4 karakter.',
    },
    {
      id: 'visual',
      label: 'Arah visual',
      ok: concept.visual.trim().length >= 8,
      detail: concept.visual.trim().length >= 8 ? 'Arah visual terkunci untuk aset.' : 'Tulis arah visual minimal 8 karakter.',
    },
    {
      id: 'audiens',
      label: 'Audiens dan ruang lingkup',
      ok: concept.audience.trim().length >= 3 && concept.scope.trim().length >= 8,
      detail: concept.audience.trim() && concept.scope.trim() ? `${concept.audience.trim()} · ${concept.scope.trim()}` : 'Isi audiens dan ruang lingkup produksi.',
    },
  ];
}

export function conceptReady(concept: ProductionConcept): boolean {
  return conceptChecks(concept).every((c) => c.ok);
}

export function blockingPassed(checks: ProductionCheck[]): boolean {
  return checks.filter((c) => c.blocking !== false).every((c) => c.ok);
}

export interface ProductionAccess {
  conceptFresh: boolean;
  assetReady: boolean;
  trialFresh: boolean;
  unlock: Record<ProductionStageId, boolean>;
  done: Record<ProductionStageId, boolean>;
}

/**
 * Pintu tiap tahap. Tahap berikutnya hanya terbuka bila tahap sebelumnya selesai pada versi
 * proyek yang sama; mengubah proyek atau membuka kunci konsep otomatis menutup kembali.
 */
export function productionAccess(state: ProductionState, assetChecks: ProductionCheck[], sourceSig: string): ProductionAccess {
  const conceptFresh = Boolean(
    state.conceptLockedAt &&
      conceptReady(state.concept) &&
      state.conceptSig &&
      state.conceptSig === productionSignature(sourceSig, state.concept),
  );
  const assetReady = conceptFresh && blockingPassed(assetChecks);
  const trialFresh = Boolean(
    conceptFresh && state.trial && state.trial.ok && state.trial.sig === state.conceptSig && blockingPassed(
      state.trial.steps.map((step) => ({ id: step.name, label: step.name, ok: step.ok, detail: step.detail, blocking: step.blocking })),
    ),
  );
  const unlock: Record<ProductionStageId, boolean> = {
    konsep: true,
    aset: conceptFresh,
    uji: assetReady,
    ekspor: assetReady && trialFresh,
  };
  const done: Record<ProductionStageId, boolean> = {
    konsep: conceptFresh,
    aset: assetReady,
    uji: trialFresh,
    ekspor: unlock.ekspor && state.exports.length > 0,
  };
  return { conceptFresh, assetReady, trialFresh, unlock, done };
}

export function recordTrial(state: ProductionState, result: { ok: boolean; summary: string; steps: ProductionTrialStep[] }): ProductionState {
  return {
    ...state,
    trial: {
      at: Date.now(),
      ok: result.ok,
      summary: result.summary.slice(0, 300),
      sig: state.conceptSig,
      steps: result.steps.slice(0, 40).map((s) => ({
        name: s.name.slice(0, 120),
        ok: Boolean(s.ok),
        detail: String(s.detail || '').slice(0, 400),
        blocking: s.blocking !== false,
      })),
    },
    stage: result.ok ? 'ekspor' : 'uji',
    updatedAt: Date.now(),
  };
}

export function recordExport(state: ProductionState, label: string): ProductionState {
  return {
    ...state,
    exports: [{ at: Date.now(), label: label.slice(0, 120) }, ...state.exports].slice(0, MAX_EXPORTS),
    stage: 'ekspor',
    updatedAt: Date.now(),
  };
}

/* ------------------------------------------------------------------ */
/* Konsep otomatis dari proyek (bukan jawaban AI; turunan isi proyek)  */
/* ------------------------------------------------------------------ */

const GAME_GENRE_LABEL: Record<string, string> = {
  arena: 'Arena 3D', runner: 'Lari Tanpa Akhir', race: 'Balapan', explore: 'Jelajah', duel: 'Duel Beladiri', platform: 'Platformer 3D',
};
const GAME_THEME_LABEL: Record<string, string> = { neon: 'Neon', forest: 'Hutan', city: 'Kota', desert: 'Gurun', ice: 'Es', lava: 'Lava' };
const GAME_WEATHER_LABEL: Record<string, string> = { clear: 'cerah', rain: 'hujan', snow: 'salju' };
const GAME_UNIT: Record<string, string> = { arena: 'gelombang', runner: 'meter', race: 'putaran', explore: 'kristal', duel: 'ronde', platform: 'koin' };
const FILM_GENRE_LABEL: Record<string, string> = {
  drama: 'Drama', action: 'Action', comedy: 'Comedy', thriller: 'Thriller', romance: 'Romance', horror: 'Horror', scifi: 'Sci-Fi', documentary: 'Documentary',
};
const FILM_AUDIENCE: Record<string, string> = {
  drama: 'Penonton umum remaja dan dewasa',
  action: 'Penonton umum 13+',
  comedy: 'Keluarga dan penonton umum',
  thriller: 'Penonton dewasa 17+',
  romance: 'Penonton remaja dan dewasa',
  horror: 'Penonton dewasa 17+',
  scifi: 'Penonton umum 13+',
  documentary: 'Penonton umum',
};
const ANIMATION_GENRE_LABEL: Record<string, string> = {
  animasi: 'Animasi 2D', kartun: 'Kartun', dracin: 'Drama China animasi', drakor: 'Drama Korea animasi', anime: 'Anime', paper: 'Paper / stop-motion',
};
const ANIMATION_AUDIENCE: Record<string, string> = {
  animasi: 'Anak, keluarga, dan penonton umum',
  kartun: 'Anak dan keluarga',
  dracin: 'Penonton remaja dan dewasa',
  drakor: 'Penonton remaja dan dewasa',
  anime: 'Penonton remaja dan dewasa',
  paper: 'Penonton umum dan pencinta seni',
};

const HEX = /^#[0-9a-f]{6}$/i;

export function gameConcept(spec: GameSpec, prompt = ''): ProductionConcept {
  const genre = GAME_GENRE_LABEL[spec.genre] || spec.genre;
  const theme = GAME_THEME_LABEL[spec.world.theme] || spec.world.theme;
  const weather = GAME_WEATHER_LABEL[spec.world.weather] || spec.world.weather;
  const unit = GAME_UNIT[spec.genre] || 'target';
  const audience = spec.difficulty === 'santai'
    ? 'Pemain santai dan keluarga'
    : spec.difficulty === 'gahar'
      ? 'Pemain berpengalaman yang mencari tantangan'
      : 'Pemain kasual hingga menengah';
  return {
    title: spec.title,
    logline: (prompt.trim() || spec.objective).slice(0, 320),
    genre: `${genre} · ${spec.difficulty}`,
    audience,
    pillars: [
      `Tujuan: ${spec.objective}`.slice(0, 180),
      `Dunia: ${theme}, cuaca ${weather}, ${spec.world.size} m, kepadatan ${Math.round(spec.world.density * 100)}%`.slice(0, 180),
      `Tempo: kecepatan ${spec.player.speed} m/s, ${spec.enemies.count} lawan/rintangan, target ${spec.goal} ${unit}`.slice(0, 180),
    ],
    visual: `Tema ${theme}; langit ${spec.world.palette.sky}, aksen ${spec.world.palette.accent}; kualitas ${spec.quality}, jarak pandang ${spec.world.viewDistance} m.`,
    scope: `${genre} · target ${spec.goal} ${unit} · ${spec.timeLimit ? `${spec.timeLimit} detik` : 'tanpa batas waktu'} · ${spec.world.size} m`,
    constraints: [
      'Mesin WebGL mandiri tanpa server atau pustaka luar',
      `Kesulitan ${spec.difficulty} dan aturan genre ${genre} dibaca langsung oleh mesin`,
      `Nyawa pemain ${spec.player.hp} · kualitas render ${spec.quality}`,
    ],
  };
}

export function filmConcept(project: FilmProject, prompt = ''): ProductionConcept {
  const genre = FILM_GENRE_LABEL[project.genre] || project.genre;
  const shots = project.scenes.flatMap((scene) => scene.shots);
  const total = project.scenes.reduce((sum, scene) => sum + scene.seconds, 0);
  const first = project.characters[0];
  const firstBeat = project.scenes[0]?.beat || 'Pembuka';
  const lastBeat = project.scenes[project.scenes.length - 1]?.beat || 'Penutup';
  return {
    title: project.title,
    logline: (project.logline || prompt.trim()).slice(0, 320),
    genre: `${genre} · ${project.ratio}`,
    audience: FILM_AUDIENCE[project.genre] || 'Penonton umum',
    pillars: [
      `Tokoh: ${first ? `${first.name} — ${first.arc || first.appearance}` : 'tokoh utama belum diisi'}`.slice(0, 180),
      `Alur: ${firstBeat} menuju ${lastBeat} dengan konflik yang jelas`.slice(0, 180),
      `Gaya: ${project.style || `sinematik ${genre.toLowerCase()} yang konsisten`}`.slice(0, 180),
    ],
    visual: project.style || `Gaya sinematik ${genre}; rasio ${project.ratio}; warna dan pencahayaan konsisten antar-shot.`,
    scope: `${project.scenes.length} adegan · ${shots.length} shot · ${total} detik · ${project.ratio}`,
    constraints: [
      `Rasio ${project.ratio} dan durasi target ${project.targetDuration || total} detik`,
      'Kontinuitas tokoh, lokasi, dan arah kamera terjaga antar-shot',
      'Prompt visual memuat CONTINUITY dan NEGATIVE',
      'Animatik berbasis keyframe, bukan film dengan pemeran sungguhan',
    ],
  };
}

export function animationConcept(project: AnimationProject, prompt = ''): ProductionConcept {
  const genre = ANIMATION_GENRE_LABEL[project.genre] || project.genre;
  const total = project.scenes.reduce((sum, scene) => sum + scene.seconds, 0);
  const first = project.characters[0];
  const firstBeat = project.scenes[0]?.beat || 'Pembuka';
  const lastBeat = project.scenes[project.scenes.length - 1]?.beat || 'Penutup';
  return {
    title: project.title,
    logline: (project.logline || prompt.trim()).slice(0, 320),
    genre: `${genre} · ${project.ratio}`,
    audience: ANIMATION_AUDIENCE[project.genre] || 'Penonton umum',
    pillars: [
      `Tokoh: ${first ? `${first.name} — ${first.appearance}` : 'tokoh utama belum diisi'}`.slice(0, 180),
      `Alur: ${firstBeat} menuju ${lastBeat} dalam ${project.scenes.length} adegan`.slice(0, 180),
      `Gaya: ${project.style || `visual ${genre.toLowerCase()} yang konsisten`}`.slice(0, 180),
    ],
    visual: project.style || `Gaya ${genre}; palet konsisten; prompt visual tiap adegan memuat ciri tokoh yang sama.`,
    scope: `${project.scenes.length} adegan · ${total} detik · ${project.ratio} · animatik keyframe`,
    constraints: [
      `Rasio ${project.ratio} dan ${project.scenes.length} adegan`,
      'Desain tokoh konsisten di semua adegan',
      'Prompt visual memuat ciri tokoh, gaya, dan larangan teks/watermark',
      'Keyframe demo lokal boleh dipakai; keyframe AI bersifat opsional',
    ],
  };
}

/* ------------------------------------------------------------------ */
/* Pemeriksaan aset dan uji coba                                       */
/* ------------------------------------------------------------------ */

export function gameAssetChecks(spec: GameSpec, live: boolean): ProductionCheck[] {
  const paletteOk = HEX.test(spec.world.palette.sky) && HEX.test(spec.world.palette.fog) && HEX.test(spec.world.palette.ground) && HEX.test(spec.world.palette.accent);
  const genre = GAME_GENRE_LABEL[spec.genre] || spec.genre;
  return [
    {
      id: 'spesifikasi',
      label: 'Spesifikasi dan tujuan terkunci',
      ok: spec.title.trim().length >= 2 && spec.objective.trim().length >= 8 && spec.goal >= 1 && paletteOk,
      detail: `${spec.title} · ${genre} · target ${spec.goal} ${GAME_UNIT[spec.genre] || 'unit'}`,
    },
    {
      id: 'dunia',
      label: 'Dunia, palet, dan performa',
      ok: paletteOk && spec.world.viewDistance >= 70 && spec.world.size >= 60,
      detail: `Tema ${GAME_THEME_LABEL[spec.world.theme] || spec.world.theme}; 4 warna palet; ${spec.world.size} m; kualitas ${spec.quality}.`,
    },
    {
      id: 'pemain',
      label: 'Pemain, lawan, dan aturan',
      ok: spec.player.name.trim().length >= 2 && spec.player.hp >= 1 && spec.player.speed >= 6 && (spec.genre !== 'duel' || spec.enemies.count === 1),
      detail: `${spec.player.name} · nyawa ${spec.player.hp} · ${spec.enemies.count} lawan/rintangan · ${spec.difficulty}.`,
    },
    {
      id: 'pratinjau',
      label: 'Pratinjau mesin berjalan',
      ok: live,
      detail: live ? 'Bingkai pratinjau sudah terpasang; mesin siap diuji.' : 'Pratinjau belum terpasang. Rakit ulang atau muat ulang ke layar siap.',
    },
  ];
}

export function filmAssetChecks(project: FilmProject, keyframes: Record<string, string>): ProductionCheck[] {
  const shots = project.scenes.flatMap((scene) => scene.shots.map((shot) => ({ scene, shot })));
  const total = project.scenes.reduce((sum, scene) => sum + scene.seconds, 0);
  const missingPrompt = shots.filter(({ shot }) => !/CONTINUITY:/i.test(shot.prompt) || !/NEGATIVE:/i.test(shot.prompt)).length;
  const ready = shots.filter(({ shot }) => Boolean(keyframes[shot.id])).length;
  return [
    {
      id: 'naskah',
      label: 'Naskah dan shot list lengkap',
      ok: project.scenes.length >= 3 && shots.length > 0 &&
        project.scenes.every((scene) => scene.action.trim().length >= 4 && scene.shots.length > 0) &&
        shots.every(({ shot }) => shot.action.trim().length >= 4 && shot.camera.trim().length >= 2 && shot.sound.trim().length >= 2),
      detail: `${project.scenes.length} adegan · ${shots.length} shot · ${total} detik.`,
    },
    {
      id: 'tokoh',
      label: 'Tokoh, lokasi, dan kontinuitas',
      ok: project.characters.length >= 1 && project.locations.length >= 1 &&
        project.characters.every((c) => c.name.trim().length >= 2 && c.appearance.trim().length >= 4) &&
        project.locations.every((l) => l.name.trim().length >= 2 && l.description.trim().length >= 4),
      detail: `${project.characters.length} tokoh · ${project.locations.length} lokasi.`,
    },
    {
      id: 'prompt',
      label: 'Prompt visual lengkap (CONTINUITY + NEGATIVE)',
      ok: shots.length > 0 && missingPrompt === 0,
      detail: missingPrompt ? `${missingPrompt} shot belum lengkap — klik Segarkan prompt.` : `${shots.length} shot memuat kontinuitas dan larangan visual.`,
    },
    {
      id: 'keyframe',
      label: 'Minimal satu keyframe siap',
      ok: ready > 0,
      detail: ready ? `${ready}/${shots.length} shot punya keyframe.` : 'Belum ada keyframe — buat keyframe atau lampirkan gambar.',
    },
    {
      id: 'cakupan',
      label: 'Cakupan keyframe',
      ok: ready === shots.length,
      detail: ready === shots.length ? 'Semua shot punya keyframe.' : `${ready}/${shots.length} shot punya keyframe; sisanya placeholder di ekspor.`,
      blocking: false,
    },
  ];
}

export function animationAssetChecks(project: AnimationProject, keyframes: Record<string, string>): ProductionCheck[] {
  const next = project.characters.map((c) => c.id);
  const missingPrompt = project.scenes.filter((scene) => !/consistent/i.test(scene.prompt) || !/no watermark/i.test(scene.prompt)).length;
  const ready = project.scenes.filter((scene) => Boolean(keyframes[scene.id])).length;
  const total = project.scenes.reduce((sum, scene) => sum + scene.seconds, 0);
  return [
    {
      id: 'storyboard',
      label: 'Storyboard lengkap',
      ok: project.scenes.length >= 3 && project.scenes.every((scene) =>
        scene.action.trim().length >= 4 && scene.camera.trim().length >= 2 && (scene.dialogue.trim().length >= 2 || scene.narration.trim().length >= 2)),
      detail: `${project.scenes.length} adegan · ${total} detik · ${project.ratio}.`,
    },
    {
      id: 'karakter',
      label: 'Karakter dan referensi adegan',
      ok: project.characters.length >= 1 &&
        project.characters.every((c) => c.name.trim().length >= 2 && c.appearance.trim().length >= 4) &&
        project.scenes.every((scene) => scene.characterIds.some((id) => next.includes(id))),
      detail: `${project.characters.length} karakter · semua adegan punya tokoh.`,
    },
    {
      id: 'prompt',
      label: 'Prompt visual konsisten',
      ok: project.scenes.length > 0 && missingPrompt === 0,
      detail: missingPrompt ? `${missingPrompt} adegan perlu prompt konsisten — klik Segarkan prompt.` : `${project.scenes.length} prompt memuat ciri konsisten dan larangan watermark.`,
    },
    {
      id: 'keyframe',
      label: 'Minimal satu keyframe siap',
      ok: ready > 0,
      detail: ready ? `${ready}/${project.scenes.length} adegan punya keyframe.` : 'Belum ada keyframe — buat keyframe demo lokal atau keyframe AI.',
    },
    {
      id: 'cakupan',
      label: 'Cakupan keyframe',
      ok: ready === project.scenes.length,
      detail: ready === project.scenes.length ? 'Semua adegan punya keyframe.' : `${ready}/${project.scenes.length} adegan punya keyframe; sisanya placeholder di ekspor.`,
      blocking: false,
    },
  ];
}

export function filmTrialChecks(project: FilmProject, keyframes: Record<string, string>): ProductionCheck[] {
  const shots = project.scenes.flatMap((scene) => scene.shots.map((shot) => ({ scene, shot })));
  const total = project.scenes.reduce((sum, scene) => sum + scene.seconds, 0);
  const hasNarr = shots.some(({ shot }) => Boolean(shot.dialogue.trim() || shot.narration.trim()));
  const ready = shots.filter(({ shot }) => Boolean(keyframes[shot.id])).length;
  return [
    {
      id: 'struktur',
      label: 'Struktur naskah dan shot',
      ok: project.scenes.length >= 3 && shots.length >= project.scenes.length &&
        project.scenes.every((scene) => scene.action.trim().length >= 4) &&
        shots.every(({ shot }) => shot.action.trim().length >= 4 && shot.camera.trim().length >= 2),
      detail: `${project.scenes.length} adegan · ${shots.length} shot siap diuji.`,
    },
    {
      id: 'kontinuitas',
      label: 'Kontinuitas prompt visual',
      ok: shots.length > 0 && shots.every(({ shot }) => /CONTINUITY:/i.test(shot.prompt) && /NEGATIVE:/i.test(shot.prompt)),
      detail: shots.length ? `${shots.length} prompt memuat CONTINUITY dan NEGATIVE.` : 'Belum ada shot.',
    },
    {
      id: 'durasi',
      label: 'Durasi dan rasio konsisten',
      ok: total > 0 && project.targetDuration > 0 && ['16:9', '9:16', '1:1'].includes(project.ratio),
      detail: `Total ${total} detik · target ${project.targetDuration} detik · rasio ${project.ratio}.`,
    },
    {
      id: 'audio',
      label: 'Dialog/narasi dan sound cue',
      ok: hasNarr && shots.every(({ shot }) => shot.sound.trim().length >= 2),
      detail: hasNarr ? 'Ada dialog/narasi dan sound cue untuk setiap shot.' : 'Belum ada dialog atau narasi untuk animatik.',
    },
    {
      id: 'aset',
      label: 'Aset keyframe siap diuji',
      ok: ready > 0,
      detail: ready ? `${ready}/${shots.length} keyframe akan dimuat ulang.` : 'Belum ada keyframe untuk diuji.',
    },
  ];
}

export function animationTrialChecks(project: AnimationProject, keyframes: Record<string, string>): ProductionCheck[] {
  const total = project.scenes.reduce((sum, scene) => sum + scene.seconds, 0);
  const ready = project.scenes.filter((scene) => Boolean(keyframes[scene.id])).length;
  return [
    {
      id: 'struktur',
      label: 'Struktur storyboard dan dialog',
      ok: project.scenes.length >= 3 && project.scenes.every((scene) =>
        scene.action.trim().length >= 4 && scene.camera.trim().length >= 2 && (scene.dialogue.trim().length >= 2 || scene.narration.trim().length >= 2)),
      detail: `${project.scenes.length} adegan · ${total} detik siap diuji.`,
    },
    {
      id: 'gaya',
      label: 'Konsistensi gaya dan prompt',
      ok: project.scenes.length > 0 && project.scenes.every((scene) => /consistent/i.test(scene.prompt) && /no watermark/i.test(scene.prompt)),
      detail: project.scenes.length ? 'Semua prompt memuat ciri konsisten dan larangan watermark.' : 'Belum ada adegan.',
    },
    {
      id: 'durasi',
      label: 'Durasi dan rasio konsisten',
      ok: total > 0 && ['16:9', '9:16', '1:1'].includes(project.ratio),
      detail: `Total ${total} detik · rasio ${project.ratio}.`,
    },
    {
      id: 'narasi',
      label: 'Dialog/narasi siap',
      ok: project.scenes.every((scene) => scene.dialogue.trim().length >= 2 || scene.narration.trim().length >= 2),
      detail: project.scenes.every((scene) => scene.dialogue.trim().length >= 2 || scene.narration.trim().length >= 2)
        ? 'Setiap adegan punya dialog atau narasi.'
        : 'Ada adegan tanpa dialog maupun narasi.',
    },
    {
      id: 'aset',
      label: 'Aset keyframe siap diuji',
      ok: ready > 0,
      detail: ready ? `${ready}/${project.scenes.length} keyframe akan dimuat ulang.` : 'Belum ada keyframe untuk diuji.',
    },
  ];
}

export function trialSummary(checks: ProductionCheck[]): string {
  const blocking = checks.filter((c) => c.blocking !== false);
  const failed = blocking.filter((c) => !c.ok);
  const notes = checks.length - blocking.length;
  if (failed.length) return `Gagal: ${failed.length} dari ${blocking.length} pemeriksaan inti — ${failed.map((c) => c.label).join(', ')}.`;
  return `Lulus: ${blocking.length} pemeriksaan inti${notes ? ` + ${notes} catatan` : ''}.`;
}

export function trialStepsOf(checks: ProductionCheck[]): ProductionTrialStep[] {
  return checks.map((c) => ({ name: c.label, ok: c.ok, detail: c.detail, blocking: c.blocking !== false }));
}

function loadCheckImage(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof Image === 'undefined') {
      resolve(false);
      return;
    }
    const img = new Image();
    let done = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      resolve(ok);
    };
    const timer = window.setTimeout(() => finish(false), 6000);
    img.onload = () => finish(img.naturalWidth > 0 && img.naturalHeight > 0);
    img.onerror = () => finish(false);
    img.src = url;
  });
}

/**
 * Uji coba nyata untuk Film dan Animasi: memeriksa struktur proyek lalu benar-benar memuat
 * setiap keyframe yang tersedia di peramban. Keyframe yang gagal dimuat menggagalkan uji coba.
 */
export async function runMediaTrial(
  kind: 'film' | 'animation',
  project: FilmProject | AnimationProject,
  keyframes: Record<string, string>,
): Promise<{ ok: boolean; summary: string; steps: ProductionCheck[] }> {
  const base = kind === 'film'
    ? filmTrialChecks(project as FilmProject, keyframes)
    : animationTrialChecks(project as AnimationProject, keyframes);
  const ids = kind === 'film'
    ? (project as FilmProject).scenes.flatMap((scene) => scene.shots.map((shot) => shot.id))
    : (project as AnimationProject).scenes.map((scene) => scene.id);
  const urls = ids.map((id) => keyframes[id]).filter((url): url is string => Boolean(url));
  if (typeof Image === 'undefined') {
    base.push({ id: 'muat', label: 'Keyframe dapat dimuat', ok: urls.length > 0, detail: `${urls.length} keyframe tersedia untuk diuji.` });
  } else if (!urls.length) {
    base.push({ id: 'muat', label: 'Keyframe dapat dimuat', ok: false, detail: 'Tidak ada keyframe untuk dimuat.' });
  } else {
    const results = await Promise.all(urls.map((url) => loadCheckImage(url)));
    const loaded = results.filter(Boolean).length;
    const failed = results.length - loaded;
    base.push({
      id: 'muat',
      label: 'Keyframe dapat dimuat',
      ok: loaded > 0 && failed === 0,
      detail: `${loaded} dari ${urls.length} keyframe berhasil dimuat${failed ? `, ${failed} gagal dimuat` : ''}.`,
    });
  }
  const ok = blockingPassed(base);
  return { ok, summary: trialSummary(base), steps: base };
}

/* ------------------------------------------------------------------ */
/* Laporan produksi                                                    */
/* ------------------------------------------------------------------ */

const stageLabel = (id: ProductionStageId) => PRODUCTION_STAGES.find((s) => s.id === id)?.label || id;
const timeLabel = (ts: number) => (ts ? new Date(ts).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
const mark = (ok: boolean) => (ok ? '[x]' : '[ ]');

export function productionManifestMarkdown(state: ProductionState, extras: ProductionExtras): string {
  const c = state.concept;
  const assetBlocking = extras.assetChecks.filter((x) => x.blocking !== false);
  const assetOk = blockingPassed(extras.assetChecks);
  const conceptStatus = state.conceptLockedAt ? `Terkunci ${timeLabel(state.conceptLockedAt)}` : 'Belum dikunci';
  const trialStatus = state.trial ? `${state.trial.ok ? 'Lulus' : 'Gagal'} — ${state.trial.summary}` : 'Belum dijalankan';
  const lines: string[] = [
    `# Laporan Produksi — ${extras.title || c.title || 'Tanpa judul'}`,
    '',
    `Studio: ${PRODUCTION_STUDIO_LABEL[state.studio]} · Tahap aktif: ${stageLabel(state.stage)} · Diperbarui: ${timeLabel(state.updatedAt)}`,
    `Sumber: ${extras.source}`,
    '',
    '## Ringkasan tahap',
    `- Konsep: ${conceptStatus}`,
    `- Aset: ${assetOk ? 'Siap' : 'Belum lengkap'} (${assetBlocking.filter((x) => x.ok).length}/${assetBlocking.length} pemeriksaan inti)`,
    `- Uji coba: ${trialStatus}`,
    `- Ekspor: ${state.exports.length ? `${state.exports.length} berkas tercatat` : 'Belum ada ekspor'}`,
    '',
    '## 1. Konsep',
    `- Judul: ${c.title || '—'}`,
    `- Genre: ${c.genre || '—'}`,
    `- Audiens: ${c.audience || '—'}`,
    `- Premis: ${c.logline || '—'}`,
    `- Arah visual: ${c.visual || '—'}`,
    `- Ruang lingkup: ${c.scope || '—'}`,
    '',
    '### Tiga pilar',
    ...c.pillars.map((p, i) => `${i + 1}. ${p || '—'}`),
    '',
    '### Batasan produksi',
    ...(c.constraints.length ? c.constraints.map((x) => `- ${x}`) : ['- —']),
    '',
    '## 2. Aset',
    ...(extras.assetChecks.length
      ? extras.assetChecks.map((x) => `- ${mark(x.ok)} ${x.label}${x.blocking === false ? ' (catatan)' : ''} — ${x.detail}`)
      : ['- Belum ada pemeriksaan aset.']),
    '',
    '## 3. Uji coba',
    state.trial
      ? [
          `Status: ${state.trial.ok ? 'LULUS' : 'GAGAL'} · ${timeLabel(state.trial.at)}`,
          state.trial.summary,
          '',
          ...state.trial.steps.map((s) => `- ${mark(s.ok)} ${s.name}${s.blocking === false ? ' (catatan)' : ''} — ${s.detail}`),
        ].join('\n')
      : 'Belum dijalankan.',
    '',
    '## 4. Ekspor',
    ...(state.exports.length
      ? state.exports.map((e) => `- ${timeLabel(e.at)} — ${e.label}`)
      : ['Belum ada berkas yang diekspor.']),
    '',
    'Catatan: laporan ini dibuat lokal oleh SuperAI Studio. Data tidak dikirim ke server.',
    '',
  ];
  return lines.join('\n');
}

export function productionManifestJson(state: ProductionState, extras: ProductionExtras): string {
  return JSON.stringify(
    {
      generatedAt: Date.now(),
      studio: state.studio,
      studioLabel: PRODUCTION_STUDIO_LABEL[state.studio],
      stage: state.stage,
      stageLabel: stageLabel(state.stage),
      title: extras.title,
      source: extras.source,
      concept: state.concept,
      conceptLockedAt: state.conceptLockedAt,
      conceptSignature: state.conceptSig,
      assets: extras.assetChecks,
      trial: state.trial,
      exports: state.exports,
    },
    null,
    2,
  );
}

/** Daftar studio yang memakai mode produksi bertahap; dipakai tes dan dokumentasi. */
export const PRODUCTION_STUDIOS: ProductionStudio[] = STUDIOS;
