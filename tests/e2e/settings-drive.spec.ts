import { test, expect } from '@playwright/test';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const BASE = process.env.SUPERAI_URL ?? 'http://127.0.0.1:54499';

test('Settings > Google Drive: checklist setup muncul', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(`${BASE}/?tab=settings`, { waitUntil: 'networkidle' });
  await expect(page.locator('h2').filter({ hasText: /Pengaturan/ }).first()).toBeVisible();

  // Buka bagian Koneksi layanan eksternal.
  await page.getByText('Koneksi layanan eksternal', { exact: false }).first().click();

  // Buka kartu Google Drive.
  const driveCard = page.getByRole('button', { name: /Google Drive/ }).first();
  await expect(driveCard).toBeVisible({ timeout: 8000 });
  await driveCard.click();

  // Checklist setup harus muncul.
  const checklist = page.getByText(/Checklist Google Drive/).first();
  await expect(checklist).toBeVisible();

  // Ada 5 langkah dalam daftar bernomor.
  const list = checklist.locator('xpath=following-sibling::ol[1]').first();
  await expect(list).toBeVisible();
  await expect(list.locator('li')).toHaveCount(5);

  // Langkah kunci disebut.
  await expect(page.getByText(/aktifkan Google Drive API/i).first()).toBeVisible();
  await expect(page.getByText(/Redirect URI/i).first()).toBeVisible();
  await expect(page.getByText(/Unduh untuk Drive/i).first()).toBeVisible();

  expect(errors).toEqual([]);
});

test('Studio: tombol Unduh untuk Drive mengunduh berkas hasil', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  const dir = mkdtempSync(path.join(tmpdir(), 'superai-drive-'));
  const outPath = path.join(dir, 'hasil.md');
  try {
    // Buka studio Dakwah dan buat draf lokal (tanpa AI).
    await page.goto(`${BASE}/?tab=dakwah`, { waitUntil: 'networkidle' });
    await expect(page.locator('h2').filter({ hasText: 'Studio Naskah Dakwah' }).first()).toBeVisible();

    // Isi topik lalu buat draf lokal.
    const input = page.locator('textarea[placeholder*="topik"]').first();
    if (await input.count()) {
      await input.fill('Pembelajaran tentang manajemen waktu');
      await page.getByRole('button', { name: 'Buat naskah' }).click();
    }

    // Tunggu hasil muncul dan tombol Unduh untuk Drive aktif.
    const unduh = page.getByRole('button', { name: 'Unduh untuk Drive' });
    await expect(unduh).toBeEnabled({ timeout: 15000 });

    const downloadPromise = page.waitForEvent('download', { timeout: 20000 });
    await unduh.click();
    const download = await downloadPromise;
    await download.saveAs(outPath);

    // Berkas terunduh bukan kosong, bertipe .md, dan berisi isi hasil asli.
    const bytes = readFileSync(outPath);
    expect(bytes.length, 'ukuran berkas terunduh').toBeGreaterThan(20);
    expect(download.suggestedFilename()).toMatch(/\.md$/);
    const isi = bytes.toString('utf8');
    expect(isi, 'isi berkas mengandung topik yang diketik').toContain('manajemen waktu');
    expect(isi, 'isi berkas punya judul naskah').toMatch(/Naskah Dakwah/i);

    // Pesan konfirmasi unggah ke Drive muncul.
    await expect(page.getByText(/diunduh/i).first()).toBeVisible();

    expect(errors).toEqual([]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
