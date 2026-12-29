import { RATIOS } from './media';

export type PhotoPresetId = 'natural' | 'soft' | 'contrast' | 'mono' | 'vivid';

export interface PhotoEdits {
  rotation: number;
  flipH: boolean;
  flipV: boolean;
  width: number;
  height: number;
  brightness: number;
  contrast: number;
  saturation: number;
  preset: PhotoPresetId;
  /** 0 = off, 1-100 = sharpen strength. */
  sharpen: number;
  /** 0 = off, 1-100 = denoise strength. */
  denoise: number;
  /** Auto-enhance brightness/contrast based on image histogram. */
  autoEnhance: boolean;
}

/** Batas ukuran kanvas foto (px). */
export function clampPhotoDimension(value: number): number {
  return Math.max(1, Math.min(4000, Math.round(value) || 1));
}

export const DEFAULT_PHOTO_EDITS: PhotoEdits = {
  rotation: 0,
  flipH: false,
  flipV: false,
  width: 1280,
  height: 720,
  brightness: 100,
  contrast: 100,
  saturation: 100,
  preset: 'natural',
  sharpen: 0,
  denoise: 0,
  autoEnhance: false,
};

export const PHOTO_PRESETS: { id: PhotoPresetId; label: string; brightness: number; contrast: number; saturation: number }[] = [
  { id: 'natural', label: 'Natural', brightness: 100, contrast: 100, saturation: 100 },
  { id: 'soft', label: 'Lembut', brightness: 108, contrast: 92, saturation: 92 },
  { id: 'contrast', label: 'Kontras', brightness: 102, contrast: 125, saturation: 108 },
  { id: 'mono', label: 'Hitam-Putih', brightness: 105, contrast: 118, saturation: 0 },
  { id: 'vivid', label: 'Vivid', brightness: 106, contrast: 118, saturation: 145 },
];

export function applyPhotoPreset(edits: PhotoEdits, preset: PhotoPresetId): PhotoEdits {
  const value = PHOTO_PRESETS.find((item) => item.id === preset) ?? PHOTO_PRESETS[0];
  return { ...edits, preset: value.id, brightness: value.brightness, contrast: value.contrast, saturation: value.saturation };
}

export function defaultPhotoEdits(image: HTMLImageElement): PhotoEdits {
  const naturalWidth = Math.max(1, image.naturalWidth || 1280);
  const naturalHeight = Math.max(1, image.naturalHeight || 720);
  const scale = Math.min(1, 4000 / naturalWidth, 4000 / naturalHeight);
  return {
    ...DEFAULT_PHOTO_EDITS,
    width: clampPhotoDimension(naturalWidth * scale),
    height: clampPhotoDimension(naturalHeight * scale),
  };
}

/** Rasio gambar terdekat yang didukung server gambar (mis. 16:9, 9:16, 1:1). */
export function nearestPhotoRatio(width: number, height: number): string {
  const target = width / Math.max(1, height);
  const closest = RATIOS.reduce((best, r) =>
    Math.abs(r.width / r.height - target) < Math.abs(best.width / best.height - target) ? r : best,
  );
  return closest.id;
}

/** Compute auto-enhance brightness/contrast from image histogram. */
function autoEnhanceParams(image: HTMLImageElement): { brightness: number; contrast: number } {
  const canvas = document.createElement('canvas');
  const w = Math.max(1, Math.min(image.naturalWidth || 1, 256));
  const h = Math.max(1, Math.min(image.naturalHeight || 1, 256));
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { brightness: 100, contrast: 100 };
  ctx.drawImage(image, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;
  let min = 255, max = 0, sum = 0, count = 0;
  for (let i = 0; i < data.length; i += 4) {
    const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    if (lum < min) min = lum;
    if (lum > max) max = lum;
    sum += lum;
    count++;
  }
  const mean = sum / count;
  const range = max - min || 1;
  // Target: mean ~128, range ~200
  const brightness = Math.max(70, Math.min(140, (128 / Math.max(mean, 1)) * 100));
  const contrast = Math.max(80, Math.min(140, (200 / range) * 100));
  return { brightness: Math.round(brightness), contrast: Math.round(contrast) };
}

/** Kurangi noise satu baris: campur piksel dengan rata-rata 3x3 tetangganya. */
function denoiseRow(data: Uint8ClampedArray, src: Uint8ClampedArray, w: number, y: number, strength: number): void {
  for (let x = 1; x < w - 1; x++) {
    const i = (y * w + x) * 4;
    for (let c = 0; c < 3; c++) {
      const sum =
        src[i - w * 4 - 4 + c] + src[i - w * 4 + c] + src[i - w * 4 + 4 + c] +
        src[i - 4 + c] + src[i + c] + src[i + 4 + c] +
        src[i + w * 4 - 4 + c] + src[i + w * 4 + c] + src[i + w * 4 + 4 + c];
      data[i + c] = Math.round(src[i + c] * (1 - strength) + (sum / 9) * strength);
    }
  }
}

/** Pertajam satu baris: unsharp mask 3x3 (tengah 5, tetangga ortogonal -1). */
function sharpenRow(data: Uint8ClampedArray, src: Uint8ClampedArray, w: number, y: number, strength: number): void {
  for (let x = 1; x < w - 1; x++) {
    const i = (y * w + x) * 4;
    for (let c = 0; c < 3; c++) {
      const sharp = 5 * src[i + c] - src[i - w * 4 + c] - src[i + w * 4 + c] - src[i - 4 + c] - src[i + 4 + c];
      data[i + c] = Math.max(0, Math.min(255, Math.round(src[i + c] * (1 - strength) + sharp * strength)));
    }
  }
}

/** Beri kesempatan browser menggambar ulang sebelum lanjut ke potongan berikutnya. */
function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => resolve());
    else setTimeout(resolve, 0);
  });
}

/** Jalankan proses baris per potongan waktu (~12 ms), lalu lanjut di frame berikutnya. */
async function runRows(h: number, signal: AbortSignal | undefined, work: (y: number) => void): Promise<boolean> {
  for (let y = 1; y < h - 1; ) {
    if (signal?.aborted) return false;
    const start = performance.now();
    do {
      work(y);
      y++;
    } while (y < h - 1 && performance.now() - start < 12);
    if (y < h - 1) await nextFrame();
  }
  return !signal?.aborted;
}

/** Versi sinkron untuk uji kesehatan; pratinjau interaktif memakai renderPhotoAsync. */
function applyFiltersSync(ctx: CanvasRenderingContext2D, edits: PhotoEdits): void {
  if (!edits.sharpen && !edits.denoise) return;
  const { width: w, height: h } = ctx.canvas;
  const imageData = ctx.getImageData(0, 0, w, h);
  const data = imageData.data;
  if (edits.denoise > 0) {
    const src = new Uint8ClampedArray(data);
    for (let y = 1; y < h - 1; y++) denoiseRow(data, src, w, y, edits.denoise / 200);
  }
  if (edits.sharpen > 0) {
    const src = new Uint8ClampedArray(data);
    for (let y = 1; y < h - 1; y++) sharpenRow(data, src, w, y, edits.sharpen / 100);
  }
  ctx.putImageData(imageData, 0, 0);
}

/** Proses filter per potongan. Hasil false berarti dibatalkan di tengah jalan (kanvas tidak diubah). */
async function applyFiltersAsync(ctx: CanvasRenderingContext2D, edits: PhotoEdits, signal?: AbortSignal): Promise<boolean> {
  if (!edits.sharpen && !edits.denoise) return true;
  const { width: w, height: h } = ctx.canvas;
  const imageData = ctx.getImageData(0, 0, w, h);
  const data = imageData.data;
  if (edits.denoise > 0) {
    const src = new Uint8ClampedArray(data);
    if (!(await runRows(h, signal, (y) => denoiseRow(data, src, w, y, edits.denoise / 200)))) return false;
  }
  if (edits.sharpen > 0) {
    const src = new Uint8ClampedArray(data);
    if (!(await runRows(h, signal, (y) => sharpenRow(data, src, w, y, edits.sharpen / 100)))) return false;
  }
  if (signal?.aborted) return false;
  ctx.putImageData(imageData, 0, 0);
  return true;
}

/** Gambar foto ke kanvas dengan rotasi, balik, ukuran, dan filter warna (tanpa filter piksel). */
function drawPhotoBase(canvas: HTMLCanvasElement, image: HTMLImageElement, edits: PhotoEdits): CanvasRenderingContext2D {
  const width = clampPhotoDimension(edits.width);
  const height = clampPhotoDimension(edits.height);
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D tidak tersedia di browser ini.');
  const quarterTurn = Math.abs(edits.rotation % 180) === 90;
  const sourceWidth = quarterTurn ? image.naturalHeight : image.naturalWidth;
  const sourceHeight = quarterTurn ? image.naturalWidth : image.naturalHeight;
  const scale = Math.max(width / Math.max(1, sourceWidth), height / Math.max(1, sourceHeight));
  ctx.save();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.translate(width / 2, height / 2);
  ctx.rotate(edits.rotation * Math.PI / 180);
  ctx.scale(edits.flipH ? -scale : scale, edits.flipV ? -scale : scale);
  // Auto-enhance menyesuaikan kecerahan/kontras lewat filter kanvas.
  let brightness = edits.brightness;
  let contrast = edits.contrast;
  if (edits.autoEnhance) {
    const params = autoEnhanceParams(image);
    brightness = Math.round(brightness * params.brightness / 100);
    contrast = Math.round(contrast * params.contrast / 100);
  }
  ctx.filter = `brightness(${brightness}%) contrast(${contrast}%) saturate(${edits.saturation}%)`;
  ctx.drawImage(image, -image.naturalWidth / 2, -image.naturalHeight / 2);
  ctx.restore();
  return ctx;
}

/** Versi sinkron: semua filter selesai sebelum fungsi kembali. */
export function renderPhoto(canvas: HTMLCanvasElement, image: HTMLImageElement, edits: PhotoEdits): void {
  applyFiltersSync(drawPhotoBase(canvas, image, edits), edits);
}

/** Versi bertahap untuk pratinjau: filter piksel tidak memblokir UI dan berhenti bila signal dibatalkan. */
export async function renderPhotoAsync(
  canvas: HTMLCanvasElement,
  image: HTMLImageElement,
  edits: PhotoEdits,
  signal?: AbortSignal,
): Promise<boolean> {
  return applyFiltersAsync(drawPhotoBase(canvas, image, edits), edits, signal);
}

export function canvasBlob(canvas: HTMLCanvasElement, type: 'image/png' | 'image/jpeg', quality = 0.92): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Foto tidak dapat diekspor.')), type, quality));
}