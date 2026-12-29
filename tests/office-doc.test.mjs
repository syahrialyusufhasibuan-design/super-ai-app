// Uji office-doc: logo kop surat tersimpan di DOCX.
// Jalankan: node --test tests/office-doc.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import JSZip from 'jszip';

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

const logo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO7Zx2kAAAAASUVORK5CYII=';

test('teksKeDocx menyisipkan logo sebagai media dan relasi', async () => {
  const office = await import('../src/lib/office-doc.ts');
  const result = await office.teksKeDocx('Halo', 'Judul', logo);
  const zip = await JSZip.loadAsync(result.bytes);
  assert.ok(zip.file('word/media/image1.png'), 'media logo harus ada');
  const rels = await zip.file('word/_rels/document.xml.rels').async('string');
  assert.match(rels, /Id="rId2"/);
  const doc = await zip.file('word/document.xml').async('string');
  assert.match(doc, /r:embed="rId2"/);
  const types = await zip.file('[Content_Types].xml').async('string');
  assert.match(types, /Extension="png"/);
});

test('teksKeDocx tanpa logo tidak menyisipkan media', async () => {
  const office = await import('../src/lib/office-doc.ts');
  const result = await office.teksKeDocx('Halo', 'Judul');
  const zip = await JSZip.loadAsync(result.bytes);
  assert.equal(zip.file('word/media/image1.png'), null);
});