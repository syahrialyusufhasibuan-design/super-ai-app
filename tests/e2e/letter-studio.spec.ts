import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const BASE = process.env.SUPERAI_URL ?? 'http://127.0.0.1:54499';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO7Zx2kAAAAASUVORK5CYII=', 'base64');

test('Studio Surat: kop tampil/sembunyi dan logo tampil di pratinjau', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(`${BASE}/?tab=surat`, { waitUntil: 'networkidle' });
  const preview = page.frameLocator('iframe[title="Pratinjau surat"]');

  await expect(preview.getByText('Nama Instansi / Organisasi')).toBeVisible();

  // Sembunyikan kop: nama instansi tidak lagi tampil di pratinjau.
  await page.getByRole('checkbox', { name: /Tampilkan kop surat/i }).uncheck();
  await page.waitForTimeout(300);
  await expect(preview.getByText('Nama Instansi / Organisasi')).toHaveCount(0);

  // Tampilkan lagi kop.
  await page.getByRole('checkbox', { name: /Tampilkan kop surat/i }).check();
  await page.waitForTimeout(300);
  await expect(preview.getByText('Nama Instansi / Organisasi')).toBeVisible();

  // Unggah logo valid dan pastikan img.logo tampil.
  await page.setInputFiles('input[type="file"][accept*="image/png"]', {
    name: 'logo.png',
    mimeType: 'image/png',
    buffer: PNG,
  });
  await page.waitForTimeout(500);
  await expect(preview.locator('img.logo')).toHaveCount(1);

  expect(errors).toEqual([]);
});

test('Studio Surat: ekspor DOCX/PDF dengan kop dan logo tidak error', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(`${BASE}/?tab=surat`, { waitUntil: 'networkidle' });
  await page.setInputFiles('input[type="file"][accept*="image/png"]', {
    name: 'logo.png',
    mimeType: 'image/png',
    buffer: PNG,
  });
  await page.waitForTimeout(500);

  await page.getByRole('button', { name: 'DOCX', exact: true }).click();
  await page.waitForTimeout(1000);
  await page.getByRole('button', { name: 'PDF', exact: true }).click();
  await page.waitForTimeout(1000);

  expect(errors).toEqual([]);
});

/** Unggah tanda tangan, lalu pastikan tersimpan sebagai PNG/JPEG dan ikut di ekspor DOCX/PDF. */
async function cekTandaTanganDiekspor(page: import('@playwright/test').Page, berkas: { name: string; mimeType: string; buffer: Buffer }) {
  // Input berkas pertama untuk logo, kedua untuk tanda tangan.
  await page.locator('input[type="file"]').nth(1).setInputFiles(berkas);
  await expect(page.getByAltText('Tanda tangan')).toBeVisible({ timeout: 5000 });

  const bacaDraf = () => page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k === 'superai.surat.v1' || k.startsWith('superai.surat.v1@'));
    try {
      return key ? JSON.parse(localStorage.getItem(key) ?? '{}') : {};
    } catch {
      return {};
    }
  });
  await expect.poll(async () => String((await bacaDraf()).ttdLogo ?? '')).toMatch(/^data:image\/(png|jpeg);base64,/);

  const ttd = String((await bacaDraf()).ttdLogo);
  expect(ttd).not.toMatch(/image\/(webp|gif)/);
  const mime = ttd.match(/^data:(image\/[\w+.-]+);/)?.[1];
  const ext = mime === 'image/png' ? 'png' : 'jpeg';

  // DOCX: tanda tangan disematkan sebagai PNG atau JPEG di word/media.
  const [docxDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'DOCX', exact: true }).click(),
  ]);
  await expect(page.getByText('Surat DOCX berhasil diunduh.')).toBeVisible();
  const docx = await readFile(await docxDownload.path());
  expect(docx.includes(Buffer.from(`word/media/image1.${ext}`))).toBe(true);
  expect(docx.includes(Buffer.from('word/media/image1.webp'))).toBe(false);
  expect(docx.includes(Buffer.from('word/media/image1.gif'))).toBe(false);

  // PDF: ada objek gambar (XObject) hasil sematan tanda tangan.
  const [pdfDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'PDF', exact: true }).click(),
  ]);
  await expect(page.getByText('Surat PDF berhasil diunduh.')).toBeVisible();
  const pdf = (await readFile(await pdfDownload.path())).toString('latin1');
  expect((pdf.match(/\/Subtype\s*\/Image/g) ?? []).length).toBeGreaterThanOrEqual(1);
  expect(pdf).toContain(ext === 'jpeg' ? '/DCTDecode' : '/FlateDecode');
}

test('Studio Surat: tanda tangan menolak berkas salah atau terlalu besar, lalu bisa dihapus', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(`${BASE}/?tab=surat`, { waitUntil: 'networkidle' });
  const inputTtd = page.getByLabel('Berkas tanda tangan');

  // Bukan gambar ditolak dengan pesan jelas.
  await inputTtd.setInputFiles({ name: 'ttd.txt', mimeType: 'text/plain', buffer: Buffer.from('bukan gambar') });
  await expect(page.getByText('Tanda tangan harus berupa gambar PNG, JPG, WebP, atau GIF.')).toBeVisible();
  await expect(page.getByAltText('Tanda tangan')).toHaveCount(0);

  // Lebih dari 1,5 MB ditolak dengan pesan jelas.
  await inputTtd.setInputFiles({ name: 'besar.png', mimeType: 'image/png', buffer: Buffer.alloc(1_600_000, 1) });
  await expect(page.getByText('Ukuran berkas tanda tangan maksimal 1,5 MB.')).toBeVisible();
  await expect(page.getByAltText('Tanda tangan')).toHaveCount(0);

  // Unggah tanda tangan sah: tampil di formulir dan pratinjau.
  await inputTtd.setInputFiles({ name: 'ttd.png', mimeType: 'image/png', buffer: PNG });
  await expect(page.getByAltText('Tanda tangan')).toBeVisible({ timeout: 5000 });
  const preview = page.frameLocator('iframe[title="Pratinjau surat"]');
  await expect(preview.locator('img.ttd-img')).toHaveCount(1);

  // Hapus tanda tangan: hilang dari formulir, pratinjau, dan draf tersimpan.
  await page.getByRole('button', { name: 'Hapus tanda tangan' }).click();
  await expect(page.getByAltText('Tanda tangan')).toHaveCount(0);
  await expect(preview.locator('img.ttd-img')).toHaveCount(0);
  await expect.poll(async () => page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k === 'superai.surat.v1' || k.startsWith('superai.surat.v1@'));
    if (!key) return 'belum';
    try { return String(JSON.parse(localStorage.getItem(key) ?? '{}').ttdLogo ?? 'belum'); } catch { return 'belum'; }
  })).toBe('');

  // Setelah dihapus, ekspor DOCX tidak lagi memuat gambar tanda tangan.
  const [docxDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'DOCX', exact: true }).click(),
  ]);
  const docx = await readFile(await docxDownload.path());
  expect(docx.includes(Buffer.from('word/media/'))).toBe(false);

  expect(errors).toEqual([]);
});

test('Studio Surat: undo setelah menghapus tanda tangan mengembalikan tanda tangan ke pratinjau dan draf', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(`${BASE}/?tab=surat`, { waitUntil: 'networkidle' });
  const inputTtd = page.getByLabel('Berkas tanda tangan');
  const preview = page.frameLocator('iframe[title="Pratinjau surat"]');
  const bacaTtd = () => page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k === 'superai.surat.v1' || k.startsWith('superai.surat.v1@'));
    try {
      return key ? String(JSON.parse(localStorage.getItem(key) ?? '{}').ttdLogo ?? '') : '';
    } catch {
      return '';
    }
  });

  // Unggah tanda tangan sah dan tunggu draf tersimpan di perangkat.
  await inputTtd.setInputFiles({ name: 'ttd.png', mimeType: 'image/png', buffer: PNG });
  await expect(page.getByAltText('Tanda tangan')).toBeVisible({ timeout: 5000 });
  await expect(preview.locator('img.ttd-img')).toHaveCount(1);
  await expect.poll(bacaTtd).toMatch(/^data:image\/png;base64,/);
  const ttdAwal = await bacaTtd();

  // Hapus: tanda tangan hilang dari formulir, pratinjau, dan draf; banner Undo muncul.
  await page.getByRole('button', { name: 'Hapus tanda tangan' }).click();
  const banner = page.getByRole('status').filter({ hasText: 'Tanda tangan dihapus' });
  await expect(banner).toBeVisible();
  await expect(banner.getByRole('button', { name: 'Undo' })).toBeVisible();
  await expect(page.getByAltText('Tanda tangan')).toHaveCount(0);
  await expect(preview.locator('img.ttd-img')).toHaveCount(0);
  await expect.poll(bacaTtd).toBe('');

  // Tekan Undo: tanda tangan kembali ke pratinjau dan formulir, lalu tersimpan lagi.
  await banner.getByRole('button', { name: 'Undo' }).click();
  await expect(banner).toHaveCount(0);
  await expect(preview.locator('img.ttd-img')).toHaveCount(1);
  await expect(page.getByAltText('Tanda tangan')).toBeVisible();
  await expect.poll(bacaTtd).toBe(ttdAwal);
  expect(errors).toEqual([]);
});

test('Studio Surat: tanda tangan GIF diubah ke PNG/JPEG dan muncul di ekspor PDF serta DOCX', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  // GIF 1x1 yang sah, bukan WebP/GIF kosong.
  const GIF = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');

  await page.goto(`${BASE}/?tab=surat`, { waitUntil: 'networkidle' });
  await cekTandaTanganDiekspor(page, { name: 'ttd.gif', mimeType: 'image/gif', buffer: GIF });

  expect(errors).toEqual([]);
});

test('Studio Surat: tanda tangan WebP diubah ke PNG/JPEG dan muncul di ekspor PDF serta DOCX', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(`${BASE}/?tab=surat`, { waitUntil: 'networkidle' });

  // Buat berkas WebP asli dengan encoder WebP bawaan browser.
  const webpBase64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 16;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Kanvas tidak tersedia.');
    ctx.fillStyle = '#1e88e5';
    ctx.fillRect(0, 0, 16, 16);
    return canvas.toDataURL('image/webp').split(',')[1] ?? '';
  });
  const WEBP = Buffer.from(webpBase64, 'base64');
  expect(WEBP.subarray(0, 4).toString('ascii')).toBe('RIFF');
  expect(WEBP.subarray(8, 12).toString('ascii')).toBe('WEBP');

  await cekTandaTanganDiekspor(page, { name: 'ttd.webp', mimeType: 'image/webp', buffer: WEBP });

  expect(errors).toEqual([]);
});

test('Studio Surat: tombol Simpan dua kali dalam jendela autosave membuat versi tanpa duplikat', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(`${BASE}/?tab=surat`, { waitUntil: 'networkidle' });

  const riwayat = page.getByRole('region', { name: 'Riwayat versi draf' });
  const pulihkan = riwayat.getByRole('button', { name: 'Pulihkan versi' });
  const isi = page.getByLabel('Isi surat');
  const simpan = page.getByRole('button', { name: 'Simpan', exact: true });
  const bacaVersi = () => page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k === 'superai.surat.versions.v1' || k.startsWith('superai.surat.versions.v1@'));
    if (!key) return [];
    try {
      const list = JSON.parse(localStorage.getItem(key) ?? '[]');
      return Array.isArray(list) ? list.map((v: { id: string; draft: { isi: string } }) => ({ id: v.id, isi: v.draft.isi })) : [];
    } catch {
      return [];
    }
  });

  // Autosave awal membuat satu versi.
  await expect(isi).toBeVisible();
  await expect(pulihkan).toHaveCount(1, { timeout: 5000 });

  // Edit + autosave 500 ms masih di dalam interval 2 menit: belum ada versi baru.
  await isi.fill('Isi pertama uji tombol Simpan.');
  await page.waitForTimeout(800);
  await expect(pulihkan).toHaveCount(1);

  // Klik Simpan pertama: satu versi baru langsung dibuat.
  await simpan.click();
  await expect(pulihkan).toHaveCount(2);
  expect(await bacaVersi()).toHaveLength(2);

  // Edit lagi, masih di dalam interval autosave.
  await isi.fill('Isi kedua uji tombol Simpan.');
  await page.waitForTimeout(800);
  await expect(pulihkan).toHaveCount(2);

  // Klik Simpan kedua: satu versi baru lagi.
  await simpan.click();
  await expect(pulihkan).toHaveCount(3);
  expect(await bacaVersi()).toHaveLength(3);

  // Klik Simpan tanpa perubahan isi: tidak membuat duplikat.
  await simpan.click();
  await expect(pulihkan).toHaveCount(3);

  // Tiga versi unik: id dan isi berbeda, versi terbaru berisi draf terakhir.
  const versi = await bacaVersi();
  expect(versi).toHaveLength(3);
  expect(new Set(versi.map((v: { id: string }) => v.id)).size).toBe(3);
  expect(new Set(versi.map((v: { isi: string }) => v.isi)).size).toBe(3);
  expect(versi[0].isi).toBe('Isi kedua uji tombol Simpan.');

  expect(errors).toEqual([]);
});

test('Studio Surat: pulihkan versi lama menyimpan draf saat ini lalu mengganti seluruh draf', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(`${BASE}/?tab=surat`, { waitUntil: 'networkidle' });

  const riwayat = page.getByRole('region', { name: 'Riwayat versi draf' });
  const pulihkan = riwayat.getByRole('button', { name: 'Pulihkan versi' });
  const nama = page.getByLabel('Nama instansi');
  const isi = page.getByLabel('Isi surat');
  const kop = page.getByRole('checkbox', { name: /Tampilkan kop surat/i });
  const simpan = page.getByRole('button', { name: 'Simpan', exact: true });
  const bacaVersi = () => page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k === 'superai.surat.versions.v1' || k.startsWith('superai.surat.versions.v1@'));
    if (!key) return [];
    try {
      const list = JSON.parse(localStorage.getItem(key) ?? '[]');
      return Array.isArray(list)
        ? list.map((v: { id: string; draft: { namaInstansi: string; isi: string; kopAktif: boolean } }) => ({
            id: v.id, namaInstansi: v.draft.namaInstansi, isi: v.draft.isi, kopAktif: v.draft.kopAktif,
          }))
        : [];
    } catch {
      return [];
    }
  });
  const bacaDraf = () => page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k === 'superai.surat.v1' || k.startsWith('superai.surat.v1@'));
    try {
      return key ? JSON.parse(localStorage.getItem(key) ?? '{}') : {};
    } catch {
      return {};
    }
  });

  // Versi 1 dari autosave awal (draf bawaan).
  await expect(isi).toBeVisible();
  await expect(pulihkan).toHaveCount(1, { timeout: 5000 });

  // Simpan draf "lama" sebagai versi 2.
  await nama.fill('Instansi Lama');
  await isi.fill('Isi versi lama.');
  await page.waitForTimeout(700);
  await simpan.click();
  await expect(pulihkan).toHaveCount(2);
  expect((await bacaVersi())[0].isi).toBe('Isi versi lama.');

  // Draf terbaru belum menjadi versi karena autosave masih dalam interval.
  await nama.fill('Instansi Baru');
  await isi.fill('Isi draf baru.');
  await kop.uncheck();
  await page.waitForTimeout(700);
  await expect(pulihkan).toHaveCount(2);
  expect((await bacaDraf()).namaInstansi).toBe('Instansi Baru');

  // Pulihkan versi tertua (draf bawaan awal); perlu konfirmasi dulu.
  await pulihkan.last().click();
  await expect(riwayat.getByText(/Seluruh draf saat ini akan diganti/)).toBeVisible();
  // Sebelum konfirmasi, draf dan daftar versi belum berubah.
  await expect(nama).toHaveValue('Instansi Baru');
  await expect(pulihkan).toHaveCount(2);

  await page.getByRole('button', { name: 'Ya, pulihkan' }).click();

  // Daftar versi diperbarui: 3 versi, versi teratas adalah draf sebelum pulihkan.
  await expect(pulihkan).toHaveCount(3);
  const versi = await bacaVersi();
  expect(versi).toHaveLength(3);
  expect(new Set(versi.map((v: { id: string }) => v.id)).size).toBe(3);
  expect(versi[0].namaInstansi).toBe('Instansi Baru');
  expect(versi[0].isi).toBe('Isi draf baru.');
  expect(versi[0].kopAktif).toBe(false);

  // Seluruh draf diganti kembali ke draf bawaan, termasuk kop yang aktif lagi.
  await expect(nama).toHaveValue('Nama Instansi / Organisasi');
  await expect(isi).not.toHaveValue('Isi draf baru.');
  await expect(kop).toBeChecked();

  // Autosave berikutnya menulis draf pulihan tanpa menambah versi.
  await page.waitForTimeout(700);
  await expect(pulihkan).toHaveCount(3);
  const draf = await bacaDraf();
  expect(draf.namaInstansi).toBe('Nama Instansi / Organisasi');
  expect(draf.kopAktif).toBe(true);

  expect(errors).toEqual([]);
});

test('Studio Surat: autosave banyak edit dalam interval 2 menit tidak menambah versi', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(`${BASE}/?tab=surat`, { waitUntil: 'networkidle' });

  const riwayat = page.getByRole('region', { name: 'Riwayat versi draf' });
  const pulihkan = riwayat.getByRole('button', { name: 'Pulihkan versi' });
  const isi = page.getByLabel('Isi surat');
  const bacaDraf = () => page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k === 'superai.surat.v1' || k.startsWith('superai.surat.v1@'));
    try {
      return key ? JSON.parse(localStorage.getItem(key) ?? '{}') : {};
    } catch {
      return {};
    }
  });
  const bacaVersi = () => page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k === 'superai.surat.versions.v1' || k.startsWith('superai.surat.versions.v1@'));
    if (!key) return [];
    try {
      const list = JSON.parse(localStorage.getItem(key) ?? '[]');
      return Array.isArray(list) ? list.map((v: { id: string; draft: { isi: string } }) => ({ id: v.id, isi: v.draft.isi })) : [];
    } catch {
      return [];
    }
  });

  // Autosave awal membuat satu versi.
  await expect(isi).toBeVisible();
  await expect(pulihkan).toHaveCount(1, { timeout: 5000 });
  const versiAwal = await bacaVersi();
  expect(versiAwal).toHaveLength(1);

  // Enam edit berurutan, masing-masing diberi jeda agar autosave 500 ms jalan tiap kali.
  for (let i = 1; i <= 6; i++) {
    await isi.fill(`Isi edit ke-${i} dalam jendela autosave.`);
    await page.waitForTimeout(800);
    await expect(pulihkan).toHaveCount(1);
    expect((await bacaDraf()).isi).toBe(`Isi edit ke-${i} dalam jendela autosave.`);
  }

  // Draf terakhir tersimpan, tetapi versi tetap satu dan isinya versi awal.
  await page.waitForTimeout(600);
  await expect(pulihkan).toHaveCount(1);
  const versiAkhir = await bacaVersi();
  expect(versiAkhir).toHaveLength(1);
  expect(versiAkhir[0].id).toBe(versiAwal[0].id);
  expect(versiAkhir[0].isi).toBe(versiAwal[0].isi);
  expect((await bacaDraf()).isi).toBe('Isi edit ke-6 dalam jendela autosave.');

  expect(errors).toEqual([]);
});