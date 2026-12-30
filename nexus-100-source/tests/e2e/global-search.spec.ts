import { test, expect } from '@playwright/test';

const BASE = process.env.SUPERAI_URL ?? 'http://127.0.0.1:54499';
const TOKEN = 'ZEBRAUNIK123';

test('Pencarian Global: menemukan teks di hasil tersimpan dan nama studio, lalu membuka studio tujuan', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.addInitScript((token) => {
    // Skrip ini juga berjalan di iframe bersandbox (tanpa asal sendiri) yang tidak boleh memakai localStorage.
    try {
      const now = Date.now();
      localStorage.setItem(
        'superai.studio-results.v1',
        JSON.stringify([
          { studio: 'creative', data: JSON.stringify({ text: `Ide kopi ${token}` }), at: now },
          { studio: 'notes', data: `${token} catatan penting`, at: now },
        ]),
      );
      localStorage.setItem(
        'superai.notes.v1',
        JSON.stringify([{ id: 'n1', title: 'Catatan Uji', content: `Isi catatan ${token}`, updatedAt: now }]),
      );
    } catch {
      /* iframe bersandbox: abaikan */
    }
  }, TOKEN);

  await page.goto(`${BASE}/?tab=globalsearch`, { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { name: 'Pencarian Global' })).toBeVisible();

  const input = page.getByLabel('Cari di semua studio dan hasil tersimpan');
  await input.fill(TOKEN);

  // Tiga hasil: hasil Studio Creative, hasil studio notes, dan catatan tersimpan.
  await expect(page.getByRole('status')).toContainText(`3 hasil untuk “${TOKEN}”`);
  await expect(page.getByRole('button', { name: /Hasil Studio Creative/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Studio Catatan/ }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: /Catatan Uji/ })).toBeVisible();

  // Klik hasil Studio Creative membuka Studio Creative.
  await page.getByRole('button', { name: /Hasil Studio Creative/ }).click();
  await expect(page.getByRole('heading', { name: 'Studio Creative' })).toBeVisible();

  // Kembali ke Pencarian Global dan cari nama studio.
  await page.goto(`${BASE}/?tab=globalsearch`, { waitUntil: 'networkidle' });
  const input2 = page.getByLabel('Cari di semua studio dan hasil tersimpan');
  await input2.fill('Chat AI');
  await expect(page.getByRole('button', { name: /^Chat AI/ }).first()).toBeVisible();

  expect(errors).toEqual([]);
});
