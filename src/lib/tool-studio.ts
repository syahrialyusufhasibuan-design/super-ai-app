/**
 * Perkakas lokal untuk studio baru per kelompok.
 * Semua fungsi berjalan di peramban tanpa API key dan tanpa mengirim data ke luar.
 */

export type ToolStudioId =
  | 'ringkas'
  | 'headline'
  | 'seo'
  | 'json'
  | 'srt'
  | 'palet'
  | 'level'
  | 'tabel'
  | 'daftar'
  | 'sitasi';

export const TOOL_STUDIO_IDS: ToolStudioId[] = [
  'ringkas',
  'headline',
  'seo',
  'json',
  'srt',
  'palet',
  'level',
  'tabel',
  'daftar',
  'sitasi',
];

export interface ToolOption {
  id: string;
  label: string;
}

export interface ToolResult {
  output: string;
  note: string;
}

const OPTIONS: Record<ToolStudioId, ToolOption[]> = {
  ringkas: [{ id: 'standar', label: 'Ringkasan standar' }],
  headline: [
    { id: 'instagram', label: 'Instagram / Facebook' },
    { id: 'google', label: 'Google Ads' },
    { id: 'email', label: 'Email' },
    { id: 'poster', label: 'Poster / banner' },
  ],
  seo: [{ id: 'standar', label: 'Meta lengkap' }],
  json: [
    { id: 'rapi', label: 'Rapikan (2 spasi)' },
    { id: 'minify', label: 'Padatkan' },
    { id: 'typescript', label: 'Jadikan tipe TypeScript' },
  ],
  srt: [
    { id: 'srt', label: 'SubRip (.srt)' },
    { id: 'vtt', label: 'WebVTT (.vtt)' },
  ],
  palet: [{ id: 'standar', label: 'Skala 50–900 + kontras' }],
  level: [
    { id: 'kecil', label: 'Kecil (11 × 7)' },
    { id: 'sedang', label: 'Sedang (17 × 9)' },
    { id: 'besar', label: 'Besar (23 × 11)' },
  ],
  tabel: [
    { id: 'json', label: 'JSON' },
    { id: 'markdown', label: 'Tabel Markdown' },
    { id: 'ringkasan', label: 'Ringkasan kolom' },
  ],
  daftar: [
    { id: 'markdown', label: 'Daftar isi Markdown' },
    { id: 'teks', label: 'Daftar bernomor' },
    { id: 'html', label: 'HTML <nav>' },
  ],
  sitasi: [
    { id: 'apa', label: 'APA' },
    { id: 'mla', label: 'MLA' },
    { id: 'ieee', label: 'IEEE' },
  ],
};

export function toolOptions(id: ToolStudioId): ToolOption[] {
  return OPTIONS[id];
}

export function defaultToolOption(id: ToolStudioId): string {
  return OPTIONS[id][0].id;
}

const STOPWORDS = new Set([
  'yang', 'dan', 'di', 'ke', 'dari', 'untuk', 'dengan', 'pada', 'dalam', 'adalah', 'itu', 'ini',
  'atau', 'akan', 'juga', 'oleh', 'sebagai', 'karena', 'bahwa', 'dapat', 'tidak', 'ada', 'para',
  'serta', 'agar', 'bisa', 'lebih', 'sudah', 'telah', 'kepada', 'tentang', 'sebuah', 'setiap',
  'secara', 'seperti', 'jika', 'maka', 'namun', 'tetapi', 'hanya', 'masih', 'bila', 'saat',
  'antara', 'tanpa', 'hingga', 'sampai', 'harus', 'bila', 'merupakan', 'tersebut', 'kami', 'kita',
  'mereka', 'anda', 'kamu', 'saya', 'dia', 'atas', 'bawah', 'satu', 'dua', 'tiga', 'the', 'and',
  'for', 'with', 'that', 'this', 'from', 'are', 'was', 'were', 'have', 'has', 'not', 'but', 'you',
  'your', 'they', 'their', 'will', 'can', 'into', 'about', 'than', 'then', 'also', 'its', 'our',
]);

function wordsOf(text: string): string[] {
  return text.toLowerCase().match(/[a-zà-ÿ0-9]{3,}/gi) ?? [];
}

function keyWords(text: string, limit = 6): string[] {
  const freq = new Map<string, number>();
  for (const w of wordsOf(text)) {
    if (STOPWORDS.has(w) || w.length < 4) continue;
    freq.set(w, (freq.get(w) ?? 0) + 1);
  }
  return Array.from(freq.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([w]) => w);
}

function clip(text: string, max: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.5 ? cut.slice(0, space) : cut).trim()}…`;
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'halaman';
}

// --- 1. Ringkas & Poin (Tulisan) -------------------------------------------------

function ringkas(input: string): ToolResult {
  const text = input.replace(/\s+/g, ' ').trim();
  if (text.length < 40) throw new Error('Teks terlalu pendek untuk diringkas. Tulis minimal satu paragraf.');
  const sentences = (text.match(/[^.!?…]+[.!?…]+|[^.!?…]+$/g) ?? [])
    .map((s) => s.trim())
    .filter((s) => s.length > 12);
  const list = sentences.length ? sentences : [text];
  const freq = new Map<string, number>();
  for (const w of wordsOf(text)) {
    if (STOPWORDS.has(w) || w.length < 4) continue;
    freq.set(w, (freq.get(w) ?? 0) + 1);
  }
  const scored = list.map((sentence, index) => {
    const words = wordsOf(sentence).filter((w) => !STOPWORDS.has(w));
    const score = words.reduce((total, w) => total + (freq.get(w) ?? 0), 0) / Math.sqrt(words.length || 1);
    return { sentence, index, score: score * (index === 0 ? 1.25 : 1) };
  });
  const take = Math.min(list.length, Math.max(1, Math.min(5, Math.ceil(list.length * 0.3))));
  const chosen = [...scored].sort((a, b) => b.score - a.score).slice(0, take).sort((a, b) => a.index - b.index);
  const wordCount = wordsOf(text).length;
  const minutes = Math.max(1, Math.round(wordCount / 200));
  const ticks = Array.from(text.matchAll(/\b(\d[\d.,]*%?|\bRp\s?[\d.,]+)/g)).map((m) => m[1]).slice(0, 6);
  const output = [
    '# Ringkasan',
    '',
    '## Inti',
    chosen.map((c) => c.sentence).join(' '),
    '',
    '## Poin penting',
    ...chosen.map((c) => `- ${clip(c.sentence, 170)}`),
    ...(ticks.length ? ['', '## Angka penting', ...Array.from(new Set(ticks)).map((t) => `- ${t}`)] : []),
    '',
    '## Statistik',
    `- Jumlah kata: ${wordCount.toLocaleString('id-ID')}`,
    `- Jumlah kalimat: ${list.length}`,
    `- Perkiraan waktu baca: ${minutes} menit`,
  ].join('\n');
  return { output, note: `${list.length} kalimat diringkas menjadi ${take} poin utama.` };
}

// --- 2. Variasi Headline (Iklan) -------------------------------------------------

function headline(input: string, option: string): ToolResult {
  const product = input.replace(/\s+/g, ' ').trim().slice(0, 90);
  if (product.length < 3) throw new Error('Tulis nama produk atau layanan lebih dulu.');
  const p = product.replace(/[.!]+$/g, '');
  const sets: Record<string, string[]> = {
    instagram: [
      `${p} yang bikin harimu lebih ringan`,
      `Capek cari ${p}? Coba yang satu ini`,
      `Kenapa banyak orang pindah ke ${p}?`,
      `${p}: simpel, jelas, dan bikin hemat waktu`,
      `Baru tahu ${p} bisa sesederhana ini`,
      `Jangan beli ${p} sebelum baca ini`,
      `3 alasan ${p} layak dicoba minggu ini`,
      `${p} untuk yang ingin hasil cepat tanpa ribet`,
      `Dari masalah harian ke solusi: ${p}`,
      `Saatnya coba ${p}, mulai hari ini`,
    ],
    google: [
      `${p} — Solusi Praktis`,
      `${p} Terpercaya untuk Kebutuhan Anda`,
      `Coba ${p} Sekarang`,
      `${p} Hemat Waktu & Biaya`,
      `Pilihan ${p} yang Mudah Dipakai`,
      `${p} untuk Hasil Lebih Cepat`,
      `Temukan ${p} Sesuai Kebutuhan`,
      `${p} — Mulai dalam Hitungan Menit`,
      `Butuh ${p}? Ada Solusinya`,
      `Pesan ${p} Hari Ini`,
    ],
    email: [
      `Solusi ${p} yang sudah Anda cari`,
      `${p}: lebih mudah dari yang Anda kira`,
      `Hemat waktu dengan ${p}`,
      `Undangan mencoba ${p}`,
      `Kabar baik soal ${p}`,
      `${p} untuk pekerjaan sehari-hari`,
      `Satu langkah kecil dengan ${p}`,
      `Sudah coba ${p}? Ini cara termudah`,
      `${p} pilihan tim Anda`,
      `Mari coba ${p} minggu ini`,
    ],
    poster: [
      `${p.toUpperCase()}`,
      `Coba ${p} Sekarang`,
      `${p}: Cepat & Praktis`,
      `Butuh ${p}?`,
      `${p} untuk Semua`,
      `Pilih ${p} Hari Ini`,
      `${p} — Lebih Mudah`,
      `Temukan ${p} di Sini`,
      `${p} Sesuai Kebutuhanmu`,
      `Ayo Coba ${p}`,
    ],
  };
  const list = sets[option] ?? sets.instagram;
  const output = [
    `# 10 Variasi Headline`,
    '',
    `Kanal: ${OPTIONS.headline.find((o) => o.id === option)?.label ?? option}`,
    `Produk: ${product}`,
    '',
    ...list.map((line, i) => `${i + 1}. ${line} (${line.length} karakter)`),
  ].join('\n');
  return { output, note: `${list.length} variasi headline siap dipilih.` };
}

// --- 3. Meta SEO (Website) -------------------------------------------------------

function seo(input: string): ToolResult {
  const raw = input.trim();
  if (raw.length < 6) throw new Error('Tulis judul halaman, lalu garis pemisah “|” dan deskripsi singkat.');
  const parts = raw.split(/\s*[|\n]\s*/).filter(Boolean);
  const title = parts[0] ?? '';
  const description = parts.slice(1).join(' ') || `${title} — panduan, informasi, dan langkah praktis yang mudah diikuti.`;
  const metaTitle = clip(title, 60);
  const metaDesc = clip(description, 155);
  const slug = slugify(title);
  const keywords = keyWords(`${title} ${description}`, 8);
  const jsonLd = JSON.stringify(
    {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      name: metaTitle,
      description: metaDesc,
      url: `https://contoh.id/${slug}`,
    },
    null,
    2,
  );
  const output = [
    '# Meta SEO',
    '',
    '## Judul dan deskripsi',
    `- Meta title (${metaTitle.length}/60): ${metaTitle}`,
    `- Meta description (${metaDesc.length}/155): ${metaDesc}`,
    `- Slug: ${slug}`,
    `- Kata kunci: ${keywords.join(', ') || '-'}`,
    '',
    '## Tag HTML',
    '```html',
    `<title>${metaTitle}</title>`,
    `<meta name="description" content="${metaDesc.replace(/"/g, '&quot;')}">`,
    `<meta name="keywords" content="${keywords.join(', ')}">`,
    `<link rel="canonical" href="https://contoh.id/${slug}">`,
    `<meta property="og:title" content="${metaTitle.replace(/"/g, '&quot;')}">`,
    `<meta property="og:description" content="${metaDesc.replace(/"/g, '&quot;')}">`,
    `<meta property="og:type" content="website">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    '```',
    '',
    '## Data terstruktur (JSON-LD)',
    '```json',
    jsonLd,
    '```',
  ].join('\n');
  return { output, note: `Meta title ${metaTitle.length}/60 dan meta description ${metaDesc.length}/155 karakter.` };
}

// --- 4. JSON Rapikan (Kode) ------------------------------------------------------

function tsKey(key: string): string {
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key) ? key : JSON.stringify(key);
}

function pascal(key: string): string {
  const parts = key.replace(/[^a-zA-Z0-9]+/g, ' ').trim().split(/\s+/);
  const name = parts.map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join('');
  return /^[A-Za-z]/.test(name) ? name : `Tipe${name}`;
}

function tsTypeOf(value: unknown, name: string, out: string[], depth: number): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) {
    if (!value.length) return 'unknown[]';
    if (depth > 4) return 'unknown[]';
    const objectItem = value.find((item) => item && typeof item === 'object' && !Array.isArray(item));
    if (objectItem) return `${tsInterface(name, objectItem as Record<string, unknown>, out, depth + 1)}[]`;
    const types = Array.from(new Set(value.map((item) => tsTypeOf(item, name, out, depth + 1))));
    return types.length === 1 ? `${types[0]}[]` : `(${types.join(' | ')})[]`;
  }
  if (typeof value === 'object') {
    if (depth > 4) return 'Record<string, unknown>';
    return tsInterface(name, value as Record<string, unknown>, out, depth + 1);
  }
  if (typeof value === 'string') return 'string';
  if (typeof value === 'number') return 'number';
  if (typeof value === 'boolean') return 'boolean';
  return 'unknown';
}

function tsInterface(name: string, obj: Record<string, unknown>, out: string[], depth: number): string {
  const iface = pascal(name);
  if (out.some((block) => block.startsWith(`export interface ${iface} `))) return iface;
  const lines = Object.entries(obj).map(([key, value]) => {
    const child = `${iface}${pascal(key)}`;
    return `  ${tsKey(key)}: ${tsTypeOf(value, child, out, depth + 1)};`;
  });
  out.push(`export interface ${iface} {\n${lines.join('\n')}\n}`);
  return iface;
}

function jsonTool(input: string, option: string): ToolResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(input);
  } catch (e) {
    throw new Error(`JSON tidak valid: ${(e as Error).message}`);
  }
  if (option === 'minify') {
    const output = JSON.stringify(parsed);
    return { output, note: `JSON valid · ${output.length.toLocaleString('id-ID')} karakter setelah dipadatkan.` };
  }
  if (option === 'typescript') {
    const blocks: string[] = [];
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      tsInterface('Root', parsed as Record<string, unknown>, blocks, 0);
      return { output: blocks.join('\n\n'), note: `Tipe TypeScript dibuat dari JSON (${blocks.length} antarmuka).` };
    }
    if (Array.isArray(parsed)) {
      const sample = parsed.find((item) => item && typeof item === 'object' && !Array.isArray(item));
      const type = sample
        ? `${tsInterface('Item', sample as Record<string, unknown>, blocks, 0)}[]`
        : `${tsTypeOf(parsed[0] ?? null, 'Item', blocks, 0)}[]`;
      const output = [`export type Root = ${type};`, ...blocks].join('\n\n');
      return { output, note: `Tipe TypeScript dibuat dari array JSON (${blocks.length + 1} deklarasi).` };
    }
    const output = `export type Root = ${tsTypeOf(parsed, 'Root', blocks, 0)};`;
    return { output, note: 'Tipe TypeScript dibuat dari nilai JSON tunggal.' };
  }
  const output = JSON.stringify(parsed, null, 2);
  return { output, note: `JSON valid · ${output.split('\n').length} baris setelah dirapikan.` };
}

// --- 5. Subtitle SRT (Video) -----------------------------------------------------

function formatTime(ms: number, comma: boolean): string {
  const total = Math.max(0, Math.round(ms));
  const h = Math.floor(total / 3_600_000);
  const m = Math.floor((total % 3_600_000) / 60_000);
  const s = Math.floor((total % 60_000) / 1000);
  const rest = total % 1000;
  const pad = (n: number, len = 2) => String(n).padStart(len, '0');
  return `${pad(h)}:${pad(m)}:${pad(s)}${comma ? ',' : '.'}${pad(rest, 3)}`;
}

function srtTool(input: string, option: string): ToolResult {
  const clean = input.replace(/\r/g, '').trim();
  if (!clean) throw new Error('Tempel naskah atau transkrip lebih dulu.');
  const words = clean.split(/\s+/).filter(Boolean).slice(0, 1500);
  const cues: string[][] = [];
  let current: string[] = [];
  for (const word of words) {
    current.push(word);
    if (current.length >= 7 || /[.!?…]$/.test(word)) {
      cues.push(current);
      current = [];
    }
  }
  if (current.length) cues.push(current);
  const rows: string[] = [];
  const vtt = option === 'vtt';
  let cursor = 0;
  let count = 0;
  cues.forEach((chunk, index) => {
    const text = chunk.join(' ');
    const duration = Math.max(1200, Math.round((chunk.length * 380) / 100) * 100);
    const start = cursor;
    const end = cursor + duration;
    cursor = end + 120;
    count++;
    rows.push(`${vtt ? '' : `${index + 1}\n`}${formatTime(start, !vtt)} --> ${formatTime(end, !vtt)}\n${text}\n`);
  });
  const output = `${vtt ? 'WEBVTT\n\n' : ''}${rows.join('\n')}`.trim() + '\n';
  return {
    output,
    note: `${count} subtitle dibuat · durasi perkiraan ${formatTime(cursor, false).slice(3, 8)}.`,
  };
}

// --- 6. Palet Warna (Gambar) -----------------------------------------------------

function hash32(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function normalizeHex(value: string): string | null {
  const raw = value.replace('#', '').trim();
  if (/^[0-9a-f]{3}$/i.test(raw)) return `#${raw.split('').map((c) => c + c).join('').toUpperCase()}`;
  if (/^[0-9a-f]{6}$/i.test(raw)) return `#${raw.toUpperCase()}`;
  return null;
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex(rgb: [number, number, number]): string {
  return `#${rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

function mix(hex: string, target: [number, number, number], amount: number): string {
  const [r, g, b] = hexToRgb(hex);
  return rgbToHex([r + (target[0] - r) * amount, g + (target[1] - g) * amount, b + (target[2] - b) * amount]);
}

function hslToHex(h: number, s: number, l: number): string {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = ((h % 360) + 360) % 360 / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  const [r, g, b] =
    hp < 1 ? [c, x, 0] : hp < 2 ? [x, c, 0] : hp < 3 ? [0, c, x] : hp < 4 ? [0, x, c] : hp < 5 ? [x, 0, c] : [c, 0, x];
  const m = l - c / 2;
  return rgbToHex([(r + m) * 255, (g + m) * 255, (b + m) * 255]);
}

function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function palet(input: string): ToolResult {
  const text = input.trim();
  if (!text) throw new Error('Tulis kode warna hex (mis. #2563EB) atau nama suasana palet.');
  const found = Array.from(new Set((text.match(/#(?:[0-9a-f]{3}|[0-9a-f]{6})\b/gi) ?? []).map((x) => normalizeHex(x)).filter(Boolean) as string[])).slice(0, 4);
  const colors = found.length
    ? found
    : (() => {
        const seed = hash32(text);
        const hue = seed % 360;
        return [hslToHex(hue, 0.68, 0.5), hslToHex(hue + 150, 0.55, 0.45)];
      })();
  const steps = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900];
  const blocks: string[] = ['# Palet Warna', ''];
  const css: string[] = [':root {'];
  colors.forEach((hex, index) => {
    const onWhite = contrast(hex, '#FFFFFF');
    const onBlack = contrast(hex, '#000000');
    const safe = onWhite >= onBlack ? '#FFFFFF' : '#000000';
    const scale = steps.map((step) => {
      const value = step <= 500 ? mix(hex, [255, 255, 255], (500 - step) / 500 * 0.92) : mix(hex, [0, 0, 0], (step - 500) / 400 * 0.82);
      return { step, value };
    });
    blocks.push(
      `## ${hex}`,
      `- Kontras dengan putih: ${onWhite.toFixed(2)} · dengan hitam: ${onBlack.toFixed(2)}`,
      `- Warna teks yang aman di atasnya: ${safe} (${safe === '#FFFFFF' ? 'putih' : 'hitam'})`,
      `- Skala: ${scale.map((s) => `${s.step} ${s.value}`).join(' · ')}`,
      '',
    );
    css.push(`  --warna-${index + 1}: ${hex};`);
    for (const s of scale) css.push(`  --warna-${index + 1}-${s.step}: ${s.value};`);
  });
  css.push('}');
  blocks.push('## CSS Variables', '```css', ...css, '```');
  return { output: blocks.join('\n'), note: `${colors.length} warna utama diolah menjadi ${colors.length * 10} skala warna.` };
}

// --- 7. Peta Level (Game) --------------------------------------------------------

function rng32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function level(input: string, option: string): ToolResult {
  const brief = input.replace(/\s+/g, ' ').trim();
  if (brief.length < 3) throw new Error('Tulis tema atau ide level lebih dulu.');
  const sizes: Record<string, [number, number]> = { kecil: [11, 7], sedang: [17, 9], besar: [23, 11] };
  const [w, h] = sizes[option] ?? sizes.sedang;
  const seed = hash32(brief);
  const rnd = rng32(seed);
  const grid: string[][] = Array.from({ length: h }, (_, y) =>
    Array.from({ length: w }, (_, x) => (x === 0 || y === 0 || x === w - 1 || y === h - 1 ? '#' : rnd() < 0.16 ? '#' : '.')),
  );
  const sx = 1;
  const sy = 1;
  const gx = w - 2;
  const gy = h - 2;
  // Koridor berbentuk L dijamin tembus dari mulai ke tujuan.
  for (let x = sx; x <= gx; x++) grid[sy][x] = '.';
  for (let y = sy; y <= gy; y++) grid[y][gx] = '.';
  const coins: Array<[number, number]> = [];
  for (let i = 1; i <= 3; i++) {
    const x = Math.min(gx - 1, sx + Math.floor(((gx - sx) * i) / 4));
    const y = i % 2 ? sy : Math.min(gy - 1, sy + Math.floor(((gy - sy) * i) / 4));
    if ((x !== sx || y !== sy) && (x !== gx || y !== gy) && grid[y][x] === '.') {
      grid[y][x] = 'o';
      coins.push([x, y]);
    }
  }
  grid[sy][sx] = 'S';
  grid[gy][gx] = 'G';
  const rows = grid.map((row) => row.join(''));
  const tilemap = JSON.stringify(
    {
      name: brief.slice(0, 60),
      width: w,
      height: h,
      seed,
      start: [sx, sy],
      goal: [gx, gy],
      coins,
      walls: grid.flatMap((row, y) => row.map((cell, x) => (cell === '#' ? [x, y] : null)).filter(Boolean)),
    },
    null,
    2,
  );
  const output = [
    `# Peta Level: ${brief}`,
    '',
    `Ukuran ${w} × ${h} · dibuat dari seed ${seed}.`,
    '',
    '```text',
    ...rows,
    '```',
    '',
    '## Legenda',
    '- `#` dinding · `.` jalan · `S` titik mulai · `G` tujuan · `o` koin',
    '',
    '## Tilemap JSON',
    '```json',
    tilemap,
    '```',
  ].join('\n');
  return { output, note: `Peta ${w} × ${h} dengan ${coins.length} koin dan jalur yang dijamin tembus.` };
}

// --- 8. Tabel CSV (Data) ---------------------------------------------------------

function parseDelimited(text: string, delim: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === delim) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch !== '\r') cell += ch;
  }
  if (cell.length || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some((c) => c !== ''));
}

function tabelTool(input: string, option: string): ToolResult {
  const text = input.replace(/^\uFEFF/, '').trim();
  if (!text) throw new Error('Tempel data CSV atau TSV lebih dulu.');
  const firstLine = text.split(/\r?\n/)[0] ?? '';
  const candidates: Array<[string, string]> = [[';', ';'], ['\t', '\t'], [',', ',']];
  const delim = candidates
    .map(([key, ch]) => ({ ch, count: firstLine.split(ch).length - 1 }))
    .sort((a, b) => b.count - a.count)[0].ch;
  const rows = parseDelimited(text, delim);
  if (rows.length < 2) throw new Error('Minimal dua baris: judul kolom dan satu baris data.');
  const seen = new Map<string, number>();
  const headers = rows[0].map((raw, i) => {
    const base = raw || `kolom_${i + 1}`;
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return count ? `${base}_${count + 1}` : base;
  });
  const records = rows.slice(1).map((row) => {
    const obj: Record<string, string> = {};
    headers.forEach((head, i) => {
      obj[head] = row[i] ?? '';
    });
    return obj;
  });
  if (option === 'markdown') {
    const shown = records.slice(0, 200);
    const cell = (v: string) => v.replace(/\|/g, '\\|').replace(/\n/g, ' ');
    const lines = [
      `| ${headers.map(cell).join(' | ')} |`,
      `| ${headers.map(() => '---').join(' | ')} |`,
      ...shown.map((rec) => `| ${headers.map((h) => cell(rec[h] ?? '')).join(' | ')} |`),
    ];
    return {
      output: lines.join('\n'),
      note: `${records.length} baris × ${headers.length} kolom${records.length > 200 ? ' (200 baris pertama ditampilkan)' : ''}.`,
    };
  }
  if (option === 'ringkasan') {
    const lines = ['# Ringkasan Kolom', '', `- Baris data: ${records.length}`, `- Kolom: ${headers.length}`, '', '| Kolom | Terisi | Kosong | Unik | Angka (min–maks, rata-rata) |', '| --- | --- | --- | --- | --- |'];
    for (const head of headers) {
      const values = records.map((r) => r[head] ?? '');
      const filled = values.filter((v) => v !== '');
      const numeric = filled.map((v) => Number(v.replace(/\./g, '').replace(',', '.'))).filter((n) => Number.isFinite(n));
      const isNumeric = filled.length > 0 && numeric.length === filled.length;
      const stats = isNumeric
        ? `${Math.min(...numeric).toLocaleString('id-ID')}–${Math.max(...numeric).toLocaleString('id-ID')}, rata-rata ${(numeric.reduce((a, b) => a + b, 0) / numeric.length).toLocaleString('id-ID', { maximumFractionDigits: 2 })}`
        : '-';
      lines.push(`| ${head} | ${filled.length} | ${values.length - filled.length} | ${new Set(filled).size} | ${stats} |`);
    }
    return { output: lines.join('\n'), note: `Ringkasan ${records.length} baris dan ${headers.length} kolom siap.` };
  }
  return { output: JSON.stringify(records, null, 2), note: `${records.length} baris × ${headers.length} kolom diubah menjadi JSON.` };
}

// --- 9. Daftar Isi (Dokumen) -----------------------------------------------------

function daftarTool(input: string, option: string): ToolResult {
  const lines = input.replace(/\r/g, '').split('\n');
  const headings = lines
    .map((line) => line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/))
    .filter((m): m is RegExpMatchArray => Boolean(m))
    .map((m) => ({ level: m[1].length, text: m[2].replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').trim() }));
  if (!headings.length) throw new Error('Tidak ada judul Markdown. Pakai #, ##, atau ### di awal baris.');
  const minLevel = Math.min(...headings.map((h) => h.level));
  const counters: number[] = [];
  const items = headings.map((h) => {
    const depth = h.level - minLevel;
    if (counters.length > depth + 1) counters.length = depth + 1;
    while (counters.length <= depth) counters.push(0);
    // Tingkat yang terlewat diisi 1 supaya nomor tetap rapi (2.1.1, bukan 2..1).
    for (let d = 1; d < depth; d++) if (counters[d] === 0) counters[d] = 1;
    if (counters[depth] === 0) counters[depth] = 1;
    else counters[depth] += 1;
    return { ...h, depth, number: counters.join('.'), slug: slugify(h.text) };
  });
  let output: string;
  if (option === 'teks') {
    output = ['DAFTAR ISI', '', ...items.map((it) => `${'  '.repeat(it.depth)}${it.number}. ${it.text}`)].join('\n');
  } else if (option === 'html') {
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    output = [
      '<nav aria-label="Daftar isi">',
      '  <ol>',
      ...items.map((it) => `    <li class="toc-level-${it.depth + 1}"><a href="#${it.slug}">${it.number}. ${esc(it.text)}</a></li>`),
      '  </ol>',
      '</nav>',
    ].join('\n');
  } else {
    output = ['## Daftar Isi', '', ...items.map((it) => `${'  '.repeat(it.depth)}- [${it.number}. ${it.text}](#${it.slug})`)].join('\n');
  }
  return { output, note: `${items.length} judul disusun menjadi daftar isi bertingkat.` };
}

// --- 10. Sitasi (Riset) ----------------------------------------------------------

interface RefFields {
  authors: string[];
  year: string;
  title: string;
  source: string;
}

function parseAuthors(text: string): string[] {
  return text
    .split(/\s*(?:&|\bdan\b|\band\b|;)\s*/i)
    .map((a) => a.trim())
    .filter(Boolean);
}

function authorAPA(name: string): string {
  if (name.includes(',')) {
    const [last, first] = name.split(',').map((s) => s.trim());
    const initials = first.split(/\s+/).filter(Boolean).map((w) => `${w[0].toUpperCase()}.`).join(' ');
    return `${last}, ${initials}`.trim().replace(/,$/, '');
  }
  const parts = name.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0];
  const last = parts.pop() as string;
  return `${last}, ${parts.map((w) => `${w[0].toUpperCase()}.`).join(' ')}`;
}

function authorMLA(name: string): string {
  if (name.includes(',')) return name;
  const parts = name.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0];
  const last = parts.pop() as string;
  return `${last}, ${parts.join(' ')}`;
}

function authorIEEE(name: string): string {
  return name.replace(/\s+/g, ' ').trim();
}

function sitasiTool(input: string, option: string): ToolResult {
  const refs: RefFields[] = input
    .replace(/\r/g, '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, index) => {
      let parts = line.split('|').map((p) => p.trim());
      if (parts.length < 3) parts = line.split(';').map((p) => p.trim());
      if (parts.length < 3) throw new Error(`Baris ${index + 1}: pakai format Penulis | Tahun | Judul | Penerbit atau URL.`);
      const authors = parseAuthors(parts[0]);
      if (!authors.length) throw new Error(`Baris ${index + 1}: nama penulis belum diisi.`);
      return { authors, year: parts[1] || 't.t.', title: parts[2] || 'Tanpa judul', source: parts.slice(3).join(', ') };
    });
  if (!refs.length) throw new Error('Tulis minimal satu rujukan, satu baris satu rujukan.');
  const end = (s: string) => (/[.!?]$/.test(s.trim()) ? s.trim() : `${s.trim()}.`);
  const output = refs
    .map((ref, i) => {
      const url = /^https?:\/\//i.test(ref.source);
      if (option === 'mla') {
        const authors = ref.authors.map((a, idx) => (idx === 0 ? authorMLA(a) : authorIEEE(a))).join(', ');
        const tail = url ? ref.source : `${ref.source || 'Tanpa penerbit'}, ${ref.year}.`;
        return `${authors}. "${ref.title}." ${tail}`.trim();
      }
      if (option === 'ieee') {
        const authors = ref.authors.map(authorIEEE).join(', ');
        const tail = url ? `[Online]. Available: ${ref.source}` : `${ref.source || 'Tanpa penerbit'}, ${ref.year}.`;
        return `[${i + 1}] ${authors}, "${ref.title}," ${tail}`.trim();
      }
      const names = ref.authors.map(authorAPA);
      const authors = names.length > 1 ? `${names.slice(0, -1).join(', ')}, & ${names[names.length - 1]}` : names[0];
      const tail = url ? ref.source : `${ref.source || 'Tanpa penerbit'}.`;
      return `${end(authors)} (${ref.year}). ${end(ref.title)} ${tail}`.replace(/\s+/g, ' ').trim();
    })
    .join('\n');
  return { output, note: `${refs.length} rujukan diformat dengan gaya ${OPTIONS.sitasi.find((o) => o.id === option)?.label ?? option}.` };
}

/** Jalankan perkakas studio lokal. Melempar Error berpesan jelas bila masukan belum cukup. */
export function runTool(id: ToolStudioId, input: string, option?: string): ToolResult {
  const opt = option ?? defaultToolOption(id);
  switch (id) {
    case 'ringkas':
      return ringkas(input);
    case 'headline':
      return headline(input, opt);
    case 'seo':
      return seo(input);
    case 'json':
      return jsonTool(input, opt);
    case 'srt':
      return srtTool(input, opt);
    case 'palet':
      return palet(input);
    case 'level':
      return level(input, opt);
    case 'tabel':
      return tabelTool(input, opt);
    case 'daftar':
      return daftarTool(input, opt);
    case 'sitasi':
      return sitasiTool(input, opt);
    default:
      throw new Error('Studio lokal ini belum tersedia.');
  }
}
