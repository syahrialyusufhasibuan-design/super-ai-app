/**
 * Ekstraksi teks PDF tanpa engine render.
 *
 * PDF menyimpan halaman sebagai "content stream" berisi operator grafis; teks yang
 * benar-benar tertulis muncul di antara BT (mulai teks) dan ET (akhir teks) lewat
 * operator Tj (cetak satu string) dan TJ (cetak array string). Stream itu sendiri
 * biasanya dibungkus FlateDecode (zlib), jadi tiap stream dibongkar lebih dulu memakai
 * decoder bawaan peramban.
 *
 * Font subset (PDF cetakan Chrome/Word via Skia, `/Subtype /Type0` + `/Identity-H`)
 * tidak menyimpan huruf melainkan kode glyph 2 byte. Peta balik kode → Unicode ada di
 * stream /ToUnicode (CMap `bfchar`/`bfrange`) milik font-nya, jadi kamus itu ikut dibaca
 * dan dikaitkan ke string lewat `/Fx ... Tf` pada halaman yang sama.
 *
 * Yang sengaja TIDAK dilakukan: OCR hasil pindai, menata ulang kolom, dan font subset
 * tanpa /ToUnicode. Hasilnya urutan teks apa adanya per halaman — cukup untuk dibaca,
 * dicari, dan dikonversi lagi — dan bila tidak ketemu, pemanggil dapat pesan yang jujur,
 * bukan teks sampah.
 */
import { inflateRaw, inflateZlib } from './file-zip';

const latin = new TextDecoder('windows-1252', { fatal: false });

/** Batas kerja: PDF jauh di atas ini hampir selalu kumpulan gambar, bukan teks. */
const MAKS_STREAM = 2000;
const MAKS_ISI_STREAM = 24000000;
const MAKS_BESARAN_PDF = 32000000;
const MAKS_POTONGAN = 20000;

interface Stream {
  dict: string;
  bytes: Uint8Array;
  num: number;
}

const tag = (s: string) => Array.from(s, (c) => c.charCodeAt(0));
const KW_STREAM = tag('stream');
const KW_ENDSTREAM = tag('endstream');
const SPASI = new Set([0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x20]);

function cari(bytes: Uint8Array, pola: number[], dari: number): number {
  for (let i = dari; i + pola.length <= bytes.length; i++) {
    let cocok = true;
    for (let j = 0; j < pola.length; j++) {
      if (bytes[i + j] !== pola[j]) {
        cocok = false;
        break;
      }
    }
    if (cocok) return i;
  }
  return -1;
}

/** Cari `<<` terakhir sebelum posisi k (kamus stream dibuka oleh `<< ... >> stream`). */
function kamusSebelumnya(pdf: Uint8Array, k: number): number {
  const dari = Math.max(0, k - 8000);
  for (let i = k - 1; i >= dari; i--) {
    if (pdf[i] === 0x3c && pdf[i + 1] === 0x3c) return i;
  }
  return -1;
}

/** Nomor objek (`N 0 obj`) persis di depan kamus stream; -1 bila tidak polos. */
function nomorObjek(pdf: Uint8Array, dictAt: number): number {
  const dari = Math.max(0, dictAt - 64);
  const m = latin.decode(pdf.subarray(dari, dictAt)).match(/(\d+)\s+0\s+obj\s*$/);
  return m ? Number(m[1]) : -1;
}

/** Semua objek stream, hasil memindai byte (bukan string) agar offset tidak bergeser pada PDF biner. */
function findStreams(pdf: Uint8Array): Stream[] {
  const out: Stream[] = [];
  let p = 0;
  while (out.length < MAKS_STREAM) {
    const at = cari(pdf, KW_STREAM, p);
    if (at < 0) break;
    p = at + KW_STREAM.length;
    let k = at - 1;
    while (k >= 0 && SPASI.has(pdf[k])) k--;
    if (pdf[k] !== 0x3e || pdf[k - 1] !== 0x3e) continue; // bukan penutup kamus
    const dictAt = kamusSebelumnya(pdf, k);
    if (dictAt < 0) continue;
    const dict = latin.decode(pdf.subarray(dictAt, k + 1));
    let dataAt = at + KW_STREAM.length;
    if (pdf[dataAt] === 0x0d) dataAt++;
    if (pdf[dataAt] === 0x0a) dataAt++;
    const dariKamus = lengthDari(dict);
    let len = 0;
    if (dariKamus && dataAt + dariKamus <= pdf.length) {
      len = dariKamus;
    } else {
      const end = cari(pdf, KW_ENDSTREAM, dataAt);
      if (end < 0) break;
      len = end - dataAt;
      if (len > 1 && pdf[dataAt + len - 1] === 0x0a) len -= pdf[dataAt + len - 2] === 0x0d ? 2 : 1;
    }
    if (len <= 0) continue;
    out.push({ dict, bytes: pdf.subarray(dataAt, dataAt + len), num: nomorObjek(pdf, dictAt) });
  }
  return out;
}

const isFlate = (dict: string) => /FlateDecode|\/Fl[\s>/]/.test(dict);

/** Daftar filter sebuah stream: `/Filter /FlateDecode` atau `/Filter [ /ASCII85Decode /FlateDecode ]`. */
function filterDaftar(dict: string): string[] {
  const m = dict.match(/\/Filter\s*(\[[\s\S]*?\]|\/[A-Za-z0-9]+)/);
  if (!m) return [];
  return Array.from(m[1].matchAll(/\/([A-Za-z0-9]+)/g)).map((x) => x[1]);
}

/** Panjang stream dari kamus; bila /Length berupa referensi tidak langsung, pemanggil memakai endstream. */
function lengthDari(dict: string): number {
  const m = dict.match(/\/Length\s+(\d+)(?!\s+\d+\s+R)/);
  return m ? Number(m[1]) : 0;
}

/** Nilai digit penutup `u` (84) yang melengkapi grup pendek menjadi 5 digit. */
const PAD_U = [0, 0, 614124, 7224, 84];

/** ASCII85 (basis64 PDF): 5 karakter → 4 byte, 'z' = empat nol, berhenti di `~>`. */
function ascii85KeByte(s: string): Uint8Array {
  const bersih = s.replace(/[\s\r\n]/g, '');
  const akhir = bersih.indexOf('~>');
  const data = akhir >= 0 ? bersih.slice(0, akhir) : bersih;
  const out: number[] = [];
  let i = 0;
  while (i < data.length) {
    if (data[i] === 'z') {
      out.push(0, 0, 0, 0);
      i++;
      continue;
    }
    let v = 0;
    let n = 0;
    for (let j = 0; j < 5; j++) {
      const c = data.charCodeAt(i + j);
      if (Number.isNaN(c) || c < 33 || c > 117) break;
      v = v * 85 + (c - 33);
      n++;
    }
    if (!n) break;
    i += n;
    if (n === 1) break; // grup satu digit tidak sah — berhenti, jangan menebak
    // Grup pendek (hanya mungkin di ujung) dinilai seolah dilengkapi digit 'u'; tanpanya
    // byte terakhir meleset dan adler32 di ujung stream zlib tidak akan cocok.
    if (n < 5) v = v * Math.pow(85, 5 - n) + PAD_U[n];
    const b = [Math.floor(v / 16777216) % 256, Math.floor(v / 65536) % 256, Math.floor(v / 256) % 256, v % 256];
    out.push(...b.slice(0, Math.max(0, n - 1)));
  }
  return Uint8Array.from(out);
}

/** ASCIIHex: dua karakter per byte, berhenti di `>`. */
function asciiHexKeByte(s: string): Uint8Array {
  const bersih = (s.split('>')[0] || '').replace(/[^0-9a-fA-F]/g, '');
  const out = new Uint8Array(Math.floor(bersih.length / 2));
  for (let i = 0; i < out.length; i++) out[i] = parseInt(bersih.slice(i * 2, i * 2 + 2), 16);
  return out;
}

/** RunLength: byte pertama = jumlah pengulangan (0..127) atau literal (129..255). */
function runLengthKeByte(b: Uint8Array): Uint8Array {
  const out: number[] = [];
  let i = 0;
  while (i < b.length) {
    const n = b[i];
    if (n === 128) break;
    i++;
    if (n < 128) {
      for (let k = 0; k <= n && i < b.length; k++) out.push(b[i]);
      i++;
    } else {
      const len = 257 - n;
      for (let k = 0; k < len && i < b.length; k++) out.push(b[i++]);
    }
  }
  return Uint8Array.from(out);
}

async function inflateFleksibel(b: Uint8Array): Promise<Uint8Array> {
  try {
    return await inflateZlib(b);
  } catch {
    return await inflateRaw(b);
  }
}

/** Jalankan rantai filter apa adanya; stream gambar/kode yang tidak didukung → string kosong. */
async function jalankanFilter(bytes: Uint8Array, filters: string[]): Promise<string> {
  let cur = bytes;
  for (const f of filters) {
    if (f === 'ASCII85Decode' || f === 'A85') cur = ascii85KeByte(latin.decode(cur));
    else if (f === 'ASCIIHexDecode' || f === 'AHx') cur = asciiHexKeByte(latin.decode(cur));
    else if (f === 'RunLengthDecode' || f === 'RL') cur = runLengthKeByte(cur);
    else if (f === 'FlateDecode' || f === 'Fl') cur = await inflateFleksibel(cur);
    else return ''; // DCTDecode/CCITTFax/JBIG2/LZW: tidak ada teks yang bisa dibaca dari sini
  }
  return latin.decode(cur);
}

/** Isi stream -> teks latin, melewati seluruh rantai filter-nya. */
async function decodeStream(s: Stream): Promise<string> {
  const filters = filterDaftar(s.dict);
  if (!filters.length) return latin.decode(s.bytes);
  try {
    return await jalankanFilter(s.bytes, filters);
  } catch {
    return isFlate(s.dict) ? '' : latin.decode(s.bytes);
  }
}

/** Seberapa banyak karakter yang benar-benar mirip teks (huruf Latin, angka, tanda baca umum). */
function hurufTerbaca(s: string): number {
  let n = 0;
  const tanda = ".,!?;:-()[]%+'\"/&@#*";
  for (const ch of s) {
    const c = ch.codePointAt(0) || 0;
    const oke =
      (c >= 0x41 && c <= 0x5a) ||
      (c >= 0x61 && c <= 0x7a) ||
      (c >= 0x30 && c <= 0x39) ||
      (c >= 0xc0 && c <= 0x17f) ||
      c === 0x20 ||
      c === 0x0a ||
      tanda.includes(ch);
    if (oke) n++;
  }
  return n;
}

/** String PDF: di dalam () dengan escape \n \( \) \\ dan oktal \ooo. */
function readPdfString(src: string, dari: number): { teks: string; sampai: number } | null {
  if (src[dari] !== '(') return null;
  let i = dari + 1;
  let depth = 1;
  let out = '';
  while (i < src.length && depth > 0) {
    const c = src[i];
    if (c === '\\') {
      const n = src[i + 1];
      if (n === undefined) {
        i++;
        continue;
      }
      if (/[0-7]/.test(n)) {
        const o = src.slice(i + 1, i + 4).match(/^[0-7]{1,3}/)?.[0] || '';
        out += String.fromCharCode(parseInt(o, 8) & 0xff);
        i += 1 + o.length;
        continue;
      }
      out += n === 'n' ? '\n' : n === 't' ? '\t' : n === 'r' ? '' : n;
      i += 2;
      continue;
    }
    if (c === '(') depth++;
    else if (c === ')') {
      depth--;
      if (depth === 0) {
        i++;
        break;
      }
    }
    out += c;
    i++;
  }
  return { teks: out, sampai: i };
}

/** `<48656C6C6F>` → "Hello". PDF modern (pdf-lib, Skia) menulis teks sebagai heks, bukan kurung. */
function heksKeTeks(hex: string): string {
  const bersih = hex.replace(/[^0-9a-fA-F]/g, '');
  let out = '';
  for (let i = 0; i + 1 < bersih.length; i += 2) out += String.fromCharCode(parseInt(bersih.slice(i, i + 2), 16));
  return out;
}

const heksNum = (s: string): number => {
  const b = s.replace(/[^0-9A-Fa-f]/g, '');
  if (!b.length || b.length > 8) return -1;
  const v = parseInt(b, 16);
  return Number.isNaN(v) ? -1 : v;
};

/** Rangkaian UTF-16BE di dalam CMap: `<4E2D 0061>` → dua karakter. */
function heksKeUnit(hex: string): string {
  const bersih = hex.replace(/[^0-9A-Fa-f]/g, '');
  let out = '';
  for (let i = 0; i + 4 <= bersih.length; i += 4) out += String.fromCharCode(parseInt(bersih.slice(i, i + 4), 16));
  return out;
}

interface Cmap {
  tunggal: Record<number, string>;
  rentang: { lo: number; hi: number; dst: string[] }[];
}

/** Parse /ToUnicode CMap: pasangan `<src> <dst>` (bfchar) dan `<lo> <hi> <awal|[dst...]>` (bfrange). */
function parseCmap(teks: string): Cmap | null {
  const tunggal: Record<number, string> = {};
  const rentang: { lo: number; hi: number; dst: string[] }[] = [];
  for (const m of Array.from(teks.matchAll(/beginbfchar([\s\S]*?)endbfchar/g))) {
    for (const e of Array.from(m[1].matchAll(/<([0-9A-Fa-f\s]+)>\s*<([0-9A-Fa-f\s]+)>/g))) {
      const src = heksNum(e[1]);
      const dst = heksKeUnit(e[2]);
      if (src >= 0 && dst) tunggal[src] = dst;
    }
  }
  for (const m of Array.from(teks.matchAll(/beginbfrange([\s\S]*?)endbfrange/g))) {
    for (const e of Array.from(
      m[1].matchAll(/<([0-9A-Fa-f\s]+)>\s*<([0-9A-Fa-f\s]+)>\s*(?:<([0-9A-Fa-f\s]+)>|\[([\s\S]*?)\])/g),
    )) {
      const lo = heksNum(e[1]);
      const hi = heksNum(e[2]);
      if (lo < 0 || hi < lo || hi - lo > 20000) continue;
      if (e[3] !== undefined) {
        const awal = heksNum(e[3]);
        if (awal < 0) continue;
        const dst: string[] = [];
        for (let k = 0; k <= hi - lo; k++) dst.push(String.fromCharCode(awal + k));
        rentang.push({ lo, hi, dst });
      } else if (e[4] !== undefined) {
        const dst = Array.from(e[4].matchAll(/<([0-9A-Fa-f\s]+)>/g)).map((x) => heksKeUnit(x[1]));
        if (dst.length) rentang.push({ lo, hi, dst });
      }
    }
  }
  return Object.keys(tunggal).length || rentang.length ? { tunggal, rentang } : null;
}

function terjemahkan(cm: Cmap, cid: number): string {
  const t = cm.tunggal[cid];
  if (t !== undefined) return t;
  for (let i = 0; i < cm.rentang.length; i++) {
    const r = cm.rentang[i];
    if (cid >= r.lo && cid <= r.hi) return r.dst[cid - r.lo] || '';
  }
  return '';
}

/** Kode CID 2 byte (Identity-H) → teks; byte ganjil di akhir dibuang. */
function cidKeTeks(cm: Cmap, b: string): string {
  let out = '';
  for (let i = 0; i + 1 < b.length; i += 2) out += terjemahkan(cm, (b.charCodeAt(i) << 8) | b.charCodeAt(i + 1));
  return out;
}

/** Potongan awal tiap kamus objek `N 0 obj` — cukup untuk /Type, /ToUnicode, /Contents, /Font. */
function kamusObjek(pdf: string): Record<number, string> {
  const out: Record<number, string> = {};
  for (const m of Array.from(pdf.matchAll(/(\d{1,10})\s+0\s+obj\b/g))) {
    const num = Number(m[1]);
    if (out[num] === undefined) out[num] = pdf.slice(m.index || 0, (m.index || 0) + 1400);
  }
  return out;
}

/** Pasangan `/Nama N 0 R` di dalam satu kamus. */
function pasanganRef(s: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const m of Array.from(s.matchAll(/\/([A-Za-z0-9._\-]+)\s+(\d{1,10})\s+0\s+R/g))) out[m[1]] = Number(m[2]);
  return out;
}

/** Peta nama font halaman → nomor objek font, menelusuri /Resources yang tidak langsung. */
function fontHalaman(kamus: string, objek: Record<number, string>): Record<string, number> {
  const inline = kamus.match(/\/Font\s*<<([\s\S]{0,4000}?)>>/);
  if (inline) return pasanganRef(inline[1]);
  const res = kamus.match(/\/Resources\s+(\d{1,10})\s+0\s+R/);
  const rs = res ? objek[Number(res[1])] : undefined;
  if (!rs) return {};
  const ref = rs.match(/\/Font\s+(\d{1,10})\s+0\s+R/);
  if (ref) {
    const f = objek[Number(ref[1])];
    const inner = f && f.match(/<<([\s\S]{0,4000}?)>>/);
    return inner ? pasanganRef(inner[1]) : {};
  }
  const lagi = rs.match(/\/Font\s*<<([\s\S]{0,4000}?)>>/);
  return lagi ? pasanganRef(lagi[1]) : {};
}

interface PetaCmap {
  perIsi: Record<number, Record<string, Cmap>>;
  umum: Record<string, Cmap>;
}

/** Ikat stream /ToUnicode ke nama font, lalu nama font ke content stream halamannya. */
function bangunPetaCmap(pdfTeks: string, cmaps: Record<number, Cmap>): PetaCmap {
  const objek = kamusObjek(pdfTeks);
  const fontKeCmap: Record<number, Cmap> = {};
  for (const k in objek) {
    const d = objek[Number(k)];
    if (!/\/Subtype\s*\/Type0/.test(d) || !/Identity-H/.test(d)) continue;
    const tu = d.match(/\/ToUnicode\s+(\d{1,10})\s+0\s+R/);
    const cm = tu ? cmaps[Number(tu[1])] : undefined;
    if (cm) fontKeCmap[Number(k)] = cm;
  }
  const perIsi: Record<number, Record<string, Cmap>> = {};
  const umum: Record<string, Cmap> = {};
  const bentrok: Record<string, boolean> = {};
  for (const k in objek) {
    const d = objek[Number(k)];
    if (!/\/Type\s*\/Page[\s/>]/.test(d) || /\/Type\s*\/Pages[\s/>]/.test(d)) continue;
    const isi: number[] = [];
    const arr = d.match(/\/Contents\s*\[([\s\S]{0,600}?)\]/);
    if (arr) for (const m of Array.from(arr[1].matchAll(/(\d{1,10})\s+0\s+R/g))) isi.push(Number(m[1]));
    else {
      const s = d.match(/\/Contents\s+(\d{1,10})\s+0\s+R/);
      if (s) isi.push(Number(s[1]));
    }
    const refs = fontHalaman(d, objek);
    const namaKeys = Object.keys(refs);
    if (!isi.length || !namaKeys.length) continue;
    const peta: Record<string, Cmap> = {};
    for (const nama of namaKeys) {
      const cm = fontKeCmap[refs[nama]];
      if (!cm) continue;
      peta[nama] = cm;
      if (bentrok[nama]) continue;
      if (umum[nama] && umum[nama] !== cm) {
        delete umum[nama];
        bentrok[nama] = true;
      } else umum[nama] = cm;
    }
    for (const n of isi) if (!perIsi[n]) perIsi[n] = peta;
  }
  return { perIsi, umum };
}

/** Ambil semua string yang di-print dalam satu adegan teks (BT ... ET), kurung maupun heks. */
function teksDariBlock(blok: string, cmapOlehNama: (nama: string) => Cmap | null): string {
  const out: string[] = [];
  let i = 0;
  let dalamArray = 0;
  let namaFont = '';
  while (i < blok.length) {
    const c = blok[i];
    if (c === '[') {
      dalamArray++;
      i++;
      continue;
    }
    if (c === ']') {
      dalamArray = Math.max(0, dalamArray - 1);
      i++;
      continue;
    }
    if (c === '/') {
      const m = blok.slice(i, i + 64).match(/^\/([A-Za-z0-9._\-]+)[\s\d.+-]*\bTf\b/);
      if (m) {
        namaFont = m[1];
        i += m[0].length;
        continue;
      }
      i++;
      continue;
    }
    const cm = namaFont ? cmapOlehNama(namaFont) : null;
    if (c === '(') {
      const r = readPdfString(blok, i);
      if (!r || r.sampai <= i) break;
      out.push(cm ? cidKeTeks(cm, r.teks) : r.teks);
      i = r.sampai;
      continue;
    }
    if (c === '<' && blok[i + 1] !== '<') {
      const end = blok.indexOf('>', i + 1);
      if (end < 0) break;
      const mentah = heksKeTeks(blok.slice(i + 1, end));
      out.push(cm ? cidKeTeks(cm, mentah) : mentah);
      i = end + 1;
      continue;
    }
    if (c === '-' || c === '+' || c === '.' || (c >= '0' && c <= '9')) {
      const m = blok.slice(i).match(/^[+-]?\d*\.?\d+/);
      if (m) {
        // Dalam array TJ, angka negatif besar = jarak antar-glyph selebar spasi.
        if (dalamArray > 0 && parseFloat(m[0]) <= -80) out.push(' ');
        i += m[0].length;
        continue;
      }
    }
    if (c === 'T' && blok[i + 1] === '*') {
      out.push('\n');
      i += 2;
      continue;
    }
    i++;
  }
  return out.join('');
}

/**
 * Teks per halaman dari seluruh content stream, dalam urutan file.
 * Return teks gabungan (sudah dirapikan) atau string kosong bila PDF tidak memuat teks.
 */
export async function pdfToText(bytes: Uint8Array): Promise<string> {
  const streams = findStreams(bytes);
  const cmaps: Record<number, Cmap> = {};
  const streamTeks: { num: number; isi: string }[] = [];
  let simpan = 0;
  for (const s of streams) {
    const isi = await decodeStream(s);
    if (!isi) continue;
    if (s.num >= 0 && isi.includes('begincmap') && !cmaps[s.num]) {
      const cm = parseCmap(isi);
      if (cm) cmaps[s.num] = cm;
      continue;
    }
    if (isi.includes('BT') && simpan < MAKS_ISI_STREAM) {
      streamTeks.push({ num: s.num, isi });
      simpan += isi.length;
    }
  }
  const adaCmap = Object.keys(cmaps).length > 0;
  const peta = adaCmap && bytes.length <= MAKS_BESARAN_PDF ? bangunPetaCmap(latin.decode(bytes), cmaps) : null;
  const potongan: string[] = [];
  for (const s of streamTeks) {
    const milik = peta ? peta.perIsi[s.num] : undefined;
    const cmapOlehNama = (nama: string): Cmap | null =>
      (milik && milik[nama]) || (peta && !milik ? peta.umum[nama] : null) || null;
    const re = /\bBT\b[\s\S]*?\bET\b/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(s.isi)) && potongan.length < MAKS_POTONGAN) {
      const t = teksDariBlock(m[0], cmapOlehNama);
      const bersih = t.replace(/\r/g, '').replace(/[ \t]{2,}/g, ' ');
      if (bersih.trim()) potongan.push(bersih);
    }
  }
  const teks = potongan
    .join('\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .join('\n');
  if (!teks || teks.length < 2) return '';
  if (hurufTerbaca(teks) / teks.length < 0.55) return '';
  return teks;
}
