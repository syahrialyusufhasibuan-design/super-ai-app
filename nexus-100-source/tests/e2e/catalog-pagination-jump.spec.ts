import { test, expect } from '@playwright/test';

const BASE = process.env.SUPERAI_URL ?? 'http://127.0.0.1:54499';

const pagination = (page: import('@playwright/test').Page) => page.locator('.sticky.bottom-0');
const indicator = (page: import('@playwright/test').Page) => pagination(page);
const jumpInput = (page: import('@playwright/test').Page) => page.getByLabel(/Lompat ke/);
const jumpButton = (page: import('@playwright/test').Page) => pagination(page).getByRole('button', { name: /Lompat/ }).first();
const nextBtn = (page: import('@playwright/test').Page) => pagination(page).getByRole('button', { name: /Berikutnya/ }).first();
const prevBtn = (page: import('@playwright/test').Page) => pagination(page).getByRole('button', { name: /Sebelumnya/ }).first();

async function jumpTo(page: import('@playwright/test').Page, value: string) {
  await jumpInput(page).fill(value);
  await jumpButton(page).click();
  await page.waitForTimeout(400);
}

async function currentPage(page: import('@playwright/test').Page): Promise<number> {
  const text = (await indicator(page).innerText()).slice(0, 40);
  const m = /Halaman\s+([\d\.]+)/.exec(text);
  return m ? Number(m[1].replace(/\./g, '')) : -1;
}

test.describe('catalog page jump', () => {
  test('jump to a page updates the indicator and the list', async ({ page }) => {
    await page.goto(`${BASE}/?tab=catalog`, { waitUntil: 'networkidle' });
    await expect(page.locator('h2').filter({ hasText: /Katalog/ }).first()).toBeVisible();

    const firstTitle = () => page.locator('article h3').first().textContent();

    await jumpTo(page, '100');
    await expect.poll(() => currentPage(page)).toBe(100);
    const title100 = ((await firstTitle()) ?? '').trim();

    // Jumping again to the same page is stable.
    await jumpTo(page, '100');
    await expect.poll(() => currentPage(page)).toBe(100);
    expect(((await firstTitle()) ?? '').trim()).toBe(title100);

    // Page 1 differs from page 100.
    await jumpTo(page, '1');
    await expect.poll(() => currentPage(page)).toBe(1);
    const title1 = ((await firstTitle()) ?? '').trim();
    expect(title1).not.toBe(title100);

    // Back to 100 matches the first read.
    await jumpTo(page, '100');
    await expect.poll(() => currentPage(page)).toBe(100);
    expect(((await firstTitle()) ?? '').trim()).toBe(title100);
  });

  test('jump clamps out-of-range values to the first/last page', async ({ page }) => {
    await page.goto(`${BASE}/?tab=catalog`, { waitUntil: 'networkidle' });
    await expect(page.locator('h2').filter({ hasText: /Katalog/ }).first()).toBeVisible();

    await jumpTo(page, '999999');
    await expect.poll(() => currentPage(page)).toBe(45834);

    await jumpTo(page, '0');
    await expect.poll(() => currentPage(page)).toBe(1);
  });

  test('jump works while a search filter is active', async ({ page }) => {
    await page.goto(`${BASE}/?tab=catalog`, { waitUntil: 'networkidle' });
    await expect(page.locator('h2').filter({ hasText: /Katalog/ }).first()).toBeVisible();

    // Apply a search so the filtered list has fewer pages, then jump within it.
    const search = page.getByPlaceholder(/Cari bidang/);
    const before = await page.locator('body').innerText().then((t) => (/\d[\d\.]* modul ditemukan/.exec(t)?.[0] ?? ''));
    await search.fill('desa');
    await page.waitForFunction(
      (prevCount) => {
        const m = /\d[\d\.]* modul ditemukan/.exec(document.body.innerText ?? '');
        return !!m && m[0] !== prevCount;
      },
      before,
      { timeout: 20000 },
    );

    // Jumping to page 1 of the filtered results keeps the filter and lands on page 1.
    await jumpTo(page, '1');
    await expect.poll(() => currentPage(page)).toBe(1);

    // The count text is still shown (search behavior preserved).
    await expect(page.locator('body')).toContainText('modul ditemukan');
  });
});
