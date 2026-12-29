import { test, expect, type APIRequestContext } from '@playwright/test';
import { existsSync } from 'node:fs';
import { chmod, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import JSZip from 'jszip';
import { KUNCI_ADMIN, bukaPanelAdmin, isiKunciPanel } from './admin-panel-helper';

const FILE_UJI = 'uji-admin-e2e.html';

/** Ambil satu PDF dari arsip Qoder dan kata unik dari isinya untuk pencarian. */
async function pdfDanKataUnik(request: APIRequestContext): Promise<{ path: string; kata: string }> {
  const daftar = (await (await request.get('/api/arsip-lampiran?id=Qoder')).json()) as {
    arsip: { berkas: { path: string }[] }[];
  };
  const pdf = daftar.arsip[0].berkas.find((f) => f.path.toLowerCase().endsWith('.pdf'));
  expect(pdf, 'Qoder punya PDF').toBeTruthy();
  const resPdf = await request.get(`/api/arsip-lampiran/berkas?folder=Qoder&path=${encodeURIComponent(pdf!.path)}`);
  expect(resPdf.status()).toBe(200);

  const PDFParser = require('pdf2json');
  const isiPdf = Buffer.from(await resPdf.body());
  const teksPdf = await new Promise<string>((resolve, reject) => {
    const parser = new PDFParser();
    parser.on('pdfParser_dataError', (e: { parserError?: string }) => reject(new Error(e?.parserError || 'Gagal membaca PDF.')));
    parser.on('pdfParser_dataReady', (data: { Pages?: { Texts?: { R?: { T?: string }[] }[] }[] }) => {
      let t = '';
      for (const halaman of data.Pages ?? []) {
        for (const blok of halaman.Texts ?? []) {
          for (const run of blok.R ?? []) {
            try {
              t += decodeURIComponent(run.T ?? '') + ' ';
            } catch {
              t += (run.T ?? '') + ' ';
            }
          }
        }
        t += '\n';
      }
      resolve(t);
    });
    parser.parseBuffer(isiPdf);
  });
  const token = (teksPdf.match(/[A-Za-z0-9][A-Za-z0-9./-]{5,}/g) ?? [])
    .filter((t) => /[A-Za-z]{3,}/.test(t) && /\d/.test(t))
    .sort((a, b) => b.length - a.length);
  expect(token.length, 'PDF punya kata unik').toBeGreaterThan(0);
  return { path: pdf!.path, kata: token[0] };
}

/**
 * Sembunyikan folder tiens-website dan zip asli agar kode memakai arsip zip uji.
 * Dipanggil sebelum tes; fungsi `pulihkan` mengembalikan semuanya seperti semula.
 */
async function sembunyikanTiensZip(akhiran: string) {
  const folder = path.join(process.cwd(), 'tiens-website');
  const folderSembunyi = path.join(process.cwd(), `tiens-website.__uji_admin_${akhiran}__`);
  const arsip = path.join(process.cwd(), 'tiens-website.zip');
  const arsipCadangan = path.join(process.cwd(), `tiens-website.__uji_admin_${akhiran}_asli__.zip`);
  if (existsSync(folderSembunyi)) {
    if (!existsSync(folder)) await rename(folderSembunyi, folder);
    else await rm(folderSembunyi, { recursive: true, force: true });
  }
  if (existsSync(arsipCadangan)) {
    if (!existsSync(arsip)) await rename(arsipCadangan, arsip);
    else await rm(arsipCadangan, { force: true });
  }
  const adaArsipAsli = existsSync(arsip);
  await rename(folder, folderSembunyi);
  if (adaArsipAsli) await rename(arsip, arsipCadangan);

  const pulihkan = async () => {
    await rm(arsip, { force: true });
    if (existsSync(folderSembunyi)) await rename(folderSembunyi, folder);
    if (adaArsipAsli && existsSync(arsipCadangan)) await rename(arsipCadangan, arsip);
  };
  return { arsip, pulihkan };
}

test('Panel Admin: pencarian lintas arsip dan simpan berkas Tiens dengan kunci admin uji', async ({ page, request }) => {
  const full = path.join(process.cwd(), 'tiens-website', FILE_UJI);
  const isiAwal = '<!doctype html><html><body><h1>Uji Admin</h1></body></html>';
  const isiBaru = '<!doctype html><html><body><h1>Uji Admin Diubah</h1></body></html>';
  await writeFile(full, isiAwal, 'utf8');

  try {
    await page.goto('/?tab=admin', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: 'Panel Admin' })).toBeVisible();

    // Seluruh panel terkunci sebelum kunci admin benar.
    await expect(page.getByRole('heading', { name: 'Kunci Admin Diperlukan' })).toBeVisible();
    await expect(page.getByPlaceholder('Cari di semua arsip…')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Admin Situs Tiens' })).toHaveCount(0);
    await expect(page.getByLabel('Pilih berkas situs Tiens')).toHaveCount(0);
    await expect(page.getByLabel('Isi berkas situs Tiens')).toHaveCount(0);
    await isiKunciPanel(page, 'kunci-salah');
    await expect(page.locator('p[role="alert"]')).toContainText('Kunci admin tidak valid.');
    await expect(page.getByPlaceholder('Cari di semua arsip…')).toHaveCount(0);

    await isiKunciPanel(page);
    await expect(page.getByRole('heading', { name: 'Status SuperAI Studio' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Admin Situs Tiens' })).toBeVisible();

    // Pencarian isi keempat arsip dari satu kotak.
    const cari = page.getByPlaceholder('Cari di semua arsip…');
    await expect(cari).toBeVisible();
    await cari.fill('function');
    const hasil = page.locator('article ul li');
    await expect(hasil.first()).toBeVisible({ timeout: 15000 });
    expect(await hasil.count()).toBeGreaterThan(0);
    await expect(hasil.first()).toContainText(/function/i);

    // Klik hasil pencarian membuka pratinjau berkas.
    await hasil.first().getByRole('button').click();
    const dialog = page.getByRole('dialog', { name: /^Pratinjau / });
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('pre')).toContainText(/function/i);
    await dialog.getByRole('button', { name: 'Tutup pratinjau' }).click();
    await expect(dialog).toHaveCount(0);

    // Tanpa kunci admin, daftar dan isi berkas Tiens tidak bisa dibaca lewat API.
    expect((await request.get('/api/tiens-admin?list=files')).status()).toBe(403);
    expect((await request.get('/api/tiens-admin?list=files', { headers: { 'x-tiens-admin-key': 'kunci-salah' } })).status()).toBe(403);
    expect((await request.get(`/api/tiens-admin?path=${FILE_UJI}`)).status()).toBe(403);

    // Pencarian Panel Admin juga wajib kunci admin yang valid.
    expect((await request.get('/api/admin/cari?q=function')).status()).toBe(403);
    expect((await request.get('/api/admin/cari?q=function', { headers: { 'x-tiens-admin-key': 'kunci-salah' } })).status()).toBe(403);
    const cariAdmin = await request.get('/api/admin/cari?q=function', { headers: { 'x-tiens-admin-key': KUNCI_ADMIN } });
    expect(cariAdmin.status()).toBe(200);
    expect((await cariAdmin.json()).hasil.length).toBeGreaterThan(0);
    const daftar = await request.get('/api/tiens-admin?list=files', { headers: { 'x-tiens-admin-key': KUNCI_ADMIN } });
    expect(daftar.status()).toBe(200);
    expect((await daftar.json()).files).toContain(FILE_UJI);

    // Satu kunci: daftar berkas Tiens langsung dimuat setelah gerbang lolos, tanpa kolom kunci kedua.
    await expect(page.getByLabel('Kunci admin Tiens')).toHaveCount(0);
    const pilih = page.getByLabel('Pilih berkas situs Tiens');
    await expect(pilih.locator('option').filter({ hasText: FILE_UJI })).toHaveCount(1, { timeout: 15000 });
    await pilih.selectOption(FILE_UJI);

    const editor = page.getByLabel('Isi berkas situs Tiens');
    await expect(editor).toHaveValue(/Uji Admin/, { timeout: 15000 });
    await editor.fill(isiBaru);

    // Pratinjau halaman menampilkan hasil suntingan sebelum disimpan.
    const preview = page.frameLocator('iframe[title="Pratinjau halaman Tiens admin"]');
    await expect(preview.getByRole('heading', { name: 'Uji Admin Diubah' })).toBeVisible();
    const sandbox = await page.locator('iframe[title="Pratinjau halaman Tiens admin"]').getAttribute('sandbox');
    expect(sandbox).toContain('allow-scripts');
    expect(sandbox).not.toContain('allow-same-origin');

    // Sebelum disimpan, berkas di disk belum berubah.
    expect(await readFile(full, 'utf8')).toBe(isiAwal);

    // Tombol Simpan memakai kunci dari gerbang dan menulis berkas uji.
    await page.getByRole('button', { name: 'Simpan ke situs' }).click();
    await expect(page.getByRole('status')).toContainText('disimpan ke situs Tiens');
    expect(await readFile(full, 'utf8')).toBe(isiBaru);

    // Kunci admin tidak disimpan di penyimpanan peramban.
    const tersimpan = await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
    expect(tersimpan).not.toContain(KUNCI_ADMIN);
  } finally {
    await rm(full, { force: true });
  }
});

test('Panel Admin: /api/admin/cari menolak tanpa kunci atau kunci salah dan mengembalikan hasil dengan kunci benar', async ({ request }) => {
  const url = '/api/admin/cari?q=function';

  // Tanpa kunci admin.
  const tanpaKunci = await request.get(url);
  expect(tanpaKunci.status()).toBe(403);
  expect(await tanpaKunci.json()).toEqual({ error: 'Kunci admin wajib diisi.' });

  // Dengan kunci yang salah.
  const kunciSalah = await request.get(url, { headers: { 'x-tiens-admin-key': 'kunci-salah' } });
  expect(kunciSalah.status()).toBe(403);
  expect(await kunciSalah.json()).toEqual({ error: 'Kunci admin tidak valid.' });

  // Dengan kunci yang benar mengembalikan hasil pencarian.
  const kunciBenar = await request.get(url, { headers: { 'x-tiens-admin-key': KUNCI_ADMIN } });
  expect(kunciBenar.status()).toBe(200);
  expect(kunciBenar.headers()['cache-control']).toContain('no-store');
  const data = (await kunciBenar.json()) as { hasil: { arsip?: string; path?: string; cuplikan?: string }[]; total: number };
  expect(data.hasil.length).toBeGreaterThan(0);
  expect(data.total).toBe(data.hasil.length);
  expect(JSON.stringify(data.hasil).toLowerCase()).toContain('function');
});

test('Panel Admin: kotak pencarian lintas arsip menampilkan beberapa arsip dan cuplikan, lalu kosong kembali', async ({ page }) => {
  const cari = await bukaPanelAdmin(page);
  await expect(cari).toBeVisible();
  await cari.fill('function');

  const hasil = page.locator('article ul li');
  await expect(hasil.first()).toBeVisible({ timeout: 15000 });
  // Hasil berasal dari lebih dari satu arsip dan memuat cuplikan kata kunci.
  await expect(hasil.filter({ hasText: 'Gameku_Retro_SNES/' }).first()).toBeVisible();
  await expect(hasil.filter({ hasText: 'tekken-3-recompiled-2-1/' }).first()).toBeVisible();
  await expect(hasil.first()).toContainText(/function/i);

  // Mengosongkan kotak menghapus hasil dan mengembalikan isi Panel Admin.
  await cari.fill('');
  await expect(hasil).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Status SuperAI Studio' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Admin Situs Tiens' })).toBeVisible();
});

test('Panel Admin: membaca dan menyunting berkas Tiens dari arsip zip saat folder tidak ada', async ({ request }) => {
  const { arsip, pulihkan } = await sembunyikanTiensZip('zip');

  try {
    const zip = new JSZip();
    const htmlAwal = '<!doctype html><html><body><h1>Zip Awal</h1></body></html>';
    zip.file('tiens-website/index.html', htmlAwal);
    zip.file('tiens-website/sub/gaya.css', 'body { color: red; }');
    zip.file('tiens-website/logo.png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    await writeFile(arsip, await zip.generateAsync({ type: 'nodebuffer' }));

    const headers = { 'x-tiens-admin-key': KUNCI_ADMIN };
    const daftar = await request.get('/api/tiens-admin?list=files', { headers });
    expect(daftar.status()).toBe(200);
    // Berkas biner tidak ikut di daftar berkas teks.
    expect((await daftar.json()).files).toEqual(['index.html', 'sub/gaya.css']);

    const baca = await request.get('/api/tiens-admin?path=index.html', { headers });
    expect(baca.status()).toBe(200);
    expect((await baca.json()).content).toBe(htmlAwal);

    const htmlBaru = '<!doctype html><html><body><h1>Zip Diubah</h1></body></html>';
    const simpan = await request.post('/api/tiens-admin', { headers, data: { path: 'index.html', content: htmlBaru } });
    expect(simpan.status()).toBe(200);

    const bacaUlang = await request.get('/api/tiens-admin?path=index.html', { headers });
    expect((await bacaUlang.json()).content).toBe(htmlBaru);
    const bacaCss = await request.get('/api/tiens-admin?path=sub%2Fgaya.css', { headers });
    expect(bacaCss.status()).toBe(200);
    expect((await bacaCss.json()).content).toBe('body { color: red; }');
  } finally {
    await pulihkan();
  }
});

// Hanya Windows yang menolak rename menimpa berkas zip read-only; di POSIX rename tetap berhasil.
test('Panel Admin: gagal menulis zip yang read-only mengembalikan 500 dan arsip tidak rusak', async ({ request }) => {
  test.skip(process.platform !== 'win32', 'Uji zip read-only memakai atribut read-only Windows.');
  const { arsip, pulihkan } = await sembunyikanTiensZip('zip_gagal');

  const kunciZip = async () => chmod(arsip, 0o666).catch(() => {});
  try {
    const zip = new JSZip();
    const htmlAwal = '<!doctype html><html><body><h1>Zip Awal</h1></body></html>';
    zip.file('tiens-website/index.html', htmlAwal);
    zip.file('tiens-website/sub/gaya.css', 'body { color: red; }');
    const isiAwal = await zip.generateAsync({ type: 'nodebuffer' });
    await writeFile(arsip, isiAwal);

    // Buat zip read-only agar penulisan ulang arsip gagal di server.
    await chmod(arsip, 0o444);

    const headers = { 'x-tiens-admin-key': KUNCI_ADMIN };
    const simpan = await request.post('/api/tiens-admin', {
      headers,
      data: { path: 'index.html', content: '<!doctype html><html><body><h1>Zip Diubah</h1></body></html>' },
    });
    expect(simpan.status()).toBe(500);
    expect((await simpan.json()).error).toBe('Gagal menyimpan berkas situs Tiens ke arsip zip.');

    // Arsip tetap sama persis dan masih bisa dibaca dengan isi lama.
    expect(Buffer.compare(await readFile(arsip), isiAwal)).toBe(0);
    const daftar = await request.get('/api/tiens-admin?list=files', { headers });
    expect(daftar.status()).toBe(200);
    expect((await daftar.json()).files).toEqual(['index.html', 'sub/gaya.css']);
    const baca = await request.get('/api/tiens-admin?path=index.html', { headers });
    expect(baca.status()).toBe(200);
    expect((await baca.json()).content).toBe(htmlAwal);

    // Berkas sementara yang gagal ditulis tidak tertinggal di folder kerja.
    const sisa = (await readdir(process.cwd())).filter((nama) => nama.startsWith('tiens-website.zip.tmp-'));
    expect(sisa).toEqual([]);
  } finally {
    await kunciZip();
    await pulihkan();
  }
});

test('Panel Admin: dua simpanan bersamaan ke arsip zip sama-sama berhasil dan zip tetap valid', async ({ request }) => {
  const { arsip, pulihkan } = await sembunyikanTiensZip('zip_paralel');

  try {
    const zip = new JSZip();
    zip.file('tiens-website/index.html', '<!doctype html><html><body><h1>Awal</h1></body></html>');
    zip.file('tiens-website/sub/gaya.css', 'body { color: red; }');
    zip.file('tiens-website/lain.txt', 'isi awal');
    await writeFile(arsip, await zip.generateAsync({ type: 'nodebuffer' }));

    const headers = { 'x-tiens-admin-key': KUNCI_ADMIN };
    const htmlBaru = '<!doctype html><html><body><h1>Paralel</h1></body></html>';
    const cssBaru = 'body { color: blue; }';
    const [simpanHtml, simpanCss] = await Promise.all([
      request.post('/api/tiens-admin', { headers, data: { path: 'index.html', content: htmlBaru } }),
      request.post('/api/tiens-admin', { headers, data: { path: 'sub/gaya.css', content: cssBaru } }),
    ]);
    expect(simpanHtml.status()).toBe(200);
    expect(simpanCss.status()).toBe(200);

    // Kedua perubahan tersimpan dan berkas lain tidak hilang.
    const bacaHtml = await request.get('/api/tiens-admin?path=index.html', { headers });
    expect((await bacaHtml.json()).content).toBe(htmlBaru);
    const bacaCss = await request.get('/api/tiens-admin?path=sub%2Fgaya.css', { headers });
    expect((await bacaCss.json()).content).toBe(cssBaru);
    const bacaLain = await request.get('/api/tiens-admin?path=lain.txt', { headers });
    expect((await bacaLain.json()).content).toBe('isi awal');

    // Zip di disk masih arsip valid dan berisi ketiga berkas.
    const isiZip = await JSZip.loadAsync(await readFile(arsip));
    const namaBerkas = Object.keys(isiZip.files).filter((nama) => !isiZip.files[nama].dir).sort();
    expect(namaBerkas).toEqual(['tiens-website/index.html', 'tiens-website/lain.txt', 'tiens-website/sub/gaya.css']);
    expect(await isiZip.file('tiens-website/index.html')!.async('string')).toBe(htmlBaru);
    expect(await isiZip.file('tiens-website/sub/gaya.css')!.async('string')).toBe(cssBaru);

    // Tidak ada berkas sementara yang tertinggal.
    const sisa = (await readdir(process.cwd())).filter((nama) => nama.startsWith('tiens-website.zip.tmp-'));
    expect(sisa).toEqual([]);
  } finally {
    await pulihkan();
  }
});

test('Panel Admin: daftar, buka, sunting, dan simpan berkas Tiens dari zip lewat UI saat folder disembunyikan', async ({ page }) => {
  const { arsip, pulihkan } = await sembunyikanTiensZip('zip_ui');

  const FILE_ZIP = 'index.html';
  try {
    const zip = new JSZip();
    const htmlAwal = '<!doctype html><html><body><h1>Zip UI Awal</h1></body></html>';
    const htmlBaru = '<!doctype html><html><body><h1>Zip UI Diubah</h1></body></html>';
    zip.file(`tiens-website/${FILE_ZIP}`, htmlAwal);
    zip.file('tiens-website/sub/gaya.css', 'body { color: red; }');
    await writeFile(arsip, await zip.generateAsync({ type: 'nodebuffer' }));

    // Buka gerbang kunci admin untuk seluruh Panel Admin.
    await bukaPanelAdmin(page);

    // Daftar berkas langsung dimuat dengan kunci yang sama dan berasal dari arsip zip.
    const pilih = page.getByLabel('Pilih berkas situs Tiens');
    const editor = page.getByLabel('Isi berkas situs Tiens');
    await expect(pilih.locator('option').filter({ hasText: FILE_ZIP })).toHaveCount(1, { timeout: 15000 });
    await expect(pilih.locator('option').filter({ hasText: 'sub/gaya.css' })).toHaveCount(1);

    // Berkas index.html terbuka otomatis dari zip. Tunggu selesai sebelum memilih berkas lain.
    await expect(editor).toHaveValue(/Zip UI Awal/, { timeout: 15000 });

    // Buka berkas lain dari daftar zip, lalu kembali ke index.html.
    const tungguPath = (p: string) =>
      page.waitForResponse((r) => {
        const url = new URL(r.url());
        return r.request().method() === 'GET' && url.pathname === '/api/tiens-admin' && url.searchParams.get('path') === p && r.ok();
      });
    await Promise.all([tungguPath('sub/gaya.css'), pilih.selectOption('sub/gaya.css')]);
    await expect(editor).toHaveValue('body { color: red; }');
    await Promise.all([tungguPath(FILE_ZIP), pilih.selectOption(FILE_ZIP)]);
    await expect(editor).toHaveValue(htmlAwal);

    // Isi dari zip disunting di editor.
    await editor.fill(htmlBaru);

    const preview = page.frameLocator('iframe[title="Pratinjau halaman Tiens admin"]');
    await expect(preview.getByRole('heading', { name: 'Zip UI Diubah' })).toBeVisible();

    // Simpan lewat UI menulis ulang zip.
    await page.getByRole('button', { name: 'Simpan ke situs' }).click();
    await expect(page.getByRole('status')).toContainText('disimpan ke situs Tiens');

    // Zip di disk valid dan berisi suntingan, berkas lain tidak hilang.
    const isiZip = await JSZip.loadAsync(await readFile(arsip));
    expect(await isiZip.file(`tiens-website/${FILE_ZIP}`)!.async('string')).toBe(htmlBaru);
    expect(await isiZip.file('tiens-website/sub/gaya.css')!.async('string')).toBe('body { color: red; }');
  } finally {
    await pulihkan();
  }
});

test('Panel Admin: klik hasil PDF membuka pratinjau dengan bingkai PDF', async ({ page, request }) => {
  const { path: pathPdf, kata } = await pdfDanKataUnik(request);
  const cari = await bukaPanelAdmin(page);
  await cari.fill(kata);
  const hasilPdf = page.getByRole('button', { name: `Pratinjau ${pathPdf}`, exact: true });
  await expect(hasilPdf).toBeVisible({ timeout: 30000 });
  await hasilPdf.click();

  const dialog = page.getByRole('dialog', { name: `Pratinjau ${pathPdf}`, exact: true });
  await expect(dialog).toBeVisible();
  const frame = dialog.locator('iframe[data-testid="pdf-frame"]');
  await expect(frame).toBeVisible();
  await expect(frame).toHaveAttribute('src', new RegExp(encodeURIComponent(pathPdf).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  await dialog.getByRole('button', { name: 'Tutup pratinjau' }).click();
  await expect(dialog).toHaveCount(0);
});

test('Panel Admin: pratinjau hasil pencarian lintas arsip untuk berkas teks dan PDF', async ({ page, request }) => {
  const { path: pathPdf, kata } = await pdfDanKataUnik(request);
  const cari = await bukaPanelAdmin(page);

  // Hasil berkas teks: dialog pratinjau menampilkan isi teks yang cocok.
  const kataTeks = 'function';
  await cari.fill(kataTeks);
  const tombolTeks = page.locator('article ul li button', { hasText: 'Gameku_Retro_SNES/' }).first();
  await expect(tombolTeks).toBeVisible({ timeout: 30000 });
  const labelTeks = (await tombolTeks.getAttribute('aria-label')) ?? '';
  expect(labelTeks.startsWith('Pratinjau ')).toBe(true);
  const pathTeks = labelTeks.slice('Pratinjau '.length);
  await tombolTeks.click();

  const dialogTeks = page.getByRole('dialog', { name: `Pratinjau ${pathTeks}`, exact: true });
  await expect(dialogTeks).toBeVisible();
  await expect(dialogTeks.locator('pre')).toContainText(new RegExp(kataTeks, 'i'));
  await dialogTeks.getByRole('button', { name: 'Tutup pratinjau' }).click();
  await expect(dialogTeks).toHaveCount(0);

  // Hasil PDF: dialog pratinjau memakai bingkai PDF.
  await cari.fill(kata);
  const tombolPdf = page.getByRole('button', { name: `Pratinjau ${pathPdf}`, exact: true });
  await expect(tombolPdf).toBeVisible({ timeout: 30000 });
  await tombolPdf.click();

  const dialogPdf = page.getByRole('dialog', { name: `Pratinjau ${pathPdf}`, exact: true });
  await expect(dialogPdf).toBeVisible();
  await expect(dialogPdf.locator('iframe[data-testid="pdf-frame"]')).toBeVisible();
  await dialogPdf.getByRole('button', { name: 'Tutup pratinjau' }).click();
  await expect(dialogPdf).toHaveCount(0);
});

test('Panel Admin: menandai berkas berubah dan minta konfirmasi sebelum memuat berkas lain, pindah tab, atau menutup panel', async ({ page }) => {
  const fileA = 'uji-penjaga-a.html';
  const fileB = 'uji-penjaga-b.html';
  const pathA = path.join(process.cwd(), 'tiens-website', fileA);
  const pathB = path.join(process.cwd(), 'tiens-website', fileB);
  const isiA = '<!doctype html><html><body><h1>Halaman A</h1></body></html>';
  const isiB = '<!doctype html><html><body><h1>Halaman B</h1></body></html>';
  await writeFile(pathA, isiA, 'utf8');
  await writeFile(pathB, isiB, 'utf8');

  const dialog = page.getByRole('dialog', { name: 'Perubahan belum disimpan' });
  const badge = page.getByTestId('admin-dirty-badge');
  const pilih = page.getByLabel('Pilih berkas situs Tiens');
  const editor = page.getByLabel('Isi berkas situs Tiens');
  const tungguPath = (p: string) =>
    page.waitForResponse((r) => {
      const url = new URL(r.url());
      return r.request().method() === 'GET' && url.pathname === '/api/tiens-admin' && url.searchParams.get('path') === p && r.ok();
    });

  try {
    await bukaPanelAdmin(page);
    await expect(pilih.locator('option').filter({ hasText: fileA })).toHaveCount(1, { timeout: 15000 });
    await Promise.all([tungguPath(fileA), pilih.selectOption(fileA)]);
    await expect(editor).toHaveValue(isiA);
    await expect(badge).toHaveCount(0);

    // Suntingan menandai berkas berubah.
    await editor.fill(`${isiA}<!-- ubah A -->`);
    await expect(badge).toHaveText('Belum disimpan');

    // Memilih berkas lain minta konfirmasi; Batal mempertahankan berkas dan suntingan.
    await pilih.selectOption(fileB);
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(fileA);
    await dialog.getByRole('button', { name: 'Batal' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(pilih).toHaveValue(fileA);
    await expect(editor).toHaveValue(`${isiA}<!-- ubah A -->`);
    await expect(badge).toBeVisible();

    // Lanjutkan tanpa menyimpan memuat berkas B.
    await pilih.selectOption(fileB);
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Lanjutkan tanpa menyimpan' }).click();
    await expect(editor).toHaveValue(isiB);
    await expect(badge).toHaveCount(0);

    // Tombol Muat juga minta konfirmasi.
    await editor.fill(`${isiB}<!-- ubah B -->`);
    await expect(badge).toBeVisible();
    await page.getByRole('button', { name: 'Muat', exact: true }).click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Batal' }).click();
    await expect(editor).toHaveValue(`${isiB}<!-- ubah B -->`);
    await page.getByRole('button', { name: 'Muat', exact: true }).click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Lanjutkan tanpa menyimpan' }).click();
    await expect(editor).toHaveValue(isiB);

    // Pindah tab lewat sidebar minta konfirmasi.
    await editor.fill(`${isiB}<!-- ubah tab -->`);
    await expect(badge).toBeVisible();
    const dasbor = page.getByRole('button', { name: /^Dasbor/ });
    await dasbor.click();
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Pindah tab');
    await dialog.getByRole('button', { name: 'Batal' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Panel Admin SuperAI Studio' })).toBeVisible();
    await expect(editor).toHaveValue(`${isiB}<!-- ubah tab -->`);
    await dasbor.click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Lanjutkan tanpa menyimpan' }).click();
    await expect(page.getByRole('heading', { name: 'Panel Admin SuperAI Studio' })).toHaveCount(0);

    // Menutup panel minta konfirmasi; Batal tetap di panel, lanjut kembali ke gerbang kunci.
    await bukaPanelAdmin(page);
    await expect(pilih.locator('option').filter({ hasText: fileA })).toHaveCount(1, { timeout: 15000 });
    await Promise.all([tungguPath(fileA), pilih.selectOption(fileA)]);
    await expect(editor).toHaveValue(isiA);
    await editor.fill(`${isiA}<!-- ubah tutup -->`);
    await expect(badge).toBeVisible();
    await page.getByRole('button', { name: 'Tutup panel' }).click();
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Menutup panel');
    await dialog.getByRole('button', { name: 'Batal' }).click();
    await expect(page.getByRole('heading', { name: 'Admin Situs Tiens' })).toBeVisible();
    await expect(editor).toHaveValue(`${isiA}<!-- ubah tutup -->`);
    await page.getByRole('button', { name: 'Tutup panel' }).click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Lanjutkan tanpa menyimpan' }).click();
    await expect(page.getByRole('heading', { name: 'Kunci Admin Diperlukan' })).toBeVisible();
    await expect(badge).toHaveCount(0);
  } finally {
    await rm(pathA, { force: true });
    await rm(pathB, { force: true });
  }
});
