import { test, expect } from '@playwright/test';

const NETLIFY_TOKEN = process.env.NETLIFY_TOKEN ?? 'test-token-uji-abc';
const APP_ID = 'app-uji-kafe';

/**
 * Alur kartu website di chat:
 * 1. Kirim @@tool website brief="..."
 * 2. Server membalas SSE dengan tool call @@tool website, klien menjalankan jalankanWebsite
 * 3. Kartu website muncul dengan 3 tombol: Unduh HTML, Buka Studio, Publikasikan
 * 4. Klik Buka Studio → pindah ke Studio Aplikasi
 * 5. Di studio, klik Publikasikan (token dari settings di localStorage)
 * 6. Panel publikasi muncul dengan tautan HTTPS
 *
 * /api/chat, /api/app-publish, dan /api/publish dimock di level browser supaya
 * alurnya deterministik; setiap permintaan dan respons dicatat ke log.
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

function sse(event: string, data: object): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

test('Kartu website → Studio Aplikasi → Publikasikan: tautan HTTPS muncul', async ({ page }) => {
  const log: string[] = [];
  let chatReq = 0;
  let chatRes = 0;
  const pageErrors: string[] = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));

  page.on('request', (req) => {
    if (req.url().includes('/api/chat')) {
      chatReq += 1;
      log.push(`PERMINTAAN /api/chat: ${req.method()} ${req.url()}`);
      try {
        const post = req.postDataJSON();
        log.push('  BADAN /api/chat: ' + JSON.stringify(post).slice(0, 200));
      } catch {
        log.push('  BADAN /api/chat (raw): ' + String(req.postData()).slice(0, 200));
      }
    }
  });

  page.on('response', (res) => {
    if (res.url().includes('/api/chat')) {
      chatRes += 1;
      log.push(`RESPON /api/chat: ${res.status()} ${res.url()}`);
    }
  });

  // Mock POST /api/chat: balas SSE berisi tool call website.
  await page.route('**/api/chat', async (route) => {
    const req = route.request();
    if (req.method() !== 'POST') return route.continue();
    const body =
      sse('meta', { provider: 'uji', sources: [], mode: 'chat' }) +
      sse('delta', {
        text:
          'Siap, saya buatkan website lewat studio.\n' +
          '@@tool website brief="landing page kafe sejuk dengan menu, galeri, dan tombol WhatsApp"',
      }) +
      sse('done', { provider: 'uji' });
    await route.fulfill({
      status: 200,
      contentType: 'text/event-stream; charset=utf-8',
      body,
    });
  });

  // Siapkan localStorage sebelum halaman dibuka: settings berisi token + conversation aktif.
  await page.addInitScript(
    ({ settings, conv }) => {
      localStorage.removeItem('superai.vault-data.conversations');
      // Tanpa brankas aktif, netlifyToken dibaca langsung dari localStorage settings.
      localStorage.removeItem('superai.vault.v1');
      localStorage.removeItem('superai.ai-quota.v1');
      localStorage.removeItem('superai.ai-quota-harian.v1');
      localStorage.setItem('superai.active-profile.v1', JSON.stringify('utama'));
      localStorage.setItem('superai.settings.v1', JSON.stringify(settings));
      const convId = 'conv-publish-' + Math.floor(Math.random() * 1000000).toString(36);
      localStorage.setItem('superai.conversations.v1', JSON.stringify([{ ...(conv as object), id: convId }]));
    },
    { settings: settingsV1(NETLIFY_TOKEN), conv: conversationV1('conv-placeholder') },
  );

  // Mock /api/app-publish: kembalikan appId tetap.
  await page.route('**/api/app-publish', async (route) => {
    const req = route.request();
    log.push(`PERMINTAAN /api/app-publish: ${req.method()} ${req.url()}`);
    try {
      log.push('  BADAN /api/app-publish: ' + JSON.stringify(req.postDataJSON()).slice(0, 200));
    } catch {
      log.push('  BADAN /api/app-publish (raw): ' + String(req.postData()).slice(0, 200));
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true,
        appId: APP_ID,
        previewUrl: `/apps/${APP_ID}`,
      }),
    });
  });

  await page.goto('/?tab=chat', { waitUntil: 'domcontentloaded' });

  const chatInput = page.locator('textarea[placeholder*="Tanya apa pun"]');
  await expect(chatInput).toBeVisible({ timeout: 30000 });

  await chatInput.click();
  await chatInput.fill('@@tool website brief="landing page kafe sejuk dengan menu, galeri, dan tombol WhatsApp"');
  await page.getByRole('button', { name: 'Kirim' }).click();

  // Penanda kartu yang stabil: status "Simpan: /apps/<id>" (appId sudah tersimpan),
  // baru setelah itu ringkasan "Pratinjau website" dan iframe pratinjaunya.
  const simpan = page.getByText(/Simpan: \/apps\//);
  await expect(simpan).toBeVisible({ timeout: 60000 });
  await expect(page.getByText(`Simpan: /apps/${APP_ID}`)).toBeVisible({ timeout: 15000 });
  const ringkasan = page.getByText('Pratinjau website');
  await expect(ringkasan).toBeVisible({ timeout: 30000 });
  await page.waitForTimeout(500);

  // <details> tertutup: iframe ada di DOM tetapi belum terlihat. Buka dulu, baru cek iframe.
  await ringkasan.click();
  // Judul iframe = `Pratinjau ${r.title}` (judul website), bukan teks ringkasan.
  const cardFrame = page.locator('details:has(summary:has-text("Pratinjau website")) iframe');
  await expect(cardFrame).toBeVisible({ timeout: 30000 });
  await page.waitForTimeout(500);

  // Verifikasi ketiga tombol kartu website ada.
  const unduhHtml = page.getByTitle('Unduh HTML');
  const bukaStudio = page.getByTitle('Buka di Studio Aplikasi / Studio Kode');
  const publikasikan = page.getByTitle('Publikasikan satu klik ke HTTPS');
  await expect(unduhHtml).toBeVisible({ timeout: 15000 });
  await expect(bukaStudio).toBeVisible({ timeout: 15000 });
  await expect(publikasikan).toBeVisible({ timeout: 15000 });

  // Salin HTML dari kartu ke proyek lokal yang dibaca Studio Aplikasi (loadApps).
  const htmlKartu = await cardFrame.getAttribute('srcdoc');
  expect(htmlKartu && htmlKartu.length > 0).toBeTruthy();
  await page.evaluate(
    ({ id, html }) => {
      const app = {
        id,
        name: 'Situs Kafe Sejuk',
        prompt: 'landing page kafe sejuk',
        html,
        messages: [],
        updatedAt: Date.now(),
      };
      localStorage.setItem('superai.apps.v1', JSON.stringify([app]));
    },
    { id: APP_ID, html: htmlKartu as string },
  );

  // Buka Studio Aplikasi dari kartu.
  await bukaStudio.click();
  await page.waitForURL(/\?tab=app/, { timeout: 60000 });
  await expect(page.getByRole('heading', { name: 'Studio Aplikasi' })).toBeVisible({ timeout: 60000 });
  await page.waitForTimeout(1000);

  // Mock /api/publish: kembalikan tautan HTTPS.
  await page.route('**/api/publish', async (route) => {
    const req = route.request();
    log.push(`PERMINTAAN /api/publish: ${req.method()} ${req.url()}`);
    try {
      const post = req.postDataJSON();
      log.push('  BADAN /api/publish: ' + JSON.stringify({ ...post, zip: '[terpotong]' }).slice(0, 200));
    } catch {
      log.push('  BADAN /api/publish (raw): ' + String(req.postData()).slice(0, 200));
    }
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

  const pubBtn = page.getByRole('button', { name: 'Publikasikan' });
  await expect(pubBtn).toBeVisible({ timeout: 30000 });
  await expect(pubBtn).toBeEnabled({ timeout: 15000 });
  await pubBtn.click();

  // Panel publikasi muncul dengan tautan HTTPS.
  const panel = page.locator('.rounded-xl.border-emerald-500\\/30');
  await expect(panel).toBeVisible({ timeout: 60000 });
  const httpsLink = panel.locator('a[href]').filter({ hasText: /^https:\/\// });
  await expect(httpsLink).toBeVisible({ timeout: 15000 });
  const href = await httpsLink.getAttribute('href');
  expect(href).toMatch(/^https:\/\//);

  console.log('=== LOG PERMINTAAN/RESPON ===\n' + log.join('\n'));
  console.log('=== PAGEERROR ===\n' + (pageErrors.join('\n') || '(tidak ada)'));
  console.log('=== TAUTAN HTTPS ===\n' + href);

  expect(chatReq).toBe(1);
  expect(chatRes).toBe(1);
});
