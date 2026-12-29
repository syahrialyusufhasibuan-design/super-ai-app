// Uji skrip pemulihan situs Tiens untuk clone baru.
// Jalankan: node --test tests/siapkan-tiens.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import {
  cadangkanTiens,
  daftarBerkasSitus,
  NAMA_ARSIP,
  NAMA_FOLDER,
  siapkanTiens,
} from '../scripts/siapkan-tiens.mjs';

function folderSementara() {
  return mkdtempSync(path.join(os.tmpdir(), 'tiens-pulih-'));
}

test('cadangkan lalu pulihkan situs lengkap, termasuk nama berspasi dan subfolder', async () => {
  const root = folderSementara();
  try {
    const situs = path.join(root, NAMA_FOLDER);
    mkdirSync(path.join(situs, 'sub halaman'), { recursive: true });
    writeFileSync(path.join(situs, 'index.html'), '<!doctype html><h1>Beranda</h1>');
    writeFileSync(path.join(situs, 'sub halaman', 'halaman uji.html'), '<h1>Subfolder</h1>');

    const cadangan = await cadangkanTiens(root);
    assert.equal(cadangan.ok, true);
    assert.equal(cadangan.halaman, 2);
    assert.equal(cadangan.berkas, 2);
    assert.ok(existsSync(path.join(root, NAMA_ARSIP)));

    rmSync(situs, { recursive: true, force: true });
    const hasil = await siapkanTiens({ root });
    assert.equal(hasil.ok, true);
    assert.equal(hasil.halaman, 2);
    assert.equal(hasil.dilewati, 0);
    assert.equal(
      readFileSync(path.join(situs, 'sub halaman', 'halaman uji.html'), 'utf8'),
      '<h1>Subfolder</h1>',
    );

    // Folder yang sudah berisi halaman tidak ditimpa tanpa --timpa.
    const ulang = await siapkanTiens({ root });
    assert.equal(ulang.ok, true);
    assert.equal(ulang.sudahAda, true);
    const paksa = await siapkanTiens({ root, sumber: path.join(root, NAMA_ARSIP) });
    assert.equal(paksa.ok, false);
    assert.match(paksa.pesan, /--timpa/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('pulihkan arsip berfolder pembungkus dan abaikan entri tidak aman', async () => {
  const root = folderSementara();
  try {
    const zip = new JSZip();
    zip.file('tiens-website 1/index.html', '<h1>Dari arsip</h1>');
    zip.file('tiens-website 1/assets/gaya utama.css', 'body{}');
    zip.file('../jahat.txt', 'jangan ditulis');
    zip.file('__MACOSX/tiens-website/index.html', 'abaikan');
    const arsip = path.join(root, 'arsip-lain.zip');
    writeFileSync(arsip, await zip.generateAsync({ type: 'nodebuffer' }));

    const hasil = await siapkanTiens({ root, sumber: arsip });
    assert.equal(hasil.ok, true);
    const situs = path.join(root, NAMA_FOLDER);
    assert.ok(existsSync(path.join(situs, 'index.html')));
    assert.ok(existsSync(path.join(situs, 'assets', 'gaya utama.css')));
    assert.ok(!existsSync(path.join(situs, NAMA_FOLDER)));
    assert.ok(!existsSync(path.join(path.dirname(root), 'jahat.txt')));
    assert.deepEqual(daftarBerkasSitus(situs).sort(), ['assets/gaya utama.css', 'index.html']);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('pesan pemulihan jelas saat folder dan arsip sama-sama tidak ada', async () => {
  const root = folderSementara();
  try {
    const hasil = await siapkanTiens({ root });
    assert.equal(hasil.ok, false);
    assert.match(hasil.pesan, /Folder tiens-website\/ tidak ditemukan/);
    assert.match(hasil.pesan, /--cadangkan/);
    assert.match(hasil.pesan, /siapkan-tiens\.mjs/);
    assert.equal(existsSync(path.join(root, NAMA_FOLDER)), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
