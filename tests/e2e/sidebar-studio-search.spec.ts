import { test, expect } from '@playwright/test';

const BASE = process.env.SUPERAI_URL ?? 'http://127.0.0.1:54499';

test('Sidebar: pencarian studio memfilter hasil', async ({ page }) => {
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });

  const search = page.getByPlaceholder('Cari studio…');
  await expect(search).toBeVisible();

  await search.fill('surat');
  await expect(page.getByText('Studio Surat').first()).toBeVisible();

  await search.fill('zzzztidakada');
  await expect(page.getByText('Studio tidak ditemukan.')).toBeVisible();

  await search.fill('');
  await expect(page.getByText('Dasbor').first()).toBeVisible();
});