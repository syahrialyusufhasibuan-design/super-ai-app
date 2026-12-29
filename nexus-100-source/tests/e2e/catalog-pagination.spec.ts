import { test, expect } from '@playwright/test';

const BASE = process.env.SUPERAI_URL ?? 'http://127.0.0.1:54499';

// The pagination footer is the sticky bar at the bottom. Its indicator reads
// "Halaman X dari Y" (Y is formatted with id-ID separators, e.g. 45.834).
const pagination = (page: import('@playwright/test').Page) => page.locator('.sticky.bottom-0');
const indicator = (page: import('@playwright/test').Page) => pagination(page);
const nextBtn = (page: import('@playwright/test').Page) => pagination(page).getByRole('button', { name: /Berikutnya/ }).first();
const prevBtn = (page: import('@playwright/test').Page) => pagination(page).getByRole('button', { name: /Sebelumnya/ }).first();

// Reads the current page number out of "Halaman <n> dari ...".
async function currentPage(page: import('@playwright/test').Page): Promise<number> {
  const text = (await indicator(page).innerText()).slice(0, 40);
  const m = /Halaman\s+([\d\.]+)/.exec(text);
  return m ? Number(m[1].replace(/\./g, '')) : -1;
}

test.describe('Studio catalog pagination', () => {
  test('clicks next twice quickly and the list shows the final page', async ({ page }) => {
    await page.goto(`${BASE}/?tab=catalog`, { waitUntil: 'networkidle' });
    await expect(page.locator('h2').filter({ hasText: /Katalog/ }).first()).toBeVisible();

    const firstTitle = () => page.locator('article h3').first().textContent();

    // Ground truth: what page 3 looks like.
    await nextBtn(page).click();
    await expect.poll(() => currentPage(page)).toBe(2);
    await nextBtn(page).click();
    await expect.poll(() => currentPage(page)).toBe(3);
    const title3 = ((await firstTitle()) ?? '').trim();

    // Go back to page 1 and click next twice very fast, then wait for the list to settle.
    await page.reload({ waitUntil: 'networkidle' });
    await expect(nextBtn(page)).toBeVisible();
    await nextBtn(page).click({ force: true });
    await nextBtn(page).click({ force: true });
    await page.waitForTimeout(500);

    await expect.poll(() => currentPage(page)).toBe(3);
    expect(((await firstTitle()) ?? '').trim()).toBe(title3);
  });

  test('two clicks in the same tick land on page 3 with the matching list', async ({ page }) => {
    await page.goto(`${BASE}/?tab=catalog`, { waitUntil: 'networkidle' });
    await expect(page.locator('h2').filter({ hasText: /Katalog/ }).first()).toBeVisible();

    // Ground truth: the full list on page 3.
    await nextBtn(page).click();
    await nextBtn(page).click();
    await expect.poll(() => currentPage(page)).toBe(3);
    const titles3 = await page.locator('article h3').allTextContents();

    await page.reload({ waitUntil: 'networkidle' });
    await expect(nextBtn(page)).toBeVisible();

    // Two clicks in one task, with no frame between them.
    await nextBtn(page).evaluate((el) => {
      const btn = el as HTMLButtonElement;
      btn.click();
      btn.click();
    });

    await expect.poll(() => currentPage(page)).toBe(3);
    await expect.poll(() => page.locator('article h3').allTextContents()).toEqual(titles3);
  });

  test('many rapid next clicks land on the last clicked page', async ({ page }) => {
    await page.goto(`${BASE}/?tab=catalog`, { waitUntil: 'networkidle' });
    await expect(page.locator('h2').filter({ hasText: /Katalog/ }).first()).toBeVisible();

    const clicks = 6;
    for (let i = 0; i < clicks; i++) {
      await nextBtn(page).click();
      await page.waitForTimeout(20);
    }
    await page.waitForTimeout(400);

    await expect.poll(() => currentPage(page)).toBe(clicks + 1);
  });

  test('double click advances two pages', async ({ page }) => {
    await page.goto(`${BASE}/?tab=catalog`, { waitUntil: 'networkidle' });
    await expect(page.locator('h2').filter({ hasText: /Katalog/ }).first()).toBeVisible();

    await nextBtn(page).scrollIntoViewIfNeeded();
    await nextBtn(page).dblclick();
    await page.waitForTimeout(400);

    await expect.poll(() => currentPage(page)).toBe(3);
  });

  test('prev and next stay in sync with the jump input', async ({ page }) => {
    await page.goto(`${BASE}/?tab=catalog`, { waitUntil: 'networkidle' });
    const jumpInput = page.getByLabel(/Lompat ke/);
    const jumpButton = pagination(page).getByRole('button', { name: /Lompat/ }).first();

    await jumpInput.fill('50');
    await jumpButton.click();
    await expect.poll(() => currentPage(page)).toBe(50);

    await nextBtn(page).click();
    await expect.poll(() => currentPage(page)).toBe(51);
    await prevBtn(page).click();
    await expect.poll(() => currentPage(page)).toBe(50);

    // The jump input reflects the current page after prev/next.
    await expect(jumpInput).toHaveValue('50');
  });
});
