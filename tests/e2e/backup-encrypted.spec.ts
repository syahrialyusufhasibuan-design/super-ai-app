import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';

const BASE = process.env.SUPERAI_URL ?? 'http://127.0.0.1:54499';
const SECRET = 'sk-or-v1-RAHASIA-CADANGAN-1234567890';
const PASS = 'frasa-sandi-cadangan-panjang';

async function ekspor(page: import('@playwright/test').Page) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Ekspor semua data' }).click(),
  ]);
  const file = await download.path();
  return { name: download.suggestedFilename(), content: readFileSync(file, 'utf8') };
}

test('Cadangan lengkap: peringatan tegas, opsi tanpa kunci, dan enkripsi frasa sandi', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(`${BASE}/?tab=settings`, { waitUntil: 'networkidle' });
  await expect(page.getByTestId('vault-card')).toBeVisible();
  await expect(page.getByTestId('full-backup-warning')).toContainText('TERBUKA');

  // Isi kunci API lalu ekspor tanpa frasa sandi tetapi tanpa kunci API.
  const keyInput = page.locator('label').filter({ hasText: 'OpenRouter key' }).locator('input');
  await keyInput.fill(SECRET);
  await page.getByTestId('full-backup-keys').uncheck();
  const tanpaKunci = await ekspor(page);
  expect(tanpaKunci.content).not.toContain(SECRET);
  expect(JSON.parse(tanpaKunci.content).encrypted).toBeUndefined();
  await expect(page.getByTestId('full-backup-passphrase')).toHaveValue('');

  // Ekspor terenkripsi dengan frasa sandi: isi tidak terbaca dan nama berkas ditandai.
  await page.getByTestId('full-backup-keys').check();
  await page.getByTestId('full-backup-passphrase').fill(PASS);
  const terenkripsi = await ekspor(page);
  expect(terenkripsi.name).toContain('-terenkripsi');
  expect(terenkripsi.content).not.toContain(SECRET);
  expect(terenkripsi.content).not.toContain(PASS);
  const envelope = JSON.parse(terenkripsi.content);
  expect(envelope.encrypted).toBe(true);
  expect(typeof envelope.salt).toBe('string');
  expect(typeof envelope.data).toBe('string');

  // Impor tanpa frasa sandi ditolak dengan pesan jelas.
  const mergeInput = page.locator('label').filter({ hasText: 'Impor gabung (aman)' }).locator('input[type=file]');
  await mergeInput.setInputFiles({ name: 'cadangan-terenkripsi.json', mimeType: 'application/json', buffer: Buffer.from(terenkripsi.content) });
  await expect(page.getByText('Cadangan ini terenkripsi')).toBeVisible();

  // Impor dengan frasa sandi berhasil.
  await page.getByTestId('full-backup-passphrase').fill(PASS);
  await mergeInput.setInputFiles({ name: 'cadangan-terenkripsi.json', mimeType: 'application/json', buffer: Buffer.from(terenkripsi.content) });
  await expect(page.getByText('Impor gabung selesai')).toBeVisible();
  expect(errors).toEqual([]);
});
