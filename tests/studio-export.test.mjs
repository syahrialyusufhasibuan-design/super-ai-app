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

// Minimal DOM polyfill for downloadReport.
globalThis.URL = globalThis.URL || {};
globalThis.URL.createObjectURL = () => 'blob:mock';
globalThis.document = {
  createElement: () => ({ href: '', download: '', click() {}, remove() {} }),
  body: { appendChild() {} },
};

const logo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO7Zx2kAAAAASUVORK5CYII=';

test('exportDocx menghasilkan status ok', async () => {
  const mod = await import('../src/lib/studio-export.ts');
  const statuses = [];
  const res = await mod.exportDocx({ fileName: 'a.docx', text: 'Halo', judul: 'Judul', logo, setStatus: (m) => statuses.push(m), successLabel: 'OK' });
  assert.equal(res.ok, true);
  assert.ok(statuses.some((s) => s && s.kind === 'ok'));
});

test('exportPdf menghasilkan status ok', async () => {
  const mod = await import('../src/lib/studio-export.ts');
  const statuses = [];
  const res = await mod.exportPdf({ fileName: 'a.pdf', title: 'Judul', sections: [{ heading: 'Isi', body: 'Halo' }], logo, setStatus: (m) => statuses.push(m), successLabel: 'OK' });
  assert.equal(res.ok, true);
  assert.ok(statuses.some((s) => s && s.kind === 'ok'));
});

test('exportHtml menghasilkan status ok', async () => {
  const mod = await import('../src/lib/studio-export.ts');
  const statuses = [];
  const res = mod.exportHtml({ fileName: 'a.html', html: '<p>Halo</p>', setStatus: (m) => statuses.push(m), successLabel: 'OK' });
  assert.equal(res.ok, true);
  assert.ok(statuses.some((s) => s && s.kind === 'ok'));
});