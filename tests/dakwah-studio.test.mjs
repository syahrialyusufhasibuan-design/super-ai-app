// Uji simpan, muat, dan hapus hasil/input studio Naskah Dakwah di localStorage.
// Jalankan: node --test tests/dakwah-studio.test.mjs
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

// Mock localStorage untuk Node.
const store = new Map();
globalThis.localStorage = {
  getItem(key) { return store.has(key) ? store.get(key) : null; },
  setItem(key, value) { store.set(key, String(value)); },
  removeItem(key) { store.delete(key); },
  clear() { store.clear(); },
};

const { saveStudioResult, loadStudioResult, clearStudioResult, saveStudioInputs, loadStudioInputsWith } =
  await import('../src/lib/studio-save.ts');

test('Dakwah: simpan dan muat hasil', () => {
  store.clear();
  const out = '# Naskah Dakwah\n\n## Topik\nPuasa sunnah Senin Kamis';
  saveStudioResult('dakwah', out);
  assert.equal(loadStudioResult('dakwah'), out);
});

test('Dakwah: simpan dan muat input', () => {
  store.clear();
  saveStudioInputs('dakwah', { input: 'Puasa sunnah Senin Kamis' });
  const saved = loadStudioInputsWith('dakwah', { input: '' });
  assert.equal(saved.input, 'Puasa sunnah Senin Kamis');
});

test('Dakwah: hapus hasil', () => {
  store.clear();
  saveStudioResult('dakwah', 'x');
  clearStudioResult('dakwah');
  assert.equal(loadStudioResult('dakwah'), null);
});
