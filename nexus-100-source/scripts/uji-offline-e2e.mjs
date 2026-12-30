// Jalankan uji Playwright offline PWA terhadap build produksi (service worker aktif).
// Pemakaian: npm run test:e2e:offline [-- -g "pola"]
import { spawnSync } from 'node:child_process';

const isWin = process.platform === 'win32';
const args = ['playwright', 'test', ...process.argv.slice(2)];
const res = spawnSync(isWin ? 'npx.cmd' : 'npx', args, {
  stdio: 'inherit',
  shell: isWin,
  env: { ...process.env, SUPERAI_OFFLINE: '1' },
});
if (res.error) console.error(res.error);
process.exit(res.status ?? 1);
