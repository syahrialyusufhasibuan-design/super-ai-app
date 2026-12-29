import { test, expect } from '@playwright/test';

const BASE = process.env.SUPERAI_URL ?? 'http://127.0.0.1:54499';

const RESULTS_KEY = 'superai.studio-results.v1';

test('Hapus semua hasil studio: konfirmasi jelas dan tidak menghapus tanpa persetujuan', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  // Isi hasil dari beberapa studio, lalu bikin simpan hasil gagal (quota) supaya peringatan muncul.
  await page.addInitScript((key) => {
    const list = [
      { studio: 'dakwah', data: 'hasil naskah dakwah lama', at: Date.now() - 300000 },
      { studio: 'copywriting', data: 'hasil copy lama', at: Date.now() - 200000 },
      { studio: 'klipper', data: 'hasil klipper lama', at: Date.now() - 100000 },
    ];
    localStorage.setItem(key, JSON.stringify(list));

    // Bikin simpan hasil gagal seperti penyimpanan penuh.
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k: string, v: string) {
      if (k === key) {
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      }
      return original.call(this, k, v);
    };
  }, RESULTS_KEY);

  await page.goto(`${BASE}/?tab=dakwah`, { waitUntil: 'networkidle' });
  await expect(page.locator('h2').filter({ hasText: 'Studio Naskah Dakwah' }).first()).toBeVisible();

  // Buat draf supaya mencoba menyimpan hasil dan memicu peringatan penuh.
  const input = page.locator('textarea[placeholder*="topik"]').first();
  if (await input.count()) {
    await input.fill('Topik uji penghapusan');
    await page.getByRole('button', { name: 'Buat naskah' }).click();
  }

  // Peringatan penyimpanan harus muncul.
  const banner = page.getByText(/penyimpanan peramban penuh|diblokir/i).first();
  await expect(banner).toBeVisible({ timeout: 8000 });

  // Tombol harus menyebut cakupannya (semua hasil studio), bukan "hasil lama" samar.
  const hapusBtn = page.getByRole('button', { name: /Hapus semua hasil studio/ }).first();
  await expect(hapusBtn).toBeVisible();

  const hasilCount = () =>
    page.evaluate((k) => {
      try {
        const raw = localStorage.getItem(k);
        const arr = raw ? JSON.parse(raw) : [];
        return Array.isArray(arr) ? arr.length : 0;
      } catch {
        return -1;
      }
    }, RESULTS_KEY);

  // Sebelum membuka konfirmasi, hasil tersimpan masih 3 (belum ada yang dihapus).
  expect(await hasilCount()).toBe(3);

  // Klik membuka konfirmasi; JANGAN menghapus dulu.
  await hapusBtn.click();
  const dialog = page.getByText(/Hapus semua hasil studio\?/).first();
  await expect(dialog).toBeVisible();
  // Konfirmasi menyebut jumlah dan bahwa tidak bisa dikembalikan.
  await expect(page.getByText(/semua studio \(\d+ hasil\)/).first()).toBeVisible();
  await expect(page.getByText(/tidak bisa dikembalikan/i).first()).toBeVisible();

  // Sebelum konfirmasi, hasil studio lain masih ada dan belum tersentuh.
  // Klik Batal.
  await page.getByRole('button', { name: 'Batal', exact: true }).click();
  await expect(page.getByText(/Hapus semua hasil studio\?/).first()).toBeHidden();
  expect(await hasilCount(), 'Batal tidak boleh menghapus hasil').toBe(3);

  // Buka lagi dan konfirmasi penghapusan.
  await page.getByRole('button', { name: /Hapus semua hasil studio/ }).first().click();
  await expect(page.getByText(/Hapus semua hasil studio\?/).first()).toBeVisible();
  await page.getByRole('button', { name: 'Hapus semua hasil', exact: true }).click();

  // Setelah konfirmasi, peringatan harus hilang (hasil dihapus).
  await expect(page.getByText(/penyimpanan peramban penuh|diblokir/i).first()).toBeHidden();
  expect(await hasilCount(), 'Setelah konfirmasi, hasil harus 0').toBe(0);

  expect(errors).toEqual([]);
});
