import { test, expect, type Page } from '@playwright/test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const BASE = process.env.SUPERAI_URL ?? 'http://127.0.0.1:54499';
const JAWABAN = 'Jawaban tiruan AI untuk uji side chat.';

/** Cegat /api/chat: catat body permintaan dan balas aliran SSE tiruan tanpa jaringan nyata. */
interface BodyChatTiruan {
  memory: string;
  messages: { role: string; content: string }[];
  attachments: { name?: string; mime?: string; text?: string; dataUrl?: string }[];
}

async function cegatChatTiruan(page: Page): Promise<BodyChatTiruan[]> {
  const bodies: BodyChatTiruan[] = [];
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
    const body = (route.request().postDataJSON() ?? {}) as {
      memory?: unknown;
      messages?: { role: string; content: string }[];
      attachments?: unknown;
    };
    bodies.push({
      memory: typeof body.memory === 'string' ? body.memory : '',
      messages: Array.isArray(body.messages) ? body.messages : [],
      attachments: Array.isArray(body.attachments) ? (body.attachments as BodyChatTiruan['attachments']) : [],
    });
    await route.fulfill({ status: 200, contentType: 'text/event-stream; charset=utf-8', body: sse });
  });
  return bodies;
}

/** Kirim satu pesan di side chat lewat Enter lalu tunggu balasan tiruan ke-n muncul. */
async function kirimSideChat(page: Page, teks: string, ke: number) {
  const panel = page.getByRole('complementary', { name: 'Side chat' });
  const kotak = panel.getByLabel('Pesan side chat');
  await kotak.fill(teks);
  await kotak.press('Enter');
  await expect(panel.getByText(JAWABAN)).toHaveCount(ke, { timeout: 5000 });
}

test('Side chat: buka panel di samping studio lalu tutup lagi', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${BASE}/?tab=surat`, { waitUntil: 'networkidle' });

  const buka = page.getByRole('button', { name: 'Buka side chat' });
  const panel = page.getByRole('complementary', { name: 'Side chat' });
  const pratinjau = panel.locator('p[aria-label="Pratinjau konteks studio"]');
  const main = page.locator('main');

  // Awalnya panel tertutup.
  await expect(buka).toBeVisible();
  await expect(panel).toHaveCount(0);

  // Buka panel.
  await buka.click();
  await expect(panel).toBeVisible();
  await expect(panel.getByText('konteks: Studio Surat Menyurat')).toBeVisible();
  await expect(panel.getByLabel('Pesan side chat')).toBeVisible();
  const sakelar = panel.getByRole('checkbox', { name: 'Lampirkan konteks studio' });
  await expect(sakelar).toBeChecked();
  // Pratinjau singkat menampilkan isi konteks tab aktif (surat).
  await expect(pratinjau).toContainText('Studio aktif: Studio Surat Menyurat');
  expect(await page.evaluate(() => localStorage.getItem('superai.sidechat-open'))).toBe('1');

  // Konteks bisa dimatikan dan pilihannya diingat.
  await sakelar.uncheck();
  await expect(panel.getByText('tidak dilampirkan')).toBeVisible();
  await expect(pratinjau).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('superai.sidechat-context'))).toBe('0');
  await sakelar.check();
  await expect(panel.getByText('konteks: Studio Surat Menyurat')).toBeVisible();
  await expect(pratinjau).toContainText('Studio aktif: Studio Surat Menyurat');
  expect(await page.evaluate(() => localStorage.getItem('superai.sidechat-context'))).toBe('1');

  // Panel tampil di samping studio: kotak panel berada di kanan kotak main, tidak bertumpuk.
  const kotakMain = await main.boundingBox();
  const kotakPanel = await panel.boundingBox();
  expect(kotakMain).not.toBeNull();
  expect(kotakPanel).not.toBeNull();
  expect(kotakPanel!.x).toBeGreaterThanOrEqual(kotakMain!.x + kotakMain!.width - 2);
  expect(kotakPanel!.width).toBeGreaterThanOrEqual(360);
  expect(kotakPanel!.height).toBeGreaterThan(200);
  expect(Math.abs(kotakPanel!.y - kotakMain!.y)).toBeLessThan(4);

  // Tutup lewat tombol tutup di panel.
  await panel.getByRole('button', { name: 'Tutup side chat' }).click();
  await expect(panel).toHaveCount(0);
  await expect(buka).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('superai.sidechat-open'))).toBe('0');

  // Buka lagi lewat tombol navigasi, lalu tutup lagi lewat tombol yang sama.
  const nav = page.getByRole('navigation', { name: 'Navigasi workspace' });
  await buka.click();
  await expect(panel).toBeVisible();
  await nav.getByRole('button', { name: 'Tutup side chat' }).click();
  await expect(panel).toHaveCount(0);
  await expect(buka).toBeVisible();

  expect(errors).toEqual([]);
});

test('Side chat: konteks Studio Catatan ikut terkirim, dan tidak terkirim saat sakelar dimatikan', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const bodies = await cegatChatTiruan(page);

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${BASE}/?tab=notes`, { waitUntil: 'networkidle' });
  // Judul catatan mengikuti baris pertama isi, jadi judul diambil dari heading Markdown.
  await page.getByLabel('Isi catatan').fill('# Notulen Uji Side Chat\n\nRapat memutuskan anggaran 2027 sebesar 50 juta.');

  await page.getByRole('button', { name: 'Buka side chat' }).click();
  const panel = page.getByRole('complementary', { name: 'Side chat' });
  const pratinjau = panel.locator('p[aria-label="Pratinjau konteks studio"]');
  const sakelar = panel.getByRole('checkbox', { name: 'Lampirkan konteks studio' });
  await expect(sakelar).toBeChecked();
  await expect(panel.getByText('konteks: Studio Catatan')).toBeVisible();
  await expect(pratinjau).toContainText('Studio aktif: Studio Catatan');
  await expect(pratinjau).toContainText('Judul catatan: Notulen Uji Side Chat');

  // Sakelar menyala: konteks draf catatan terbaru ikut di memory permintaan.
  await kirimSideChat(page, 'Tolong rangkum catatan ini.', 1);
  expect(bodies).toHaveLength(1);
  expect(bodies[0].messages.some((m) => m.role === 'user' && m.content.includes('Tolong rangkum catatan ini.'))).toBe(true);
  expect(bodies[0].memory).toContain('Studio aktif: Studio Catatan');
  expect(bodies[0].memory).toContain('Judul catatan: Notulen Uji Side Chat');
  expect(bodies[0].memory).toContain('# Notulen Uji Side Chat');
  expect(bodies[0].memory).toContain('Rapat memutuskan anggaran 2027 sebesar 50 juta.');

  // Sakelar dimatikan: pesan tetap terkirim, tetapi konteks studio tidak disertakan.
  await sakelar.uncheck();
  await expect(panel.getByText('tidak dilampirkan')).toBeVisible();
  await expect(pratinjau).toHaveCount(0);
  await kirimSideChat(page, 'Balas tanpa konteks.', 2);
  expect(bodies).toHaveLength(2);
  expect(bodies[1].messages.some((m) => m.role === 'user' && m.content.includes('Balas tanpa konteks.'))).toBe(true);
  expect(bodies[1].memory).not.toContain('Studio aktif');
  expect(bodies[1].memory).not.toContain('Notulen Uji Side Chat');
  expect(bodies[1].memory).not.toContain('Rapat memutuskan anggaran 2027');

  // Nyalakan lagi: pratinjau ikut berubah saat draf disunting, lalu konteks terbaru ikut terkirim.
  await sakelar.check();
  await expect(pratinjau).toContainText('Studio aktif: Studio Catatan');
  await page.getByLabel('Isi catatan').fill('Isi catatan berubah setelah sakelar dinyalakan lagi.');
  await expect(pratinjau).toContainText('Isi catatan berubah setelah sakelar dinyalakan lagi.');
  await kirimSideChat(page, 'Rangkum lagi dong.', 3);
  expect(bodies).toHaveLength(3);
  expect(bodies[2].memory).toContain('Isi catatan berubah setelah sakelar dinyalakan lagi.');

  expect(errors).toEqual([]);
});

test('Side chat: konteks Studio Slide ikut terkirim, dan tidak terkirim saat sakelar dimatikan', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const bodies = await cegatChatTiruan(page);

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${BASE}/?tab=slide`, { waitUntil: 'networkidle' });
  await page.getByLabel('Judul presentasi').fill('Presentasi Uji Side Chat');
  await page.getByLabel('Judul slide').first().fill('Pembukaan Uji');

  await page.getByRole('button', { name: 'Buka side chat' }).click();
  const panel = page.getByRole('complementary', { name: 'Side chat' });
  const pratinjau = panel.locator('p[aria-label="Pratinjau konteks studio"]');
  const sakelar = panel.getByRole('checkbox', { name: 'Lampirkan konteks studio' });
  await expect(sakelar).toBeChecked();
  await expect(panel.getByText('konteks: Studio Slide')).toBeVisible();
  await expect(pratinjau).toContainText('Studio aktif: Studio Slide');
  await expect(pratinjau).toContainText('Judul presentasi: Presentasi Uji Side Chat');

  // Sakelar menyala: draf presentasi terbaru ikut di memory permintaan.
  await kirimSideChat(page, 'Tolong rapikan slide ini.', 1);
  expect(bodies).toHaveLength(1);
  expect(bodies[0].memory).toContain('Studio aktif: Studio Slide');
  expect(bodies[0].memory).toContain('Judul presentasi: Presentasi Uji Side Chat');
  expect(bodies[0].memory).toContain('Slide 1 (Poin Utama): Pembukaan Uji');

  // Sakelar dimatikan: konteks studio tidak disertakan.
  await sakelar.uncheck();
  await expect(panel.getByText('tidak dilampirkan')).toBeVisible();
  await expect(pratinjau).toHaveCount(0);
  await kirimSideChat(page, 'Balas tanpa konteks slide.', 2);
  expect(bodies).toHaveLength(2);
  expect(bodies[1].messages.some((m) => m.role === 'user' && m.content.includes('Balas tanpa konteks slide.'))).toBe(true);
  expect(bodies[1].memory).not.toContain('Studio aktif');
  expect(bodies[1].memory).not.toContain('Presentasi Uji Side Chat');

  expect(errors).toEqual([]);
});

test('Side chat: konteks Dakwah memakai isian terbaru yang langsung diketik', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const bodies = await cegatChatTiruan(page);

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${BASE}/?tab=dakwah`, { waitUntil: 'networkidle' });

  // Isi topik dan audiens tanpa menekan tombol Buat naskah.
  const topik = page.getByPlaceholder('Tulis topik atau ide dakwah...');
  await topik.fill('Sabr dalam ujian hidup');
  await page.getByLabel('Sasaran audiens').fill('mahasiswa rantau');

  await page.getByRole('button', { name: 'Buka side chat' }).click();
  const panel = page.getByRole('complementary', { name: 'Side chat' });
  const pratinjau = panel.locator('p[aria-label="Pratinjau konteks studio"]');
  await expect(panel.getByText('konteks: Studio Naskah Dakwah')).toBeVisible();
  await expect(pratinjau).toContainText('Studio aktif: Studio Naskah Dakwah');
  await expect(pratinjau).toContainText('input: Sabr dalam ujian hidup');

  await kirimSideChat(page, 'Bantu lanjutkan naskah ini.', 1);
  expect(bodies).toHaveLength(1);
  expect(bodies[0].memory).toContain('Studio aktif: Studio Naskah Dakwah');
  expect(bodies[0].memory).toContain('input: Sabr dalam ujian hidup');
  expect(bodies[0].memory).toContain('audience: mahasiswa rantau');

  // Ubah isian saat panel terbuka: pratinjau dan pesan berikutnya memakai isian terbaru.
  await topik.fill('Syukur atas nikmat');
  await page.getByLabel('Sasaran audiens').fill('keluarga muda');
  await expect(pratinjau).toContainText('input: Syukur atas nikmat');
  await expect(pratinjau).toContainText('audience: keluarga muda');
  await kirimSideChat(page, 'Lanjutkan versi baru.', 2);
  expect(bodies).toHaveLength(2);
  expect(bodies[1].memory).toContain('input: Syukur atas nikmat');
  expect(bodies[1].memory).toContain('audience: keluarga muda');
  expect(bodies[1].memory).not.toContain('Sabr dalam ujian hidup');

  expect(errors).toEqual([]);
});

test('Side chat: peringatan konteks mengikuti draf langsung saat simpanan panjang berbeda', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const bodies = await cegatChatTiruan(page);

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${BASE}/?tab=surat`, { waitUntil: 'networkidle' });
  // Simpanan di perangkat dibuat panjang (> 6.000 karakter setelah konteks dibentuk),
  // sedangkan draf langsung di Studio Surat tetap draf awal yang pendek.
  await page.evaluate(() => {
    const panjang = 'S'.repeat(8000);
    localStorage.setItem('superai.surat.v1', JSON.stringify({
      v: 1, id: 'surat-simpanan-uji', template: 'resmi', tone: 'formal',
      namaInstansi: 'Instansi Tersimpan', alamatInstansi: panjang, kontakInstansi: '',
      kopAktif: false, kopGaris: 'ganda', kopLogo: '', ttdLogo: '', nomor: '999', lampiran: '-',
      perihal: 'Perihal Tersimpan', tanggal: '1 Januari 2026', penerima: 'Penerima Tersimpan',
      jabatanPenerima: '', alamatPenerima: '', pembuka: 'Halo', isi: panjang, penutup: 'Selesai',
      namaPengirim: 'Pengirim Tersimpan', jabatanPengirim: '', updatedAt: Date.now(),
    }));
  });

  await page.getByRole('button', { name: 'Buka side chat' }).click();
  const panel = page.getByRole('complementary', { name: 'Side chat' });
  const indikator = panel.locator('[aria-label="Indikator anggaran konteks studio"]');
  const pratinjau = panel.locator('p[aria-label="Pratinjau konteks studio"]');
  await expect(indikator).toContainText(/\/ 6[.,]000 karakter/);
  await expect(indikator.getByText(/Konteks terpotong/)).toHaveCount(0);
  await expect(pratinjau).toContainText('Nama Instansi / Organisasi');
  await expect(pratinjau).not.toContainText('Instansi Tersimpan');

  // Konteks yang dikirim juga dari draf langsung, bukan simpanan panjang tadi.
  await kirimSideChat(page, 'Cek konteks surat ini.', 1);
  expect(bodies).toHaveLength(1);
  expect(bodies[0].memory).toContain('Nama Instansi / Organisasi');
  expect(bodies[0].memory).not.toContain('Instansi Tersimpan');
  expect(bodies[0].memory).not.toContain('S'.repeat(100));
  expect(bodies[0].memory.length).toBeLessThan(6000);

  expect(errors).toEqual([]);
});

test('Side chat: lampiran tetap tampil di riwayat setelah halaman dimuat ulang', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await cegatChatTiruan(page);

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${BASE}/?tab=home`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Buka side chat' }).click();
  const panel = page.getByRole('complementary', { name: 'Side chat' });

  await panel.getByLabel('Pilih berkas lampiran side chat').setInputFiles({
    name: 'catatan.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('Isi berkas catatan yang tidak disimpan.'),
  });
  await expect(panel.getByText('catatan.txt')).toBeVisible();
  await kirimSideChat(page, 'Simpan lampiran ini.', 1);
  await expect(panel.getByText('catatan.txt')).toBeVisible();
  await expect(panel.getByLabel('Hapus lampiran catatan.txt')).toHaveCount(0);

  // Tunggu riwayat tersimpan, lalu pastikan isi berkas tidak ikut tersimpan.
  await expect.poll(async () => page.evaluate(() => Object.values(localStorage).some((v) => v?.includes('catatan.txt')))).toBe(true);
  const tersimpan = await page.evaluate(() => Object.values(localStorage).join('\n'));
  expect(tersimpan).toContain('catatan.txt');
  expect(tersimpan).not.toContain('Isi berkas catatan yang tidak disimpan.');

  // Muat ulang: pesan dan chip lampiran muncul lagi di riwayat.
  await page.reload({ waitUntil: 'networkidle' });
  const panelBaru = page.getByRole('complementary', { name: 'Side chat' });
  await expect(panelBaru).toBeVisible();
  await expect(panelBaru.getByText('Simpan lampiran ini.')).toBeVisible();
  await expect(panelBaru.getByText('catatan.txt')).toBeVisible();
  await expect(panelBaru.getByText(JAWABAN)).toBeVisible();
  await expect(panelBaru.getByLabel('Hapus lampiran catatan.txt')).toHaveCount(0);

  expect(errors).toEqual([]);
});

test('Side chat: lampiran gambar tetap tampil sebagai chip setelah muat ulang tanpa menyimpan data gambarnya', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const bodies = await cegatChatTiruan(page);
  // PNG 1x1 yang sah; awal base64-nya dipakai untuk memastikan isi gambar tidak tersimpan.
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO7Zx2kAAAAASUVORK5CYII=', 'base64');
  const namaGambar = 'foto uji.png';

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${BASE}/?tab=home`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Buka side chat' }).click();
  const panel = page.getByRole('complementary', { name: 'Side chat' });

  // Lampiran gambar tampil sebagai pratinjau sebelum dikirim.
  await panel.getByLabel('Pilih berkas lampiran side chat').setInputFiles({ name: namaGambar, mimeType: 'image/png', buffer: png });
  await expect(panel.locator(`img[alt="${namaGambar}"]`)).toBeVisible();

  // Kirim: dataUrl gambar ikut ke model, tetapi tidak ikut disimpan di perangkat.
  await kirimSideChat(page, 'Simpan gambar ini.', 1);
  expect(bodies).toHaveLength(1);
  const lampiranGambar = bodies[0].attachments.find((a) => a.name === namaGambar);
  expect(lampiranGambar?.dataUrl).toMatch(/^data:image\/png;base64,/);
  await expect(panel.locator(`img[alt="${namaGambar}"]`)).toBeVisible();
  await expect(panel.getByLabel(`Hapus lampiran ${namaGambar}`)).toHaveCount(0);

  await expect.poll(async () => page.evaluate(() => Object.values(localStorage).some((v) => v?.includes('foto uji.png')))).toBe(true);
  const tersimpan = await page.evaluate(() => Object.values(localStorage).join('\n'));
  expect(tersimpan).toContain(namaGambar);
  expect(tersimpan).not.toContain('data:image');
  expect(tersimpan).not.toContain('iVBORw0KGgo');

  // Muat ulang: gambar muncul lagi sebagai chip berisi nama berkas, bukan gambar penuh.
  await page.reload({ waitUntil: 'networkidle' });
  const panelBaru = page.getByRole('complementary', { name: 'Side chat' });
  await expect(panelBaru).toBeVisible();
  await expect(panelBaru.getByText('Simpan gambar ini.')).toBeVisible();
  await expect(panelBaru.getByText(JAWABAN)).toBeVisible();
  await expect(panelBaru.getByTitle(namaGambar)).toBeVisible();
  await expect(panelBaru.getByText(namaGambar)).toBeVisible();
  await expect(panelBaru.locator(`img[alt="${namaGambar}"]`)).toHaveCount(0);
  const tersimpanSetelahMuatUlang = await page.evaluate(() => Object.values(localStorage).join('\n'));
  expect(tersimpanSetelahMuatUlang).not.toContain('data:image');
  expect(tersimpanSetelahMuatUlang).not.toContain('iVBORw0KGgo');

  expect(errors).toEqual([]);
});

test('Side chat: seret berkas dan folder ke panel memakai batas lampiran yang sama', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const bodies = await cegatChatTiruan(page);

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${BASE}/?tab=home`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Buka side chat' }).click();
  const panel = page.getByRole('complementary', { name: 'Side chat' });
  const petunjuk = panel.getByText('Lepaskan berkas atau folder untuk melampirkan.');

  // Seret masuk menampilkan petunjuk di panel.
  await panel.evaluate((el) => {
    const ev = new DragEvent('dragenter', { bubbles: true, cancelable: true });
    Object.defineProperty(ev, 'dataTransfer', { value: { types: ['Files'], items: [], files: [] } });
    el.dispatchEvent(ev);
  });
  await expect(petunjuk).toBeVisible();

  // Lepaskan satu berkas, satu folder berisi dua berkas, dan satu gambar melebihi batas 2,5 MB.
  await panel.evaluate((el) => {
    const fileEntry = (name: string, fullPath: string, isi: string) => ({
      isFile: true,
      isDirectory: false,
      name,
      fullPath,
      file: (resolve: (file: File) => void) => resolve(new File([isi], name, { type: 'text/plain', lastModified: 1000 })),
    });
    const folderEntry = {
      isFile: false,
      isDirectory: true,
      name: 'folder-drop',
      fullPath: '/folder-drop',
      createReader: () => {
        let sudah = false;
        return {
          readEntries: (cb: (entries: unknown[]) => void) => {
            if (sudah) {
              cb([]);
              return;
            }
            sudah = true;
            cb([
              fileEntry('a.txt', '/folder-drop/a.txt', 'Isi folder drop A.'),
              fileEntry('b.txt', '/folder-drop/b.txt', 'Isi folder drop B.'),
            ]);
          },
        };
      },
    };
    const besar = new File([new Uint8Array(2_700_000)], 'raksasa.png', { type: 'image/png', lastModified: 1000 });
    const transfer = {
      types: ['Files'],
      items: [
        { webkitGetAsEntry: () => fileEntry('drop.txt', '/drop.txt', 'Isi berkas drop.') },
        { webkitGetAsEntry: () => folderEntry },
        { webkitGetAsEntry: () => ({ isFile: true, isDirectory: false, name: 'raksasa.png', fullPath: '/raksasa.png', file: (resolve: (file: File) => void) => resolve(besar) }) },
      ],
      files: [],
    };
    const ev = new DragEvent('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(ev, 'dataTransfer', { value: transfer });
    el.dispatchEvent(ev);
  });

  await expect(petunjuk).toHaveCount(0);
  await expect(panel.getByLabel('Hapus lampiran drop.txt')).toBeVisible({ timeout: 5000 });
  await expect(panel.getByLabel('Hapus lampiran folder-drop/a.txt')).toBeVisible();
  await expect(panel.getByLabel('Hapus lampiran folder-drop/b.txt')).toBeVisible();
  // Berkas yang melebihi batas gambar ditolak dengan pesan yang sama seperti unggah biasa.
  await expect(panel.getByLabel('Hapus lampiran raksasa.png')).toHaveCount(0);
  const peringatan = panel.getByText(/Sebagian lampiran dilewati:/);
  await expect(peringatan).toBeVisible();
  await expect(peringatan).toContainText('raksasa.png');
  await expect(peringatan).toContainText('melebihi');

  // Kirim: isi berkas dan folder hasil seret ikut ke model, berkas yang ditolak tidak.
  await kirimSideChat(page, 'Ringkas hasil seret ini.', 1);
  expect(bodies).toHaveLength(1);
  const nama = bodies[0].attachments.map((a) => a.name);
  expect(nama).toEqual(expect.arrayContaining(['drop.txt', 'folder-drop/a.txt', 'folder-drop/b.txt']));
  expect(nama).not.toContain('raksasa.png');
  expect(bodies[0].attachments.find((a) => a.name === 'drop.txt')?.text).toContain('Isi berkas drop.');
  expect(bodies[0].attachments.find((a) => a.name === 'folder-drop/b.txt')?.text).toContain('Isi folder drop B.');

  expect(errors).toEqual([]);
});

test('Side chat: dragleave menyembunyikan petunjuk seret saat berkas diambil dari panel tanpa dijatuhkan', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${BASE}/?tab=home`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Buka side chat' }).click();
  const panel = page.getByRole('complementary', { name: 'Side chat' });
  const petunjuk = panel.getByText('Lepaskan berkas atau folder untuk melampirkan.');

  // Seret masuk dengan berkas menampilkan petunjuk di panel.
  await panel.evaluate((el) => {
    const ev = new DragEvent('dragenter', { bubbles: true, cancelable: true });
    Object.defineProperty(ev, 'dataTransfer', { value: { types: ['Files'], items: [], files: [] } });
    el.dispatchEvent(ev);
  });
  await expect(petunjuk).toBeVisible();

  // Seret keluar dari panel tanpa melepaskan: petunjuk hilang dan tidak ada yang dijatuhkan.
  await panel.evaluate((el) => {
    const ev = new DragEvent('dragleave', { bubbles: true, cancelable: true });
    Object.defineProperty(ev, 'dataTransfer', { value: { types: ['Files'] } });
    el.dispatchEvent(ev);
  });
  await expect(petunjuk).toHaveCount(0);

  // Tidak ada lampiran yang ditambahkan karena drag tanpa drop.
  await expect(panel.getByRole('button', { name: /Hapus lampiran/ })).toHaveCount(0);
  await expect(panel.getByText(/Sebagian lampiran dilewati:/)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('Side chat: lampiran berkas dan folder ikut terkirim ke model', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const bodies = await cegatChatTiruan(page);
  const base = await mkdtemp(path.join(tmpdir(), 'sc-'));
  const folder = path.join(base, 'lap');
  await mkdir(folder);
  await writeFile(path.join(folder, 'a.txt'), 'Isi berkas folder A.');
  await writeFile(path.join(folder, 'b.txt'), 'Isi berkas folder B.');
  try {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${BASE}/?tab=home`, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Buka side chat' }).click();
    const panel = page.getByRole('complementary', { name: 'Side chat' });

    // Unggah satu berkas teks dan satu folder berisi dua berkas.
    await panel.getByLabel('Pilih berkas lampiran side chat').setInputFiles({
      name: 'catatan.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Isi berkas catatan.'),
    });
    await expect(panel.getByText('catatan.txt')).toBeVisible();

    await panel.getByLabel('Pilih folder lampiran side chat').setInputFiles(folder);
    await expect(panel.getByText('lap/a.txt')).toBeVisible();
    await expect(panel.getByText('lap/b.txt')).toBeVisible();

    // Kirim bersama pesan teks; isi lampiran ikut di attachments permintaan.
    await kirimSideChat(page, 'Ringkas lampiran ini.', 1);
    expect(bodies).toHaveLength(1);
    const names = bodies[0].attachments.map((a) => a.name);
    expect(names).toEqual(expect.arrayContaining(['catatan.txt', 'lap/a.txt', 'lap/b.txt']));
    expect(bodies[0].attachments.find((a) => a.name === 'catatan.txt')?.text).toContain('Isi berkas catatan.');
    expect(bodies[0].attachments.find((a) => a.name === 'lap/b.txt')?.text).toContain('Isi berkas folder B.');
    // Daftar lampiran tertunda sudah dikosongkan; chip hanya tersisa di pesan terkirim.
    await expect(panel.getByLabel('Hapus lampiran lap/a.txt')).toHaveCount(0);

    // Kirim lampiran saja tanpa teks: tombol Kirim aktif dan pesan pengganti dipakai.
    await panel.getByLabel('Pilih berkas lampiran side chat').setInputFiles({
      name: 'saja.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Lampiran tanpa teks.'),
    });
    const kirim = panel.getByRole('button', { name: 'Kirim' });
    await expect(kirim).toBeEnabled();
    await kirim.click();
    await expect(panel.getByText(JAWABAN)).toHaveCount(2, { timeout: 5000 });
    expect(bodies).toHaveLength(2);
    expect(bodies[1].messages[bodies[1].messages.length - 1]).toMatchObject({ role: 'user', content: 'Baca dan jawab lampiran berikut.' });
    expect(bodies[1].attachments.find((a) => a.name === 'saja.txt')?.text).toContain('Lampiran tanpa teks.');

    expect(errors).toEqual([]);
  } finally {
    await rm(base, { recursive: true, force: true });
  }
});
