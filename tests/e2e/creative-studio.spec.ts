import { test, expect } from '@playwright/test';

const BASE = process.env.SUPERAI_URL ?? 'http://127.0.0.1:54499';
const BRIEF = 'kopi gula aren hangat';

test('Studio Creative: buat ide dari brief, papan konsep tampil, ganti ke teks, dan variasi lain memberi hasil berbeda', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(`${BASE}/?tab=creative`, { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { name: 'Studio Creative' })).toBeVisible();

  // Tombol buat nonaktif selama brief kosong.
  await expect(page.getByRole('button', { name: 'Buat ide kreatif' })).toBeDisabled();

  // Isi brief lalu buat ide kreatif.
  await page.getByLabel('Brief Studio Creative').fill(BRIEF);
  await page.getByRole('button', { name: 'Buat ide kreatif' }).click();

  // Papan konsep tampil dalam bingkai berpasir tanpa allow-same-origin.
  const frame = page.getByTestId('creative-board-frame');
  await expect(frame).toBeVisible();
  await expect(frame).toHaveAttribute('sandbox', /^$/);
  const board = page.frameLocator('[data-testid="creative-board-frame"]');
  await expect(board.getByRole('heading', { level: 1 })).toContainText('Papan Konsep Kreatif');
  await expect(board.getByRole('heading', { name: 'Big Idea' })).toBeVisible();
  await expect(board.getByRole('heading', { name: 'Moodboard' })).toBeVisible();

  // Ganti ke tampilan teks: papan hilang, teks hasil tampil dan bisa disunting.
  await page.getByRole('button', { name: 'Lihat teks' }).click();
  await expect(frame).toHaveCount(0);
  const hasil = page.getByLabel('Hasil Studio Creative');
  await expect(hasil).toBeVisible();
  const hasilAwal = await hasil.inputValue();
  expect(hasilAwal).toContain('Papan Konsep Kreatif');
  expect(hasilAwal).toContain('Kopi gula aren hangat');
  expect(hasilAwal).toContain('## Big Idea');

  // Variasi lain dari brief yang sama memberi hasil yang berbeda.
  await page.getByRole('button', { name: 'Variasi lain' }).click();
  await expect.poll(async () => hasil.inputValue()).not.toBe(hasilAwal);
  const hasilVariasi = await hasil.inputValue();
  expect(hasilVariasi).toContain('Papan Konsep Kreatif');
  expect(hasilVariasi).toContain('Kopi gula aren hangat');
  expect(hasilVariasi).not.toBe(hasilAwal);

  // Kembali ke papan konsep: papan tampil lagi dengan isi variasi baru.
  await page.getByRole('button', { name: 'Lihat papan konsep' }).click();
  await expect(frame).toBeVisible();
  const judulPapan = await board.getByRole('heading', { level: 1 }).textContent();
  expect((judulPapan ?? '').trim()).toBe(hasilVariasi.split('\n')[0].replace(/^#\s+/, '').trim());

  expect(errors).toEqual([]);
});

test('Studio Creative: riwayat menyimpan beberapa variasi, bisa dibandingkan, dan dipulihkan', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(`${BASE}/?tab=creative`, { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { name: 'Studio Creative' })).toBeVisible();
  const brief = page.getByLabel('Brief Studio Creative');
  const items = page.getByTestId('creative-history-item');
  const banding = page.getByTestId('creative-compare');

  // Tiga paket ide: dua variasi dari brief yang sama, satu dari brief lain.
  await brief.fill(BRIEF);
  await page.getByRole('button', { name: 'Buat ide kreatif' }).click();
  await expect(items).toHaveCount(1);
  await page.getByRole('button', { name: 'Variasi lain' }).click();
  await expect(items).toHaveCount(2);
  await brief.fill('aplikasi kasir untuk warung');
  await page.getByRole('button', { name: 'Buat ide kreatif' }).click();
  await expect(items).toHaveCount(3);

  // Riwayat bertahan setelah muat ulang; perbandingan belum terbuka.
  await page.reload({ waitUntil: 'networkidle' });
  await expect(items).toHaveCount(3);
  await expect(banding).toHaveCount(0);

  // Centang dua variasi untuk dibandingkan.
  await items.nth(1).getByRole('checkbox').check();
  await items.nth(2).getByRole('checkbox').check();
  await expect(banding).toBeVisible();
  const kiri = page.getByTestId('compare-kiri');
  const kanan = page.getByTestId('compare-kanan');
  const teksKiri = await kiri.textContent();
  const teksKanan = await kanan.textContent();
  expect(teksKiri).toContain('Papan Konsep Kreatif');
  expect(teksKanan).toContain('Papan Konsep Kreatif');
  expect(teksKiri).not.toBe(teksKanan);
  expect(await kiri.locator('[data-beda="1"]').count()).toBeGreaterThan(0);
  expect(await kanan.locator('[data-beda="1"]').count()).toBeGreaterThan(0);
  await expect(page.getByTestId('compare-ringkasan')).toContainText('baris sama ·');

  // Centang item ketiga mengganti pilihan paling lama: tetap dua yang dibandingkan.
  await items.nth(0).getByRole('checkbox').check();
  await expect(items.nth(1).getByRole('checkbox')).not.toBeChecked();
  await expect(items.nth(2).getByRole('checkbox')).toBeChecked();
  await expect(kiri).toContainText(/kopi gula aren hangat/i);
  await expect(kanan).toContainText(/aplikasi kasir untuk warung/i);

  // Pulihkan paket kanan: brief, papan konsep, dan hasil terakhir ikut berganti.
  await kanan.getByRole('button', { name: 'Pulihkan kanan' }).click();
  await expect(brief).toHaveValue('aplikasi kasir untuk warung');
  await expect(page.getByText(/dipulihkan dari riwayat/)).toBeVisible();
  await expect(page.frameLocator('[data-testid="creative-board-frame"]').getByRole('heading', { level: 1 })).toContainText(
    'aplikasi kasir untuk warung',
  );

  // Tutup perbandingan, lalu hapus satu item riwayat.
  await page.getByRole('button', { name: 'Tutup perbandingan' }).click();
  await expect(banding).toHaveCount(0);
  await items.first().getByRole('button', { name: /^Hapus riwayat / }).click();
  await expect(items).toHaveCount(2);
  await page.reload({ waitUntil: 'networkidle' });
  await expect(items).toHaveCount(2);

  expect(errors).toEqual([]);
});
