// Pulihkan folder situs Tiens (tiens-website/) di akar proyek, misalnya di clone baru.
// Jalankan dari akar proyek:
//   node scripts/siapkan-tiens.mjs                              periksa atau pulihkan dari tiens-website.zip
//   node scripts/siapkan-tiens.mjs --dari jalur/ke/arsip.zip    pulihkan dari arsip tertentu
//   node scripts/siapkan-tiens.mjs --cadangkan                  buat tiens-website.zip dari folder yang ada
// Tambahkan --timpa untuk menimpa berkas situs yang sudah ada.
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import JSZip from 'jszip';

export const NAMA_FOLDER = 'tiens-website';
export const NAMA_ARSIP = 'tiens-website.zip';
const AKAR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FOLDER_ASET = new Set(['assets', 'images', 'img', 'css', 'js', 'fonts', 'media', 'static', 'public', 'src', 'pages']);

/** Daftar berkas relatif (garis miring maju) di dalam folder situs. */
export function daftarBerkasSitus(dir, prefix = '') {
  const out = [];
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '.git' || entry.name === 'node_modules') continue;
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...daftarBerkasSitus(path.join(dir, entry.name), rel));
    else if (entry.isFile()) out.push(rel);
  }
  return out;
}

const hitungHalaman = (berkas) => berkas.filter((f) => /\.html?$/i.test(f));

/** Buat arsip zip dari folder tiens-website/ yang ada. */
export async function cadangkanTiens(root = AKAR, tujuan = path.join(root, NAMA_ARSIP)) {
  const sumber = path.join(root, NAMA_FOLDER);
  if (!existsSync(sumber) || !statSync(sumber).isDirectory()) {
    return { ok: false, pesan: `Folder ${NAMA_FOLDER}/ tidak ditemukan di ${root}. Tidak ada yang bisa dicadangkan.` };
  }
  const berkas = daftarBerkasSitus(sumber);
  const halaman = hitungHalaman(berkas);
  if (!halaman.length) {
    return { ok: false, pesan: `Folder ${NAMA_FOLDER}/ belum berisi halaman HTML.` };
  }
  const zip = new JSZip();
  for (const rel of berkas) zip.file(`${NAMA_FOLDER}/${rel}`, readFileSync(path.join(sumber, rel)));
  const buffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
  writeFileSync(tujuan, buffer);
  return { ok: true, tujuan, berkas: berkas.length, halaman: halaman.length, ukuran: buffer.length };
}

/** Buang folder pembungkus arsip (mis. "tiens-website/" atau "tiens-website 1/") bila ada. */
function prefixPembungkus(nama) {
  if (!nama.length) return '';
  const halaman = nama.filter((n) => /\.html?$/i.test(n));
  if (!halaman.length) return '';
  // Semua halaman HTML harus berada di bawah satu folder induk yang sama.
  if (halaman.some((n) => !n.includes('/'))) return '';
  const atas = new Set(halaman.map((n) => n.split('/')[0]));
  if (atas.size !== 1) return '';
  const top = [...atas][0];
  if (/^tiens[-_ ]?website\b/i.test(top)) return `${top}/`;
  if (FOLDER_ASET.has(top.toLowerCase())) return '';
  return `${top}/`;
}

/** Siapkan folder tiens-website/ dari arsip zip (default: tiens-website.zip di akar proyek). */
export async function siapkanTiens({ root = AKAR, sumber, timpa = false } = {}) {
  const tujuanFolder = path.join(root, NAMA_FOLDER);
  const adaFolder = existsSync(tujuanFolder) && statSync(tujuanFolder).isDirectory();
  const berkasAda = adaFolder ? daftarBerkasSitus(tujuanFolder) : [];
  if (berkasAda.length && hitungHalaman(berkasAda).length) {
    if (!sumber) return { ok: true, sudahAda: true, berkas: berkasAda.length, halaman: hitungHalaman(berkasAda).length };
    if (!timpa) {
      return {
        ok: false,
        pesan: `Folder ${NAMA_FOLDER}/ sudah ada. Jalankan dengan --timpa bila memang ingin menimpa berkas situs.`,
      };
    }
  }
  if (berkasAda.length && !timpa) {
    return {
      ok: false,
      pesan: `Folder ${NAMA_FOLDER}/ sudah ada tetapi belum berisi halaman HTML. Jalankan dengan --timpa untuk menulis arsip ke folder itu.`,
    };
  }

  const arsip = sumber ? path.resolve(sumber) : path.join(root, NAMA_ARSIP);
  if (!existsSync(arsip) || !statSync(arsip).isFile()) {
    return {
      ok: false,
      pesan: [
        `Folder ${NAMA_FOLDER}/ tidak ditemukan dan arsip tidak ada di ${arsip}.`,
        'Cara memulihkan di clone baru:',
        '1. Di mesin lama, buat arsip: node scripts/siapkan-tiens.mjs --cadangkan',
        `   lalu salin ${NAMA_ARSIP} ke akar proyek ini.`,
        `2. Jalankan: node scripts/siapkan-tiens.mjs`,
        `   atau tunjuk arsip lain: node scripts/siapkan-tiens.mjs --dari jalur/ke/arsip.zip`,
        `Atau salin langsung folder ${NAMA_FOLDER}/ dari mesin lama ke akar proyek ini.`,
      ].join('\n'),
    };
  }

  const zip = await JSZip.loadAsync(readFileSync(arsip));
  const entri = [];
  const dilewati = [];
  for (const [nama, item] of Object.entries(zip.files)) {
    if (item.dir) continue;
    const bersih = nama.replace(/\\/g, '/').replace(/^\.\//, '');
    const potong = bersih.split('/');
    const dasar = potong[potong.length - 1];
    const tidakAman =
      !bersih ||
      bersih.startsWith('/') ||
      /^[a-zA-Z]:/.test(bersih) ||
      potong.some((b) => b === '..' || b === '') ||
      bersih.startsWith('__MACOSX/') ||
      dasar === '.DS_Store' ||
      dasar === 'Thumbs.db';
    if (tidakAman) {
      dilewati.push(nama);
      continue;
    }
    entri.push({ nama: bersih, item });
  }
  const prefix = prefixPembungkus(entri.map((e) => e.nama));
  const rencana = [];
  for (const { nama, item } of entri) {
    if (prefix && !nama.startsWith(prefix)) {
      dilewati.push(nama);
      continue;
    }
    const rel = prefix ? nama.slice(prefix.length) : nama;
    if (!rel) continue;
    const target = path.resolve(tujuanFolder, rel);
    if (target !== tujuanFolder && !target.startsWith(`${tujuanFolder}${path.sep}`)) {
      dilewati.push(nama);
      continue;
    }
    rencana.push({ rel, target, item });
  }
  if (!rencana.length) {
    return { ok: false, pesan: `Arsip ${path.basename(arsip)} tidak berisi berkas situs yang bisa dipulihkan.` };
  }

  for (const { target, item } of rencana) {
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, await item.async('nodebuffer'));
  }
  const berkas = daftarBerkasSitus(tujuanFolder);
  const halaman = hitungHalaman(berkas);
  if (!halaman.length) {
    return { ok: false, pesan: `Arsip ${path.basename(arsip)} berhasil dibongkar, tetapi tidak berisi halaman HTML.` };
  }
  return {
    ok: true,
    sudahAda: false,
    berkas: berkas.length,
    halaman: halaman.length,
    dilewati: dilewati.length,
    dari: arsip,
  };
}

const CARA_PAKAI = [
  'Pemakaian:',
  '  node scripts/siapkan-tiens.mjs                              periksa atau pulihkan dari tiens-website.zip',
  '  node scripts/siapkan-tiens.mjs --dari jalur/ke/arsip.zip    pulihkan dari arsip tertentu',
  '  node scripts/siapkan-tiens.mjs --cadangkan                  buat tiens-website.zip dari folder yang ada',
  '  Tambahkan --timpa untuk menimpa berkas situs yang sudah ada.',
].join('\n');

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) {
    console.log(CARA_PAKAI);
    return;
  }
  const timpa = args.includes('--timpa');
  if (args.includes('--cadangkan')) {
    const hasil = await cadangkanTiens(AKAR);
    if (!hasil.ok) {
      console.error(hasil.pesan);
      process.exitCode = 1;
      return;
    }
    console.log(`Arsip dibuat: ${path.relative(AKAR, hasil.tujuan) || hasil.tujuan} (${hasil.berkas} berkas, ${hasil.halaman} halaman HTML, ${Math.round(hasil.ukuran / 1024)} KB).`);
    console.log('Salin arsip itu ke akar proyek clone baru, lalu jalankan: node scripts/siapkan-tiens.mjs');
    return;
  }
  const iDari = args.indexOf('--dari');
  const sumber = iDari >= 0 ? args[iDari + 1] : undefined;
  if (iDari >= 0 && (!sumber || sumber.startsWith('--'))) {
    console.error('--dari butuh jalur ke arsip zip.');
    console.error(CARA_PAKAI);
    process.exitCode = 1;
    return;
  }
  const hasil = await siapkanTiens({ root: AKAR, sumber, timpa });
  if (!hasil.ok) {
    console.error(hasil.pesan);
    process.exitCode = 1;
    return;
  }
  if (hasil.sudahAda) {
    console.log(`Folder ${NAMA_FOLDER}/ sudah tersedia (${hasil.halaman} halaman HTML, ${hasil.berkas} berkas).`);
    return;
  }
  console.log(`Folder ${NAMA_FOLDER}/ dipulihkan: ${hasil.halaman} halaman HTML, ${hasil.berkas} berkas.`);
  if (hasil.dilewati) console.log(`${hasil.dilewati} entri arsip dilewati karena tidak aman atau bukan berkas situs.`);
  console.log('Jalankan ulang dev server bila sedang berjalan, lalu muat ulang Studio Website Tiens.');
}

const dijalankanLangsung = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (dijalankanLangsung) await main();
