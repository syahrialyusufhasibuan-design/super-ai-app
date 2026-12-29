import { test, expect } from '@playwright/test';
import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const FOLDER = ['cdocx', 'Qoder', 'Gameku_Retro_SNES', 'tekken-3-recompiled-2-1'];
const LEWATI = new Set(['node_modules', '.git', '.next']);
const BATAS_BERKAS = 5000;

/** Tab studio per lampiran: id tab, folder hasil ekstrak, dan judul studio. */
const STUDIO = [
  { tab: 'arsipcdocx', folder: 'cdocx', judul: 'Studio cdocx' },
  { tab: 'arsipqoder', folder: 'Qoder', judul: 'Studio Qoder' },
  { tab: 'arsipgameku', folder: 'Gameku_Retro_SNES', judul: 'Studio Gameku Retro SNES' },
  { tab: 'arsiptekken', folder: 'tekken-3-recompiled-2-1', judul: 'Studio Tekken 3 Recompiled' },
];

interface BerkasArsip {
  path: string;
  size: number;
}

interface HasilArsip {
  id: string;
  folder: string;
  ada: boolean;
  totalBerkas: number;
  totalByte: number;
  berkas: BerkasArsip[];
}

/** Hitung berkas seperti rute API: lewati node_modules/.git/.next, batas 5000 berkas. */
function hitungBerkas(dir: string, prefix = '', hasil: BerkasArsip[] = []): BerkasArsip[] {
  if (hasil.length >= BATAS_BERKAS) return hasil;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (hasil.length >= BATAS_BERKAS) break;
    if (LEWATI.has(entry.name)) continue;
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) hitungBerkas(full, rel, hasil);
    else if (entry.isFile()) hasil.push({ path: rel, size: statSync(full).size });
  }
  return hasil;
}

test('API arsip lampiran: empat folder dengan jumlah berkas yang benar', async ({ request }) => {
  const res = await request.get('/api/arsip-lampiran');
  expect(res.status()).toBe(200);
  const data = (await res.json()) as { arsip: HasilArsip[] };

  expect(data.arsip.map((a) => a.id)).toEqual(FOLDER);

  for (const item of data.arsip) {
    const harapan = hitungBerkas(path.join(ROOT, item.id));
    expect(item.ada, `folder ${item.id} harus ada`).toBe(true);
    expect(item.totalBerkas, `jumlah berkas ${item.id}`).toBe(harapan.length);
    expect(item.berkas.length, `panjang daftar berkas ${item.id}`).toBe(harapan.length);
    expect(item.totalByte, `total ukuran ${item.id}`).toBe(harapan.reduce((n, f) => n + f.size, 0));
    const paths = item.berkas.map((f) => f.path);
    expect(paths.join('\n')).toBe(harapan.map((f) => f.path).sort((a, b) => a.localeCompare(b)).join('\n'));
    expect(paths.some((p) => p.startsWith('node_modules/')), `node_modules tidak boleh ikut di ${item.id}`).toBe(false);
  }

  // Filter ?id= hanya mengembalikan satu folder.
  const satu = await request.get('/api/arsip-lampiran?id=cdocx');
  expect(satu.status()).toBe(200);
  const dataSatu = (await satu.json()) as { arsip: HasilArsip[] };
  expect(dataSatu.arsip.map((a) => a.id)).toEqual(['cdocx']);
  expect((await request.get('/api/arsip-lampiran?id=tidak-ada')).status()).toBe(400);
});

test('API game arsip: hanya folder game, halaman dan aset termuat', async ({ request }) => {
  const gameku = await request.get('/api/arsip-game/Gameku_Retro_SNES/index.html');
  expect(gameku.status()).toBe(200);
  expect(gameku.headers()['content-type']).toContain('text/html');
  expect(await gameku.text()).toContain('GAPAI BINTANG');

  const tekken = await request.get('/api/arsip-game/tekken-3-recompiled-2-1/universal-fighter/index.html');
  expect(tekken.status()).toBe(200);
  expect(tekken.headers()['content-type']).toContain('text/html');
  expect(await tekken.text()).toContain('ARENA');

  const css = await request.get('/api/arsip-game/tekken-3-recompiled-2-1/universal-fighter/style.css');
  expect(css.status()).toBe(200);
  expect(css.headers()['content-type']).toContain('text/css');

  const js = await request.get('/api/arsip-game/tekken-3-recompiled-2-1/universal-fighter/js/core.js');
  expect(js.status()).toBe(200);
  expect(js.headers()['content-type']).toContain('javascript');

  // Folder non-game, traversal, dan path absolut ditolak.
  expect((await request.get('/api/arsip-game/Qoder/index.html')).status()).toBe(400);
  expect((await request.get('/api/arsip-game/Gameku_Retro_SNES/%2e%2e/package.json')).status()).toBe(400);
  expect((await request.get('/api/arsip-game/Gameku_Retro_SNES/..%5cpackage.json')).status()).toBe(400);
  expect((await request.get('/api/arsip-game/Gameku_Retro_SNES')).status()).toBe(404);
});

const GAME_TAB = [
  { tab: 'arsipgameku', folder: 'Gameku_Retro_SNES', path: 'index.html', siap: '#btnPlay' },
  { tab: 'arsiptekken', folder: 'tekken-3-recompiled-2-1', path: 'universal-fighter/index.html', siap: '#scr-title' },
];

for (const game of GAME_TAB) {
  test(`Pratinjau game ${game.folder}: halaman game termuat di bingkai pasir`, async ({ page }) => {
    await page.goto(`/?tab=${game.tab}`, { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Mainkan game' }).click();

    const frame = page.locator('[data-testid="game-frame"]');
    await expect(frame).toBeVisible();
    const sandbox = (await frame.getAttribute('sandbox')) ?? '';
    expect(sandbox).toContain('allow-scripts');
    expect(sandbox).not.toContain('allow-same-origin');
    expect(await frame.getAttribute('src')).toContain(`/api/arsip-game/${game.folder}/${game.path}`);

    const isi = page.frameLocator('[data-testid="game-frame"]').locator(game.siap);
    await expect(isi.first()).toBeVisible({ timeout: 15000 });

    await page.getByRole('button', { name: 'Tutup pratinjau game' }).click();
    await expect(frame).toHaveCount(0);
  });
}

test('API dokumen arsip: PDF, Word, dan Excel dari Qoder dapat dipratinjau', async ({ request }) => {
  const daftar = (await (await request.get('/api/arsip-lampiran?id=Qoder')).json()) as { arsip: HasilArsip[] };
  const berkas = daftar.arsip[0].berkas;
  const pdf = berkas.find((f) => f.path.toLowerCase().endsWith('.pdf'));
  const docx = berkas.find((f) => f.path.toLowerCase().endsWith('.docx'));
  const xlsx = berkas.find((f) => f.path.toLowerCase().endsWith('.xlsx'));
  expect(pdf, 'Qoder punya PDF').toBeTruthy();
  expect(docx, 'Qoder punya DOCX').toBeTruthy();
  expect(xlsx, 'Qoder punya XLSX').toBeTruthy();

  const resPdf = await request.get(`/api/arsip-lampiran/berkas?folder=Qoder&path=${encodeURIComponent(pdf!.path)}`);
  expect(resPdf.status()).toBe(200);
  expect(resPdf.headers()['content-type']).toContain('application/pdf');

  const resDocx = await request.get(`/api/arsip-lampiran/dokumen?folder=Qoder&path=${encodeURIComponent(docx!.path)}`);
  expect(resDocx.status()).toBe(200);
  const dataDocx = (await resDocx.json()) as { dokumen: { jenis: string; blok: { tipe: string; teks?: string; baris?: string[][] }[] } };
  expect(dataDocx.dokumen.jenis).toBe('docx');
  expect(dataDocx.dokumen.blok.length).toBeGreaterThan(0);
  const teksDocx = JSON.stringify(dataDocx.dokumen);
  expect(teksDocx.length).toBeGreaterThan(50);

  const resXlsx = await request.get(`/api/arsip-lampiran/dokumen?folder=Qoder&path=${encodeURIComponent(xlsx!.path)}`);
  expect(resXlsx.status()).toBe(200);
  const dataXlsx = (await resXlsx.json()) as { dokumen: { jenis: string; lembar: { nama: string; baris: string[][] }[] } };
  expect(dataXlsx.dokumen.jenis).toBe('xlsx');
  expect(dataXlsx.dokumen.lembar.length).toBeGreaterThan(0);
  expect(dataXlsx.dokumen.lembar[0].baris.length).toBeGreaterThan(0);
  expect(dataXlsx.dokumen.lembar[0].baris.some((b) => b.some((sel) => sel.trim() !== ''))).toBe(true);

  // Jalur tidak sah dan jenis lain ditolak.
  expect((await request.get('/api/arsip-lampiran/dokumen?folder=Qoder&path=..%2Fpackage.json')).status()).toBe(400);
  expect((await request.get('/api/arsip-lampiran/dokumen?folder=Qoder&path=index.html')).status()).toBe(415);
  expect((await request.get('/api/arsip-lampiran/dokumen?folder=tidak-ada&path=a.docx')).status()).toBe(400);
  expect((await request.get(`/api/arsip-lampiran/dokumen?folder=Qoder&path=${encodeURIComponent('tidak-ada.docx')}`)).status()).toBe(404);
});

test('Tab Studio Qoder: pratinjau PDF, Word, dan Excel tampil', async ({ page, request }) => {
  const daftar = (await (await request.get('/api/arsip-lampiran?id=Qoder')).json()) as { arsip: HasilArsip[] };
  const berkas = daftar.arsip[0].berkas;
  const pdf = berkas.find((f) => f.path.toLowerCase().endsWith('.pdf'))!;
  const docx = berkas.find((f) => f.path.toLowerCase().endsWith('.docx'))!;
  const xlsx = berkas.find((f) => f.path.toLowerCase().endsWith('.xlsx'))!;

  await page.goto('/?tab=arsipqoder', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText(`${berkas.length} berkas tampil`)).toBeVisible();
  const cari = page.getByPlaceholder('Cari nama berkas…');

  // PDF: bingkai PDF memuat rute berkas berjenis application/pdf.
  await cari.fill(pdf.path);
  await page.getByRole('button', { name: `Pratinjau ${pdf.path}` }).click();
  const dialogPdf = page.getByRole('dialog', { name: `Pratinjau ${pdf.path}` });
  await expect(dialogPdf).toBeVisible();
  const framePdf = dialogPdf.locator('iframe[data-testid="pdf-frame"]');
  await expect(framePdf).toHaveAttribute('src', new RegExp(encodeURIComponent(pdf.path).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  const resPdf = await request.get(`/api/arsip-lampiran/berkas?folder=Qoder&path=${encodeURIComponent(pdf.path)}`);
  expect(resPdf.headers()['content-type']).toContain('application/pdf');
  await dialogPdf.getByRole('button', { name: 'Tutup pratinjau' }).click();
  await expect(dialogPdf).toHaveCount(0);

  // Word: isi dokumen tampil sebagai blok teks/tabel.
  await cari.fill(docx.path);
  await page.getByRole('button', { name: `Pratinjau ${docx.path}` }).click();
  const dialogDocx = page.getByRole('dialog', { name: `Pratinjau ${docx.path}` });
  await expect(dialogDocx.getByTestId('docx-preview')).toBeVisible();
  await expect(dialogDocx.getByTestId('docx-preview')).not.toBeEmpty();
  await expect(dialogDocx.getByTestId('docx-preview')).toContainText(/[A-Za-z0-9]{3,}/);
  await dialogDocx.getByRole('button', { name: 'Tutup pratinjau' }).click();
  await expect(dialogDocx).toHaveCount(0);

  // Excel: tabel lembar tampil.
  await cari.fill(xlsx.path);
  await page.getByRole('button', { name: `Pratinjau ${xlsx.path}` }).click();
  const dialogXlsx = page.getByRole('dialog', { name: `Pratinjau ${xlsx.path}` });
  await expect(dialogXlsx.getByTestId('xlsx-preview')).toBeVisible();
  await expect(dialogXlsx.getByTestId('xlsx-preview').locator('table')).toBeVisible();
  await expect(dialogXlsx.getByTestId('xlsx-preview').locator('td').filter({ hasText: /./ }).first()).toBeVisible();
  await dialogXlsx.getByRole('button', { name: 'Tutup pratinjau' }).click();
  await expect(dialogXlsx).toHaveCount(0);
});

const EKSTENSI_GAMBAR = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'ico', 'avif']);
const EKSTENSI_KODE = new Set([
  'js', 'mjs', 'cjs', 'jsx', 'ts', 'tsx', 'py', 'c', 'h', 'cpp', 'hpp', 'java', 'go', 'rs', 'rb', 'php', 'sql',
  'sh', 'bat', 'ps1', 's', 'asm',
]);
const EKSTENSI_DOKUMEN = new Set(['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'odt', 'ods', 'odp', 'rtf']);
const EKSTENSI_TEKS = new Set([
  'txt', 'md', 'markdown', 'csv', 'log', 'json', 'xml', 'yml', 'yaml', 'toml', 'ini', 'cfg', 'conf', 'html', 'htm', 'css', 'scss',
]);

type Kategori = 'teks' | 'kode' | 'gambar' | 'dokumen' | 'lainnya';

/** Kategori jenis berkas, sama seperti di ArsipLampiranStudio. */
function kategoriBerkas(p: string): Kategori {
  const garis = p.lastIndexOf('/');
  const titik = p.lastIndexOf('.');
  const ext = titik > garis ? p.slice(titik + 1).toLowerCase() : '';
  if (EKSTENSI_GAMBAR.has(ext)) return 'gambar';
  if (EKSTENSI_DOKUMEN.has(ext)) return 'dokumen';
  if (EKSTENSI_KODE.has(ext)) return 'kode';
  if (EKSTENSI_TEKS.has(ext)) return 'teks';
  return 'lainnya';
}

/** Semua folder (termasuk subfolder) dari daftar path berkas. */
function daftarFolder(berkas: BerkasArsip[]): string[] {
  const set = new Set<string>();
  for (const f of berkas) {
    const bagian = f.path.split('/');
    for (let i = 1; i < bagian.length; i++) set.add(bagian.slice(0, i).join('/'));
  }
  return [...set].sort((a, b) => a.localeCompare(b));
}

for (const studio of STUDIO) {
  test(`Tab ${studio.judul}: pohon folder dan filter jenis bekerja`, async ({ page }) => {
    const harapan = hitungBerkas(path.join(ROOT, studio.folder));
    await page.goto(`/?tab=${studio.tab}`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(`${harapan.length} berkas tampil`)).toBeVisible();

    const folders = daftarFolder(harapan);
    const tombolFolder = page.locator('aside button[data-folder]');
    if (folders.length > 0) {
      const pohon = page.getByRole('complementary', { name: `Pohon folder ${studio.judul}` });
      await expect(pohon).toBeVisible();
      // Tombol "Semua berkas" + satu tombol per folder.
      await expect(tombolFolder).toHaveCount(folders.length + 1);

      // Pilih folder terdalam: daftar menyempit ke berkas di dalam folder itu saja.
      const target = [...folders].sort((a, b) => b.length - a.length || a.localeCompare(b))[0];
      const diDalam = harapan.filter((f) => f.path.startsWith(`${target}/`)).length;
      await page.locator(`aside button[data-folder="${target}"]`).click();
      await expect(page.locator(`aside button[data-folder="${target}"]`)).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByText(`${diDalam} berkas tampil`)).toBeVisible();
      await expect(page.locator('article ul li')).toHaveCount(diDalam);

      // Kembali ke semua berkas.
      await page.locator('aside button[data-folder=""]').click();
      await expect(page.getByText(`${harapan.length} berkas tampil`)).toBeVisible();
    } else {
      await expect(page.locator('aside button[data-folder]')).toHaveCount(0);
    }

    // Filter jenis berkas: jumlah tampil sama dengan hitungan di disk.
    for (const jenis of ['teks', 'kode', 'gambar', 'dokumen', 'lainnya'] as const) {
      const jumlah = harapan.filter((f) => kategoriBerkas(f.path) === jenis).length;
      await page.locator(`button[data-jenis="${jenis}"]`).click();
      await expect(page.getByText(`${jumlah} berkas tampil`)).toBeVisible();
      await expect(page.locator('article ul li')).toHaveCount(jumlah);
      await expect(page.locator(`button[data-jenis="${jenis}"]`)).toHaveAttribute('aria-pressed', 'true');
    }

    // Gabungan folder + jenis + pencarian.
    await page.locator('button[data-jenis="semua"]').click();
    await expect(page.getByText(`${harapan.length} berkas tampil`)).toBeVisible();
    if (folders.length > 0) {
      const target = [...folders].sort((a, b) => b.length - a.length || a.localeCompare(b))[0];
      const diDalam = harapan.filter((f) => f.path.startsWith(`${target}/`));
      await page.locator(`aside button[data-folder="${target}"]`).click();
      await page.locator('button[data-jenis="kode"]').click();
      await expect(page.getByText(`${diDalam.filter((f) => kategoriBerkas(f.path) === 'kode').length} berkas tampil`)).toBeVisible();
    }
  });
}

for (const studio of STUDIO) {
  test(`Tab ${studio.judul}: daftar halaman dan pencarian bekerja`, async ({ page }) => {
    const harapan = hitungBerkas(path.join(ROOT, studio.folder));
    await page.goto(`/?tab=${studio.tab}`, { waitUntil: 'domcontentloaded' });

    await expect(page.getByRole('heading', { name: studio.judul, exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: `${studio.folder}/`, exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: `${studio.folder}/`, exact: true })).toHaveCount(1);

    const cari = page.getByPlaceholder('Cari nama berkas…');
    await expect(cari).toBeVisible();

    // Tanpa pencarian, semua berkas folder ini tampil.
    await expect(page.getByText(`${harapan.length} berkas tampil`)).toBeVisible();
    await expect(page.locator('article ul li')).toHaveCount(harapan.length);

    // Cari nama berkas tertentu bila ada teks yang cocok.
    const contoh = harapan.find((f) => /\.(png|jpg|jpeg|txt|md|json|py|html|js)$/i.test(f.path));
    if (contoh) {
      await cari.fill(contoh.path);
      await expect(page.getByText('1 berkas tampil')).toBeVisible();
      await expect(page.locator('article ul li')).toHaveCount(1);
    }

    // Cari nama yang tidak ada.
    await cari.fill('zzzztidakada');
    await expect(page.getByText('0 berkas tampil')).toBeVisible();
    await expect(page.getByText('Tidak ada berkas yang cocok.')).toBeVisible();

    // Kosongkan pencarian: daftar penuh kembali.
    await cari.fill('');
    await expect(page.getByText(`${harapan.length} berkas tampil`)).toBeVisible();
  });
}

test('Tab Studio Qoder, Gameku, Tekken: pencarian isi membuka pratinjau; cdocx tanpa hasil', async ({ page }) => {
  // Qoder: kata 'Perjalanan' ada di isi berkas.
  await page.goto('/?tab=arsipqoder', { waitUntil: 'domcontentloaded' });
  const cariQoder = page.getByPlaceholder('Cari isi berkas…');
  await expect(cariQoder).toBeVisible({ timeout: 15000 });
  await cariQoder.fill('Perjalanan');
  const hasilQoder = page.locator('article ul li');
  await expect(hasilQoder.first()).toBeVisible({ timeout: 10000 });
  const pathQoder = (await hasilQoder.first().locator('span.truncate').textContent())?.trim() ?? '';
  await page.getByRole('button', { name: `Pratinjau ${pathQoder}` }).click();
  await expect(page.getByRole('dialog', { name: `Pratinjau ${pathQoder}` })).toBeVisible({ timeout: 10000 });
  await page.getByRole('button', { name: 'Tutup pratinjau' }).click();

  // Gameku: kata 'function' ada di isi berkas.
  await page.goto('/?tab=arsipgameku', { waitUntil: 'domcontentloaded' });
  const cariGameku = page.getByPlaceholder('Cari isi berkas…');
  await expect(cariGameku).toBeVisible({ timeout: 15000 });
  await cariGameku.fill('function');
  const hasilGameku = page.locator('article ul li');
  await expect(hasilGameku.first()).toBeVisible({ timeout: 10000 });
  const pathGameku = (await hasilGameku.first().locator('span.truncate').textContent())?.trim() ?? '';
  await page.getByRole('button', { name: `Pratinjau ${pathGameku}` }).click();
  await expect(page.getByRole('dialog', { name: `Pratinjau ${pathGameku}` })).toBeVisible({ timeout: 10000 });
  await page.getByRole('button', { name: 'Tutup pratinjau' }).click();

  // Tekken: kata 'function' ada di isi berkas.
  await page.goto('/?tab=arsiptekken', { waitUntil: 'domcontentloaded' });
  const cariTekken = page.getByPlaceholder('Cari isi berkas…');
  await expect(cariTekken).toBeVisible({ timeout: 15000 });
  await cariTekken.fill('function');
  const hasilTekken = page.locator('article ul li');
  await expect(hasilTekken.first()).toBeVisible({ timeout: 10000 });
  const pathTekken = (await hasilTekken.first().locator('span.truncate').textContent())?.trim() ?? '';
  await page.getByRole('button', { name: `Pratinjau ${pathTekken}` }).click();
  await expect(page.getByRole('dialog', { name: `Pratinjau ${pathTekken}` })).toBeVisible({ timeout: 10000 });
  await page.getByRole('button', { name: 'Tutup pratinjau' }).click();

  // cdocx: kata 'function' tidak ada di isi berkas.
  await page.goto('/?tab=arsipcdocx', { waitUntil: 'domcontentloaded' });
  const cariCdocx = page.getByPlaceholder('Cari isi berkas…');
  await expect(cariCdocx).toBeVisible({ timeout: 15000 });
  await cariCdocx.fill('function');
  await expect(page.getByText('Tidak ada berkas yang cocok.')).toBeVisible({ timeout: 10000 });
  await expect(page.locator('article ul li')).toHaveCount(0);
});

test('Tab Studio Qoder: pencarian isi berkas menampilkan hasil dan cuplikan, lalu kembali ke daftar penuh', async ({ page, request }) => {
  const daftar = (await (await request.get('/api/arsip-lampiran?id=Qoder')).json()) as { arsip: HasilArsip[] };
  const total = daftar.arsip[0].berkas.length;

  await page.goto('/?tab=arsipqoder', { waitUntil: 'domcontentloaded' });
  await expect(page.getByText(`${total} berkas tampil`)).toBeVisible();

  const input = page.getByPlaceholder('Cari isi berkas…');
  await expect(input).toBeVisible();

  // Kata yang diketahui ada di isi berkas Qoder.
  await input.fill('Perjalanan');
  await expect(page.locator('article ul li').first()).toBeVisible({ timeout: 10000 });
  const hasil = page.locator('article ul li');
  expect(await hasil.count()).toBeGreaterThan(0);
  // Setiap hasil menampilkan cuplikan yang memuat kata yang dicari.
  await expect(hasil.first()).toContainText(/Perjalanan/i);

  // Kosongkan kotak pencarian: daftar penuh kembali.
  await input.fill('');
  await expect(page.getByText(`${total} berkas tampil`)).toBeVisible();
  await expect(page.locator('article ul li')).toHaveCount(total);
});
