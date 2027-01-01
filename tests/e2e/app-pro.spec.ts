import { test, expect } from '@playwright/test';

const BASE = process.env.SUPERAI_URL ?? 'http://127.0.0.1:54499';

test('Studio Aplikasi Pro: template siap pakai ala Claude dan Emergen bisa dipratinjau', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(`${BASE}/?tab=apppro`, { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { name: 'Studio Aplikasi Pro' })).toBeVisible();

  // Ide cepat untuk aplikasi ala marketplace, chat AI, dan platform AI.
  await expect(page.getByRole('button', { name: /Marketplace ala BukaLapak/ }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: /Chat AI ala Claude/ }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: /Platform AI ala Emergen\.sh/ }).first()).toBeVisible();

  // Template AI Chat ala Claude: pratinjau berjalan dan halaman chat tampil.
  await page.getByRole('button', { name: /AI Chat ala Claude/ }).filter({ hasText: 'contoh lengkap' }).click();
  const frame = page.frameLocator('iframe[title^="Pratinjau AI Chat ala Claude"]');
  await expect(frame.getByRole('heading', { name: 'Halo, ada yang bisa saya bantu?' })).toBeVisible();

  // Template Platform AI ala Emergen: pratinjau berjalan dan form ide tampil.
  await page.getByRole('button', { name: /Platform AI ala Emergen/ }).filter({ hasText: 'contoh lengkap' }).click();
  const frameEmergen = page.frameLocator('iframe[title^="Pratinjau Platform AI ala Emergen"]');
  await expect(frameEmergen.getByRole('heading', { name: 'Emergen' })).toBeVisible();
  await expect(frameEmergen.getByRole('button', { name: 'Buat aplikasi' })).toBeVisible();

  expect(errors).toEqual([]);
});

test('Studio Aplikasi Pro: template AI Chat ala Claude menyimpan pesan dan percakapan setelah muat ulang', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 1600, height: 900 });

  const PESAN = 'Halo dari pesan uji Claude';
  await page.goto(`${BASE}/?tab=apppro`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: /AI Chat ala Claude/ }).filter({ hasText: 'contoh lengkap' }).click();

  const frame = page.frameLocator('iframe[title^="Pratinjau AI Chat ala Claude"]');
  await expect(frame.getByRole('heading', { name: 'Halo, ada yang bisa saya bantu?' })).toBeVisible();

  // Tulis pesan: gelembung pengguna dan balasan lokal muncul.
  await frame.getByLabel('Tulis pesan').fill(PESAN);
  await frame.getByRole('button', { name: 'Kirim' }).click();
  await expect(frame.locator('.bubble.user')).toContainText(PESAN);
  await expect(frame.locator('.bubble.bot')).toContainText('Halo! Ada yang bisa saya bantu hari ini?');

  // Buat percakapan baru; daftar percakapan bertambah.
  await frame.getByRole('button', { name: /Percakapan Baru/ }).click();
  await expect(frame.locator('.chat-item')).toHaveCount(2);
  await expect(frame.getByRole('heading', { name: 'Halo, ada yang bisa saya bantu?' })).toBeVisible();
  await frame.locator('.chat-item').filter({ hasText: PESAN }).click();
  await expect(frame.locator('.bubble.user')).toContainText(PESAN);

  // Muat ulang halaman utama: proyek dan isi percakapan tetap tersimpan.
  await page.reload({ waitUntil: 'networkidle' });
  const frameReload = page.frameLocator('iframe[title^="Pratinjau AI Chat ala Claude"]');
  await expect(frameReload.getByRole('button', { name: /Percakapan Baru/ })).toBeVisible({ timeout: 15000 });
  await expect(frameReload.locator('.chat-item')).toHaveCount(2);
  const item = frameReload.locator('.chat-item').filter({ hasText: PESAN });
  await expect(item).toBeVisible();
  await item.click();
  await expect(frameReload.locator('.bubble.user')).toContainText(PESAN);
  await expect(frameReload.locator('.bubble.bot')).toContainText('Halo! Ada yang bisa saya bantu hari ini?');

  expect(errors).toEqual([]);
});

test('Studio Aplikasi Pro: template Platform AI ala Emergen menyimpan proyek setelah muat ulang', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 1600, height: 900 });

  const IDE = 'Toko online kopi susu';
  await page.goto(`${BASE}/?tab=apppro`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: /Platform AI ala Emergen/ }).filter({ hasText: 'contoh lengkap' }).click();

  const frame = page.frameLocator('iframe[title^="Pratinjau Platform AI ala Emergen"]');
  await expect(frame.getByRole('heading', { name: 'Emergen' })).toBeVisible();

  // Buat proyek dari ide dan pilih jenis aplikasi.
  await frame.getByLabel('Ide aplikasi').fill(IDE);
  await frame.locator('#jenis').selectOption('Toko Online');
  await frame.getByRole('button', { name: 'Buat aplikasi' }).click();
  await expect(frame.getByRole('dialog', { name: 'Pratinjau aplikasi' })).toBeVisible();
  await frame.getByRole('button', { name: 'Tutup' }).click();
  await expect(frame.locator('.proyek')).toHaveCount(1);
  await expect(frame.locator('.proyek h3')).toHaveText(IDE);
  await expect(frame.locator('.proyek .badge')).toHaveText('Toko Online');
  await expect(frame.locator('#kosong')).toBeHidden();

  // Muat ulang halaman utama: proyek tetap tersimpan dan pratinjau masih bisa dibuka.
  await page.reload({ waitUntil: 'networkidle' });
  const frameReload = page.frameLocator('iframe[title^="Pratinjau Platform AI ala Emergen"]');
  await expect(frameReload.locator('.proyek h3')).toHaveText(IDE, { timeout: 15000 });
  await expect(frameReload.locator('.proyek .badge')).toHaveText('Toko Online');
  await expect(frameReload.locator('#kosong')).toBeHidden();
  await frameReload.getByRole('button', { name: 'Buka pratinjau' }).click();
  await expect(frameReload.getByRole('dialog', { name: 'Pratinjau aplikasi' })).toBeVisible();

  expect(errors).toEqual([]);
});

test('Studio Aplikasi Pro: template Marketplace Siap Pakai menyimpan keranjang, kupon, dan data checkout setelah muat ulang', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.setViewportSize({ width: 1600, height: 900 });

  await page.goto(`${BASE}/?tab=apppro`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: /Marketplace Siap Pakai/ }).filter({ hasText: 'contoh lengkap' }).click();

  const frame = page.frameLocator('iframe[title^="Pratinjau Marketplace Siap Pakai"]');
  const tambah = frame.getByRole('button', { name: 'Tambah Kopi Susu Gula Aren 1L ke keranjang' });
  await expect(tambah).toBeVisible();

  // Tambah produk ke keranjang.
  await tambah.click();
  await expect(frame.locator('#jumlah-keranjang')).toHaveText('1');
  await expect(frame.locator('#tabel-keranjang tbody tr')).toHaveCount(1);
  await expect(frame.locator('#tabel-keranjang tbody tr')).toContainText('Kopi Susu Gula Aren 1L');
  await expect(frame.locator('#subtotal')).toHaveText('Rp68.000');

  // Terapkan kupon HEMAT10 dan pilih pengiriman Kilat.
  await frame.getByLabel('Kupon').fill('HEMAT10');
  await expect(frame.locator('#pesan-kupon')).toContainText('Kupon HEMAT10 aktif: potongan 10%.');
  await expect(frame.locator('#diskon')).toHaveText('−Rp6.800');
  await frame.getByLabel('Pengiriman').selectOption('25000');
  await expect(frame.locator('#ongkir-tampil')).toHaveText('Rp25.000');
  await expect(frame.locator('#total')).toHaveText('Rp86.200');

  // Isi data penerima di checkout.
  await frame.getByLabel('Nama penerima').fill('Budi Santoso');
  await frame.getByLabel('Nomor HP').fill('081234567890');
  await frame.getByLabel('Alamat lengkap').fill('Jl. Merdeka No. 1, Bandung');

  // Muat ulang halaman utama: keranjang, kupon, ongkir, total, dan data checkout tetap tersimpan.
  await page.reload({ waitUntil: 'networkidle' });
  const frameReload = page.frameLocator('iframe[title^="Pratinjau Marketplace Siap Pakai"]');
  await expect(frameReload.locator('#jumlah-keranjang')).toHaveText('1', { timeout: 15000 });
  await expect(frameReload.locator('#tabel-keranjang tbody tr')).toHaveCount(1);
  await expect(frameReload.locator('#tabel-keranjang tbody tr')).toContainText('Kopi Susu Gula Aren 1L');
  await expect(frameReload.locator('#subtotal')).toHaveText('Rp68.000');
  await expect(frameReload.getByLabel('Kupon')).toHaveValue('HEMAT10');
  await expect(frameReload.locator('#pesan-kupon')).toContainText('Kupon HEMAT10 aktif: potongan 10%.');
  await expect(frameReload.locator('#diskon')).toHaveText('−Rp6.800');
  await expect(frameReload.getByLabel('Pengiriman')).toHaveValue('25000');
  await expect(frameReload.locator('#ongkir-tampil')).toHaveText('Rp25.000');
  await expect(frameReload.locator('#total')).toHaveText('Rp86.200');
  await expect(frameReload.getByLabel('Nama penerima')).toHaveValue('Budi Santoso');
  await expect(frameReload.getByLabel('Nomor HP')).toHaveValue('081234567890');
  await expect(frameReload.getByLabel('Alamat lengkap')).toHaveValue('Jl. Merdeka No. 1, Bandung');

  expect(errors).toEqual([]);
});

test('Studio Aplikasi Pro: kontrak dibuat sebelum HTML lalu uji otomatis mencocokkannya', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  const spec = JSON.stringify({
    title: 'Uji Kontrak',
    summary: 'Aplikasi uji kontrak dengan formulir daftar nama.',
    checks: [
      { type: 'element', value: 'main', label: 'Halaman punya landmark main' },
      { type: 'text', value: 'Uji Kontrak', label: 'Judul Uji Kontrak tampil' },
      { type: 'element', value: '#tidak-ada', label: 'Elemen wajib #tidak-ada ada' },
    ],
  });
  const html = [
    '<!doctype html>',
    '<html lang="id"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<title>Uji Kontrak</title></head><body><main>',
    '<h1>Uji Kontrak</h1>',
    '<form id="form"><label for="nama">Nama</label><input id="nama" name="nama"><button type="submit">Tambah</button></form>',
    '<ul id="daftar" aria-live="polite"></ul>',
    '<script>(function(){var d=[];try{d=JSON.parse(localStorage.getItem("uji-kontrak")||"[]")}catch(e){}var list=document.getElementById("daftar");function render(){list.innerHTML=d.map(function(x){return "<li>"+x+"</li>"}).join("")}render();document.getElementById("form").addEventListener("submit",function(ev){ev.preventDefault();var v=document.getElementById("nama").value.trim();if(!v)return;d.push(v);localStorage.setItem("uji-kontrak",JSON.stringify(d));render();document.getElementById("nama").value="";});})();</script>',
    '</main></body></html>',
  ].join('');
  const htmlFixed = [
    '<!doctype html>',
    '<html lang="id"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<title>Uji Kontrak</title></head><body><main>',
    '<h1>Uji Kontrak</h1>',
    '<div id="tidak-ada"></div>',
    '<form id="form"><label for="nama">Nama</label><input id="nama" name="nama"><button type="submit">Tambah</button></form>',
    '<ul id="daftar" aria-live="polite"></ul>',
    '<script>(function(){var d=[];try{d=JSON.parse(localStorage.getItem("uji-kontrak")||"[]")}catch(e){}var list=document.getElementById("daftar");function render(){list.innerHTML=d.map(function(x){return "<li>"+x+"</li>"}).join("")}render();document.getElementById("form").addEventListener("submit",function(ev){ev.preventDefault();var v=document.getElementById("nama").value.trim();if(!v)return;d.push(v);localStorage.setItem("uji-kontrak",JSON.stringify(d));render();document.getElementById("nama").value="";});})();</script>',
    '</main></body></html>',
  ].join('');
  const sse = (text: string) =>
    ['event: delta', `data: ${JSON.stringify({ text })}`, '', 'event: done', `data: ${JSON.stringify({ chars: text.length })}`, '', ''].join('\n');

  const bodies: string[] = [];
  let contractVisibleBeforeHtml = false;
  await page.route('**/api/chat', async (route) => {
    const body = route.request().postData() ?? '';
    bodies.push(body);
    if (body.includes('@@KONTRAK_SPEC')) {
      await route.fulfill({ status: 200, contentType: 'text/event-stream; charset=utf-8', body: sse(`\`\`\`json\n${spec}\n\`\`\``) });
      return;
    }
    if (body.includes('GAGAL pada uji otomatis')) {
      await route.fulfill({ status: 200, contentType: 'text/event-stream; charset=utf-8', body: sse(`\`\`\`html\n${htmlFixed}\n\`\`\``) });
      return;
    }
    // Permintaan HTML baru boleh dilayani setelah kontrak terlihat di layar.
    try {
      await page.getByTestId('app-contract').waitFor({ state: 'visible', timeout: 5000 });
      contractVisibleBeforeHtml = true;
    } catch {
      contractVisibleBeforeHtml = false;
    }
    await route.fulfill({ status: 200, contentType: 'text/event-stream; charset=utf-8', body: sse(`\`\`\`html\n${html}\n\`\`\``) });
  });

  await page.goto(`${BASE}/?tab=apppro`, { waitUntil: 'networkidle' });
  await page.locator('textarea[placeholder*="marketplace"]').fill('Aplikasi daftar nama sederhana dengan formulir dan pencarian');
  await page.getByRole('button', { name: 'Bangun aplikasi', exact: true }).click();

  // Kontrak tampil lebih dulu, berisi kriteria penerimaan sebelum ada HTML.
  await expect(page.getByTestId('app-contract')).toBeVisible();
  await expect(page.getByTestId('app-contract')).toContainText('Uji Kontrak');
  await expect(page.getByTestId('app-contract-check')).toHaveCount(3);
  expect(contractVisibleBeforeHtml).toBe(true);

  // HTML pertama jadi dan pratinjau berjalan.
  const frame = page.frameLocator('iframe[title^="Pratinjau"]');
  await expect(frame.getByRole('heading', { name: 'Uji Kontrak' })).toBeVisible({ timeout: 15000 });

  // Uji otomatis pertama gagal pada #tidak-ada, lalu perbaikan otomatis memperbaikinya.
  await page.getByTestId('app-view-qa').click();
  await expect(page.getByTestId('app-contract-check').nth(0)).toHaveAttribute('data-ok', 'true', { timeout: 90000 });
  await expect(page.getByTestId('app-contract-check').nth(1)).toHaveAttribute('data-ok', 'true');
  await expect(page.getByTestId('app-contract-check').nth(2)).toHaveAttribute('data-ok', 'true');

  // Urutan panggilan AI: kontrak dulu, HTML buruk, lalu perbaikan kontrak.
  expect(bodies.length).toBe(3);
  expect(bodies[0]).toContain('@@KONTRAK_SPEC');
  expect(bodies[1]).toContain('KONTRAK APLIKASI');
  expect(bodies[1]).toContain('Elemen wajib #tidak-ada ada');
  expect(bodies[2]).toContain('GAGAL pada uji otomatis');

  expect(errors).toEqual([]);
});
