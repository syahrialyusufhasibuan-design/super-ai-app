import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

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

test('Satu Studio: permintaan yang dibawa ikut tampil di studio berkas tujuan', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(`${BASE}/?tab=satu`, { waitUntil: 'networkidle' });
  const prompt = 'Buka Word Studio untuk merapikan dokumen laporan bulanan.';
  await page.getByTestId('satu-input').fill(prompt);
  await expect(page.getByTestId('satu-run')).toContainText('Buka Word Studio');
  await page.getByTestId('satu-run').click();

  await expect(page.getByRole('heading', { name: 'Word Studio', exact: true })).toBeVisible();
  await expect(page.getByTestId('filetype-request')).toContainText(prompt);

  expect(errors).toEqual([]);
});

test('Satu Studio: kerjakan langsung dengan penyedia teks tiruan, simpan hasil, dan unduh .md', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  const jawaban = '# Hasil Satu Studio\n\nCaption kopi susu gula aren dari penyedia tiruan.';
  // Satu Studio memanggil penyedia teks langsung dari peramban; arahkan ke endpoint kustom tiruan.
  const sse = [
    `data: ${JSON.stringify({ choices: [{ delta: { content: jawaban } }] })}`,
    '',
    'data: [DONE]',
    '',
    '',
  ].join('\n');
  let badan = '';
  await page.route('**/__mock/v1/chat/completions', async (route) => {
    badan += route.request().postData() ?? '';
    await route.fulfill({ status: 200, contentType: 'text/event-stream; charset=utf-8', body: sse });
  });

  await page.goto(`${BASE}/?tab=satu`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    localStorage.setItem(
      'superai.settings.v1',
      JSON.stringify({
        provider: 'custom',
        customBase: `${location.origin}/__mock/v1`,
        customKey: 'kunci-uji',
        customModel: 'model-uji',
      }),
    );
  });
  await page.reload({ waitUntil: 'networkidle' });
  const prompt = 'Tulis 3 caption promosi Instagram untuk kedai kopi susu gula aren.';
  await page.getByTestId('satu-input').fill(prompt);
  const tombol = page.getByTestId('satu-run');
  await expect(tombol).toContainText('Kerjakan di sini');
  await tombol.click();

  // Hasil langsung dari penyedia teks tiruan (tanpa jaringan nyata).
  const output = page.getByTestId('satu-output');
  await expect(output).toContainText('Caption kopi susu gula aren dari penyedia tiruan.');
  expect(badan).toContain('caption promosi Instagram');

  // Hasil dan input tersimpan di perangkat.
  await expect
    .poll(async () =>
      page.evaluate(() => {
        const raw = localStorage.getItem('superai.studio-results.v1') ?? '[]';
        const list = JSON.parse(raw) as { studio: string; data: string }[];
        return list.find((r) => r.studio === 'satu')?.data ?? '';
      }),
    )
    .toContain('Caption kopi susu gula aren dari penyedia tiruan.');

  // Unduh .md berisi hasil yang sama.
  const downloadPromise = page.waitForEvent('download', { timeout: 15000 });
  await output.getByRole('button', { name: '.md', exact: true }).click();
  const unduhan = await downloadPromise;
  expect(unduhan.suggestedFilename()).toMatch(/\.md$/);
  const isi = await readFile(await unduhan.path(), 'utf8');
  expect(isi).toContain('Caption kopi susu gula aren dari penyedia tiruan.');

  // Muat ulang: hasil yang tersimpan tampil lagi tanpa memanggil penyedia.
  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.getByTestId('satu-output')).toContainText('Caption kopi susu gula aren dari penyedia tiruan.');
  await expect(page.getByTestId('satu-input')).toHaveValue(prompt);

  expect(errors).toEqual([]);
});
