import { test, expect } from '@playwright/test';

const BASE = process.env.SUPERAI_URL ?? 'http://127.0.0.1:54499';
const SECRET = 'sk-or-v1-RAHASIA-UJI-1234567890';
const PASS = 'frasa-sandi-uji-panjang';

test('Brankas kunci API: kunci dienkripsi dengan frasa sandi dan terkunci setelah muat ulang', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(`${BASE}/?tab=settings`, { waitUntil: 'networkidle' });
  await expect(page.getByTestId('vault-card')).toBeVisible();
  await expect(page.getByTestId('vault-status')).toHaveText('Belum ada');

  // Isi kunci API seperti biasa: awalnya tersimpan plaintext di pengaturan.
  const keyInput = page.locator('label').filter({ hasText: 'OpenRouter key' }).locator('input');
  await keyInput.fill(SECRET);
  const sebelum = await page.evaluate(() => JSON.parse(localStorage.getItem('superai.settings.v1') || '{}').openrouterKey);
  expect(sebelum).toBe(SECRET);

  // Buat brankas dengan frasa sandi.
  await page.getByTestId('vault-passphrase').fill(PASS);
  await page.getByTestId('vault-confirm').fill(PASS);
  await page.getByTestId('vault-create').click();
  await expect(page.getByTestId('vault-status')).toHaveText('Terbuka');
  await expect(page.getByTestId('vault-message')).toContainText('Brankas dibuat');
  await expect(keyInput).toHaveValue(SECRET);

  // Kunci hilang dari pengaturan plaintext dan ciphertext tidak memuat kunci asli.
  const stored = await page.evaluate(() => ({
    plain: localStorage.getItem('superai.settings.v1') || '',
    vault: localStorage.getItem('superai.vault.v1') || '',
  }));
  expect(stored.plain).not.toContain(SECRET);
  expect(JSON.parse(stored.plain).openrouterKey).toBe('');
  expect(stored.vault.length).toBeGreaterThan(60);
  expect(stored.vault).not.toContain(SECRET);

  // Muat ulang: brankas terkunci dan kunci tidak tampil sampai frasa sandi benar.
  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.getByTestId('vault-status')).toHaveText('Terkunci');
  await expect(keyInput).toHaveValue('');
  await expect(keyInput).toBeDisabled();

  await page.getByTestId('vault-passphrase').fill('frasa-salah-sekali');
  await page.getByTestId('vault-unlock').click();
  await expect(page.getByTestId('vault-message')).toContainText('salah');
  await expect(page.getByTestId('vault-status')).toHaveText('Terkunci');

  await page.getByTestId('vault-passphrase').fill(PASS);
  await page.getByTestId('vault-unlock').click();
  await expect(page.getByTestId('vault-status')).toHaveText('Terbuka');
  await expect(keyInput).toHaveValue(SECRET);
  await expect(keyInput).toBeEnabled();

  expect(errors).toEqual([]);
});

test('Mode offline ketat: tidak ada panggilan jaringan dan chat menolak kirim', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  const apiRequests: string[] = [];
  let strictActive = false;
  page.on('request', (req) => {
    if (strictActive && /\/api\//.test(req.url())) apiRequests.push(req.url());
  });

  await page.goto(`${BASE}/?tab=settings`, { waitUntil: 'networkidle' });
  await expect(page.getByTestId('offline-card')).toBeVisible();
  await expect(page.getByTestId('offline-mode-status')).toContainText('nonaktif');

  await page.getByTestId('offline-mode-toggle').check();
  await expect(page.getByTestId('offline-mode-status')).toContainText('AKTIF');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('superai.settings.v1') || '{}').offlineMode);
  expect(saved).toBe(true);

  strictActive = true;
  // Beri waktu untuk efek samping apa pun setelah pengaturan berubah.
  await page.waitForTimeout(600);
  expect(apiRequests).toEqual([]);

  // Buka Chat Utama: status dan katalog tidak boleh memanggil server.
  await page.goto(`${BASE}/?tab=chat`, { waitUntil: 'domcontentloaded' });
  await page.getByPlaceholder('Tanya apa pun. Enter kirim, Shift+Enter baris baru.').waitFor({ timeout: 15000 });
  await page.waitForTimeout(1200);
  expect(apiRequests).toEqual([]);

  const input = page.getByPlaceholder('Tanya apa pun. Enter kirim, Shift+Enter baris baru.');
  await input.fill('Halo dari mode offline ketat');
  await page.locator('button.btn-primary').filter({ hasText: 'Kirim' }).click();

  await expect(page.getByText('Mode offline ketat aktif', { exact: false }).first()).toBeVisible();
  // Draf tetap utuh dan tidak ada yang masuk antrean offline.
  await expect(input).toHaveValue('Halo dari mode offline ketat');
  const queued = await page.evaluate(() => {
    const raw = localStorage.getItem('superai.offline-queue.v1');
    return raw ? JSON.parse(raw).length : 0;
  });
  expect(queued).toBe(0);
  expect(apiRequests).toEqual([]);

  expect(errors).toEqual([]);
});
