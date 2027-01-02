import { test, expect } from '@playwright/test';

// Token uji tetap: jangan pernah menyalin token Netlify asli dari env ke localStorage atau log.
const NETLIFY_TOKEN = 'test-token-uji-abc';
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
 * /api/chat, /api/app-publish, dan /api/publish dimock di level route handler Next.js
 * (aktif bila server berjalan dengan SUPERAI_E2E_MOCK=1), bukan lewat page.route.
 * Setiap permintaan dan respons browser dicatat ke log.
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

test('Kartu website → Studio Aplikasi → Publikasikan: tautan HTTPS muncul', async ({ page }) => {
  const log: string[] = [];
  let chatReq = 0;
  let chatRes = 0;
  const pageErrors: string[] = [];
  page.on('pageerror', (e) => {
    const lokasi = (e.stack || '').split('\n').slice(0, 3).join(' | ');
    const detail = `${e.name}: ${e.message}${lokasi ? ' @ ' + lokasi : ''}`;
    pageErrors.push(detail);
    log.push('PAGEERROR: ' + detail);
  });

  const JALUR = ['/api/chat', '/api/app-publish', '/api/publish'];
  const jalurDari = (url: string) => JALUR.find((j) => url.includes(j));

  page.on('request', (req) => {
    const jalur = jalurDari(req.url());
    if (!jalur) return;
    if (jalur === '/api/chat') chatReq += 1;
    log.push(`PERMINTAAN ${jalur}: ${req.method()} ${req.url()}`);
    try {
      const post = req.postDataJSON() as Record<string, unknown>;
      const aman = {
        ...post,
        token: post.token ? '[disembunyikan]' : post.token,
        html: post.html ? '[terpotong]' : post.html,
        zip: post.zip ? '[terpotong]' : post.zip,
        settings: post.settings ? '[disembunyikan]' : post.settings,
      };
      log.push(`  BADAN ${jalur}: ` + JSON.stringify(aman).slice(0, 200));
    } catch {
      log.push(`  BADAN ${jalur} (raw): ` + String(req.postData()).slice(0, 200));
    }
  });

  page.on('response', (res) => {
    const jalur = jalurDari(res.url());
    if (!jalur) return;
    if (jalur === '/api/chat') chatRes += 1;
    log.push(`RESPON ${jalur}: ${res.status()} ${res.url()}`);
  });

  /** Catat apakah localStorage settings terbaca oleh halaman. */
  const logSettings = async (tahap: string) => {
    const info = await page.evaluate(() => {
      const raw = localStorage.getItem('superai.settings.v1');
      const vault = localStorage.getItem('superai.vault.v1');
      let tokenAda = false;
      let tokenPanjang = 0;
      try {
        const s = raw ? (JSON.parse(raw) as { netlifyToken?: unknown }) : null;
        tokenAda = typeof s?.netlifyToken === 'string' && s.netlifyToken.length > 0;
        tokenPanjang = tokenAda ? String(s?.netlifyToken).length : 0;
      } catch {
        tokenAda = false;
      }
      return {
        settingsAda: Boolean(raw),
        settingsPanjang: raw ? raw.length : 0,
        tokenAda,
        tokenPanjang,
        vaultAda: Boolean(vault),
        profil: localStorage.getItem('superai.active-profile.v1'),
      };
    });
    log.push(`LOCALSTORAGE SETTINGS (${tahap}): ` + JSON.stringify(info));
  };

  // Siapkan localStorage sebelum halaman dibuka: settings berisi token + conversation aktif.
  await page.addInitScript(
    ({ settings, conv }) => {
      // Skrip init ikut disuntik ke iframe pratinjau ber-sandbox; hanya jalan di frame utama.
      try {
        if (window.self !== window.top) return;
      } catch {
        return;
      }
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

  await page.goto('/?tab=chat', { waitUntil: 'domcontentloaded' });

  const chatInput = page.locator('textarea[placeholder*="Tanya apa pun"]');
  await expect(chatInput).toBeVisible({ timeout: 30000 });
  await logSettings('sebelum kirim');

  await chatInput.click();
  await chatInput.fill('@@tool website brief="landing page kafe sejuk dengan menu, galeri, dan tombol WhatsApp"');
  await page.getByRole('button', { name: 'Kirim' }).click();

  // Penanda kartu yang stabil: status "Simpan: /apps/<id>" (appId sudah tersimpan),
  // baru setelah itu ringkasan "Pratinjau website" dan iframe pratinjaunya.
  const simpan = page.getByText(/Simpan: \/apps\//);
  await expect(simpan).toBeVisible({ timeout: 60000 });
  await expect(page.getByText(`Simpan: /apps/${APP_ID}`)).toBeVisible({ timeout: 15000 });
  log.push(`STATUS /api/chat terpicu: ${chatReq > 0 ? 'ya' : 'tidak'} (permintaan=${chatReq}, respons=${chatRes})`);
  await logSettings('setelah kartu muncul');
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

  // Proyek harus sudah tersimpan di peramban oleh jalankanWebsite, tanpa penyemaian manual.
  const proyekLokal = await page.evaluate(() => {
    const raw = localStorage.getItem('superai.apps.v1');
    const list = raw ? (JSON.parse(raw) as { id: string; html: string }[]) : [];
    return list.map((a) => ({ id: a.id, htmlAda: typeof a.html === 'string' && a.html.length > 0 }));
  });
  log.push('PROYEK LOKAL: ' + JSON.stringify(proyekLokal));
  expect(proyekLokal.some((a) => a.id === APP_ID && a.htmlAda)).toBeTruthy();

  // Buka Studio Aplikasi dari kartu.
  await bukaStudio.click();
  await page.waitForURL(/\?tab=app/, { timeout: 60000 });
  await expect(page.getByRole('heading', { name: 'Studio Aplikasi' })).toBeVisible({ timeout: 60000 });
  await page.waitForTimeout(1000);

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

  log.push(`RINGKASAN: /api/chat terpicu=${chatReq > 0 ? 'ya' : 'tidak'}, pageerror=${pageErrors.length}`);
  console.log('=== LOG PERMINTAAN/RESPON ===\n' + log.join('\n'));
  console.log('=== PAGEERROR ===\n' + (pageErrors.join('\n') || '(tidak ada)'));
  console.log('=== TAUTAN HTTPS ===\n' + href);

  expect(chatReq).toBe(1);
  expect(chatRes).toBe(1);
  expect(chatReq > 0 ? 'ya' : 'tidak').toBe('ya');
  expect(pageErrors).toHaveLength(0);
});
