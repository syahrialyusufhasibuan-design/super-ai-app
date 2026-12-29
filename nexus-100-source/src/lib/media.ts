export const IMAGE_STYLES = [
  { id: 'none', label: 'Tanpa gaya', suffix: '' },
  { id: 'photo', label: 'Foto sinematik', suffix: 'cinematic photography, 50mm lens, shallow depth of field, natural light, high detail' },
  { id: 'render', label: '3D render', suffix: 'octane 3d render, soft studio lighting, subsurface scattering, ultra detailed' },
  { id: 'anime', label: 'Anime', suffix: 'anime key visual, vibrant colors, clean lineart, dramatic sky' },
  { id: 'ink', label: 'Ilustrasi tinta', suffix: 'ink illustration, crosshatching, limited palette, editorial style' },
  { id: 'logo', label: 'Logo & ikon', suffix: 'minimal flat vector logo, bold geometric shapes, white background' },
  { id: 'mock', label: 'Mockup produk', suffix: 'clean product mockup, studio background, soft shadow, commercial photography' },
  { id: 'island', label: 'Pemandangan Indonesia', suffix: 'Indonesia landscape, emerald rice terraces, volcanic horizon, morning haze, photorealistic' },
];

export const RATIOS = [
  { id: '1:1', label: 'Persegi 1:1', width: 1024, height: 1024 },
  { id: '16:9', label: 'Lanskap 16:9', width: 1280, height: 720 },
  { id: '9:16', label: 'Vertikal 9:16', width: 720, height: 1280 },
  { id: '4:3', label: 'Klasik 4:3', width: 1024, height: 768 },
  { id: '3:4', label: 'Potret 3:4', width: 768, height: 1024 },
];

export interface ImageSpec {
  prompt: string;
  width?: number;
  height?: number;
  seed?: number;
  style?: string;
  model?: string;
  enhance?: boolean;
}

const HOST = 'https://image.pollinations.ai/prompt';

export function composePrompt(prompt: string, styleId?: string): string {
  const style = IMAGE_STYLES.find((s) => s.id === styleId);
  const suffix = style?.suffix;
  return suffix ? `${prompt.trim()}, ${suffix}` : prompt.trim();
}

const SUBJECT_PAIRS = [
  /(?:^|\s)(?:(?:dua|2)\s+)?(anak\s+laki[- ]?laki)\s+(?:dan|serta|and)\s+(?:seorang\s+)?(anak\s+perempuan)(?=\s|$|[,.;:!?])/i,
  /(?:^|\s)(?:(?:dua|2)\s+)?(anak\s+laki[- ]?laki)\s+(?:dan|serta|and)\s+(?:seorang\s+)?(perempuan)(?=\s|$|[,.;:!?])/i,
  /(?:^|\s)(?:(?:dua|2)\s+)?(laki[- ]?laki)\s+(?:dan|serta|and)\s+(?:seorang\s+)?(perempuan)(?=\s|$|[,.;:!?])/i,
  /(?:^|\s)(?:(?:dua|2)\s+)?(pria)\s+(?:dan|serta|and)\s+(wanita|perempuan)(?=\s|$)/i,
  /(?:^|\s)(?:(?:dua|2)\s+)?(boy)\s+(?:and|dan)\s+(girl)(?=\s|$)/i,
  /(?:^|\s)(?:(?:dua|2)\s+)?(male)\s+(?:and|dan)\s+(female)(?=\s|$)/i,
];

function separateSubjectPair(line: string): string[] {
  for (let index = 0; index < SUBJECT_PAIRS.length; index += 1) {
    const match = SUBJECT_PAIRS[index].exec(line);
    if (!match) continue;
    const prefix = line.slice(0, match.index).trim();
    const suffix = line.slice(match.index + match[0].length).trim();
    const anak = line === line.toUpperCase() ? 'ANAK' : 'anak';
    const second = index <= 1 && !/^anak\b/i.test(match[2]) ? `${anak} ${match[2]}` : match[2];
    const make = (subject: string) => [prefix, subject, suffix].filter(Boolean).join(' ').replace(/\s+([,.;:!?])/g, '$1');
    return [make(match[1]), make(second)];
  }
  return [line];
}

export function splitImagePrompts(source: string): string[] {
  const prompts = source
    .split(/\r?\n|\s*\|\s*|\s*;\s*/)
    .map((line) => line.trim())
    .filter(Boolean)
    .flatMap(separateSubjectPair)
    .map((prompt) => prompt.trim())
    .filter(Boolean);
  return Array.from(new Set(prompts));
}

export function upstreamImageUrl(spec: ImageSpec, referrer = 'super-ai-app'): string {
  const ratio =
    RATIOS.find((r) => r.width === spec.width && r.height === spec.height) ??
    { width: spec.width ?? 1024, height: spec.height ?? 1024 };
  const q = new URLSearchParams({
    width: String(ratio.width),
    height: String(ratio.height),
    seed: String(spec.seed ?? Math.floor(Math.random() * 1e6)),
    model: spec.model ?? 'flux',
    nologo: 'true',
    referrer,
    ref: referrer,
  });
  if (spec.enhance) q.set('enhance', 'true');
  return `${HOST}/${encodeURIComponent(composePrompt(spec.prompt, spec.style))}?${q.toString()}`;
}

/** Tautan server-side yang akan ditangani proxy ketika browser memintanya. */
export function proxyFor(upstream: string): string {
  return `/api/image-proxy?u=${encodeURIComponent(upstream)}`;
}

/** Tautan yang dipakai browser: lewat proxy server agar bebas pemeriksaan Turnstile. */
export function imageUrl(spec: ImageSpec, referrer = 'super-ai-app'): string {
  return proxyFor(upstreamImageUrl(spec, referrer));
}

/** Seed yang tertanam di URL proxy — dipakai untuk meminta variasi dengan geser seed. */
export function seedOfProxy(proxyUrl: string): number | undefined {
  try {
    const u = new URL(proxyUrl, 'http://localhost');
    const target = new URL(u.searchParams.get('u') ?? '');
    const seed = Number(target.searchParams.get('seed') ?? '');
    return Number.isFinite(seed) && target.searchParams.has('seed') ? seed : undefined;
  } catch {
    return undefined;
  }
}

/** Mengunduh gambar sebagai file tanpa meninggalkan halaman. */
export async function downloadImageUrl(url: string, filename: string): Promise<void> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Gagal mengunduh (HTTP ${res.status})`);
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 2000);
}
