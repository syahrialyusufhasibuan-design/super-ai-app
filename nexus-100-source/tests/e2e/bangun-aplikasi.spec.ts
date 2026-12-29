import { test, expect } from '@playwright/test';

const BASE = process.env.SUPERAI_URL ?? 'http://127.0.0.1:54499';

test('Bangun Aplikasi: bangun dari brief, pratinjau tampil, lalu simpan ke daftar aplikasi', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(`${BASE}/?tab=bangunapp`, { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { name: 'Bangun Aplikasi' })).toBeVisible();

  // Brief kosong menonaktifkan tombol Bangun.
  await expect(page.getByRole('button', { name: 'Bangun aplikasi', exact: true })).toBeDisabled();

  const brief = 'aplikasi kasir untuk warung kopi dengan harga dan stok';
  await page.getByLabel('Brief bangun aplikasi').fill(brief);
  await page.getByRole('button', { name: 'Bangun aplikasi', exact: true }).click();

  // Pratinjau tampil dengan bingkai aman.
  const frame = page.getByTestId('bangunapp-frame');
  await expect(frame).toBeVisible();
  expect(await frame.getAttribute('sandbox')).toContain('allow-scripts');
  expect(await frame.getAttribute('sandbox')).not.toContain('allow-same-origin');

  // Simpan ke daftar aplikasi tersimpan.
  await page.getByRole('button', { name: 'Simpan', exact: true }).click();
  await expect(page.getByText('masuk ke daftar aplikasi tersimpan')).toBeVisible();

  expect(errors).toEqual([]);
});
