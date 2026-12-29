import { test, expect, type Page } from '@playwright/test';

const BASE = process.env.SUPERAI_URL ?? 'http://127.0.0.1:54499';
const PER_PAGE = 24;

// Tiap macam berisi 100 bidang x 100 jenis karya = 10.000 modul.
const MACAM = {
  panduan: { id: 'panduan-praktis-ringkas', label: 'Panduan Praktis Ringkas' },
  template: { id: 'template-siap-isi-visual', label: 'Template Siap Isi Visual' },
  sop: { id: 'sop-profesional', label: 'SOP Profesional' },
  peta: { id: 'peta-konsep-interaktif', label: 'Peta Konsep Interaktif' },
  naskah: { id: 'naskah-mingguan', label: 'Naskah Mingguan' },
  reel: { id: 'reel-produk', label: 'Reel Produk' },
  poster: { id: 'poster-kampanye', label: 'Poster Kampanye' },
  iklanSingkat: { id: 'naskah-iklan-singkat', label: 'Naskah Iklan Singkat' },
};

const fmt = (n: number) => n.toLocaleString('id-ID');

const macamSelect = (page: Page) => page.locator('select[aria-label="Filter macam"]');
const mesinSelect = (page: Page) => page.locator('select[aria-label="Filter mesin"]');
const cards = (page: Page) => page.locator('article');
const pagination = (page: Page) => page.locator('.sticky.bottom-0');
const jumpInput = (page: Page) => page.getByLabel(/Lompat ke/);
const jumpButton = (page: Page) => pagination(page).getByRole('button', { name: /Lompat/ }).first();
const nextBtn = (page: Page) => pagination(page).getByRole('button', { name: /Berikutnya/ }).first();

type Card = { title: string; desc: string; engine: string };

async function openCatalog(page: Page) {
  await page.goto(`${BASE}/?tab=catalog`, { waitUntil: 'networkidle' });
  await expect(page.locator('h2').filter({ hasText: /Katalog/ }).first()).toBeVisible();
}

async function pageIndicator(page: Page): Promise<string> {
  const text = (await pagination(page).innerText()).slice(0, 40);
  return /Halaman\s+[\d.]+\s+dari\s+[\d.]+/.exec(text)?.[0].replace(/\s+/g, ' ') ?? text;
}

async function readCards(page: Page): Promise<Card[]> {
  return cards(page).evaluateAll((els) =>
    els.map((el) => {
      const spans = Array.from(el.querySelectorAll('span'));
      const engineSpan = spans.find((span) => span.className.includes('bg-cyan-500/10'));
      return {
        title: (el.querySelector('h3')?.textContent ?? '').trim(),
        desc: (el.querySelector('.line-clamp-2')?.textContent ?? '').trim(),
        engine: (engineSpan?.textContent ?? '').trim(),
      };
    }),
  );
}

function cardMatches(card: Card, macamLabel: string, engineLabel?: string): boolean {
  if (!card.desc.includes(`Macam: ${macamLabel} —`)) return false;
  if (engineLabel && card.engine !== engineLabel) return false;
  return true;
}

async function expectCardsMatch(page: Page, macamLabel: string, engineLabel?: string, expectedCount = PER_PAGE) {
  await expect
    .poll(
      async () => {
        const list = await readCards(page);
        if (list.length !== expectedCount) return `jumlah kartu ${list.length}, harusnya ${expectedCount}`;
        const salah = list.find((card) => !cardMatches(card, macamLabel, engineLabel));
        return salah ? `kartu tidak cocok: ${salah.title} (${salah.engine})` : true;
      },
      { timeout: 20_000 },
    )
    .toBe(true);
}

async function expectSummary(page: Page, total: number, current = 1) {
  const totalPages = Math.max(1, Math.ceil(total / PER_PAGE));
  await expect(page.getByText(`${fmt(total)} modul ditemukan`, { exact: true })).toBeVisible();
  await expect(page.getByText(`Halaman ${fmt(current)} dari ${fmt(totalPages)}`, { exact: true }).first()).toBeVisible();
}

async function jumpTo(page: Page, target: number, totalPages: number) {
  await jumpInput(page).fill(String(target));
  await jumpButton(page).click();
  await expect.poll(() => pageIndicator(page)).toBe(`Halaman ${fmt(target)} dari ${fmt(totalPages)}`);
}

test.describe('Katalog Studio: filter macam dan mesin', () => {
  test('beberapa macam berbeda mempersempit daftar, jumlah, dan halaman dengan benar', async ({ page }) => {
    await openCatalog(page);
    await expect(page.getByText('1.100.000 modul ditemukan', { exact: true })).toBeVisible();

    // Macam baru untuk video, gambar, dan iklan harus tersedia di filter.
    const opsi = await macamSelect(page).locator('option').allTextContents();
    for (const label of ['Reel Produk', 'Storyboard Iklan', 'Tutorial Layar', 'Naskah Video Pendek', 'Poster Kampanye', 'Foto Produk Studio', 'Infografis Data', 'Naskah Iklan Singkat', 'Kampanye Meta Ads', 'Landing Page Iklan']) {
      expect(opsi).toContain(label);
    }

    const firstTitles = new Set<string>();

    for (const macam of Object.values(MACAM)) {
      await macamSelect(page).selectOption(macam.id);
      await expectSummary(page, 10_000, 1);
      await expectCardsMatch(page, macam.label);

      const firstPage = await readCards(page);
      firstTitles.add(firstPage[0].title);
      // Macam selain yang pertama menuliskan labelnya juga di judul kartu.
      if (macam.id !== MACAM.panduan.id) {
        for (const card of firstPage) expect(card.title).toContain(`— ${macam.label}`);
      }

      // Halaman 2 tetap memakai macam yang sama.
      await nextBtn(page).click();
      await expect.poll(() => pageIndicator(page)).toBe('Halaman 2 dari 417');
      await expect(page.getByText('10.000 modul ditemukan', { exact: true })).toBeVisible();
      await expectCardsMatch(page, macam.label);
    }

    // Tiap macam menghasilkan daftar yang berbeda, bukan daftar lengkap yang sama.
    expect(firstTitles.size).toBe(Object.values(MACAM).length);
  });

  test('kombinasi macam dengan filter mesin memakai irisan dan menghitung ulang jumlah serta halaman', async ({ page }) => {
    await openCatalog(page);

    // Filter mesin saja: Riset Web punya 1 jenis karya x 100 bidang x 110 macam = 11.000 modul.
    await mesinSelect(page).selectOption('search');
    await expectSummary(page, 11_000, 1);
    await expect.poll(async () => {
      const list = await readCards(page);
      return list.length === PER_PAGE && list.every((card) => card.engine === 'Riset Web');
    }).toBe(true);

    const combos = [
      // mesin 'search' sudah aktif; menambah macam mempersempit ke 1 jenis karya x 100 bidang = 100.
      { macam: MACAM.naskah, engine: 'search', engineLabel: 'Riset Web', total: 100 },
      { macam: MACAM.panduan, engine: 'doc', engineLabel: 'DocForge', total: 1_200 },
      { macam: MACAM.template, engine: 'chat', engineLabel: 'Chat', total: 1_800 },
      { macam: MACAM.sop, engine: 'image', engineLabel: 'Studio Gambar', total: 300 },
      { macam: MACAM.peta, engine: 'design', engineLabel: 'Studio Desain', total: 500 },
      { macam: MACAM.peta, engine: 'video', engineLabel: 'Studio Video', total: 400 },
      { macam: MACAM.reel, engine: 'video', engineLabel: 'Studio Video', total: 400 },
      { macam: MACAM.poster, engine: 'image', engineLabel: 'Studio Gambar', total: 300 },
      { macam: MACAM.iklanSingkat, engine: 'ads', engineLabel: 'Studio Iklan', total: 100 },
    ];

    for (const combo of combos) {
      await macamSelect(page).selectOption(combo.macam.id);
      await mesinSelect(page).selectOption(combo.engine);
      await expectSummary(page, combo.total, 1);
      await expectCardsMatch(page, combo.macam.label, combo.engineLabel);

      const totalPages = Math.ceil(combo.total / PER_PAGE);
      const lastCount = combo.total % PER_PAGE || PER_PAGE;
      await jumpTo(page, totalPages, totalPages);
      await expectSummary(page, combo.total, totalPages);
      await expectCardsMatch(page, combo.macam.label, combo.engineLabel, lastCount);
    }

    // Kembali ke semua macam dengan mesin tetap: Studio Iklan punya 1 jenis karya x 100 bidang x 110 macam = 11.000 modul.
    await macamSelect(page).selectOption('');
    await expectSummary(page, 11_000, 1);
    await expect.poll(async () => {
      const list = await readCards(page);
      return list.length === PER_PAGE && list.every((card) => card.engine === 'Studio Iklan');
    }).toBe(true);

    // Kosongkan mesin: semua macam dan semua mesin = daftar penuh 1.100.000 modul.
    await mesinSelect(page).selectOption('');
    await expectSummary(page, 1_100_000, 1);

    // Pilih macam saja tanpa mesin: 10.000 modul.
    await macamSelect(page).selectOption(MACAM.peta.id);
    await expectSummary(page, 10_000, 1);
    await expectCardsMatch(page, MACAM.peta.label);
  });

  test('ganti macam atau mesin menjaga pilihan lain, mereset halaman, dan Reset filter membersihkan semuanya', async ({ page }) => {
    await openCatalog(page);

    await mesinSelect(page).selectOption('doc');
    await expectSummary(page, 132_000, 1);
    await expect.poll(async () => (await readCards(page)).every((card) => card.engine === 'DocForge')).toBe(true);

    await macamSelect(page).selectOption(MACAM.sop.id);
    await expectSummary(page, 1_200, 1);
    await expectCardsMatch(page, MACAM.sop.label, 'DocForge');

    // Pindah ke halaman tengah, lalu ganti macam: halaman kembali ke 1 dan mesin tetap.
    const totalPages = Math.ceil(1_200 / PER_PAGE);
    await jumpTo(page, 25, totalPages);
    await expectCardsMatch(page, MACAM.sop.label, 'DocForge');

    await macamSelect(page).selectOption(MACAM.naskah.id);
    await expectSummary(page, 1_200, 1);
    await expect(mesinSelect(page)).toHaveValue('doc');
    await expect(macamSelect(page)).toHaveValue(MACAM.naskah.id);
    await expectCardsMatch(page, MACAM.naskah.label, 'DocForge');

    // Ganti mesin: macam tetap dipakai dan halaman kembali ke 1.
    await jumpTo(page, 10, totalPages);
    await mesinSelect(page).selectOption('image');
    await expectSummary(page, 300, 1);
    await expect(macamSelect(page)).toHaveValue(MACAM.naskah.id);
    await expect(mesinSelect(page)).toHaveValue('image');
    await expectCardsMatch(page, MACAM.naskah.label, 'Studio Gambar');

    // Reset filter mengembalikan daftar penuh dan mengosongkan kedua pilihan.
    await page.getByRole('button', { name: 'Reset filter' }).click();
    await expect(page.getByText('1.100.000 modul ditemukan', { exact: true })).toBeVisible();
    await expect(page.getByText('Halaman 1 dari 45.834', { exact: true }).first()).toBeVisible();
    await expect(macamSelect(page)).toHaveValue('');
    await expect(mesinSelect(page)).toHaveValue('');
    await expect(cards(page)).toHaveCount(PER_PAGE);
  });
});
