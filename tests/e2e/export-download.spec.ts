import { test, expect } from '@playwright/test';

const BASE = process.env.SUPERAI_URL ?? 'http://127.0.0.1:54499';

test('Studio Surat: alur unduh DOCX/PDF/ZIP', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(`${BASE}/?tab=surat`, { waitUntil: 'networkidle' });

  const downloadPromise = page.waitForEvent('download', { timeout: 15000 });
  await page.getByRole('button', { name: 'DOCX', exact: true }).click();
  const docx = await downloadPromise;
  expect(docx.suggestedFilename()).toMatch(/\.docx$/);

  const downloadPromise2 = page.waitForEvent('download', { timeout: 15000 });
  await page.getByRole('button', { name: 'PDF', exact: true }).click();
  const pdf = await downloadPromise2;
  expect(pdf.suggestedFilename()).toMatch(/\.pdf$/);

  const downloadPromise3 = page.waitForEvent('download', { timeout: 15000 });
  await page.getByRole('button', { name: 'Unduh ZIP massal' }).click();
  const zip = await downloadPromise3;
  expect(zip.suggestedFilename()).toMatch(/\.zip$/);

  expect(errors).toEqual([]);
});