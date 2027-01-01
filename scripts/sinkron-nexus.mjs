// Sinkronkan nexus-100-source dengan aplikasi utama.
// Jalankan: node scripts/sinkron-nexus.mjs
// Cek tanpa mengubah: node scripts/sinkron-nexus.mjs --check
import { cpSync, existsSync, rmSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { resolve, dirname, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const target = resolve(root, 'nexus-100-source');
const checkOnly = process.argv.includes('--check');
const dirs = ['src', 'public', 'docs', 'scripts', 'tests'];
const files = [
  'package.json',
  'package-lock.json',
  'next.config.mjs',
  'tailwind.config.ts',
  'postcss.config.mjs',
  'tsconfig.json',
  // next-env.d.ts sengaja tidak disalin: Next.js membuatnya sendiri di tiap folder (isi berbeda untuk dev dan build).
  'eslint.config.mjs',
  'README.md',
  '.env.example',
];
// Skrip yang hanya dipakai di folder induk untuk mengelola salinan ini.
// tes subfolder menguji salinan nexus dari akar proyek induk, jadi tidak berlaku di dalam salinan.
const rootOnly = new Set(['scripts/sinkron-nexus.mjs', 'scripts/pasang-hook-git.mjs', 'scripts/check-release.mjs', 'tests/tiens-subfolder.test.mjs']);

const toPosix = (value) => value.split(sep).join('/');
const skipSource = (source) => !rootOnly.has(toPosix(relative(root, source)));

const transforms = {
  // Salinan tidak perlu mengecualikan folder induknya sendiri.
  'tsconfig.json': (raw) => raw.replace(/,?\s*"nexus-100-source"\s*(?=\])/g, ''),
  // Skrip khusus folder induk tidak boleh ikut ke salinan karena akan menunjuk folder yang salah.
  'package.json': (raw) => {
    const pkg = JSON.parse(raw);
    for (const name of ['check:nexus', 'sync:nexus', 'hooks:install', 'postinstall', 'check:release', 'predev', 'prebuild']) delete pkg.scripts?.[name];
    // Skrip check di salinan tidak boleh memanggil check:nexus yang sengaja dibuang.
    if (typeof pkg.scripts?.check === 'string') {
      pkg.scripts.check = pkg.scripts.check.replace(/\s*&&\s*npm run check:nexus\b/g, '');
    }
    // Tes mirror subfolder hanya berlaku di akar proyek induk, bukan di salinan.
    if (typeof pkg.scripts?.['test:node'] === 'string') {
      pkg.scripts['test:node'] = pkg.scripts['test:node'].replace(/\s*tests\/tiens-subfolder\.test\.mjs\b/g, '');
    }
    return `${JSON.stringify(pkg, null, 2)}\n`;
  },
};
const expectedContent = (file, raw) => transforms[file]?.(raw) ?? raw;

if (!existsSync(target)) {
  console.error('Folder nexus-100-source tidak ditemukan.');
  process.exit(1);
}

function listFiles(base) {
  const out = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = resolve(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) out.push(relative(base, full).split(sep).join('/'));
    }
  };
  if (existsSync(base)) walk(base);
  return out;
}

function checkSync() {
  const problems = [];

  for (const dir of dirs) {
    const src = resolve(root, dir);
    if (!existsSync(src)) continue;
    const dst = resolve(target, dir);
    if (!existsSync(dst)) {
      problems.push(`${dir}/ belum ada di nexus-100-source`);
      continue;
    }
    const srcFiles = new Set(listFiles(src).filter((rel) => !rootOnly.has(`${dir}/${rel}`)));
    const dstFiles = new Set(listFiles(dst));
    for (const rel of srcFiles) {
      if (!dstFiles.has(rel)) problems.push(`${dir}/${rel} hilang di nexus-100-source`);
      else if (!readFileSync(resolve(src, rel)).equals(readFileSync(resolve(dst, rel)))) {
        problems.push(`${dir}/${rel} berbeda dari aplikasi utama`);
      }
    }
    for (const rel of dstFiles) {
      if (!srcFiles.has(rel)) problems.push(`${dir}/${rel} hanya ada di nexus-100-source`);
    }
  }

  for (const f of files) {
    const src = resolve(root, f);
    if (!existsSync(src)) continue;
    const dst = resolve(target, f);
    if (!existsSync(dst)) {
      problems.push(`${f} hilang di nexus-100-source`);
      continue;
    }
    const expected = Buffer.from(expectedContent(f, readFileSync(src, 'utf8')));
    if (!readFileSync(dst).equals(expected)) problems.push(`${f} berbeda dari aplikasi utama`);
  }

  if (problems.length) {
    console.error(`nexus-100-source tidak sinkron (${problems.length} masalah):`);
    for (const p of problems) console.error(`- ${p}`);
    console.error('Jalankan: node scripts/sinkron-nexus.mjs');
    process.exit(1);
  }
  console.log('nexus-100-source sinkron dengan aplikasi utama.');
}

if (checkOnly) {
  checkSync();
} else {
  for (const dir of dirs) {
    const src = resolve(root, dir);
    if (!existsSync(src)) continue;
    const dst = resolve(target, dir);
    rmSync(dst, { recursive: true, force: true });
    cpSync(src, dst, { recursive: true, filter: skipSource });
  }

  for (const f of files) {
    const src = resolve(root, f);
    if (!existsSync(src)) continue;
    writeFileSync(resolve(target, f), expectedContent(f, readFileSync(src, 'utf8')));
  }

  console.log('nexus-100-source sudah disinkronkan dengan aplikasi utama.');
}
