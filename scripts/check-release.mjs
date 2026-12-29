// Combined pre-release check: typecheck, parser smoke, build, and nexus sync.
// Jalankan: node scripts/check-release.mjs
// Atau: npm run check:release
import { execSync } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const checks = [
  { name: 'Typecheck', cmd: 'npx tsc --noEmit' },
  { name: 'Parser smoke', cmd: 'npm run check:parsers' },
  { name: 'Connection send test', cmd: 'npm run test:connections' },
  { name: 'Build', cmd: 'npm run build' },
  { name: 'Nexus sync', cmd: 'npm run check:nexus' },
  { name: 'Launcher regression', cmd: 'node scripts/check-launcher.mjs' },
];

let failed = 0;
for (const check of checks) {
  console.log(`\n=== ${check.name} ===`);
  try {
    execSync(check.cmd, { cwd: root, stdio: 'inherit' });
    console.log(`✓ ${check.name} lulus.`);
  } catch (e) {
    console.error(`✗ ${check.name} gagal.`);
    failed++;
  }
}

console.log(`\n=== Ringkasan ===`);
console.log(`${checks.length - failed}/${checks.length} lulus.`);
if (failed > 0) {
  console.error(`${failed} pemeriksaan gagal. Perbaiki sebelum rilis.`);
  process.exit(1);
}
console.log('Semua pemeriksaan pre-rilis lulus.');