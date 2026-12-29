/**
 * File Forge — ubah format, kompres, dan bongkar arsip di sisi klien (tanpa server, tanpa API key).
 * Semua jalur dibuat dari kemampuan yang benar-benar ada di browser/pdf-lib:
 *  - gambar: decode → canvas → encode (PNG/JPEG/WebP + resize + kualitas) dan PDF cetak foto
 *  - teks: Markdown ↔ HTML, Markdown/HTML/TXT → PDF (pdf-lib), basis64
 *  - data: JSON ↔ CSV, CSV → JSON
 *  - subtitle: SRT ↔ WebVTT
 *  - audio: decoder peramban → WAV PCM 16-bit
 *  - pdf sumber: teks diambil dari content stream (FlateDecode/ASCII85 + CMap /ToUnicode) — tanpa engine render
 *  - semua berkas: Zip (deflate) / Gzip, dan membongkar .zip .tar .tar.gz .gz
 */
import { buildZip, gzipBytes, sniffArchive, unpack } from './file-zip';
import {
  barisKeXlsx,
  kantorKeBaris,
  kantorKeTeks,
  sheetsKeXlsx,
  teksKeDocx,
} from './office-doc';
import { pdfToText } from './pdf-text';
import type { DeckIn, SlideIn } from './doc-export';

export type ForgeKind =
  | 'image'
  | 'markdown'
  | 'html'
  | 'text'
  | 'json'
  | 'csv'
  | 'srt'
  | 'vtt'
  | 'audio'
  | 'pdf'
  | 'word'
  | 'rtf'
  | 'sheet'
  | 'slides'
  | 'archive'
  | 'unknown';

export type TargetId =
  | 'png'
  | 'jpeg'
  | 'webp'
  | 'resize'
  | 'html'
  | 'md'
  | 'txt'
  | 'pdf'
  | 'docx'
  | 'pptx'
  | 'pdftxt'
  | 'wav'
  | 'csv'
  | 'json'
  | 'xlsx'
  | 'xlsx-all'
  | 'trim'
  | 'srt'
  | 'vtt'
  | 'base64'
  | 'dataurl'
  | 'zip'
  | 'gz'
  | 'extract';

/** Kelompok target supaya daftar konversi terbaca sebagai kategori, bukan deretan tombol. */
export type Grup = 'dokumen' | 'data' | 'gambar' | 'audio' | 'teks' | 'subtitle' | 'arsip' | 'kompres' | 'sisip';

export const GRUP_LABEL: Record<Grup, string> = {
  dokumen: 'Dokumen',
  data: 'Data & tabel',
  gambar: 'Gambar',
  audio: 'Audio',
  teks: 'Teks & web',
  subtitle: 'Subtitle',
  arsip: 'Arsip',
  kompres: 'Kompresi',
  sisip: 'Sisipan',
};

export interface TargetDef {
  id: TargetId;
  label: string;
  ext: string;
  mime: string;
  grup: Grup;
}

const DOKUMEN: TargetDef[] = [
  { id: 'pdf', label: 'PDF siap cetak', ext: 'pdf', mime: 'application/pdf', grup: 'dokumen' },
  {
    id: 'docx',
    label: 'Word (DOCX)',
    ext: 'docx',
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    grup: 'dokumen',
  },
];

/** Jalur kompresi berlaku untuk semua tipe berkas: tidak ada format yang tidak bisa dipadatkan. */
const KOMPRES: TargetDef[] = [
  { id: 'zip', label: 'Zip (deflate)', ext: 'zip', mime: 'application/zip', grup: 'kompres' },
  { id: 'gz', label: 'Gzip', ext: 'gz', mime: 'application/gzip', grup: 'kompres' },
];

const BONGKAR: TargetDef = { id: 'extract', label: 'Bongkar isi', ext: '', mime: '', grup: 'arsip' };
const BASIS64: TargetDef = { id: 'base64', label: 'Basis64', ext: 'b64.txt', mime: 'text/plain', grup: 'sisip' };

const LEMBAR: TargetDef = {
  id: 'xlsx',
  label: 'Excel (XLSX)',
  ext: 'xlsx',
  mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  grup: 'data',
};

const SLIDE: TargetDef = {
  id: 'pptx',
  label: 'PowerPoint (PPTX)',
  ext: 'pptx',
  mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  grup: 'dokumen',
};

const TXT: TargetDef = { id: 'txt', label: 'Teks polos', ext: 'txt', mime: 'text/plain', grup: 'teks' };
const MD: TargetDef = { id: 'md', label: 'Markdown', ext: 'md', mime: 'text/markdown', grup: 'teks' };

export const TARGETS: Record<ForgeKind, TargetDef[]> = {
  image: [
    { id: 'png', label: 'PNG (lossless)', ext: 'png', mime: 'image/png', grup: 'gambar' },
    { id: 'jpeg', label: 'JPEG (kecil)', ext: 'jpg', mime: 'image/jpeg', grup: 'gambar' },
    { id: 'webp', label: 'WebP (modern)', ext: 'webp', mime: 'image/webp', grup: 'gambar' },
    { id: 'resize', label: 'PNG ±1200px (hemat)', ext: '1200.png', mime: 'image/png', grup: 'gambar' },
    DOKUMEN[0],
    { id: 'dataurl', label: 'Data URL (CSS/HTML)', ext: 'txt', mime: 'text/plain', grup: 'sisip' },
    ...KOMPRES,
  ],
  markdown: [DOKUMEN[0], DOKUMEN[1], SLIDE, { id: 'html', label: 'HTML mandiri', ext: 'html', mime: 'text/html', grup: 'teks' }, TXT, LEMBAR, ...KOMPRES],
  html: [MD, TXT, DOKUMEN[0], DOKUMEN[1], SLIDE, LEMBAR, ...KOMPRES],
  text: [DOKUMEN[0], DOKUMEN[1], SLIDE, LEMBAR, MD, BASIS64, ...KOMPRES],
  json: [
    { id: 'csv', label: 'CSV (baris pertama = header)', ext: 'csv', mime: 'text/csv', grup: 'data' },
    LEMBAR,
    { id: 'txt', label: 'Teks terformat', ext: 'txt', mime: 'text/plain', grup: 'teks' },
    DOKUMEN[0],
    DOKUMEN[1],
    ...KOMPRES,
  ],
  csv: [{ id: 'json', label: 'JSON array', ext: 'json', mime: 'application/json', grup: 'data' }, LEMBAR, { id: 'md', label: 'Tabel Markdown', ext: 'md', mime: 'text/markdown', grup: 'data' }, DOKUMEN[0], DOKUMEN[1], ...KOMPRES],
  srt: [
    { id: 'vtt', label: 'WebVTT', ext: 'vtt', mime: 'text/vtt', grup: 'subtitle' },
    { id: 'txt', label: 'Teks transkrip', ext: 'txt', mime: 'text/plain', grup: 'subtitle' },
    DOKUMEN[1],
    ...KOMPRES,
  ],
  vtt: [
    { id: 'srt', label: 'SRT', ext: 'srt', mime: 'application/x-subrip', grup: 'subtitle' },
    { id: 'txt', label: 'Teks transkrip', ext: 'txt', mime: 'text/plain', grup: 'subtitle' },
    DOKUMEN[1],
    ...KOMPRES,
  ],
  audio: [
    { id: 'wav', label: 'WAV (PCM siap edit)', ext: 'wav', mime: 'audio/wav', grup: 'audio' },
    { id: 'trim', label: 'Potong audio → WAV', ext: 'wav', mime: 'audio/wav', grup: 'audio' },
    BASIS64,
    ...KOMPRES,
  ],
  pdf: [{ id: 'pdftxt', label: 'Ekstrak teks', ext: 'txt', mime: 'text/plain', grup: 'dokumen' }, { id: 'md', label: 'Markdown dari teks', ext: 'md', mime: 'text/markdown', grup: 'dokumen' }, DOKUMEN[1], ...KOMPRES],
  word: [TXT, MD, DOKUMEN[0], DOKUMEN[1], SLIDE, BONGKAR, ...KOMPRES],
  rtf: [TXT, MD, DOKUMEN[1], DOKUMEN[0], ...KOMPRES],
  sheet: [
    { id: 'csv', label: 'CSV (lembar pertama)', ext: 'csv', mime: 'text/csv', grup: 'data' },
    { id: 'json', label: 'JSON (header = kunci)', ext: 'json', mime: 'application/json', grup: 'data' },
    { id: 'xlsx', label: 'Excel bersih (XLSX)', ext: 'xlsx', mime: LEMBAR.mime, grup: 'data' },
    { id: 'xlsx-all', label: 'Excel semua lembar (XLSX)', ext: 'xlsx', mime: LEMBAR.mime, grup: 'data' },
    { id: 'md', label: 'Tabel Markdown', ext: 'md', mime: 'text/markdown', grup: 'data' },
    { id: 'txt', label: 'Teks (tab antar kolom)', ext: 'txt', mime: 'text/plain', grup: 'teks' },
    DOKUMEN[1],
    BONGKAR,
    ...KOMPRES,
  ],
  slides: [
    TXT,
    { id: 'md', label: 'Markdown (## = slide)', ext: 'md', mime: 'text/markdown', grup: 'teks' },
    { id: 'pptx', label: 'Bangun ulang PPTX', ext: 'pptx', mime: SLIDE.mime, grup: 'dokumen' },
    DOKUMEN[1],
    BONGKAR,
    ...KOMPRES,
  ],
  archive: [BONGKAR, ...KOMPRES],
  unknown: [BASIS64, ...KOMPRES],
};

export const EXT_KIND: Record<string, ForgeKind> = {
  png: 'image', jpg: 'image', jpeg: 'image', webp: 'image', gif: 'image', bmp: 'image', avif: 'image',
  md: 'markdown', markdown: 'markdown',
  html: 'html', htm: 'html',
  txt: 'text', log: 'text',
  json: 'json',
  csv: 'csv', tsv: 'csv',
  srt: 'srt',
  vtt: 'vtt',
  mp3: 'audio', wav: 'audio', m4a: 'audio', ogg: 'audio', opus: 'audio', aac: 'audio', webm: 'audio',
  pdf: 'pdf',
  zip: 'archive', gz: 'archive', tar: 'archive', tgz: 'archive',
  docx: 'word', odt: 'word', doc: 'word',
  rtf: 'rtf',
  xlsx: 'sheet', ods: 'sheet', xls: 'sheet',
  pptx: 'slides', odp: 'slides', ppt: 'slides',
};

export function detectKind(file: File): ForgeKind {
  const ekst = (file.name.split('.').pop() || '').toLowerCase();
  if (EXT_KIND[ekst]) return EXT_KIND[ekst];
  const t = String(file.type || '').toLowerCase();
  if (t.startsWith('image/')) return 'image';
  if (t.startsWith('audio/')) return 'audio';
  if (t === 'application/pdf') return 'pdf';
  if (t === 'application/json') return 'json';
  if (t === 'text/csv') return 'csv';
  if (t === 'text/html') return 'html';
  if (/\/rtf/.test(t)) return 'rtf';
  if (/wordprocessingml|opendocument\.text/.test(t)) return 'word';
  if (/spreadsheetml|opendocument\.spreadsheet/.test(t)) return 'sheet';
  if (/presentationml|opendocument\.presentation/.test(t)) return 'slides';
  if (t.startsWith('text/')) return 'text';
  return 'unknown';
}

export interface ForgeResult {
  name: string;
  blob: Blob;
  note: string;
}

const readText = (f: File) => f.text();
const ext = (name: string) => (name.includes('.') ? name.slice(0, name.lastIndexOf('.')) : name);

/** Encode gambar lewat canvas — tidak memakai library tambahan. */
async function convertImage(file: File, target: TargetDef, maxWidth?: number, quality = 0.9): Promise<ForgeResult> {
  const bmp = await createImageBitmap(file);
  const scale = maxWidth && bmp.width > maxWidth ? maxWidth / bmp.width : 1;
  const w = Math.max(1, Math.round(bmp.width * scale));
  const h = Math.max(1, Math.round(bmp.height * scale));
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d');
  if (!ctx) throw new Error('Canvas tidak tersedia di peramban ini.');
  if (target.id === 'jpeg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
  }
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close?.();
  const mime = target.id === 'dataurl' ? 'image/png' : target.mime;
  const blob = await new Promise<Blob | null>((res) => cv.toBlob((b) => res(b), mime, mime === 'image/png' ? undefined : quality));
  if (!blob) throw new Error(`Peramban tidak bisa mengekspor ${mime} — coba format lain.`);
  const note = `${bmp.width}×${bmp.height} → ${w}×${h} · ${mime}${mime === 'image/png' ? '' : ` · kualitas ${Math.round(quality * 100)}%`}`;
  if (target.id === 'dataurl') {
    const dataUrl = await new Promise<string>((res) => {
      const fr = new FileReader();
      fr.onload = () => res(String(fr.result));
      fr.readAsDataURL(blob);
    });
    return { name: `${ext(file.name)}-dataurl.txt`, blob: new Blob([dataUrl], { type: 'text/plain' }), note: `Data URL ${w}×${h}, ${dataUrl.length} karakter` };
  }
  return { name: `${ext(file.name)}.${target.ext}`, blob, note };
}

/** Gambar apa pun → byte PNG/JPEG lewat canvas (dipakai juga untuk cetak foto ke PDF). */
async function rasterToBytes(file: File, mime: 'image/png' | 'image/jpeg', maxWidth?: number, quality = 0.92) {
  const bmp = await createImageBitmap(file);
  const scale = maxWidth && bmp.width > maxWidth ? maxWidth / bmp.width : 1;
  const w = Math.max(1, Math.round(bmp.width * scale));
  const h = Math.max(1, Math.round(bmp.height * scale));
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d');
  if (!ctx) throw new Error('Canvas tidak tersedia di peramban ini.');
  if (mime === 'image/jpeg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
  }
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close?.();
  const blob = await new Promise<Blob | null>((res) => cv.toBlob((b) => res(b), mime, mime === 'image/png' ? undefined : quality));
  if (!blob) throw new Error(`Peramban tidak bisa mengekspor ${mime} — coba format lain.`);
  return { bytes: new Uint8Array(await blob.arrayBuffer()), w, h };
}

/** Foto → satu halaman A4 dengan gambar di tengah (pdf-lib, tanpa server). */
async function imageToPdf(file: File, opts: ForgeOpts): Promise<ForgeResult> {
  const jpg = (file.type || '').includes('jpeg') || (file.type || '').includes('jpg');
  const { bytes, w, h } = await rasterToBytes(file, jpg ? 'image/jpeg' : 'image/png', opts.maxWidth || 1600, opts.quality || 0.9);
  const { PDFDocument } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  const img = jpg ? await doc.embedJpg(bytes) : await doc.embedPng(bytes);
  const page = doc.addPage([595.28, 841.89]);
  const muat = Math.min((595.28 - 56) / img.width, (841.89 - 56) / img.height);
  const skala = Math.min(muat, 1);
  const w2 = img.width * skala;
  const h2 = img.height * skala;
  page.drawImage(img, { x: (595.28 - w2) / 2, y: (841.89 - h2) / 2, width: w2, height: h2 });
  const out = await doc.save();
  return {
    name: `${ext(file.name)}.pdf`,
    blob: new Blob([out as unknown as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }),
    note: `${w}×${h} px di tengah A4 · ${jpg ? 'JPEG' : 'PNG'} lewat pdf-lib`,
  };
}

/** Bentuk yang dibutuhkan penulis WAV: cukup kanal + laju sampel, jadi potongan bisa ditulis tanpa AudioBuffer utuh. */
interface SumberWav {
  numberOfChannels: number;
  sampleRate: number;
  length: number;
  getChannelData(i: number): Float32Array;
}

/** AudioBuffer → WAV PCM 16-bit (header RIFF + interleave kanal). */
function wavBytes(buf: SumberWav): Uint8Array {
  const nch = buf.numberOfChannels;
  const sr = buf.sampleRate;
  const frames = buf.length;
  const dataSize = nch * frames * 2;
  const dv = new DataView(new ArrayBuffer(44 + dataSize));
  const tag = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i));
  };
  tag(0, 'RIFF');
  dv.setUint32(4, 36 + dataSize, true);
  tag(8, 'WAVE');
  tag(12, 'fmt ');
  dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true);
  dv.setUint16(22, nch, true);
  dv.setUint32(24, sr, true);
  dv.setUint32(28, sr * nch * 2, true);
  dv.setUint16(32, nch * 2, true);
  dv.setUint16(34, 16, true);
  tag(36, 'data');
  dv.setUint32(40, dataSize, true);
  const kanal: Float32Array[] = [];
  for (let ch = 0; ch < nch; ch++) kanal.push(buf.getChannelData(ch));
  let o = 44;
  for (let i = 0; i < frames; i++) {
    for (let ch = 0; ch < nch; ch++) {
      const x = Math.max(-1, Math.min(1, kanal[ch][i]));
      dv.setInt16(o, x < 0 ? x * 0x8000 : x * 0x7fff, true);
      o += 2;
    }
  }
  return new Uint8Array(dv.buffer);
}

/** MP3/OGG/M4A/WAV → WAV PCM memakai decoder bawaan peramban (OfflineAudioContext, tanpa perangkat audio). */
async function dekodeAudio(file: File): Promise<AudioBuffer> {
  const Ctor = window.OfflineAudioContext || (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  if (!Ctor) throw new Error('Peramban ini tidak punya decoder audio.');
  const decoder = new Ctor(1, 1, 44100);
  try {
    return await decoder.decodeAudioData(await file.arrayBuffer());
  } catch {
    throw new Error('Peramban tidak bisa mendekode berkas audio ini — codec-nya mungkin tidak didukung (misalnya ALAC atau M4A ber-DRM).');
  }
}

async function toWav(file: File): Promise<ForgeResult> {
  const audio = await dekodeAudio(file);
  const wav = wavBytes(audio);
  const detik = Math.round(audio.duration * 10) / 10;
  return {
    name: `${ext(file.name)}.wav`,
    blob: new Blob([wav as unknown as BlobPart], { type: 'audio/wav' }),
    note: `${detik} detik · ${audio.numberOfChannels} kanal · ${audio.sampleRate} Hz → PCM 16-bit (${(wav.length / 1024 / 1024).toFixed(1)} MB)`,
  };
}

export interface AudioInfo {
  detik: number;
  kanal: number;
  hz: number;
  byte: number;
  /** Amplitudo puncak 0–1; 1 berarti ada bagian yang menyentuh batas (potensi pecah). */
  puncak: number;
  /** Tingkat suara rata-rata 0–1. */
  rata: number;
  /** Detik sebelum suara pertama di atas ambang senyap. */
  senyapAwal: number;
}

/** Baca property audio tanpa menuliskan berkas: durasi, kanal, laju sampel, puncak, dan hening di awal. */
export async function audioInfo(file: File): Promise<AudioInfo> {
  const buf = await dekodeAudio(file);
  let puncak = 0;
  let jumlah = 0;
  let n = 0;
  let senyap = 0;
  const ambang = 0.004;
  for (let ch = 0; ch < buf.numberOfChannels; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < d.length; i++) {
      const x = Math.abs(d[i]);
      if (x > puncak) puncak = x;
      jumlah += x * x;
      n++;
    }
  }
  const pertama = buf.getChannelData(0);
  const batas = Math.min(pertama.length, Math.floor(buf.sampleRate * buf.duration));
  while (senyap < batas && Math.abs(pertama[senyap]) < ambang) senyap++;
  return {
    detik: Math.round(buf.duration * 100) / 100,
    kanal: buf.numberOfChannels,
    hz: buf.sampleRate,
    byte: file.size,
    puncak: Math.round(puncak * 1000) / 1000,
    rata: n ? Math.round(Math.sqrt(jumlah / n) * 1000) / 1000 : 0,
    senyapAwal: Math.round((senyap / buf.sampleRate) * 100) / 100,
  };
}

/** Potong audio pada rentang detik → WAV PCM. Sisi yang melewati akhir berkas dipotong, bukan error. */
export async function potongAudio(file: File, mulai: number, akhir: number): Promise<ForgeResult> {
  const buf = await dekodeAudio(file);
  const a = Math.max(0, Math.min(Number(mulai) || 0, Math.max(0, buf.duration - 0.05)));
  const b = Math.max(a + 0.05, Math.min(Number(akhir) || buf.duration, buf.duration));
  const sr = buf.sampleRate;
  const mulaiSampel = Math.floor(a * sr);
  const jumlah = Math.max(1, Math.min(buf.length - mulaiSampel, Math.ceil((b - a) * sr)));
  const kanal: Float32Array[] = [];
  for (let ch = 0; ch < buf.numberOfChannels; ch++) {
    const sumber = buf.getChannelData(ch);
    const out = new Float32Array(jumlah);
    out.set(sumber.subarray(mulaiSampel, mulaiSampel + jumlah));
    kanal.push(out);
  }
  const wav = wavBytes({ numberOfChannels: buf.numberOfChannels, sampleRate: sr, length: jumlah, getChannelData: (i: number) => kanal[i] });
  return {
    name: `${ext(file.name)}-${a.toFixed(1)}s-${b.toFixed(1)}s.wav`,
    blob: new Blob([wav as unknown as BlobPart], { type: 'audio/wav' }),
    note: `diambil ${Math.round((b - a) * 10) / 10} dtk dari ${a.toFixed(1)}–${b.toFixed(1)} dtk (berkas asal ${Math.round(buf.duration * 10) / 10} dtk) · WAV ${(wav.length / 1024 / 1024).toFixed(1)} MB`,
  };
}

// ——— Markdown: konverter minimal dua arah (cukup untuk dokumen kerja, bukan CommonMark penuh) ———
function escHtml(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function markdownToHtml(md: string, title = 'Dokumen'): string {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  let inCode = false;
  let list: 'ul' | 'ol' | null = null;
  const closeList = () => {
    if (list) {
      out.push(`</${list}>`);
      list = null;
    }
  };
  const inline = (s: string) =>
    escHtml(s)
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>')
      .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2">$1</a>');
  const cells = (line: string) =>
    line
      .trim()
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((c) => c.trim());

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*```/.test(line)) {
      if (inCode) {
        out.push('</code></pre>');
        inCode = false;
      } else {
        closeList();
        out.push('<pre><code>');
        inCode = true;
      }
      continue;
    }
    if (inCode) {
      out.push(escHtml(line));
      continue;
    }
    // Tabel pipe: baris header + baris pemisah |-|--|
    if (/^\s*\|.*\|\s*$/.test(line) && /^\s*\|?[-: |]+\|?\s*$/.test(lines[i + 1] || '')) {
      closeList();
      const head = cells(line);
      out.push(`<table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>`);
      i += 2;
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) {
        out.push(`<tr>${cells(lines[i]).map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`);
        i++;
      }
      i--;
      out.push('</tbody></table>');
      continue;
    }
    const h = line.match(/^(#{1,6})\s+(.*)$/);
    if (h) {
      closeList();
      out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`);
      continue;
    }
    if (/^\s*([-*+])\s+/.test(line)) {
      if (list !== 'ul') {
        closeList();
        out.push('<ul>');
        list = 'ul';
      }
      out.push(`<li>${inline(line.replace(/^\s*[-*+]\s+/, ''))}</li>`);
      continue;
    }
    if (/^\s*\d+\.\s+/.test(line)) {
      if (list !== 'ol') {
        closeList();
        out.push('<ol>');
        list = 'ol';
      }
      out.push(`<li>${inline(line.replace(/^\s*\d+\.\s+/, ''))}</li>`);
      continue;
    }
    if (/^\s*>\s?/.test(line)) {
      closeList();
      out.push(`<blockquote>${inline(line.replace(/^\s*>\s?/, ''))}</blockquote>`);
      continue;
    }
    closeList();
    if (!line.trim()) continue;
    out.push(`<p>${inline(line)}</p>`);
  }
  closeList();
  if (inCode) out.push('</code></pre>');
  const body = out.join('\n');
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>${escHtml(title)}</title>
<style>body{font-family:system-ui,-apple-system,Segoe UI,sans-serif;max-width:760px;margin:40px auto;padding:0 20px;line-height:1.65;color:#0f172a}
h1{font-size:1.9rem;border-bottom:2px solid #e2e8f0;padding-bottom:.3rem}h2{font-size:1.35rem;margin-top:1.8rem;color:#0f172a}
code{background:#f1f5f9;padding:.1rem .3rem;border-radius:4px}pre{background:#0b1120;color:#e2e8f0;padding:14px;border-radius:10px;overflow:auto}
blockquote{border-left:3px solid #0ea5e9;margin:.6rem 0;padding:.2rem .8rem;color:#475569}
table{border-collapse:collapse;width:100%}td,th{border:1px solid #e2e8f0;padding:6px 8px;font-size:.92rem}
@media print{body{margin:0}}</style></head><body>\n${body}\n</body></html>`;
}

export function htmlToMarkdown(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('script,style,noscript').forEach((n) => n.remove());
  const walk = (node: Node): string => {
    if (node.nodeType === 3) return String(node.nodeValue || '');
    if (node.nodeType !== 1) return '';
    const el = node as Element;
    const kids = Array.from(el.childNodes).map(walk).join('');
    switch (el.tagName.toLowerCase()) {
      case 'h1': return `\n# ${kids.trim()}\n\n`;
      case 'h2': return `\n## ${kids.trim()}\n\n`;
      case 'h3': return `\n### ${kids.trim()}\n\n`;
      case 'h4': case 'h5': case 'h6': return `\n#### ${kids.trim()}\n\n`;
      case 'p': case 'div': case 'section': case 'article': return `\n${kids.trim()}\n\n`;
      case 'br': return '\n';
      case 'li': return `- ${kids.trim()}\n`;
      case 'ul': case 'ol': return `\n${kids}\n`;
      case 'strong': case 'b': return `**${kids.trim()}**`;
      case 'em': case 'i': return `*${kids.trim()}*`;
      case 'code': return el.closest('pre') ? kids : `\`${kids.trim()}\``;
      case 'pre': return `\n\`\`\`\n${el.textContent || ''}\n\`\`\`\n`;
      case 'a': {
        const href = el.getAttribute('href') || '';
        return href.startsWith('http') ? `[${kids.trim()}](${href})` : kids;
      }
      case 'table': return `\n${kids}\n`;
      case 'tr': return `${kids.split('</td>').filter(Boolean).map((c) => c.trim()).join(' | ')}\n`;
      case 'td': case 'th': return `${kids.trim()} | `;
      default: return kids;
    }
  };
  return (doc.body ? walk(doc.body) : html)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function htmlToPlainText(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('script,style,noscript').forEach((n) => n.remove());
  return (doc.body?.innerText || doc.body?.textContent || '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * Markdown/HTML/TXT → bagian laporan (heading + paragraf) untuk mesin PDF pdf-lib.
 */
export function toReportSections(text: string, format: 'markdown' | 'html' | 'plain'): { heading: string; body: string }[] {
  const md = format === 'html' ? htmlToMarkdown(text) : format === 'markdown' ? text : htmlToPlainText(text);
  const blocks = md.replace(/\r\n/g, '\n').split(/\n{2,}/);
  const sections: { heading: string; body: string }[] = [];
  let current: { heading: string; body: string } | null = null;
  for (const b of blocks) {
    const chunk = b.trim();
    if (!chunk) continue;
    const h = chunk.match(/^#{1,6}\s+(.*)$/m);
    if (h) {
      if (current) sections.push(current);
      const rest = chunk.replace(/^#{1,6}\s+.*$/m, '').replace(/^#+\s+/gm, '').trim();
      current = { heading: h[1].replace(/[*`]/g, '').trim(), body: stripMd(rest) };
    } else {
      const body = stripMd(chunk);
      if (current) current.body = `${current.body}\n\n${body}`.trim();
      else current = { heading: 'Bagian', body };
    }
  }
  if (current) sections.push(current);
  if (!sections.length) return [{ heading: 'Dokumen', body: 'Berkas tidak berisi teks yang bisa dibaca.' }];
  return sections;
}

function stripMd(s: string) {
  return s
    .replace(/```[\s\S]*?```/g, (c) => c.replace(/```/g, ''))
    .replace(/^[|\-= ]{3,}$/g, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)')
    .replace(/^\s*[-*+]\s+/gm, '• ')
    .replace(/^\s*\d+\.\s+/gm, (m) => m.trim())
    .replace(/\n{3,}/g, '\n\n')
    .split('\n')
    .filter((b) => !/^\s*\|[\s:|-]+\|\s*$/.test(b)) // garis pemisah tabel tidak ikut tercetak
    .map((b) =>
      /^\s*\|.*\|\s*$/.test(b)
        ? b
            .trim()
            .replace(/^\|/, '')
            .replace(/\|$/, '')
            .split('|')
            .map((c) => c.trim())
            .filter((c) => c !== '')
            .join('  ·  ')
        : b,
    )
    .join('\n')
    .trim();
}

// ——— CSV / JSON ———

export function parseCsv(text: string, delim?: string, keepEmptyRows = false): string[][] {
  const src = text.replace(/\r\n/g, '\n');
  const sep = delim || (src.includes('\t') && !src.includes(',') ? '\t' : ',');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
      continue;
    }
    if (c === '"') {
      quoted = true;
      continue;
    }
    if (c === sep) {
      row.push(cell);
      cell = '';
      continue;
    }
    if (c === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      continue;
    }
    cell += c;
  }
  row.push(cell);
  rows.push(row);
  return keepEmptyRows ? rows : rows.filter((r) => r.some((v) => v.trim() !== ''));
}

export function csvToRows(text: string): Record<string, string>[] {
  const rows = parseCsv(text);
  if (rows.length < 2) return [];
  const head = rows[0].map((h) => h.trim() || 'kolom');
  return rows.slice(1).map((r) => {
    const o: Record<string, string> = {};
    head.forEach((h, i) => (o[h] = (r[i] ?? '').trim()));
    return o;
  });
}

export function rowsToCsv(rows: Record<string, unknown>[]): string {
  const keys = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
  const q = (v: unknown) => {
    const s = v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [keys.join(','), ...rows.map((r) => keys.map((k) => q(r[k])).join(','))].join('\n');
}

/** Matriks baris×kolom (hasil baca lembar kerja) → CSV, dengan tanda kutip bila perlu. */
export function matrixToCsv(rows: string[][], delimiter = ','): string {
  const q = (v: string) => (v.includes(delimiter) || /["\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return rows.map((r) => r.map((v) => q(String(v == null ? '' : v))).join(delimiter)).join('\n');
}

/**
 * Teks/Markdown → deck PPTX: heading (## atau "===== Slide n =====") jadi judul slide,
 * baris daftar jadi butir. Dipakai untuk bangun ulang slide dan menjadikan dokumen apa pun presentasi.
 */
export function textToDeck(src: string, fallbackTitle: string): DeckIn {
  const bersih = (s: string) =>
    s
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .trim();
  let title = fallbackTitle;
  const bagian: { judul: string; isi: string[] }[] = [];
  let cur: { judul: string; isi: string[] } | null = null;
  for (const raw of src.replace(/\r\n/g, '\n').split('\n')) {
    const t = raw.trim();
    if (!t) continue;
    const h = t.match(/^(#{1,6})\s+(.*)$/);
    const pemisah = /^(?:={2,}.*|[-_]{3,})$/.test(t);
    if (!h && !pemisah) {
      let b: { judul: string; isi: string[] } | null = cur;
      if (!b) {
        b = { judul: title, isi: [] };
        bagian.push(b);
        cur = b;
      }
      const mentah = t.replace(/^(?:[-*+•]|\d+[.)])\s+/, '');
      let isi = bersih(mentah);
      if (/^\|.*\|$/.test(mentah)) {
        // Baris tabel Markdown diringkas jadi satu butir "kolom · kolom", baris pemisah dibuang.
        const sel = mentah.replace(/^\|/, '').replace(/\|$/, '').split('|').map((x) => x.trim());
        if (sel.every((x) => /^:?-{2,}:?$/.test(x))) continue;
        isi = sel.filter(Boolean).join(' · ');
      }
      if (isi) b.isi.push(isi.slice(0, 300));
      continue;
    }
    const judul = h
      ? bersih(h[2])
      : bersih(t.replace(/[=_-]+/g, ' ')) || `Slide ${bagian.length + 1}`;
    if (h && h[1].length === 1 && !bagian.length) {
      if (judul) title = judul;
      continue;
    }
    cur = { judul: judul || `Slide ${bagian.length + 1}`, isi: [] };
    bagian.push(cur);
  }
  const slides: SlideIn[] = bagian.slice(0, 120).map((b) => ({
    title: (b.judul || 'Slide').slice(0, 140),
    bullets: b.isi.slice(0, 12),
  }));
  if (!slides.length) slides.push({ title, bullets: [] });
  return { title: title.slice(0, 140) || fallbackTitle, slides };
}

/* ——— penulis bersama: teks/Markdown → Word, PDF, PowerPoint ——— */

async function jadiDocx(teks: string, nama: string, dari: string): Promise<ForgeResult> {
  const d = await teksKeDocx(teks, nama);
  return {
    name: `${nama}.docx`,
    blob: blobOf(d.bytes, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'),
    note: `${dari} → ${d.paragraf} paragraf Word (heading, daftar, tebal/miring dipertahankan)`,
  };
}

async function jadiPdf(teksMd: string, nama: string, dari: string): Promise<ForgeResult> {
  const sections = toReportSections(teksMd, 'markdown');
  const { exportPdfLibBytes } = await import('./doc-export');
  const out = await exportPdfLibBytes({ title: nama.slice(0, 60) || 'Dokumen', sections });
  return {
    name: `${nama}.pdf`,
    blob: new Blob([out as unknown as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }),
    note: `${dari} → ${sections.length} bagian A4`,
  };
}

async function jadiPptx(teks: string, nama: string, dari: string): Promise<ForgeResult> {
  const { pptxBytes } = await import('./doc-export');
  const deck = textToDeck(teks, nama);
  const blob = await pptxBytes(deck);
  return { name: `${nama}.pptx`, blob, note: `${dari} → ${deck.slides.length} slide, judul "${deck.title}"` };
}

/** Isi berkas teks → Markdown, supaya struktur heading/daftar tidak hilang saat ditulis ulang. */
function keMarkdown(src: string, kind: ForgeKind): string {
  if (kind === 'html') return htmlToMarkdown(src);
  if (kind === 'csv') return rowsToMarkdownTable(csvToRows(src));
  if (kind === 'json') return jsonKeMarkdown(src);
  if (kind === 'srt' || kind === 'vtt') return cuesToTranscript(parseCues(src));
  return src;
}

function jsonKeMarkdown(src: string): string {
  const data = JSON.parse(src);
  if (Array.isArray(data) && data.length && typeof data[0] === 'object' && data[0] !== null && !Array.isArray(data[0])) {
    return `## Data\n\n${rowsToMarkdownTable(data as Record<string, unknown>[])}`;
  }
  return `Struktur JSON\n\n\`\`\`\n${JSON.stringify(data, null, 2)}\n\`\`\``;
}

/** Isi berkas teks → matriks baris×kolom; null kalau tidak ada tabel yang bisa dibaca. */
export function teksKeMatriks(src: string, kind: ForgeKind): string[][] | null {
  if (kind === 'csv') return parseCsv(src);
  if (kind === 'json') {
    const data = JSON.parse(src);
    const rows: unknown[] = Array.isArray(data) ? data : [data];
    const objek = rows.filter((r) => r && typeof r === 'object' && !Array.isArray(r)) as Record<string, unknown>[];
    if (!objek.length) return null;
    const keys = Array.from(new Set(objek.flatMap((o) => Object.keys(o))));
    return [
      keys,
      ...objek.map((o) =>
        keys.map((k) => {
          const v = o[k];
          return v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
        }),
      ),
    ];
  }
  const sel = (t: string) =>
    t
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((c) => c.trim());
  const pemisah = (r: string[]) => r.length > 0 && r.every((c) => /^:?-{2,}:?$/.test(c));
  const tabel: string[][] = [];
  for (const raw of src.replace(/\r\n/g, '\n').split('\n')) {
    const t = raw.trim();
    if (/^\|.*\|$/.test(t)) {
      const baris = sel(t);
      if (!pemisah(baris)) tabel.push(baris);
    } else if (tabel.length) break;
  }
  return tabel.length > 1 ? tabel : null;
}

export function rowsToMarkdownTable(rows: Record<string, unknown>[]): string {
  const keys = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
  if (!keys.length) return '_Tidak ada kolom yang bisa dibaca._';
  const line = (vals: string[]) => `| ${vals.join(' | ')} |`;
  return [
    line(keys),
    line(keys.map(() => '---')),
    ...rows.map((r) => line(keys.map((k) => String(r[k] ?? '').replace(/\|/g, '/')))),
  ].join('\n');
}

// ——— Subtitle ———

const toStamp = (sec: number, comma: boolean) => {
  const ms = Math.round((sec % 1) * 1000);
  const t = Math.floor(sec);
  const p = (n: number, l = 2) => String(n).padStart(l, '0');
  return `${p(Math.floor(t / 3600))}:${p(Math.floor((t % 3600) / 60))}:${p(t % 60)}${comma ? ',' : '.'}${p(ms, 3)}`;
};
const fromStamp = (s: string) => {
  const m = s.trim().match(/(\d+):(\d+):(\d+)[,.](\d+)/);
  if (!m) return 0;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4]) / 1000;
};

export interface Cue {
  start: number;
  end: number;
  text: string;
}

export function parseCues(text: string): Cue[] {
  const blocks = text.replace(/\r\n/g, '\n').split(/\n{2,}/);
  const cues: Cue[] = [];
  for (const b of blocks) {
    const lines = b.split('\n').map((l) => l.trim()).filter(Boolean);
    if (!lines.length) continue;
    const idx = lines.findIndex((l) => /\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}\s*-->/.test(l));
    if (idx < 0) continue;
    const [a, z] = lines[idx].split('-->');
    cues.push({ start: fromStamp(a), end: fromStamp(z), text: lines.slice(idx + 1).join('\n') });
  }
  return cues;
}

export function cuesToSrt(cues: Cue[]): string {
  return cues.map((c, i) => `${i + 1}\n${toStamp(c.start, true)} --> ${toStamp(c.end, true)}\n${c.text}\n`).join('\n');
}

export function cuesToVtt(cues: Cue[]): string {
  return `WEBVTT\n\n${cues.map((c) => `${toStamp(c.start, false)} --> ${toStamp(c.end, false)}\n${c.text}\n`).join('\n')}`;
}

export function cuesToTranscript(cues: Cue[]): string {
  return cues.map((c) => `[${toStamp(c.start, false).slice(3)}] ${c.text.replace(/\n/g, ' ')}`).join('\n');
}

function base64Of(bytes: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) bin += String.fromCharCode(...Array.from(bytes.slice(i, i + chunk)));
  return btoa(bin);
}

export interface ForgeOpts {
  quality?: number;
  maxWidth?: number;
  start?: number;
  end?: number;
}

const bytesOf = async (f: File | Blob) => new Uint8Array(await f.arrayBuffer());
const blobOf = (b: Uint8Array, mime: string) => new Blob([b as unknown as BlobPart], { type: mime });
/** Byte penanda UTF-8 di depan CSV supaya Excel tidak salah sandi. */
const BOM = String.fromCharCode(0xfeff);
const hemat = (raw: number, out: number) => (raw > 0 ? Math.max(0, Math.round((1 - out / raw) * 100)) : 0);

/** Satu titik masuk: berkas + target → hasil siap unduh. */
export async function forge(file: File, target: TargetDef, opts: ForgeOpts = {}): Promise<ForgeResult> {
  const kind = detectKind(file);

  // Kompres berlaku untuk semua tipe, termasuk biner yang tidak bisa dibaca sebagai teks.
  if (target.id === 'zip' || target.id === 'gz') {
    const raw = await bytesOf(file);
    const out = target.id === 'zip' ? await buildZip([{ path: file.name, data: raw }]) : await gzipBytes(raw);
    const name = `${ext(file.name)}.${target.ext}`;
    return {
      name,
      blob: blobOf(out, target.mime),
      note: `${raw.length} → ${out.length} byte (${hemat(raw.length, out.length)}% hemat)`,
    };
  }
  if (target.id === 'extract') throw new Error('Bongkar arsip memakai tombol Bongkar, bukan konversi.');

  if (kind === 'image') {
    if (target.id === 'pdf') return imageToPdf(file, opts);
    if (target.id === 'resize') {
      return convertImage(file, { id: 'png', label: 'PNG', ext: 'png', mime: 'image/png', grup: 'gambar' }, opts.maxWidth || 1200, opts.quality);
    }
    return convertImage(file, target, opts.maxWidth, opts.quality);
  }

  if (target.id === 'wav') return toWav(file);
  if (target.id === 'trim') return potongAudio(file, opts.start ?? 0, opts.end ?? Number.POSITIVE_INFINITY);

  // PDF sumber: teksnya diambil dari content stream, lalu boleh dijadikan teks/Markdown/Word.
  if (target.id === 'pdftxt' || (kind === 'pdf' && (target.id === 'txt' || target.id === 'md' || target.id === 'docx'))) {
    const bytes = await bytesOf(file);
    const teks = await pdfToText(bytes);
    if (!teks) {
      throw new Error('Teks PDF tidak terbaca — biasanya PDF hasil pindai (gambar) atau font subset tanpa peta Unicode. Kompas saja, atau sunting lewat Ekstrak teks bila isinya sebagian terbaca.');
    }
    const nama = ext(file.name);
    const dari = `${teks.length} karakter teks PDF`;
    if (target.id === 'pdftxt' || target.id === 'txt') {
      return {
        name: `${nama}.txt`,
        blob: new Blob([teks], { type: 'text/plain' }),
        note: `${teks.length} karakter · ${teks.split('\n').length} baris teks (urutan baca, tata letak tidak dipulihkan)`,
      };
    }
    const md = `# ${nama}\n\n${teks.split('\n').join('\n\n')}`;
    if (target.id === 'md') return { name: `${nama}.md`, blob: new Blob([md], { type: 'text/markdown' }), note: `${dari} → Markdown` };
    return jadiDocx(md, nama, dari);
  }

  if (target.id === 'base64') {
    const bytes = await bytesOf(file);
    const b64 = base64Of(bytes);
    return { name: `${ext(file.name)}.b64.txt`, blob: new Blob([b64], { type: 'text/plain' }), note: `${bytes.length} byte → ${b64.length} karakter basis64` };
  }

  // ——— Berkas kantor (.docx .odt .rtf .xlsx .ods .pptx .odp): dibaca isinya, ditulis ulang ke format lain ———
  if (kind === 'word' || kind === 'rtf' || kind === 'sheet' || kind === 'slides') {
    const bytes = await bytesOf(file);
    if (bytes.length > 8 && bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) {
      throw new Error('Format lama 97-2003 (.doc .xls .ppt) berupa OLE biner, bukan ZIP berisi XML — belum bisa dibaca di perangkat. Simpan ulang sebagai .docx/.xlsx/.pptx lewat Word atau LibreOffice, lalu proses lagi.');
    }
    const nama = ext(file.name);
    if (target.id === 'csv' || target.id === 'json' || target.id === 'xlsx' || target.id === 'xlsx-all') {
      const sheets = await kantorKeBaris(bytes, file.name);
      const lembar = sheets[0] || { nama: 'Data', rows: [] };
      const kolom = lembar.rows.reduce((n, r) => Math.max(n, r.length), 0);
      const sisa = sheets.length > 1 ? ` · lembar lain (${sheets.slice(1).map((s) => s.nama).join(', ')}) tidak ikut` : '';
      if (!lembar.rows.length) throw new Error(`Lembar "${lembar.nama}" kosong — tidak ada yang bisa ditulis ulang.`);
      if (target.id === 'csv') {
        const csv = matrixToCsv(lembar.rows);
        return { name: `${nama}.csv`, blob: new Blob([BOM + csv], { type: 'text/csv' }), note: `${lembar.rows.length} baris × ${kolom} kolom dari lembar "${lembar.nama}"${sisa}` };
      }
      if (target.id === 'json') {
        const head = (lembar.rows[0] || []).map((h, i) => (h || `kolom${i + 1}`).trim());
        const rows = lembar.rows.slice(1).map((r) => {
          const o: Record<string, string> = {};
          head.forEach((h, i) => (o[h] = String(r[i] ?? '').trim()));
          return o;
        });
        if (!rows.length) throw new Error('Lembar ini cuma punya header — tidak ada baris data untuk dijadikan JSON.');
        return { name: `${nama}.json`, blob: new Blob([JSON.stringify(rows, null, 2)], { type: 'application/json' }), note: `${rows.length} objek dari "${lembar.nama}" (baris pertama = kunci)${sisa}` };
      }
      if (target.id === 'xlsx-all') {
        const x = await sheetsKeXlsx(sheets);
        return { name: `${nama}-semua-lembar.xlsx`, blob: blobOf(x.bytes, target.mime), note: `${x.lembar.length} lembar · ${x.sel} sel · nama lembar dipertahankan dan dibuat unik` };
      }
      const x = await barisKeXlsx(lembar.rows, lembar.nama);
      return { name: `${nama}.xlsx`, blob: blobOf(x.bytes, target.mime), note: `${x.sel} sel · "${lembar.nama}" ditulis ulang bersih, angka tetap angka${sisa}` };
    }
    const berstruktur = target.id !== 'txt';
    const { teks: teksAsli, catatan } = await kantorKeTeks(bytes, file.name, berstruktur);
    const teks = berstruktur ? teksAsli : stripMd(teksAsli);
    if (target.id === 'txt' || target.id === 'md') {
      return { name: `${nama}.${target.ext}`, blob: new Blob([teks], { type: target.mime }), note: catatan };
    }
    if (target.id === 'docx') return jadiDocx(teks, nama, catatan);
    if (target.id === 'pdf') return jadiPdf(teks, nama, catatan);
    if (target.id === 'pptx') return jadiPptx(teks, nama, catatan);
    throw new Error('Target ini tidak berlaku untuk berkas kantor.');
  }

  const text = await readText(file);

  switch (target.id) {
    case 'html': {
      const html = markdownToHtml(text, file.name);
      return { name: `${ext(file.name)}.html`, blob: new Blob([html], { type: 'text/html' }), note: `HTML mandiri, ${html.length} karakter` };
    }
    case 'md': {
      const md = kind === 'csv' ? rowsToMarkdownTable(csvToRows(text)) : htmlToMarkdown(text);
      return { name: `${ext(file.name)}.md`, blob: new Blob([md], { type: 'text/markdown' }), note: `Markdown, ${md.split('\n').length} baris` };
    }
    case 'txt': {
      let plain = text;
      if (kind === 'html') plain = htmlToPlainText(text);
      else if (kind === 'json') plain = JSON.stringify(JSON.parse(text), null, 2);
      else if (kind === 'srt' || kind === 'vtt') plain = cuesToTranscript(parseCues(text));
      else if (kind === 'markdown') plain = stripMd(text);
      return { name: `${ext(file.name)}.txt`, blob: new Blob([plain], { type: 'text/plain' }), note: `Teks polos, ${plain.length} karakter` };
    }
    case 'json': {
      const rows = csvToRows(text);
      if (!rows.length) throw new Error('CSV tidak punya header + baris data.');
      const json = JSON.stringify(rows, null, 2);
      return { name: `${ext(file.name)}.json`, blob: new Blob([json], { type: 'application/json' }), note: `${rows.length} baris jadi array JSON` };
    }
    case 'csv': {
      const data = JSON.parse(text);
      const rows: Record<string, unknown>[] = Array.isArray(data) ? data : Array.isArray(data?.rows) ? data.rows : [data];
      if (!rows.length || typeof rows[0] !== 'object') throw new Error('JSON harus array objek (atau punya field "rows").');
      const csv = rowsToCsv(rows);
      return { name: `${ext(file.name)}.csv`, blob: new Blob(['\ufeff' + csv], { type: 'text/csv' }), note: `${rows.length} baris · ${Object.keys(rows[0]).length} kolom` };
    }
    case 'srt':
      return { name: `${ext(file.name)}.srt`, blob: new Blob([cuesToSrt(parseCues(text))], { type: 'application/x-subrip' }), note: 'Subtitle SRT' };
    case 'vtt':
      return { name: `${ext(file.name)}.vtt`, blob: new Blob([cuesToVtt(parseCues(text))], { type: 'text/vtt' }), note: 'Subtitle WebVTT' };
    case 'pdf':
      return jadiPdf(keMarkdown(text, kind), ext(file.name), `${text.length} karakter`);
    case 'docx':
      return jadiDocx(keMarkdown(text, kind), ext(file.name), `${text.length} karakter`);
    case 'pptx':
      return jadiPptx(keMarkdown(text, kind), ext(file.name), `${text.split('\n').length} baris teks`);
    case 'xlsx': {
      const matriks = teksKeMatriks(text, kind);
      if (!matriks) throw new Error('Berkas ini tidak memuat tabel (CSV, JSON array objek, atau tabel Markdown) — tidak ada baris yang bisa ditulis ke XLSX.');
      const x = await barisKeXlsx(matriks, ext(file.name));
      return { name: `${ext(file.name)}.xlsx`, blob: blobOf(x.bytes, target.mime), note: `${x.sel} sel · ${matriks.length} baris ditulis sebagai lembar bersih` };
    }
    default:
      throw new Error('Target konversi tidak dikenal.');
  }
}

const MIME_BY_EXT: Record<string, string> = {
  txt: 'text/plain', md: 'text/markdown', html: 'text/html', htm: 'text/html', json: 'application/json',
  csv: 'text/csv', tsv: 'text/tab-separated-values', srt: 'application/x-subrip', vtt: 'text/vtt',
  pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp',
  gif: 'image/gif', svg: 'image/svg+xml', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg',
  m4a: 'audio/mp4', webm: 'audio/webm', zip: 'application/zip', gz: 'application/gzip', tar: 'application/x-tar',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  odt: 'application/vnd.oasis.opendocument.text', ods: 'application/vnd.oasis.opendocument.spreadsheet',
  odp: 'application/vnd.oasis.opendocument.presentation', rtf: 'application/rtf',
};

const mimeOf = (name: string) => MIME_BY_EXT[(name.split('.').pop() || '').toLowerCase()] || 'application/octet-stream';

/** Banyak berkas → satu ZIP deflate; nama path tiap berkas dibersihkan dari traversal. */
export async function packFiles(files: File[], name = 'berkas.zip'): Promise<ForgeResult> {
  const entries = [];
  for (const f of files) entries.push({ path: f.name, data: await bytesOf(f) });
  const raw = entries.reduce((n, e) => n + e.data.length, 0);
  const out = await buildZip(entries);
  return {
    name,
    blob: blobOf(out, 'application/zip'),
    note: `${entries.length} berkas · ${raw} → ${out.length} byte (${hemat(raw, out.length)}% hemat)`,
  };
}

/** Bongkar .zip / .tar / .tar.gz / .gz jadi daftar berkas isi, lengkap dengan peringatan bila ada entri bermasalah. */
export async function unpackFile(file: File): Promise<{ hasil: ForgeResult[]; catatan: string; masalah: string[] }> {
  const bytes = await bytesOf(file);
  const r = await unpack(bytes, file.name);
  const hasil = r.entries.map((e) => ({ name: e.name, blob: blobOf(e.data, mimeOf(e.name)), note: `${e.data.length} byte` }));
  if (!hasil.length) throw new Error(r.problems[0] || 'Arsip tidak berisi satu pun berkas.');
  return { hasil, catatan: r.note, masalah: r.problems };
}

/** Berkas yang isinya bisa disunting sebagai teks di dalam aplikasi. */
export const isTextish = (kind: ForgeKind) =>
  kind === 'markdown' || kind === 'html' || kind === 'text' || kind === 'json' || kind === 'csv' || kind === 'srt' || kind === 'vtt';

/** Isi berkas → teks (untuk editor); biner murni ditolak dengan pesan yang jelas. */
export async function readEditable(file: File): Promise<string> {
  const kind = detectKind(file);
  const bytes = await bytesOf(file);
  if (kind === 'word' || kind === 'rtf' || kind === 'sheet' || kind === 'slides') {
    throw new Error('Berkas kantor (.docx .xlsx .pptx .odt .rtf) tidak disunting mentah. Ubah dulu ke Teks polos atau Markdown, sunting hasilnya, lalu simpan kembali sebagai Word/Excel/PowerPoint.');
  }
  if (!isTextish(kind)) {
    if (sniffArchive(bytes)) throw new Error('Ini arsip — bongkar dulu, isinya yang bisa disunting.');
    // Kenali teks dari byte: tanpa NUL dan mayoritas di kisaran teks boleh disunting.
    let nul = 0;
    let kontrol = 0;
    for (let i = 0; i < Math.min(bytes.length, 8192); i++) {
      if (bytes[i] === 0) nul++;
      else if (bytes[i] < 9) kontrol++;
    }
    if (nul) throw new Error('Berkas ini biner (memuat byte nol) — tidak bisa disunting sebagai teks.');
    if (kontrol > bytes.length / 40) throw new Error('Isinya bukan teks yang bisa dibaca — gunakan konversi format atau kompresi.');
  }
  return new TextDecoder('utf-8').decode(bytes);
}

/** Suntingan pengguna → berkas baru, siap dikonversi lagi. */
export function editedFile(original: File, isi: string, newName?: string): File {
  const name = (newName || original.name).trim() || original.name;
  return new File([isi], name, { type: mimeOf(name), lastModified: Date.now() });
}
