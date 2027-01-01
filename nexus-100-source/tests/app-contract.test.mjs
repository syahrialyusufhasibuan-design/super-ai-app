// Uji kontrak aplikasi Studio Aplikasi Pro: parsing spesifikasi, prompt, dan ringkasan hasil.
// Jalankan: node --test tests/app-contract.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function resolveTs(base) {
  if (existsSync(base) && path.extname(base)) return base;
  if (existsSync(`${base}.ts`)) return `${base}.ts`;
  if (existsSync(path.join(base, 'index.ts'))) return path.join(base, 'index.ts');
  return null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      const file = resolveTs(path.join(ROOT, 'src', specifier.slice(2)));
      if (file) return { url: pathToFileURL(file).href, shortCircuit: true };
    }
    if ((specifier.startsWith('./') || specifier.startsWith('../')) && context.parentURL?.startsWith('file:')) {
      const base = path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier);
      if (!path.extname(base)) {
        const file = resolveTs(base);
        if (file) return { url: pathToFileURL(file).href, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
});

const {
  SPEC_CHECK_TYPES,
  SPEC_MARKER,
  SPEC_PROMPT,
  MAX_SPEC_REPAIRS,
  defaultSpec,
  normalizeSpec,
  parseAppSpec,
  resolveAppSpec,
  specToPrompt,
  summarizeSpecChecks,
  failedSpecChecks,
  specRepairPrompt,
  planSpecRepair,
  defaultLabel,
} = await import('../src/lib/app-contract.ts');

const JSON_SPEC = JSON.stringify({
  title: 'Kasir Warung',
  summary: 'Aplikasi kasir sederhana dengan daftar produk.',
  checks: [
    { type: 'element', value: 'main', label: 'Halaman punya landmark main' },
    { type: 'form', label: 'Formulir menambah produk' },
    { type: 'search', label: 'Pencarian menyaring produk' },
    { type: 'no-alert', label: 'Tanpa alert' },
  ],
});

test('Kontrak: prompt memakai penanda dan menyebut semua jenis pemeriksaan', () => {
  assert.equal(SPEC_PROMPT.includes(SPEC_MARKER), true);
  for (const type of SPEC_CHECK_TYPES) assert.equal(SPEC_PROMPT.includes(`"${type}"`), true, `jenis ${type} harus disebut`);
  assert.equal(SPEC_PROMPT.includes('JSON'), true);
});

test('Kontrak: parse kontrak dari blok kode JSON', () => {
  const raw = `Berikut kontraknya:\n\`\`\`json\n${JSON_SPEC}\n\`\`\`\n`;
  const spec = parseAppSpec(raw);
  assert.ok(spec);
  assert.equal(spec.title, 'Kasir Warung');
  assert.equal(spec.checks.length, 4);
  assert.deepEqual(spec.checks[0], { type: 'element', value: 'main', label: 'Halaman punya landmark main' });
  assert.deepEqual(spec.checks[1], { type: 'form', label: 'Formulir menambah produk' });
});

test('Kontrak: jenis tak dikenal, duplikat, dan nilai kosong dibuang', () => {
  const raw = JSON.stringify({
    title: '  Uji  ',
    checks: [
      { type: 'element', value: '', label: 'tanpa selector' },
      { type: 'text', value: 'Daftar', label: '' },
      { type: 'text', value: 'Daftar', label: 'duplikat' },
      { type: 'ajaib', value: 'x', label: 'tidak dikenal' },
      { type: 'no-alert' },
    ],
  });
  const spec = parseAppSpec(raw);
  assert.ok(spec);
  assert.equal(spec.checks.length, 2);
  assert.equal(spec.checks[0].type, 'text');
  assert.equal(spec.checks[0].label, 'Teks "Daftar" terlihat di halaman');
  assert.equal(spec.checks[1].type, 'no-alert');
  assert.equal(spec.checks[1].label, 'Tidak memakai alert, confirm, atau prompt');
});

test('Kontrak: jumlah kriteria dibatasi delapan', () => {
  const checks = Array.from({ length: 12 }, (_, i) => ({ type: 'text', value: `Teks ${i}`, label: `Kriteria ${i}` }));
  const spec = normalizeSpec({ title: 'Batas', checks });
  assert.equal(spec.checks.length, 8);
});

test('Kontrak: balasan bukan JSON atau tanpa kriteria menghasilkan null', () => {
  assert.equal(parseAppSpec('maaf saya tidak paham'), null);
  assert.equal(parseAppSpec('{"title":"Kosong","checks":[]}'), null);
  assert.equal(parseAppSpec('{"title":"Hanya judul"}'), null);
  assert.equal(normalizeSpec(null), null);
});

test('Kontrak: kontrak cadangan selalu berisi kriteria yang bisa diuji', () => {
  const spec = defaultSpec('Aplikasi pencatat kunjungan warga dengan tabel dan ekspor CSV');
  assert.equal(spec.title.startsWith('Aplikasi pencatat kunjungan warga'), true);
  assert.equal(spec.checks.length, 3);
  assert.equal(spec.checks.some((c) => c.type === 'element'), true);
  assert.equal(spec.checks.some((c) => c.type === 'mobile'), true);
  const titled = defaultSpec('apa saja', 'Judul Tetap');
  assert.equal(titled.title, 'Judul Tetap');
});

test('Kontrak: ide dipakai sebagai cadangan bila balasan model rusak', () => {
  const spec = resolveAppSpec('bukan json', 'Aplikasi kasir');
  assert.equal(spec.checks.length, 3);
  const real = resolveAppSpec(JSON_SPEC, 'Aplikasi kasir');
  assert.equal(real.title, 'Kasir Warung');
});

test('Kontrak: prompt HTML memuat judul, kriteria, dan aturan wajib', () => {
  const spec = parseAppSpec(JSON_SPEC);
  const prompt = specToPrompt(spec);
  assert.equal(prompt.startsWith('Buat aplikasi web lengkap'), true);
  assert.equal(prompt.includes('KONTRAK APLIKASI'), true);
  assert.equal(prompt.includes('Judul: Kasir Warung'), true);
  for (const check of spec.checks) assert.equal(prompt.includes(check.label), true, `kriteria "${check.label}" harus ada di prompt`);
  assert.equal(prompt.includes('[element: main]'), true);
  assert.equal(prompt.includes('SELURUH berkas HTML'), true);
  assert.equal(prompt.includes(SPEC_MARKER), false, 'penanda spesifikasi tidak boleh terbawa ke prompt HTML');
});

test('Kontrak: ringkasan hasil menghitung lulus dan gagal', () => {
  const allPass = summarizeSpecChecks([
    { type: 'form', label: 'A', ok: true, detail: '' },
    { type: 'mobile', label: 'B', ok: true, detail: '' },
  ]);
  assert.equal(allPass.ok, true);
  assert.equal(allPass.passed, 2);
  assert.equal(allPass.total, 2);
  assert.equal(allPass.summary, 'Kontrak: semua 2 kriteria penerimaan lulus.');

  const someFail = summarizeSpecChecks([
    { type: 'form', label: 'Formulir menambah data', ok: true, detail: '' },
    { type: 'search', label: 'Pencarian menyaring daftar', ok: false, detail: 'tidak berubah' },
  ]);
  assert.equal(someFail.ok, false);
  assert.equal(someFail.passed, 1);
  assert.equal(someFail.total, 2);
  assert.equal(someFail.summary.includes('1/2'), true);
  assert.equal(someFail.summary.includes('Pencarian menyaring daftar'), true);

  const empty = summarizeSpecChecks([]);
  assert.equal(empty.ok, true);
  assert.equal(empty.total, 0);
});

test('Kontrak: MAX_SPEC_REPAIRS bernilai 2', () => {
  assert.equal(MAX_SPEC_REPAIRS, 2);
});

test('Kontrak: failedSpecChecks mengembalikan hanya yang gagal', () => {
  const results = [
    { type: 'form', label: 'A', ok: true, detail: '' },
    { type: 'search', label: 'B', ok: false, detail: 'tidak berubah' },
  ];
  const failed = failedSpecChecks(results);
  assert.equal(failed.length, 1);
  assert.equal(failed[0].label, 'B');
  assert.equal(failedSpecChecks([]).length, 0);
  assert.equal(failedSpecChecks(null).length, 0);
});

test('Kontrak: planSpecRepair null bila semua lulus atau batas tercapai', () => {
  const spec = parseAppSpec(JSON_SPEC);
  const allPass = [
    { type: 'form', label: 'A', ok: true, detail: '' },
  ];
  assert.equal(planSpecRepair(spec, allPass, 0), null);
  const failing = [
    { type: 'search', label: 'Pencarian menyaring daftar', ok: false, detail: 'tidak berubah' },
  ];
  assert.equal(planSpecRepair(spec, failing, 2, 2), null);
});

test('Kontrak: planSpecRepair menyusun upaya dan prompt berisi kriteria gagal', () => {
  const spec = parseAppSpec(JSON_SPEC);
  const failing = [
    { type: 'search', label: 'Pencarian menyaring daftar', ok: false, detail: 'tidak berubah' },
  ];
  const plan = planSpecRepair(spec, failing, 0);
  assert.ok(plan);
  assert.equal(plan.attempt, 1);
  assert.equal(plan.max, 2);
  assert.equal(plan.failed.length, 1);
  assert.equal(plan.prompt.includes('GAGAL pada uji otomatis'), true);
  assert.equal(plan.prompt.includes('Pencarian menyaring daftar'), true);
  const plan2 = planSpecRepair(spec, failing, 1);
  assert.ok(plan2);
  assert.equal(plan2.attempt, 2);
  const plan3 = planSpecRepair(spec, failing, 2);
  assert.equal(plan3, null);
});

test('Kontrak: specRepairPrompt memuat penanda upaya dan kriteria gagal', () => {
  const spec = parseAppSpec(JSON_SPEC);
  const failed = [{ type: 'element', label: 'Elemen main', ok: false, detail: 'tidak ditemukan' }];
  const prompt = specRepairPrompt(spec, failed, 1, 2);
  assert.equal(prompt.includes('1/2'), true);
  assert.equal(prompt.includes('GAGAL pada uji otomatis'), true);
  assert.equal(prompt.includes('Elemen main'), true);
});

test('Kontrak: jenis pemeriksaan baru dikenali dan dinormalisasi', () => {
  for (const t of ['keyboard', 'keyboard-use', 'labels', 'label', 'contrast', 'color-contrast', 'page-size', 'pagesize', 'size']) {
    assert.equal(SPEC_CHECK_TYPES.includes(t), true, `jenis ${t} harus ada`);
    const spec = normalizeSpec({ title: 'Baru', checks: [{ type: t, label: `Kriteria ${t}` }] });
    assert.ok(spec, `kontrak dengan jenis ${t} harus sah`);
    assert.equal(spec.checks[0].type, t);
    assert.equal(typeof defaultLabel(t, ''), 'string');
  }
});
