// Uji doc-export: PDF benar-benar menggambar logo, bukan hanya menyimpan objek gambar.
// Jalankan: node --test tests/pdf-logo.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import zlib from 'node:zlib';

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

function pdfHasImageDraw(bytes) {
  const raw = Buffer.from(bytes);
  const text = raw.toString('latin1');
  const streams = [...text.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)];
  return streams.some((m) => {
    let data = Buffer.from(m[1], 'latin1');
    try { data = zlib.inflateSync(data); } catch { /* stream mungkin tidak terkompresi */ }
    return /\/Image[^ ]*\s+Do\b/.test(data.toString('latin1'));
  });
}

test('buildPdfLibBytes dengan logo menggambar gambar di content stream', async () => {
  const doc = await import('../src/lib/doc-export.ts');
  const bytes = await doc.buildPdfLibBytes({ title: 'Judul', sections: [{ heading: 'Isi', body: 'Halo' }], logo });
  assert.ok(pdfHasImageDraw(bytes), 'content stream harus memuat perintah gambar /Image...Do');
});

test('buildPdfLibBytes tanpa logo tidak menggambar gambar', async () => {
  const doc = await import('../src/lib/doc-export.ts');
  const bytes = await doc.buildPdfLibBytes({ title: 'Judul', sections: [{ heading: 'Isi', body: 'Halo' }] });
  assert.ok(!pdfHasImageDraw(bytes), 'tanpa logo tidak boleh ada perintah gambar');
});