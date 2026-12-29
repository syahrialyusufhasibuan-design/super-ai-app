import { test, expect } from '@playwright/test';

const BASE = process.env.SUPERAI_URL ?? 'http://127.0.0.1:54499';

test('Studio AI Tool Manager: daftar alat, filter, favorit, render HTML dan teks, lalu buka AI', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(`${BASE}/?tab=manager`, { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { name: 'Studio AI Tool Manager' })).toBeVisible();

  // Daftar memuat studio, AI & agen, dan aplikasi dari semua sumber.
  const kartu = page.locator('article[data-jenis]');
  await expect(kartu.first()).toBeVisible();
  expect(await kartu.count()).toBeGreaterThan(10);
  await expect(page.locator('article[data-key="studio:creative"]')).toContainText('Studio Creative');
  await expect(page.locator('article[data-key="ai:catgpt"]')).toContainText('Studio CatGPT');
  expect(await page.locator('article[data-jenis="studio"]').count()).toBeGreaterThan(0);
  expect(await page.locator('article[data-jenis="ai"]').count()).toBeGreaterThan(0);

  // Filter Studio hanya menampilkan studio.
  await page.getByRole('button', { name: /^Studio \d+$/ }).click();
  await expect(page.locator('article[data-jenis="studio"]').first()).toBeVisible();
  expect(await page.locator('article[data-jenis="ai"]').count()).toBe(0);
  await expect(page.locator('article[data-key="studio:creative"]')).toBeVisible();

  // Filter AI & Agen hanya menampilkan AI & agen.
  await page.getByRole('button', { name: /^AI & Agen \d+$/ }).click();
  await expect(page.locator('article[data-key="ai:catgpt"]')).toBeVisible();
  expect(await page.locator('article[data-jenis="studio"]').count()).toBe(0);
  expect(await page.locator('article[data-jenis="ai"]').count()).toBeGreaterThan(0);

  // Kembali ke Semua lalu cari alat tertentu.
  await page.getByRole('button', { name: /^Semua \d+$/ }).click();
  await page.getByLabel('Cari alat').fill('Creative');
  await expect(kartu).toHaveCount(1);
  await expect(kartu.first()).toHaveAttribute('data-key', 'studio:creative');

  // Tandai favorit, lalu pastikan tersimpan setelah muat ulang.
  const bintang = page.getByRole('button', { name: 'Tambah Studio Creative ke favorit' });
  await bintang.click();
  await expect(page.getByRole('button', { name: 'Hapus Studio Creative dari favorit' })).toHaveAttribute('aria-pressed', 'true');
  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { name: 'Studio AI Tool Manager' })).toBeVisible();
  await page.getByRole('button', { name: /^Favorit \d+$/ }).click();
  await expect(kartu).toHaveCount(1);
  await expect(kartu.first()).toHaveAttribute('data-key', 'studio:creative');

  // Render HTML di bingkai berpasir tanpa allow-same-origin.
  const masukan = page.getByLabel('Masukan render apa saja');
  await masukan.fill('<!doctype html><html><body><h1>Halo Manager</h1></body></html>');
  const frame = page.getByTestId('manager-render-frame');
  await expect(frame).toBeVisible();
  const sandbox = await frame.getAttribute('sandbox');
  expect(sandbox).toContain('allow-scripts');
  expect(sandbox).not.toContain('allow-same-origin');
  await expect(page.frameLocator('[data-testid="manager-render-frame"]').getByRole('heading', { name: 'Halo Manager' })).toBeVisible();

  // Teks biasa dirender sebagai teks, bukan di bingkai HTML.
  await masukan.fill('Ini teks biasa untuk dirender.');
  await expect(frame).toHaveCount(0);
  await expect(page.getByTestId('manager-render-teks')).toHaveText('Ini teks biasa untuk dirender.');

  // Buka AI dari manager membuka Studio AI & Agen dengan persona yang dipilih.
  await page.getByRole('button', { name: /^Semua \d+$/ }).click();
  await page.getByLabel('Cari alat').fill('CatGPT');
  const kartuAi = page.locator('article[data-key="ai:catgpt"]');
  await expect(kartuAi).toBeVisible();
  await kartuAi.getByRole('button', { name: 'Buka AI' }).click();
  await expect(page.getByRole('heading', { name: 'Studio AI & Agen' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 3, name: 'Studio CatGPT' })).toBeVisible();
  await expect(page.getByPlaceholder('Tulis pertanyaan atau tugas apa pun…')).toBeVisible();

  expect(errors).toEqual([]);
});

test('Studio AI Tool Manager: merender hasil terakhir Studio Creative dan memberi pesan saat belum ada hasil', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  // Buat hasil terakhir di Studio Creative.
  await page.goto(`${BASE}/?tab=creative`, { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { name: 'Studio Creative' })).toBeVisible();
  await page.getByLabel('Brief Studio Creative').fill('kopi gula aren hangat');
  await page.getByRole('button', { name: 'Buat ide kreatif' }).click();
  await expect(page.getByTestId('creative-board-frame')).toBeVisible();

  // Cari Studio Creative di Studio AI Tool Manager.
  await page.goto(`${BASE}/?tab=manager`, { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { name: 'Studio AI Tool Manager' })).toBeVisible();
  await page.getByLabel('Cari alat').fill('Studio Creative');
  const kartu = page.locator('article[data-key="studio:creative"]');
  await expect(kartu).toBeVisible();
  await expect(kartu).toContainText('Studio Creative');

  // Render menampilkan papan konsep dari hasil terakhir dalam bingkai berpasir.
  await kartu.getByRole('button', { name: 'Render', exact: true }).click();
  const frame = page.getByTestId('manager-render-frame');
  await expect(frame).toBeVisible();
  const sandbox = await frame.getAttribute('sandbox');
  expect(sandbox).toContain('allow-scripts');
  expect(sandbox).not.toContain('allow-same-origin');
  const board = page.frameLocator('[data-testid="manager-render-frame"]');
  await expect(board.getByRole('heading', { level: 1 })).toContainText('Papan Konsep Kreatif');
  await expect(board.getByRole('heading', { name: 'Big Idea' })).toBeVisible();
  await expect(board.getByText('Kopi gula aren hangat').first()).toBeVisible();

  // Tanpa hasil tersimpan, Render tidak membuka bingkai dan memberi pesan yang jelas.
  await page.evaluate(() => {
    const key = 'superai.studio-results.v1';
    const list = JSON.parse(localStorage.getItem(key) ?? '[]') as { studio: string }[];
    localStorage.setItem(key, JSON.stringify(list.filter((r) => r.studio !== 'creative')));
  });
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByLabel('Cari alat').fill('Studio Creative');
  await page.locator('article[data-key="studio:creative"]').getByRole('button', { name: 'Render', exact: true }).click();
  await expect(frame).toHaveCount(0);
  await expect(page.getByTestId('manager-render-teks')).toContainText('Belum ada hasil tersimpan untuk Studio Creative.');

  // Tombol Buka studio membuka Studio Creative.
  await page.locator('article[data-key="studio:creative"]').getByRole('button', { name: 'Buka studio' }).click();
  await expect(page.getByRole('heading', { name: 'Studio Creative' })).toBeVisible();

  expect(errors).toEqual([]);
});
