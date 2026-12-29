import { workspaceKey } from './profiles';

export type AnimationGenre = 'animasi' | 'kartun' | 'dracin' | 'drakor' | 'anime' | 'paper';
export type AnimationRatio = '16:9' | '9:16' | '1:1';

export interface AnimationGenreInfo {
  id: AnimationGenre;
  label: string;
  short: string;
  visual: string;
  palette: string;
  beats: { name: string; action: string; camera: string; narration: string }[];
}

export const ANIMATION_GENRES: AnimationGenreInfo[] = [
  {
    id: 'animasi',
    label: 'Animasi 2D',
    short: 'Gerak halus, ekspresif, keluarga',
    visual: 'polished 2D animation keyframe, clean silhouettes, expressive poses, consistent character design, soft cel shading',
    palette: 'warm balanced colours, clear visual hierarchy',
    beats: [
      { name: 'Pembuka', action: 'Perkenalkan dunia dan tokoh utama dengan gerakan lembut.', camera: 'wide establishing shot', narration: 'Kisah dimulai dari {topic}.' },
      { name: 'Rintangan', action: 'Tokoh utama menemui masalah pertama dan bereaksi.', camera: 'medium shot, slight push-in', narration: 'Tiba-tiba muncul rintangan yang mengubah arah cerita.' },
      { name: 'Persahabatan', action: 'Tokoh bertemu pendamping dan menyusun rencana.', camera: 'two-shot, eye level', narration: 'Mereka tidak menghadapinya sendiri.' },
      { name: 'Aksi', action: 'Rencana dijalankan dengan gerakan dan komposisi jelas.', camera: 'dynamic low angle', narration: 'Langkah kecil mulai membawa perubahan.' },
      { name: 'Hasil', action: 'Tokoh utama berhasil, tetapi masih ada pelajaran.', camera: 'hero shot, slow pull-back', narration: 'Hasilnya berbeda dari bayangan awal.' },
      { name: 'Penutup', action: 'Tutup dengan ekspresi tenang dan janji kelanjutan.', camera: 'closing wide shot', narration: 'Dan cerita baru siap dimulai.' },
    ],
  },
  {
    id: 'kartun',
    label: 'Kartun',
    short: 'Komedi, warna, timing lucu',
    visual: 'cartoon animation keyframe, bold outlines, squash and stretch poses, bright colours, comic timing',
    palette: 'bright saturated colours, playful contrast',
    beats: [
      { name: 'Kejutan', action: 'Tokoh utama menyadari sesuatu yang tak terduga.', camera: 'close-up reaction', narration: 'Hari yang biasa berubah menjadi kejutan.' },
      { name: 'Salah Paham', action: 'Reaksi berlebihan menimbulkan kekacauan lucu.', camera: 'wide shot with visual gag', narration: 'Salah paham kecil menjadi semakin konyol.' },
      { name: 'Kejar-kejaran', action: 'Tokoh berlari menghindari masalah dengan timing cepat.', camera: 'tracking side shot', narration: 'Semua orang ikut terlibat.' },
      { name: 'Punchline', action: 'Masalah selesai lewat ide sederhana yang tak disangka.', camera: 'freeze-frame comedy shot', narration: 'Ternyata jawabannya lebih sederhana.' },
      { name: 'Reaksi', action: 'Semua tokoh menunjukkan reaksi komedi.', camera: 'ensemble reaction shot', narration: 'Reaksi mereka menjadi bagian terbaik.' },
      { name: 'Penutup', action: 'Tokoh utama tersenyum dengan gag visual terakhir.', camera: 'closing comic panel', narration: 'Sampai jumpa di kejadian berikutnya.' },
    ],
  },
  {
    id: 'dracin',
    label: 'Drama Animasi (Dracin)',
    short: 'Konflik, emosi, alur serial',
    visual: 'dramatic 2D animation keyframe, cinematic lighting, nuanced expressions, detailed backgrounds, consistent character design',
    palette: 'muted cinematic colours with emotional accents',
    beats: [
      { name: 'Cold Open', action: 'Buka dengan momen yang mengungkap konflik utama.', camera: 'cinematic close-up', narration: 'Sebuah keputusan mengubah segalanya.' },
      { name: 'Latar', action: 'Tunjukkan kehidupan sehari-hari sebelum konflik membesar.', camera: 'observational medium shot', narration: 'Di balik rutinitas, ada rahasia yang tersimpan.' },
      { name: 'Konflik', action: 'Dua tokoh berhadapan dengan emosi yang tertahan.', camera: 'tense two-shot', narration: 'Kata-kata yang tidak diucapkan paling berat.' },
      { name: 'Revelasi', action: 'Fakta baru muncul dan mengubah sudut pandang.', camera: 'reaction close-up', narration: 'Kebenaran akhirnya terungkap.' },
      { name: 'Klimaks', action: 'Tokoh membuat pilihan sulit dengan konsekuensi nyata.', camera: 'dramatic wide shot', narration: 'Sekarang tidak ada jalan mudah.' },
      { name: 'Cliffhanger', action: 'Akhiri dengan pertanyaan yang membuka episode berikutnya.', camera: 'slow push-in', narration: 'Namun, kisahnya belum selesai.' },
    ],
  },
  {
    id: 'drakor',
    label: 'Drakor',
    short: 'Romansa, sinematik, chemistry',
    visual: 'cinematic live-action drama keyframe, Korean drama lighting, romantic composition, detailed sets, consistent character appearance',
    palette: 'soft cinematic tones, warm highlights, cool shadows',
    beats: [
      { name: 'Pertemuan', action: 'Tokoh utama bertemu dalam situasi yang tak direncanakan.', camera: 'romantic wide establishing shot', narration: 'Pertemuan itu terjadi tanpa peringatan.' },
      { name: 'Senyum', action: 'Tangkap detail senyum dan kontak mata yang berarti.', camera: 'intimate close-up', narration: 'Satu senyum membuat hari terasa berbeda.' },
      { name: 'Jarak', action: 'Perbedaan keadaan menciptakan jarak di antara mereka.', camera: 'separate compositions, shallow focus', narration: 'Ada hal yang belum bisa diucapkan.' },
      { name: 'Konflik', action: 'Salah paham dan rahasia saling bertabrakan.', camera: 'dramatic two-shot in rain', narration: 'Hujan belum reda, begitu pula konfliknya.' },
      { name: 'Pengakuan', action: 'Tokoh memilih jujur meski risikonya besar.', camera: 'emotional close-up', narration: 'Kali ini, mereka memilih keberanian.' },
      { name: 'Akhir', action: 'Tutup dengan tatapan penuh harapan dan kelanjutan.', camera: 'slow pull-back, golden hour', narration: 'Mungkin ini awal yang ditunggu.' },
    ],
  },
  {
    id: 'anime',
    label: 'Anime',
    short: 'Aksi, dunia imajinatif, sinematik',
    visual: 'anime key visual, crisp line art, cel shading, dramatic speed lines, expressive eyes, detailed fantasy background, consistent character design',
    palette: 'vivid anime colours, strong rim light, high contrast',
    beats: [
      { name: 'Dunia', action: 'Perkenalkan dunia dan kekuatan yang mengelilingi tokoh.', camera: 'epic wide establishing shot', narration: 'Di dunia ini, setiap pilihan punya harga.' },
      { name: 'Panggilan', action: 'Tokoh utama menerima tanda atau misi penting.', camera: 'low angle hero introduction', narration: 'Sebuah panggilan menguji keberaniannya.' },
      { name: 'Latihan', action: 'Tokoh berlatih dan menemukan batas kemampuannya.', camera: 'dynamic action medium shot', narration: 'Kekuatan tumbuh dari latihan, bukan mimpi.' },
      { name: 'Pertarungan', action: 'Adegan aksi dengan posisi, arah gerak, dan dampat jelas.', camera: 'impact close-up with speed lines', narration: 'Sekarang saatnya membuktikannya.' },
      { name: 'Kekuatan Baru', action: 'Tokoh menguasai teknik baru dalam momen kritis.', camera: 'transformation hero shot', narration: 'Di titik terendah, kekuatan baru muncul.' },
      { name: 'Horizon Baru', action: 'Tutup dengan dunia yang lebih luas dan misi berikutnya.', camera: 'panoramic horizon shot', narration: 'Perjalanan baru saja dimulai.' },
    ],
  },
  {
    id: 'paper',
    label: 'Paper / Stop-motion',
    short: 'Tekstur, buatan tangan, unik',
    visual: 'handcrafted paper cutout stop-motion keyframe, visible paper texture, miniature set, tactile shadows, slight frame-by-frame imperfection',
    palette: 'handmade earthy colours, textured paper layers',
    beats: [
      { name: 'Meja Cerita', action: 'Buka dengan dunia kertas yang disusun perlahan.', camera: 'top-down tabletop shot', narration: 'Dunia kecil terbentuk dari selembar kertas.' },
      { name: 'Tokoh', action: 'Tokoh kertas bangkit dan mulai bergerak.', camera: 'macro close-up', narration: 'Satu tokoh berani melangkah keluar.' },
      { name: 'Jalan', action: 'Tokoh menyeberangi lanskap bertekstur buatan tangan.', camera: 'side-scrolling miniature shot', narration: 'Jalannya penuh detail yang terlewat.' },
      { name: 'Masalah', action: 'Satu bagian dunia runtuh dan harus disusun ulang.', camera: 'wide tableau shot', narration: 'Semua bergantung pada kerja sama.' },
      { name: 'Perbaikan', action: 'Tokoh-tokoh menyusun kembali dunia bersama-sama.', camera: 'overhead assembly shot', narration: 'Dari potongan kecil, kembali utuh.' },
      { name: 'Tanda Tangan', action: 'Tutup dengan kamera mundur memperlihatkan karya utuh.', camera: 'slow tabletop pull-back', narration: 'Cerita selesai, tetapi imajinasinya lanjut.' },
    ],
  },
];

export interface AnimationCharacter {
  id: string;
  name: string;
  role: string;
  appearance: string;
}

export interface AnimationScene {
  id: string;
  index: number;
  beat: string;
  characterIds: string[];
  action: string;
  camera: string;
  dialogue: string;
  narration: string;
  seconds: number;
  prompt: string;
  seed: number;
}

export interface AnimationProject {
  v: 1;
  id: string;
  title: string;
  logline: string;
  genre: AnimationGenre;
  ratio: AnimationRatio;
  style: string;
  characters: AnimationCharacter[];
  scenes: AnimationScene[];
  source: 'lokal' | 'ai' | 'impor';
  note: string;
  updatedAt: number;
}

export interface BuildAnimationInput {
  prompt: string;
  genre: AnimationGenre;
  ratio: AnimationRatio;
  sceneCount: number;
  seconds: number;
  characterBrief: string;
  style: string;
}

const STORAGE_KEY = 'superai.animation.v1';
const text = (value: unknown, max: number, fallback = '') =>
  typeof value === 'string' ? value.trim().slice(0, max) : fallback;
const number = (value: unknown, fallback: number, min: number, max: number) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
};
const idOf = (value: unknown, fallback: string) => text(value, 60, fallback).replace(/[^A-Za-z0-9_-]/g, '-') || fallback;

export function genreInfo(id: AnimationGenre): AnimationGenreInfo {
  return ANIMATION_GENRES.find((item) => item.id === id) ?? ANIMATION_GENRES[0];
}

export function isAnimationGenre(value: unknown): value is AnimationGenre {
  return ANIMATION_GENRES.some((item) => item.id === value);
}

export function isAnimationRatio(value: unknown): value is AnimationRatio {
  return value === '16:9' || value === '9:16' || value === '1:1';
}

function hashText(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function parseCharacterBrief(source: string): AnimationCharacter[] {
  const rows = source.split(/\r?\n|;/).map((row) => row.trim()).filter(Boolean);
  const out: AnimationCharacter[] = [];
  for (let i = 0; i < Math.min(rows.length, 6); i += 1) {
    const parts = rows[i].split('|').map((part) => part.trim()).filter(Boolean);
    const name = parts[0] || `Tokoh ${i + 1}`;
    const role = parts[1] || (i === 0 ? 'Tokoh utama' : 'Tokoh pendamping');
    const appearance = parts[2] || parts[1] || 'desain konsisten, ekspresi jelas, pakaian khas';
    out.push({ id: `karakter-${i + 1}`, name: name.slice(0, 50), role: role.slice(0, 80), appearance: appearance.slice(0, 240) });
  }
  return out;
}

export function buildLocalAnimationProject(input: BuildAnimationInput): AnimationProject {
  const genre = isAnimationGenre(input.genre) ? input.genre : 'animasi';
  const info = genreInfo(genre);
  const topic = text(input.prompt, 220, 'sebuah cerita pendek');
  const ratio = isAnimationRatio(input.ratio) ? input.ratio : '16:9';
  const style = text(input.style, 500);
  const characters = parseCharacterBrief(input.characterBrief);
  if (!characters.length) {
    characters.push({ id: 'karakter-1', name: 'Tokoh Utama', role: 'Tokoh utama', appearance: 'desain konsisten, ekspresi jelas, pakaian khas' });
  }
  const count = Math.round(number(input.sceneCount, 6, 3, 16));
  const seconds = Math.round(number(input.seconds, 4, 2, 8));
  const seed = hashText(`${genre}|${topic}|${characters.map((c) => c.appearance).join('|')}`);
  const scenes: AnimationScene[] = [];
  for (let i = 0; i < count; i += 1) {
    const beat = info.beats[i % info.beats.length];
    const character = characters[i % characters.length];
    const involved = characters.length > 1 && i % 3 === 2 ? characters.slice(0, 2) : [character];
    const cycle = i >= info.beats.length ? ` sudut ${Math.floor(i / info.beats.length) + 1}` : '';
    const action = `${beat.action}${cycle} Cerita: ${topic}`;
    const camera = beat.camera;
    const narration = beat.narration.replace('{topic}', topic);
    const dialogue = involved.length > 1
      ? `${involved[0].name}: “Kita harus melakukannya bersama.” ${involved[1].name}: “Aku siap.”`
      : `${character.name}: “Aku akan mencari jalan.”`;
    const prompt = [
      `${beat.name}${cycle} scene for an animation about ${topic}`,
      involved.map((c) => `${c.name} (${c.role}): ${c.appearance}`).join('; '),
      action,
      camera,
      info.visual,
      info.palette,
      style,
      'consistent characters and setting across the sequence, clear staging, no text, no watermark',
    ].filter(Boolean).join(', ').slice(0, 1400);
    scenes.push({
      id: `adegan-${i + 1}`,
      index: i,
      beat: `${beat.name}${cycle}`,
      characterIds: involved.map((c) => c.id),
      action: action.slice(0, 500),
      camera: camera.slice(0, 160),
      dialogue: dialogue.slice(0, 320),
      narration: narration.slice(0, 320),
      seconds,
      prompt,
      seed: (seed + i * 7919) % 1_000_000,
    });
  }
  return {
    v: 1,
    id: `animasi-${Date.now().toString(36)}`,
    title: topic.split(/\s+/).slice(0, 9).join(' ').slice(0, 72),
    logline: topic,
    genre,
    ratio,
    style,
    characters,
    scenes,
    source: 'lokal',
    note: 'Storyboard dirakit lokal tanpa kuota teks. Keyframe demo lokal bisa dibuat otomatis; keyframe AI bersifat opsional.',
    updatedAt: Date.now(),
  };
}

export function cleanAnimationProject(value: unknown): { project: AnimationProject | null; problems: string[] } {
  if (!value || typeof value !== 'object') return { project: null, problems: ['Proyek animasi harus berupa objek JSON.'] };
  const raw = value as Record<string, unknown>;
  const problems: string[] = [];
  if (raw.v !== 1) problems.push('Versi proyek harus 1.');
  const rawScenes = Array.isArray(raw.scenes) ? raw.scenes : [];
  if (!rawScenes.length) problems.push('Proyek belum punya adegan.');
  const characters: AnimationCharacter[] = (Array.isArray(raw.characters) ? raw.characters : []).slice(0, 6).map((item, i) => {
    const c = (item ?? {}) as Record<string, unknown>;
    return {
      id: idOf(c.id, `karakter-${i + 1}`),
      name: text(c.name, 50, `Tokoh ${i + 1}`),
      role: text(c.role, 80, 'Tokoh'),
      appearance: text(c.appearance, 240, 'desain konsisten'),
    };
  });
  if (!characters.length) characters.push({ id: 'karakter-1', name: 'Tokoh Utama', role: 'Tokoh utama', appearance: 'desain konsisten' });
  const scenes: AnimationScene[] = rawScenes.slice(0, 16).map((item, i) => {
    const s = (item ?? {}) as Record<string, unknown>;
    const ids = Array.isArray(s.characterIds) ? s.characterIds.map((id) => idOf(id, '')).filter(Boolean) : [];
    return {
      id: idOf(s.id, `adegan-${i + 1}`),
      index: i,
      beat: text(s.beat, 80, `Adegan ${i + 1}`),
      characterIds: ids.filter((id) => characters.some((c) => c.id === id)),
      action: text(s.action, 500, text(s.prompt, 500, `Adegan ${i + 1}`)),
      camera: text(s.camera, 160, 'medium shot'),
      dialogue: text(s.dialogue, 320),
      narration: text(s.narration, 320),
      seconds: Math.round(number(s.seconds, 4, 2, 8)),
      prompt: text(s.prompt, 1400, text(s.action, 1400, `Adegan ${i + 1}`)),
      seed: Math.round(number(s.seed, hashText(String(i)) % 1_000_000, 0, 999_999)),
    };
  });
  if (!scenes.length) return { project: null, problems };
  const genre = isAnimationGenre(raw.genre) ? raw.genre : 'animasi';
  return {
    project: {
      v: 1,
      id: idOf(raw.id, `animasi-${Date.now().toString(36)}`),
      title: text(raw.title, 72, 'Proyek Animasi'),
      logline: text(raw.logline, 220, text(raw.title, 220, 'Cerita animasi')),
      genre,
      ratio: isAnimationRatio(raw.ratio) ? raw.ratio : '16:9',
      style: text(raw.style, 500),
      characters,
      scenes,
      source: raw.source === 'ai' || raw.source === 'impor' ? raw.source : 'lokal',
      note: text(raw.note, 800),
      updatedAt: number(raw.updatedAt, Date.now(), 0, Date.now() + 60_000),
    },
    problems,
  };
}

export function loadAnimationProject(): AnimationProject | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(workspaceKey(STORAGE_KEY));
    return raw ? cleanAnimationProject(JSON.parse(raw)).project : null;
  } catch {
    return null;
  }
}

export function saveAnimationProject(project: AnimationProject): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(workspaceKey(STORAGE_KEY), JSON.stringify({ ...project, updatedAt: Date.now() }));
}

export function animationToMarkdown(project: AnimationProject): string {
  const info = genreInfo(project.genre);
  const lines = [
    `# ${project.title}`,
    '',
    `Genre: ${info.label} · Rasio: ${project.ratio} · ${project.scenes.length} adegan`,
    '',
    project.logline,
    '',
    '## Karakter',
    ...project.characters.map((c) => `- **${c.name}** (${c.role}): ${c.appearance}`),
    '',
    '## Storyboard',
  ];
  for (const scene of project.scenes) {
    lines.push('', `### ${scene.index + 1}. ${scene.beat} · ${scene.seconds}s`, '', `**Aksi:** ${scene.action}`, '', `**Kamera:** ${scene.camera}`, '', `**Dialog:** ${scene.dialogue || '—'}`, '', `**Narasi:** ${scene.narration || '—'}`, '', `**Prompt visual:** ${scene.prompt}`);
  }
  return lines.join('\n');
}

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function animationToHtml(project: AnimationProject, images: (string | undefined)[] = []): string {
  const info = genreInfo(project.genre);
  const shots = project.scenes.map((scene, i) => {
    const src = images[i] && /^data:image\/(?:png|jpeg|webp);base64,/i.test(images[i]!) ? images[i]! : '';
    const characters = project.characters.filter((c) => scene.characterIds.includes(c.id)).map((c) => c.name).join(', ');
    return `<article class="shot" data-seconds="${scene.seconds}"><div class="frame">${src ? `<img src="${escapeHtml(src)}" alt="Keyframe ${i + 1}">` : '<div class="placeholder">Keyframe belum disematkan</div>'}<div class="label">${escapeHtml(scene.beat)}</div></div><div class="copy"><h2>${escapeHtml(scene.beat)}</h2><p class="dialogue">${escapeHtml(scene.dialogue)}</p><p>${escapeHtml(scene.narration)}</p><small>${escapeHtml(characters)} · ${escapeHtml(scene.camera)} · ${scene.seconds}s</small></div></article>`;
  }).join('');
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(project.title)}</title><style>*{box-sizing:border-box}body{margin:0;background:#080b12;color:#f8fafc;font-family:system-ui,sans-serif}header{position:sticky;top:0;z-index:5;display:flex;gap:16px;align-items:center;padding:16px 5vw;background:#080b12ee;border-bottom:1px solid #ffffff18}header h1{font-size:18px;margin:0;flex:1}button{border:1px solid #ffffff25;background:#131a28;color:#fff;border-radius:10px;padding:9px 14px;cursor:pointer}main{max-width:1100px;margin:auto;padding:24px 5vw 80px}.meta{color:#94a3b8;font-size:13px}.shot{display:grid;grid-template-columns:1.2fr 1fr;gap:20px;margin:0 0 24px;padding:14px;border:1px solid #ffffff15;border-radius:18px;background:#101622}.frame{position:relative;min-height:220px;border-radius:12px;overflow:hidden;background:linear-gradient(135deg,#1e293b,#0f172a)}.frame img{width:100%;height:100%;min-height:220px;object-fit:cover;display:block;animation:kenburns 8s ease-in-out infinite alternate;animation-play-state:paused}.playing .shot.active img{animation-play-state:running}.placeholder{display:grid;place-items:center;min-height:220px;color:#64748b;font-size:13px}.label{position:absolute;left:10px;top:10px;padding:5px 9px;border-radius:99px;background:#020617bb;font-size:11px}.copy h2{margin:0 0 10px;font-size:18px}.copy p{color:#cbd5e1;line-height:1.55}.dialogue{color:#fef3c7!important}.copy small{color:#64748b}.shot{opacity:.45;transform:scale(.985);transition:.35s}.shot.active{opacity:1;transform:none;border-color:#22d3ee88}.progress{height:3px;background:#ffffff12;border-radius:9px;overflow:hidden;margin-top:18px}.progress i{display:block;height:100%;width:0;background:#22d3ee}@keyframes kenburns{from{transform:scale(1)}to{transform:scale(1.08) translateX(1%)}}@media(max-width:720px){.shot{grid-template-columns:1fr}header{position:static;flex-wrap:wrap}}</style></head><body><header><h1>${escapeHtml(project.title)}</h1><span class="meta">${escapeHtml(info.label)} · ${project.scenes.length} adegan</span><button id="play">Putar animatik</button></header><main><p class="meta">${escapeHtml(project.logline)}</p><div class="progress"><i id="bar"></i></div>${shots}</main><script>const shots=[...document.querySelectorAll('.shot')],play=document.getElementById('play'),bar=document.getElementById('bar');let timers=[],running=false;function stop(){timers.forEach(clearTimeout);timers=[];running=false;document.body.classList.remove('playing');shots.forEach(s=>s.classList.remove('active'));play.textContent='Putar animatik';bar.style.width='0'}function start(){stop();running=true;document.body.classList.add('playing');play.textContent='Stop';let offset=0;shots.forEach((shot,i)=>{timers.push(setTimeout(()=>{shots.forEach(s=>s.classList.remove('active'));shot.classList.add('active');shot.scrollIntoView({behavior:'smooth',block:'center'});bar.style.width=((i+1)/shots.length*100)+'%'},offset*1000));offset+=Number(shot.dataset.seconds||4)});timers.push(setTimeout(stop,offset*1000))}play.onclick=()=>running?stop():start();</script></body></html>`;
}
