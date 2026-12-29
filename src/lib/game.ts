/**
 * Studio Game: kontrak spesifikasi game + perender berkas main.
 *
 * Model hanya menulis spesifikasi (angka, genre, palet). Mesin 3D-nya tulisan tangan di
 * game-engine.ts dan disalin apa adanya ke berkas HTML, jadi yang bisa dimainkan dijamin mesin
 * yang sama dengan yang diuji di dalam aplikasi — bukan kode karangan model.
 */
import { createGame } from './game-engine';

export type GameGenre = 'arena' | 'runner' | 'race' | 'explore' | 'duel' | 'platform';
export type GameTheme = 'neon' | 'forest' | 'city' | 'desert' | 'ice' | 'lava';
export type GameWeather = 'clear' | 'rain' | 'snow';
export type GameDifficulty = 'santai' | 'normal' | 'gahar';
export type GameQuality = 'rendah' | 'sedang' | 'tinggi';

/** Hanya dipakai genre `duel`: identitas lawan dan nama jurus khusus. */
export interface GameDuel {
  /** Nama lawan yang tertulis di atas bilah nyawanya. */
  lawan: string;
  /** Warna tubuh lawan. */
  warna: string;
  /** Nama jurus khusus, muncul di HUD saat meter penuh. */
  jurus: string;
}

/** Hanya dipakai genre `platform`: bentuk lintasan pijakan. Semua angkanya dibaca mesin. */
export interface GamePlatform {
  /** Jumlah pijakan dari start sampai gerbang (6-40). Menentukan panjang lintasan. */
  petak: number;
  /** Pengali jarak antar pijakan (0.6-1.3). 1× = 85% panjang lintasan lompatan. */
  celah: number;
  /** Daya lompat (8-18). Puncak = lompat² ÷ 52 meter; panjang lintasan lihat pfJangkau. */
  lompat: number;
  /** true: sebagian pijakan bergeser menyamping dan pemain ikut terbawa. */
  gerak: boolean;
}

export const PF_GRAVITASI = 26;
/** Di udara kuasa kemudi dipotong sampai separuh, jadi melompat bukan sekadar terbang lurus. */
export const PF_KUASA_UDARA = 0.5;
/** Laju lerp kecepatan mesin (basis 0,0016 per detik): v mendekati sasaran dengan konstanta ini. */
export const PF_GESER = -Math.log(0.0016);
/** Porsi panjang lintasan udara yang dipakai sebagai jarak antar pusat pijakan pada celah 1×. */
export const PF_DASAR_RASIO = 0.85;
/** Lompatan terpendek yang masih layak: di bawah ini papan-papan saling menempel dan tidak ada jurang. */
export const PF_LINTASAN_MIN = 4.5;

/** Panjang lintasan lompatan (m): integral kecepatan horizontal selama 2 × daya lompat ÷ gravitasi. */
export const pfJangkau = (speed: number, lompat: number) => {
  const t = (2 * lompat) / PF_GRAVITASI;
  const sasaran = speed * PF_KUASA_UDARA;
  return sasaran * t + (speed - sasaran) * ((1 - Math.exp(-PF_GESER * t)) / PF_GESER);
};
/** Jarak pusat-ke-pusat antar pijakan yang dibangun mesin (meter) untuk kombinasi angka ini. */
export const pfJarak = (celah: number, speed = 15, lompat = 11) => pfJangkau(speed, lompat) * PF_DASAR_RASIO * celah;
/** Jumlah koin yang benar-benar disebar mesin pada lintasan sepanjang ini. */
export const pfKoin = (petak: number) => Math.max(1, Math.round((Math.max(4, petak) - 2) * 0.7));



export interface GamePalette {
  sky: string;
  fog: string;
  ground: string;
  accent: string;
}

export interface GameSpec {
  title: string;
  genre: GameGenre;
  objective: string;
  goal: number;
  timeLimit: number;
  difficulty: GameDifficulty;
  powerups: boolean;
  quality: GameQuality;
  world: {
    size: number;
    theme: GameTheme;
    hills: number;
    density: number;
    weather: GameWeather;
    time: number;
    viewDistance: number;
    palette: GamePalette;
  };
  player: { name: string; color: string; speed: number; hp: number };
  enemies: { count: number; speed: number; hp: number };
  fight?: GameDuel;
  platform?: GamePlatform;
}

export const GENRES: { id: GameGenre; label: string; blurb: string; unit: string; goalLabel: string; controls: string }[] = [
  { id: 'arena', label: 'Arena 3D', blurb: 'Gelombang drone, penembakan, combo dan multiplikator skor.', unit: 'gelombang', goalLabel: 'Jumlah gelombang', controls: 'WASD gerak · SPASI tembak · SHIFT dorong' },
  { id: 'runner', label: 'Lari Tanpa Akhir', blurb: 'Karakter berlari otomatis, hindari rintangan, kumpulkan koin, makin lama makin cepat.', unit: 'meter', goalLabel: 'Target jarak (m)', controls: '←/→ geser lajur · SPASI lompat · SHIFT lari' },
  { id: 'race', label: 'Balapan', blurb: 'Mobil dengan nitro, selip, checkpoint dan hitungan putaran.', unit: 'putaran', goalLabel: 'Jumlah putaran', controls: 'W/S gas-rem · A/D kemudi · SPASI nitro · SHIFT selip' },
  { id: 'explore', label: 'Jelajah', blurb: 'Dunia terbuka untuk dijelajahi, kumpulkan kristal sebelum waktu habis.', unit: 'kristal', goalLabel: 'Jumlah kristal', controls: 'WASD gerak · SPASI lompat · SHIFT lari' },
  { id: 'duel', label: 'Duel Beladiri', blurb: '1 lawan 1 gaya Takken: pukulan, tendangan, blok, kombo, jurus khusus, KO per ronde.', unit: 'ronde', goalLabel: 'Ronde untuk menang', controls: 'A/D maju-mundur · J pukul · K tendang · S blok · W lompat · SPASI jurus khusus' },
  { id: 'platform', label: 'Platformer 3D', blurb: 'Lompat antar pijakan di atas jurang, injak slime dari atas, kumpulkan koin untuk membuka gerbang finis. Tersenggol slime atau jatuh ke dasar memangkas satu nyawa.', unit: 'koin', goalLabel: 'Koin untuk buka gerbang', controls: 'WASD gerak · SPASI lompat · SHIFT dorong · P jeda' },
];

export const THEMES: { id: GameTheme; label: string; palette: GamePalette; ground: string }[] = [
  { id: 'neon', label: 'Neon', palette: { sky: '#0a0f2c', fog: '#182047', ground: '#1a1d2e', accent: '#22d3ee' }, ground: '#171a2b' },
  { id: 'forest', label: 'Hutan', palette: { sky: '#79b7ff', fog: '#b9d7ee', ground: '#3f7a37', accent: '#ffd166' }, ground: '#3f7a37' },
  { id: 'city', label: 'Kota', palette: { sky: '#5b6b8c', fog: '#9aa7bd', ground: '#454a55', accent: '#ff7a59' }, ground: '#454a55' },
  { id: 'desert', label: 'Gurun', palette: { sky: '#8fc7ff', fog: '#e7cf9f', ground: '#c2a25f', accent: '#e0552b' }, ground: '#c2a25f' },
  { id: 'ice', label: 'Es', palette: { sky: '#9fd6ff', fog: '#dcf1ff', ground: '#b9d6e8', accent: '#2f7ed8' }, ground: '#b9d6e8' },
  { id: 'lava', label: 'Lava', palette: { sky: '#2a0a08', fog: '#5a1c10', ground: '#3a1a14', accent: '#ff7b1c' }, ground: '#3a1a14' },
];

const GENRE_DEFAULTS: Record<GameGenre, any> = {
  arena: { goal: 5, timeLimit: 0, enemies: { count: 12, speed: 9, hp: 1 }, player: { speed: 15, hp: 3 } },
  runner: { goal: 1200, timeLimit: 0, enemies: { count: 26, speed: 0, hp: 1 }, player: { speed: 20, hp: 3 } },
  race: { goal: 3, timeLimit: 180, enemies: { count: 26, speed: 0, hp: 1 }, player: { speed: 26, hp: 4 } },
  explore: { goal: 12, timeLimit: 150, enemies: { count: 6, speed: 7, hp: 1 }, player: { speed: 15, hp: 3 } },
  // Duel memakai bilah nyawa 0-100, bukan hati: damage pukulan kecil, jadi pool-nya besar.
  duel: { goal: 2, timeLimit: 60, enemies: { count: 1, speed: 9, hp: 100 }, player: { speed: 9, hp: 100 } },
  platform: { goal: 8, timeLimit: 0, enemies: { count: 6, speed: 5, hp: 1 }, player: { speed: 15, hp: 4 }, platform: { petak: 18, celah: 1, lompat: 11, gerak: true } },
};

export const GAME_STARTERS: { id: string; label: string; hint: string; spec: Partial<GameSpec> }[] = [
  { id: 'neon-run', label: 'Lari Neon Kota', hint: 'genap-ronjang gaya tron', spec: { title: 'Lari Neon', genre: 'runner', world: { theme: 'neon', weather: 'rain' } as any, player: { color: '#22d3ee' } as any } },
  { id: 'hutan-arena', label: 'Arena Hutan', hint: 'drone di antara pohon', spec: { title: 'Arena Rimba', genre: 'arena', world: { theme: 'forest', time: 0.35 } as any, enemies: { count: 14 } as any } },
  {
    id: 'platform-lava',
    label: 'Platform Lava',
    hint: 'lompat antar pijakan di atas jurang lava',
    spec: { title: 'Loncat Cekungan', genre: 'platform', world: { theme: 'lava', hills: 0.2, density: 0.3 } as any, platform: { petak: 16, celah: 1, lompat: 11, gerak: true } as any },
  },
  { id: 'balap-gurun', label: 'Balap Gurun', hint: '3 putaran, nitro, selip', spec: { title: 'Gurun Speed', genre: 'race', world: { theme: 'desert', time: 0.28 } as any } },
  { id: 'es-jelajah', label: 'Jelajah Kristal Es', hint: '12 kristal, 150 detik', spec: { title: 'Kristal Kutub', genre: 'explore', world: { theme: 'ice', weather: 'snow' } as any } },
  { id: 'lava-arena', label: 'Arena Lava', hint: 'sulit, salju abu', spec: { title: 'Cekungan Lava', genre: 'arena', difficulty: 'gahar', world: { theme: 'lava', weather: 'snow' } as any, enemies: { count: 20, speed: 12, hp: 2 } as any } },
  { id: 'duel-takken', label: 'Duel Takken', hint: '1 lawan 1, kombo + jurus khusus', spec: { title: 'Takken: Duel Ring Kota', genre: 'duel', world: { theme: 'city', weather: 'rain' } as any, fight: { lawan: 'Rival Bayangan', warna: '#a855f7', jurus: 'Hantam Badai' } as any } },
];

const num = (v: unknown, dflt: number, lo: number, hi: number): number => {
  const n = Number(v);
  if (!Number.isFinite(n)) return dflt;
  return Math.min(hi, Math.max(lo, n));
};
const bool = (v: unknown, dflt: boolean): boolean => (v === undefined || v === null ? dflt : Boolean(v));
const oneOf = <T extends string>(v: unknown, list: readonly T[], dflt: T): T => (list.includes(String(v) as T) ? (String(v) as T) : dflt);
const text = (v: unknown, max: number, dflt: string): string => {
  const s = String(v ?? '').replace(/\s+/g, ' ').trim();
  return (s || dflt).slice(0, max);
};
const hex = (v: unknown, dflt: string): string => {
  const s = String(v ?? '').trim();
  if (/^#[0-9a-f]{6}$/i.test(s)) return s.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(s)) {
    const h = s.slice(1);
    return `#${h[0]}${h[0]}${h[1]}${h[1]}${h[2]}${h[2]}`.toLowerCase();
  }
  return dflt;
};

/** Bersihkan kontrak model jadi spesifikasi yang pasti bisa dijalankan mesin. */
export function cleanGame(raw: unknown): { spec: GameSpec; problems: string[] } {
  const problems: string[] = [];
  const o = (raw && typeof raw === 'object' ? raw : {}) as Partial<GameSpec> & Record<string, unknown>;
  const genre = oneOf(o.genre ?? (o as any).jenis ?? (o as any).mode, ['arena', 'runner', 'race', 'explore', 'duel', 'platform'] as const, 'arena');
  const duel = genre === 'duel';
  const platform = genre === 'platform';
  const theme = oneOf((o.world as any)?.theme ?? (o as any).tema, ['neon', 'forest', 'city', 'desert', 'ice', 'lava'] as const, 'neon');
  if ((o.world as any)?.theme && theme !== String((o.world as any).theme)) problems.push(`Tema "${String((o.world as any).theme)}" tidak dikenal; dipakai ${theme}.`);
  const base = GENRE_DEFAULTS[genre];
  const w = (o.world || {}) as Partial<GameSpec['world']>;
  const p = (o.player || {}) as Partial<GameSpec['player']>;
  const e = (o.enemies || {}) as Partial<GameSpec['enemies']>;
  const th = THEMES.find((x) => x.id === theme) as { palette: GamePalette };
  const pal = (w.palette || {}) as Partial<GamePalette>;
  const diff = oneOf(o.difficulty ?? (o as any).kesulitan, ['santai', 'normal', 'gahar'] as const, 'normal');

  const f = (o.fight ?? (o as any).duel ?? {}) as Partial<GameDuel>;
  const plRaw = (o.platform ?? (o as any).pipitan ?? {}) as Partial<GamePlatform>;
  // Daya lompat dan kecepatan menentukan panjang lintasan yang masih bisa diseberangi; celah
  // dipaksa turun di sini supaya spesifikasi dari model tidak menghasilkan level yang mati gaya.
  const speedBase = num(p.speed, (base.player as { speed: number }).speed, 6, 48);
  let lompat = Math.round(num(plRaw.lompat, (base as any).platform?.lompat ?? 11, 8, 18));
  const petak = Math.round(num(plRaw.petak, (base as any).platform?.petak ?? 18, 6, 40));
  const lompatMinta = lompat;
  while (lompat < 18 && pfJangkau(speedBase, lompat) < PF_LINTASAN_MIN) lompat += 0.5;
  if (lompat !== lompatMinta) problems.push(`Daya lompat dinaikkan ${lompatMinta} → ${lompat}: dengan ${speedBase} m/s lompatan hanya sepanjang ${pfJangkau(speedBase, lompatMinta).toFixed(1)} m, pijakan akan saling menempel.`);
  const jangkau = pfJangkau(speedBase, lompat);
  let celah = num(plRaw.celah, (base as any).platform?.celah ?? 1, 0.6, 1.3);
  if (pfJarak(celah, speedBase, lompat) > jangkau * 1.15) {
    const lama = celah;
    celah = Math.max(0.6, Math.min(1.3, (jangkau * 1.15) / (jangkau * PF_DASAR_RASIO)));
    if (Math.abs(lama - celah) > 0.02) problems.push(`Celah ${lama.toFixed(2)}× tak mendarat dengan kecepatan ${speedBase} m/s dan lompat ${lompat} (lintasan ${jangkau.toFixed(1)} m); diturunkan jadi ${celah.toFixed(2)}×.`);
  }
  const koinTersedia = pfKoin(petak);
  const panjangLintasan = petak * pfJarak(celah, speedBase, lompat) + 16;
  const sizeButuh = Math.ceil(panjangLintasan / 0.92);
  const platformOn = platform;
  const sizeMinta = Math.round(num(w.size, duel ? 130 : 220, 90, 400));
  const sizePakai = platformOn ? Math.min(400, Math.max(sizeMinta, sizeButuh)) : sizeMinta;
  if (platformOn && sizePakai > sizeMinta) problems.push(`Ukuran dunia dinaikkan jadi ${sizePakai} m supaya lintasan ${petak} pijakan muat (perlu ${sizeButuh} m).`);
  const goalMinta = Math.round(num(o.goal ?? (o as any).target, base.goal ?? 5, duel ? 1 : genre === 'runner' ? 200 : 1, duel ? 5 : genre === 'runner' ? 6000 : genre === 'race' ? 12 : platformOn ? koinTersedia : 40));
  if (platformOn && goalMinta > koinTersedia) problems.push(`Target ${goalMinta} koin mustahil: lintasan ${petak} pijakan hanya menampung ${koinTersedia} koin. Target diturunkan.`);
  const spec: GameSpec = {
    title: text(o.title ?? (o as any).judul, 42, 'Game SuperAI'),
    genre,
    objective: text(o.objective ?? (o as any).tujuan, 120, objectiveFor(genre, num(o.goal, base.goal ?? 5, 1, 99999))),
    goal: platformOn ? Math.min(goalMinta, koinTersedia) : goalMinta,
    timeLimit: Math.round(num(o.timeLimit ?? (o as any).batasWaktu, duel ? 60 : genre === 'explore' ? 150 : genre === 'race' ? 180 : 0, 0, 900)),
    difficulty: diff,
    powerups: bool(o.powerups, true),
    quality: oneOf(o.quality, ['rendah', 'sedang', 'tinggi'] as const, 'sedang'),
    world: {
      size: sizePakai,
      theme,
      hills: num(w.hills, duel ? 0.3 : platform ? 0.2 : genre === 'race' ? 0.4 : 0.55, 0, 1),
      density: num(w.density, duel ? 0.45 : platform ? 0.35 : 0.7, 0, 1),
      weather: oneOf(w.weather ?? (o as any).cuaca, ['clear', 'rain', 'snow'] as const, 'clear'),
      time: num(w.time ?? (o as any).waktu, 0.32, 0, 1),
      viewDistance: Math.round(num(w.viewDistance, 150, 70, 380)),
      palette: {
        sky: hex(pal.sky, th.palette.sky),
        fog: hex(pal.fog, th.palette.fog),
        ground: hex(pal.ground, th.palette.ground),
        accent: hex(pal.accent, th.palette.accent),
      },
    },
    player: {
      name: text(p.name, 24, genre === 'race' ? 'Mobil Balap' : genre === 'runner' ? 'Pelari' : duel ? 'Petarung' : 'Pilot'),
      color: hex(p.color, th.palette.accent),
      speed: num(p.speed, (base.player as { speed: number }).speed, 6, 48),
      hp: Math.round(num(p.hp ?? (p as any).nyawa, (base.player as { hp: number }).hp, duel ? 20 : 1, duel ? 200 : 9)),
    },
    enemies: {
      count: Math.round(num(e.count ?? (o as any).musuh, (base.enemies as { count: number }).count, 0, 40)),
      speed: num(e.speed, (base.enemies as { speed: number }).speed, 0, 26),
      hp: Math.round(num(e.hp, (base.enemies as { hp: number }).hp ?? 1, duel ? 20 : 1, duel ? 200 : 6)),
    },
    fight: duel ? { lawan: text(f.lawan ?? (f as any).opponent, 18, 'Rival Bayangan'), warna: hex(f.warna ?? (f as any).color, '#a855f7'), jurus: text(f.jurus ?? (f as any).special, 18, 'Hantam Badai') } : undefined,
    platform: platform ? { petak, celah: Math.round(celah * 100) / 100, lompat, gerak: plRaw.gerak === undefined ? Boolean((base as any).platform?.gerak) : bool(plRaw.gerak, true) } : undefined,
  };

  if (duel && spec.enemies.count !== 1) {
    spec.enemies.count = 1;
    problems.push('Duel hanya punya satu lawan; jumlah musuh dipaksa jadi 1.');
  }

  // Runner: hitangan rintangan yang disebar mesin. Race: rambu kerucut di lintasan.
  if (genre === 'runner' && spec.enemies.count === 0) spec.enemies.count = 26;
  if (genre === 'race' && spec.enemies.count === 0) spec.enemies.count = 26;
  if (genre === 'arena' && spec.enemies.count === 0) {
    spec.enemies.count = 10;
    problems.push('Arena tanpa musuh tidak ada yang dilakukan; jumlah musuh dinaikkan jadi 10.');
  }
  if (platform) {
    // Mesin menaruh satu slime di tiap pijakan bernomor ganjil antara start dan gerbang.
    const slimeMuat = Math.max(0, Math.floor((spec.platform!.petak - 3) / 2));
    if (spec.enemies.count > slimeMuat) {
      problems.push(`Lintasan ${spec.platform!.petak} pijakan hanya memuat ${slimeMuat} slime patroli; jumlah lawan diturunkan dari ${spec.enemies.count}.`);
      spec.enemies.count = slimeMuat;
    }
    spec.enemies.hp = 1;
  }
  if (o.quality && spec.quality !== String(o.quality)) problems.push(`Mutu "${String(o.quality)}" tidak dikenal; dipakai sedang.`);
  if (!raw) problems.push('Balasan model kosong; spesifikasi bawaan dipakai supaya game tetap bisa dimainkan.');

  return { spec, problems };
}

export function objectiveFor(genre: GameGenre, goal: number): string {
  if (genre === 'arena') return `Bertahan ${goal} gelombang musuh dan kumpulkan skor setinggi mungkin`;
  if (genre === 'runner') return `Lari ${goal} meter, hindari rintangan, kumpulkan koin`;
  if (genre === 'race') return `Selesaikan ${goal} putaran lewat semua checkpoint sebelum waktu habis`;
  if (genre === 'duel') return `Menangkan ${goal} ronde dulu — buat lawan KO sebelum bilah nyawa sendiri habis`;
  if (genre === 'platform') return `Kumpulkan ${goal} koin di sepanjang pijakan, lalu capai gerbang finis — jatuh ke dasar jurang memangkas satu nyawa`;
  return `Kumpulkan ${goal} kristal sebelum waktu habis, hati-hati drone penjaga`;
}

/** Penerjem prompt lokal: tanpa model pun game langsung jadi. */
export function specFromPrompt(input: string): GameSpec {
  const t = input.toLowerCase();
  const has = (...k: string[]) => k.some((x) => t.includes(x));
  let genre: GameGenre = 'arena';
  if (has('takken', 'tekken', 'duel', 'beladiri', 'berkelahi', 'berantem', 'pukul', 'tendang', 'petarung', 'fighting', 'fight', 'kempo', 'karate', 'taekwondo', 'mma', 'ring', 'bosman')) genre = 'duel';
  else if (has('platform', 'pijakan', 'lompat antar', 'jumping', 'jump game', 'mario', 'crash', 'jurang', 'tebing')) genre = 'platform';
  else if (has('lari', 'runner', 'endless', 'dino')) genre = 'runner';
  else if (has('balap', 'mobil', 'race', 'racing', 'motor', 'drift', 'kart')) genre = 'race';
  else if (has('jelajah', 'eksplor', 'open world', 'dunia terbuka', 'harta', 'kristal', 'kumpulkan')) genre = 'explore';
  let theme: GameTheme = 'neon';
  if (has('hutan', 'pohon', 'rimba', 'gunung', 'sawah')) theme = 'forest';
  else if (has('kota', 'gedung', 'urban', 'tron', 'cyber')) theme = 'city';
  else if (has('gurun', 'pasir', 'mesir', 'sahara')) theme = 'desert';
  else if (has('es', 'salju', 'kutub', 'winter', 'frost')) theme = 'ice';
  else if (has('lava', 'gunung berapi', 'neraka', 'vulkan')) theme = 'lava';
  const weather: GameWeather = has('hujan', 'rain', 'basah') ? 'rain' : has('salju', 'snow', 'badai') ? 'snow' : 'clear';
  const difficulty: GameDifficulty = has('santai', 'mudah', 'kids', 'anak') ? 'santai' : has('gahar', 'sulit', 'hardcore', 'neraka') ? 'gahar' : 'normal';
  const m = t.match(/(\d{2,4})\s*(m|meter)/) || t.match(/target\s*(\d+)/);
  const mr = genre === 'duel' ? t.match(/(\d)\s*(ronde|ronde-menang|r)/) : null;
  const goal = mr ? Number(mr[1]) : m ? Number(m[1]) : genre === 'runner' ? 1000 : genre === 'race' ? 3 : genre === 'explore' ? 12 : genre === 'duel' ? 2 : genre === 'platform' ? 8 : 5;
  const title = input.trim().split('\n')[0].slice(0, 30).replace(/\s+/g, ' ').trim();
  const raw = {
    title: title && title.length > 2 ? title : `Petualangan ${theme}`,
    genre,
    theme,
    weather,
    difficulty,
    goal,
    timeLimit: genre === 'explore' ? 150 : genre === 'race' ? 180 : genre === 'duel' ? 60 : 0,
    world: { theme, weather },
  };
  const out = cleanGame(raw);
  out.spec.objective = objectiveFor(out.spec.genre, out.spec.goal);
  return out.spec;
}

/** Kontrak JSON yang diminta ke model. */
export const GAME_SCHEMA = `{
  "title": "nama game (maks 40 huruf)",
  "genre": "arena" | "runner" | "race" | "explore" | "duel" | "platform",
  "objective": "satu kalimat tujuan game dalam bahasa Indonesia",
  "goal": angka target (arena=gelombang 1-40, runner=meter 200-6000, race=putaran 1-12, explore=kristal 1-40, duel=ronde yang harus dimenangkan 1-5, platform=koin sebelum gerbang terbuka 1-jumlah koin yang muat di lintasan),
  "timeLimit": detik (0 untuk tanpa batas; duel=60 detik per ronde),
  "difficulty": "santai" | "normal" | "gahar" — mempengaruhi jumlah & kecepatan musuh/rintangan di semua genre,
  "powerups": true/false (arena=jatuhan heart/koin, explore=heart, race=pad nitro, runner=pad nitro, platform=heart di pijakan; duel tidak memakainya),
  "quality": "rendah" | "sedang" | "tinggi",
  "world": { "size": 90-400, "theme": "neon|forest|city|desert|ice|lava", "hills": 0-1, "density": 0-1, "weather": "clear|rain|snow", "time": 0-1, "viewDistance": 70-380,
             "palette": { "sky": "#rrggbb", "fog": "#rrggbb", "ground": "#rrggbb", "accent": "#rrggbb" } },
  "player": { "name": "…", "color": "#rrggbb", "speed": 6-48, "hp": "1-9 (hati), duel: 20-200 poin bilah nyawa" },
  "enemies": { "count": "0-40 (arena=pemuncak gelombang, explore=drone, platform=slime patroli, runner=jumlah rintangan, race=jumlah rambu, duel selalu 1)",
               "speed": 0-26, "hp": "1-6, duel: 20-200 nyawa lawan (platform tidak memakai hp)" },
  "fight": { "lawan": "nama tampil di HUD (duel saja)", "warna": "#rrggbb tubuh lawan", "jurus": "nama jurus khusus pemain" },
  "platform": { "petak": "jumlah pijakan 6-40 (platform saja; menentukan panjang lintasan)",
                "celah": "0.6-1.3 (1× = 85% panjang lintasan lompatan)", "lompat": "daya lompat 8-18", "gerak": "true bila sebagian pijakan bergeser menyamping" }
}`;

export function gamePromptText(spec: GameSpec): string {
  return [
    `Spesifikasi game 3D yang diminta pengguna (${spec.genre}, tema ${spec.world.theme}).`,
    `Tujuan: ${spec.objective}`,
    'Kembalikan HANYA JSON cocok skema berikut, tanpa komentar:',
    GAME_SCHEMA,
  ].join('\n\n');
}

/**
 * Berkas HTML tunggal yang bisa dibuka tanpa server dan tanpa internet: mesin disalin dari fungsi
 * yang sama dipakai aplikasi, jadi tidak ada perbedaan perilaku antara pratinjau dan unduhan.
 */
export function gameHtml(spec: GameSpec): string {
  const src = createGame
    .toString()
    .replace(/<\/script/gi, '<\\/script');
  const meta = {
    title: spec.title,
    genre: spec.genre,
    objective: spec.objective,
  };
  return `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<meta name="theme-color" content="${spec.world.palette.sky}">
<title>${escapeHtml(meta.title)}</title>
<style>
  *{box-sizing:border-box}
  html,body{margin:0;height:100%;background:${spec.world.palette.sky};overflow:hidden;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#fff}
  #wrap{position:fixed;inset:0}
  canvas{display:block;width:100%;height:100%;touch-action:none}
  #badge{position:absolute;left:50%;transform:translateX(-50%);bottom:6px;font:600 10px/1 system-ui;color:rgba(255,255,255,.35);pointer-events:none}
</style>
</head>
<body>
<div id="wrap"><canvas id="stage"></canvas><div id="badge">${escapeHtml(meta.genre)} · SuperAI Studio</div></div>
<script>
(function(){
  var SPEC = ${JSON.stringify(spec)};
  var canvas = document.getElementById('stage');
  try {
    var createGame = ${src};
    window.game = createGame(canvas, SPEC, {});
  } catch (err) {
    document.getElementById('wrap').innerHTML = '<div style="padding:24px;font:600 14px/1.6 system-ui">Mesin game gagal dimuat: ' + String(err && err.message ? err.message : err) + '</div>';
  }
})();
</script>
</body>
</html>`;
}

const escapeHtml = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);

/** Ringkasan satu baris untuk daftar artefak. */
export function specSummary(spec: GameSpec): string {
  const g = GENRES.find((x) => x.id === spec.genre);
  const t = THEMES.find((x) => x.id === spec.world.theme);
  return `${g ? g.label : spec.genre} · ${t ? t.label : spec.world.theme} · target ${spec.goal} ${g ? g.unit : ''}${spec.timeLimit ? ` · ${spec.timeLimit} dtk` : ''} · ${spec.difficulty}`;
}
