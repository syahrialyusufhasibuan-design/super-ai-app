import { test, expect } from '@playwright/test';

test('WhatsApp Admin: petunjuk teks-saja dan tombol Buka Studio Video membuka Studio Video', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto('/?tab=whatsappadmin', { waitUntil: 'networkidle' });
  await expect(page.getByText('Studio ini hanya membuat teks (template pesan).')).toBeVisible();
  await expect(page.getByText('Hasil video tidak dibuat di sini; gunakan Studio Video untuk video.')).toBeVisible();

  const btn = page.getByRole('button', { name: 'Buka Studio Video' });
  await expect(btn).toBeVisible();
  await btn.click();

  await expect(page).toHaveURL(/tab=video/);
  expect(errors).toEqual([]);
});