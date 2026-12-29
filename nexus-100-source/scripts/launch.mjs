// Peluncur SuperAI Studio untuk Windows, macOS, dan Linux.
// Jalankan: npm run launch  (atau: node scripts/launch.mjs)
// Opsi: --tanpa-browser / --no-browser, --cek / --check
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { portFree, appAlreadyRunning, findExistingApp, findFreePort, waitForReady } from '../src/lib/launch-ports.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const withoutBrowser = args.includes('--tanpa-browser') || args.includes('--no-browser');
const checkOnly = args.includes('--cek') || args.includes('--check');
const npmCli = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
const npmCommand = existsSync(npmCli) ? process.execPath : process.platform === 'win32' ? 'npm.cmd' : 'npm';
const npmPrefix = existsSync(npmCli) ? [npmCli] : [];
const npmShell = !existsSync(npmCli) && process.platform === 'win32';

function run(command, commandArgs, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, commandArgs, { cwd: root, stdio: 'inherit', ...options });
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} berhenti (${signal || `kode ${code}`}).`));
    });
  });
}



function openBrowser(url) {
  if (withoutBrowser) return;
  const command = process.platform === 'win32' ? 'cmd.exe' : process.platform === 'darwin' ? 'open' : 'xdg-open';
  const browserArgs = process.platform === 'win32' ? ['/c', 'start', '', url] : [url];
  const opener = spawn(command, browserArgs, { stdio: 'ignore', detached: true });
  opener.once('error', () => {
    console.log(`Browser tidak bisa dibuka otomatis (${command} tidak tersedia). Buka manual: ${url}`);
  });
  opener.unref();
}



try {
  console.log('SuperAI Studio — peluncur cepat');
  console.log(`Folder: ${root}`);

  const manifest = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
  const requiredPackages = [...Object.keys(manifest.dependencies ?? {}), ...Object.keys(manifest.devDependencies ?? {})];
  const depsReady = requiredPackages.every((name) => existsSync(path.join(root, 'node_modules', ...name.split('/'), 'package.json')));
  if (!depsReady) {
    console.log('\nDependency belum lengkap. Menginstal sekali…\n');
    await run(npmCommand, [...npmPrefix, 'install', '--no-audit', '--no-fund'], { shell: npmShell });
  }

  if (checkOnly) {
    console.log('\nPemeriksaan selesai: Node dan dependency siap.');
    process.exit(0);
  }

  const existingPort = await findExistingApp();
  if (existingPort) {
    console.log(withoutBrowser
      ? `\nAplikasi sudah berjalan di http://localhost:${existingPort}`
      : `\nAplikasi sudah berjalan. Membuka http://localhost:${existingPort}`);
    if (!withoutBrowser) openBrowser(`http://localhost:${existingPort}`);
    process.exit(0);
  }

  const port = await findFreePort();

  console.log(`\nMenjalankan server di http://localhost:${port}`);
  console.log('Tekan Ctrl+C di jendela ini untuk menghentikan aplikasi.\n');
  const child = spawn(npmCommand, [...npmPrefix, 'run', 'dev', '--', '--hostname', '127.0.0.1', '--port', String(port)], {
    cwd: root,
    stdio: 'inherit',
    shell: npmShell,
  });
  child.once('error', (error) => {
    console.error(error.message);
    process.exit(1);
  });
  child.once('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)));

  await waitForReady(port, async () => appAlreadyRunning(port));
  const url = `http://localhost:${port}`;
  console.log(`\nAplikasi siap: ${url}`);
  if (!withoutBrowser) openBrowser(url);
} catch (error) {
  console.error(`\nGagal menjalankan: ${error.message}`);
  process.exit(1);
}
