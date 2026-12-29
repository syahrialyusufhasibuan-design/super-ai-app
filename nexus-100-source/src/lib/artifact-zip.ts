/**
 * Benda-benda byte yang dibutuhkan mesin arsip: CRC32, pembersihan nama path, dan
 * pengodean teks. Pembangun dan pembongkar ZIP/TAR/gzip ada di file-zip.ts.
 */

const enc = new TextEncoder();

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * Aman untuk path ZIP: tanpa traversal, tanpa karakter kontrol.
 * Setiap segmen "." dan ".." dibuang satu per satu — regex berpola `(^(\.\.?\/)+)`
 * hanya menghilangkan satu awalan karena `^` tidak berlaku untuk pengulangan kedua.
 */
export function zipPath(raw: string): string {
  const bersih = raw
    .replace(/\\/g, '/')
    .replace(/[\u0000-\u001f<>:"|?*]/g, ' ')
    .replace(/\s+/g, ' ')
    .split('/')
    .filter((seg) => seg !== '' && seg !== '.' && seg !== '..')
    .join('/');
  return bersih.slice(0, 180) || 'berkas';
}

export interface ZipEntry {
  path: string;
  data: Uint8Array;
}

export const text = (s: string) => enc.encode(s);
