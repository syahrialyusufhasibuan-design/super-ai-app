// Uji daftar Studio AI & Agen: 205 referensi tetap utuh dan tidak ada nama atau id ganda.
// Jalankan: node --test tests/ai-studios.test.mjs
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

const { AI_STUDIOS } = await import('../src/lib/ai-studios.ts');
const { AI_REFERENCES } = await import('../src/lib/ai-references.ts');

const rapikan = (teks) => teks.toLowerCase().replace(/\s+/g, ' ').trim();

test('Studio AI & Agen punya 205 referensi unik tanpa nama atau id ganda', () => {
  assert.equal(AI_REFERENCES.length, 205, 'Jumlah referensi aplikasi AI harus 205');
  assert.equal(
    AI_STUDIOS.filter((item) => item.group === 'Referensi Aplikasi AI').length,
    205,
    'Semua referensi harus masuk daftar Studio AI & Agen',
  );

  const idGanda = AI_STUDIOS.map((item) => item.id).filter((id, i, arr) => arr.indexOf(id) !== i);
  assert.deepEqual(idGanda, [], 'Id studio tidak boleh ganda');

  const namaGanda = AI_STUDIOS.map((item) => rapikan(item.name)).filter((nama, i, arr) => arr.indexOf(nama) !== i);
  assert.deepEqual(namaGanda, [], 'Nama studio tidak boleh ganda');

  for (const ref of AI_REFERENCES) {
    assert.match(ref.id, /^ref-/, `Id referensi '${ref.name}' harus berawalan ref-`);
    assert.ok(
      AI_STUDIOS.some((item) => item.id === ref.id && item.name === ref.name),
      `Referensi '${ref.name}' harus ada di AI_STUDIOS`,
    );
  }
});
