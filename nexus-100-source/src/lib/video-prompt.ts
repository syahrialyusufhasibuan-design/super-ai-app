import { workspaceKey } from './profiles';

export type VideoTemplateId = 'sinematik' | 'anime' | 'drama' | 'ugc' | 'asmr' | 'dokumenter' | 'stopmotion';
export type VideoRatio = '16:9' | '9:16' | '1:1';

export interface VideoTemplate {
  id: VideoTemplateId;
  label: string;
  short: string;
  visual: string;
  camera: string;
  audio: string;
  beats: { name: string; action: string; camera: string; audio: string }[];
}

export const VIDEO_TEMPLATES: VideoTemplate[] = [
  {
    id: 'sinematik', label: 'Sinematik', short: 'Cerita, kontinuitas, kamera',
    visual: 'cinematic realism, coherent character design, detailed environment, controlled depth of field, filmic contrast',
    camera: ' purposeful camera movement, stable framing, motivated cuts', audio: 'cinematic score, natural ambience, synchronized foley',
    beats: [
      { name: 'Hook', action: 'Perkenalkan tokoh dan situasi yang mengubah jalannya hari.', camera: 'wide establishing shot lalu push-in perlahan', audio: 'ambience terbuka, musik rendah, satu efek penarik perhatian' },
      { name: 'Dorongan', action: 'Tokoh mengambil keputusan dan memulai perjalanan.', camera: 'tracking shot mengikuti aksi', audio: 'ritme musik naik, langkah kaki dan suara objek' },
      { name: 'Hambatan', action: 'Muncul masalah yang memaksa tokoh beradaptasi.', camera: 'medium shot dengan tekanan komposisi', audio: 'musik menegang, ambience menyempit' },
      { name: 'Revelasi', action: 'Informasi baru mengubah tujuan tokoh.', camera: 'close-up reaksi lalu cut ke detail bukti', audio: 'satu instrumen menonjol, hening singkat' },
      { name: 'Klimaks', action: 'Tokoh melakukan tindakan penting dengan konsekuensi jelas.', camera: 'dynamic wide/medium shot, gerak kamera mengikuti aksi', audio: 'puncak musik dan foley sinkron' },
      { name: 'Payoff', action: 'Tunjukkan hasil dan emosi akhir yang logis.', camera: 'hero shot lalu pull-back menutup dunia cerita', audio: 'musik mereda, ambience akhir tetap alami' },
    ],
  },
  {
    id: 'anime', label: 'Anime', short: 'Aksi, dunia imajinatif',
    visual: 'anime key visual, crisp line art, cel shading, expressive eyes, consistent character design, detailed fantasy background',
    camera: 'dynamic anime framing, speed lines hanya saat aksi, eye-level dialogue', audio: 'orchestral anime score, impact sounds, controlled ambience',
    beats: [
      { name: 'Dunia', action: 'Tampilkan dunia dan aturan yang membentuk misi.', camera: 'epic panorama', audio: 'theme pembuka, ambience dunia' },
      { name: 'Panggilan', action: 'Tokoh menerima tanda atau misi.', camera: 'low-angle hero introduction', audio: 'motif tokoh, lonceng atau efek tanda' },
      { name: 'Latihan', action: 'Tokoh menguji kemampuan dan menemui batasnya.', camera: 'action medium shot', audio: 'latihan foley, ritme bertahap' },
      { name: 'Konfrontasi', action: 'Ancaman hadir dan aksi menjadi lebih besar.', camera: 'impact close-up dan wide action', audio: 'impact, musik cepat' },
      { name: 'Teknik Baru', action: 'Tokoh menguasai kekuatan baru pada saat kritis.', camera: 'transformation hero shot', audio: 'rising theme dan ledakan energi terkontrol' },
      { name: 'Horizon', action: 'Akhiri dengan misi berikutnya yang terlihat.', camera: 'panoramic horizon', audio: 'theme akhir penuh harapan' },
    ],
  },
  {
    id: 'drama', label: 'Drama / Dracin', short: 'Konflik, emosi, serial',
    visual: 'cinematic drama, nuanced expressions, realistic continuity, emotional lighting, detailed contemporary sets',
    camera: 'intimate close-ups, two-shots, restrained camera movement', audio: 'minimal piano/strings, room tone, natural dialogue',
    beats: [
      { name: 'Cold Open', action: 'Buka dengan momen yang mengungkap konflik.', camera: 'cinematic close-up', audio: 'room tone, musik minim' },
      { name: 'Rutinitas', action: 'Tunjukkan kehidupan sebelum konflik membesar.', camera: 'observational medium shot', audio: 'ambience sehari-hari' },
      { name: 'Ketegangan', action: 'Dua tokoh menghadapi perbedaan yang ditahan.', camera: 'tense two-shot', audio: 'dialog natural, hening tegang' },
      { name: 'Revelasi', action: 'Fakta baru mengubah hubungan tokoh.', camera: 'reaction close-up', audio: 'musik lembut, detail suara' },
      { name: 'Keputusan', action: 'Tokoh membuat pilihan sulit.', camera: 'dramatic wide lalu close-up', audio: 'strings naik perlahan' },
      { name: 'Cliffhanger', action: 'Akhiri dengan pertanyaan yang membuka episode berikutnya.', camera: 'slow push-in', audio: 'musik menggantung tanpa selesai' },
    ],
  },
  {
    id: 'ugc', label: 'UGC / Afiliasi', short: 'Vertikal, autentik, produk',
    visual: 'authentic smartphone UGC, natural skin texture, soft daylight, clean product details, relatable everyday setting',
    camera: 'handheld stabilisasi ringan, POV tangan, close-up produk', audio: 'clear voice-over, soft trend-like bed, crisp product foley',
    beats: [
      { name: 'Masalah', action: 'Tampilkan masalah nyata sebelum produk muncul.', camera: 'POV eye-level', audio: 'voice-over langsung, ambience asli' },
      { name: 'Temuan', action: 'Tokoh menemukan solusi tanpa klaim berlebihan.', camera: 'medium shot, tangan masuk frame', audio: 'efek reveal kecil' },
      { name: 'Demo', action: 'Tunjukkan penggunaan dan detail produk.', camera: 'close-up produk, POV tangan', audio: 'foley produk, voice-over jelas' },
      { name: 'Manfaat', action: 'Tunjukkan hasil yang bisa diamati.', camera: 'before/after composition', audio: 'musik naik sedikit' },
      { name: 'Bukti', action: 'Ulangi detail penting dan batas penggunaan.', camera: 'stable close-up', audio: 'voice-over informatif' },
      { name: 'Ajakan', action: 'Tutup dengan ajakan singkat dan jujur.', camera: 'eye-level medium shot', audio: 'voice-over penutup, ambience alami' },
    ],
  },
  {
    id: 'asmr', label: 'ASMR / Craft', short: 'Material, proses, detail',
    visual: 'macro material detail, tactile textures, controlled lighting, realistic physics, clean background',
    camera: 'macro, top-down, slow tracking, static when detail penting', audio: 'clean ASMR foley, no loud transients, subtle room tone',
    beats: [
      { name: 'Material', action: 'Tampilkan bahan dan kondisi awal.', camera: 'macro/top-down', audio: 'suara material dan permukaan' },
      { name: 'Persiapan', action: 'Ukur, susun, atau bersihkan dengan teliti.', camera: 'slow top-down', audio: 'alat dan sentuhan detail' },
      { name: 'Proses', action: 'Lakukan transformasi utama langkah demi langkah.', camera: 'macro tracking', audio: 'proses foley dominan' },
      { name: 'Detail', action: 'Dekatkan tekstur dan bagian yang berubah.', camera: 'extreme close-up', audio: 'tekstur mikro' },
      { name: 'Reveal', action: 'Tunjukkan hasil akhir dari sudut terbaik.', camera: 'slow pull-back', audio: 'reveal lembut' },
      { name: 'Loop', action: 'Kembali ke komposisi awal secara alami.', camera: 'match composition', audio: 'ambience kembali ke awal' },
    ],
  },
  {
    id: 'dokumenter', label: 'Dokumenter', short: 'Sumber, konteks, narasi',
    visual: 'observational documentary realism, respectful portrayal, natural light, credible environment, no fabricated evidence',
    camera: 'observational wide/medium, minimal intervention, stable interviews', audio: 'natural location sound, measured narration, sparse music',
    beats: [
      { name: 'Konteks', action: 'Perkenalkan tempat, waktu, dan topik.', camera: 'establishing wide', audio: 'location sound, narasi pembuka' },
      { name: 'Tokoh', action: 'Kenalkan orang dan perannya secara hormat.', camera: 'eye-level medium', audio: 'dialog asli, narasi singkat' },
      { name: 'Proses', action: 'Tunjukkan aktivitas atau bukti yang relevan.', camera: 'observational detail', audio: 'sync sound dominan' },
      { name: 'Tantangan', action: 'Jelaskan hambatan tanpa sensasionalisme.', camera: 'restrained two-shot', audio: 'narasi tenang, musik jarang' },
      { name: 'Perubahan', action: 'Tunjukkan dampak yang dapat diamati.', camera: 'before/after wide', audio: 'sync sound, musik hangat' },
      { name: 'Penutup', action: 'Rangkum dan nyatakan batas informasi.', camera: 'closing wide', audio: 'narasi penutup, location sound' },
    ],
  },
  {
    id: 'stopmotion', label: 'Paper / Stop-motion', short: 'Tekstur, buatan tangan',
    visual: 'handcrafted paper cutout stop-motion, visible paper texture, miniature set, tactile shadows, slight frame-by-frame imperfection',
    camera: 'top-down tabletop, macro, gentle incremental movement', audio: 'tactile paper foley, playful handmade score',
    beats: [
      { name: 'Meja', action: 'Susun dunia dari potongan kertas.', camera: 'top-down tabletop', audio: 'paper shuffle dan tape' },
      { name: 'Tokoh', action: 'Tokoh kertas mulai bergerak.', camera: 'macro tabletop', audio: 'tiny footsteps dari material' },
      { name: 'Perjalanan', action: 'Tokoh melewati lanskap buatan tangan.', camera: 'side-scrolling miniature', audio: 'handmade rhythm' },
      { name: 'Masalah', action: 'Sebagian dunia runtuh.', camera: 'wide tableau', audio: 'paper rustle, music berhenti' },
      { name: 'Perbaikan', action: 'Tokoh bekerja sama menyusun kembali.', camera: 'overhead assembly', audio: 'collaborative foley' },
      { name: 'Tanda Tangan', action: 'Tampilkan karya utuh dan detail pembuatnya.', camera: 'slow tabletop pull-back', audio: 'warm closing theme' },
    ],
  },
];

export interface VideoPromptScene {
  index: number;
  start: number;
  end: number;
  beat: string;
  action: string;
  camera: string;
  dialogue: string;
  audio: string;
  endFrame: string;
  prompt: string;
}

export interface VideoPromptProject {
  v: 1;
  id: string;
  title: string;
  idea: string;
  template: VideoTemplateId;
  duration: number;
  ratio: VideoRatio;
  style: string;
  characters: string;
  location: string;
  props: string;
  lighting: string;
  camera: string;
  audio: string;
  negative: string;
  scenes: VideoPromptScene[];
  updatedAt: number;
}

export interface BuildVideoPromptInput {
  idea: string;
  template: VideoTemplateId;
  duration: number;
  ratio: VideoRatio;
  sceneCount: number;
  style?: string;
  characters?: string;
  location?: string;
  props?: string;
  lighting?: string;
  camera?: string;
  audio?: string;
  negative?: string;
}

const STORAGE_KEY = 'superai.video-prompt.v1';
const cleanText = (value: unknown, max: number, fallback = '') => typeof value === 'string' ? value.trim().slice(0, max) : fallback;
const clamp = (value: unknown, fallback: number, min: number, max: number) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : fallback;
};

export function videoTemplate(id: VideoTemplateId): VideoTemplate {
  return VIDEO_TEMPLATES.find((item) => item.id === id) ?? VIDEO_TEMPLATES[0];
}

export function buildLocalVideoPrompt(input: BuildVideoPromptInput): VideoPromptProject {
  const template = videoTemplate(input.template);
  const idea = cleanText(input.idea, 4000, 'Cerita video pendek');
  const duration = clamp(input.duration, 30, 5, 120);
  const count = clamp(input.sceneCount, duration <= 15 ? 3 : duration <= 30 ? 5 : 6, 2, 12);
  const ratio: VideoRatio = ['16:9', '9:16', '1:1'].includes(input.ratio) ? input.ratio : '16:9';
  const characters = cleanText(input.characters, 2400, 'Tokoh utama: penampilan, pakaian, aksesori, dan ciri khas yang konsisten.');
  const location = cleanText(input.location, 1200, 'Lokasi utama dengan bentuk, properti khas, cuaca, musim, dan waktu.');
  const props = cleanText(input.props, 1200, 'Properti penting dengan warna, ukuran, dan posisi yang konsisten.');
  const lighting = cleanText(input.lighting, 800, 'Pencahayaan alami dengan arah, intensitas, warna, dan suasana yang konsisten.');
  const camera = cleanText(input.camera, 800, template.camera);
  const audio = cleanText(input.audio, 1000, template.audio);
  const negative = cleanText(input.negative, 1200, 'no watermark, no logo, no subtitle, no caption, no character or wardrobe changes, no teleporting, no distorted anatomy, no robotic motion, no sudden camera reversal, no clipped audio');
  const style = cleanText(input.style, 1000, template.visual);
  const sceneSeconds = duration / count;
  const scenes: VideoPromptScene[] = [];
  let previousEnd = '';
  for (let i = 0; i < count; i += 1) {
    const beat = template.beats[i % template.beats.length];
    const start = Math.round(i * sceneSeconds * 10) / 10;
    const end = Math.round((i + 1) * sceneSeconds * 10) / 10;
    const action = `${beat.action} Cerita inti: ${idea}`;
    const endFrame = i === count - 1
      ? `Akhir yang jelas: ${action} Posisi tokoh, properti, kamera, dan pencahayaan berada pada keadaan final.`
      : `Lanjutkan gerak tanpa paku: ${action} Tokoh dan properti berada pada posisi yang dapat diteruskan adegan berikutnya.`;
    const continuity = previousEnd ? `CONTINUITY: Seamless continuation from the previous END FRAME. ${previousEnd}` : 'CONTINUITY: Opening state; establish the complete visual world.';
    const prompt = [
      `SCENE ${i + 1}/${count} · ${start.toFixed(1)}–${end.toFixed(1)} seconds · ${beat.name}`,
      `CORE STORY: ${idea}`,
      `GLOBAL STYLE: ${style}`,
      `CHARACTER IDENTITY: ${characters}`,
      `ENVIRONMENT: ${location}`,
      `PROPS: ${props}`,
      `LIGHTING: ${lighting}`,
      `ACTION TIMELINE: ${action}`,
      `CAMERA: ${beat.camera}; ${camera}`,
      `DIALOGUE: Preserve only user-provided dialogue; otherwise use natural nonverbal acting.`,
      `AUDIO: ${beat.audio}; ${audio}`,
      continuity,
      `END FRAME: ${endFrame}`,
      `NEGATIVE CONSTRAINTS: ${negative}`,
    ].join('\n');
    scenes.push({ index: i, start, end, beat: beat.name, action, camera: `${beat.camera}; ${camera}`, dialogue: '', audio: `${beat.audio}; ${audio}`, endFrame, prompt });
    previousEnd = endFrame;
  }
  return {
    v: 1, id: `prompt-video-${Date.now().toString(36)}`, title: idea.split(/\s+/).slice(0, 9).join(' ').slice(0, 72),
    idea, template: template.id, duration, ratio, style, characters, location, props, lighting, camera, audio, negative, scenes, updatedAt: Date.now(),
  };
}

export function cleanVideoPromptProject(value: unknown): { project: VideoPromptProject | null; problems: string[] } {
  if (!value || typeof value !== 'object') return { project: null, problems: ['Proyek prompt harus berupa objek JSON.'] };
  const raw = value as Record<string, unknown>;
  const problems: string[] = [];
  if (raw.v !== 1) problems.push('Versi proyek harus 1.');
  const rows = Array.isArray(raw.scenes) ? raw.scenes.slice(0, 12) : [];
  if (!rows.length) problems.push('Proyek belum punya adegan.');
  const template = VIDEO_TEMPLATES.some((item) => item.id === raw.template) ? raw.template as VideoTemplateId : 'sinematik';
  const scenes: VideoPromptScene[] = rows.map((item, i) => {
    const scene = (item ?? {}) as Record<string, unknown>;
    const start = clamp(scene.start, i, 0, 120);
    const end = Math.max(start + 0.1, clamp(scene.end, start + 1, 0, 120));
    return {
      index: i, start, end, beat: cleanText(scene.beat, 80, `Adegan ${i + 1}`), action: cleanText(scene.action, 1200),
      camera: cleanText(scene.camera, 1000), dialogue: cleanText(scene.dialogue, 1200), audio: cleanText(scene.audio, 1200),
      endFrame: cleanText(scene.endFrame, 1600), prompt: cleanText(scene.prompt, 6000),
    };
  });
  if (!scenes.length) return { project: null, problems };
  return {
    project: {
      v: 1, id: cleanText(raw.id, 80, `prompt-video-${Date.now().toString(36)}`), title: cleanText(raw.title, 72, 'Proyek Prompt Video'),
      idea: cleanText(raw.idea, 4000), template, duration: clamp(raw.duration, 30, 5, 120),
      ratio: ['16:9', '9:16', '1:1'].includes(String(raw.ratio)) ? raw.ratio as VideoRatio : '16:9',
      style: cleanText(raw.style, 1000), characters: cleanText(raw.characters, 2400), location: cleanText(raw.location, 1200),
      props: cleanText(raw.props, 1200), lighting: cleanText(raw.lighting, 800), camera: cleanText(raw.camera, 800),
      audio: cleanText(raw.audio, 1000), negative: cleanText(raw.negative, 1200), scenes, updatedAt: clamp(raw.updatedAt, Date.now(), 0, Date.now() + 60_000),
    },
    problems,
  };
}

export function loadVideoPromptProject(): VideoPromptProject | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(workspaceKey(STORAGE_KEY));
    return raw ? cleanVideoPromptProject(JSON.parse(raw)).project : null;
  } catch {
    return null;
  }
}

export function saveVideoPromptProject(project: VideoPromptProject): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(workspaceKey(STORAGE_KEY), JSON.stringify({ ...project, updatedAt: Date.now() }));
}

export function refreshVideoPromptPrompts(project: VideoPromptProject): VideoPromptProject {
  let previousEnd = '';
  const scenes = project.scenes.map((scene, i) => {
    const endFrame = scene.endFrame || `Akhir adegan ${i + 1}: ${scene.action} Posisi tokoh, properti, kamera, dan cahaya harus dapat diteruskan.`;
    const continuity = previousEnd ? `CONTINUITY: Seamless continuation from the previous END FRAME. ${previousEnd}` : 'CONTINUITY: Opening state; establish the complete visual world.';
    const prompt = [
      `SCENE ${i + 1}/${project.scenes.length} · ${scene.start.toFixed(1)}–${scene.end.toFixed(1)} seconds · ${scene.beat}`,
      `CORE STORY: ${project.idea}`, `GLOBAL STYLE: ${project.style}`, `CHARACTER IDENTITY: ${project.characters}`,
      `ENVIRONMENT: ${project.location}`, `PROPS: ${project.props}`, `LIGHTING: ${project.lighting}`,
      `ACTION TIMELINE: ${scene.action}`, `CAMERA: ${scene.camera}`, `DIALOGUE: ${scene.dialogue || 'Preserve only user-provided dialogue; otherwise use natural nonverbal acting.'}`,
      `AUDIO: ${scene.audio || project.audio}`, continuity, `END FRAME: ${endFrame}`, `NEGATIVE CONSTRAINTS: ${project.negative}`,
    ].join('\n');
    previousEnd = endFrame;
    return { ...scene, endFrame, prompt };
  });
  return { ...project, scenes, updatedAt: Date.now() };
}

export function videoPromptToMarkdown(project: VideoPromptProject): string {
  return [
    `# ${project.title}`, '', `Ide: ${project.idea}`, '', `Template: ${videoTemplate(project.template).label} · ${project.duration} detik · ${project.ratio}`, '',
    '## Continuity Bible', '', `- **Gaya:** ${project.style}`, `- **Karakter:** ${project.characters}`, `- **Lokasi:** ${project.location}`,
    `- **Properti:** ${project.props}`, `- **Pencahayaan:** ${project.lighting}`, `- **Kamera:** ${project.camera}`, `- **Audio:** ${project.audio}`,
    `- **Larangan:** ${project.negative}`, '', '## Prompt per adegan',
    ...project.scenes.flatMap((scene) => ['', `### ${scene.index + 1}. ${scene.beat} · ${scene.start}–${scene.end}s`, '', '```text', scene.prompt, '```']),
    '', '## Checklist kualitas', '', '- Durasi dan urutan adegan sesuai rencana.', '- Wajah, pakaian, properti, lokasi, dan cahaya konsisten.',
    '- Tidak ada teleportasi atau perubahan arah kamera yang tiba-tiba.', '- Audio bersih dan terus-menerus antaradegan.', '- Tanpa watermark, logo, subtitle, atau caption.',
  ].join('\n');
}

const esc = (value: string) => value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function videoPromptToHtml(project: VideoPromptProject): string {
  const scenes = project.scenes.map((scene) => `<article><header><b>${scene.index + 1}. ${esc(scene.beat)}</b><span>${scene.start}–${scene.end}s</span></header><pre>${esc(scene.prompt)}</pre></article>`).join('');
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(project.title)}</title><style>body{margin:0;background:#080b12;color:#e2e8f0;font:15px/1.6 system-ui}main{max-width:960px;margin:auto;padding:28px 18px 70px}h1{margin-bottom:8px}.meta{color:#94a3b8}article{margin:18px 0;padding:16px;border:1px solid #ffffff18;border-radius:16px;background:#101622}article header{display:flex;justify-content:space-between;gap:12px;color:#67e8f9}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.65 ui-monospace,Consolas,monospace;color:#cbd5e1}button{border:1px solid #ffffff25;background:#1e293b;color:#fff;border-radius:9px;padding:7px 11px;cursor:pointer}</style></head><body><main><h1>${esc(project.title)}</h1><p class="meta">${esc(project.idea)}</p><p class="meta">${esc(videoTemplate(project.template).label)} · ${project.duration} detik · ${project.ratio} · ${project.scenes.length} adegan</p><button id="copy">Salin semua prompt</button>${scenes}</main><script>document.getElementById('copy').onclick=async()=>{try{await navigator.clipboard.writeText([...document.querySelectorAll('pre')].map(x=>x.textContent).join('\\n\\n'));document.getElementById('copy').textContent='Tersalin'}catch{}};</script></body></html>`;
}
