import { test, expect } from '@playwright/test';

const BASE = process.env.SUPERAI_URL ?? 'http://127.0.0.1:54499';
const JAWABAN = 'Jawaban tiruan AI untuk uji Chat AI.';

test('Chat AI: kirim pesan, terima balasan tiruan, dan riwayat bertahan setelah muat ulang', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  // Cegat /api/chat dengan balasan SSE tiruan tanpa jaringan nyata.
  const sse = [
    'event: meta',
    `data: ${JSON.stringify({ provider: 'Tiruan', providerId: 'mock', sources: [], mode: 'chat' })}`,
    '',
    'event: delta',
    `data: ${JSON.stringify({ text: JAWABAN })}`,
    '',
    'event: done',
    `data: ${JSON.stringify({ chars: JAWABAN.length, provider: 'Tiruan' })}`,
    '',
    '',
  ].join('\n');
  await page.route('**/api/chat', async (route) => {
    await route.fulfill({ status: 200, contentType: 'text/event-stream; charset=utf-8', body: sse });
  });

  await page.goto(`${BASE}/?tab=chatai`, { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { name: 'Chat AI' })).toBeVisible();

  const pesan = 'Halo dari uji Chat AI';
  const kotak = page.getByLabel('Tulis pesan Chat AI');
  await kotak.fill(pesan);
  await page.getByRole('button', { name: 'Kirim' }).click();

  await expect(page.getByRole('paragraph').filter({ hasText: pesan })).toBeVisible();
  await expect(page.getByText(JAWABAN)).toBeVisible();

  // Riwayat bertahan setelah muat ulang halaman.
  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.getByRole('paragraph').filter({ hasText: pesan })).toBeVisible();
  await expect(page.getByText(JAWABAN)).toBeVisible();

  expect(errors).toEqual([]);
});
