import { test, expect } from '@playwright/test';

const BASE = process.env.SUPERAI_URL ?? 'http://127.0.0.1:54499';
const PROMPT = 'Tolong jelaskan antrean offline.';
const JAWABAN = 'Jawaban dari antrean offline.';

const SSE = [
  `event: meta\ndata: ${JSON.stringify({ provider: 'Tiruan', providerId: 'tiruan', sources: [], mode: 'chat' })}`,
  '',
  `event: delta\ndata: ${JSON.stringify({ text: JAWABAN })}`,
  '',
  `event: done\ndata: ${JSON.stringify({ chars: JAWABAN.length, provider: 'Tiruan' })}`,
  '',
  '',
].join('\n');

test('Antrean offline: permintaan chat menunggu saat offline lalu dikirim otomatis saat online', async ({ page, context }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(`${BASE}/?tab=chat`, { waitUntil: 'networkidle' });

  let hits = 0;
  let badan = '';
  await page.route('**/api/chat', async (route) => {
    hits += 1;
    badan = route.request().postData() ?? '';
    await route.fulfill({
      status: 200,
      contentType: 'text/event-stream; charset=utf-8',
      body: SSE,
    });
  });

  // Putuskan koneksi, lalu kirim pesan seperti biasa.
  await context.setOffline(true);
  const input = page.getByPlaceholder('Tanya apa pun. Enter kirim, Shift+Enter baris baru.');
  await input.fill(PROMPT);
  await page.getByRole('button', { name: 'Kirim' }).click();

  // Pesan pengguna tetap tampil, permintaan masuk antrean, dan belum ada panggilan ke /api/chat.
  await expect(page.locator('p', { hasText: PROMPT }).first()).toBeVisible();
  const pemberitahuan = page.getByTestId('offline-queue-notice');
  await expect(pemberitahuan).toBeVisible();
  await expect(pemberitahuan).toContainText('1 permintaan');
  await expect(pemberitahuan).toContainText('otomatis setelah koneksi kembali');
  expect(hits).toBe(0);

  // Tanpa brankas, antrean tetap harus tersimpan terenkripsi dengan kunci perangkat.
  const tersimpan = await page.evaluate(() => {
    const raw = localStorage.getItem('superai.offline-queue.v1') ?? '';
    const blob = raw ? JSON.parse(raw) : null;
    return { raw, iv: blob?.iv ?? null, data: blob?.data ?? null };
  });
  expect(tersimpan.raw).not.toContain(PROMPT);
  expect(typeof tersimpan.iv).toBe('string');
  expect(typeof tersimpan.data).toBe('string');

  // Koneksi kembali: antrean dikirim otomatis dan jawabannya masuk percakapan.
  await context.setOffline(false);
  await expect(page.locator('p', { hasText: JAWABAN }).first()).toBeVisible({ timeout: 15_000 });
  await expect(pemberitahuan).toHaveCount(0);
  expect(hits).toBe(1);
  expect(badan).toContain(PROMPT);

  const sisa = await page.evaluate(() => localStorage.getItem('superai.offline-queue.v1'));
  expect(sisa).toBeNull();
  expect(errors).toEqual([]);
});
