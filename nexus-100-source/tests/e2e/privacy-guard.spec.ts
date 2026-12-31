import { test, expect } from '@playwright/test';

const BASE = process.env.SUPERAI_URL ?? 'http://127.0.0.1:54499';
const KUNCI = 'sk-proj-AbCdEfGhIjKlMnOpQrStUvWx1234';
const EMAIL = 'budi@contoh.com';
const DB_URL = 'postgres://admin:rahasia123@db.contoh.com:5432/toko';
const REKENING = '8800112233445566';

test('Penjaga privasi: Satu Studio memperingatkan dan menyamarkan kunci API serta email sebelum memanggil AI', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  const jawaban = '# Hasil\n\nCaption dari penyedia tiruan.';
  const sse = [
    `data: ${JSON.stringify({ choices: [{ delta: { content: jawaban } }] })}`,
    '',
    'data: [DONE]',
    '',
    '',
  ].join('\n');
  let badan = '';
  await page.route('**/__mock/v1/chat/completions', async (route) => {
    badan += route.request().postData() ?? '';
    await route.fulfill({ status: 200, contentType: 'text/event-stream; charset=utf-8', body: sse });
  });

  await page.goto(`${BASE}/?tab=satu`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    localStorage.setItem(
      'superai.settings.v1',
      JSON.stringify({
        provider: 'custom',
        customBase: `${location.origin}/__mock/v1`,
        customKey: 'kunci-uji',
        customModel: 'model-uji',
      }),
    );
  });
  await page.reload({ waitUntil: 'networkidle' });

  const prompt = `Tulis 3 caption promosi Instagram untuk kedai kopi. Kunci API saya ${KUNCI}, email saya ${EMAIL}, database ${DB_URL}, dan rekening saya ${REKENING}.`;
  await page.getByTestId('satu-input').fill(prompt);

  const peringatan = page.getByTestId('satu-privacy-warning');
  await expect(peringatan).toBeVisible();
  await expect(peringatan).toContainText('kunci API');
  await expect(peringatan).toContainText('email');
  await expect(peringatan).toContainText('connection string database');
  await expect(peringatan).toContainText('nomor rekening');

  const tombol = page.getByTestId('satu-run');
  await expect(tombol).toContainText('Kerjakan di sini');
  await tombol.click();
  await expect(page.getByTestId('satu-output')).toContainText('Caption dari penyedia tiruan.');

  // Isi yang benar-benar dikirim ke penyedia sudah disamarkan.
  expect(badan).not.toContain(KUNCI);
  expect(badan).not.toContain(EMAIL);
  expect(badan).not.toContain(DB_URL);
  expect(badan).not.toContain(REKENING);
  expect(badan).toContain('[KUNCI_API_SENSITIF]');
  expect(badan).toContain('[EMAIL_SENSITIF]');
  expect(badan).toContain('[CONNECTION_STRING_SENSITIF]');
  expect(badan).toContain('[REK_BANK_SENSITIF]');
  expect(badan).toContain('caption promosi Instagram');

  expect(errors).toEqual([]);
});

test('Penjaga privasi: peringatan UI menampilkan token OAuth, private key PEM, connection string database, dan nomor rekening', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  const OAUTH = 'ya29.A0AfH6SMBcontohTokenOAuthPanjang123456';
  const PEM = [
    '-----BEGIN RSA PRIVATE KEY-----',
    'MIIEowIBAAKCAQEAcontohKunciPrivatUji1234567890',
    'abcdefghijklmnopqrstuvwxyz0123456789ABCDEF',
    '-----END RSA PRIVATE KEY-----',
  ].join('\n');

  await page.goto(`${BASE}/?tab=satu`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    localStorage.setItem(
      'superai.settings.v1',
      JSON.stringify({
        provider: 'custom',
        customBase: `${location.origin}/__mock/v1`,
        customKey: 'kunci-uji',
        customModel: 'model-uji',
      }),
    );
  });
  await page.reload({ waitUntil: 'networkidle' });

  const prompt = `Tolong cek konfigurasi berikut. Token OAuth ${OAUTH}, database ${DB_URL}, rekening saya ${REKENING}.\n${PEM}`;
  await page.getByTestId('satu-input').fill(prompt);

  const peringatan = page.getByTestId('satu-privacy-warning');
  await expect(peringatan).toBeVisible();
  await expect(peringatan).toContainText('token OAuth');
  await expect(peringatan).toContainText('private key');
  await expect(peringatan).toContainText('connection string database');
  await expect(peringatan).toContainText('nomor rekening');

  expect(errors).toEqual([]);
});

test('Penjaga privasi: Chat Utama memperingatkan data sensitif di prompt dan lampiran', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(`${BASE}/?tab=chat`, { waitUntil: 'networkidle' });

  // Prompt berisi kata sandi dan nomor telepon.
  await page
    .getByPlaceholder('Tanya apa pun. Enter kirim, Shift+Enter baris baru.')
    .fill('Password saya: RahasiaSekali123 dan nomor saya 081234567890.');
  const peringatan = page.getByTestId('privacy-warning');
  await expect(peringatan).toBeVisible();
  await expect(peringatan).toContainText('kata sandi');
  await expect(peringatan).toContainText('nomor telepon');

  // Lampiran teks berisi email dan kata sandi ikut terdeteksi.
  await page.locator('input[aria-label="Pilih berkas lampiran"]').first().setInputFiles({
    name: 'catatan.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from(`Kontak: siti@contoh.com\npassword: S3cr3tBanget`),
  });
  await expect(peringatan).toContainText('email');
  await expect(page.getByText('catatan.txt').first()).toBeVisible();

  expect(errors).toEqual([]);
});

test('Penjaga privasi: Chat Utama menampilkan token OAuth, private key PEM, connection string database, dan nomor rekening lewat prompt dan lampiran teks', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  const OAUTH = 'ya29.A0AfH6SMBcontohTokenOAuthChatUtama123456';
  const PEM = [
    '-----BEGIN RSA PRIVATE KEY-----',
    'MIIEowIBAAKCAQEAcontohKunciPrivatChat1234567890',
    'abcdefghijklmnopqrstuvwxyz0123456789ABCDEF',
    '-----END RSA PRIVATE KEY-----',
  ].join('\n');

  await page.goto(`${BASE}/?tab=chat`, { waitUntil: 'networkidle' });

  const input = page.getByPlaceholder('Tanya apa pun. Enter kirim, Shift+Enter baris baru.');
  const peringatan = page.getByTestId('privacy-warning');

  // Prompt berisi token OAuth dan private key PEM.
  await input.fill(`Token OAuth saya ${OAUTH}.\n${PEM}`);
  await expect(peringatan).toBeVisible();
  await expect(peringatan).toContainText('token OAuth');
  await expect(peringatan).toContainText('private key');

  // Lampiran teks juga memicu peringatan untuk keempat jenis data sensitif.
  await input.fill('');
  await page.locator('input[aria-label="Pilih berkas lampiran"]').first().setInputFiles({
    name: 'konfigurasi.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from(
      `Token OAuth: ${OAUTH}\nDatabase: ${DB_URL}\nRekening saya: ${REKENING}\n${PEM}\n`,
    ),
  });
  await expect(page.getByText('konfigurasi.txt').first()).toBeVisible();
  await expect(peringatan).toBeVisible();
  await expect(peringatan).toContainText('token OAuth');
  await expect(peringatan).toContainText('private key');
  await expect(peringatan).toContainText('connection string database');
  await expect(peringatan).toContainText('nomor rekening');

  expect(errors).toEqual([]);
});

test('Penjaga privasi: mode ketat Satu Studio menampilkan pratinjau tersamar dan memblokir pengiriman', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(`${BASE}/?tab=satu`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    localStorage.setItem(
      'superai.settings.v1',
      JSON.stringify({
        provider: 'custom',
        customBase: `${location.origin}/__mock/v1`,
        customKey: 'kunci-uji',
        customModel: 'model-uji',
      }),
    );
  });
  await page.reload({ waitUntil: 'networkidle' });

  const prompt = `Tulis caption promosi. Kunci API saya ${KUNCI}, email ${EMAIL}.`;
  await page.getByTestId('satu-input').fill(prompt);

  const peringatan = page.getByTestId('satu-privacy-warning');
  await expect(peringatan).toBeVisible();

  const pratinjau = page.getByTestId('satu-privacy-warning-preview');
  await expect(pratinjau).toBeVisible();
  await expect(pratinjau).toContainText('[KUNCI_API_SENSITIF]');
  await expect(pratinjau).toContainText('[EMAIL_SENSITIF]');
  await expect(pratinjau).not.toContainText(KUNCI);
  await expect(pratinjau).not.toContainText(EMAIL);

  await page.getByTestId('satu-privacy-warning-strict').check();
  await expect(page.getByTestId('satu-run')).toBeDisabled();

  expect(errors).toEqual([]);
});

test('Penjaga privasi: mode ketat Chat Utama menampilkan pratinjau tersamar dan memblokir pengiriman', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(`${BASE}/?tab=chat`, { waitUntil: 'networkidle' });

  const input = page.getByPlaceholder('Tanya apa pun. Enter kirim, Shift+Enter baris baru.');
  await input.fill(`Password saya: RahasiaSekali123, email ${EMAIL}, kunci ${KUNCI}.`);

  const peringatan = page.getByTestId('privacy-warning');
  await expect(peringatan).toBeVisible();

  const pratinjau = page.getByTestId('privacy-warning-preview');
  await expect(pratinjau).toBeVisible();
  await expect(pratinjau).toContainText('[KATA_SANDI_SENSITIF]');
  await expect(pratinjau).toContainText('[EMAIL_SENSITIF]');
  await expect(pratinjau).toContainText('[KUNCI_API_SENSITIF]');
  await expect(pratinjau).not.toContainText('RahasiaSekali123');
  await expect(pratinjau).not.toContainText(EMAIL);
  await expect(pratinjau).not.toContainText(KUNCI);

  await page.getByTestId('privacy-warning-strict').check();
  const kirim = page.locator('button.btn-primary').filter({ hasText: 'Kirim' });
  await expect(kirim).toBeDisabled();

  // Enter tidak boleh melewati mode ketat: draf tetap utuh dan layar awal tidak berganti.
  const isiDraf = await input.inputValue();
  await input.press('Enter');
  await expect(input).toHaveValue(isiDraf);
  await expect(page.getByText('Halo! Mau mulai dari mana?')).toBeVisible();
  await expect(kirim).toBeDisabled();

  expect(errors).toEqual([]);
});

test('Penjaga privasi: toggle per jenis data di Chat Utama hanya membuka blokir saat semua jenis berisiko dimatikan', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(`${BASE}/?tab=chat`, { waitUntil: 'networkidle' });

  const input = page.getByPlaceholder('Tanya apa pun. Enter kirim, Shift+Enter baris baru.');
  await input.fill(`Password saya: RahasiaSekali123, email ${EMAIL}, kunci ${KUNCI}.`);

  const peringatan = page.getByTestId('privacy-warning');
  await expect(peringatan).toBeVisible();

  await page.getByTestId('privacy-warning-strict').check();
  const kirim = page.locator('button.btn-primary').filter({ hasText: 'Kirim' });
  await expect(kirim).toBeDisabled();

  const kinds = page.getByTestId('privacy-warning-kinds');
  await expect(kinds).toBeVisible();

  await kinds.getByTestId('privacy-warning-kinds-api_key').uncheck();
  await expect(kirim).toBeDisabled();

  await kinds.getByTestId('privacy-warning-kinds-email').uncheck();
  await expect(kirim).toBeDisabled();

  await kinds.getByTestId('privacy-warning-kinds-password').check();
  await expect(kirim).toBeDisabled();

  await kinds.getByTestId('privacy-warning-kinds-password').uncheck();
  await expect(kirim).toBeEnabled();

  expect(errors).toEqual([]);
});

test('Penjaga privasi: toggle per jenis data mengatur pemblokiran pengiriman', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(`${BASE}/?tab=satu`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    localStorage.setItem(
      'superai.settings.v1',
      JSON.stringify({
        provider: 'custom',
        customBase: `${location.origin}/__mock/v1`,
        customKey: 'kunci-uji',
        customModel: 'model-uji',
      }),
    );
  });
  await page.reload({ waitUntil: 'networkidle' });

  const prompt = `Tulis caption promosi. Kunci API saya ${KUNCI}.`;
  await page.getByTestId('satu-input').fill(prompt);

  const peringatan = page.getByTestId('satu-privacy-warning');
  await expect(peringatan).toBeVisible();

  await page.getByTestId('satu-privacy-warning-strict').check();
  await expect(page.getByTestId('satu-run')).toBeDisabled();

  const kinds = page.getByTestId('satu-privacy-warning-kinds');
  await expect(kinds).toBeVisible();
  await kinds.getByTestId('satu-privacy-warning-kinds-api_key').uncheck();
  await expect(page.getByTestId('satu-run')).toBeEnabled();

  expect(errors).toEqual([]);
});

test('Penjaga privasi: Satu Studio menampilkan skor risiko privasi', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(`${BASE}/?tab=satu`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    localStorage.setItem(
      'superai.settings.v1',
      JSON.stringify({
        provider: 'custom',
        customBase: `${location.origin}/__mock/v1`,
        customKey: 'kunci-uji',
        customModel: 'model-uji',
      }),
    );
  });
  await page.reload({ waitUntil: 'networkidle' });

  const prompt = `Tulis caption promosi. Kunci API saya ${KUNCI}, email ${EMAIL}.`;
  await page.getByTestId('satu-input').fill(prompt);

  const skor = page.getByTestId('satu-privacy-warning-risk-score');
  await expect(skor).toBeVisible();
  await expect(skor).toContainText('Skor risiko privasi:');
  await expect(skor).toContainText(/\d+\/100/);

  expect(errors).toEqual([]);
});

test('Penjaga privasi: Chat Utama menampilkan skor risiko privasi', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(`${BASE}/?tab=chat`, { waitUntil: 'networkidle' });

  await page
    .getByPlaceholder('Tanya apa pun. Enter kirim, Shift+Enter baris baru.')
    .fill('Password saya: RahasiaSekali123 dan nomor saya 081234567890.');

  const skor = page.getByTestId('privacy-warning-risk-score');
  await expect(skor).toBeVisible();
  await expect(skor).toContainText('Skor risiko privasi:');

  expect(errors).toEqual([]);
});

test('Penjaga privasi: badge skor risiko Chat Utama cocok dengan temuan', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(`${BASE}/?tab=chat`, { waitUntil: 'networkidle' });

  await page
    .getByPlaceholder('Tanya apa pun. Enter kirim, Shift+Enter baris baru.')
    .fill(`Kunci API saya ${KUNCI}, email ${EMAIL}.`);

  const pratinjau = page.getByTestId('privacy-warning-preview');
  await expect(pratinjau).toBeVisible();
  await expect(pratinjau).toContainText('[KUNCI_API_SENSITIF]');
  await expect(pratinjau).toContainText('[EMAIL_SENSITIF]');

  // kunci API (20) + email (5) = 25
  const skor = page.getByTestId('chat-privacy-risk-score');
  await expect(skor).toBeVisible();
  await expect(skor).toHaveText('Skor risiko privasi: 25/100');

  expect(errors).toEqual([]);
});

test('Penjaga privasi: badge skor risiko Satu Studio cocok dengan temuan', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(`${BASE}/?tab=satu`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    localStorage.setItem(
      'superai.settings.v1',
      JSON.stringify({
        provider: 'custom',
        customBase: `${location.origin}/__mock/v1`,
        customKey: 'kunci-uji',
        customModel: 'model-uji',
      }),
    );
  });
  await page.reload({ waitUntil: 'networkidle' });

  await page
    .getByTestId('satu-input')
    .fill(`Password saya: RahasiaSekali123, email ${EMAIL}, kunci ${KUNCI}.`);

  const pratinjau = page.getByTestId('satu-privacy-warning-preview');
  await expect(pratinjau).toBeVisible();
  await expect(pratinjau).toContainText('[KATA_SANDI_SENSITIF]');
  await expect(pratinjau).toContainText('[EMAIL_SENSITIF]');
  await expect(pratinjau).toContainText('[KUNCI_API_SENSITIF]');

  // kata sandi (15) + email (5) + kunci API (20) = 40
  const skor = page.getByTestId('satu-privacy-risk-score');
  await expect(skor).toBeVisible();
  await expect(skor).toHaveText('Skor risiko privasi: 40/100');

  expect(errors).toEqual([]);
});

test('Audit privasi: mencatat temuan, tindakan, waktu, dan konteks', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  const jawaban = '# Hasil\n\nCaption dari penyedia tiruan.';
  const sse = [
    `data: ${JSON.stringify({ choices: [{ delta: { content: jawaban } }] })}`,
    '',
    'data: [DONE]',
    '',
    '',
  ].join('\n');
  await page.route('**/__mock/v1/chat/completions', async (route) => {
    await route.fulfill({ status: 200, contentType: 'text/event-stream; charset=utf-8', body: sse });
  });

  await page.goto(`${BASE}/?tab=satu`, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    localStorage.setItem(
      'superai.settings.v1',
      JSON.stringify({
        provider: 'custom',
        customBase: `${location.origin}/__mock/v1`,
        customKey: 'kunci-uji',
        customModel: 'model-uji',
      }),
    );
  });
  await page.reload({ waitUntil: 'networkidle' });

  await page.getByTestId('satu-input').fill(`Tulis caption promosi. Kunci API saya ${KUNCI}.`);

  const audit = page.getByTestId('privacy-audit-log');
  await expect(audit).toBeVisible();
  await audit.locator('summary').click();
  await expect(audit).toContainText('Terdeteksi');
  await expect(audit).toContainText('Satu Studio');
  await expect(audit).toContainText('kunci API');

  // Mode ketat lalu kirim lewat pintasan: pengiriman diblokir dan dicatat.
  await page.getByTestId('satu-privacy-warning-strict').check();
  await page.getByTestId('satu-input').focus();
  await page.getByTestId('satu-input').press('Control+Enter');
  await expect(page.getByText('Pengiriman diblokir karena data sensitif terdeteksi.')).toBeVisible();
  await expect(audit).toContainText('Diblokir');

  // Izinkan jenis kunci API, lalu kerjakan: pengiriman tersamar dicatat.
  await page
    .getByTestId('satu-privacy-warning-kinds')
    .getByTestId('satu-privacy-warning-kinds-api_key')
    .uncheck();
  await page.getByTestId('satu-run').click();
  await expect(page.getByTestId('satu-output')).toContainText('Caption dari penyedia tiruan.');
  await expect(audit).toContainText('Dikirim tersamar');

  const entries = await page.evaluate(
    () => JSON.parse(localStorage.getItem('superai.privacy-audit.v1') ?? '[]') as {
      action: string;
      at: number;
      context: string;
      riskScore: number;
      findings: { kind: string; count: number }[];
    }[],
  );
  expect(entries.length).toBeGreaterThanOrEqual(3);
  const actions = entries.map((e) => e.action);
  expect(actions).toContain('terdeteksi');
  expect(actions).toContain('diblokir');
  expect(actions).toContain('dikirim');
  expect(entries[0]).toMatchObject({ action: 'dikirim', context: 'Satu Studio' });
  expect(entries[0].at).toBeGreaterThan(0);
  expect(entries[0].riskScore).toBeGreaterThan(0);
  expect(entries[0].findings.some((f) => f.kind === 'api_key')).toBe(true);

  await page.getByRole('button', { name: 'Hapus riwayat' }).click();
  await expect(page.getByTestId('privacy-audit-log')).toHaveCount(0);

  expect(errors).toEqual([]);
});
