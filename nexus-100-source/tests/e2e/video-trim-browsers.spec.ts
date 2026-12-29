import { test, expect, chromium, type Browser, type Page } from '@playwright/test';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import ffmpegStatic from 'ffmpeg-static';

const BASE = process.env.SUPERAI_URL ?? 'http://127.0.0.1:54499';

function probeFrameCount(webm: string): number {
  try {
    const res = spawnSync(
      ffmpegStatic as string,
      ['-hide_banner', '-i', webm, '-map', '0:v:0', '-f', 'null', '-'],
      { encoding: 'utf8' },
    );
    const all = String(res.stdout ?? '') + String(res.stderr ?? '');
    const frames = [...all.matchAll(/frame=\s*(\d+)/g)].map((m) => Number(m[1]));
    return frames.length ? frames[frames.length - 1] : NaN;
  } catch {
    return NaN;
  }
}

function makeSampleVideo(file: string) {
  execFileSync(
    ffmpegStatic as string,
    [
      '-y',
      '-f', 'lavfi',
      '-i', 'testsrc=size=320x240:rate=10:duration=6',
      '-f', 'lavfi',
      '-i', 'sine=frequency=440:duration=6',
      '-c:v', 'libx264',
      '-pix_fmt', 'yuv420p',
      '-c:a', 'aac',
      '-shortest',
      file,
    ],
    { stdio: 'ignore' },
  );
}

const PROJECT_BROWSER: Record<string, { name: string; channel: 'chrome' | 'msedge' }> = {
  chrome: { name: 'Chrome', channel: 'chrome' },
  msedge: { name: 'Edge', channel: 'msedge' },
};

/** Jalankan hanya browser yang sesuai project; lewati bila browser tidak bisa dilaunch. */
async function siapkanBrowser(): Promise<{ context: Browser; name: string } | null> {
  const project = test.info().project.name;
  const browser = PROJECT_BROWSER[project];
  if (!browser) {
    test.skip(true, `Project ${project} bukan Chrome/Edge; tes ini dijalankan di project chrome/msedge`);
    return null;
  }
  try {
    return { context: await chromium.launch({ channel: browser.channel }), name: browser.name };
  } catch (e) {
    test.skip(true, `${browser.name}: browser tidak bisa dilaunch (${String((e as Error).message).slice(0, 80)})`);
    return null;
  }
}

async function bukaVideo(page: Page, videoPath: string) {
  await page.goto(`${BASE}/?tab=videotrimmer`, { waitUntil: 'networkidle' });
  await expect(page.locator('h2').filter({ hasText: 'Studio Pemotong Video' }).first()).toBeVisible();
  await page.locator('input[aria-label="Pilih berkas video untuk dipotong"]').setInputFiles(videoPath);
  await page.waitForFunction(() => {
    const v = document.querySelector('video') as HTMLVideoElement | null;
    return v && Number.isFinite(v.duration) && v.duration > 0;
  }, null, { timeout: 15000 });
}

async function isiRentang(page: Page, mulai: string | number, selesai: string | number) {
  await page.getByText('Mulai (detik)', { exact: false }).locator('input').first().fill(String(mulai));
  await page.getByText('Selesai (detik)', { exact: false }).locator('input').first().fill(String(selesai));
}

async function potongDanUnduh(page: Page, outPath: string): Promise<Buffer> {
  await page.getByRole('button', { name: 'Potong video', exact: true }).click();
  const link = page.getByRole('link', { name: /Unduh hasil potongan/ });
  await expect(link).toBeVisible({ timeout: 30000 });
  const downloadPromise = page.waitForEvent('download', { timeout: 30000 });
  await link.first().click();
  const download = await downloadPromise;
  await download.saveAs(outPath);
  return readFileSync(outPath);
}

function cekHasil(bytes: Buffer, name: string, outPath: string, minFrames: number, maxFrames: number) {
  expect([...bytes.subarray(0, 4)], `${name}: magic WebM`).toEqual([0x1a, 0x45, 0xdf, 0xa3]);
  expect(bytes.length, `${name}: ukuran hasil`).toBeGreaterThan(3000);
  const frames = probeFrameCount(outPath);
  console.log(`[${name}] frames=${frames} ukuran=${bytes.length}B`);
  if (!Number.isNaN(frames)) {
    expect(frames, `${name}: frame potongan harus > ${minFrames}`).toBeGreaterThan(minFrames);
    expect(frames, `${name}: frame potongan harus < ${maxFrames}`).toBeLessThan(maxFrames);
  }
}

test('potong beberapa detik dan unduh WebM di browser ini', async () => {
  test.setTimeout(90_000);
  const siap = await siapkanBrowser();
  if (!siap) return;
  const { context, name } = siap;

  const dir = mkdtempSync(path.join(tmpdir(), 'superai-trim-'));
  const videoPath = path.join(dir, 'sample.mp4');
  const outPath = path.join(dir, 'out.webm');
  try {
    makeSampleVideo(videoPath);
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await bukaVideo(page, videoPath);

    // Potong 1 detik sampai 4 detik (harus keluar sekitar 3 detik).
    await isiRentang(page, 1, 4);
    const bytes = await potongDanUnduh(page, outPath);
    await expect(page.getByText(/Potongan 1–4\.0 detik siap diunduh/).first()).toBeVisible();

    cekHasil(bytes, name, outPath, 10, 80);
    expect(errors, `${name}: tidak ada error halaman`).toEqual([]);
    console.log(`[${name}] project=${test.info().project.name} ukuran=${bytes.length}B`);
  } finally {
    await context.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('potong mulai detik 0 sampai 2', async () => {
  test.setTimeout(90_000);
  const siap = await siapkanBrowser();
  if (!siap) return;
  const { context, name } = siap;

  const dir = mkdtempSync(path.join(tmpdir(), 'superai-trim-'));
  const videoPath = path.join(dir, 'sample.mp4');
  const outPath = path.join(dir, 'dari-nol.webm');
  try {
    makeSampleVideo(videoPath);
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await bukaVideo(page, videoPath);

    // Mulai tepat di detik 0.
    await isiRentang(page, 0, 2);
    const bytes = await potongDanUnduh(page, outPath);
    await expect(page.getByText(/Potongan 0–2\.0 detik siap diunduh/).first()).toBeVisible();

    cekHasil(bytes, name, outPath, 3, 50);
    expect(errors, `${name}: tidak ada error halaman`).toEqual([]);
    console.log(`[${name}] dari 0 ukuran=${bytes.length}B`);
  } finally {
    await context.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('potong sampai akhir video persis', async () => {
  test.setTimeout(90_000);
  const siap = await siapkanBrowser();
  if (!siap) return;
  const { context, name } = siap;

  const dir = mkdtempSync(path.join(tmpdir(), 'superai-trim-'));
  const videoPath = path.join(dir, 'sample.mp4');
  const outPath = path.join(dir, 'sampai-akhir.webm');
  try {
    makeSampleVideo(videoPath);
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await bukaVideo(page, videoPath);

    const durasi = await page.locator('video').first().evaluate((el) => (el as HTMLVideoElement).duration);
    // Waktu selesai diisi sama dengan durasi video (6 detik).
    await isiRentang(page, 2, durasi);
    const bytes = await potongDanUnduh(page, outPath);
    await expect(page.getByText(new RegExp(`Potongan 2–${durasi.toFixed(1)} detik siap diunduh`)).first()).toBeVisible();

    cekHasil(bytes, name, outPath, 10, 80);
    expect(errors, `${name}: tidak ada error halaman`).toEqual([]);
    console.log(`[${name}] sampai akhir durasi=${durasi} ukuran=${bytes.length}B`);
  } finally {
    await context.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('rentang tidak sah (selesai sama dengan atau lebih kecil dari mulai) ditolak', async () => {
  test.setTimeout(90_000);
  const siap = await siapkanBrowser();
  if (!siap) return;
  const { context, name } = siap;

  const dir = mkdtempSync(path.join(tmpdir(), 'superai-trim-'));
  const videoPath = path.join(dir, 'sample.mp4');
  try {
    makeSampleVideo(videoPath);
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await bukaVideo(page, videoPath);

    const pesan = page.getByText('Rentang tidak sah: waktu selesai harus lebih besar dari waktu mulai.');
    const tombol = page.getByRole('button', { name: 'Potong video', exact: true });
    const unduh = page.getByRole('link', { name: /Unduh hasil potongan/ });

    // Selesai sama dengan mulai.
    await isiRentang(page, 4, 4);
    await tombol.click();
    await expect(pesan).toBeVisible();
    await expect(unduh).toHaveCount(0);

    // Selesai lebih kecil dari mulai.
    await isiRentang(page, 4, 2);
    await tombol.click();
    await expect(pesan).toBeVisible();
    await expect(unduh).toHaveCount(0);
    await expect(page.getByText(/Potongan .* siap diunduh/)).toHaveCount(0);

    expect(errors, `${name}: tidak ada error halaman`).toEqual([]);
    console.log(`[${name}] rentang tidak sah ditolak`);
  } finally {
    await context.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
