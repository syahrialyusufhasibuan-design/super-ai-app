// Uji preset studio: ekspor (rakit) dan impor (baca) lewat JSON.
// Jalankan: node --test tests/studio-preset.test.mjs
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

const { buildStudioPreset, parseStudioPreset, parseStudioPresetDetailed, presetFileName, PRESET_MAX_BYTES } =
  await import('../src/lib/studio-save.ts');

test('Preset: rakit, nama berkas, dan baca ulang', () => {
  const preset = buildStudioPreset('dakwah', 'Tpl A', { input: 'x' }, 'hasil');
  assert.ok(preset);
  assert.equal(preset.name, 'Tpl A');
  assert.equal(presetFileName(preset), 'dakwah-tpl-a.json');
  const back = parseStudioPreset(JSON.stringify(preset), 'dakwah');
  assert.ok(back);
  assert.equal(back.name, 'Tpl A');
  assert.equal(back.values.input, 'x');
  assert.equal(back.result, 'hasil');
});

test('Preset: nama kosong tidak dibuat', () => {
  assert.equal(buildStudioPreset('dakwah', '   ', { input: 'z' }), null);
});

test('Preset: tolak studio lain dan JSON rusak', () => {
  const preset = buildStudioPreset('dakwah', 'Tpl B', { input: 'y' });
  assert.ok(preset);
  assert.equal(parseStudioPreset(JSON.stringify(preset), 'appsscript'), null);
  assert.equal(parseStudioPreset('bukan json', 'dakwah'), null);
});

test('Preset: pesan galat jelas untuk berkas salah, studio salah, versi salah, dan berkas besar', () => {
  const preset = buildStudioPreset('dakwah', 'Tpl C', { input: 'z' });
  assert.ok(preset);

  const rusak = parseStudioPresetDetailed('bukan json', 'dakwah');
  assert.equal(rusak.ok, false);
  assert.match(rusak.error, /bukan JSON/i);

  const bukanPreset = parseStudioPresetDetailed(JSON.stringify({ kind: 'lain' }), 'dakwah');
  assert.equal(bukanPreset.ok, false);
  assert.match(bukanPreset.error, /bukan preset/i);

  const studioSalah = parseStudioPresetDetailed(JSON.stringify(preset), 'appsscript');
  assert.equal(studioSalah.ok, false);
  assert.match(studioSalah.error, /milik studio "dakwah"/i);

  const versiSalah = parseStudioPresetDetailed(JSON.stringify({ ...preset, v: 2 }), 'dakwah');
  assert.equal(versiSalah.ok, false);
  assert.match(versiSalah.error, /versi/i);

  const besar = parseStudioPresetDetailed(JSON.stringify(preset), 'dakwah', PRESET_MAX_BYTES + 1);
  assert.equal(besar.ok, false);
  assert.match(besar.error, /terlalu besar/i);

  const benar = parseStudioPresetDetailed(JSON.stringify(preset), 'dakwah');
  assert.equal(benar.ok, true);
  assert.equal(benar.preset.name, 'Tpl C');
});
