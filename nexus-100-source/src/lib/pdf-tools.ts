/**
 * pdf-tools — perkakas PDF ala iLovePDF, semuanya jalan di perangkat.
 * Berkas tidak pernah meninggalkan browser: tidak ada layanan unggah,
 * tidak ada API key. Yang dipakai hanya pdf-lib + canvas + CompressionStream.
 *
 * Aturan penting: tidak ada API DOM di scope modul (modul ini ikut terbaca
 * saat pratinjau server), dan pdf-lib dimuat dinamis supaya bundel awal tetap kecil.
 */

export interface PdfHasil {
  name: string;
  blob: Blob;
  note: string;
}

export interface PdfInfo {
  halaman: number;
  byte: number;
  ukuran: string;
  judul: string;
  penulis: string;
  terenkripsi: boolean;
  versi: string;
}

export type PosisiWatermark = 'miring-tengah' | 'tengah' | 'atas' | 'bawah';
export type PosisiNomor = 'bawah-tengah' | 'bawah-kanan' | 'bawah-kiri' | 'atas-tengah' | 'atas-kanan' | 'atas-kiri';

export interface OpsiKompres {
  /** Kualitas JPEG saat gambar ditulis ulang, 0.4–0.92. */
  kualitas: number;
  /** Sisi terpanjang gambar diturunkan sampai nilai ini (px). */
  maksSisi: number;
  /** Stream teks yang belum termampat dibungkus FlateDecode. */
  padatkanTeks: boolean;
}

const tanpaEkstensi = (nama: string) => (nama.includes('.') ? nama.slice(0, nama.lastIndexOf('.')) : nama) || 'dokumen';

const berkasKeByte = async (f: File | Blob): Promise<Uint8Array> => new Uint8Array(await f.arrayBuffer());

const byteKeBerkas = (bytes: Uint8Array, nama: string): File =>  new File([bytes.slice() as unknown as BlobPart], nama, { type: 'application/pdf' });

const angkaObjek = (v: unknown): number | null => {
  const f = (v as { asNumber?: () => number } | undefined)?.asNumber;
  return typeof f === 'function' ? (v as { asNumber: () => number }).asNumber() : null;
};

const hasilPdf = (bytes: Uint8Array, nama: string, note: string): PdfHasil => ({
  name: nama.endsWith('.pdf') ? nama : `${nama}.pdf`,
  blob: new Blob([bytes.slice() as unknown as BlobPart], { type: 'application/pdf' }),
  note,
});

const persen = (sebelum: number, sesudah: number) =>
  sebelum > 0 ? `${Math.max(0, Math.round((1 - sesudah / sebelum) * 100))}% hemat` : 'ukuran nol';

const labelUkuran = (n: number) =>
  n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(2)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;

/** Deflate format zlib — sama yang dimaksud /Filter /FlateDecode di PDF. */
async function deflate(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof CompressionStream === 'undefined') return bytes;
  const stream = new Blob([bytes.slice() as unknown as BlobPart]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function muatLib() {
  const lib = await import('pdf-lib');
  return lib;
}

/** Muat PDF dengan toleransi: berkas terkunci kata-sandi baca tidak bisa dibuka, dan itu dikatakan apa adanya. */
async function muatPdf(sumber: File | Blob, nama = 'dokumen.pdf') {
  const { PDFDocument } = await muatLib();
  const bytes = await berkasKeByte(sumber);
  if (!bytes.length) throw new Error('Berkas kosong.');
  const kepala = new TextDecoder('latin1').decode(bytes.subarray(0, 5));
  if (kepala !== '%PDF-') throw new Error(`Berkas "${nama}" bukan PDF (awalannya "${kepala}").`);
  let doc;
  try {
    doc = await PDFDocument.load(bytes, { ignoreEncryption: false });
  } catch (e) {
    const pesan = String((e as Error)?.message || e);
    if (/encrypt/i.test(pesan)) {
      throw new Error('PDF ini terkunci kata-sandi. Lepas kuncinya lebih dulu (buka di pembaca PDF → simpan tanpa kunci), baru perkakas ini bisa menyentuh isinya.');
    }
    throw new Error(`PDF tidak terbaca pdf-lib: ${pesan.split('\n')[0]}`);
  }
  return { doc, bytes };
}

export async function infoPdf(sumber: File | Blob, nama = 'dokumen.pdf'): Promise<PdfInfo> {
  const { doc, bytes } = await muatPdf(sumber, nama);
  const halaman = doc.getPageCount();
  const halamanPdf = doc.getPages();
  const ukuranBaru = halamanPdf.map((p) => {
    const { width, height } = p.getSize();
    return `${Math.round(width)}×${Math.round(height)}`;
  });
  const unik: Record<string, boolean> = {};
  ukuranBaru.forEach((u) => (unik[u] = true));
  const daftar = Object.keys(unik);
  return {
    halaman,
    byte: bytes.length,
    ukuran: daftar.length === 1 ? `${daftar[0]} pt` : `${daftar.slice(0, 3).join(', ')}${daftar.length > 3 ? ` +${daftar.length - 3} lagi` : ''} pt (campuran)`,
    judul: doc.getTitle() || '',
    penulis: doc.getAuthor() || '',
    terenkripsi: false,
    versi: new TextDecoder('latin1').decode(bytes.subarray(0, 8)).match(/%PDF-(\d+\.\d+)/)?.[1] || '?',
  };
}

export async function gabungPdf(berkas: (File | Blob)[], namaKeluar = 'g-abungan'): Promise<PdfHasil> {
  if (!berkas.length) throw new Error('Belum ada PDF untuk digabung.');
  const { PDFDocument } = await muatLib();
  const keluar = await PDFDocument.create();
  const masalah: string[] = [];
  for (const f of berkas) {
    try {
      const bagian = await PDFDocument.load(await berkasKeByte(f), { ignoreEncryption: false });
      const halaman = await keluar.copyPages(bagian, bagian.getPageIndices());
      halaman.forEach((p) => keluar.addPage(p));
    } catch (e) {
      masalah.push(`${(f as File).name || 'berkas'}: ${String((e as Error)?.message || e).split('\n')[0]}`);
    }
  }
  if (!keluar.getPageCount()) throw new Error(`Tidak ada halaman yang bisa digabung — ${masalah.join(' · ') || 'kosong'}`);
  keluar.setProducer('SuperAI Studio · PdfStudio');
  const bytes = await keluar.save();
  const note = `${keluar.getPageCount()} halaman dari ${berkas.length} berkas (${persen(
    berkas.reduce((a, b) => a + b.size, 0),
    bytes.length,
  )})${masalah.length ? ` · dilewati: ${masalah.join('; ')}` : ''}`;
  return hasilPdf(bytes, `${tanpaEkstensi((berkas[0] as File).name || namaKeluar)}-gabung.pdf`, note);
}

/** "1-3,5,9" → [1,2,3,5,9]. Batas dipotong ke jumlah halaman, urutan dinormalkan. */
export function parseRentang(teks: string, maks: number): number[] {
  const keluar: number[] = [];
  const terlihat: Record<number, boolean> = {};
  String(teks || '')
    .split(',')
    .forEach((potong) => {
      const bersih = potong.trim();
      if (!bersih) return;
      const rentang = bersih.match(/^(\d+)\s*[-–]\s*(\d+)$/);
      const tunggal = bersih.match(/^\d+$/);
      if (rentang) {
        let a = Number(rentang[1]);
        let b = Number(rentang[2]);
        if (a > b) {
          const t = a;
          a = b;
          b = t;
        }
        for (let i = a; i <= b; i++) if (i >= 1 && i <= maks && !terlihat[i]) { terlihat[i] = true; keluar.push(i); }
      } else if (tunggal) {
        const i = Number(bersih);
        if (i >= 1 && i <= maks && !terlihat[i]) { terlihat[i] = true; keluar.push(i); }
      } else {
        throw new Error(`Rentang "${bersih}" tidak dipahami. Pakai contoh: 1-3, 5, 7-9`);
      }
    });
  if (!keluar.length) throw new Error('Tidak ada halaman yang cocok dari rentang itu.');
  return keluar.sort((a, b) => a - b);
}

export type ModePisah = 'halaman' | 'kelompok' | 'ambil' | 'buang';

export async function pisahPdf(
  sumber: File | Blob,
  mode: ModePisah,
  rentang = '',
  namaAsli = 'dokumen.pdf',
): Promise<PdfHasil[]> {
  const { PDFDocument } = await muatLib();
  const { doc, bytes } = await muatPdf(sumber, namaAsli);
  const total = doc.getPageCount();
  const dasar = tanpaEkstensi(namaAsli);
  const keluar: PdfHasil[] = [];

  const salin = async (indeks: number[], nama: string) => {
    const target = await PDFDocument.create();
    const halaman = await target.copyPages(doc, indeks);
    halaman.forEach((p) => target.addPage(p));
    target.setProducer('SuperAI Studio · PdfStudio');
    const hasil = await target.save();
    keluar.push(hasilPdf(hasil, nama, `${indeks.length} halaman · ${labelUkuran(hasil.length)} (berkas asal ${labelUkuran(bytes.length)})`));
  };

  if (total === 1 && mode !== 'buang') throw new Error('PDF ini cuma 1 halaman — tidak ada yang bisa dipisahkan.');

  if (mode === 'halaman') {
    for (let i = 0; i < total; i++) await salin([i], `${dasar}-${String(i + 1).padStart(2, '0')}.pdf`);
    return keluar;
  }
  if (mode === 'kelompok') {
    const kelompok = String(rentang || '')
      .split(/[,;]/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!kelompok.length) throw new Error('Isi kelompok halaman, contoh: 1-3, 4-6, 7');
    for (let k = 0; k < kelompok.length; k++) {
      const halaman = parseRentang(kelompok[k], total);
      await salin(halaman.map((n) => n - 1), `${dasar}-${kelompok[k].replace(/[^0-9-]/g, '')}.pdf`);
    }
    return keluar;
  }
  if (mode === 'ambil') {
    const halaman = parseRentang(rentang, total);
    await salin(halaman.map((n) => n - 1), `${dasar}-hal-${rentang.replace(/[^0-9,-]/g, '')}.pdf`);
    return keluar;
  }
  const buang: Record<number, boolean> = {};
  parseRentang(rentang, total).forEach((n) => (buang[n] = true));
  const sisa: number[] = [];
  for (let i = 1; i <= total; i++) if (!buang[i]) sisa.push(i - 1);
  if (!sisa.length) throw new Error('Semua halaman terbuang — rentangnya terlalu lebar.');
  await salin(sisa, `${dasar}-tanpa-${rentang.replace(/[^0-9,-]/g, '')}.pdf`);
  return keluar;
}

export async function putarPdf(sumber: File | Blob, derajat: 90 | 180 | 270, namaAsli = 'dokumen.pdf'): Promise<PdfHasil> {
  const { doc, bytes } = await muatPdf(sumber, namaAsli);
  const { degrees } = await muatLib();
  const halaman = doc.getPages();
  halaman.forEach((p) => {
    const lama = p.getRotation().angle % 360;
    p.setRotation(degrees(((lama + derajat) % 360 + 360) % 360));
  });
  const bytesKeluar = await doc.save();
  return hasilPdf(bytesKeluar, `${tanpaEkstensi(namaAsli)}-putar-${derajat}.pdf`, `${halaman.length} halaman diputar ${derajat}° (${persen(bytes.length, bytesKeluar.length)})`);
}

/**
 * Titik gambar pada ruang PDF yang belum dirotasi, supaya teks selalu tegak dan benar-benar
 * di sudut yang dimaksud. Halaman dengan /Rotate s ditampilkan dengan memutar isi searah jarum
 * jam, jadi sudut teks harus +s agar hasil akhirnya 0°.
 */
function letakRotasi(
  lebar: number,
  tinggi: number,
  sudut: number,
  xLihat: number,
  yLihat: number,
  lebarTeks: number,
  tinggiTeks: number,
  kemiringan = 0,
): { x: number; y: number; putar: number } {
  const s = ((sudut % 360) + 360) % 360;
  // Kotak yang terlihat setelah halaman dirotasi.
  const kanvasW = s === 90 || s === 270 ? tinggi : lebar;
  const kanvasH = s === 90 || s === 270 ? lebar : tinggi;
  const rad = (kemiringan * Math.PI) / 180;
  const cosA = Math.abs(Math.cos(rad));
  const sinA = Math.abs(Math.sin(rad));
  // Kotak pembungkus teks yang dimiringkan, tetap dipusat pada titik yang diminta.
  const lebarKotak = kemiringan ? lebarTeks * cosA + tinggiTeks * sinA : lebarTeks;
  const tinggiKotak = kemiringan ? lebarTeks * sinA + tinggiTeks * cosA : tinggiTeks;
  const tengahX = xLihat + lebarTeks / 2;
  const tengahY = yLihat + tinggiTeks / 2;
  let dx = kemiringan ? tengahX - lebarKotak / 2 : xLihat;
  let dy = kemiringan ? tengahY - tinggiKotak / 2 : yLihat;
  if (dx + lebarKotak > kanvasW) dx = kanvasW - lebarKotak;
  if (dy + tinggiKotak > kanvasH) dy = kanvasH - tinggiTeks;
  if (dx < 0) dx = 0;
  if (dy < 0) dy = 0;
  // (dx, dy) = pojok kiri-bawah teks pada ruang yang terlihat; balik pemetaan rotasi halaman.
  if (s === 0) return { x: dx, y: dy, putar: s + kemiringan };
  if (s === 90) return { x: lebar - dy, y: dx, putar: s + kemiringan };
  if (s === 180) return { x: lebar - dx, y: tinggi - dy, putar: s + kemiringan };
  return { x: dy, y: tinggi - dx, putar: s + kemiringan };
}

export async function nomorHalaman(
  sumber: File | Blob,
  opsi: { posisi: PosisiNomor; format: string; mulaiDari: number; ukuran: number },
  namaAsli = 'dokumen.pdf',
): Promise<PdfHasil> {
  const { doc, bytes } = await muatPdf(sumber, namaAsli);
  const { StandardFonts, rgb, degrees } = await muatLib();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const halaman = doc.getPages();
  const total = halaman.length;
  const margin = 28;
  let nomor = Math.max(1, Math.round(opsi.mulaiDari || 1));
  let contohAwal = '';
  let contohAkhir = '';
  for (const p of halaman) {
    const teks = String(opsi.format || '{n}')
      .replace(/{n}/g, String(nomor))
      .replace(/{total}/g, String(total))
      .replace(/{nama}/g, tanpaEkstensi(namaAsli));
    if (!contohAwal) contohAwal = teks;
    contohAkhir = teks;
    const ukuran = opsi.ukuran || 10;
    const lebarTeks = font.widthOfTextAtSize(teks, ukuran);
    const tinggiTeks = font.heightAtSize(ukuran);
    const { width, height } = p.getSize();
    const s = ((p.getRotation().angle % 360) + 360) % 360;
    const kanvasW = s === 90 || s === 270 ? height : width;
    const kanvasH = s === 90 || s === 270 ? width : height;
    let x = 0;
    let y = 0;
    if (/^bawah/.test(opsi.posisi)) y = margin;
    else y = kanvasH - margin - tinggiTeks;
    if (/tengah$/.test(opsi.posisi)) x = (kanvasW - lebarTeks) / 2;
    else if (/kanan$/.test(opsi.posisi)) x = kanvasW - margin - lebarTeks;
    else x = margin;
    const letak = letakRotasi(width, height, s, x, y, lebarTeks, tinggiTeks);
    p.drawText(teks, {
      x: letak.x,
      y: letak.y,
      size: ukuran,
      font,
      color: rgb(0.25, 0.28, 0.33),
      rotate: degrees(letak.putar),
    });
    nomor++;
  }
  const bytesKeluar = await doc.save();
  const contoh = total > 1 ? `"${contohAwal}" … "${contohAkhir}"` : `"${contohAwal}"`;
  return hasilPdf(bytesKeluar, `${tanpaEkstensi(namaAsli)}-nomor.pdf`, `${total} halaman diberi nomor ${contoh} di ${opsi.posisi.replace(/-/g, ' ')} (${persen(bytes.length, bytesKeluar.length)})`);
}

export async function watermarkPdf(
  sumber: File | Blob,
  opsi: { teks: string; posisi: PosisiWatermark; ukuran: number; opacity: number },
  namaAsli = 'dokumen.pdf',
): Promise<PdfHasil> {
  if (!opsi.teks.trim()) throw new Error('Isi teks watermark dulu.');
  const { doc, bytes } = await muatPdf(sumber, namaAsli);
  const { StandardFonts, rgb, degrees } = await muatLib();
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const halaman = doc.getPages();
  const ukuran = Math.max(10, Math.round(opsi.ukuran || 48));
  const opacity = Math.min(0.9, Math.max(0.05, opsi.opacity || 0.18));
  for (const p of halaman) {
    const { width, height } = p.getSize();
    const s = ((p.getRotation().angle % 360) + 360) % 360;
    const kanvasW = s === 90 || s === 270 ? height : width;
    const kanvasH = s === 90 || s === 270 ? width : height;
    const lebarTeks = font.widthOfTextAtSize(opsi.teks, ukuran);
    const tinggiTeks = font.heightAtSize(ukuran);
    let x = (kanvasW - lebarTeks) / 2;
    let y = (kanvasH - tinggiTeks) / 2;
    if (opsi.posisi === 'atas') y = kanvasH - 60 - tinggiTeks;
    if (opsi.posisi === 'bawah') y = 48;
    const kemiringan = opsi.posisi === 'miring-tengah' ? 45 : 0;
    const letak = letakRotasi(width, height, s, x, y, lebarTeks, tinggiTeks, kemiringan);
    p.drawText(opsi.teks, {
      x: letak.x,
      y: letak.y,
      size: ukuran,
      font,
      color: rgb(0.42, 0.45, 0.5),
      opacity,
      rotate: degrees(letak.putar),
    });
  }
  const bytesKeluar = await doc.save();
  return hasilPdf(bytesKeluar, `${tanpaEkstensi(namaAsli)}-wm.pdf`, `${halaman.length} halaman diberi watermark "${opsi.teks}" (${persen(bytes.length, bytesKeluar.length)})`);
}

/**
 * Kompres nyata: gambar JPEG di dalam PDF dibaca ulang, diturunkan resolusinya,
 * ditulis ulang dengan kualitas lebih kecil; stream teks yang belum termampat dibungkus FlateDecode.
 * Kalau hasilnya tidak lebih kecil, berkas asal yang dikembalikan — tidak ada klaim palsu.
 */
export async function kompakPdf(sumber: File | Blob, opsi: OpsiKompres, namaAsli = 'dokumen.pdf'): Promise<PdfHasil> {
  const { doc, bytes } = await muatPdf(sumber, namaAsli);
  const { PDFArray, PDFDict, PDFName, PDFNumber, PDFRawStream, PDFRef } = await muatLib();
  const ctx = doc.context;
  const objek = ctx.enumerateIndirectObjects();
  const kunci = {
    filter: PDFName.of('Filter'),
    sub: PDFName.of('Subtype'),
    w: PDFName.of('Width'),
    h: PDFName.of('Height'),
    cs: PDFName.of('ColorSpace'),
    bpc: PDFName.of('BitsPerComponent'),
    smask: PDFName.of('SMask'),
    dp: PDFName.of('DecodeParms'),
    d: PDFName.of('Decode'),
    type: PDFName.of('Type'),
  };
  const namaFilter = (v: unknown): string[] => {
    if (!v) return [];
    if (v instanceof PDFArray) return v.asArray().map((x) => String(x));
    return [String(v)];
  };
  /**
   * Hanya RGB/kelabu yang aman ditulis ulang lewat canvas. CMYK, Lab, Separation, dan Indexed
   * sengaja dilewati: warna hasilnya bisa bergeser dan canvas tidak menjamin decodenya.
   */
  const warnaBoleh = (v: unknown, kedalaman = 0): boolean => {
    if (!v || kedalaman > 4) return false;
    if (v instanceof PDFRef) return warnaBoleh(ctx.lookup(v), kedalaman + 1);
    if (v instanceof PDFName) return /DeviceRGB|DeviceGray/.test(String(v));
    if (v instanceof PDFArray) {
      const isi = v.asArray();
      const awal = String(isi[0] || '');
      if (/DeviceRGB|DeviceGray/.test(awal)) return true;
      if (/ICCBased/.test(awal)) {
        const s = isi[1];
        const stream = s instanceof PDFRef ? ctx.lookup(s) : s;
        const kamus = stream as { dict?: { get(key: unknown): unknown } } | undefined;
        const n = kamus && kamus.dict ? angkaObjek(kamus.dict.get(PDFName.of('N'))) : null;
        return n === null || n === 3 || n === 1;
      }
      return false;
    }
    return false;
  };
  const angka = (v: unknown): number | null => angkaObjek(v);
  const catatan: string[] = [];
  let gambarKecil = 0;
  let streamTeks = 0;
  let lewat = 0;
  let lewatMasker = 0;
  let batalWarna = 0;

  for (let i = 0; i < objek.length; i++) {
    const ref = objek[i][0];
    const obj = objek[i][1];
    if (!(obj instanceof PDFRawStream)) continue;
    const dict = obj.dict;
    if (!(dict instanceof PDFDict)) continue;
    const filter = namaFilter(dict.get(kunci.filter));
    const tipe = String(dict.get(kunci.type) || '');

    if (tipe.indexOf('ObjStm') >= 0 || tipe.indexOf('XRef') >= 0) continue;

    if (filter.indexOf('/DCTDecode') >= 0) {
      const w = angka(dict.get(kunci.w));
      const h = angka(dict.get(kunci.h));
      if (!w || !h) { lewat++; continue; }
      if (dict.has(kunci.smask) || dict.has(kunci.d)) { lewatMasker++; continue; }
      if (!warnaBoleh(dict.get(kunci.cs))) { batalWarna++; continue; }
      const bpc = angka(dict.get(kunci.bpc));
      if (bpc && bpc !== 8) { batalWarna++; continue; }
      const skala = Math.min(1, opsi.maksSisi / Math.max(w, h));
      const targetW = Math.max(1, Math.round(w * skala));
      const targetH = Math.max(1, Math.round(h * skala));
      if (skala >= 1 && opsi.kualitas >= 0.9) { lewat++; continue; }
      let ulang: Uint8Array | null = null;
      try {
        ulang = await tulisUlangJpeg(obj.contents, w, h, targetW, targetH, opsi.kualitas);
      } catch {
        batalWarna++;
        continue;
      }
      if (!ulang || ulang.length >= obj.contents.length) { lewat++; continue; }
      const baru = dict.clone(ctx);
      baru.set(kunci.w, PDFNumber.of(targetW));
      baru.set(kunci.h, PDFNumber.of(targetH));
      baru.delete(kunci.dp);
      ctx.assign(ref, PDFRawStream.of(baru, ulang));
      gambarKecil++;
      continue;
    }

    if (opsi.padatkanTeks && !filter.length && obj.contents.length > 1024) {
      const kemas = await deflate(obj.contents);
      if (kemas.length < obj.contents.length * 0.9) {
        const baru = dict.clone(ctx);
        baru.set(kunci.filter, PDFName.of('FlateDecode'));
        ctx.assign(ref, PDFRawStream.of(baru, kemas));
        streamTeks++;
      }
    }
  }

  const bytesKeluar = await doc.save({ useObjectStreams: true });
  const lebihKecil = bytesKeluar.length < bytes.length;
  if (gambarKecil) catatan.push(`${gambarKecil} gambar ditulis ulang ≤${opsi.maksSisi}px kualitas ${Math.round(opsi.kualitas * 100)}%`);
  if (streamTeks) catatan.push(`${streamTeks} stream teks dibungkus FlateDecode`);
  if (lewatMasker) catatan.push(`${lewatMasker} gambar dibiarkan (punya masker transparansi/nilai Decode — diturunkan bisa berubah tampilannya)`);
  if (batalWarna) catatan.push(`${batalWarna} gambar dibiarkan (ruang warna CMYK/Lab/berprofil warna — ditulis ulang lewat canvas bisa bergeser warnanya)`);
  if (lewat) catatan.push(`${lewat} bagian sudah cukup kecil`);
  if (lebihKecil && !gambarKecil && !streamTeks) catatan.push('susunan ulang isi PDF (object stream + tabel xref terkompres)');
  if (!catatan.length) catatan.push('tidak ada yang bisa dipadatkan');
  return hasilPdf(
    lebihKecil ? bytesKeluar : bytes,
    `${tanpaEkstensi(namaAsli)}-hemat.pdf`,
    lebihKecil
      ? `${labelUkuran(bytes.length)} → ${labelUkuran(bytesKeluar.length)} (${persen(bytes.length, bytesKeluar.length)}) · ${catatan.join(' · ')}`
      : `Sudah optimal: hasil percobaan ${labelUkuran(bytesKeluar.length)} tidak lebih kecil dari ${labelUkuran(bytes.length)}, jadi berkas asal yang dipakai · ${catatan.join(' · ')}`,
  );
}

/** Decode → gambar → tulis ulang JPEG lewat canvas. Return byte JPEG baru. */
async function tulisUlangJpeg(
  jpeg: Uint8Array,
  sumberW: number,
  sumberH: number,
  targetW: number,
  targetH: number,
  kualitas: number,
): Promise<Uint8Array | null> {
  if (typeof document === 'undefined' || typeof createImageBitmap === 'undefined') {
    throw new Error('Kompresi gambar butuh browser (canvas + createImageBitmap).');
  }
  const bmp = await createImageBitmap(new Blob([jpeg.slice() as unknown as BlobPart], { type: 'image/jpeg' }));
  const kanvas = document.createElement('canvas');
  kanvas.width = targetW;
  kanvas.height = targetH;
  const g = kanvas.getContext('2d');
  if (!g) throw new Error('Canvas 2d tidak tersedia.');
  g.imageSmoothingQuality = 'high';
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, targetW, targetH);
  g.drawImage(bmp, 0, 0, sumberW || bmp.width, sumberH || bmp.height, 0, 0, targetW, targetH);
  if (typeof bmp.close === 'function') bmp.close();
  const blob = await new Promise<Blob | null>((res) => kanvas.toBlob(res, 'image/jpeg', kualitas));
  if (!blob) return null;
  return new Uint8Array(await blob.arrayBuffer());
}

/** Keluarkan gambar yang tertanam di PDF sebagai berkas .jpg sendiri (atau .png untuk stream non-JPEG sederhana). */
export async function ekstrakGambarPdf(
  sumber: File | Blob,
  namaAsli = 'dokumen.pdf',
  maks = 60,
): Promise<{ hasil: PdfHasil[]; catatan: string }> {
  const { doc } = await muatPdf(sumber, namaAsli);
  const { PDFArray, PDFName, PDFNumber, PDFRawStream } = await muatLib();
  const dasar = tanpaEkstensi(namaAsli);
  const keluar: PdfHasil[] = [];
  const masalah: string[] = [];
  const filterDct = '/DCTDecode';
  for (const [ref, obj] of doc.context.enumerateIndirectObjects()) {
    if (keluar.length >= maks) { masalah.push(`dibatasi ${maks} gambar`); break; }
    if (!(obj instanceof PDFRawStream)) continue;
    const dict = obj.dict;
    const f = dict.get(PDFName.of('Filter'));
    const daftar = f ? (f instanceof PDFArray ? f.asArray().map((x) => String(x)) : [String(f)]) : [];
    if (daftar.indexOf(filterDct) >= 0) {
      keluar.push({
        name: `${dasar}-gbr-${String(keluar.length + 1).padStart(2, '0')}.jpg`,
        blob: new Blob([obj.contents.slice() as unknown as BlobPart], { type: 'image/jpeg' }),
        note: `JPEG ${Math.round(obj.contents.length / 1024)} KB (objek ${ref.toString()})`,
      });
      continue;
    }
    const w = angkaObjek(dict.get(PDFName.of('Width')));
    const h = angkaObjek(dict.get(PDFName.of('Height')));
    const cs = String(dict.get(PDFName.of('ColorSpace')) || '');
    const bpc = angkaObjek(dict.get(PDFName.of('BitsPerComponent'))) || 8;
    if (w && h && daftar.indexOf('/FlateDecode') >= 0 && /DeviceRGB|DeviceGray/.test(cs) && bpc === 8 && !dict.get(PDFName.of('DecodeParms'))) {
      try {
        const mentah = await inflate(obj.contents);
        const saluran = cs.indexOf('DeviceGray') >= 0 ? 1 : 3;
        if (mentah.length >= w * h * saluran) {
          const png = await pngDariSample(mentah, w, h, saluran);
          if (png) {
            keluar.push({
              name: `${dasar}-gbr-${String(keluar.length + 1).padStart(2, '0')}.png`,
              blob: new Blob([png.slice() as unknown as BlobPart], { type: 'image/png' }),
              note: `PNG ${w}×${h} dari stream Flate (objek ${ref.toString()})`,
            });
            continue;
          }
        }
      } catch (e) {
        masalah.push(`${ref.toString()}: ${String((e as Error)?.message || e).split('\n')[0]}`);
        continue;
      }
    }
    if (daftar.length && (daftar.join(' ').indexOf('JPX') >= 0 || daftar.join(' ').indexOf('CCITTFax') >= 0 || daftar.join(' ').indexOf('JBIG') >= 0)) {
      masalah.push(`${ref.toString()}: format ${daftar.join(' ')} belum bisa dikeluarkan utuh`);
    }
  }
  if (!keluar.length) {
    throw new Error(`Tidak ada gambar yang bisa dikeluarkan dari PDF ini${masalah.length ? ` — ${masalah.slice(0, 3).join('; ')}` : ' (mungkin murni teks/vektor)'}.`);
  }
  return {
    hasil: keluar,
    catatan: `${keluar.length} gambar${masalah.length ? ` · catatan: ${masalah.slice(0, 4).join('; ')}` : ''}`,
  };
}

async function inflate(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') throw new Error('Perlu DecompressionStream (browser modern).');
  const stream = new Blob([bytes.slice() as unknown as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function pngDariSample(sample: Uint8Array, w: number, h: number, saluran: number): Promise<Uint8Array | null> {
  if (typeof document === 'undefined') return null;
  const kanvas = document.createElement('canvas');
  kanvas.width = w;
  kanvas.height = h;
  const g = kanvas.getContext('2d');
  if (!g) return null;
  const img = g.createImageData(w, h);
  for (let i = 0; i < w * h; i++) {
    if (saluran === 1) {
      const v = sample[i];
      img.data[i * 4] = v;
      img.data[i * 4 + 1] = v;
      img.data[i * 4 + 2] = v;
    } else {
      img.data[i * 4] = sample[i * 3];
      img.data[i * 4 + 1] = sample[i * 3 + 1];
      img.data[i * 4 + 2] = sample[i * 3 + 2];
    }
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const blob = await new Promise<Blob | null>((res) => kanvas.toBlob(res, 'image/png'));
  if (!blob) return null;
  return new Uint8Array(await blob.arrayBuffer());
}

/** Ringkasan isi PDF: jumlah halaman + teks 2 halaman pertama, untuk layar "periksa PDF". */
export async function ringkasPdf(sumber: File | Blob, namaAsli = 'dokumen.pdf'): Promise<{ info: PdfInfo; teks: string }> {
  const info = await infoPdf(sumber, namaAsli);
  let teks = '';
  try {
    const { forge, TARGETS } = await import('@/lib/file-forge');
    const target = TARGETS.pdf.find((t) => t.id === 'pdftxt');
    if (target) {
      const file = sumber instanceof File ? sumber : new File([sumber as Blob], namaAsli, { type: 'application/pdf' });
      const r = await forge(file, target, {});
      teks = (await r.blob.text()).slice(0, 1200);
    }
  } catch {
    teks = '';
  }
  return { info, teks };
}

export { byteKeBerkas };