import { workspaceKey } from './profiles';

export type FilmGenre = 'drama' | 'action' | 'comedy' | 'thriller' | 'romance' | 'horror' | 'scifi' | 'documentary';
export type FilmRatio = '16:9' | '9:16' | '1:1';
export type ShotSize = 'wide' | 'medium' | 'close-up' | 'insert' | 'ots';

export interface FilmGenreInfo {
  id: FilmGenre;
  label: string;
  short: string;
  visual: string;
  palette: string;
  beats: { name: string; action: string; camera: string; sound: string }[];
}

export const FILM_GENRES: FilmGenreInfo[] = [
  {
    id: 'drama', label: 'Drama', short: 'Konflik, emosi, karakter',
    visual: 'cinematic live-action drama, nuanced performances, realistic lighting, detailed contemporary sets, coherent character continuity',
    palette: 'muted natural colours, emotional highlights, soft film grain',
    beats: [
      { name: 'Pembuka', action: 'Perkenalkan tokoh dan keinginan yang mendorongnya.', camera: 'wide establishing shot, lambat', sound: 'ambience lokasi, musik minimal' },
      { name: 'Rutinitas', action: 'Tunjukkan kehidupan sebelum konflik membesar.', camera: 'observational medium shot', sound: 'suara sehari-hari' },
      { name: 'Pemicu', action: 'Peristiwa kecil mengubah arah cerita.', camera: 'close-up reaksi, cut to detail', sound: 'satu efek penarik perhatian' },
      { name: 'Konflik', action: 'Tokoh menghadapi hambatan pertama yang nyata.', camera: 'tense two-shot', sound: 'musik menegang perlahan' },
      { name: 'Revelasi', action: 'Fakta baru mengubah hubungan atau tujuan.', camera: 'reaction close-up', sound: 'hening singkat, lalu motif baru' },
      { name: 'Keputusan', action: 'Tokoh memilih jalan yang sulit.', camera: 'dramatic medium lalu wide', sound: 'strings naik, ambience menyempit' },
      { name: 'Klimaks', action: 'Pilihan tokoh menghasilkan konsekuensi utama.', camera: 'dynamic wide/medium, gerak terkontrol', sound: 'puncak musik dan foley sinkron' },
      { name: 'Penutup', action: 'Tunjukkan hasil dan emosi akhir yang logis.', camera: 'hero close-up lalu pull-back', sound: 'musik mereda, location tone' },
    ],
  },
  {
    id: 'action', label: 'Action', short: 'Aksi, kejar-kejaran, stunt',
    visual: 'cinematic action film, realistic physics, clear geography, dynamic camera, coherent stunt continuity, detailed urban or natural sets',
    palette: 'high contrast, cool shadows, warm highlights, filmic grain',
    beats: [
      { name: 'Mis', action: 'Tokoh menerima tujuan yang jelas.', camera: 'low-angle hero shot', sound: 'musik pembuka, radio/telepon' },
      { name: 'Persiapan', action: 'Tokoh menyiapkan rencana dan perlengkapan.', camera: 'insert hands and equipment', sound: 'foley perlengkapan' },
      { name: 'Kejutan', action: 'Rencana terganggu oleh ancaman tak terduga.', camera: 'handheld medium, cepat', sound: 'impact, alarm, musik naik' },
      { name: 'Kejar-kejaran', action: 'Tokoh bergerak menuju sasaran dengan rintangan.', camera: 'tracking wide dan medium', sound: 'langkah, kendaraan, musik ritmis' },
      { name: 'Kalah Sementara', action: 'Tokoh kehilangan keunggulan.', camera: 'wide lalu close-up lelah', sound: 'musik turun, ambience kosong' },
      { name: 'Strategi Baru', action: 'Tokoh menemukan cara berbeda.', camera: 'insert detail, medium shot', sound: 'foley detail, motif kembali' },
      { name: 'Konfrontasi', action: 'Aksi utama mencapai puncak.', camera: 'dynamic wide, impact close-up', sound: 'stomp, impact, orkestra penuh' },
      { name: 'Aftermath', action: 'Tokoh menilai hasil dan korban.', camera: 'static wide, close-up akhir', sound: 'musi reda, suara lingkungan' },
    ],
  },
  {
    id: 'comedy', label: 'Comedy', short: 'Salah paham, timing, punchline',
    visual: 'cinematic comedy, expressive performances, bright natural lighting, clear comic staging, coherent character continuity',
    palette: 'bright saturated colours, warm daylight, playful contrast',
    beats: [
      { name: 'Situasi', action: 'Tokoh berada dalam situasi biasa.', camera: 'wide shot, eye level', sound: 'ambience ringan, musik ceria' },
      { name: 'Salah Paham', action: 'Kesalahpahaman kecil muncul.', camera: 'two-shot, timing cepat', sound: 'dialog natural, efek kecil' },
      { name: 'Eskalasi', action: 'Usaha memperbaiki justru memperburuk.', camera: 'medium dan insert', sound: 'foley komedi, musik bertambah' },
      { name: 'Kekacauan', action: 'Semua tokoh terlibat dalam kekacauan.', camera: 'ensemble wide', sound: 'rantai efek komedi' },
      { name: 'Titik Rendah', action: 'Tokoh dianggap sebagai penyebab masalah.', camera: 'reaction close-up', sound: 'hening konyol' },
      { name: 'Ide Sederhana', action: 'Tokoh menemukan solusi tak terduga.', camera: 'insert ide, medium shot', sound: 'motif ceria kembali' },
      { name: 'Punchline', action: 'Solusi berhasil dengan cara lucu.', camera: 'wide reveal, freeze-frame', sound: 'efek akhir, musik komedi' },
      { name: 'Reaksi', action: 'Tokoh menunjukkan reaksi akhir.', camera: 'ensemble close-up', sound: 'dialog pendek, ambience' },
    ],
  },
  {
    id: 'thriller', label: 'Thriller', short: 'Tegangan, rahasia, kejar',
    visual: 'cinematic thriller, controlled shadows, realistic environments, suspenseful editing, coherent clue and character continuity',
    palette: 'cool desaturated colours, deep shadows, sharp highlights',
    beats: [
      { name: 'Normal', action: 'Tokoh menjalani hari seperti biasa.', camera: 'static wide', sound: 'location tone, denyut pelan' },
      { name: 'Petunjuk', action: 'Detail aneh muncul.', camera: 'insert clue', sound: 'satu sound detail, denyut' },
      { name: 'Ancaman', action: 'Tokoh menyadari ada yang mengawasi.', camera: 'medium shot, sudut terkontrol', sound: 'musik tegang, langkah' },
      { name: 'Investigasi', action: 'Tokoh mengikuti petunjuk.', camera: 'tracking medium, insert', sound: 'foley investigasi, denyut' },
      { name: 'Pengkhianatan', action: 'Sumber yang dipercaya ternyata berbahaya.', camera: 'tense two-shot', sound: 'dialog pelan, musik tajam' },
      { name: 'Terjepit', action: 'Tokoh kehilangan pilihan aman.', camera: 'wide lalu close-up', sound: 'musik mendesak' },
      { name: 'Konfrontasi', action: 'Tokoh menghadapi ancaman utama.', camera: 'dynamic medium, controlled shake', sound: 'impact, denyut cepat' },
      { name: 'Sisa', action: 'Masalah selesai tetapi ada ketidakpastian.', camera: 'static close-up, slow pull-back', sound: 'musik menggantung, ambience' },
    ],
  },
  {
    id: 'romance', label: 'Romance', short: 'Pertemuan, chemistry, emosi',
    visual: 'cinematic romance, natural skin tones, soft lighting, intimate compositions, coherent wardrobe and location continuity',
    palette: 'warm pastel colours, golden highlights, soft shadows',
    beats: [
      { name: 'Pertemuan', action: 'Dua tokoh bertemu tanpa rencana.', camera: 'wide establishing, eye level', sound: 'ambience, musik lembut' },
      { name: 'Senyum', action: 'Momen kecil menciptakan ketertarikan.', camera: 'close-up, two-shot', sound: 'musik akustik, suara alam' },
      { name: 'Jarak', action: 'Perbedaan keadaan menciptakan hambatan.', camera: 'separate compositions', sound: 'musik melankolis' },
      { name: 'Kedekatan', action: 'Tokoh berbagi momen jujur.', camera: 'intimate medium, close-up', sound: 'dialog natural, musik hangat' },
      { name: 'Salah Paham', action: 'Kurang komunikasi menimbulkan konflik.', camera: 'tense two-shot', sound: 'musik turun, ambience' },
      { name: 'Pengakuan', action: 'Tokoh memilih berkata jujur.', camera: 'emotional close-up', sound: 'strings naik perlahan' },
      { name: 'Pilihan', action: 'Keduanya mengambil keputusan penting.', camera: 'wide, medium, close-up', sound: 'puncak emosi, foley ringan' },
      { name: 'Harapan', action: 'Akhiri dengan kemungkinan baru.', camera: 'slow pull-back, golden light', sound: 'musim penuh harapan' },
    ],
  },
  {
    id: 'horror', label: 'Horror', short: 'Suasana, misteri, ketegangan',
    visual: 'cinematic horror, realistic shadows, restrained effects, coherent geography, unsettling atmosphere without graphic gore',
    palette: 'cold desaturated colours, deep blacks, sickly highlights',
    beats: [
      { name: 'Datang', action: 'Tokoh memasuki tempat yang asing.', camera: 'wide, slow push-in', sound: 'wind, creak, drone pelan' },
      { name: 'Suasana', action: 'Detail tempat menunjukkan sesuatu salah.', camera: 'insert, medium shot', sound: 'foley rumah, denyut' },
      { name: 'Bunyi', action: 'Suara tak terjelaskan terdengar.', camera: 'reaction close-up', sound: 'sound cue tajam, hening' },
      { name: 'Jejak', action: 'Tokoh menemukan bukti kehadiran.', camera: 'insert clue, wide', sound: 'napas, langkah, drone' },
      { name: 'Muncul', action: 'Ancaman terlihat sebagian.', camera: 'shadow medium, quick cut', sound: 'impact lembut, musik tegang' },
      { name: 'Lari', action: 'Tokoh berusaha keluar.', camera: 'tracking wide, handheld', sound: 'langkah, pintu, musik cepat' },
      { name: 'Menghadapi', action: 'Tokoh menghadapi sumber ancaman.', camera: 'static wide, close-up', sound: 'denyut maksimum, hening' },
      { name: 'Akhir', action: 'Satu ketegangan tersisa.', camera: 'slow pull-out, final detail', sound: 'drone menurun, ambience' },
    ],
  },
  {
    id: 'scifi', label: 'Sci-Fi', short: 'Dunia masa depan, teknologi',
    visual: 'cinematic science fiction, coherent futuristic design, realistic materials, controlled VFX, detailed environments and character continuity',
    palette: 'cool blues, neon accents, deep shadows, crisp highlights',
    beats: [
      { name: 'Dunia', action: 'Tampilkan aturan dunia masa depan.', camera: 'epic wide establishing', sound: 'ambience futuristik, theme' },
      { name: 'Tokoh', action: 'Perkenalkan tokoh dan perannya.', camera: 'medium, detail teknologi', sound: 'suara perangkat, musik' },
      { name: 'Anomali', action: 'Sesuatu melanggar aturan.', camera: 'insert anomaly, reaction', sound: 'glitch, alarm, musik tegang' },
      { name: 'Ekspedisi', action: 'Tokoh bergerak menyelidiki.', camera: 'tracking wide, medium', sound: 'foley ekspedisi, theme' },
      { name: 'Kebenaran', action: 'Asal anomali terungkap.', camera: 'close-up, wide reveal', sound: 'musik naik, suara sistem' },
      { name: 'Dilema', action: 'Teknologi memaksa pilihan sulit.', camera: 'tense two-shot', sound: 'dialog, musik minimal' },
      { name: 'Konfrontasi', action: 'Tokoh menghadapi konsekuensi.', camera: 'dynamic wide, impact close-up', sound: 'VFX sound, orkestra' },
      { name: 'Horizon Baru', action: 'Dunia berubah dan misi berikutnya muncul.', camera: 'panoramic pull-back', sound: 'theme penuh harapan' },
    ],
  },
  {
    id: 'documentary', label: 'Documentary', short: 'Sumber, konteks, observasi',
    visual: 'observational documentary realism, natural light, respectful portrayal, credible environments, no fabricated evidence or staged claims',
    palette: 'natural colours, honest contrast, subtle film grain',
    beats: [
      { name: 'Konteks', action: 'Perkenalkan tempat, waktu, dan topik.', camera: 'establishing wide', sound: 'location sound, narasi pembuka' },
      { name: 'Tokoh', action: 'Kenalkan orang dan perannya.', camera: 'eye-level medium', sound: 'dialog asli, narasi singkat' },
      { name: 'Ritual', action: 'Tampilkan aktivitas yang relevan.', camera: 'observational detail', sound: 'sync sound dominan' },
      { name: 'Tantangan', action: 'Jelaskan hambatan tanpa sensasionalisme.', camera: 'restrained medium', sound: 'narasi tenang, musik jarang' },
      { name: 'Perspektif', action: 'Tambahkan sudut pandang lain.', camera: 'interview two-shot', sound: 'dialog, room tone' },
      { name: 'Bukti', action: 'Tampilkan data atau proses yang dapat diamati.', camera: 'insert evidence, wide', sound: 'sync sound, narasi' },
      { name: 'Dampak', action: 'Perubahan nyata pada tokoh atau tempat.', camera: 'before/after composition', sound: 'musik hangat, location sound' },
      { name: 'Penutup', action: 'Rangkum dan nyatakan batas informasi.', camera: 'closing wide', sound: 'narasi penutup, ambience' },
    ],
  },
];

export interface FilmCharacter {
  id: string;
  name: string;
  role: string;
  appearance: string;
  arc: string;
}

export interface FilmLocation {
  id: string;
  name: string;
  setting: string;
  time: string;
  description: string;
}

export interface FilmShot {
  id: string;
  index: number;
  size: ShotSize;
  camera: string;
  action: string;
  dialogue: string;
  narration: string;
  sound: string;
  seconds: number;
  prompt: string;
  seed: number;
}

export interface FilmScene {
  id: string;
  index: number;
  heading: string;
  time: string;
  locationId: string;
  characterIds: string[];
  beat: string;
  action: string;
  dialogue: string;
  narration: string;
  sound: string;
  transition: string;
  seconds: number;
  shots: FilmShot[];
}

export interface FilmProject {
  v: 1;
  id: string;
  title: string;
  logline: string;
  genre: FilmGenre;
  ratio: FilmRatio;
  targetDuration: number;
  style: string;
  tone: string;
  characters: FilmCharacter[];
  locations: FilmLocation[];
  scenes: FilmScene[];
  source: 'lokal' | 'ai' | 'impor';
  note: string;
  updatedAt: number;
}

export interface BuildFilmInput {
  idea: string;
  genre: FilmGenre;
  ratio: FilmRatio;
  sceneCount: number;
  secondsPerShot: number;
  shotsPerScene: number;
  characterBrief: string;
  locationBrief: string;
  style: string;
  tone: string;
}

const STORAGE_KEY = 'superai.film.v1';
const text = (value: unknown, max: number, fallback = '') => typeof value === 'string' ? value.trim().slice(0, max) : fallback;
const number = (value: unknown, fallback: number, min: number, max: number) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : fallback;
};
const idOf = (value: unknown, fallback: string) => text(value, 60, fallback).replace(/[^A-Za-z0-9_-]/g, '-') || fallback;
const SHOT_SIZES: ShotSize[] = ['wide', 'medium', 'close-up', 'insert', 'ots'];

function hashText(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 167951);
  }
  return hash >>> 0;
}

export function filmGenre(id: FilmGenre): FilmGenreInfo {
  return FILM_GENRES.find((item) => item.id === id) ?? FILM_GENRES[0];
}

export function parseFilmCharacters(source: string): FilmCharacter[] {
  return source.split(/\r?\n|;/).map((row) => row.trim()).filter(Boolean).slice(0, 8).map((row, i) => {
    const [name = `Tokoh ${i + 1}`, role = i === 0 ? 'Tokoh utama' : 'Tokoh pendamping', appearance = 'penampilan konsisten, ekspresi jelas, pakaian khas', arc = 'berubah melalui konflik cerita'] = row.split('|').map((part) => part.trim());
    return { id: `karakter-${i + 1}`, name: name.slice(0, 50), role: role.slice(0, 80), appearance: appearance.slice(0, 240), arc: arc.slice(0, 240) };
  });
}

export function parseFilmLocations(source: string): FilmLocation[] {
  return source.split(/\r?\n|;/).map((row) => row.trim()).filter(Boolean).slice(0, 8).map((row, i) => {
    const [name = `Lokasi ${i + 1}`, setting = 'INT.', time = 'SIANG', description = 'ruang dengan detail yang konsisten'] = row.split('|').map((part) => part.trim());
    return { id: `lokasi-${i + 1}`, name: name.slice(0, 60), setting: setting.slice(0, 12), time: time.slice(0, 20), description: description.slice(0, 300) };
  });
}

function shotPrompt(project: FilmProject, scene: FilmScene, shot: FilmShot, previous?: FilmShot): string {
  const info = filmGenre(project.genre);
  const characters = project.characters.filter((character) => scene.characterIds.includes(character.id));
  const location = project.locations.find((item) => item.id === scene.locationId);
  const continuity = previous ? `CONTINUITY: Continue directly from the previous shot. Previous END FRAME: ${previous.action}` : 'CONTINUITY: Establish the scene geography and character positions.';
  return [
    `FILM SHOT ${scene.index + 1}.${shot.index + 1} · ${shot.size.toUpperCase()} · ${shot.seconds}s`,
    `GENRE: ${info.label} · ${project.tone}`,
    `CORE STORY: ${project.logline}`,
    `GLOBAL STYLE: ${project.style || info.visual}`,
    `CHARACTER IDENTITY: ${characters.map((character) => `${character.name} (${character.role}): ${character.appearance}; arc: ${character.arc}`).join('; ') || 'Tokoh konsisten dengan cerita.'}`,
    `LOCATION: ${location ? `${location.setting} ${location.name} · ${location.time} · ${location.description}` : scene.heading}`,
    `ACTION: ${shot.action}`,
    `CAMERA: ${shot.size}; ${shot.camera}`,
    `DIALOGUE: ${shot.dialogue || 'No dialogue; use natural nonverbal acting.'}`,
    `SOUND: ${shot.sound || scene.sound}`,
    continuity,
    'NEGATIVE: no watermark, no logo, no subtitle, no caption, no character or wardrobe changes, no teleporting, no distorted anatomy, no sudden camera reversal, no clipped audio',
  ].join('\n').slice(0, 1800);
}

export function refreshFilmShotPrompt(project: FilmProject, sceneIndex: number, shotIndex: number): FilmProject {
  const scenes = project.scenes.map((scene, si) => {
    if (si !== sceneIndex) return scene;
    return { ...scene, shots: scene.shots.map((shot, shi) => shi === shotIndex ? { ...shot, prompt: shotPrompt(project, scene, shot, scene.shots[shi - 1]) } : shot) };
  });
  return { ...project, scenes, updatedAt: Date.now() };
}

export function refreshScenePrompts(project: FilmProject, sceneIndex: number): FilmProject {
  let next = project;
  for (let shotIndex = 0; shotIndex < (project.scenes[sceneIndex]?.shots.length ?? 0); shotIndex += 1) next = refreshFilmShotPrompt(next, sceneIndex, shotIndex);
  return next;
}

export function refreshFilmPrompts(project: FilmProject): FilmProject {
  let next = project;
  for (let sceneIndex = 0; sceneIndex < project.scenes.length; sceneIndex += 1) next = refreshScenePrompts(next, sceneIndex);
  return next;
}

export function buildLocalFilm(input: BuildFilmInput): FilmProject {
  const genre: FilmGenre = FILM_GENRES.some((item) => item.id === input.genre) ? input.genre : 'drama';
  const info = filmGenre(genre);
  const idea = text(input.idea, 1200, 'sebuah film pendek');
  const ratio: FilmRatio = ['16:9', '9:16', '1:1'].includes(input.ratio) ? input.ratio : '16:9';
  const characters = parseFilmCharacters(input.characterBrief);
  if (!characters.length) characters.push({ id: 'karakter-1', name: 'Tokoh Utama', role: 'Tokoh utama', appearance: 'penampilan konsisten, ekspresi jelas, pakaian khas', arc: 'berubah melalui konflik cerita' });
  const locations = parseFilmLocations(input.locationBrief);
  if (!locations.length) locations.push({ id: 'lokasi-1', name: 'Lokasi Utama', setting: 'INT.', time: 'SIANG', description: 'ruang dengan detail yang konsisten' });
  const sceneCount = number(input.sceneCount, 6, 3, 12);
  const shotsPerScene = number(input.shotsPerScene, 2, 1, 4);
  const seconds = number(input.secondsPerShot, 4, 2, 8);
  const seed = hashText(`${input.genre}|${idea}|${characters.map((c) => c.appearance).join('|')}`);
  const project: FilmProject = {
    v: 1,
    id: `film-${Date.now().toString(36)}`,
    title: idea.split(/\s+/).slice(0, 9).join(' ').slice(0, 72),
    logline: idea,
    genre,
    ratio,
    targetDuration: sceneCount * shotsPerScene * seconds,
    style: text(input.style, 800),
    tone: text(input.tone, 300, info.short),
    characters,
    locations,
    scenes: [],
    source: 'lokal',
    note: 'Naskah dan shot list dirakit lokal tanpa kuota teks. Keyframe dan animatik dibuat terpisah.',
    updatedAt: Date.now(),
  };
  for (let i = 0; i < sceneCount; i += 1) {
    const beat = info.beats[i % info.beats.length];
    const location = locations[i % locations.length];
    const involved = characters.length > 1 && i % 3 === 2 ? characters.slice(0, 2) : [characters[i % characters.length]];
    const scene: FilmScene = {
      id: `adegan-${i + 1}`,
      index: i,
      heading: `${location.setting} ${location.name.toUpperCase()} · ${location.time}`,
      time: location.time,
      locationId: location.id,
      characterIds: involved.map((c) => c.id),
      beat: beat.name,
      action: `${beat.action} Cerita: ${idea}`,
      dialogue: involved.length > 1 ? `${involved[0].name}: “Kita harus memutuskan sekarang.” ${involved[1].name}: “Aku mengikutimu.”` : `${involved[0].name}: “Aku harus melanjutkan.”`,
      narration: beat.action,
      sound: beat.sound,
      transition: i === sceneCount - 1 ? 'FADE OUT' : 'CUT',
      seconds: shotsPerScene * seconds,
      shots: [],
    };
    for (let j = 0; j < shotsPerScene; j += 1) {
      const size = SHOT_SIZES[j % SHOT_SIZES.length];
      scene.shots.push({
        id: `shot-${i + 1}-${j + 1}`,
        index: j,
        size,
        camera: j === 0 ? beat.camera : j === 1 ? 'static, eye level' : j === 2 ? 'slow push-in' : 'insert detail, top-down',
        action: j === 0 ? beat.action : j === 1 ? `Reaksi ${involved[0].name} terhadap ${beat.name.toLowerCase()}.` : j === 2 ? `Detail yang memperkuat konflik: ${beat.name.toLowerCase()}.` : `Detail properti atau gestur yang penting di ${location.name}.`,
        dialogue: j === 0 ? scene.dialogue : '',
        narration: j === 0 ? scene.narration : '',
        sound: j === 0 ? beat.sound : j === 1 ? 'room tone, napas, foley halus' : 'detail sound, musik latar',
        seconds,
        prompt: '',
        seed: (seed + i * 7919 + j * 104729) % 1_000_000,
      });
    }
    project.scenes.push(scene);
  }
  return refreshFilmPrompts(project);
}

export function cleanFilmProject(value: unknown): { project: FilmProject | null; problems: string[] } {
  if (!value || typeof value !== 'object') return { project: null, problems: ['Proyek film harus berupa objek JSON.'] };
  const raw = value as Record<string, unknown>;
  const problems: string[] = [];
  if (raw.v !== 1) problems.push('Versi proyek harus 1.');
  const characters: FilmCharacter[] = (Array.isArray(raw.characters) ? raw.characters : []).slice(0, 8).map((item, i) => {
    const c = (item ?? {}) as Record<string, unknown>;
    return { id: idOf(c.id, `karakter-${i + 1}`), name: text(c.name, 50, `Tokoh ${i + 1}`), role: text(c.role, 80, 'Tokoh'), appearance: text(c.appearance, 240, 'penampilan konsisten'), arc: text(c.arc, 240, 'berubah melalui konflik') };
  });
  if (!characters.length) characters.push({ id: 'karakter-1', name: 'Tokoh Utama', role: 'Tokoh utama', appearance: 'penampilan konsisten', arc: 'berubah melalui konflik' });
  const locations: FilmLocation[] = (Array.isArray(raw.locations) ? raw.locations : []).slice(0, 8).map((item, i) => {
    const l = (item ?? {}) as Record<string, unknown>;
    return { id: idOf(l.id, `lokasi-${i + 1}`), name: text(l.name, 60, `Lokasi ${i + 1}`), setting: text(l.setting, 12, 'INT.'), time: text(l.time, 20, 'SIANG'), description: text(l.description, 300, 'ruang dengan detail konsisten') };
  });
  if (!locations.length) locations.push({ id: 'lokasi-1', name: 'Lokasi Utama', setting: 'INT.', time: 'SIANG', description: 'ruang dengan detail konsisten' });
  const scenes: FilmScene[] = (Array.isArray(raw.scenes) ? raw.scenes : []).slice(0, 12).map((item, i) => {
    const s = (item ?? {}) as Record<string, unknown>;
    const ids = Array.isArray(s.characterIds) ? s.characterIds.map((id) => idOf(id, '')).filter(Boolean) : [];
    const shots: FilmShot[] = (Array.isArray(s.shots) ? s.shots : []).slice(0, 4).map((shotItem, j) => {
      const sh = (shotItem ?? {}) as Record<string, unknown>;
      return {
        id: idOf(sh.id, `shot-${i + 1}-${j + 1}`), index: j,
        size: SHOT_SIZES.includes(sh.size as ShotSize) ? sh.size as ShotSize : 'medium',
        camera: text(sh.camera, 300, 'static, eye level'), action: text(sh.action, 800, `Adegan ${i + 1}`),
        dialogue: text(sh.dialogue, 1200), narration: text(sh.narration, 1200), sound: text(sh.sound, 500),
        seconds: number(sh.seconds, 4, 2, 8), prompt: text(sh.prompt, 1800), seed: number(sh.seed, hashText(`${i}-${j}`) % 1_000_000, 0, 999_999),
      };
    });
    if (!shots.length) problems.push(`Adegan ${i + 1} tidak punya shot.`);
    return {
      id: idOf(s.id, `adegan-${i + 1}`), index: i, heading: text(s.heading, 120, `ADE ${i + 1}`), time: text(s.time, 20, 'SIANG'),
      locationId: locations.some((l) => l.id === s.locationId) ? String(s.locationId) : locations[0].id,
      characterIds: ids.filter((id) => characters.some((c) => c.id === id)), beat: text(s.beat, 80, `Adegan ${i + 1}`),
      action: text(s.action, 1600), dialogue: text(s.dialogue, 2400), narration: text(s.narration, 2400), sound: text(s.sound, 800),
      transition: text(s.transition, 30, 'CUT'), seconds: shots.reduce((sum, shot) => sum + shot.seconds, 0), shots,
    };
  });
  if (!scenes.length) return { project: null, problems: problems.concat('Proyek belum punya adegan.') };
  return {
    project: {
      v: 1, id: idOf(raw.id, `film-${Date.now().toString(36)}`), title: text(raw.title, 72, 'Proyek Film'), logline: text(raw.logline, 1200),
      genre: FILM_GENRES.some((g) => g.id === raw.genre) ? raw.genre as FilmGenre : 'drama',
      ratio: ['16:9', '9:16', '1:1'].includes(String(raw.ratio)) ? raw.ratio as FilmRatio : '16:9',
      targetDuration: number(raw.targetDuration, scenes.reduce((sum, scene) => sum + scene.seconds, 0), 6, 384),
      style: text(raw.style, 800), tone: text(raw.tone, 300), characters, locations, scenes,
      source: raw.source === 'ai' || raw.source === 'impor' ? raw.source : 'lokal', note: text(raw.note, 800),
      updatedAt: number(raw.updatedAt, Date.now(), 0, Date.now() + 60_000),
    },
    problems,
  };
}

export function loadFilmProject(): FilmProject | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(workspaceKey(STORAGE_KEY));
    return raw ? cleanFilmProject(JSON.parse(raw)).project : null;
  } catch {
    return null;
  }
}

export function saveFilmProject(project: FilmProject): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(workspaceKey(STORAGE_KEY), JSON.stringify({ ...project, updatedAt: Date.now() }));
}

export function filmShots(project: FilmProject): { scene: FilmScene; shot: FilmShot }[] {
  return project.scenes.flatMap((scene) => scene.shots.map((shot) => ({ scene, shot })));
}

export function filmToMarkdown(project: FilmProject): string {
  const info = filmGenre(project.genre);
  const lines = [
    `# ${project.title}`, '', `Genre: ${info.label} · Rasio: ${project.ratio} · Target ${project.targetDuration} detik`, '', project.logline, '',
    `Gaya: ${project.style || info.visual}`, `Nada: ${project.tone}`, '', '## Tokoh',
    ...project.characters.map((c) => `- **${c.name}** (${c.role}): ${c.appearance}. Arc: ${c.arc}`), '', '## Lokasi',
    ...project.locations.map((l) => `- **${l.setting} ${l.name} · ${l.time}**: ${l.description}`), '', '## Naskah & shot list',
  ];
  for (const scene of project.scenes) {
    lines.push('', `### ${scene.index + 1}. ${scene.heading} — ${scene.beat}`, '', `**Aksi:** ${scene.action}`, '', `**Dialog:** ${scene.dialogue || '—'}`, '', `**Narasi:** ${scene.narration || '—'}`, '', `**Sound:** ${scene.sound}`, '', `**Transisi:** ${scene.transition}`, '', '| Shot | Ukuran | Kamera | Aksi | Dialog/Narasi | Sound | Detik |', '| --- | --- | --- | --- | --- | --- | --- |');
    for (const shot of scene.shots) lines.push(`| ${shot.index + 1} | ${shot.size} | ${shot.camera.replace(/\|/g, '/')} | ${shot.action.replace(/\|/g, '/')} | ${(shot.dialogue || shot.narration).replace(/\|/g, '/')} | ${shot.sound.replace(/\|/g, '/')} | ${shot.seconds} |`);
  }
  return lines.join('\n');
}

const csvCell = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`;
const clock = (seconds: number) => {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const h = Math.floor(ms / 3_600_000), m = Math.floor((ms % 3_600_000) / 60_000), s = Math.floor((ms % 60_000) / 1000), milli = ms % 1000;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(milli).padStart(3, '0')}`;
};

export function filmToShotCsv(project: FilmProject): string {
  const rows = filmShots(project).map(({ scene, shot }) => [scene.index + 1, shot.index + 1, scene.heading, shot.size, shot.camera, shot.action, shot.dialogue, shot.narration, shot.sound, shot.seconds, shot.prompt].map(csvCell).join(','));
  return ['adegan,shot,slugline,ukuran,kamera,aksi,dialog,narasi,sound,detik,prompt_visual', ...rows].join('\r\n');
}

export function filmToSrt(project: FilmProject): string {
  let at = 0;
  return filmShots(project).map(({ shot }, i) => {
    const start = at;
    at += shot.seconds;
    return `${i + 1}\n${clock(start)} --> ${clock(at)}\n${shot.dialogue || shot.narration || ''}\n`;
  }).join('\n');
}

const esc = (value: string) => value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function filmToHtml(project: FilmProject, images: (string | undefined)[] = []): string {
  const shots = filmShots(project);
  const cards = shots.map(({ scene, shot }, i) => {
    const src = images[i] && /^data:image\/(?:png|jpeg|webp);base64,/i.test(images[i]!) ? images[i]! : '';
    return `<article class="shot" data-seconds="${shot.seconds}"><div class="frame">${src ? `<img src="${esc(src)}" alt="Shot ${scene.index + 1}.${shot.index + 1}">` : '<div class="placeholder">Keyframe belum disematkan</div>'}<span class="label">${scene.index + 1}.${shot.index + 1} · ${esc(shot.size)}</span></div><div class="copy"><h2>${esc(scene.heading)}</h2><p><b>${esc(shot.camera)}</b></p><p>${esc(shot.action)}</p><p class="dialogue">${esc(shot.dialogue || shot.narration)}</p><small>${esc(shot.sound)} · ${shot.seconds}s</small></div></article>`;
  }).join('');
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(project.title)}</title><style>*{box-sizing:border-box}body{margin:0;background:#080b12;color:#e2e8f0;font:15px/1.6 system-ui}header{position:sticky;top:0;z-index:5;display:flex;gap:16px;align-items:center;padding:16px 5vw;background:#080b12ee;border-bottom:1px solid #ffffff18}header h1{font-size:18px;margin:0;flex:1}button{border:1px solid #ffffff25;background:#1e293b;color:#fff;border-radius:9px;padding:8px 12px;cursor:pointer}main{max-width:1100px;margin:auto;padding:24px 5vw 70px}.meta{color:#94a3b8}.shot{display:grid;grid-template-columns:1.2fr 1fr;gap:18px;margin:0 0 20px;padding:14px;border:1px solid #ffffff15;border-radius:16px;background:#101622;opacity:.5;transition:.25s}.shot.active{opacity:1;border-color:#22d3ee88}.frame{position:relative;min-height:210px;border-radius:12px;overflow:hidden;background:#172033}.frame img{width:100%;height:100%;min-height:210px;object-fit:cover;display:block}.placeholder{display:grid;place-items:center;min-height:210px;color:#64748b}.label{position:absolute;left:10px;top:10px;padding:5px 9px;border-radius:99px;background:#020617bb;font-size:11px}.copy h2{margin:0 0 8px;font-size:17px}.copy p{margin:6px 0;color:#cbd5e1}.dialogue{color:#fef3c7!important}.copy small{color:#64748b}.progress{height:3px;background:#ffffff12;border-radius:9px;overflow:hidden}.progress i{display:block;height:100%;width:0;background:#22d3ee}@media(max-width:720px){.shot{grid-template-columns:1fr}header{position:static;flex-wrap:wrap}}</style></head><body><header><h1>${esc(project.title)}</h1><span class="meta">${esc(filmGenre(project.genre).label)} · ${shots.length} shot</span><button id="play">Putar animatik</button></header><main><p class="meta">${esc(project.logline)}</p><div class="progress"><i id="bar"></i></div>${cards}</main><script>const shots=[...document.querySelectorAll('.shot')],play=document.getElementById('play'),bar=document.getElementById('bar');let timers=[],running=false;function stop(){timers.forEach(clearTimeout);timers=[];running=false;shots.forEach(s=>s.classList.remove('active'));play.textContent='Putar animatik';bar.style.width='0'}function start(){stop();running=true;play.textContent='Stop';let offset=0;shots.forEach((shot,i)=>{timers.push(setTimeout(()=>{shots.forEach(s=>s.classList.remove('active'));shot.classList.add('active');shot.scrollIntoView({behavior:'smooth',block:'center'});bar.style.width=((i+1)/shots.length*100)+'%'},offset*1000));offset+=Number(shot.dataset.seconds||4)});timers.push(setTimeout(stop,offset*1000))}play.onclick=()=>running?stop():start();</script></body></html>`;
}
