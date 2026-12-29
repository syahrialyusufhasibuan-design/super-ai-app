import { readdir } from 'node:fs/promises';
import path from 'node:path';

export const NAMA_FOLDER = 'tiens-website';
export const NAMA_ARSIP = 'tiens-website.zip';

/** Nama arsip situs asli, termasuk salinan unduhan seperti "tiens-website 1.zip" atau "tiens-website (2).zip". */
export const POLA_ARSIP = /^tiens[-_ ]?website(?:\s*\(?\d+\)?)?\.zip$/i;

/**
 * Cari arsip situs Tiens di sebuah folder tanpa mengganti nama berkasnya.
 * Arsip bernama persis `tiens-website.zip` didahulukan, lalu salinan bernama asli lainnya.
 */
export async function cariArsipSitus(dir: string): Promise<string | null> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return null;
  }
  const kandidat = entries
    .filter((entry) => entry.isFile() && POLA_ARSIP.test(entry.name))
    .map((entry) => entry.name)
    .sort((a, b) => {
      if (a === NAMA_ARSIP) return -1;
      if (b === NAMA_ARSIP) return 1;
      return a.localeCompare(b);
    });
  return kandidat.length ? path.join(dir, kandidat[0]) : null;
}

/** Pastikan path tetap di dalam folder situs Tiens (termasuk menolak `..`). */
export function pathAman(root: string, rel: string): string | null {
  if (!rel || rel.includes('\0') || path.isAbsolute(rel)) return null;
  const full = path.resolve(root, rel);
  return full.startsWith(`${root}${path.sep}`) ? full : null;
}

/** Nama entri zip yang aman: tanpa path absolut, tanpa `..`, tanpa berkas sistem. */
export function relatifAman(nama: string): string | null {
  const bersih = nama.replace(/\\/g, '/').replace(/^\.\//, '');
  if (!bersih || bersih.startsWith('/') || /^[a-zA-Z]:/.test(bersih)) return null;
  const bagian = bersih.split('/');
  if (bagian.some((b) => b === '..' || b === '')) return null;
  if (bersih.startsWith('__MACOSX/') || bagian[bagian.length - 1] === '.DS_Store') return null;
  return bersih;
}

/** Buang folder pembungkus arsip (mis. "tiens-website/") bila semua halaman HTML ada di dalamnya. */
export function prefixPembungkus(nama: string[]): string {
  const halaman = nama.filter((n) => /\.html?$/i.test(n));
  if (!halaman.length || halaman.some((n) => !n.includes('/'))) return '';
  const atas = new Set(halaman.map((n) => n.split('/')[0]));
  if (atas.size !== 1) return '';
  const top = [...atas][0];
  return /^tiens[-_ ]?website\b/i.test(top) ? `${top}/` : '';
}
