import JSZip from 'jszip';

/** Blok isi sebuah dokumen Word yang sudah disederhanakan untuk ditampilkan. */
export type BlokDocx =
  | { tipe: 'judul'; level: number; teks: string }
  | { tipe: 'paragraf'; teks: string }
  | { tipe: 'daftar'; teks: string }
  | { tipe: 'tabel'; baris: string[][] };

export interface LembarXlsx {
  nama: string;
  baris: string[][];
  terpotong: boolean;
}

export type HasilDokumen =
  | { jenis: 'docx'; blok: BlokDocx[]; terpotong: boolean }
  | { jenis: 'xlsx'; lembar: LembarXlsx[]; terpotong: boolean };

const MAX_BLOK = 800;
const MAX_TABEL_BARIS = 300;
const MAX_TABEL_KOLOM = 40;
const MAX_SEL = 4000;
const MAX_LEMBAR = 12;
const MAX_BARIS_XLSX = 300;
const MAX_KOLOM_XLSX = 60;

function decodeXml(teks: string): string {
  return teks
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, des: string) => String.fromCodePoint(parseInt(des, 10)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\u00a0/g, ' ');
}

function ambilAtribut(tag: string, nama: string): string {
  const cocok = new RegExp(`\\b${nama}\\s*=\\s*"([^"]*)"`).exec(tag);
  return cocok ? decodeXml(cocok[1]) : '';
}

function potong(teks: string, batas: number): { teks: string; terpotong: boolean } {
  if (teks.length <= batas) return { teks, terpotong: false };
  return { teks: teks.slice(0, batas), terpotong: true };
}

/* ----------------------------- DOCX ----------------------------- */

function teksParagraf(xml: string): string {
  const siap = xml
    .replace(/<w:tab\b[^>]*\/>/g, '\t')
    .replace(/<w:br\b[^>]*\/>/g, '\n')
    .replace(/<w:cr\b[^>]*\/>/g, '\n');
  let hasil = '';
  const pola = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g;
  for (let m = pola.exec(siap); m; m = pola.exec(siap)) hasil += decodeXml(m[1]);
  return hasil.replace(/\n{3,}/g, '\n\n').trim();
}

function bacaTabelDocx(xml: string): string[][] {
  const baris: string[][] = [];
  const polaBaris = /<w:tr\b[^>]*>([\s\S]*?)<\/w:tr>/g;
  for (let m = polaBaris.exec(xml); m && baris.length < MAX_TABEL_BARIS; m = polaBaris.exec(xml)) {
    const sel: string[] = [];
    const polaSel = /<w:tc\b[^>]*>([\s\S]*?)<\/w:tc>/g;
    for (let s = polaSel.exec(m[1]); s && sel.length < MAX_TABEL_KOLOM; s = polaSel.exec(m[1])) {
      const isiParagraf: string[] = [];
      const polaP = /<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g;
      for (let p = polaP.exec(s[1]); p && isiParagraf.length < 60; p = polaP.exec(s[1])) {
        const teks = teksParagraf(p[1]);
        if (teks) isiParagraf.push(potong(teks, MAX_SEL).teks);
      }
      sel.push(isiParagraf.join('\n'));
    }
    if (sel.some((t) => t.trim() !== '')) baris.push(sel);
  }
  return baris;
}

export async function bacaDocx(data: Buffer | Uint8Array): Promise<Extract<HasilDokumen, { jenis: 'docx' }>> {
  const zip = await JSZip.loadAsync(data);
  const berkas = zip.file('word/document.xml');
  if (!berkas) throw new Error('Berkas Word tidak berisi document.xml.');
  const xml = await berkas.async('string');
  const cocokBody = /<w:body\b[^>]*>([\s\S]*)<\/w:body>/.exec(xml);
  const body = cocokBody ? cocokBody[1] : xml;

  const blok: BlokDocx[] = [];
  let terpotong = false;
  const token = /<w:tbl\b[^>]*>[\s\S]*?<\/w:tbl>|<w:p\b[^>]*\/>|<w:p\b[^>]*>[\s\S]*?<\/w:p>/g;
  for (let m = token.exec(body); m; m = token.exec(body)) {
    if (blok.length >= MAX_BLOK) {
      terpotong = true;
      break;
    }
    const potongan = m[0];
    if (potongan.startsWith('<w:tbl')) {
      const baris = bacaTabelDocx(potongan);
      if (baris.length > 0) blok.push({ tipe: 'tabel', baris });
      continue;
    }
    const teks = teksParagraf(potongan);
    if (!teks) continue;
    const { teks: isi, terpotong: dipotong } = potong(teks, MAX_SEL);
    if (dipotong) terpotong = true;

    const gaya = /<w:pStyle\b[^>]*w:val="([^"]+)"/.exec(potongan);
    const namaGaya = gaya ? gaya[1] : '';
    const cocokJudul = /^Heading(\d)$/i.exec(namaGaya);
    if (cocokJudul) {
      blok.push({ tipe: 'judul', level: Math.min(6, Math.max(1, Number(cocokJudul[1]))), teks: isi });
    } else if (namaGaya === 'Title') {
      blok.push({ tipe: 'judul', level: 1, teks: isi });
    } else if (namaGaya === 'Subtitle') {
      blok.push({ tipe: 'judul', level: 2, teks: isi });
    } else if (/<w:numPr\b/.test(potongan)) {
      blok.push({ tipe: 'daftar', teks: isi });
    } else {
      blok.push({ tipe: 'paragraf', teks: isi });
    }
  }
  return { jenis: 'docx', blok, terpotong };
}

/* ----------------------------- XLSX ----------------------------- */

function teksTagT(xml: string): string {
  let hasil = '';
  const pola = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
  for (let m = pola.exec(xml); m; m = pola.exec(xml)) hasil += decodeXml(m[1]);
  return hasil;
}

function indeksKolom(ref: string): number {
  const huruf = /^([A-Za-z]+)/.exec(ref);
  if (!huruf) return -1;
  let n = 0;
  for (const c of huruf[1].toUpperCase()) n = n * 26 + (c.charCodeAt(0) - 64);
  return n - 1;
}

function nilaiSel(xml: string, tipe: string, shared: string[]): string {
  if (tipe === 'inlineStr') return teksTagT(xml);
  const cocokV = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(xml);
  const v = cocokV ? decodeXml(cocokV[1]) : '';
  if (tipe === 's') {
    const i = Number.parseInt(v, 10);
    return Number.isFinite(i) && shared[i] !== undefined ? shared[i] : '';
  }
  if (tipe === 'b') return v === '1' ? 'BENAR' : v === '0' ? 'SALAH' : v;
  if (tipe === 'e') return v;
  if (tipe === 'str') return v;
  if (v) return v;
  const cocokF = /<f\b[^>]*>([\s\S]*?)<\/f>/.exec(xml);
  return cocokF ? `=${decodeXml(cocokF[1])}` : '';
}

function bacaLembar(xml: string, shared: string[]): { baris: string[][]; terpotong: boolean } {
  let terpotong = false;
  const cocokData = /<sheetData\b[^>]*>([\s\S]*?)<\/sheetData>/.exec(xml);
  const data = cocokData ? cocokData[1] : '';
  const baris: string[][] = [];
  const polaBaris = /<row\b[^>]*\/>|<row\b[^>]*>([\s\S]*?)<\/row>/g;
  for (let m = polaBaris.exec(data); m; m = polaBaris.exec(data)) {
    if (baris.length >= MAX_BARIS_XLSX) {
      terpotong = true;
      break;
    }
    const isiBaris = m[1] ?? '';
    if (!isiBaris) continue;
    const sel: string[] = [];
    const polaSel = /<c\b[^>]*\/>|<c\b[^>]*>([\s\S]*?)<\/c>/g;
    for (let s = polaSel.exec(isiBaris); s; s = polaSel.exec(isiBaris)) {
      const potongan = s[0];
      const tag = /^<c\b[^>]*>/.exec(potongan)?.[0] ?? potongan;
      const kolom = indeksKolom(ambilAtribut(tag, 'r'));
      if (kolom < 0 || kolom >= MAX_KOLOM_XLSX) {
        if (kolom >= MAX_KOLOM_XLSX) terpotong = true;
        continue;
      }
      const tipe = ambilAtribut(tag, 't');
      const teks = potong(nilaiSel(s[1] ?? '', tipe, shared), MAX_SEL);
      if (teks.terpotong) terpotong = true;
      while (sel.length < kolom) sel.push('');
      sel[kolom] = teks.teks;
    }
    if (sel.some((t) => t.trim() !== '')) baris.push(sel);
  }
  // Rapikan: semua baris punya jumlah kolom yang sama, lalu buang kolom kosong di kiri/kanan.
  const lebar = baris.reduce((n, b) => Math.max(n, b.length), 0);
  for (const b of baris) while (b.length < lebar) b.push('');
  let kiri = lebar;
  let kanan = -1;
  for (const b of baris) {
    for (let i = 0; i < b.length; i++) {
      if (b[i].trim() !== '') {
        if (i < kiri) kiri = i;
        if (i > kanan) kanan = i;
      }
    }
  }
  if (kanan >= 0) {
    for (const b of baris) {
      b.length = kanan + 1;
      if (kiri > 0) b.splice(0, kiri);
    }
  }
  return { baris, terpotong };
}

export async function bacaXlsx(data: Buffer | Uint8Array): Promise<Extract<HasilDokumen, { jenis: 'xlsx' }>> {
  const zip = await JSZip.loadAsync(data);
  const berkasWb = zip.file('xl/workbook.xml');
  if (!berkasWb) throw new Error('Berkas Excel tidak berisi workbook.xml.');
  const wb = await berkasWb.async('string');

  // Peta r:id -> path berkas lembar dari relasi workbook.
  const petaRel = new Map<string, string>();
  const berkasRel = zip.file('xl/_rels/workbook.xml.rels');
  if (berkasRel) {
    const rels = await berkasRel.async('string');
    const polaRel = /<Relationship\b[^>]*>/g;
    for (let m = polaRel.exec(rels); m; m = polaRel.exec(rels)) {
      const id = ambilAtribut(m[0], 'Id');
      const target = ambilAtribut(m[0], 'Target');
      if (!id || !target) continue;
      let path = target.replace(/^\/+/, '');
      if (!path.startsWith('xl/')) path = `xl/${path}`;
      petaRel.set(id, path);
    }
  }

  // String bersama (sharedStrings) dipakai lintas lembar.
  const shared: string[] = [];
  const berkasShared = zip.file('xl/sharedStrings.xml');
  if (berkasShared) {
    const xml = await berkasShared.async('string');
    const polaSi = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
    for (let m = polaSi.exec(xml); m; m = polaSi.exec(xml)) shared.push(teksTagT(m[1]));
  }

  const lembar: LembarXlsx[] = [];
  let terpotong = false;
  const daftar: { nama: string; rid: string }[] = [];
  const polaSheet = /<sheet\b[^>]*>/g;
  for (let m = polaSheet.exec(wb); m; m = polaSheet.exec(wb)) {
    const nama = ambilAtribut(m[0], 'name');
    const rid = ambilAtribut(m[0], 'r:id');
    if (nama && rid) daftar.push({ nama, rid });
  }

  if (daftar.length === 0) throw new Error('Berkas Excel tidak berisi lembar.');
  for (const item of daftar) {
    if (lembar.length >= MAX_LEMBAR) {
      terpotong = true;
      break;
    }
    const path = petaRel.get(item.rid) ?? `xl/worksheets/sheet${lembar.length + 1}.xml`;
    const berkas = zip.file(path);
    if (!berkas) {
      lembar.push({ nama: item.nama, baris: [], terpotong: false });
      continue;
    }
    const hasil = bacaLembar(await berkas.async('string'), shared);
    if (hasil.terpotong) terpotong = true;
    lembar.push({ nama: item.nama, baris: hasil.baris, terpotong: hasil.terpotong });
  }

  return { jenis: 'xlsx', lembar, terpotong };
}
