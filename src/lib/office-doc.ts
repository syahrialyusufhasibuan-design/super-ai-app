/**
 * Berkas kantor dibaca & ditulis sepenuhnya di perangkat.
 *
 * DOCX/XLSX/PPTX (OOXML) dan ODT/ODS/ODP (OpenDocument) pada dasarnya cuma arsip ZIP berisi
 * XML, jadi mesin ZIP lokal (file-zip) dipakai lagi: bagian yang diperlukan dibaca lewat
 * DOMParser bawaan peramban, dan berkas baru disusun dari bagian minimal yang sah
 * (content types + rels + isi) supaya terbuka di Word/Excel/LibreOffice tanpa plugin.
 *
 * Yang dipertahankan saat membaca: urutan blok, heading, daftar, dan tabel.
 * Yang sengaja dilepas: gambar, makro, rumus, penomoran lanjutan, dan gaya inline
 * (kecuali tebal/miring/kode saat menulis DOCX dari Markdown).
 */
import { text as toUtf8, zipPath, type ZipEntry } from './artifact-zip';
import { buildZip, readZip } from './file-zip';

const utf8 = new TextDecoder('utf-8', { fatal: false });
const win1252 = new TextDecoder('windows-1252', { fatal: false });
// DOMParser dibuat saat dipakai, bukan saat modul dimuat: modul ini ikut terbaca saat pratinjau server.
let parserBagian: DOMParser | null = null;
const parser = () => (parserBagian = parserBagian || new DOMParser());

const MAKS_BARIS = 20000;
const MAKS_KOLOM = 400;

export interface Sheet {
  nama: string;
  rows: string[][];
}

/* ——— alat bantu XML ——— */

const anak = (el: Element): Element[] => Array.from(el.children);
const namaLokal = (el: Element): string => el.localName || el.tagName.split(':').pop() || el.tagName;

function akar(xml: string): Element | null {
  try {
    const d = parser().parseFromString(xml, 'application/xml');
    if (d.getElementsByTagName('parsererror').length) return null;
    return d.documentElement || null;
  } catch {
    return null;
  }
}

/** Baca atribut tanpa peduli prefiks namespace (`w:val`, `r:id`, `table:name`). */
function atr(el: Element, nama: string): string {
  const langsung = el.getAttribute(nama);
  if (langsung) return langsung;
  const a = el.attributes;
  for (let i = 0; i < a.length; i++) {
    const q = a[i].name;
    if (q === nama || q.split(':').pop() === nama) return a[i].value;
  }
  return '';
}

/** Semua turunan dengan nama lokal tertentu, apa pun prefiks namespace-nya. */
function turunan(root: Element, nama: string): Element[] {
  const semua = root.getElementsByTagName('*');
  const out: Element[] = [];
  for (let i = 0; i < semua.length; i++) if (namaLokal(semua[i]) === nama) out.push(semua[i]);
  return out;
}

const gabungT = (el: Element): string =>
  turunan(el, 't')
    .map((t) => t.textContent || '')
    .join('');

async function bagianTeks(bytes: Uint8Array): Promise<Record<string, string>> {
  const r = await readZip(bytes);
  const out: Record<string, string> = {};
  for (const e of r.entries) if (out[e.name] === undefined) out[e.name] = utf8.decode(e.data);
  if (!Object.keys(out).length) {
    throw new Error(r.problems[0] || 'Berkas tidak terbaca sebagai arsip Office (ZIP berisi XML).');
  }
  return out;
}

/* ——— DOCX / ODT → teks ——— */

function gayaParagraf(p: Element): { heading: number; daftar: boolean } {
  let heading = 0;
  let daftar = false;
  for (const c of anak(p)) {
    if (namaLokal(c) !== 'pPr') continue;
    for (const d of anak(c)) {
      const l = namaLokal(d);
      if (l === 'pStyle') {
        const val = atr(d, 'val').toLowerCase();
        const m = val.match(/^(?:heading|judul)\s*([1-6])/);
        if (m) heading = Number(m[1]);
        else if (val === 'title' || val === 'judul besar') heading = 1;
        else if (val === 'subtitle') heading = 2;
      } else if (l === 'numPr') daftar = true;
    }
  }
  return { heading, daftar };
}

function teksParagrafDocx(p: Element): string {
  let s = '';
  const jalan = (n: Element) => {
    for (const c of anak(n)) {
      const l = namaLokal(c);
      if (l === 't') s += c.textContent || '';
      else if (l === 'tab') s += '\t';
      else if (l === 'br' || l === 'cr') s += '\n';
      else if (l === 'footnoteReference' || l === 'endnoteReference') s += '[catatan kaki]';
      else if (l === 'drawing' || l === 'pict' || l === 'object' || l === 'pPr' || l === 'rPr') continue;
      else jalan(c);
    }
  };
  jalan(p);
  return s.replace(/[ \t]+$/, '');
}

function selTeks(el: Element): string {
  const bagian: string[] = [];
  for (const c of anak(el)) {
    const l = namaLokal(c);
    if (l === 'p' || l === 'h') {
      const t = (c.textContent || '').replace(/\s+/g, ' ').trim();
      if (t) bagian.push(t);
    }
  }
  return bagian.join(' ');
}

function tabelDariBaris(baris: string[][], md: boolean): string {
  if (!baris.length) return '';
  if (!md) return baris.map((r) => r.join('\t')).join('\n');
  let lebar = 1;
  for (const r of baris) lebar = Math.max(lebar, r.length);
  const out = baris.map((r) => `| ${r.concat(Array(Math.max(0, lebar - r.length)).fill('')).join(' | ')} |`);
  out.splice(1, 0, `|${Array(lebar).fill(' --- ').join('|')}|`);
  return out.join('\n');
}

function tabelDocx(tbl: Element, md: boolean): string {
  const baris: string[][] = [];
  for (const tr of anak(tbl)) {
    if (namaLokal(tr) !== 'tr') continue;
    const sel: string[] = [];
    for (const tc of anak(tr)) if (namaLokal(tc) === 'tc') sel.push(selTeks(tc).replace(/\|/g, '\\|'));
    if (sel.length) baris.push(sel);
  }
  return tabelDariBaris(baris, md);
}

function docxKeTeks(xml: string, md: boolean): string {
  const root = akar(xml);
  if (!root) throw new Error('Bagian word/document.xml bukan XML yang sah.');
  const out: string[] = [];
  const jalan = (el: Element) => {
    for (const c of anak(el)) {
      const l = namaLokal(c);
      if (l === 'p') {
        const t = teksParagrafDocx(c);
        if (!t.trim()) continue;
        const g = gayaParagraf(c);
        const bersih = t.trim();
        if (md && g.heading) out.push(`${'#'.repeat(g.heading)} ${bersih}`);
        else if (md && g.daftar) out.push(`- ${bersih}`);
        else out.push(bersih);
      } else if (l === 'tbl') {
        const t = tabelDocx(c, md);
        if (t) out.push(t);
      } else jalan(c);
    }
  };
  jalan(turunan(root, 'body')[0] || root);
  const catatanAkhir = turunan(root, 'footnote').map((f) => selTeks(f)).filter(Boolean);
  const teks = out.join(md ? '\n\n' : '\n').replace(/[ \t]+\n/g, '\n').trim();
  if (!catatanAkhir.length) return teks;
  return `${teks}\n\n${md ? '---\n' : ''}Catatan kaki:\n${catatanAkhir.map((c) => `- ${c}`).join('\n')}`;
}

function tabelOdf(tbl: Element, md: boolean): string {
  const baris: string[][] = [];
  for (const r of anak(tbl)) {
    if (namaLokal(r) !== 'table-row') continue;
    const sel: string[] = [];
    for (const c of anak(r)) {
      if (namaLokal(c) === 'covered-table-cell') continue;
      const ulang = Math.min(MAKS_KOLOM - sel.length, Math.max(1, Number(atr(c, 'number-columns-repeated') || '1') || 1));
      const t = selTeks(c).replace(/\|/g, '\\|');
      for (let k = 0; k < ulang; k++) sel.push(k === 0 ? t : '');
      if (sel.length >= MAKS_KOLOM) break;
    }
    while (sel.length && !sel[sel.length - 1]) sel.pop();
    if (sel.length) baris.push(sel);
    if (baris.length >= MAKS_BARIS) break;
  }
  return tabelDariBaris(baris, md);
}

function odfKeTeks(xml: string, md: boolean): string {
  const root = akar(xml);
  if (!root) throw new Error('Bagian content.xml bukan XML yang sah.');
  const out: string[] = [];
  const jalan = (el: Element) => {
    for (const c of anak(el)) {
      const l = namaLokal(c);
      if (l === 'p' || l === 'h') {
        const t = (c.textContent || '').replace(/\s+/g, ' ').trim();
        if (!t) continue;
        if (md && l === 'h') {
          const tingkat = Math.min(6, Math.max(1, Number(atr(c, 'outline-level') || '1') || 1));
          out.push(`${'#'.repeat(tingkat)} ${t}`);
        } else out.push(t);
      } else if (l === 'table') {
        const t = tabelOdf(c, md);
        if (t) out.push(t);
      } else jalan(c);
    }
  };
  jalan(turunan(root, 'text')[0] || root);
  return out.join(md ? '\n\n' : '\n').trim();
}

/* ——— PPTX → teks ——— */

function pptxKeTeks(bagian: Record<string, string>, md: boolean): string {
  const nama = Object.keys(bagian)
    .filter((k) => /^ppt\/slides\/slide\d+\.xml$/.test(k))
    .sort((a, b) => Number(/\d+/.exec(a)?.[0] || 0) - Number(/\d+/.exec(b)?.[0] || 0));
  if (!nama.length) throw new Error('Tidak ada slide (ppt/slides/slideN.xml) di dalam berkas ini.');
  const out: string[] = [];
  for (let i = 0; i < nama.length; i++) {
    const root = akar(bagian[nama[i]]);
    if (!root) continue;
    const para: string[] = [];
    for (const p of turunan(root, 'p')) {
      const t = gabungT(p).replace(/\s+/g, ' ').trim();
      if (t) para.push(t);
    }
    const judul = md ? `## Slide ${i + 1}` : `===== Slide ${i + 1} =====`;
    const isi = para.map((t, j) => (md && j ? `- ${t}` : t)).join('\n');
    out.push(isi ? `${judul}\n${isi}` : judul);
  }
  return out.join('\n\n').trim();
}

/* ——— XLSX / ODS → baris ——— */

function stringBersama(xml: string): string[] {
  const root = akar(xml);
  if (!root) return [];
  return anak(root)
    .filter((si) => namaLokal(si) === 'si')
    .map((si) => gabungT(si));
}

function indexKolom(ref: string): number {
  const m = ref.match(/^([A-Za-z]+)/);
  if (!m) return -1;
  let n = 0;
  const huruf = m[1].toUpperCase();
  for (let i = 0; i < huruf.length; i++) n = n * 26 + (huruf.charCodeAt(i) - 64);
  return n - 1;
}

function selXlsx(c: Element, shared: string[]): string {
  const tipe = atr(c, 't');
  if (tipe === 'inlineStr') return gabungT(c);
  let mentah = '';
  for (const d of anak(c)) if (namaLokal(d) === 'v') mentah = (d.textContent || '').trim();
  if (tipe === 's') {
    const i = Number(mentah);
    return shared[i] === undefined ? '' : shared[i];
  }
  if (tipe === 'b') return mentah === '1' ? 'TRUE' : 'FALSE';
  if (tipe === 'e') return '';
  return mentah;
}

function sheetXlsxKeBaris(xml: string, shared: string[]): string[][] {
  const root = akar(xml);
  if (!root) return [];
  const rows: string[][] = [];
  for (const rowEl of turunan(root, 'row')) {
    const sel: string[] = [];
    let berikutnya = 0;
    for (const c of anak(rowEl)) {
      if (namaLokal(c) !== 'c') continue;
      let idx = indexKolom(atr(c, 'r'));
      if (idx < 0) idx = berikutnya;
      while (sel.length < idx && sel.length < MAKS_KOLOM) sel.push('');
      if (sel.length < MAKS_KOLOM) sel.push(selXlsx(c, shared));
      berikutnya = idx + 1;
    }
    rows.push(sel);
    if (rows.length >= MAKS_BARIS) break;
  }
  while (rows.length && !rows[rows.length - 1].length) rows.pop();
  return rows;
}

function xlsxKeSheet(bagian: Record<string, string>): Sheet[] {
  const shared = bagian['xl/sharedStrings.xml'] ? stringBersama(bagian['xl/sharedStrings.xml']) : [];
  const wb = bagian['xl/workbook.xml'] ? akar(bagian['xl/workbook.xml']) : null;
  const rels = bagian['xl/_rels/workbook.xml.rels'] ? akar(bagian['xl/_rels/workbook.xml.rels']) : null;
  const relMap: Record<string, string> = {};
  if (rels) for (const r of turunan(rels, 'Relationship')) relMap[atr(r, 'Id')] = atr(r, 'Target');
  const hasil: Sheet[] = [];
  const daftar = wb ? turunan(wb, 'sheet') : [];
  for (let i = 0; i < daftar.length; i++) {
    const s = daftar[i];
    const nama = atr(s, 'name') || `Sheet${i + 1}`;
    const target = relMap[atr(s, 'id')] || `worksheets/sheet${i + 1}.xml`;
    const path = target.charAt(0) === '/' ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`;
    const xml = bagian[path] || bagian[`xl/worksheets/sheet${i + 1}.xml`];
    if (!xml) continue;
    const rows = sheetXlsxKeBaris(xml, shared);
    if (rows.length) hasil.push({ nama, rows });
  }
  if (!hasil.length) {
    Object.keys(bagian)
      .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k))
      .sort()
      .forEach((k, i) => {
        const rows = sheetXlsxKeBaris(bagian[k], shared);
        if (rows.length) hasil.push({ nama: `Sheet${i + 1}`, rows });
      });
  }
  if (!hasil.length) throw new Error('Tidak ada baris berisi data di lembar kerja ini.');
  return hasil;
}

function odsKeSheet(xml: string): Sheet[] {
  const root = akar(xml);
  if (!root) throw new Error('Bagian content.xml bukan XML yang sah.');
  const hasil: Sheet[] = [];
  for (const t of turunan(root, 'table')) {
    const rows: string[][] = [];
    for (const r of anak(t)) {
      if (namaLokal(r) !== 'table-row') continue;
      const sel: string[] = [];
      for (const c of anak(r)) {
        if (namaLokal(c) === 'covered-table-cell') continue;
        const ulang = Math.max(1, Number(atr(c, 'number-columns-repeated') || '1') || 1);
        const t2 = selTeks(c);
        sel.push(t2);
        for (let k = 1; k < ulang && sel.length < MAKS_KOLOM; k++) sel.push('');
      }
      while (sel.length && !sel[sel.length - 1]) sel.pop();
      rows.push(sel);
      if (rows.length >= MAKS_BARIS) break;
    }
    while (rows.length && !rows[rows.length - 1].length) rows.pop();
    if (rows.length) hasil.push({ nama: atr(t, 'name') || `Sheet${hasil.length + 1}`, rows });
  }
  if (!hasil.length) throw new Error('Tidak ada baris berisi data di lembar kerja ini.');
  return hasil;
}

/* ——— RTF → teks ——— */

/**
 * RTF dibuang grup yang bukan konten ({\*…}, font table, stylesheet), lalu kata kendali
 * \par/\npar/\tab/\line diambil alih, dan karakter datang dari \'hh (Windows-1252) atau \uN (UTF-16).
 */
function rtfKeTeks(rtf: string): string {
  // Destinasi.meta RTF (daftar font, warna, gaya, info dokumen) bukan isi bacaan.
  const destBuang = /^(fonttbl|filetbl|colortbl|colorschememapping|generator|info|latentstyles|listtable|listoverride|listtemplategrouping|nonumtable|pntxt|pntxta|pntxtb|revtbl|stylesheet|themedata|xmlnstbl|datastore|xmlopenalias|mmath|upr)/;
  const buangGrup = (s: string): string => {
    let out = '';
    let i = 0;
    let kedalaman = 0;
    let buangSejak = -1;
    while (i < s.length) {
      const c = s[i];
      if (c === '\\') {
        if (buangSejak < 0) out += s.slice(i, i + 2);
        i += 2;
        continue;
      }
      if (c === '{') {
        kedalaman++;
        if (buangSejak < 0 && s[i + 1] === '*' && s[i + 2] === '\\') buangSejak = kedalaman;
        else if (buangSejak < 0) {
          const dest = s.slice(i + 1, i + 28).match(/^\\([a-zA-Z]+)/);
          if (dest && destBuang.test(dest[1].toLowerCase())) buangSejak = kedalaman;
          else out += c;
        }
        i++;
        continue;
      }
      if (c === '}') {
        if (buangSejak === kedalaman) buangSejak = -1;
        else if (buangSejak < 0) out += c;
        kedalaman--;
        i++;
        continue;
      }
      if (buangSejak < 0) out += c;
      i++;
    }
    return out;
  };

  const sumber = buangGrup(rtf);
  const bagian: string[] = [];
  let i = 0;
  let uc = 1;
  while (i < sumber.length) {
    const c = sumber[i];
    if (c === '\\') {
      const dua = sumber[i + 1];
      if (dua === "'" ) {
        const hh = parseInt(sumber.slice(i + 2, i + 4), 16);
        if (!Number.isNaN(hh)) {
          bagian.push(win1252.decode(Uint8Array.from([hh])));
          i += 4;
          continue;
        }
        i += 2;
        continue;
      }
      const m = sumber.slice(i + 1).match(/^([a-zA-Z]+)(-?\d{1,10})?[ ]?/);
      if (!m) {
        if (dua === '{' || dua === '}' || dua === '\\') bagian.push(dua);
        i += 2;
        continue;
      }
      const kata = m[1];
      const angka = m[2] === undefined ? undefined : Number(m[2]);
      i += 1 + m[0].length;
      if (kata === 'par' || kata === 'npage' || kata === 'sect') bagian.push('\n');
      else if (kata === 'line' || kata === 'softline') bagian.push('\n');
      else if (kata === 'tab') bagian.push('\t');
      else if (kata === 'uc' && angka !== undefined) uc = Math.max(0, angka);
      else if (kata === 'u' && angka !== undefined) {
        bagian.push(String.fromCharCode(angka < 0 ? angka + 65536 : angka));
        let lewat = 0;
        while (lewat < uc && i < sumber.length) {
          if (sumber[i] === '\\') {
            if (sumber[i + 1] === "'") i += 4;
            else {
              const l = sumber.slice(i + 1).match(/^([a-zA-Z]+)(-?\d{1,10})?[ ]?/);
              i += l ? 1 + l[0].length : 2;
            }
          } else i++;
          lewat++;
        }
      }
      continue;
    }
    if (c === '{' || c === '}') {
      i++;
      continue;
    }
    if (c === '\r' || c === '\n') {
      i++;
      continue;
    }
    bagian.push(c);
    i++;
  }
  return bagian
    .join('')
    .split('\n')
    .map((l) => l.replace(/[ \t]+$/, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/* ——— titik masuk baca ——— */

export interface HasilBaca {
  teks: string;
  catatan: string;
}

/** Kenali bentuk berkas dari bagiannya, bukan dari ekstensi: ZIP OOXML, ZIP OpenDocument, atau RTF. */
export async function kantorKeTeks(bytes: Uint8Array, namaBerkas: string, md: boolean): Promise<HasilBaca> {
  const ekst = (namaBerkas.split('.').pop() || '').toLowerCase();
  if (ekst === 'rtf') {
    const teks = rtfKeTeks(utf8.decode(bytes));
    if (!teks) throw new Error('RTF ini tidak berisi teks yang bisa diambil.');
    return { teks, catatan: `RTF → ${teks.split('\n').length} baris (format & warna dibuang)` };
  }
  const bagian = await bagianTeks(bytes);
  const od = /^application\/vnd\.oasis\.opendocument\.(text|spreadsheet|presentation)/.test(
    (bagian['mimetype'] || '').slice(0, 80),
  );
  if (bagian['word/document.xml']) {
    const teks = docxKeTeks(bagian['word/document.xml'], md);
    if (!teks) throw new Error('Dokumen DOCX ini kosong (tidak ada paragraf berisi teks).');
    return { teks, catatan: `DOCX → ${teks.split('\n').filter(Boolean).length} baris (heading & tabel dipertahankan)` };
  }
  const slide = Object.keys(bagian).filter((k) => /^ppt\/slides\/slide\d+\.xml$/.test(k));
  if (slide.length) {
    const teks = pptxKeTeks(bagian, md);
    return { teks, catatan: `PPTX → ${slide.length} slide jadi teks` };
  }
  if (bagian['xl/workbook.xml']) {
    const sheets = xlsxKeSheet(bagian);
    const teks = sheets
      .map((s) => `${md ? `## ${s.nama}\n\n` : `[${s.nama}]\n`}${tabelDariBaris(s.rows, md)}`)
      .join('\n\n');
    return { teks, catatan: `${sheets.length} lembar · ${sheets.reduce((a, s) => a + s.rows.length, 0)} baris` };
  }
  if (od && bagian['content.xml']) {
    const jenis = (bagian['mimetype'] || '').slice(0, 80);
    if (/presentation/.test(jenis)) {
      const teks = odfKeTeks(bagian['content.xml'], md);
      return { teks, catatan: `ODP → ${teks.split('\n').filter(Boolean).length} baris` };
    }
    if (/spreadsheet/.test(jenis)) {
      const sheets = odsKeSheet(bagian['content.xml']);
      const teks = sheets
        .map((s) => `${md ? `## ${s.nama}\n\n` : `[${s.nama}]\n`}${tabelDariBaris(s.rows, md)}`)
        .join('\n\n');
      return { teks, catatan: `${sheets.length} lembar · ${sheets.reduce((a, s) => a + s.rows.length, 0)} baris` };
    }
    const teks = odfKeTeks(bagian['content.xml'], md);
    if (!teks) throw new Error('Dokumen OpenDocument ini kosong.');
    return { teks, catatan: `ODT → ${teks.split('\n').filter(Boolean).length} baris` };
  }
  throw new Error(
    od || bagian['[Content_Types].xml']
      ? 'Bagian teks berkas ini tidak dikenali (mungkin makro atau format aneh). Coba bongkar isinya untuk melihat XML-nya.'
      : 'Format lama Word/Excel/PowerPoint 97-2003 (.doc .xls .ppt) bukan ZIP berisi XML dan tidak bisa dibaca di perangkat. Simpan ulang sebagai .docx/.xlsx/.pptx di Word atau LibreOffice, lalu proses lagi.',
  );
}

/** Berkas lembar kerja (XLSX/ODS) → baris per sheet, untuk dijadikan CSV/JSON. */
export async function kantorKeBaris(bytes: Uint8Array, namaBerkas: string): Promise<Sheet[]> {
  const bagian = await bagianTeks(bytes);
  if (bagian['xl/workbook.xml']) return xlsxKeSheet(bagian);
  if (/^application\/vnd\.oasis\.opendocument\.spreadsheet/.test((bagian['mimetype'] || '').slice(0, 80)) && bagian['content.xml']) {
    return odsKeSheet(bagian['content.xml']);
  }
  throw new Error(`${namaBerkas} bukan lembar kerja (XLSX/ODS) yang bisa dibaca.`);
}

/* ——— titik masuk tulis ——— */

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Tebal/miring/kode Markdown → run Word; sisanya teks biasa. */
function runDocx(teks: string): string {
  const re = /(\*\*[^*]+\*\*|\*[^*\n]+\*|_[^_\n]+_|`[^`]+`)/g;
  const bagian = teks.split(re).filter((s) => s !== undefined && s !== '');
  let out = '';
  for (const p of bagian) {
    if (p.length > 4 && p.slice(0, 2) === '**' && p.slice(-2) === '**')
      out += `<w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">${esc(p.slice(2, -2))}</w:t></w:r>`;
    else if (p.length > 2 && ((p[0] === '*' && p[p.length - 1] === '*') || (p[0] === '_' && p[p.length - 1] === '_')))
      out += `<w:r><w:rPr><w:i/></w:rPr><w:t xml:space="preserve">${esc(p.slice(1, -1))}</w:t></w:r>`;
    else if (p.length > 2 && p[0] === '`' && p[p.length - 1] === '`')
      out += `<w:r><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/><w:sz w:val="20"/></w:rPr><w:t xml:space="preserve">${esc(p.slice(1, -1))}</w:t></w:r>`;
    else out += `<w:r><w:t xml:space="preserve">${esc(p)}</w:t></w:r>`;
  }
  return out;
}

const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

const STYLES_DOCX = `${XML_HEAD}
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:pPr><w:spacing w:after="120"/></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:before="240" w:after="120"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="32"/><w:color w:val="0B4F6C"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:before="200" w:after="100"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:sz w:val="26"/><w:color w:val="115E8C"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:before="160" w:after="80"/><w:outlineLvl w:val="2"/></w:pPr><w:rPr><w:b/><w:sz w:val="24"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="420"/></w:pPr></w:style>
</w:styles>`;

/** Baris tabel Markdown (| a | b |) → sel; null bila baris bukan bagian tabel. */
function selTabel(t: string): string[] | null {
  if (!/^\|.*\|$/.test(t)) return null;
  const sel = t
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
  if (sel.every((c) => /^:?-{2,}:?$/.test(c))) return null;
  return sel;
}

/** Tabel Markdown → <w:tbl> bergaris; Word dan LibreOffice membacanya sebagai tabel sungguhan. */
function bangunTabelDocx(rows: string[][]): string {
  const kolom = rows.reduce((n, r) => Math.max(n, r.length), 0);
  const lebar = Math.floor(9000 / Math.max(1, kolom));
  const grid = Array.from({ length: kolom }, () => `<w:gridCol w:w="${lebar}"/>`).join('');
  const badan = rows
    .map(
      (r, i) =>
        `<w:tr>${Array.from({ length: kolom }, (_, k) => {
          const nilai = String(r[k] === undefined ? '' : r[k]);
          const gaya = i === 0 ? '<w:pPr><w:jc w:val="center"/></w:pPr>' : '<w:pPr/>';
          const run = i === 0 ? `<w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">${esc(nilai)}</w:t></w:r>` : runDocx(nilai);
          return `<w:tc><w:tcPr><w:tcW w:w="${lebar}" w:type="dxa"/></w:tcPr><w:p>${gaya}${run}</w:p></w:tc>`;
        }).join('')}</w:tr>`,
    )
    .join('');
  return `<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV']
    .map((s) => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="94A3B8"/>`)
    .join('')}</w:tblBorders></w:tblPr>${grid}${badan}</w:tbl>`;
}

/** Teks/Markdown → DOCX yang sah (Word, LibreOffice, Google Docs). */
function bacaDimensiGambar(bytes: Uint8Array, mime: string): { width: number; height: number } | null {
  if (mime === 'image/png') {
    if (bytes.length < 24) return null;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const width = view.getUint32(16);
    const height = view.getUint32(20);
    if (width > 0 && height > 0) return { width, height };
    return null;
  }
  if (mime === 'image/jpeg' || mime === 'image/jpg') {
    let i = 2;
    while (i + 9 < bytes.length) {
      if (bytes[i] !== 0xff) { i += 1; continue; }
      const marker = bytes[i + 1];
      if (marker === 0xd8 || marker === 0xd9 || marker === 0x01) { i += 2; continue; }
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        const height = (bytes[i + 5] << 8) | bytes[i + 6];
        const width = (bytes[i + 7] << 8) | bytes[i + 8];
        if (width > 0 && height > 0) return { width, height };
      }
      if (i + 3 >= bytes.length) break;
      const len = (bytes[i + 2] << 8) | bytes[i + 3];
      if (len < 2) break;
      i += 2 + len;
    }
    return null;
  }
  return null;
}

type DocxImage = { bytes: Uint8Array; ext: string; mime: string; cx: number; cy: number };

function gambarDocx(dataUrl?: string, maxEmu = 914400): DocxImage | null {
  const url = typeof dataUrl === 'string' ? dataUrl.trim() : '';
  if (!url || !/^data:image\//.test(url)) return null;
  try {
    const [meta, b64] = url.split(',');
    const mime = (meta.match(/^data:([^;]+)/)?.[1] || '').toLowerCase();
    const ext = mime === 'image/png' ? 'png' : (mime === 'image/jpeg' || mime === 'image/jpg') ? 'jpeg' : null;
    if (!ext || !b64) return null;
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const dims = bacaDimensiGambar(bytes, mime) || { width: 100, height: 100 };
    const pxToEmu = 9525;
    const scale = Math.min(1, maxEmu / Math.max(1, dims.width * pxToEmu), maxEmu / Math.max(1, dims.height * pxToEmu));
    const cx = Math.max(1, Math.round(dims.width * pxToEmu * scale));
    const cy = Math.max(1, Math.round(dims.height * pxToEmu * scale));
    return { bytes, ext, mime, cx, cy };
  } catch {
    return null;
  }
}

function gambarDrawingDocx(img: DocxImage, rid: string, id: number, name: string, align: 'left' | 'right' = 'left'): string {
  return `<w:p><w:pPr><w:jc w:val="${align}"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><wp:extent cx="${img.cx}" cy="${img.cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="${id}" name="${name}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"/></wp:cNvGraphicFramePr><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="0" name="${name}.${img.ext}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rid}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${img.cx}" cy="${img.cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
}

export async function teksKeDocx(teks: string, judul?: string, logoDataUrl?: string, signatureDataUrl?: string): Promise<{ bytes: Uint8Array; paragraf: number }> {
  const isi: string[] = [];
  const baris = teks.replace(/\r\n?/g, '\n').split('\n');

  // Logo kop surat (opsional) untuk disisipkan di awal dokumen.
  let logoPart: { bytes: Uint8Array; ext: string; mime: string; cx: number; cy: number } | null = null;
  const logoUrl = typeof logoDataUrl === 'string' ? logoDataUrl.trim() : '';
  if (logoUrl && /^data:image\//.test(logoUrl)) {
    try {
      const [meta, b64] = logoUrl.split(',');
      const mime = (meta.match(/^data:([^;]+)/)?.[1] || '').toLowerCase();
      const ext = mime === 'image/png' ? 'png' : (mime === 'image/jpeg' || mime === 'image/jpg') ? 'jpeg' : null;
      if (ext && b64) {
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const dims = bacaDimensiGambar(bytes, mime) || { width: 100, height: 100 };
        const maxEmu = 914400; // ±1 inci
        const pxToEmu = 9525;
        const scale = Math.min(1, maxEmu / (Math.max(1, dims.width) * pxToEmu), maxEmu / (Math.max(1, dims.height) * pxToEmu));
        const cx = Math.max(1, Math.round(dims.width * pxToEmu * scale));
        const cy = Math.max(1, Math.round(dims.height * pxToEmu * scale));
        logoPart = { bytes, ext, mime, cx, cy };
      }
    } catch {
      logoPart = null;
    }
  }
  const ttdPart = gambarDocx(signatureDataUrl, 731520);
  for (let n = 0; n < baris.length; n++) {
    const t = baris[n].trim();
    if (!t) continue;
    const h = t.match(/^(#{1,6})\s+(.*)$/);
    const daftar = t.match(/^(?:[-*•]|\d+[.)])\s+(.*)$/);
    const tabel = selTabel(t);
    if (/^\|[\s:|-]+$/.test(t) && t.includes('-')) continue; // baris pemisah |---|---| bukan isi
    if (tabel) {
      const rows = [tabel];
      while (n + 1 < baris.length) {
        const lanjutRaw = baris[n + 1].trim();
        if (/^\|[\s:|-]+$/.test(lanjutRaw) && lanjutRaw.includes('-')) {
          n++;
          continue;
        }
        const lanjut = selTabel(lanjutRaw);
        if (!lanjut) break;
        rows.push(lanjut);
        n++;
      }
      isi.push(`${bangunTabelDocx(rows)}<w:p/>`);
    } else if (h) {
      const tingkat = Math.min(3, h[1].length);
      isi.push(`<w:p><w:pPr><w:pStyle w:val="Heading${tingkat}"/></w:pPr>${runDocx(h[2])}</w:p>`);
    } else if (daftar) {
      isi.push(`<w:p><w:pPr><w:pStyle w:val="ListParagraph"/></w:pPr>${runDocx(`• ${daftar[1]}`)}</w:p>`);
    } else if (/^(-{3,}|_{3,}|\*{3,})$/.test(t)) {
      isi.push('<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="94A3B8"/></w:pBdr></w:pPr></w:p>');
    } else {
      isi.push(`<w:p><w:pPr><w:jc w:val="both"/></w:pPr>${runDocx(t)}</w:p>`);
    }
  }
  if (logoPart) {
    const drawing = `<w:p><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><wp:extent cx="${logoPart.cx}" cy="${logoPart.cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="1" name="logo"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"/></wp:cNvGraphicFramePr><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="0" name="logo.${logoPart.ext}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rId2" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${logoPart.cx}" cy="${logoPart.cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
    isi.unshift(drawing);
  }
  if (ttdPart) isi.push(gambarDrawingDocx(ttdPart, logoPart ? 'rId3' : 'rId2', 2, 'tanda-tangan', 'right'));
  if (!isi.length && judul) isi.push(`<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr>${runDocx(judul)}</w:p>`);
  if (!isi.length) throw new Error('Tidak ada teks yang bisa ditulis ke DOCX.');
  const document = `${XML_HEAD}
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${isi.join('')}
<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1418" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const media: { img: DocxImage; rid: string; path: string }[] = [];
  if (logoPart) media.push({ img: logoPart, rid: 'rId2', path: `media/image1.${logoPart.ext}` });
  if (ttdPart) media.push({ img: ttdPart, rid: `rId${2 + media.length}`, path: `media/image${media.length + 1}.${ttdPart.ext}` });
  const extTypes: Record<string, string> = {};
  for (const m of media) extTypes[m.img.ext] = m.img.mime;
  const contentTypes = `${XML_HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
${Object.entries(extTypes).map(([ext, mime]) => `<Default Extension="${ext}" ContentType="${mime}"/>`).join('\n')}
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`;
  const docRels = `${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
${media.map((m) => `<Relationship Id="${m.rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="${m.path}"/>`).join('\n')}</Relationships>`;
  const entri: ZipEntry[] = [
    { path: '[Content_Types].xml', data: toUtf8(contentTypes) },
    {
      path: '_rels/.rels',
      data: toUtf8(`${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`),
    },
    { path: 'word/_rels/document.xml.rels', data: toUtf8(docRels) },
    { path: 'word/styles.xml', data: toUtf8(STYLES_DOCX) },
    { path: 'word/document.xml', data: toUtf8(document) },
  ];
  media.forEach((m, i) => entri.push({ path: `word/media/image${i + 1}.${m.img.ext}`, data: m.img.bytes }));
  return { bytes: await buildZip(entri.map((e) => ({ path: zipPath(e.path), data: e.data }))), paragraf: isi.length };
}

function hurufKolom(n: number): string {
  let s = '';
  let i = n;
  while (i >= 0) {
    s = String.fromCharCode(65 + (i % 26)) + s;
    i = Math.floor(i / 26) - 1;
  }
  return s;
}

/**
 * Angka OOXML hanya akurat 15 digit: NIK 16 digit, nomor rekening, dan nomor telepon
 * harus tetap teks, jadi hanya angka biasa (tanpa angka 0 di depan) yang ditulis sebagai <v>.
 */
function angkaAman(s: string): string | null {
  const t = s.trim();
  if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(t)) return null;
  const bulat = t.replace(/^[+-]/, '').replace(/\.\d+$/, '');
  if (bulat.length > 1 && bulat.charAt(0) === '0') return null;
  if (t.replace(/[^0-9]/g, '').length > 15) return null;
  return t;
}

/** Nama lembar ala Excel: karakter terlarang dibuang, maksimal 31 huruf, unik dalam satu workbook. */
function namaLembar(n: string, i: number, dipakai: Record<string, boolean>): string {
  const dasar = String(n || '').replace(/[\\/:*?[\]]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 31) || `Lembar${i + 1}`;
  let keluar = dasar;
  let k = 2;
  while (dipakai[keluar.toLowerCase()]) keluar = `${dasar.slice(0, 28)} ${k++}`;
  dipakai[keluar.toLowerCase()] = true;
  return keluar;
}

/** Banyak lembar → satu workbook XLSX (inline string, tanpa sharedStrings supaya tetap kecil). */
export async function sheetsKeXlsx(sheets: Sheet[]): Promise<{ bytes: Uint8Array; sel: number; lembar: string[] }> {
  const daftar = (sheets || []).filter((s) => s && Array.isArray(s.rows) && s.rows.length).slice(0, 60);
  if (!daftar.length) throw new Error('Tidak ada lembar berisi data yang bisa ditulis ke XLSX.');
  const dipakai: Record<string, boolean> = {};
  const namaLembarDaftar: string[] = [];
  const isiLembar: string[] = [];
  let sel = 0;
  for (let i = 0; i < daftar.length; i++) {
    namaLembarDaftar.push(namaLembar(daftar[i].nama, i, dipakai));
    const barisXml: string[] = [];
    const batas = Math.min(daftar[i].rows.length, MAKS_BARIS);
    for (let r = 0; r < batas; r++) {
      const selXml: string[] = [];
      const lebar = Math.min(daftar[i].rows[r].length, MAKS_KOLOM);
      for (let c = 0; c < lebar; c++) {
        const nilai = String(daftar[i].rows[r][c] === undefined ? '' : daftar[i].rows[r][c]);
        if (!nilai.length) continue;
        const ref = `${hurufKolom(c)}${r + 1}`;
        const angka = angkaAman(nilai);
        if (angka !== null) selXml.push(`<c r="${ref}"><v>${esc(angka)}</v></c>`);
        else selXml.push(`<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${esc(nilai)}</t></is></c>`);
        sel++;
      }
      barisXml.push(`<row r="${r + 1}">${selXml.join('')}</row>`);
    }
    isiLembar.push(`${XML_HEAD}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<sheetData>${barisXml.join('')}</sheetData></worksheet>`);
  }
  const nomor = namaLembarDaftar.map((_, i) => i + 1);
  const entri: ZipEntry[] = [
    {
      path: '[Content_Types].xml',
      data: toUtf8(`${XML_HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
${nomor.map((n) => `<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`),
    },
    {
      path: '_rels/.rels',
      data: toUtf8(`${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    },
    {
      path: 'xl/_rels/workbook.xml.rels',
      data: toUtf8(`${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${nomor.map((n) => `<Relationship Id="rId${n}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${n}.xml"/>`).join('')}</Relationships>`),
    },
    {
      path: 'xl/workbook.xml',
      data: toUtf8(`${XML_HEAD}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"
xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets>${namaLembarDaftar.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`),
    },
    ...nomor.map((n) => ({ path: `xl/worksheets/sheet${n}.xml`, data: toUtf8(isiLembar[n - 1]) })),
  ];
  return { bytes: await buildZip(entri.map((e) => ({ path: zipPath(e.path), data: e.data }))), sel, lembar: namaLembarDaftar };
}

/** Baris → XLSX satu lembar (inline string, tanpa sharedStrings supaya tetap kecil). */
export async function barisKeXlsx(rows: string[][], namaSheet = 'Data'): Promise<{ bytes: Uint8Array; sel: number }> {
  const hasil = await sheetsKeXlsx([{ nama: namaSheet, rows }]);
  return { bytes: hasil.bytes, sel: hasil.sel };
}
