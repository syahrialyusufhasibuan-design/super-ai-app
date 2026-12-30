import { test, expect } from '@playwright/test';

const TOKEN = 'OFFLINEZEBRA777';

// Service worker harus diizinkan untuk menguji cache offline.
test.use({ serviceWorkers: 'allow' });

test('PWA offline: aset dan data utama tetap terbaca setelah koneksi diputus', async ({ page, context, baseURL }) => {
  test.setTimeout(120_000);
  const BASE = process.env.SUPERAI_URL ?? baseURL ?? 'http://127.0.0.1:54499';
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
  await expect(page.getByText('Kegunaan SuperAI Studio')).toBeVisible();

  // Tunggu service worker aktif dan cache shell serta aset terisi.
  const siap = await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    for (let i = 0; i < 80; i += 1) {
      const keys = await caches.keys();
      let adaShell = false;
      let adaAset = false;
      for (const key of keys) {
        if (!key.includes('shell')) continue;
        const cache = await caches.open(key);
        adaShell = Boolean(await cache.match('/'));
      }
      for (const key of keys) {
        if (!key.includes('assets')) continue;
        const cache = await caches.open(key);
        adaAset = (await cache.keys()).length > 0;
      }
      if (adaShell && adaAset) return true;
      await new Promise((r) => setTimeout(r, 250));
    }
    return false;
  });
  expect(siap).toBe(true);

  // Buka Pencarian Global saat online agar chunk-nya ikut tersimpan, lalu simpan data uji.
  await page.goto(`${BASE}/?tab=globalsearch`, { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { name: 'Pencarian Global' })).toBeVisible();
  await page.evaluate((token) => {
    localStorage.setItem(
      'superai.notes.v1',
      JSON.stringify([{ id: 'n-offline', title: 'Catatan Offline', content: `Isi ${token}`, updatedAt: Date.now() }]),
    );
  }, TOKEN);

  // Putuskan jaringan, lalu muat ulang: service worker menyajikan shell dan aset dari cache.
  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'Pencarian Global' })).toBeVisible();

  // Data utama (hasil tersimpan) masih bisa dicari tanpa internet.
  const input = page.getByLabel('Cari di semua studio dan hasil tersimpan');
  await input.fill(TOKEN);
  await expect(page.getByRole('button', { name: /Catatan Offline/ })).toBeVisible();

  await context.setOffline(false);
  expect(errors).toEqual([]);
});
