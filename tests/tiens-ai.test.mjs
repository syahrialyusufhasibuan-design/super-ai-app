// Uji aturan AI Studio Website Tiens: edit teks halaman aktif saja dan tolak perubahan struktur.
// Jalankan: node --test tests/tiens-ai.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

const tiensAi = await import('../src/lib/tiens-ai.ts');

const HTML_ASLI = [
  '<!doctype html><html><head>',
  '<title>Judul Lama</title>',
  '<style>.x::after{content:"Judul Lama"}</style>',
  '</head><body>',
  '<h1 data-judul="Judul Lama">Judul Lama</h1>',
  '<p>Paragraf lama yang panjang.</p>',
  '<script>const t = "Judul Lama";</script>',
  '</body></html>',
].join('');

test('edit teks hanya mengubah teks tampil, bukan tag, atribut, style, atau script', () => {
  const hasil = tiensAi.terapkanPerubahanTeks(HTML_ASLI, [{ cari: 'Judul Lama', ganti: 'Judul Baru' }]);
  assert.equal(hasil.ok, true);
  assert.ok(hasil.html.includes('<title>Judul Baru</title>'));
  assert.ok(hasil.html.includes('<h1 data-judul="Judul Lama">Judul Baru</h1>'));
  // Isi style dan script bukan teks tampil, jadi tidak ikut berubah.
  assert.ok(hasil.html.includes('.x::after{content:"Judul Lama"}'));
  assert.ok(hasil.html.includes('const t = "Judul Lama";'));
  assert.ok(hasil.html.includes('<p>Paragraf lama yang panjang.</p>'));
  // Hanya judul dan h1 yang berubah; style dan script tidak ikut dihitung.
  assert.equal(hasil.diubah, 2);
});

test('ganti dengan tag HTML ditolak tanpa izin admin', () => {
  const hasil = tiensAi.terapkanPerubahanTeks(HTML_ASLI, [
    { cari: 'Paragraf lama yang panjang.', ganti: '<div class="blok-baru">Paragraf baru.</div>' },
  ]);
  assert.equal(hasil.ok, false);
  assert.equal(hasil.butuhIzin, 'blok');
  assert.match(hasil.error, /tag HTML/i);
});

test('ganti dengan tag HTML diizinkan saat admin memberi izin', () => {
  const hasil = tiensAi.terapkanPerubahanTeks(
    HTML_ASLI,
    [{ cari: 'Paragraf lama yang panjang.', ganti: 'Paragraf baru.</p><section>Blok baru</section><p>' }],
    { bolehTag: true },
  );
  assert.equal(hasil.ok, true);
  assert.ok(hasil.html.includes('<section>Blok baru</section>'));
});

test('teks yang dicari tidak ditemukan atau memuat tag ditolak dengan pesan jelas', () => {
  const tidakAda = tiensAi.terapkanPerubahanTeks(HTML_ASLI, [{ cari: 'Teks yang tidak ada', ganti: 'Baru' }]);
  assert.equal(tidakAda.ok, false);
  assert.match(tidakAda.error, /tidak ditemukan di halaman aktif/i);

  const cariTag = tiensAi.terapkanPerubahanTeks(HTML_ASLI, [{ cari: '<h1>', ganti: '<h2>' }]);
  assert.equal(cariTag.ok, false);
  assert.match(cariTag.error, /tag HTML/i);

  const teksDiScript = tiensAi.terapkanPerubahanTeks(HTML_ASLI, [{ cari: 'const t =', ganti: 'let t =' }]);
  assert.equal(teksDiScript.ok, false);
  assert.match(teksDiScript.error, /tidak ditemukan/i);

  const kosong = tiensAi.terapkanPerubahanTeks(HTML_ASLI, []);
  assert.equal(kosong.ok, false);
  assert.match(kosong.error, /tidak mengirim perubahan/i);
});

test('batas jumlah perubahan dan hasil akhir dijaga', () => {
  const banyak = Array.from({ length: tiensAi.BATAS_PERUBAHAN_AI + 1 }, () => ({ cari: 'Judul Lama', ganti: 'Judul Baru' }));
  const hasil = tiensAi.terapkanPerubahanTeks(HTML_ASLI, banyak);
  assert.equal(hasil.ok, false);
  assert.match(hasil.error, /terlalu banyak/i);

  const terlaluBesar = tiensAi.terapkanPerubahanTeks(HTML_ASLI, [
    { cari: 'Paragraf lama yang panjang.', ganti: 'x'.repeat(tiensAi.BATAS_HASIL_AI) },
  ]);
  assert.equal(terlaluBesar.ok, false);
  assert.match(terlaluBesar.error, /melebihi batas/i);
});
