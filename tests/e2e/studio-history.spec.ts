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

test('Riwayat Chat AI: undo memulihkan percakapan dari penyimpanan sendiri', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto('/?tab=chatai', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    const now = Date.now();
    const buat = (isi: string) => [
      { id: 'c1', title: 'Uji', updatedAt: now, messages: [{ id: 'm1', role: 'user', content: isi, mode: 'chat', ts: now }] },
    ];
    localStorage.setItem('superai.chatai.convs.v1', JSON.stringify(buat('Pesan Chat BARU')));
    localStorage.setItem(
      'superai.studio-results.history.v1',
      JSON.stringify({ chatai: [{ at: now - 2000, data: JSON.stringify(buat('Pesan Chat LAMA')) }] }),
    );
  });

  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.locator('body')).toContainText('Pesan Chat BARU');
  const bar = page.getByTestId('studio-history-bar');
  await expect(bar).toContainText('1 versi sebelumnya');
  await page.getByTestId('studio-undo').click();
  await expect(page.locator('body')).toContainText('Pesan Chat LAMA');

  // Sesi baru: hasil undo tetap tersimpan di penyimpanan Chat AI sendiri.
  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.locator('body')).toContainText('Pesan Chat LAMA');
  expect(errors).toEqual([]);
});

test('Riwayat Studio Kode AI: undo memulihkan berkas dan chat dari ruang kerja sendiri', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto('/?tab=aicode', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    const now = Date.now();
    const snap = (isi: string) => JSON.stringify({
      files: [{ path: 'index.html', content: `<h1>${isi}</h1>` }],
      activePath: 'index.html',
      chat: [],
    });
    localStorage.setItem('superai.aicode.v1', snap('Kode BARU'));
    localStorage.setItem(
      'superai.studio-results.history.v1',
      JSON.stringify({ aicode: [{ at: now - 2000, data: snap('Kode LAMA') }] }),
    );
  });

  await page.reload({ waitUntil: 'networkidle' });
  const editor = page.getByLabel('Editor kode index.html');
  await expect(editor).toHaveValue(/Kode BARU/);
  await expect(page.getByTestId('studio-history-bar')).toContainText('1 versi sebelumnya');
  await page.getByTestId('studio-undo').click();
  await expect(editor).toHaveValue(/Kode LAMA/);

  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.getByLabel('Editor kode index.html')).toHaveValue(/Kode LAMA/);
  expect(errors).toEqual([]);
});

test('Riwayat Studio AI & Agen: undo per varian studio', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto('/?tab=aistudio', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    const now = Date.now();
    localStorage.setItem(
      'superai.studio-results.v1',
      JSON.stringify([{ studio: 'aistudio-catgpt', data: 'Hasil Varian BARU', at: now }]),
    );
    localStorage.setItem(
      'superai.studio-results.history.v1',
      JSON.stringify({ 'aistudio-catgpt': [{ at: now - 2000, data: 'Hasil Varian LAMA' }] }),
    );
  });

  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.locator('body')).toContainText('Hasil Varian BARU');
  const bar = page.getByTestId('studio-history-bar');
  await expect(bar).toContainText('1 versi sebelumnya');
  await page.getByTestId('studio-undo').click();
  await expect(page.locator('body')).toContainText('Hasil Varian LAMA');

  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.locator('body')).toContainText('Hasil Varian LAMA');
  expect(errors).toEqual([]);
});
