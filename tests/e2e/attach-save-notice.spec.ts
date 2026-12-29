import { test, expect } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import path from 'node:path';

const BASE = process.env.SUPERAI_URL ?? 'http://127.0.0.1:54499';


test('Lampiran: tanpa peringatan saat simpan berjalan normal', async ({ page }) => {
  const file = path.join('/tmp', 'lampiran-normal.txt');
  writeFileSync(file, 'Isi lampiran normal.', 'utf8');

  await page.goto(`${BASE}/?tab=dakwah`, { waitUntil: 'networkidle' });
  await expect(page.locator('h2').filter({ hasText: 'Studio Naskah Dakwah' }).first()).toBeVisible();
  await page.getByRole('button', { name: /Lampiran Studio Naskah Dakwah/ }).first().click();
  await page.locator('input[aria-label="Pilih berkas lampiran"]').setInputFiles(file);
  await expect(page.getByText(/penyimpanan lampiran penuh/i)).toHaveCount(0);
});

test('Lampiran: peringatan singkat saat simpan IndexedDB penuh', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  const file = path.join('/tmp', 'lampiran-penuh.txt');
  writeFileSync(file, 'Isi lampiran untuk uji peringatan.', 'utf8');

  // Bikin simpan IndexedDB gagal seperti penuh: put melempar QuotaExceededError.
  await page.addInitScript(() => {
    IDBObjectStore.prototype.put = function (value: IDBValidKey | IDBValidKey[]) {
      throw new DOMException('penuh', 'QuotaExceededError');
    };
  });

  await page.goto(`${BASE}/?tab=dakwah`, { waitUntil: 'networkidle' });
  await expect(page.locator('h2').filter({ hasText: 'Studio Naskah Dakwah' }).first()).toBeVisible();

  // Buka panel lampiran dan tambah satu berkas.
  await page.getByRole('button', { name: /Lampiran Studio Naskah Dakwah/ }).first().click();
  await page.locator('input[aria-label="Pilih berkas lampiran"]').setInputFiles(file);

  // Peringatan singkat harus muncul di panel.
  const notice = page.getByText(/penyimpanan lampiran penuh/i).first();
  await expect(notice).toBeVisible({ timeout: 8000 });
  await expect(notice).toContainText(/hilang saat muat ulang/i);

  // Peringatan bisa ditutup.
  await page.getByRole('button', { name: 'Tutup peringatan penyimpanan' }).click();
  await expect(notice).toBeHidden();

  expect(errors).toEqual([]);
});
