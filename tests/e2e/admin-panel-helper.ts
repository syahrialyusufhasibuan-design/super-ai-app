import { expect, type Locator, type Page } from '@playwright/test';

/** Kunci admin uji; server Playwright memakai TIENS_ADMIN_KEY atau 'uji-admin'. */
export const KUNCI_ADMIN = process.env.TIENS_ADMIN_KEY ?? 'uji-admin';

/** Isi kunci admin di gerbang Panel Admin lalu tekan tombol buka. Tidak menunggu hasil. */
export async function isiKunciPanel(page: Page, kunci: string = KUNCI_ADMIN) {
  await page.getByLabel('Kunci admin Tiens').fill(kunci);
  await page.getByRole('button', { name: 'Buka Panel Admin' }).click();
}

/**
 * Buka tab Panel Admin, masukkan kunci admin, tunggu gerbang lolos dan bagian
 * Admin Situs Tiens tampil, lalu kembalikan kotak pencarian lintas arsip.
 */
export async function bukaPanelAdmin(page: Page, kunci: string = KUNCI_ADMIN): Promise<Locator> {
  await page.goto('/?tab=admin', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'Panel Admin' })).toBeVisible();
  await isiKunciPanel(page, kunci);
  await expect(page.getByRole('heading', { name: 'Status SuperAI Studio' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Admin Situs Tiens' })).toBeVisible();
  return page.getByPlaceholder('Cari di semua arsip…');
}
