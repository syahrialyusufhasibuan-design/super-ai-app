import { test, expect } from '@playwright/test';
import { readdirSync } from 'node:fs';
import path from 'node:path';

const BASE = process.env.SUPERAI_URL ?? 'http://127.0.0.1:54499';
const EXPECTED_TITLE = 'TIENS Indonesia | Hidup Sehat, Bisnis Sukses';

/** Ambil src/href relatif (bukan URL luar, bukan templat, bukan jangkar) dari sebuah HTML. */
function asetRelatif(html: string): string[] {
  const hasil = new Set<string>();
  for (const m of html.matchAll(/\b(?:src|href)\s*=\s*["']([^"']+)["']/g)) {
    const ref = m[1].trim();
    if (!ref || ref.includes('${') || /^(https?:|\/\/|mailto:|tel:|data:|javascript:|#)/i.test(ref)) continue;
    hasil.add(ref.split('#')[0].split('?')[0]);
  }
  return [...hasil];
}

test('configured Tiens URL is reachable and shows the expected title', async ({ request }) => {
  const configuredUrl = process.env.NEXT_PUBLIC_TIENS_BASE_URL || '/api/tiens';
  const target = configuredUrl.startsWith('http') ? configuredUrl : `${BASE}${configuredUrl}`;
  const response = await request.get(target);
  expect(response.ok()).toBeTruthy();
  const html = await response.text();
  expect(html).toContain(`<title>${EXPECTED_TITLE}</title>`);
});

test('/api/tiens redirects to /api/tiens/index.html', async ({ request }) => {
  const response = await request.get('/api/tiens', { maxRedirects: 0 });
  expect(response.status()).toBe(307);
  const location = response.headers()['location'] ?? '';
  expect(location).toContain('/api/tiens/index.html');

  // Setelah mengikuti pengalihan, halaman beranda termuat.
  const ikut = await request.get('/api/tiens');
  expect(ikut.status()).toBe(200);
  expect(new URL(ikut.url()).pathname).toBe('/api/tiens/index.html');
  expect(await ikut.text()).toContain(`<title>${EXPECTED_TITLE}</title>`);
});

test('relative assets load from /api/tiens/', async ({ request }) => {
  const beranda = await request.get('/api/tiens/index.html');
  expect(beranda.status()).toBe(200);
  const html = await beranda.text();
  const daftar = asetRelatif(html);
  // index.html memuat CSS, JS, dan manifest lokal; pastikan daftarnya tidak kosong.
  expect(daftar.length).toBeGreaterThan(3);
  expect(daftar).toContain('style.css');

  for (const ref of daftar) {
    // Lewati tautan halaman lain; fokus ke berkas aset yang benar-benar dimuat halaman.
    if (/\.html?$/i.test(ref)) continue;
    const res = await request.get(`/api/tiens/${ref}`);
    expect(res.status(), `aset ${ref} harus 200`).toBe(200);
  }

  // Busana CSS juga harus memuat aset relatifnya dari /api/tiens/.
  for (const css of ['style.css', 'ui-modern.css']) {
    const res = await request.get(`/api/tiens/${css}`);
    expect(res.status(), `${css} harus 200`).toBe(200);
    expect(res.headers()['content-type']).toContain('text/css');
    const teks = await res.text();
    for (const m of teks.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)) {
      const ref = m[1].trim();
      if (!ref || ref.includes('${') || /^(https?:|\/\/|data:|#)/i.test(ref)) continue;
      const aset = ourl(css, ref);
      const cek = await request.get(`/api/tiens/${aset}`);
      expect(cek.status(), `aset CSS ${aset} harus 200`).toBe(200);
    }
  }
});

function ourl(css: string, ref: string): string {
  const bersih = ref.split('#')[0].split('?')[0];
  const dir = path.posix.dirname(css);
  return path.posix.normalize(dir === '.' ? bersih : `${dir}/${bersih}`);
}

test('browser loads /api/tiens relative assets from /api/tiens/', async ({ page }) => {
  const gagal: string[] = [];
  const asetLokal: string[] = [];
  const hostLokal = new Set(['127.0.0.1', 'localhost']);
  const lokal = (url: string) => {
    try { return hostLokal.has(new URL(url).hostname); } catch { return false; }
  };
  page.on('response', (r) => {
    if (!lokal(r.url())) return;
    if (r.status() >= 400) gagal.push(`${r.status()} ${r.url()}`);
    if (r.request().resourceType() !== 'document') asetLokal.push(new URL(r.url()).pathname);
  });
  page.on('requestfailed', (r) => {
    if (lokal(r.url())) gagal.push(`FAIL ${r.url()}`);
  });

  await page.goto('/api/tiens', { waitUntil: 'load' });
  await expect(page).toHaveURL(/\/api\/tiens\/index\.html$/);
  await expect(page).toHaveTitle(EXPECTED_TITLE);
  expect(gagal).toEqual([]);
  // Semua aset lokal berasal dari awalan /api/tiens/, bukan dari akar aplikasi.
  const diLuar = asetLokal.filter((p) => !p.startsWith('/api/tiens/'));
  expect(diLuar).toEqual([]);
  expect(asetLokal.some((p) => p === '/api/tiens/style.css')).toBe(true);
  expect(asetLokal.some((p) => p.endsWith('.js'))).toBe(true);
});

test('video files return video/mp4', async ({ request }) => {
  const folder = path.join(process.cwd(), 'tiens-website', 'assets', 'videos');
  const video = readdirSync(folder).filter((n) => n.toLowerCase().endsWith('.mp4')).sort();
  expect(video.length).toBeGreaterThan(0);
  for (const nama of video) {
    const res = await request.get(`/api/tiens/assets/videos/${encodeURIComponent(nama)}`, {
      headers: { Range: 'bytes=0-1023' },
    });
    expect([200, 206], `${nama} harus 200 atau 206`).toContain(res.status());
    const tipe = res.headers()['content-type'] ?? '';
    expect(tipe.split(';')[0].trim(), `${nama} harus video/mp4`).toBe('video/mp4');
    const isi = await res.body();
    expect(isi.byteLength, `${nama} harus berisi data`).toBeGreaterThan(0);
  }

  // Berkas non-video di folder yang sama tidak dilabeli video/mp4.
  const css = await request.get('/api/tiens/style.css');
  expect(css.headers()['content-type']).not.toContain('video/mp4');
});