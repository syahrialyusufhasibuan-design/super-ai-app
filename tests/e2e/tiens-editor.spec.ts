import { test, expect, type Page } from '@playwright/test';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import JSZip from 'jszip';

const BASE = process.env.SUPERAI_URL ?? 'http://127.0.0.1:54499';
const SITUS_DIR = path.join(process.cwd(), 'tiens-website');

/** Kumpulkan galat halaman, kecuali galat service worker dari skrip situs di iframe bersandbox. */
function pantauGalatHalaman(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => {
    const msg = String(e);
    if (msg.includes("sandboxed and lacks the 'allow-same-origin' flag")) return;
    errors.push(msg);
  });
  return errors;
}

/** Buka Studio Website Tiens dengan URL dasar lokal dan tanpa suntingan lama. */
async function bukaEditorTiens(page: Page) {
  // Jangan pakai networkidle: dalam mode halaman cadangan tidak ada aktivitas jaringan lagi yang menutup hitungan idle Playwright.
  await page.goto(`${BASE}/?tab=tiens`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    localStorage.setItem('tiens_base_url', '/api/tiens');
    localStorage.removeItem('tiens_edited_pages');
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
}

/** Pilih halaman di daftar lalu tekan Muat halaman. */
async function muatHalaman(page: Page, pageName: string) {
  const select = page.getByLabel('Pilih halaman website Tiens');
  await expect(select).toBeVisible();
  await expect(select.locator('option').filter({ hasText: pageName })).toHaveCount(1, { timeout: 15_000 });
  await select.selectOption(pageName);
  await page.getByRole('button', { name: 'Muat halaman' }).click();
  const editor = page.getByLabel('Editor HTML halaman Tiens');
  await expect(editor).not.toHaveValue('', { timeout: 15_000 });
  return editor;
}

test('Studio Website Tiens: daftar, muat, sunting, simpan, muat ulang, dan unduh halaman', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => {
    const msg = String(e);
    // Skrip situs di dalam iframe bersandbox wajar gagal mendaftarkan service worker.
    if (msg.includes("sandboxed and lacks the 'allow-same-origin' flag")) return;
    errors.push(msg);
  });

  await page.goto(`${BASE}/?tab=tiens`, { waitUntil: 'networkidle' });
  // Pastikan pengujian memakai situs lokal dan mulai tanpa suntingan lama.
  await page.evaluate(() => {
    localStorage.setItem('tiens_base_url', '/api/tiens');
    localStorage.removeItem('tiens_edited_pages');
  });
  await page.reload({ waitUntil: 'networkidle' });

  const select = page.getByLabel('Pilih halaman website Tiens');
  await expect(select).toBeVisible();
  await expect.poll(async () => select.locator('option').count(), { timeout: 15_000 }).toBeGreaterThan(1);

  const options = (await select.locator('option').allTextContents()).filter(Boolean);
  const pageName = options.includes('index.html') ? 'index.html' : options[0];
  await select.selectOption(pageName);
  await page.getByRole('button', { name: 'Muat halaman' }).click();

  const editor = page.getByLabel('Editor HTML halaman Tiens');
  await expect(editor).not.toHaveValue('', { timeout: 15_000 });

  const original = await editor.inputValue();
  expect(original.length).toBeGreaterThan(0);

  const marker = `UJI-EDITOR-${Date.now()}`;
  const edited = `${original}\n<p id="uji-editor">${marker}</p>`;
  await editor.fill(edited);

  // Pratinjau menampilkan hasil suntingan dan tidak berbagi asal dengan aplikasi.
  const previewFrame = page.locator('iframe[title="Pratinjau halaman Tiens"]');
  const sandbox = await previewFrame.getAttribute('sandbox');
  expect(sandbox).toContain('allow-scripts');
  expect(sandbox).not.toContain('allow-same-origin');
  const preview = page.frameLocator('iframe[title="Pratinjau halaman Tiens"]');
  await expect(preview.getByText(marker)).toBeVisible();

  await page.getByRole('button', { name: 'Simpan', exact: true }).click();
  await expect(page.getByText('Halaman disimpan di perangkat.')).toBeVisible();

  // Muat ulang halaman aplikasi: suntingan harus tetap ada dari localStorage.
  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.getByLabel('Pilih halaman website Tiens')).toBeVisible();
  await expect(page.getByLabel('Editor HTML halaman Tiens')).toHaveValue(edited, { timeout: 15_000 });
  await expect(page.frameLocator('iframe[title="Pratinjau halaman Tiens"]').getByText(marker)).toBeVisible();

  // Unduh berkas HTML hasil suntingan.
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Unduh HTML', exact: true }).click(),
  ]);
  expect(download.suggestedFilename()).toBe(pageName);
  const downloadedPath = await download.path();
  expect(downloadedPath).toBeTruthy();
  const downloaded = await readFile(downloadedPath as string, 'utf8');
  expect(downloaded).toContain(marker);
  expect(downloaded).toBe(edited);

  expect(errors).toEqual([]);
});

test('Studio Website Tiens: memakai halaman cadangan saat folder dan arsip tidak ada lalu pulih setelah folder kembali', async ({ page, request }) => {
  const sembunyi = path.join(process.cwd(), 'tiens-website.__uji_hilang__');
  const arsip = path.join(process.cwd(), 'tiens-website.zip');
  const arsipCadangan = path.join(process.cwd(), 'tiens-website.__uji_zip_asli__.zip');
  const akhiranSembunyi = '.__uji_hilang__';
  // Pulihkan sisa folder/arsip dari jalankan sebelumnya, lalu sembunyikan keduanya sementara.
  if (existsSync(sembunyi)) {
    if (!existsSync(SITUS_DIR)) await rename(sembunyi, SITUS_DIR);
    else await rm(sembunyi, { recursive: true, force: true });
  }
  if (existsSync(arsipCadangan)) {
    if (!existsSync(arsip)) await rename(arsipCadangan, arsip);
    else await rm(arsipCadangan, { force: true });
  }
  for (const nama of await readdir(process.cwd())) {
    if (nama.endsWith(`.zip${akhiranSembunyi}`)) {
      const asli = nama.slice(0, -akhiranSembunyi.length);
      if (!existsSync(path.join(process.cwd(), asli))) await rename(path.join(process.cwd(), nama), path.join(process.cwd(), asli));
      else await rm(path.join(process.cwd(), nama), { force: true });
    }
  }
  const adaArsipAsli = existsSync(arsip);
  await rename(SITUS_DIR, sembunyi);
  if (adaArsipAsli) await rename(arsip, arsipCadangan);
  // Sembunyikan juga arsip bernama asli (mis. "tiens-website 1.zip") agar tidak ada sumber situs sama sekali.
  const arsipLain: { asli: string; cadangan: string }[] = [];
  for (const nama of await readdir(process.cwd())) {
    if (/^tiens[-_ ]?website(?:\s*\(?\d+\)?)?\.zip$/i.test(nama)) {
      await rename(path.join(process.cwd(), nama), path.join(process.cwd(), `${nama}${akhiranSembunyi}`));
      arsipLain.push({ asli: nama, cadangan: `${nama}${akhiranSembunyi}` });
    }
  }
  try {
    // Tanpa folder dan arsip, rute /api/tiens melayani halaman cadangan index.html.
    const daftar = await request.get(`${BASE}/api/tiens?list=pages`);
    expect(daftar.status()).toBe(200);
    expect(await daftar.json()).toEqual(['index.html']);
    const halaman = await request.get(`${BASE}/api/tiens/index.html`);
    expect(halaman.status()).toBe(200);
    expect(halaman.headers()['content-type']).toContain('text/html');
    expect(halaman.headers()['x-tiens-sumber']).toBe('cadangan');
    const isiCadangan = await halaman.text();
    expect(isiCadangan).toContain('Halaman cadangan');
    expect(isiCadangan).toContain('node scripts/siapkan-tiens.mjs');
    const halamanLain = await request.get(`${BASE}/api/tiens/tidak-ada.html`);
    expect(halamanLain.status()).toBe(404);

    await bukaEditorTiens(page);
    const editor = await muatHalaman(page, 'index.html');
    await expect(editor).toHaveValue(/Halaman cadangan/);
    await expect(page.locator('[role="alert"]', { hasText: 'Situs Tiens lokal belum tersedia' })).toHaveCount(0);
    const preview = page.frameLocator('iframe[title="Pratinjau halaman Tiens"]');
    await expect(preview.getByRole('heading', { name: 'TIENS Indonesia' })).toBeVisible();
  } finally {
    if (existsSync(sembunyi)) await rename(sembunyi, SITUS_DIR);
    if (adaArsipAsli && existsSync(arsipCadangan)) await rename(arsipCadangan, arsip);
    for (const { asli, cadangan } of arsipLain) {
      const jalurCadangan = path.join(process.cwd(), cadangan);
      if (existsSync(jalurCadangan)) await rename(jalurCadangan, path.join(process.cwd(), asli));
    }
  }

  // Setelah folder dipulihkan dan halaman dimuat ulang, daftar halaman situs lengkap tersedia lagi.
  // Jangan pakai networkidle di sini: pemulihan folder membuat dev server memindai ulang berkas situs.
  await page.goto(`${BASE}/?tab=tiens`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => localStorage.setItem('tiens_base_url', '/api/tiens'));
  await page.reload({ waitUntil: 'domcontentloaded' });
  const select = page.getByLabel('Pilih halaman website Tiens');
  await expect(select).toBeVisible({ timeout: 20_000 });
  await expect.poll(async () => select.locator('option').count(), { timeout: 20_000 }).toBeGreaterThan(1);
});

test('Studio Website Tiens: rute folder memakai arsip zip saat folder situs tidak ada', async ({ page, request }) => {
  const errors = pantauGalatHalaman(page);
  const sembunyi = path.join(process.cwd(), 'tiens-website.__uji_hilang__');
  const arsip = path.join(process.cwd(), 'tiens-website.zip');
  const arsipCadangan = path.join(process.cwd(), 'tiens-website.__uji_zip_asli__.zip');
  const namaSub = 'sub arsip/arsip uji.html';
  const htmlUtama = `<!doctype html><html><head><title>Arsip Utama</title></head><body><h1>Halaman dari arsip zip</h1></body></html>`;
  const htmlSub = `<!doctype html><html><head><title>Arsip Sub</title></head><body><h1>Sub di arsip</h1></body></html>`;
  const css = 'body { color: rgb(1, 2, 3); }';
  if (existsSync(sembunyi)) {
    if (!existsSync(SITUS_DIR)) await rename(sembunyi, SITUS_DIR);
    else await rm(sembunyi, { recursive: true, force: true });
  }
  if (existsSync(arsipCadangan)) {
    if (!existsSync(arsip)) await rename(arsipCadangan, arsip);
    else await rm(arsipCadangan, { force: true });
  }
  const adaArsipAsli = existsSync(arsip);
  await rename(SITUS_DIR, sembunyi);
  if (adaArsipAsli) await rename(arsip, arsipCadangan);
  try {
    const zip = new JSZip();
    zip.file('tiens-website/index.html', htmlUtama);
    zip.file(`tiens-website/${namaSub}`, htmlSub);
    zip.file('tiens-website/gaya uji.css', css);
    await writeFile(arsip, await zip.generateAsync({ type: 'nodebuffer' }));

    const daftar = await request.get(`${BASE}/api/tiens?list=pages`);
    expect(daftar.status()).toBe(200);
    expect((await daftar.json()).sort()).toEqual(['index.html', namaSub].sort());
    const jalurSub = namaSub.split('/').map(encodeURIComponent).join('/');
    const halaman = await request.get(`${BASE}/api/tiens/${jalurSub}`);
    expect(halaman.status()).toBe(200);
    expect(halaman.headers()['content-type']).toContain('text/html');
    expect(await halaman.text()).toBe(htmlSub);
    const gaya = await request.get(`${BASE}/api/tiens/gaya%20uji.css`);
    expect(gaya.status()).toBe(200);
    expect(gaya.headers()['content-type']).toContain('text/css');
    expect(await gaya.text()).toBe(css);

    await bukaEditorTiens(page);
    const editor = await muatHalaman(page, 'index.html');
    await expect(editor).toHaveValue(htmlUtama);
    const preview = page.frameLocator('iframe[title="Pratinjau halaman Tiens"]');
    await expect(preview.getByRole('heading', { name: 'Halaman dari arsip zip' })).toBeVisible();
    await expect(page.getByLabel('Pilih halaman website Tiens').locator('option').filter({ hasText: namaSub })).toHaveCount(1);
    expect(errors).toEqual([]);
  } finally {
    await rm(arsip, { force: true });
    if (existsSync(sembunyi)) await rename(sembunyi, SITUS_DIR);
    if (adaArsipAsli && existsSync(arsipCadangan)) await rename(arsipCadangan, arsip);
  }
});

test('Studio Website Tiens: arsip bernama asli (tiens-website 1.zip) memuat 23 halaman, lalu sunting, simpan, muat ulang, dan unduh', async ({ page, request }) => {
  const errors = pantauGalatHalaman(page);
  const sembunyi = path.join(process.cwd(), 'tiens-website.__uji_arsip_asli_hilang__');
  const arsipUtama = path.join(process.cwd(), 'tiens-website.zip');
  const arsipUtamaCadangan = path.join(process.cwd(), 'tiens-website.__uji_zip_utama__.zip');
  const arsipAsli = path.join(process.cwd(), 'tiens-website 1.zip');
  const arsipAsliCadangan = path.join(process.cwd(), 'tiens-website 1.__uji_asli_nyata__.zip');

  // Pulihkan sisa dari jalankan sebelumnya.
  if (existsSync(sembunyi)) {
    if (!existsSync(SITUS_DIR)) await rename(sembunyi, SITUS_DIR);
    else await rm(sembunyi, { recursive: true, force: true });
  }
  if (existsSync(arsipUtamaCadangan)) {
    if (!existsSync(arsipUtama)) await rename(arsipUtamaCadangan, arsipUtama);
    else await rm(arsipUtamaCadangan, { force: true });
  }
  if (existsSync(arsipAsliCadangan)) {
    if (!existsSync(arsipAsli)) await rename(arsipAsliCadangan, arsipAsli);
    else await rm(arsipAsliCadangan, { force: true });
  }

  // Sembunyikan folder dan semua arsip tiens-website*.zip yang cocok, agar hanya arsip uji yang dipakai.
  const adaArsipUtama = existsSync(arsipUtama);
  const adaArsipAsliNyata = existsSync(arsipAsli);
  const arsipLain = (await readdir(process.cwd())).filter(
    (nama) => /^tiens[-_ ]?website(?:\s*\(?\d+\)?)?\.zip$/i.test(nama) && nama !== 'tiens-website 1.zip',
  );
  const arsipLainCadangan: Array<{ dari: string; ke: string }> = [];
  await rename(SITUS_DIR, sembunyi);
  if (adaArsipUtama) await rename(arsipUtama, arsipUtamaCadangan);
  if (adaArsipAsliNyata) await rename(arsipAsli, arsipAsliCadangan);
  for (const nama of arsipLain) {
    const dari = path.join(process.cwd(), nama);
    const ke = path.join(process.cwd(), `${nama}.__uji_arsip_lain__`);
    if (existsSync(dari) && !existsSync(ke)) {
      await rename(dari, ke);
      arsipLainCadangan.push({ dari, ke });
    }
  }

  // Buat arsip uji bernama asli (pola "tiens-website 1.zip") dengan 23 halaman HTML.
  const zip = new JSZip();
  const folder = zip.folder('tiens-website 1');
  if (!folder) throw new Error('Gagal membuat folder arsip uji.');
  folder.file('index.html', '<!doctype html><html><head><title>Beranda Arsip Asli</title></head><body><h1>Beranda</h1></body></html>');
  for (let i = 2; i <= 23; i += 1) {
    folder.file(`halaman-${i}.html`, `<!doctype html><html><head><title>Halaman ${i}</title></head><body><h1>Halaman ${i}</h1></body></html>`);
  }
  const bytes = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  await writeFile(arsipAsli, bytes);

  try {
    // Daftar halaman dari arsip: 23 halaman, termasuk index.html.
    const daftar = await request.get(`${BASE}/api/tiens?list=pages`);
    expect(daftar.status()).toBe(200);
    const halaman = (await daftar.json()) as string[];
    expect(halaman).toHaveLength(23);
    expect(halaman).toContain('index.html');

    await bukaEditorTiens(page);
    const select = page.getByLabel('Pilih halaman website Tiens');
    await expect(select).toBeVisible();
    await expect.poll(async () => select.locator('option').count(), { timeout: 20_000 }).toBe(23);

    const editor = await muatHalaman(page, 'index.html');
    const original = await editor.inputValue();
    expect(original.length).toBeGreaterThan(0);

    const marker = `UJI-ARSIP-ASLI-${Date.now()}`;
    const edited = `${original}\n<p id="uji-arsip-asli">${marker}</p>`;
    await editor.fill(edited);
    const preview = page.frameLocator('iframe[title="Pratinjau halaman Tiens"]');
    await expect(preview.getByText(marker)).toBeVisible();

    await page.getByRole('button', { name: 'Simpan', exact: true }).click();
    await expect(page.getByText('Halaman disimpan di perangkat.')).toBeVisible();

    // Muat ulang aplikasi: suntingan tersimpan dipulihkan dari localStorage.
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(editor).toHaveValue(edited, { timeout: 20_000 });
    await expect(page.frameLocator('iframe[title="Pratinjau halaman Tiens"]').getByText(marker)).toBeVisible();

    // Unduh halaman hasil suntingan.
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Unduh HTML', exact: true }).click(),
    ]);
    expect(download.suggestedFilename()).toBe('index.html');
    const downloaded = await readFile(await download.path(), 'utf8');
    expect(downloaded).toBe(edited);
    expect(errors).toEqual([]);
  } finally {
    // Hapus arsip uji yang dibuat agar tidak meninggalkan berkas.
    await rm(arsipAsli, { force: true });
    if (existsSync(sembunyi)) await rename(sembunyi, SITUS_DIR);
    if (adaArsipUtama && existsSync(arsipUtamaCadangan)) await rename(arsipUtamaCadangan, arsipUtama);
    if (adaArsipAsliNyata && existsSync(arsipAsliCadangan)) await rename(arsipAsliCadangan, arsipAsli);
    for (const { dari, ke } of arsipLainCadangan) {
      if (existsSync(ke)) await rename(ke, dari);
    }
  }
});

test('Studio Website Tiens: halaman di subfolder bisa dimuat, dikembalikan, disunting, dan dipulihkan', async ({ page }) => {
  const errors = pantauGalatHalaman(page);
  const folderUji = path.join(SITUS_DIR, 'uji-e2e-editor');
  const namaHalaman = 'uji-e2e-editor/sub halaman/halaman-sub.html';
  const isiAsli = `<!doctype html><html><head><title>Halaman Subfolder Uji</title></head><body><h1>Isi subfolder uji</h1></body></html>`;
  const edited = `${isiAsli}\n<!-- suntingan subfolder -->`;
  await mkdir(path.dirname(path.join(SITUS_DIR, namaHalaman)), { recursive: true });
  await writeFile(path.join(SITUS_DIR, namaHalaman), isiAsli);
  const responsApi: { url: string; status: number }[] = [];
  page.on('response', (res) => {
    if (res.url().includes('/api/tiens/')) responsApi.push({ url: decodeURIComponent(res.url()), status: res.status() });
  });
  try {
    await bukaEditorTiens(page);
    const select = page.getByLabel('Pilih halaman website Tiens');
    await expect(select).toBeVisible();
    await expect(select.locator('option').filter({ hasText: namaHalaman })).toHaveCount(1, { timeout: 15_000 });
    const editor = await muatHalaman(page, namaHalaman);
    await expect(editor).toHaveValue(isiAsli);
    // Jalur subfolder dengan spasi diminta utuh ke rute folder Tiens.
    expect(responsApi.some((r) => r.url.endsWith(`/api/tiens/${namaHalaman}`) && r.status === 200)).toBe(true);
    const preview = page.frameLocator('iframe[title="Pratinjau halaman Tiens"]');
    await expect(preview.getByRole('heading', { name: 'Isi subfolder uji' })).toBeVisible();

    // Kembalikan membuang suntingan sementara ke isi asli dari server.
    await editor.fill(`${isiAsli}\n<!-- sementara -->`);
    await page.getByRole('button', { name: 'Kembalikan', exact: true }).click();
    await expect(editor).toHaveValue(isiAsli);

    // Sunting dan simpan halaman di subfolder: nilainya dipulihkan setelah muat ulang.
    await editor.fill(edited);
    await page.getByRole('button', { name: 'Simpan', exact: true }).click();
    await expect(page.getByText('Halaman disimpan di perangkat.')).toBeVisible();
    await page.reload({ waitUntil: 'networkidle' });
    // Setelah muat ulang, pilih lagi halaman subfolder: suntingan tersimpan dipulihkan.
    const editorSetelahMuatUlang = await muatHalaman(page, namaHalaman);
    await expect(editorSetelahMuatUlang).toHaveValue(edited, { timeout: 15_000 });
    expect(errors).toEqual([]);
  } finally {
    await rm(folderUji, { recursive: true, force: true });
  }
});

test('Studio Website Tiens: nama berkas dengan spasi bisa dimuat, disunting, disimpan, dan diunduh', async ({ page }) => {
  const errors = pantauGalatHalaman(page);
  const namaHalaman = 'halaman uji e2e dengan spasi.html';
  const isiAsli = `<!doctype html><html><head><title>Halaman Spasi Uji</title></head><body><h1>Isi berkas berspasi</h1></body></html>`;
  const edited = `${isiAsli}\n<!-- suntingan nama berspasi -->`;
  await writeFile(path.join(SITUS_DIR, namaHalaman), isiAsli);
  const responsApi: { url: string; status: number }[] = [];
  page.on('response', (res) => {
    if (res.url().includes('/api/tiens/')) responsApi.push({ url: decodeURIComponent(res.url()), status: res.status() });
  });
  try {
    await bukaEditorTiens(page);
    const editor = await muatHalaman(page, namaHalaman);
    await expect(editor).toHaveValue(isiAsli);
    // Spasi pada nama berkas di-encode di URL dan tetap dilayani rute folder Tiens.
    expect(responsApi.some((r) => r.url.endsWith(`/api/tiens/${namaHalaman}`) && r.status === 200)).toBe(true);
    const preview = page.frameLocator('iframe[title="Pratinjau halaman Tiens"]');
    await expect(preview.getByText('Isi berkas berspasi')).toBeVisible();

    await editor.fill(edited);
    await page.getByRole('button', { name: 'Simpan', exact: true }).click();
    await expect(page.getByText('Halaman disimpan di perangkat.')).toBeVisible();
    await page.reload({ waitUntil: 'networkidle' });
    const editorSetelahMuatUlang = await muatHalaman(page, namaHalaman);
    await expect(editorSetelahMuatUlang).toHaveValue(edited, { timeout: 15_000 });
    await expect(page.frameLocator('iframe[title="Pratinjau halaman Tiens"]').getByText('Isi berkas berspasi')).toBeVisible();

    // Nama berkas dengan spasi tetap utuh saat diunduh, beserta suntingannya.
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Unduh HTML', exact: true }).click(),
    ]);
    expect(download.suggestedFilename()).toBe(namaHalaman);
    const downloaded = await readFile(await download.path(), 'utf8');
    expect(downloaded).toBe(edited);
    expect(errors).toEqual([]);
  } finally {
    await rm(path.join(SITUS_DIR, namaHalaman), { force: true });
  }
});

test('Studio Website Tiens: mode URL eksternal menyembunyikan penyunting dan memakai HTML tersimpan saat gagal', async ({ page }) => {
  const errors = pantauGalatHalaman(page);
  const urlEksternal = `${BASE}/situs-tiens-eksternal-uji`;
  const htmlEksternal = `<!doctype html><html><head><title>Eksternal Uji</title></head><body><h1>Halaman Eksternal Uji</h1></body></html>`;
  let modeSukses = true;
  const permintaanEksternal: string[] = [];
  let jumlahDaftarLokal = 0;
  page.on('request', (req) => {
    if (req.url().includes('?list=pages')) jumlahDaftarLokal += 1;
  });
  await page.route('**/situs-tiens-eksternal-uji*', async (route) => {
    permintaanEksternal.push(route.request().url());
    if (!modeSukses) {
      await route.fulfill({ status: 503, contentType: 'text/plain', body: 'Layanan sibuk' });
      return;
    }
    await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: htmlEksternal });
  });

  await page.goto(`${BASE}/?tab=tiens`, { waitUntil: 'networkidle' });
  await page.evaluate(() => {
    localStorage.removeItem('tiens_base_url');
    localStorage.removeItem('tiens_cached_html');
    localStorage.removeItem('tiens_last_status');
    localStorage.removeItem('tiens_edited_pages');
  });
  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.getByLabel('Pilih halaman website Tiens')).toBeVisible({ timeout: 15_000 });

  // Mulai dari mode lokal, lalu ganti URL ke situs eksternal lewat formulir.
  const daftarLokalAwal = jumlahDaftarLokal;
  await page.getByLabel('URL dasar situs Tiens').fill(urlEksternal);
  await page.getByRole('button', { name: 'Simpan URL' }).click();
  await expect.poll(() => permintaanEksternal.length, { timeout: 15_000 }).toBeGreaterThan(0);
  expect(permintaanEksternal[0]).toBe(urlEksternal);
  await expect(page.getByText('Tersambung', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('tiens_base_url'))).toBe(urlEksternal);

  // Mode eksternal: penyunting halaman lokal tidak tersedia dan daftar halaman tidak diminta.
  await expect(page.getByText('Penyunting hanya tersedia untuk situs yang dilayani lokal (/api/tiens).')).toBeVisible();
  await expect(page.getByLabel('Pilih halaman website Tiens')).toHaveCount(0);
  await expect(page.getByLabel('Editor HTML halaman Tiens')).toHaveCount(0);
  await expect(page.getByLabel('Instruksi edit teks AI')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Muat halaman' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Unduh HTML', exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Buka website Tiens' })).toHaveAttribute('href', `${urlEksternal}/`);
  expect(jumlahDaftarLokal).toBe(daftarLokalAwal);

  // Saat situs eksternal gagal, HTML tersimpan dari percobaan sukses ditampilkan.
  modeSukses = false;
  await page.getByRole('button', { name: 'Simpan URL' }).click();
  await expect.poll(() => permintaanEksternal.length, { timeout: 15_000 }).toBeGreaterThan(1);
  await expect(page.getByText('Situs gagal dimuat: menampilkan HTML tersimpan dari peramban.')).toBeVisible();
  const cachedFrame = page.frameLocator('iframe[title="Pratinjau HTML tersimpan Tiens"]');
  await expect(cachedFrame.getByRole('heading', { name: 'Halaman Eksternal Uji' })).toBeVisible();
  await expect(page.getByLabel('Editor HTML halaman Tiens')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('Studio Website Tiens: AI hanya mengedit teks halaman aktif di editor', async ({ page }) => {
  const errors = pantauGalatHalaman(page);
  const namaHalaman = 'uji-e2e-ai.html';
  const isiAsli = '<!doctype html><html><head><title>Judul Lama</title></head><body><h1>Judul Lama</h1><p>Isi lama halaman.</p><script>window.isi = "Judul Lama";</script></body></html>';
  await writeFile(path.join(SITUS_DIR, namaHalaman), isiAsli);
  const bodies: { halaman?: string; html?: string; instruksi?: string }[] = [];
  const headers: Record<string, string>[] = [];
  await page.route('**/api/tiens-ai', async (route) => {
    const body = (route.request().postDataJSON() ?? {}) as { halaman?: string; html?: string; instruksi?: string };
    bodies.push(body);
    headers.push(route.request().headers());
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true,
        aksi: 'teks',
        html: String(body.html ?? '')
          .replace('<title>Judul Lama</title>', '<title>Judul Baru</title>')
          .replace('<h1>Judul Lama</h1>', '<h1>Judul Baru</h1>'),
        ringkasan: 'Judul diperbarui.',
      }),
    });
  });
  try {
    await bukaEditorTiens(page);
    const editor = await muatHalaman(page, namaHalaman);
    await expect(page.getByLabel('Instruksi edit teks AI')).toBeVisible();

    await page.getByLabel('Instruksi edit teks AI').fill('Ganti judul menjadi Judul Baru.');
    await page.getByRole('button', { name: 'Edit teks dengan AI' }).click();
    await expect(editor).toHaveValue(/<h1>Judul Baru<\/h1>/);
    await expect(editor).toHaveValue(/<title>Judul Baru<\/title>/);
    // Isi script tidak ikut berubah karena hanya teks tampil yang boleh diedit.
    await expect(editor).toHaveValue(/window\.isi = "Judul Lama";/);
    const preview = page.frameLocator('iframe[title="Pratinjau halaman Tiens"]');
    await expect(preview.getByRole('heading', { name: 'Judul Baru' })).toBeVisible();
    await expect(page.getByText(/Perubahan hanya ada di editor; belum disimpan atau ditulis ke situs\./)).toBeVisible();

    expect(bodies).toHaveLength(1);
    expect(bodies[0].halaman).toBe(namaHalaman);
    expect(bodies[0].instruksi).toBe('Ganti judul menjadi Judul Baru.');
    expect(headers[0]['x-tiens-admin-key']).toBeUndefined();
    // Hasil AI belum disimpan otomatis ke perangkat.
    expect(await page.evaluate(() => localStorage.getItem('tiens_edited_pages'))).toBeNull();
    expect(errors).toEqual([]);
  } finally {
    await rm(path.join(SITUS_DIR, namaHalaman), { force: true });
  }
});

test('Studio Website Tiens: aksi di luar edit teks meminta izin admin dulu', async ({ page }) => {
  const errors = pantauGalatHalaman(page);
  const namaHalaman = 'uji-e2e-ai-izin.html';
  const isiAsli = '<!doctype html><html><body><h1>Halaman Izin</h1><p>Isi tetap.</p></body></html>';
  await writeFile(path.join(SITUS_DIR, namaHalaman), isiAsli);
  const kunciTerlihat: (string | undefined)[] = [];
  await page.route('**/api/tiens-ai', async (route) => {
    const kunci = route.request().headers()['x-tiens-admin-key'];
    kunciTerlihat.push(kunci);
    if (!kunci) {
      await route.fulfill({
        status: 403,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: false,
          butuhIzin: 'tulis',
          error: 'AI hanya boleh mengedit teks halaman aktif. Untuk menulis ke situs, minta izin admin dulu.',
        }),
      });
      return;
    }
    await route.fulfill({
      status: 403,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: false,
        butuhIzin: 'tulis',
        diizinkan: true,
        error: 'Izin admin diterima, tetapi penulisan ke situs belum diaktifkan pada tahap ini. Perubahan hanya diterapkan di editor.',
      }),
    });
  });
  try {
    await bukaEditorTiens(page);
    const editor = await muatHalaman(page, namaHalaman);
    await page.getByLabel('Instruksi edit teks AI').fill('Tulis perubahan ini ke situs.');
    await page.getByRole('button', { name: 'Edit teks dengan AI' }).click();

    const alert = page.locator('[role="alert"]', { hasText: 'Perlu izin admin untuk menulis ke situs' });
    await expect(alert).toBeVisible();
    await expect(alert).toContainText('AI hanya boleh mengedit teks halaman aktif. Untuk menulis ke situs, minta izin admin dulu.');
    // Halaman tidak berubah tanpa izin admin.
    await expect(editor).toHaveValue(isiAsli);

    await page.getByLabel('Kunci izin admin').fill('kunci-uji');
    await page.getByRole('button', { name: 'Kirim izin admin' }).click();
    await expect(alert).toHaveCount(0);
    await expect(page.getByText(/Izin admin diterima, tetapi penulisan ke situs belum diaktifkan/)).toBeVisible();
    await expect(editor).toHaveValue(isiAsli);
    expect(kunciTerlihat).toEqual([undefined, 'kunci-uji']);
    expect(errors).toEqual([]);
  } finally {
    await rm(path.join(SITUS_DIR, namaHalaman), { force: true });
  }
});
