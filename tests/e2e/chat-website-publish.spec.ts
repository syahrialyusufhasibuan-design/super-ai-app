import { test, expect, type Page } from '@playwright/test';

const NETLIFY_TOKEN = process.env.NETLIFY_TOKEN ?? 'test-token-uji-abc';

/**
 * Alur kartu website di chat:
 * 1. Kirim @@tool website brief="..."
 * 2. AI membalas dengan tool call, klien menjalankan jalankanWebsite
 * 3. Kartu website muncul dengan 3 tombol: Unduh HTML, Buka Studio, Publikasikan
 * 4. Klik Buka Studio → pindah ke Studio Aplikasi
 * 5. Di studio, klik Publikasikan (menggunakan settings.netlifyToken yang disuntik)
 * 6. Panel publikasi muncul dengan tautan HTTPS
 *
 * Karena sesi tidak memiliki kontrol browser interaktif, verifikasi dilakukan lewat
 * Playwright E2E dengan token disuntik lewat localStorage sebelum halaman dibuka.
 */

function settingsV1(token: string): object {
  return {
    plan: 'free',
    proPaymentUrl: '',
    proLicense: '',
    proExpiresAt: '',
    humanMode: false,
    provider: 'pollinations',
    referrer: '',
    temperature: 0.7,
    maxTokens: 4096,
    ollamaBase: '',
    ollamaModel: '',
    localBase: '',
    localModel: '',
    ovhModel: '',
    llm7Model: '',
    kiloModel: '',
    openrouterKey: '',
    openrouterModel: 'auto',
    geminiKey: '',
    geminiModel: 'auto',
    groqKey: '',
    groqModel: 'auto',
    customBase: '',
    customKey: '',
    customModel: '',
    anthropicKey: '',
    anthropicModel: 'auto',
    pixazoApiKey: '',
    netlifyToken: token,
    offlineMode: false,
    models: {},
  };
}

function conversationV1(id: string, mode = 'chat'): object {
  return {
    id,
    title: 'Percakapan uji publikasi',
    mode,
    createdAt: Date.now() - 60_000,
    updatedAt: Date.now() - 30_000,
    messages: [],
  };
}

test('Kartu website → Studio Aplikasi → Publikasikan: tautan HTTPS muncul', async ({ page }) => {
  const convId = 'conv-publish-' + Math.random().toString(36).slice(2, 8);

  // Siapkan localStorage sebelum halaman dibuka: settings berisi token + conversation aktif.
  await page.addInitScript(() => {
    const K_SETTINGS = 'superai.settings.v1';
    const K_CONVOS = 'superai.conversations.v1';
    const K_ACTIVE_PROFILE = 'superai.active-profile.v1';
    const convId = 'conv-publish-' + Math.random().toString(36).slice(2, 8);

    // Hapus data vault yang mungkin override localStorage biasa.
    localStorage.removeItem('superai.vault-data.conversations');

    // Hapus kuota AI agar permintaan tidak diblokir.
    localStorage.removeItem('superai.ai-quota.v1');
    localStorage.removeItem('superai.ai-quota-harian.v1');

    // Pastikan profile ID adalah default 'utama'.
    localStorage.setItem(K_ACTIVE_PROFILE, JSON.stringify('utama'));

    // Set settings dengan token.
    localStorage.setItem(K_SETTINGS, JSON.stringify(settingsV1(NETLIFY_TOKEN)));

    // Set conversation aktif.
    localStorage.setItem(K_CONVOS, JSON.stringify([conversationV1(convId)]));
  });

  await page.goto('/?tab=chat', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1500);

  // Acu tenderness: textarea chat harus muncul sebelum kita kirim.
  const chatInput = page.locator('textarea[placeholder*="Tanya apa pun"]');
  await expect(chatInput).toBeVisible({ timeout: 15000 });

  // Mock /api/chat: kembalikan jawaban AI yang mengandung tool call website.
  await page.route('**/api/chat', async (route) => {
    const req = route.request();
    if (req.method() !== 'POST') {
      await route.continue();
      return;
    }

    const rows = [
      'event: delta',
      'data: {"text":"Siap, saya buat lewat studio:\\n\\n@@tool website brief=\\"landing page kafe sejuk dengan menu, galeri, dan tombol WhatsApp\\""}',
      '',
      'event: done',
      'data: {}',
      '',
    ];
    const sse = rows.join('\n');

    await route.fulfill({
      status: 200,
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      },
      body: sse,
    });
  });

  // Mock /api/app-publish: simpan aplikasi chat, kembalikan appId + previewUrl.
  await page.route('POST /api/app-publish', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true,
        appId: 'app-' + Math.random().toString(36).slice(2, 8),
        previewUrl: 'http://127.0.0.1:54499/apps/app-preview',
      }),
    });
  });

  // Kirim perintah @@tool website.
  await chatInput.click();
  await chatInput.fill('@@tool website brief="landing page kafe sejuk dengan menu, galeri, dan tombol WhatsApp"');
  await page.getByRole('button', { name: 'Kirim' }).click();
  await page.waitForTimeout(3000);

  // Tunggu kartu website muncul. Pertama, pastikan aksi studio berjalan.
  await expect(page.getByText('Menjalankan aksi studio…')).toBeVisible({ timeout: 20000 });

  // Tunggu kartu website muncul. Kartu website punya pratinjau iframe + tombol.
  const cardFrame = page.locator('iframe[title*="Pratinjau website"]');
  await expect(cardFrame).toBeVisible({ timeout: 40000 });

  // Verifikasi ketiga tombol kartu website ada.
  const unduhHtml = page.getByTitle('Unduh HTML');
  const bukaStudio = page.getByTitle('Buka di Studio Aplikasi / Studio Kode');
  const publikasikan = page.getByTitle('Publikasikan satu klik ke HTTPS');

  await expect(unduhHtml).toBeVisible();
  await expect(bukaStudio).toBeVisible();
  await expect(publikasikan).toBeVisible();

  // Buka Studio Aplikasi dari kartu.
  await bukaStudio.click();

  // Tunggu pindah ke tab app dan judul studio muncul.
  await page.waitForURL(/\?tab=app/, { timeout: 30000 });
  await expect(page.getByRole('heading', { name: 'Studio Aplikasi' })).toBeVisible({ timeout: 20000 });

  // Di studio, klik Publikasikan. Pastikan tombol tidak disable (html sudah ada dari kartu).
  const pubBtn = page.getByRole('button', { name: 'Publikasikan' });
  await expect(pubBtn).toBeVisible();
  await pubBtn.click();

  // Mock /api/publish: kembalikan hasil publikasi dengan URL HTTPS.
  await page.route('POST /api/publish', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        url: 'https://contoh-situs-kafe.netlify.app',
        siteId: 'contoh-situs-kafe',
        siteName: 'Contoh Situs Kafe',
        adminUrl: 'https://app.netlify.com/sites/contoh-situs-kafe/deploys',
        deployId: 'deploy-uji',
        state: 'published',
        warnings: [],
      }),
    });
  });

  // Tunggu panel publikasi muncul (mengandung tautan HTTPS).
  const panel = page.locator('div.rounded-xl.border-border-emerald-500\\/30');
  await expect(panel).toBeVisible({ timeout: 30000 });

  // Verifikasi tautan HTTPS muncul di panel.
  const httpsLink = panel.locator('a[href]').filter({ hasText: /^https:\/\// });
  await expect(httpsLink).toBeVisible();
  const href = await httpsLink.getAttribute('href');
  expect(href).toMatch(/^https:\/\//);
});
