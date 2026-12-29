import { test, expect, type Page, type Route } from '@playwright/test';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const AI_TEXT =
  '# Naskah Dakwah\n\n## Topik\nVersi AI uji otomatis\n\n## Pembukaan\nHasil tiruan untuk pengujian.\n\n## Penutup\nSelesai.';

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'content-type, authorization',
  'access-control-allow-methods': 'POST, OPTIONS',
};

const TOPIC_PLACEHOLDER = 'Tulis topik atau ide dakwah...';

let tempDir = '';

test.beforeAll(() => {
  tempDir = mkdtempSync(path.join(tmpdir(), 'superai-smoke-'));
});

test.afterAll(() => {
  if (tempDir) rmSync(tempDir, { recursive: true, force: true });
});

/** Tiru semua penyedia teks tanpa kunci supaya uji AI tidak bergantung internet. */
async function mockAiProviders(page: Page, mode: 'ok' | 'fail'): Promise<void> {
  const failBody = JSON.stringify({ error: { message: 'uji gagal' } });

  const openAiCompat = async (route: Route) => {
    if (route.request().method() === 'OPTIONS') {
      return route.fulfill({ status: 204, headers: CORS });
    }
    if (mode === 'fail') {
      return route.fulfill({
        status: 403,
        headers: { ...CORS, 'content-type': 'application/json' },
        body: failBody,
      });
    }
    const chunk = JSON.stringify({ choices: [{ delta: { content: AI_TEXT } }] });
    return route.fulfill({
      status: 200,
      headers: { ...CORS, 'content-type': 'text/event-stream' },
      body: `data: ${chunk}\n\ndata: [DONE]\n\n`,
    });
  };

  await page.route('**/chat/completions', openAiCompat);

  await page.route('https://text.pollinations.ai/**', async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (req.url().endsWith('/models')) {
      return route.fulfill({
        status: 200,
        headers: { ...CORS, 'content-type': 'application/json' },
        body: '[]',
      });
    }
    if (mode === 'fail') {
      return route.fulfill({
        status: 403,
        headers: { ...CORS, 'content-type': 'application/json' },
        body: failBody,
      });
    }
    return route.fulfill({
      status: 200,
      headers: { ...CORS, 'content-type': 'application/json' },
      body: JSON.stringify({ choices: [{ message: { content: AI_TEXT } }] }),
    });
  });
}

test('Dakwah: draf lokal dibuat tanpa jaringan, lalu AI memperbaiki draf', async ({ page }) => {
  await mockAiProviders(page, 'ok');
  await page.goto('/?tab=dakwah');

  const topic = page.locator(`textarea[placeholder="${TOPIC_PLACEHOLDER}"]`);
  await expect(topic).toBeVisible();

  await topic.fill('sabar dalam ujian');
  await page.getByRole('button', { name: 'Buat naskah' }).click();

  const result = page.locator('pre');
  await expect(result).toContainText('# Naskah Dakwah');
  await expect(result).toContainText('sabar dalam ujian');
  await expect(page.getByText(/Naskah draf lokal selesai dibuat/)).toBeVisible();

  await page.getByRole('button', { name: 'Perbaiki dengan AI' }).click();
  await expect(page.getByText('Naskah versi AI selesai dibuat.')).toBeVisible();
  await expect(result).toHaveText(AI_TEXT);
});

test('Dakwah: draf lokal tetap utuh bila AI gagal', async ({ page }) => {
  await mockAiProviders(page, 'fail');
  await page.goto('/?tab=dakwah');

  const topic = page.locator(`textarea[placeholder="${TOPIC_PLACEHOLDER}"]`);
  await topic.fill('topik cadangan lokal');
  await page.getByRole('button', { name: 'Buat naskah' }).click();

  const result = page.locator('pre');
  await expect(result).toContainText('topik cadangan lokal');
  const draft = (await result.textContent()) ?? '';
  expect(draft.length).toBeGreaterThan(0);

  await page.getByRole('button', { name: 'Perbaiki dengan AI' }).click();
  await expect(page.getByText(/HTTP 403/)).toBeVisible();
  await expect(result).toHaveText(draft);
});

test('Dakwah: preset diekspor ke JSON lalu diimpor ulang', async ({ page }) => {
  await page.goto('/?tab=dakwah');

  const topic = page.locator(`textarea[placeholder="${TOPIC_PLACEHOLDER}"]`);
  await topic.fill('Topik preset otomatis');
  await page.getByRole('button', { name: 'Buat naskah' }).click();

  const result = page.locator('pre');
  await expect(result).toContainText('Topik preset otomatis');
  const draft = (await result.textContent()) ?? '';
  expect(draft.length).toBeGreaterThan(0);

  await page.getByPlaceholder(/Nama preset/).fill('Preset Uji Otomatis');

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Simpan', exact: true }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('dakwah-preset-uji-otomatis.json');
  const presetPath = path.join(tempDir, 'preset-dakwah.json');
  await download.saveAs(presetPath);

  const preset = JSON.parse(readFileSync(presetPath, 'utf8'));
  expect(preset).toMatchObject({
    kind: 'superai-studio-preset',
    v: 1,
    studio: 'dakwah',
    name: 'Preset Uji Otomatis',
    values: { input: 'Topik preset otomatis' },
    result: draft,
  });
  await expect(page.getByText('Preset "Preset Uji Otomatis" diekspor.')).toBeVisible();

  // Ubah input dan hapus hasil, lalu muat berkas preset tadi.
  await topic.fill('Topik lain');
  await page.getByRole('button', { name: 'Hapus', exact: true }).click();
  await expect(result).toHaveCount(0);

  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Muat', exact: true }).click(),
  ]);
  await chooser.setFiles(presetPath);

  await expect(page.getByText('Preset "Preset Uji Otomatis" dimuat.')).toBeVisible();
  await expect(topic).toHaveValue('Topik preset otomatis');
  await expect(result).toHaveText(draft);
});

test('Pakai lampiran: baris baru dan jumlah karakter terjaga di Copywriting dan Pemotong Video', async ({
  page,
}) => {
  const content = 'Rencana Video Uji Coba\nDurasi: 45 detik\nMulai: 5 detik';
  const filePath = path.join(tempDir, 'uji-lampiran-smoke.txt');
  writeFileSync(filePath, content, 'utf8');

  const expected = `[uji-lampiran-smoke.txt]\n${content}`;
  const countText = `${expected.length.toLocaleString('id-ID')} karakter`;

  // Studio Copywriting
  await page.goto('/?tab=copywriting');
  await page.getByRole('button', { name: /^Lampiran Studio Copywriting/ }).click();
  await page.locator('input[aria-label="Pilih berkas lampiran"]').setInputFiles(filePath);
  await expect(page.getByText('uji-lampiran-smoke.txt').first()).toBeVisible();

  await page.getByRole('button', { name: 'Pakai lampiran (1)' }).click();

  const product = page.locator('textarea[placeholder^="Produk / layanan"]');
  await expect(product).toHaveValue(expected);
  expect((await product.inputValue()).split('\n')).toHaveLength(4);
  await expect(page.getByText(countText, { exact: true })).toBeVisible();

  // Studio Pemotong Video
  await page.goto('/?tab=videotrimmer');
  await page.getByRole('button', { name: /^Lampiran Studio Pemotong Video/ }).click();
  await page.locator('input[aria-label="Pilih berkas lampiran"]').setInputFiles(filePath);
  await expect(page.getByText('uji-lampiran-smoke.txt').first()).toBeVisible();

  await page.getByRole('button', { name: 'Pakai lampiran (1)' }).click();

  const source = page.locator('textarea[placeholder^="URL video"]');
  await expect(source).toHaveValue(expected);
  expect((await source.inputValue()).split('\n')).toHaveLength(4);
  await expect(page.getByText('Isi 1 lampiran dimuat ke sumber video.')).toBeVisible();
  await expect(page.getByText(countText, { exact: true })).toBeVisible();
});

test('Lampiran studio bertahan setelah pindah tab dan muat ulang halaman', async ({ page }) => {
  const content = 'Baris pertama\nBaris kedua';
  const filePath = path.join(tempDir, 'uji-persistensi.txt');
  writeFileSync(filePath, content, 'utf8');
  const expected = `[uji-persistensi.txt]\n${content}`;

  await page.goto('/?tab=copywriting');
  await page.getByRole('button', { name: /^Lampiran Studio Copywriting/ }).click();
  await page.locator('input[aria-label="Pilih berkas lampiran"]').setInputFiles(filePath);
  await expect(page.getByText('uji-persistensi.txt').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Lampiran Studio Copywriting, 1 berkas' })).toBeVisible();

  // Pindah tab lewat sidebar (tanpa muat ulang), lalu kembali.
  const aside = page.locator('aside');
  await aside.getByRole('button', { name: /Studio Naskah Dakwah/ }).first().click();
  await expect(page.getByRole('heading', { name: 'Studio Naskah Dakwah' })).toBeVisible();
  await aside.getByRole('button', { name: /^Studio Copywriting/ }).first().click();
  await expect(page.getByRole('button', { name: 'Lampiran Studio Copywriting, 1 berkas' })).toBeVisible();

  const product = page.locator('textarea[placeholder^="Produk / layanan"]');
  await product.fill('');
  await page.getByRole('button', { name: 'Pakai lampiran (1)' }).click();
  await expect(product).toHaveValue(expected);
  await expect(page.getByText(`${expected.length.toLocaleString('id-ID')} karakter`, { exact: true })).toBeVisible();

  // Muat ulang halaman: lampiran harus dipulihkan dari penyimpanan.
  await page.reload();
  await expect(page.getByRole('button', { name: 'Lampiran Studio Copywriting, 1 berkas' })).toBeVisible();
  await product.fill('');
  await page.getByRole('button', { name: 'Pakai lampiran (1)' }).click();
  await expect(product).toHaveValue(expected);

  // Studio lain tidak ikut mendapat lampiran Copywriting.
  await page.goto('/?tab=videotrimmer');
  await expect(page.getByRole('button', { name: 'Lampiran Studio Pemotong Video, 0 berkas' })).toBeVisible();
});

test('Dramina: draf lokal dibuat, lalu isi lampiran masuk ke ide dan hasilnya muncul', async ({ page }) => {
  await mockAiProviders(page, 'ok');
  await page.goto('/?tab=dramina');

  const ide = page.locator('textarea[placeholder*="ide cerita drama"]');
  await expect(ide).toBeVisible();

  await page.getByRole('button', { name: /Lampiran Studio Dramina AI/ }).click();
  const filePath = path.join(tempDir, 'uji-dramina.txt');
  writeFileSync(filePath, 'Pewaris kafe yang menyamar jadi barista biasa', 'utf8');
  await page.locator('input[aria-label="Pilih berkas lampiran"]').setInputFiles(filePath);
  await expect(page.getByText('uji-dramina.txt').first()).toBeVisible();

  await page.getByRole('button', { name: 'Pakai lampiran (1)' }).click();
  await expect(ide).toHaveValue('[uji-dramina.txt]\nPewaris kafe yang menyamar jadi barista biasa');
  await expect(page.getByText('Isi 1 lampiran dimuat ke ide cerita.')).toBeVisible();

  await page.getByRole('button', { name: 'Buat naskah' }).click();
  const result = page.locator('pre');
  await expect(result).toContainText('Pewaris kafe yang menyamar jadi barista biasa');
  await expect(page.getByText('Draf lokal Dramina selesai dibuat')).toBeVisible();

  await page.getByRole('button', { name: 'Perbaiki dengan AI' }).click();
  await expect(page.getByText('Naskah versi AI selesai dibuat.')).toBeVisible();
  await expect(result).toHaveText(AI_TEXT);
});

test('Katalog Studio: filter Macam mempersempit daftar, halaman, dan tombol Reset filter', async ({ page }) => {
  await page.goto('/?tab=catalog');
  await expect(page.getByText(/modul ditemukan/).first()).toBeVisible();
  const macam = page.locator('select[aria-label="Filter macam"]');
  await expect(macam).toBeVisible();
  await expect(macam.locator('option')).toHaveCount(111);
  await expect(page.getByText('1.100.000 modul ditemukan')).toBeVisible();

  await macam.selectOption({ label: 'Panduan Praktis Ringkas' });
  await expect(page.getByText('10.000 modul ditemukan')).toBeVisible();
  await expect(page.locator('article')).toHaveCount(24);

  const macamLalu = await page.locator('article').evaluateAll((artikel) => artikel.map((el) => {
    const deskripsi = el.querySelector('.line-clamp-2')?.textContent ?? '';
    return deskripsi.includes('Macam: Panduan Praktis Ringkas');
  }));
  expect(macamLalu.every(Boolean)).toBe(true);
  expect(macamLalu.length).toBe(24);

  // halaman 2 tetap memakai macam yang sama, bukan daftar lengkap
  await page.getByRole('button', { name: 'Berikutnya', exact: true }).click();
  await expect(page.getByText('10.000 modul ditemukan')).toBeVisible();
  const macamLalu2 = await page.locator('article').evaluateAll((artikel) => artikel.map((el) => {
    const deskripsi = el.querySelector('.line-clamp-2')?.textContent ?? '';
    return deskripsi.includes('Macam: Panduan Praktis Ringkas');
  }));
  expect(macamLalu2.every(Boolean)).toBe(true);

  // kata yang tidak ada di modul mana pun menampilkan 0 hasil
  await page.locator('input[aria-label="Cari modul"]').fill('zzqqxx');
  await expect(page.getByText('0 modul ditemukan')).toBeVisible();
  await expect(page.getByText('Tidak ada modul yang cocok dengan filter ini.')).toBeVisible();
  await page.locator('input[aria-label="Cari modul"]').fill('');
  await expect(page.getByText('10.000 modul ditemukan')).toBeVisible();

  // tombol Reset filter menonaktifkan pilihan Macam
  await page.getByRole('button', { name: 'Reset filter' }).click();
  await expect(page.getByText('1.100.000 modul ditemukan')).toBeVisible();
  await expect(macam).toHaveValue('');
});

test('Database Studio: tombol lampiran dipakai sebelum connect', async ({ page }) => {
  // Siapkan berkas SQLite dan lampiran SQL di folder temporary.
  const dbPath = path.join(tempDir, 'test.db');
  const attachPath = path.join(tempDir, 'query.sql');
  {
    const { default: Database } = await import('better-sqlite3');
    const db = new Database(dbPath);
    db.exec('CREATE TABLE IF NOT EXISTS nilai (id INTEGER PRIMARY KEY, nama TEXT)');
    db.prepare('INSERT OR REPLACE INTO nilai VALUES (1, ?)').run('ayo');
    db.close();
  }
  writeFileSync(attachPath, 'SELECT * FROM nilai;');

  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto('/');
  await page.getByRole('button', { name: /Studio Database/ }).first().click();
  await expect(page.getByText('Koneksi database')).toBeVisible();

  // Tombol lampiran harus terlihat SEBELUM connect.
  const useBtn = page.getByRole('button', { name: /Isi SQL dari lampiran/ });
  await expect(useBtn).toBeVisible();

  // Lampirkan berkas lalu klik tombol (belum connect).
  const dock = page.getByTestId('workspace-attachment-dock');
  await dock.locator('button').first().click();
  await page.locator('input[aria-label="Pilih berkas lampiran"]').setInputFiles(attachPath);
  await useBtn.click();

  // Connect ke SQLite lokal.
  await page.getByRole('button', { name: /SQLite \(berkas lokal\)/ }).click();
  const fileInput = page.getByLabel(/Path berkas SQLite/i);
  if (await fileInput.count()) await fileInput.fill(dbPath);
  else await page.locator('input').nth(0).fill(dbPath);
  await page.getByRole('button', { name: /Hubungkan/ }).first().click();

  // Buka konsol SQL: isi lampiran harus sudah ada.
  await page.getByRole('button', { name: /Konsol SQL/ }).click();
  const ta = page.locator('textarea').first();
  await expect(ta).toContainText('SELECT * FROM nilai;');
  expect(errors).toEqual([]);
});

test('Pemotong Video: memotong berkas video kecil dan mengunduh hasil', async ({ page }) => {
  // Buat sampel video pendek (6 detik) lewat ffmpeg static.
  const { execFileSync } = await import('node:child_process');
  const ffmpeg = (await import('ffmpeg-static')).default as string;
  const videoPath = path.join(tempDir, 'sample.mp4');
  const outPath = path.join(tempDir, 'out.webm');
  execFileSync(
    ffmpeg,
    ['-y', '-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=10:duration=6', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', videoPath],
    { stdio: 'ignore' },
  );

  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto('/');
  await page.getByRole('button', { name: /Studio Pemotong Video/ }).first().click();
  await expect(page.locator('h2').filter({ hasText: 'Studio Pemotong Video' }).first()).toBeVisible();

  await page.locator('input[aria-label="Pilih berkas video untuk dipotong"]').setInputFiles(videoPath);
  await page.waitForFunction(() => {
    const v = document.querySelector('video') as HTMLVideoElement | null;
    return v && Number.isFinite(v.duration) && v.duration > 0;
  }, null, { timeout: 15000 });

  // Potong 1 detik sampai 4 detik (harus keluar sekitar 3 detik).
  await page.locator('label').filter({ hasText: 'Mulai (detik)' }).locator('input').fill('1');
  await page.locator('label').filter({ hasText: 'Selesai (detik)' }).locator('input').fill('4');
  await page.getByRole('button', { name: 'Potong video', exact: true }).click();

  const link = page.getByRole('link', { name: /Unduh hasil potongan/ });
  const downloadPromise = page.waitForEvent('download', { timeout: 30000 });
  await link.first().click();
  const download = await downloadPromise;
  await download.saveAs(outPath);

  // Cek hasil: berkas WebM valid (magic EBML) dan ukurannya wajar, bukan kosong.
  // MediaRecorder WebM sering tanpa header durasi, jadi kita cek magic + ukuran.
  const bytes = readFileSync(outPath);
  expect([...bytes.subarray(0, 4)]).toEqual([0x1a, 0x45, 0xdf, 0xa3]); // EBML header WebM
  expect(bytes.length).toBeGreaterThan(5000);
  expect(errors).toEqual([]);
});

// Buka setiap tab studio dan pastikan tidak ada error runtime dan ada judul.
// E2E ini memakai penuh (full page) per tab supaya memori tidak menumpuk.
import { TAB_SEQUENCE } from '../../src/lib/router';

test('Semua tab studio terbuka tanpa error dan punya judul', async ({ page }) => {
  test.setTimeout(15 * 60 * 1000);
  page.setDefaultTimeout(20000);

  const base = process.env.SUPERAI_URL ?? 'http://127.0.0.1:54499';
  const failures: string[] = [];

  for (const tab of TAB_SEQUENCE) {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (e) => {
      const msg = String(e);
      // Skrip situs di iframe bersandbox (mis. Tiens) wajar gagal mengakses service worker.
      if (msg.includes("sandboxed and lacks the 'allow-same-origin' flag")) return;
      pageErrors.push(msg);
    });
    page.on('console', (m) => {
      if (m.type() !== 'error') return;
      const text = m.text();
      // Abaikan galat muat sumber daya dari iframe pratinjau bersandbox (mis. halaman Tiens).
      if (text.includes('Failed to load resource:')) return;
      consoleErrors.push(text);
    });

    try {
      await page.goto(base + '/?tab=' + tab, { waitUntil: 'domcontentloaded', timeout: 20000 });
      // Beri waktu komponen studio render
      await page.waitForTimeout(1200);

      // Tunggu judul muncul (bisa lebih lambat pada halaman berat). Coba beberapa kali.
      let hasHeading = false;
      for (let attempt = 0; attempt < 12 && !hasHeading; attempt += 1) {
        const heading = page.locator('h1, h2, h3').first();
        const count = await heading.count().catch(() => 0);
        const text = count ? ((await heading.textContent().catch(() => '')) ?? '') : '';
        hasHeading = count > 0 && text.trim().length > 0;
        if (!hasHeading) await page.waitForTimeout(250);
      }

      if (pageErrors.length) failures.push(tab + ': pageerror ' + pageErrors.slice(0, 2).join(' | '));
      if (consoleErrors.length) failures.push(tab + ': console ' + consoleErrors.slice(0, 2).join(' | '));
      if (!hasHeading) failures.push(tab + ': tidak ada judul (h1/h2/h3)');
    } catch (e) {
      failures.push(tab + ': gagal memuat (' + String((e as Error).message).slice(0, 120) + ')');
    } finally {
      page.removeAllListeners('pageerror');
      page.removeAllListeners('console');
    }
  }

  if (failures.length) {
    throw new Error('Tab bermasalah:\n' + failures.join('\n'));
  }
});

// Undo untuk Hapus: hasil yang dihapus bisa dipulihkan lewat banner Undo.
async function seedStudioResult(page: any, studio: string, data: string) {
  await page.addInitScript(
    ([s, d]: [string, string]) => {
      const key = 'superai.studio-results.v1';
      const list = JSON.parse(localStorage.getItem(key) ?? '[]');
      list.push({ studio: s, data: d, at: Date.now() });
      localStorage.setItem(key, JSON.stringify(list));
    },
    [studio, data] as const,
  );
}

test('Dakwah: Hapus hasil bisa dibatalkan dengan Undo', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await seedStudioResult(page, 'dakwah', 'Draf naskah uji yang lama.');
  await page.goto('/?tab=dakwah', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  await expect(page.locator('body')).toContainText('Draf naskah uji yang lama.');

  await page.getByRole('button', { name: /Hapus/ }).first().click();
  const undoBtn = page.getByRole('button', { name: 'Undo', exact: true });
  await expect(undoBtn).toBeVisible({ timeout: 4000 });
  // Klik lewat handler; klik mouse bisa terhalang elemen lain di viewport kecil.
  await undoBtn.evaluate((el) => (el as HTMLElement).click());
  await page.waitForTimeout(400);
  await expect(page.locator('body')).toContainText('Draf naskah uji yang lama.');
  expect(errors).toEqual([]);
});

test('Copywriting: Hapus hasil bisa dibatalkan dengan Undo', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await seedStudioResult(page, 'copywriting', 'Copy variasi uji yang lama.');
  await page.goto('/?tab=copywriting', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  await expect(page.locator('body')).toContainText('Copy variasi uji yang lama.');

  await page.getByRole('button', { name: /Hapus/ }).first().click();
  const undoBtn = page.getByRole('button', { name: 'Undo', exact: true });
  await expect(undoBtn).toBeVisible({ timeout: 4000 });
  await undoBtn.evaluate((el) => (el as HTMLElement).click());
  await page.waitForTimeout(400);
  await expect(page.locator('body')).toContainText('Copy variasi uji yang lama.');
  expect(errors).toEqual([]);
});

test('Studio Engine: Hapus hasil bisa dibatalkan dengan Undo', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => {
    const msg = String(e);
    if (msg.includes("lacks the 'allow-same-origin' flag")) return;
    errors.push(msg);
  });
  await page.addInitScript(() => {
    const key = 'superai.studio-results.v1';
    const list = JSON.parse(localStorage.getItem(key) ?? '[]');
    list.push({ studio: 'game2d', data: '<div>HASIL-ENGINE-UNDO-MARKER</div>', at: Date.now() });
    localStorage.setItem(key, JSON.stringify(list));
  });
  await page.goto('/?tab=game2d', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  const frame = page.frameLocator('iframe');
  await expect(frame.getByText('HASIL-ENGINE-UNDO-MARKER')).toBeVisible();

  await page.getByRole('button', { name: /Hapus/ }).first().click();
  const undoBtn = page.getByRole('button', { name: 'Undo', exact: true });
  await expect(undoBtn).toBeVisible({ timeout: 4000 });
  await undoBtn.evaluate((el) => (el as HTMLElement).click());
  await page.waitForTimeout(400);
  await expect(frame.getByText('HASIL-ENGINE-UNDO-MARKER')).toBeVisible();

  expect(errors).toEqual([]);
});

test('Pakai lampiran: label dan teks aksesori sama di Copywriting dan Pemotong Video', async ({ page }) => {
  const expectedLabel = 'Pakai lampiran';

  for (const tab of ['copywriting', 'videotrimmer']) {
    await page.goto('/?tab=' + tab);
    const button = page.getByRole('button', { name: new RegExp('^' + expectedLabel + '(\\s|$)') }).first();
    await expect(button).toBeVisible({ timeout: 10000 });

    // Nama aksesibilitas dari atribut title dan teks tombol.
    const title = await button.getAttribute('title');
    expect(title, 'title tombol "' + tab + '"').toBe('Pakai isi berkas dari lampiran');
    const ariaText = await button.evaluate((el) => {
      const btn = el as HTMLButtonElement;
      // name dari teks terlihat atau aria-label/aria-labelledby.
      return btn.getAttribute('aria-label') || btn.textContent || '';
    });
    expect(ariaText.trim(), 'teks aksesori "' + tab + '"').toContain('Pakai lampiran');
    expect((await button.innerText()).trim(), 'label terlihat "' + tab + '"').toContain('Pakai lampiran');
  }
});

test('Catatan: tombol Pakai lampiran bersama menambahkan teks lampiran ke catatan', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  const file = path.join(tempDir, 'catatan-lampiran.txt');
  writeFileSync(file, 'Baris dari lampiran.', 'utf8');

  await page.goto('/?tab=notes', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);

  // Tombol bersama dengan label dan aksesibilitas yang sama.
  const btn = page.getByRole('button', { name: /^Pakai lampiran/ }).first();
  await expect(btn).toBeVisible({ timeout: 8000 });
  expect(await btn.getAttribute('title')).toBe('Pakai isi berkas dari lampiran');

  // Tambah lampiran lewat panel.
  await page.getByRole('button', { name: /^Lampiran Studio Catatan/ }).click();
  await page.locator('input[aria-label="Pilih berkas lampiran"]').setInputFiles(file);
  await expect(page.getByText('catatan-lampiran.txt').first()).toBeVisible();

  await btn.click();

  // Teks lama harus tetap ada dan lampiran menambahkan (bukan menimpa).
  const editor = page.locator('textarea[aria-label="Isi catatan"]');
  await expect(editor).toBeVisible();
  const val = await editor.inputValue();
  expect(val).toContain('Catatan Rapat Warga');
  expect(val).toContain('Baris dari lampiran.');
  expect(val).toContain('Sumber: catatan-lampiran.txt');
  expect(val.indexOf('Catatan Rapat Warga')).toBeLessThan(val.indexOf('Baris dari lampiran.'));

  expect(errors).toEqual([]);
});

test('Catatan: Hapus catatan bisa dibatalkan dengan Undo', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/?tab=notes', { waitUntil: 'networkidle' });
  await page.evaluate(() => {
    const notes = [
      { id: 'note-a', title: 'Catatan A', content: '# Catatan A\n\nIsi catatan A.', updatedAt: 1000 },
      { id: 'note-b', title: 'Catatan B', content: '# Catatan B\n\nIsi catatan B.', updatedAt: 2000 },
    ];
    localStorage.setItem('superai.notes.v1', JSON.stringify(notes));
  });
  await page.reload({ waitUntil: 'networkidle' });
  const editor = page.locator('textarea[aria-label="Isi catatan"]');
  await expect(editor).toHaveValue(/Isi catatan B/, { timeout: 8000 });

  await page.locator('button[title="Hapus catatan ini"]').first().evaluate((el) => (el as HTMLElement).click());
  await expect(editor).toHaveValue(/Isi catatan A/);
  await expect(page.locator('body')).not.toContainText('Catatan B');

  const undoBtn = page.getByRole('button', { name: 'Undo', exact: true });
  await expect(undoBtn).toBeVisible({ timeout: 4000 });
  await undoBtn.evaluate((el) => (el as HTMLElement).click());
  await expect(editor).toHaveValue(/Isi catatan B/);
  await expect(page.locator('body')).toContainText('Catatan B');

  // Pemulihan ikut tersimpan di perangkat.
  await page.waitForTimeout(400);
  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.locator('textarea[aria-label="Isi catatan"]')).toHaveValue(/Isi catatan B/);
  await expect(page.locator('body')).toContainText('Catatan A');
  expect(errors).toEqual([]);
});

test('Catatan: tambah lampiran bisa dibatalkan dengan Undo', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const file = path.join(tempDir, 'catatan-undo.txt');
  writeFileSync(file, 'Teks lampiran untuk dibatalkan.', 'utf8');

  await page.goto('/?tab=notes', { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  const editor = page.locator('textarea[aria-label="Isi catatan"]');
  await expect(editor).toBeVisible();
  const awal = await editor.inputValue();
  expect(awal).toContain('Catatan Rapat Warga');

  await page.getByRole('button', { name: /^Lampiran Studio Catatan/ }).click();
  await page.locator('input[aria-label="Pilih berkas lampiran"]').setInputFiles(file);
  await expect(page.getByText('catatan-undo.txt').first()).toBeVisible();
  await page.getByRole('button', { name: /^Pakai lampiran/ }).first().click();
  await expect(editor).toHaveValue(/Teks lampiran untuk dibatalkan/);

  const undoBtn = page.getByRole('button', { name: 'Undo', exact: true });
  await expect(undoBtn).toBeVisible({ timeout: 4000 });
  await undoBtn.evaluate((el) => (el as HTMLElement).click());
  await expect(editor).not.toHaveValue(/Teks lampiran untuk dibatalkan/);
  expect(await editor.inputValue()).toBe(awal);

  await page.waitForTimeout(500);
  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.locator('textarea[aria-label="Isi catatan"]')).not.toHaveValue(/Teks lampiran untuk dibatalkan/);
  expect(errors).toEqual([]);
});

test('Meta Ads: Hapus kampanye bisa dibatalkan dengan Undo', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await seedStudioResult(page, 'metaads', 'Kampanye uji lama yang harus kembali.');
  await page.goto('/?tab=metaads', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  await expect(page.locator('body')).toContainText('Kampanye uji lama yang harus kembali.');

  await page.getByRole('button', { name: 'Hapus', exact: true }).click();
  await expect(page.locator('body')).not.toContainText('Kampanye uji lama yang harus kembali.');
  const undoBtn = page.getByRole('button', { name: 'Undo', exact: true });
  await expect(undoBtn).toBeVisible({ timeout: 4000 });
  await undoBtn.evaluate((el) => (el as HTMLElement).click());
  await expect(page.locator('body')).toContainText('Kampanye uji lama yang harus kembali.');

  await page.waitForTimeout(400);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  await expect(page.locator('body')).toContainText('Kampanye uji lama yang harus kembali.');
  expect(errors).toEqual([]);
});

test('Landing Page: Hapus hasil bisa dibatalkan dengan Undo', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const lama = '<!doctype html><html><body><h1>Halaman Lama Uji</h1></body></html>';
  await seedStudioResult(page, 'landingpage', lama);
  await page.goto('/?tab=landingpage', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  const kode = page.locator('textarea[rows="12"]');
  await expect(kode).toHaveValue(/Halaman Lama Uji/);

  await page.getByRole('button', { name: 'Hapus', exact: true }).click();
  await expect(kode).toHaveCount(0);
  const undoBtn = page.getByRole('button', { name: 'Undo', exact: true });
  await expect(undoBtn).toBeVisible({ timeout: 4000 });
  await undoBtn.evaluate((el) => (el as HTMLElement).click());
  await expect(kode).toHaveValue(/Halaman Lama Uji/);

  await page.waitForTimeout(400);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  await expect(page.locator('textarea[rows="12"]')).toHaveValue(/Halaman Lama Uji/);
  expect(errors).toEqual([]);
});

test('Landing Page: muat proyek yang menimpa hasil bisa dibatalkan dengan Undo', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const lama = '<!doctype html><html><body><h1>Halaman Lama Uji</h1></body></html>';
  const baru = '<!doctype html><html><body><h1>Halaman Baru Uji</h1></body></html>';
  await seedStudioResult(page, 'landingpage', lama);
  const file = path.join(tempDir, 'landing-baru.json');
  writeFileSync(file, JSON.stringify({
    app: 'superai-studio',
    version: 1,
    studio: 'landingpage',
    title: 'Landing Page',
    savedAt: new Date().toISOString(),
    brief: 'Brief baru uji',
    inputs: { brief: 'Brief baru uji' },
    result: baru,
  }), 'utf8');

  await page.goto('/?tab=landingpage', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  const kode = page.locator('textarea[rows="12"]');
  await expect(kode).toHaveValue(/Halaman Lama Uji/);

  await page.locator('input[type="file"][accept="application/json,.json"]').setInputFiles(file);
  await expect(kode).toHaveValue(/Halaman Baru Uji/);
  const undoBtn = page.getByRole('button', { name: 'Undo', exact: true });
  await expect(undoBtn).toBeVisible({ timeout: 4000 });
  await undoBtn.evaluate((el) => (el as HTMLElement).click());
  await expect(kode).toHaveValue(/Halaman Lama Uji/);
  await expect(kode).not.toHaveValue(/Halaman Baru Uji/);

  await page.waitForTimeout(400);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  await expect(page.locator('textarea[rows="12"]')).toHaveValue(/Halaman Lama Uji/);
  expect(errors).toEqual([]);
});

test('Klipper: Hapus klip bisa dibatalkan dengan Undo', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await seedStudioResult(page, 'klipper', "# Hook:\nHook uji lama yang harus kembali.\n\n# Voice:\nNarasi uji lama.\n\n# Caption:\nCaption uji lama.\n\n# CTA:\nBeli sekarang");
  await page.goto('/?tab=klipper', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  await expect(page.locator('body')).toContainText('Hook uji lama yang harus kembali.');

  await page.getByRole('button', { name: 'Hapus', exact: true }).click();
  await expect(page.locator('body')).not.toContainText('Hook uji lama yang harus kembali.');
  const undoBtn = page.getByRole('button', { name: 'Undo', exact: true });
  await expect(undoBtn).toBeVisible({ timeout: 4000 });
  await undoBtn.evaluate((el) => (el as HTMLElement).click());
  await expect(page.locator('body')).toContainText('Hook uji lama yang harus kembali.');

  await page.waitForTimeout(400);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  await expect(page.locator('body')).toContainText('Hook uji lama yang harus kembali.');
  expect(errors).toEqual([]);
});

test('Dramina: Hapus naskah bisa dibatalkan dengan Undo', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await seedStudioResult(page, 'dramina', 'Naskah drama uji lama yang harus kembali.');
  await page.goto('/?tab=dramina', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  await expect(page.locator('body')).toContainText('Naskah drama uji lama yang harus kembali.');

  await page.getByRole('button', { name: 'Hapus', exact: true }).click();
  await expect(page.locator('body')).not.toContainText('Naskah drama uji lama yang harus kembali.');
  const undoBtn = page.getByRole('button', { name: 'Undo', exact: true });
  await expect(undoBtn).toBeVisible({ timeout: 4000 });
  await undoBtn.evaluate((el) => (el as HTMLElement).click());
  await expect(page.locator('body')).toContainText('Naskah drama uji lama yang harus kembali.');

  await page.waitForTimeout(400);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  await expect(page.locator('body')).toContainText('Naskah drama uji lama yang harus kembali.');
  expect(errors).toEqual([]);
});

test('WhatsApp Admin: Hapus template bisa dibatalkan dengan Undo', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await seedStudioResult(page, 'whatsappadmin', "# Template 1: Sambutan\n## Sapaan:\nHalo kak\n## Isi:\nTerima kasih sudah menghubungi kami.\n## CTA:\nBalas YA\n## Penutup:\nSalam hangat");
  await page.goto('/?tab=whatsappadmin', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  await expect(page.locator('body')).toContainText('Terima kasih sudah menghubungi kami.');

  await page.getByRole('button', { name: 'Hapus', exact: true }).click();
  await expect(page.locator('body')).not.toContainText('Terima kasih sudah menghubungi kami.');
  const undoBtn = page.getByRole('button', { name: 'Undo', exact: true });
  await expect(undoBtn).toBeVisible({ timeout: 4000 });
  await undoBtn.evaluate((el) => (el as HTMLElement).click());
  await expect(page.locator('body')).toContainText('Terima kasih sudah menghubungi kami.');

  await page.waitForTimeout(400);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  await expect(page.locator('body')).toContainText('Terima kasih sudah menghubungi kami.');
  expect(errors).toEqual([]);
});

test('Pemotong Video: Hapus rencana bisa dibatalkan dengan Undo', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await seedStudioResult(page, 'videotrimmer', 'Rencana potong uji lama yang harus kembali.');
  await page.goto('/?tab=videotrimmer', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  await expect(page.locator('body')).toContainText('Rencana potong uji lama yang harus kembali.');

  await page.getByRole('button', { name: 'Hapus', exact: true }).click();
  await expect(page.locator('body')).not.toContainText('Rencana potong uji lama yang harus kembali.');
  const undoBtn = page.getByRole('button', { name: 'Undo', exact: true });
  await expect(undoBtn).toBeVisible({ timeout: 4000 });
  await undoBtn.evaluate((el) => (el as HTMLElement).click());
  await expect(page.locator('body')).toContainText('Rencana potong uji lama yang harus kembali.');

  await page.waitForTimeout(400);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  await expect(page.locator('body')).toContainText('Rencana potong uji lama yang harus kembali.');
  expect(errors).toEqual([]);
});

test('Karyawan: peran kustom bisa dibuat, diingat, dan disarankan', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/?tab=karyawan', { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { name: 'Karyawan AI', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Tambah peran baru' }).click();
  await page.getByPlaceholder('Mis. Asisten Keuangan').fill('Asisten Pajak Uji');
  await page.getByPlaceholder('Mis. Keuangan & Anggaran').fill('Pajak Uji');
  await page.getByPlaceholder('Mis. Membantu mengatur anggaran, laporan keuangan, dan analisis biaya.').fill('Menyiapkan laporan pajak bulanan.');
  await page.getByPlaceholder(/Laporan keuangan bulanan/).fill('Laporan pajak bulanan');
  await page.getByLabel(/Daftar studio/).fill('doc');
  await page.getByPlaceholder(/anggaran: Rp500 juta/).fill('NPWP: 12.34.56');
  await page.getByPlaceholder(/Susun anggaran Q1/).fill('Siapkan laporan pajak');
  await page.getByPlaceholder(/anggaran, biaya, laporan keuangan/).fill('xyz');
  await page.getByPlaceholder(/Rencana kerja harian/).fill('Rekap pajak harian');
  await page.getByRole('button', { name: 'Simpan peran baru' }).click();

  await expect(page.getByText('Peran Pajak Uji berhasil dibuat dan ditambahkan.')).toBeVisible();
  await expect(page.getByRole('button', { name: /Pajak Uji/ }).first()).toBeVisible();
  await expect(page.locator('h3').filter({ hasText: 'Pajak Uji' }).first()).toBeVisible();

  // Pilih ulang lewat daftar (tetap ada setelah render ulang).
  await page.getByRole('button', { name: /Asisten Pajak Uji/ }).first().click();
  await expect(page.getByText('Rekap pajak harian').first()).toBeVisible();
  await page.getByLabel('NPWP').fill('99.88.77');
  await page.getByRole('button', { name: 'Simpan memori' }).click();
  await page.getByRole('button', { name: 'Jadikan karyawan aktif' }).click();
  await expect(page.getByRole('button', { name: 'Aktif untuk Chat' })).toBeVisible();

  // Muat ulang: peran kustom, memori, dan status aktif harus bertahan.
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByRole('button', { name: /Asisten Pajak Uji/ }).first().click();
  await expect(page.locator('h3').filter({ hasText: 'Pajak Uji' }).first()).toBeVisible();
  await expect(page.getByLabel('NPWP')).toHaveValue('99.88.77');
  await expect(page.getByText('Rekap pajak harian').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Aktif untuk Chat' })).toBeVisible();

  // Peran kustom bisa disarankan untuk tugas bebas lewat kata kuncinya.
  await page.getByLabel('Tugas bebas karyawan AI').fill('Tolong siapkan laporan xyz bulan ini');
  await expect(page.getByText(/Peran disarankan:/).first()).toContainText('Pajak Uji');

  expect(errors).toEqual([]);
});

test('Apps Script: Hapus hasil bisa dibatalkan dengan Undo', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await seedStudioResult(page, 'appsscript', 'Skrip Apps Script lama yang harus kembali.');
  await page.goto('/?tab=appsscript', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  await expect(page.locator('body')).toContainText('Skrip Apps Script lama yang harus kembali.');

  await page.getByRole('button', { name: 'Hapus', exact: true }).click();
  await expect(page.locator('body')).not.toContainText('Skrip Apps Script lama yang harus kembali.');
  const undoBtn = page.getByRole('button', { name: 'Undo', exact: true });
  await expect(undoBtn).toBeVisible({ timeout: 4000 });
  await undoBtn.evaluate((el) => (el as HTMLElement).click());
  await expect(page.locator('body')).toContainText('Skrip Apps Script lama yang harus kembali.');

  await page.waitForTimeout(400);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  await expect(page.locator('body')).toContainText('Skrip Apps Script lama yang harus kembali.');
  expect(errors).toEqual([]);
});

test('Slide: Hapus slide bisa dibatalkan dengan Undo', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('/?tab=slide', { waitUntil: 'networkidle' });
  const slide4 = page.locator('aside button').filter({ hasText: 'Slide 4' });
  await expect(slide4).toBeVisible({ timeout: 8000 });

  await page.getByRole('button', { name: /Hapus slide/ }).click();
  await expect(slide4).toHaveCount(0);
  const undoBtn = page.getByRole('button', { name: 'Undo', exact: true });
  await expect(undoBtn).toBeVisible({ timeout: 4000 });
  await undoBtn.evaluate((el) => (el as HTMLElement).click());
  await expect(slide4).toBeVisible();

  await page.waitForTimeout(900);
  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.locator('aside button').filter({ hasText: 'Slide 4' })).toBeVisible({ timeout: 8000 });
  expect(errors).toEqual([]);
});
