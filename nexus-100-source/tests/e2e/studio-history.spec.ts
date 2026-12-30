import { test, expect } from '@playwright/test';

test('Riwayat versi hasil studio: undo antar-sesi dan memulihkan versi lama', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  // Isi sekali di awal; jangan pakai addInitScript agar muat ulang tidak menimpa hasil undo.
  await page.goto('/?tab=dakwah', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    const now = Date.now();
    localStorage.setItem(
      'superai.studio-results.v1',
      JSON.stringify([{ studio: 'dakwah', data: 'Draf versi BARU terbaru.', at: now }]),
    );
    localStorage.setItem(
      'superai.studio-results.history.v1',
      JSON.stringify({
        dakwah: [
          { at: now - 2000, data: 'Draf versi LAMA sebelumnya.' },
          { at: now - 6000, data: 'Draf versi LEBIH LAMA.' },
        ],
      }),
    );
  });

  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.locator('body')).toContainText('Draf versi BARU terbaru.');

  const bar = page.getByTestId('studio-history-bar');
  await expect(bar).toBeVisible();
  await expect(bar).toContainText('2 versi sebelumnya');

  // Undo membatalkan perubahan terakhir dan hasil baru tersimpan.
  await page.getByTestId('studio-undo').click();
  await expect(page.locator('body')).toContainText('Draf versi LAMA sebelumnya.');
  await expect(bar).toContainText('1 versi sebelumnya');

  // Muat ulang = sesi baru: hasil undo tetap ada dan riwayat masih bisa dipulihkan.
  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.locator('body')).toContainText('Draf versi LAMA sebelumnya.');
  await expect(page.getByTestId('studio-history-bar')).toContainText('1 versi sebelumnya');

  await page.getByTestId('studio-history-toggle').click();
  const item = page.getByTestId('studio-history-item').first();
  await expect(item).toContainText('Draf versi LEBIH LAMA.');
  await item.getByRole('button', { name: 'Pulihkan' }).click();
  await expect(page.locator('body')).toContainText('Draf versi LEBIH LAMA.');
  // Hasil yang dibatalkan ikut masuk riwayat, jadi pemulihan bisa dibatalkan.
  await expect(page.getByTestId('studio-history-bar')).toContainText('1 versi sebelumnya');

  expect(errors).toEqual([]);
});
