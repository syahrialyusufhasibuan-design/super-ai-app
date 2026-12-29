interface ImageReferenceItem {
  name?: string;
  path?: string;
  file?: { name: string };
  dataUrl?: string;
}

export interface LocalImageInfo {
  name: string;
  width: number;
  height: number;
  colors: string[];
  brightness: number;
}

function loadImage(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('gambar tidak dapat dimuat'));
    image.src = source;
  });
}

function colorHex(red: number, green: number, blue: number): string {
  return `#${[red, green, blue].map((value) => value.toString(16).padStart(2, '0')).join('')}`;
}

export async function inspectLocalImage(item: ImageReferenceItem): Promise<LocalImageInfo | null> {
  if (!item.dataUrl) return null;
  try {
    const image = await loadImage(item.dataUrl);
    const canvas = document.createElement('canvas');
    canvas.width = 48;
    canvas.height = 48;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return null;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    const counts = new Map<string, { count: number; red: number; green: number; blue: number }>();
    let brightness = 0;
    let samples = 0;
    for (let index = 0; index < pixels.length; index += 16) {
      if (pixels[index + 3] < 32) continue;
      const red = Math.min(255, Math.round(pixels[index] / 32) * 32);
      const green = Math.min(255, Math.round(pixels[index + 1] / 32) * 32);
      const blue = Math.min(255, Math.round(pixels[index + 2] / 32) * 32);
      const key = `${red},${green},${blue}`;
      const current = counts.get(key) || { count: 0, red, green, blue };
      current.count += 1;
      counts.set(key, current);
      brightness += pixels[index] * 0.2126 + pixels[index + 1] * 0.7152 + pixels[index + 2] * 0.0722;
      samples += 1;
    }
    const colors = Array.from(counts.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 4)
      .map((color) => colorHex(color.red, color.green, color.blue));
    return {
      name: item.path || item.name || item.file?.name || 'gambar lampiran',
      width: image.naturalWidth,
      height: image.naturalHeight,
      colors,
      brightness: samples ? Math.round((brightness / samples) * 10) / 10 : 0,
    };
  } catch {
    return null;
  }
}

export function formatLocalImageSummary(images: LocalImageInfo[]): string {
  if (!images.length) return '';
  const lines = images.map((image) => {
    const colors = image.colors.length ? image.colors.join(', ') : 'tidak terbaca';
    return `- ${image.name}: ${image.width}×${image.height} px, warna dominan ${colors}, kecerahan rata-rata ${image.brightness}/255.`;
  });
  return `ACUAN GAMBAR LOKAL (metadata dan warna, bukan pengenalan objek):\n${lines.join('\n')}`;
}

export async function summarizeLocalImages(items: ImageReferenceItem[]): Promise<string> {
  const images = (await Promise.all(items.map(inspectLocalImage))).filter((image): image is LocalImageInfo => Boolean(image));
  return formatLocalImageSummary(images);
}
