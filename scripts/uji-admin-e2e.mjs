// Siapkan server uji admin sementara, jalankan tests/e2e/admin-panel.spec.ts, lalu bersihkan.
// Jalankan: node scripts/uji-admin-e2e.mjs  (atau: npm run test:e2e:admin)
// Argumen setelah `--` diteruskan ke Playwright, mis. -- -g "penjaga".
//
// Server berjalan di folder sementara `.tmp-admin-server` di dalam proyek agar
// masih menemukan node_modules proyek, tanpa mengunci `.next` server dev utama.
// Folder arsip besar (Qoder, Gameku_Retro_SNES, tekken-3-recompiled-2-1, cdocx)
// dipasang sebagai junction (Windows) atau symlink (POSIX), bukan disalin.
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmpDir = path.join(root, '.tmp-admin-server');
const KEY = process.env.TIENS_ADMIN_KEY ?? 'uji-admin';
const FOLDER_ARSIP = ['Qoder', 'Gameku_Retro_SNES', 'tekken-3-recompiled-2-1', 'cdocx'];
const BERKAS_SALINAN = ['package.json', 'tsconfig.json', 'next.config.mjs', 'postcss.config.mjs', 'tailwind.config.ts'];
const nextBin = path.join(root, 'node_modules', 'next', 'dist', 'bin', 'next');
const playwrightBin = path.join(root, 'node_modules', '@playwright', 'test', 'cli.js');

// Argumen setelah `--` diteruskan ke Playwright; sebelum `--` diabaikan.
const ekstraPlaywright = process.argv.includes('--') ? process.argv.slice(process.argv.indexOf('--') + 1) : [];

function log(pesan) {
  console.log(`[uji-admin] ${pesan}`);
}

/** Minta port kosong dari sistem. */
function portKosong() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

/** Lepas junction/symlink arsip lalu hapus folder sementara dengan aman. */
function bersihkanFolderSementara() {
  if (!existsSync(tmpDir)) return;
  for (const nama of FOLDER_ARSIP) {
    const jalur = path.join(tmpDir, nama);
    if (!existsSync(jalur)) continue;
    try {
      if (process.platform === 'win32') {
        spawnSync('cmd.exe', ['/c', 'rmdir', jalur], { stdio: 'ignore' });
      } else {
        spawnSync('rm', ['-rf', jalur], { stdio: 'ignore' });
      }
    } catch { /* lanjut hapus folder */ }
  }
  rmSync(tmpDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

/** Hentikan server beserta proses anaknya. */
function hentikanServer(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    try {
      process.kill(-child.pid, 'SIGTERM');
    } catch {
      child.kill('SIGTERM');
    }
  }
}

function siapkanFolderSementara() {
  for (const nama of ['src', 'public', ...FOLDER_ARSIP]) {
    if (!existsSync(path.join(root, nama))) {
      throw new Error(`Folder ${nama}/ wajib ada di akar proyek untuk tes admin.`);
    }
  }
  for (const nama of ['tiens-website']) {
    if (!existsSync(path.join(root, nama))) {
      log(`Peringatan: folder ${nama}/ tidak ada di akar proyek; tes yang memakainya bisa gagal.`);
    }
  }

  bersihkanFolderSementara();
  mkdirSync(tmpDir, { recursive: true });

  for (const nama of ['src', 'public']) {
    cpSync(path.join(root, nama), path.join(tmpDir, nama), { recursive: true });
  }
  for (const nama of BERKAS_SALINAN) {
    const sumber = path.join(root, nama);
    if (existsSync(sumber)) cpSync(sumber, path.join(tmpDir, nama));
  }

  // Tulis penanda agar Next memakai folder ini sebagai akar proyek.
  writeFileSync(path.join(tmpDir, 'next-env.d.ts'), '');

  if (process.platform === 'win32') {
    const kutip = (p) => `'${p.replace(/'/g, "''")}'`;
    const perintah = FOLDER_ARSIP.map(
      (nama) =>
        `New-Item -ItemType Junction -Path ${kutip(path.join(tmpDir, nama))} -Target ${kutip(path.join(root, nama))} | Out-Null`,
    ).join('; ');
    const hasil = spawnSync('powershell.exe', ['-NoProfile', '-Command', perintah], { encoding: 'utf8' });
    if (hasil.status !== 0) {
      throw new Error(`Gagal membuat junction arsip: ${hasil.stderr || hasil.stdout}`);
    }
  } else {
    for (const nama of FOLDER_ARSIP) {
      symlinkSync(path.join(root, nama), path.join(tmpDir, nama), 'dir');
    }
  }
}

async function tungguSiap(baseUrl, batasMs) {
  const batas = Date.now() + batasMs;
  while (Date.now() < batas) {
    try {
      const res = await fetch(`${baseUrl}/?tab=admin`, { signal: AbortSignal.timeout(5000) });
      if (res.ok) return;
    } catch { /* server belum siap */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Server sementara tidak siap dalam ${Math.round(batasMs / 1000)} detik.`);
}

async function main() {
  const port = await portKosong();
  const baseUrl = `http://127.0.0.1:${port}`;
  let server = null;
  let kodeKeluar = 1;

  log(`Menyiapkan server sementara di ${path.relative(root, tmpDir)} (port ${port})…`);
  siapkanFolderSementara();

  try {
    const logServer = [];
    server = spawn(process.execPath, [nextBin, 'dev', '-H', '127.0.0.1', '-p', String(port)], {
      cwd: tmpDir,
      env: { ...process.env, TIENS_ADMIN_KEY: KEY, NEXT_TELEMETRY_DISABLED: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: process.platform !== 'win32',
    });
    const simpanLog = (buf) => {
      for (const baris of String(buf).split(/\r?\n/)) {
        if (!baris.trim()) continue;
        logServer.push(baris);
        if (logServer.length > 60) logServer.shift();
      }
    };
    server.stdout.on('data', simpanLog);
    server.stderr.on('data', simpanLog);

    let keluarAwal = null;
    server.once('exit', (code, signal) => { keluarAwal = { code, signal }; });

    try {
      await tungguSiap(baseUrl, 120_000);
    } catch (err) {
      if (keluarAwal) throw new Error(`Server sementara berhenti lebih awal (kode ${keluarAwal.code}, sinyal ${keluarAwal.signal}).`);
      throw err;
    }
    log(`Server siap di ${baseUrl}. Menjalankan tests/e2e/admin-panel.spec.ts…`);

    const pwArgs = [playwrightBin, 'test', 'tests/e2e/admin-panel.spec.ts', '--project=chromium', ...ekstraPlaywright];
    const kode = await new Promise((resolve, reject) => {
      const pw = spawn(process.execPath, pwArgs, {
        cwd: root,
        env: { ...process.env, SUPERAI_URL: baseUrl, TIENS_ADMIN_KEY: KEY },
        stdio: 'inherit',
      });
      pw.once('error', reject);
      pw.once('exit', (c) => resolve(c ?? 1));
    });
    kodeKeluar = kode;
    if (kode !== 0 && logServer.length) {
      console.error('\n[uji-admin] 20 baris terakhir log server sementara:');
      for (const baris of logServer.slice(-20)) console.error(`  ${baris}`);
    }
  } finally {
    hentikanServer(server);
    // Beri waktu singkat agar proses melepas berkas sebelum folder dihapus.
    await new Promise((r) => setTimeout(r, 800));
    try {
      bersihkanFolderSementara();
      log('Folder sementara dihapus.');
    } catch (err) {
      console.error(`[uji-admin] Gagal menghapus folder sementara: ${err instanceof Error ? err.message : err}`);
      kodeKeluar = kodeKeluar || 1;
    }
  }

  process.exitCode = kodeKeluar;
  log(kodeKeluar === 0 ? 'Semua tes admin lulus.' : `Tes admin gagal (kode ${kodeKeluar}).`);
}

main().catch((err) => {
  console.error(`[uji-admin] ${err instanceof Error ? err.message : err}`);
  try {
    bersihkanFolderSementara();
  } catch { /* biarkan galat asli */ }
  process.exitCode = 1;
});
