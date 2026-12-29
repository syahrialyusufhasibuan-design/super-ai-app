/**
 * Kompres dan bongkar berkas sepenuhnya di perangkat, tanpa dependensi tambahan.
 *
 * Semua kompresi memakai CompressionStream/DecompressionStream bawaan peramban
 * (deflate-raw untuk isi ZIP, gzip untuk .gz/.tar.gz, deflate/zlib untuk FlateDecode PDF)
 * — jadi tidak ada pustaka pihak ketiga yang perlu diaudit dan hasilnya kompatibel dengan
 * `unzip`/7-Zip sungguhan.
 * Pembaca ZIP-nya ditulis tangan: End of Central Directory dicari dari belakang,
 * tiap entri diambil lewat header lokalnya, CRC32 dihitung ulang untuk membuktikan
 * byte yang keluar sama dengan byte yang masuk.
 */
import { crc32, text, zipPath, type ZipEntry } from './artifact-zip';

const MAX_ENTRIES = 2000;
const MAX_TOTAL = 200 * 1024 * 1024;

export const canCompress = () =>
  typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';

const blobOf = (b: Uint8Array) => new Blob([b as unknown as BlobPart]);

async function pipe(bytes: Uint8Array, format: 'deflate-raw' | 'deflate' | 'gzip', mode: 'compress' | 'decompress'): Promise<Uint8Array> {
  const stream = blobOf(bytes).stream().pipeThrough(
    mode === 'compress'
      ? new CompressionStream(format)
      : new DecompressionStream(format),
  );
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export const deflateRaw = (bytes: Uint8Array) => pipe(bytes, 'deflate-raw', 'compress');
export const inflateRaw = (bytes: Uint8Array) => pipe(bytes, 'deflate-raw', 'decompress');
/** zlib (RFC 1950) — format FlateDecode di dalam PDF: deflate + header 2 byte. */
export const inflateZlib = (bytes: Uint8Array) => pipe(bytes, 'deflate', 'decompress');
export const gzipBytes = (bytes: Uint8Array) => pipe(bytes, 'gzip', 'compress');
export const gunzipBytes = (bytes: Uint8Array) => pipe(bytes, 'gzip', 'decompress');

/* ——— ZIP: menulis ——— */

/**
 * Bangun ZIP: tiap entri dicoba deflate-raw lebih dulu; kalau hasilnya tidak lebih kecil
 * (misalnya JPEG atau PDF) entri ditulis store supaya tidak ada yang membengkak.
 */
export async function buildZip(entries: ZipEntry[], when = new Date()): Promise<Uint8Array> {
  const dosTime = (when.getHours() << 11) | (when.getMinutes() << 5) | (when.getSeconds() >> 1);
  const dosDate = ((when.getFullYear() - 1980) << 9) | ((when.getMonth() + 1) << 5) | when.getDate();

  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  let rawTotal = 0;
  let packedTotal = 0;

  for (const entry of entries) {
    const name = text(zipPath(entry.path));
    const raw = entry.data;
    const crc = crc32(raw);
    let method = 0;
    let payload = raw;
    if (canCompress() && raw.length > 0) {
      try {
        const deflated = await deflateRaw(raw);
        if (deflated.length < raw.length) {
          method = 8;
          payload = deflated;
        }
      } catch {
        /* peramban menolak stream — tulis apa adanya */
      }
    }
    rawTotal += raw.length;
    packedTotal += payload.length;

    const head = new Uint8Array(30 + name.length);
    const dv = new DataView(head.buffer);
    dv.setUint32(0, 0x04034b50, true);
    dv.setUint16(4, 20, true);
    dv.setUint16(6, 0x0800, true); // UTF-8
    dv.setUint16(8, method, true);
    dv.setUint16(10, dosTime, true);
    dv.setUint16(12, dosDate, true);
    dv.setUint32(14, crc, true);
    dv.setUint32(18, payload.length, true);
    dv.setUint32(22, raw.length, true);
    dv.setUint16(26, name.length, true);
    head.set(name, 30);
    locals.push(head, payload);

    const cen = new Uint8Array(46 + name.length);
    const cv = new DataView(cen.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, method, true);
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, payload.length, true);
    cv.setUint32(24, raw.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    cen.set(name, 46);
    centrals.push(cen);

    offset += head.length + payload.length;
  }

  const centralSize = centrals.reduce((n, c) => n + c.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  const out = new Uint8Array(offset + centralSize + 22);
  let p = 0;
  for (const chunk of locals) {
    out.set(chunk, p);
    p += chunk.length;
  }
  for (const chunk of centrals) {
    out.set(chunk, p);
    p += chunk.length;
  }
  out.set(end, p);
  return out;
}

/** Ringkasan hasil kompresi satu arsip: berapa byte masuk, berapa keluar. */
export const ratioOf = (raw: number, packed: number) =>
  raw > 0 ? Math.max(0, Math.round((1 - packed / raw) * 100)) : 0;

/* ——— ZIP: membaca ——— */

export interface UnpackedEntry {
  name: string;
  data: Uint8Array;
}

export interface UnpackResult {
  entries: UnpackedEntry[];
  problems: string[];
  note: string;
}

const viewOf = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

/** Cari End of Central Directory (0x06054b50) dalam 64 KB terakhir. */
function findEocd(bytes: Uint8Array): number {
  const view = viewOf(bytes);
  const from = Math.max(0, bytes.length - 66_000);
  for (let i = bytes.length - 22; i >= from; i--) {
    if (view.getUint32(i, true) === 0x06054b50) return i;
  }
  return -1;
}

export async function readZip(bytes: Uint8Array): Promise<UnpackResult> {
  const problems: string[] = [];
  const at = findEocd(bytes);
  if (at < 0) return { entries: [], problems: ['Berkas bukan ZIP: penutup arsip (EOCD) tidak ditemukan.'], note: '' };
  if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x07 && bytes[3] === 0x08) {
    return { entries: [], problems: ['Ini arsip ZIP ber-split (spanned) — yang didukung di sini satu berkas ZIP utuh.'], note: '' };
  }

  const view = viewOf(bytes);
  const count = view.getUint16(at + 10, true);
  const sizeCentral = view.getUint32(at + 12, true);
  const offset = view.getUint32(at + 16, true);
  // ZIP64: EOCD lama menulis 0xffff/0xffffffff bila nilainya lewat batas 4 GB.
  if (count === 0xffff || sizeCentral === 0xffffffff || offset === 0xffffffff) {
    return { entries: [], problems: ['ZIP64 (lebih dari 65.535 entri atau 4 GB) belum bisa dibongkar di sini.'], note: '' };
  }

  const entries: UnpackedEntry[] = [];
  if (count > MAX_ENTRIES) problems.push(`Arsip punya ${count} entri; hanya ${MAX_ENTRIES} pertama yang dibongkar.`);
  let total = 0;
  let p = offset;
  const limit = Math.min(count, MAX_ENTRIES);

  for (let n = 0; n < limit; n++) {
    if (view.getUint32(p, true) !== 0x02014b50) {
      problems.push(`Daftar isi arsip rusak pada entri ${n + 1}.`);
      break;
    }
    const flags = view.getUint16(p + 8, true);
    const method = view.getUint16(p + 10, true);
    const crc = view.getUint32(p + 16, true);
    const compSize = view.getUint32(p + 20, true);
    const rawSize = view.getUint32(p + 24, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const localAt = view.getUint32(p + 42, true);
    const rawName = new Uint8Array(bytes.buffer, bytes.byteOffset + p + 46, nameLen);
    const mentah = flags & 0x0800 ? new TextDecoder('utf-8').decode(rawName) : new TextDecoder('windows-1252').decode(rawName);
    p += 46 + nameLen + extraLen + commentLen;

    if (mentah.endsWith('/') || mentah.endsWith('\\')) continue; // direktori
    if (localAt + 30 > bytes.length) { problems.push(`Header lokal entri "${mentah}" di luar berkas.`); continue; }
    if (view.getUint32(localAt, true) !== 0x04034b50) { problems.push(`Header lokal "${mentah}" tidak sah.`); continue; }
    const lName = view.getUint16(localAt + 26, true);
    const lExtra = view.getUint16(localAt + 28, true);
    const dataAt = localAt + 30 + lName + lExtra;
    if (dataAt + compSize > bytes.length) { problems.push(`Isi entri "${mentah}" terpotong.`); continue; }
    const packed = bytes.subarray(dataAt, dataAt + compSize);

    if (method !== 0 && method !== 8) {
      problems.push(`Entri "${mentah}" memakai kompresi metode ${method}; yang didukung: store (0) dan deflate (8).`);
      continue;
    }
    if (flags & 0x0001) {
      problems.push(`Entri "${mentah}" terenkripsi — tidak bisa dibuka tanpa sandi.`);
      continue;
    }
    if (total + rawSize > MAX_TOTAL) { problems.push(`Total isi arsip melewati batas aman ${Math.round(MAX_TOTAL / 1024 / 1024)} MB; sisanya dilewati.`); break; }

    let data: Uint8Array;
    try {
      data = method === 8 ? await inflateRaw(packed) : packed.slice();
    } catch {
      problems.push(`Isi "${mentah}" rusak — aliran deflate-nya tidak bisa dibaca sampai selesai.`);
      continue;
    }
    if (crc32(data) !== crc) problems.push(`CRC32 "${mentah}" tidak cocok — isi arsip rusak.`);
    total += data.length;
    entries.push({ name: zipPath(mentah), data });
  }

  return {
    entries,
    problems,
    note: `${entries.length} berkas · ${total} byte hasil`,
  };
}

/* ——— TAR: tulis dan baca ——— */

const oct = (n: number, len: number) => n.toString(8).padStart(len - 1, '0') + '\0';

/** Pembangun memakai bentuk entri yang sama dengan buildZip: { path, data }. */
export function buildTar(entries: ZipEntry[], when = new Date()): Uint8Array {
  const enc = new TextEncoder();
  const blocks: Uint8Array[] = [];
  for (const e of entries) {
    const full = zipPath(e.path);
    const head = new Uint8Array(512);
    const name = full.length <= 99 ? full : full.slice(full.lastIndexOf('/') + 1);
    head.set(enc.encode(name).subarray(0, 99), 0);
    head.set(enc.encode(oct(0o644, 8)), 100);
    head.set(enc.encode(oct(0, 8)), 108);
    head.set(enc.encode(oct(0, 8)), 116);
    head.set(enc.encode(oct(e.data.length, 12)), 124);
    head.set(enc.encode(oct(Math.floor(when.getTime() / 1000), 12)), 136);
    head.set(enc.encode(' '.repeat(8)), 148); // checksum sementara
    head[156] = 0x30; // '0' = berkas biasa
    head.set(enc.encode('ustar\0'), 257);
    head.set(enc.encode('00'), 263);
    let sum = 0;
    for (let i = 0; i < 512; i++) sum += head[i];
    head.set(enc.encode(sum.toString(8).padStart(6, '0') + '\0 '), 148);
    blocks.push(head);
    blocks.push(e.data);
    const pad = (512 - (e.data.length % 512)) % 512;
    if (pad) blocks.push(new Uint8Array(pad));
  }
  blocks.push(new Uint8Array(1024)); // penutup: dua blok nol
  const total = blocks.reduce((n, b) => n + b.length, 0);
  const out = new Uint8Array(total);
  let p = 0;
  for (const b of blocks) { out.set(b, p); p += b.length; }
  return out;
}

export function readTar(bytes: Uint8Array): UnpackResult {
  const problems: string[] = [];
  const entries: UnpackedEntry[] = [];
  const dec = new TextDecoder();
  let p = 0;
  let total = 0;
  while (p + 512 <= bytes.length) {
    const head = bytes.subarray(p, p + 512);
    if (head.every((b) => b === 0)) break;
    const name = dec.decode(head.subarray(0, 100)).split('\0')[0];
    const sizeRaw = dec.decode(head.subarray(124, 136)).split('\0')[0].trim();
    const size = parseInt(sizeRaw || '0', 8);
    const type = head[156];
    const magic = dec.decode(head.subarray(257, 263));
    if (!magic.startsWith('ustar')) problems.push(`Blok pada ${p} bukan header tar (ustar tidak ditemukan).`);
    p += 512;
    if (!Number.isFinite(size) || size < 0) { problems.push(`Ukuran entri "${name}" tidak sah.`); break; }
    if (type === 0x35 || name.endsWith('/')) continue; // direktori
    if (type !== 0x30 && type !== 0) continue; // symlink, dll. dilewati
    if (p + size > bytes.length) { problems.push(`Isi entri "${name}" terpotong.`); break; }
    if (total + size > MAX_TOTAL) { problems.push(`Total isi arsip melewati batas aman; sisanya dilewati.`); break; }
    if (name) {
      entries.push({ name: zipPath(name), data: bytes.slice(p, p + size) });
      total += size;
    }
    p += Math.ceil(size / 512) * 512;
    if (entries.length >= MAX_ENTRIES) { problems.push(`Hanya ${MAX_ENTRIES} entri pertama yang dibongkar.`); break; }
  }
  return { entries, problems, note: `${entries.length} berkas · ${total} byte hasil` };
}

/* ——— Kenali arsip dari isinya, bukan cuma dari namanya ——— */

export type ArchiveKind = 'zip' | 'gz' | 'tar';

export function sniffArchive(bytes: Uint8Array): ArchiveKind | null {
  if (bytes.length < 4) return null;
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return 'zip';
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) return 'gz';
  if (bytes.length > 262 && bytes[257] === 0x75 && bytes[258] === 0x73 && bytes[259] === 0x74 && bytes[260] === 0x61 && bytes[261] === 0x72) return 'tar';
  return null;
}

/** Satu titik masuk untuk membongkar: ZIP, .gz (termasuk .tar.gz), dan TAR. */
export async function unpack(bytes: Uint8Array, originalName = ''): Promise<UnpackResult> {
  const kind = sniffArchive(bytes);
  if (!kind) {
    const ext = (originalName.split('.').pop() || '').toLowerCase();
    return { entries: [], problems: [`Tidak dikenali sebagai arsip (temuan: ${ext || 'tanpa ekstensi'}). Yang didukung: .zip, .tar, .tar.gz, .gz.`], note: '' };
  }
  if (kind === 'zip') return readZip(bytes);
  if (kind === 'tar') return readTar(bytes);
  const raw = await gunzipBytes(bytes);
  const dalam = sniffArchive(raw);
  if (dalam === 'tar') return readTar(raw);
  const base = originalName.replace(/\.gz$/i, '') || 'isi.gz';
  return {
    entries: [{ name: base, data: raw }],
    problems: [],
    note: `${bytes.length} byte .gz → ${raw.length} byte`,
  };
}
