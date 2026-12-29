// Uji rute /api/tiens dari subfolder mirror: dev server berjalan dengan cwd
// nexus-100-source. Uji ini tidak menyentuh tiens-website/ maupun
// tiens-website.zip di akar proyek. Selama uji, arsip situs di dalam
// nexus-100-source disembunyikan sementara supaya rute naik satu tingkat ke
// folder induk dan melayani situs dari tiens-website/ di akar proyek.
//
// File ini ikut dijalankan oleh skrip test:node. Jangan jalankan bersamaan
// dengan uji lain yang memakai nexus-100-source: uji ini memakai dev server
// dan folder .next milik nexus-100-source, serta menyembunyikan sementara
// nexus-100-source/tiens-website.zip. Uji Playwright tiens-editor, misalnya,
// bisa terganggu. Contoh menjalankan file ini sendirian:
// node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test tests/tiens-subfolder.test.mjs
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, renameSync, statSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const TARGET = path.resolve(ROOT, 'nexus-100-source');
const FOLDER_INDUK = path.join(ROOT, 'tiens-website');
const ARSIP_INDUK = path.join(ROOT, 'tiens-website.zip');
const ARSIP_SUBFOLDER = path.join(TARGET, 'tiens-website.zip');
const binNext = path.join(TARGET, 'node_modules', 'next', 'dist', 'bin', 'next');
const ARSIP_SUBFOLDER_CADANGAN = path.join(TARGET, 'tiens-website.zip.__uji-subfolder');
let port = 0;
let baseUrl = '';
let procServer;
let arsipDisembunyikan = false;

/** Pulihkan arsip nexus-100-source yang disembunyikan selama uji. */
function pulihkanArsip() {
  if (arsipDisembunyikan && existsSync(ARSIP_SUBFOLDER_CADANGAN)) {
    renameSync(ARSIP_SUBFOLDER_CADANGAN, ARSIP_SUBFOLDER);
    arsipDisembunyikan = false;
  }
}

/** Minta port kosong dari sistem agar uji tidak bentrok dengan proses lain. */
function portKosong() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port: p } = srv.address();
      srv.close(() => resolve(p));
    });
  });
}

/** Daftar halaman HTML di folder tiens-website/ akar proyek, seperti rute. */
function daftarHalaman(dir, prefix = '') {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...daftarHalaman(path.join(dir, entry.name), rel));
    else if (/\.html?$/i.test(entry.name)) out.push(rel);
  }
  return out;
}

describe('rute /api/tiens dari subfolder mirror', () => {
  before(async () => {
    assert.ok(existsSync(FOLDER_INDUK) && statSync(FOLDER_INDUK).isDirectory(), 'Folder tiens-website/ harus ada di akar proyek');
    assert.ok(existsSync(ARSIP_INDUK) && statSync(ARSIP_INDUK).isFile(), 'Arsip tiens-website.zip harus ada di akar proyek');
    assert.ok(existsSync(TARGET) && statSync(TARGET).isDirectory(), 'Folder nexus-100-source harus ada');
    assert.ok(existsSync(binNext), `Next CLI harus ada di ${binNext}`);

    // Sembunyikan arsip di dalam nexus-100-source agar rute mencari ke folder induk.
    if (existsSync(ARSIP_SUBFOLDER)) {
      renameSync(ARSIP_SUBFOLDER, ARSIP_SUBFOLDER_CADANGAN);
      arsipDisembunyikan = true;
    }
    assert.ok(!existsSync(ARSIP_SUBFOLDER), 'Arsip di nexus-100-source harus tersembunyi selama uji');

    try {
      port = await portKosong();
      baseUrl = `http://127.0.0.1:${port}`;

      const { spawn } = await import('node:child_process');
      procServer = spawn(process.execPath, [binNext, 'dev', '--port', String(port), '--hostname', '127.0.0.1'], {
        cwd: TARGET,
        env: process.env,
        stdio: 'ignore',
      });

      await new Promise((resolve, reject) => {
        const selami = setInterval(() => {
          fetch(`${baseUrl}/api/tiens?list=pages`).then((res) => {
            if (res.ok) {
              clearInterval(selami);
              clearTimeout(batasWaktu);
              resolve();
            }
          }).catch(() => {});
        }, 200);
        const batasWaktu = setTimeout(() => {
          clearInterval(selami);
          reject(new Error('Server tidak siap dalam waktu tunggu'));
        }, 30_000);
      });
    } catch (err) {
      // Server gagal siap: hentikan proses dan pulihkan arsip sebelum galat naik.
      procServer?.kill();
      pulihkanArsip();
      throw err;
    }
  });

  after(async () => {
    try {
      if (procServer && procServer.exitCode === null && procServer.signalCode === null) {
        const selesai = new Promise((resolve) => {
          procServer.once('exit', resolve);
          setTimeout(resolve, 5_000);
        });
        procServer.kill();
        await selesai;
      }
    } finally {
      pulihkanArsip();
    }
    assert.ok(existsSync(ARSIP_SUBFOLDER), 'Arsip nexus-100-source harus dipulihkan');
    assert.ok(existsSync(FOLDER_INDUK), 'Folder tiens-website/ di akar proyek harus tetap ada');
    assert.ok(existsSync(ARSIP_INDUK), 'Arsip tiens-website.zip di akar proyek harus tetap ada');
  });

  it('melayani daftar halaman dari folder induk', async () => {
    const res = await fetch(`${baseUrl}/api/tiens?list=pages`);
    assert.equal(res.status, 200, 'Kode status /api/tiens?list=pages harus 200');
    const pages = (await res.json());
    assert.ok(Array.isArray(pages), 'Daftar halaman harus berupa array');
    assert.ok(pages.includes('index.html'), 'Daftar halaman harus memuat index.html');
    const harapan = daftarHalaman(FOLDER_INDUK).sort((a, b) => a.localeCompare(b));
    assert.deepEqual(pages, harapan, 'Daftar halaman harus sama dengan isi folder tiens-website/ di akar proyek');
  });

  it('melayani satu halaman dari folder induk', async () => {
    const res = await fetch(`${baseUrl}/api/tiens/index.html`);
    assert.equal(res.status, 200, 'Kode status halaman index.html harus 200');
    const ctype = res.headers.get('content-type') ?? '';
    assert.match(ctype, /text\/html/, 'Tipe konten halaman harus text/html');
    const body = await res.text();
    assert.ok(body.length > 0, 'Isi halaman index.html harus tidak kosong');
    assert.ok(body.includes('<!DOCTYPE html'), 'Isi halaman harus HTML (index.html).');
    const harapan = readFileSync(path.join(FOLDER_INDUK, 'index.html'), 'utf8');
    assert.equal(body, harapan, 'Isi index.html harus sama dengan tiens-website/index.html di akar proyek');
  });
});
