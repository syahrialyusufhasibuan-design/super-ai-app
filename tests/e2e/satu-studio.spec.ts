import { test, expect } from '@playwright/test';

const BASE = process.env.SUPERAI_URL ?? 'http://127.0.0.1:54499';

test('Satu Studio: dasbor jelas, permintaan masuk ke Satu Studio, dan diarahkan ke studio khusus', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
  await expect(page.getByText('Kegunaan SuperAI Studio')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Buka Satu Studio' })).toBeVisible();

  // Prompt cepat dasbor membuka Satu Studio dengan teks sudah terisi.
  const prompt = 'Buat poster promosi kopi susu gula aren';
  await page.getByLabel('Tulis permintaan ke Satu Studio').fill(prompt);
  await page.getByRole('button', { name: 'Jalankan di Satu Studio' }).click();
  await expect(page.getByRole('heading', { name: 'Satu Studio', exact: true })).toBeVisible();
  await expect(page.getByTestId('satu-input')).toHaveValue(prompt);

  // Router mengenali tugas gambar dan menawarkan studio khusus.
  const handoff = page.getByTestId('satu-handoff');
  await expect(handoff).toContainText('Studio Gambar');
  await expect(page.getByTestId('satu-run')).toContainText('Buka Studio Gambar');

  await page.getByTestId('satu-handoff').getByRole('button', { name: /Buka Studio Gambar/ }).click();
  await expect(page.getByText('Studio Gambar', { exact: true }).first()).toBeVisible();
  await expect(page.getByPlaceholder('Contoh: foto macro embun di daun keladi, cahaya pagi, bokeh lembut')).toHaveValue(prompt);

  expect(errors).toEqual([]);
});

test('Satu Studio: hasil tersimpan tampil lagi setelah muat ulang', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(`${BASE}/?tab=satu`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    localStorage.setItem(
      'superai.studio-results.v1',
      JSON.stringify([{ studio: 'satu', data: '# Hasil Satu Studio\n\nIsi tersimpan dari sesi sebelumnya.', at: Date.now() }]),
    );
  });
  await page.reload({ waitUntil: 'networkidle' });

  await expect(page.getByRole('heading', { name: 'Satu Studio', exact: true })).toBeVisible();
  const output = page.getByTestId('satu-output');
  await expect(output).toContainText('Hasil Satu Studio');
  await expect(output).toContainText('Isi tersimpan dari sesi sebelumnya.');

  expect(errors).toEqual([]);
});
