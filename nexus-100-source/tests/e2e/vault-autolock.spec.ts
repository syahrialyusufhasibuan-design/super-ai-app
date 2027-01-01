import { test, expect, type Page } from '@playwright/test';

const BASE = process.env.SUPERAI_URL ?? 'http://127.0.0.1:54499';
const PASS = 'frasa-sandi-uji-panjang';
const SECRET = 'sk-or-v1-RAHASIA-SINKRON-1234567890';

async function buatBrankas(page: Page) {
  await expect(page.getByTestId('vault-card')).toBeVisible();
  await page.getByTestId('vault-passphrase').fill(PASS);
  await page.getByTestId('vault-confirm').fill(PASS);
  await page.getByTestId('vault-create').click();
  await expect(page.getByTestId('vault-status')).toHaveText('Terbuka');
}

test('Brankas: terkunci otomatis setelah idle tanpa aktivitas', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.clock.install();
  await page.goto(`${BASE}/?tab=settings`, { waitUntil: 'domcontentloaded' });
  await buatBrankas(page);

  // Belum 5 menit: brankas masih terbuka.
  await page.clock.fastForward(4 * 60_000);
  await expect(page.getByTestId('vault-status')).toHaveText('Terbuka');

  // Lewat 5 menit tanpa aktivitas: brankas terkunci dan kunci API ditutup kembali.
  await page.clock.fastForward(2 * 60_000);
  await expect(page.getByTestId('vault-status')).toHaveText('Terkunci');
  const keyInput = page.locator('label').filter({ hasText: 'OpenRouter key' }).locator('input');
  await expect(keyInput).toBeDisabled();
  expect(errors).toEqual([]);
});

test('Brankas: terkunci otomatis saat tab disembunyikan', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(`${BASE}/?tab=settings`, { waitUntil: 'networkidle' });
  await expect(page.getByTestId('vault-card')).toBeVisible();
  const keyInput = page.locator('label').filter({ hasText: 'OpenRouter key' }).locator('input');
  await keyInput.fill(SECRET);
  await buatBrankas(page);

  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
  });

  await expect(page.getByTestId('vault-status')).toHaveText('Terkunci');
  await expect(keyInput).toHaveValue('');
  await expect(keyInput).toBeDisabled();
  expect(errors).toEqual([]);
});

test('Brankas: kunci dan status tersinkron antar-tab', async ({ page, context }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(`${BASE}/?tab=settings`, { waitUntil: 'networkidle' });
  await expect(page.getByTestId('vault-card')).toBeVisible();
  const keyInput = page.locator('label').filter({ hasText: 'OpenRouter key' }).locator('input');
  await keyInput.fill(SECRET);
  await buatBrankas(page);

  // Tab kedua dibuka setelah brankas terbuka: mendapat kunci dari tab pertama lewat sinkron.
  const second = await context.newPage();
  second.on('pageerror', (e) => errors.push(String(e)));
  await second.goto(`${BASE}/?tab=settings`, { waitUntil: 'networkidle' });
  await expect(second.getByTestId('vault-status')).toHaveText('Terbuka');
  const keyInput2 = second.locator('label').filter({ hasText: 'OpenRouter key' }).locator('input');
  await expect(keyInput2).toHaveValue(SECRET);
  await expect(keyInput2).toBeEnabled();

  // Kunci manual di tab pertama mengunci tab kedua juga dan menyembunyikan kuncinya.
  await page.getByTestId('vault-lock').click();
  await expect(page.getByTestId('vault-status')).toHaveText('Terkunci');
  await expect(second.getByTestId('vault-status')).toHaveText('Terkunci');
  await expect(keyInput2).toHaveValue('');
  await expect(keyInput2).toBeDisabled();

  // Buka di tab kedua: tab pertama ikut terbuka.
  await second.getByTestId('vault-passphrase').fill(PASS);
  await second.getByTestId('vault-unlock').click();
  await expect(second.getByTestId('vault-status')).toHaveText('Terbuka');
  await expect(page.getByTestId('vault-status')).toHaveText('Terbuka');
  await expect(keyInput).toHaveValue(SECRET);

  await second.close();
  expect(errors).toEqual([]);
});
