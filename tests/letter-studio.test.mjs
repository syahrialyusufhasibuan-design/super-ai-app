// Uji Studio Surat: tampil/sembunyi kop, validasi logo, dan baris kop di ekspor.
// Jalankan: node --test tests/letter-studio.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function resolveTs(base) {
  if (existsSync(base) && path.extname(base)) return base;
  if (existsSync(`${base}.ts`)) return `${base}.ts`;
  if (existsSync(path.join(base, 'index.ts'))) return path.join(base, 'index.ts');
  return null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      const file = resolveTs(path.join(ROOT, 'src', specifier.slice(2)));
      if (file) return { url: pathToFileURL(file).href, shortCircuit: true };
    }
    if ((specifier.startsWith('./') || specifier.startsWith('../')) && context.parentURL?.startsWith('file:')) {
      const base = path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier);
      if (!path.extname(base)) {
        const file = resolveTs(base);
        if (file) return { url: pathToFileURL(file).href, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
});

const letter = await import('../src/lib/letter-studio.ts');

const validLogo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO7Zx2kAAAAASUVORK5CYII=';

test('tanda tangan valid dipertahankan dan yang tidak valid dibuang oleh cleanLetter', () => {
  const base = letter.defaultLetter();
  assert.equal(letter.cleanLetter({ ...base, ttdLogo: validLogo }).draft.ttdLogo, validLogo);
  assert.equal(letter.cleanLetter({ ...base, ttdLogo: 'data:image/webp;base64,AAAA' }).draft.ttdLogo, '');
  assert.equal(letter.cleanLetter({ ...base, ttdLogo: 'data:image/png;base64,@@@' }).draft.ttdLogo, '');
  assert.equal(letter.cleanLetter({ ...base, ttdLogo: `data:image/png;base64,${'A'.repeat(70_000)}` }).draft.ttdLogo, '');
  // Alias dari proyek lama tetap diterima.
  assert.equal(letter.cleanLetter({ ...base, signature: validLogo }).draft.ttdLogo, validLogo);
});

test('tanda tangan muncul di pratinjau HTML saat ada dan hilang saat dihapus', () => {
  const base = letter.defaultLetter();
  const html = letter.letterToHtml({ ...base, ttdLogo: validLogo });
  assert.match(html, /<img class="ttd-img" src="data:image\/png;base64,/);
  assert.doesNotMatch(letter.letterToHtml({ ...base, ttdLogo: '' }), /ttd-img" src=/);
});

test('kop surat tampil saat kopAktif true dan hilang saat false', () => {
  const on = letter.defaultLetter();
  const htmlOn = letter.letterToHtml(on);
  assert.match(htmlOn, /<header class="kop kop-/);

  const off = { ...on, kopAktif: false };
  const htmlOff = letter.letterToHtml(off);
  assert.doesNotMatch(htmlOff, /<header class="kop kop-/);
});

test('logo valid dipertahankan dan logo tidak valid dibuang oleh cleanLetter', () => {
  const base = letter.defaultLetter();
  const withValid = letter.cleanLetter({ ...base, kopLogo: validLogo });
  assert.equal(withValid.draft.kopLogo, validLogo);

  const withInvalid = letter.cleanLetter({ ...base, kopLogo: 'data:image/png;base64,@@@' });
  assert.equal(withInvalid.draft.kopLogo, '');
});

test('logo tampil sebagai img di kop saat ada logo valid', () => {
  const draft = { ...letter.defaultLetter(), kopLogo: validLogo };
  const html = letter.letterToHtml(draft);
  assert.match(html, /<img class="logo" src="data:image\/png;base64,/);
});

test('inisial instansi tampil saat tidak ada logo', () => {
  const draft = { ...letter.defaultLetter(), kopLogo: '' };
  const html = letter.letterToHtml(draft);
  assert.match(html, /<div class="mark">/);
});

test('baris kop ikut di markdown dan docx text saat kop aktif', () => {
  const draft = { ...letter.defaultLetter(), kopAktif: true, namaInstansi: 'Instansi Uji', alamatInstansi: 'Alamat Uji', kontakInstansi: 'Kontak Uji' };
  const md = letter.letterToMarkdown(draft);
  assert.match(md, /# Instansi Uji/);
  assert.match(md, /Alamat Uji/);
  assert.match(md, /Kontak Uji/);

  const docx = letter.letterToDocxText(draft);
  assert.match(docx, /Instansi Uji/);
  assert.match(docx, /Alamat Uji/);
});

test('baris kop tidak ikut saat kop tidak aktif', () => {
  const draft = { ...letter.defaultLetter(), kopAktif: false, namaInstansi: 'Instansi Uji' };
  const md = letter.letterToMarkdown(draft);
  assert.doesNotMatch(md, /# Instansi Uji/);
});

test('riwayat versi dibatasi per interval saat autosave tiap 500 ms', () => {
  const store = new Map();
  const prev = globalThis.localStorage;
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  const realNow = Date.now;
  let now = 1_000_000;
  Date.now = () => now;
  try {
    letter.clearLetterVersions();
    let draft = letter.defaultLetter();
    for (let i = 0; i < 20; i++) {
      now += 500;
      draft = { ...draft, isi: `${draft.isi} x${i}`, updatedAt: now };
      letter.saveLetter(draft);
    }
    assert.equal(letter.listLetterVersions().length, 1);
    // Setelah interval, versi baru dibuat.
    now += 2 * 60_000;
    draft = { ...draft, isi: `${draft.isi} y`, updatedAt: now };
    letter.saveLetter(draft);
    assert.equal(letter.listLetterVersions().length, 2);
    // Paksa simpan (mis. sebelum pulihkan) tetap membuat versi.
    letter.saveLetterVersion({ ...draft, isi: `${draft.isi} paksa`, updatedAt: now + 1 }, { force: true });
    assert.equal(letter.listLetterVersions().length, 3);
  } finally {
    Date.now = realNow;
    globalThis.localStorage = prev;
  }
});

test('pulihkan versi menyimpan draf saat ini dulu lalu mengganti seluruh draf', () => {
  const store = new Map();
  const prev = globalThis.localStorage;
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  const realNow = Date.now;
  let now = 2_000_000;
  Date.now = () => now;
  try {
    letter.clearLetterVersions();
    const awal = { ...letter.defaultLetter(), namaInstansi: 'Instansi Lama', isi: 'Isi lama', kopLogo: '' };
    const v1 = letter.saveLetterVersion(awal);
    assert.ok(v1);

    // Draf saat ini sudah berubah, masih di dalam interval autosave.
    now += 30_000;
    const kini = { ...awal, namaInstansi: 'Instansi Baru', isi: 'Isi baru', kopLogo: validLogo };
    // Urutan tombol "Ya, pulihkan": simpan paksa draf saat ini, ganti seluruh draf, muat ulang daftar.
    letter.saveLetterVersion(kini, { force: true });
    const restored = letter.restoreLetterVersion(v1.id);
    const daftar = letter.listLetterVersions();

    assert.equal(daftar.length, 2);
    assert.equal(daftar[0].draft.namaInstansi, 'Instansi Baru');
    assert.equal(daftar[0].draft.isi, 'Isi baru');
    assert.equal(daftar[0].draft.kopLogo, validLogo);
    assert.ok(daftar[0].at > daftar[1].at);
    // Seluruh draf diganti: tidak ada sisa nilai dari draf sebelum pulihkan.
    assert.equal(restored.namaInstansi, 'Instansi Lama');
    assert.equal(restored.isi, 'Isi lama');
    assert.equal(restored.kopLogo, '');

    // Autosave 500 ms setelah pulihkan menulis draf baru tanpa menambah versi.
    now += 500;
    letter.saveLetter({ ...restored, updatedAt: now });
    assert.equal(letter.listLetterVersions().length, 2);
    assert.equal(letter.loadLetter().namaInstansi, 'Instansi Lama');
    assert.equal(letter.listLetterVersions()[0].draft.namaInstansi, 'Instansi Baru');
  } finally {
    Date.now = realNow;
    globalThis.localStorage = prev;
  }
});

test('riwayat versi dibatasi 30 dan versi tertua dibuang lebih dulu', () => {
  const store = new Map();
  const prev = globalThis.localStorage;
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  const realNow = Date.now;
  let now = 4_000_000;
  Date.now = () => now;
  try {
    letter.clearLetterVersions();
    const base = letter.defaultLetter();
    for (let i = 1; i <= 35; i++) {
      now += letter.LETTER_VERSION_INTERVAL_MS + 1;
      const v = letter.saveLetterVersion({ ...base, isi: `Isi versi ${i}` });
      assert.ok(v);
    }
    const daftar = letter.listLetterVersions();
    assert.equal(letter.MAX_LETTER_VERSIONS, 30);
    assert.equal(daftar.length, 30);
    // Versi terbaru di atas, versi tertua (1-5) sudah dibuang.
    assert.equal(daftar[0].draft.isi, 'Isi versi 35');
    assert.equal(daftar[29].draft.isi, 'Isi versi 6');
    for (let i = 1; i <= 5; i++) {
      assert.ok(!daftar.some((v) => v.draft.isi === `Isi versi ${i}`), `versi ${i} harus sudah dibuang`);
    }
  } finally {
    Date.now = realNow;
    globalThis.localStorage = prev;
  }
});

test('pemulihan versi mencadangkan draf aktif tanpa duplikat dan tanpa menimpa versi lama', () => {
  const store = new Map();
  const prev = globalThis.localStorage;
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  const realNow = Date.now;
  let now = 5_000_000;
  Date.now = () => now;
  try {
    letter.clearLetterVersions();
    const awal = { ...letter.defaultLetter(), namaInstansi: 'Instansi Lama', isi: 'Isi lama' };
    const v1 = letter.saveLetterVersion(awal);
    assert.ok(v1);

    // Draf aktif belum pernah menjadi versi.
    now += 1000;
    const aktif = { ...awal, namaInstansi: 'Instansi Aktif', isi: 'Isi aktif' };
    const hasil = letter.restoreLetterVersionSafely(v1.id, aktif);
    assert.ok(hasil.draft);
    assert.equal(hasil.draft.isi, 'Isi lama');
    assert.equal(hasil.draft.namaInstansi, 'Instansi Lama');

    // Draf aktif tercadang sebagai versi teratas; versi lama tetap ada.
    const daftar = letter.listLetterVersions();
    assert.equal(daftar.length, 2);
    assert.equal(daftar[0].draft.isi, 'Isi aktif');
    assert.ok(daftar.some((v) => v.id === v1.id));

    // Memulihkan lagi saat draf aktif sudah ada di riwayat tidak menambah versi.
    const lagi = letter.restoreLetterVersionSafely(daftar[0].id, hasil.draft);
    assert.ok(lagi.draft);
    assert.equal(lagi.draft.isi, 'Isi aktif');
    assert.equal(letter.listLetterVersions().length, 2);

    // Versi yang tidak ada ditolak dengan pesan jelas.
    const hilang = letter.restoreLetterVersionSafely('tidak-ada', aktif);
    assert.equal(hilang.draft, null);
    assert.match(hilang.error, /tidak ditemukan/i);
  } finally {
    Date.now = realNow;
    globalThis.localStorage = prev;
  }
});

test('pemulihan dibatalkan dan riwayat tetap utuh bila draf aktif gagal dicadangkan', () => {
  const store = new Map();
  const prev = globalThis.localStorage;
  let blokir = null;
  globalThis.localStorage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => {
      if (blokir && blokir(String(v))) throw new Error('penyimpanan penuh');
      store.set(k, String(v));
    },
    removeItem: (k) => store.delete(k),
  };
  const realNow = Date.now;
  let now = 6_000_000;
  Date.now = () => now;
  try {
    letter.clearLetterVersions();
    const awal = { ...letter.defaultLetter(), isi: 'Isi lama' };
    const v1 = letter.saveLetterVersion(awal);
    assert.ok(v1);
    now += 1000;

    // Kasus 1: draf aktif teks saja tidak muat disimpan.
    blokir = (value) => value.includes('Isi aktif yang belum tercadang.');
    const teks = letter.restoreLetterVersionSafely(v1.id, { ...awal, isi: 'Isi aktif yang belum tercadang.' });
    assert.equal(teks.draft, null);
    assert.match(teks.error, /gagal dicadangkan utuh/i);
    let daftar = letter.listLetterVersions();
    assert.equal(daftar.length, 1);
    assert.equal(daftar[0].id, v1.id);

    // Kasus 2: draf aktif bergambar tidak muat utuh; gambar tidak boleh dibuang diam-diam.
    blokir = (value) => value.includes('data:image/png');
    const bergambar = letter.restoreLetterVersionSafely(v1.id, { ...awal, isi: 'Isi aktif bergambar', kopLogo: validLogo });
    assert.equal(bergambar.draft, null);
    assert.match(bergambar.error, /gagal dicadangkan utuh/i);
    daftar = letter.listLetterVersions();
    assert.equal(daftar.length, 1);
    assert.equal(daftar[0].id, v1.id);
    assert.equal(daftar[0].draft.kopLogo, '');
  } finally {
    Date.now = realNow;
    globalThis.localStorage = prev;
  }
});

test('klik Simpan manual tepat setelah autosave membuat tepat satu versi baru', () => {
  const store = new Map();
  const prev = globalThis.localStorage;
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  const realNow = Date.now;
  let now = 3_000_000;
  Date.now = () => now;
  try {
    letter.clearLetterVersions();
    const awal = { ...letter.defaultLetter(), isi: 'Isi awal' };
    letter.saveLetterVersion(awal);
    assert.equal(letter.listLetterVersions().length, 1);

    // Pengguna mengedit; autosave 500 ms baru saja berjalan tetapi masih dalam interval 2 menit.
    now += 500;
    const baru = { ...awal, isi: 'Isi setelah autosave' };
    letter.saveLetter(baru);
    assert.equal(letter.listLetterVersions().length, 1);
    assert.equal(letter.loadLetter().isi, 'Isi setelah autosave');

    // Pengguna langsung menekan Simpan (sama dengan simpanManual).
    now += 100;
    letter.saveLetter(baru, { force: true });
    const sesudah = letter.listLetterVersions();
    assert.equal(sesudah.length, 2);
    assert.equal(new Set(sesudah.map((v) => v.id)).size, 2);
    assert.equal(sesudah[0].draft.isi, 'Isi setelah autosave');
    assert.equal(sesudah[1].draft.isi, 'Isi awal');

    // Klik Simpan lagi tanpa edit: isi sama, jadi tidak ada duplikat.
    letter.saveLetterVersion(baru, { force: true });
    assert.equal(letter.listLetterVersions().length, 2);
  } finally {
    Date.now = realNow;
    globalThis.localStorage = prev;
  }
});