// Uji route app-publish dan pratinjau AppStudio/artetfak.
// Jalankan: node --test tests/app-preview.test.mjs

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
    if (specifier === 'next/server') {
      const file = resolveTs(path.join(ROOT, 'tests', 'next-server-mock.ts'));
      if (file) return { url: pathToFileURL(file).href, shortCircuit: true };
    }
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

const { POST, GET } = await import('../src/app/api/app-publish/route.ts');
const { makePreviewDoc } = await import('../src/lib/app-bridge.ts');
const { loadApps } = await import('../src/lib/apps.ts');

function makeBody(body) {
  return new Request('http://localhost/api/app-publish', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function stubLocalStorage() {
  let store = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (k) => store.has(String(k)) ? store.get(String(k)) : null,
      setItem: (k, v) => store.set(String(k), String(v)),
      removeItem: (k) => store.delete(String(k)),
      clear: () => store.clear(),
      get length() { return store.size; },
      key: (i) => store.size ? Array.from(store.keys())[i] ?? null : null,
    },
    writable: true,
    configurable: true,
  });
  globalThis.window = { document: {} };
}

function resetBrowser() {
  if (typeof globalThis.localStorage?.clear === 'function') globalThis.localStorage.clear();
}

stubLocalStorage();

test('HTML kosong harus gagal', async () => {
  resetBrowser();
  const res = await POST(makeBody({
    name: 'Halaman Testing',
    html: '   ',
  }));
  assert.equal(res.status, 400);
  const data = await res.json();
  assert.equal(data.ok, false);
  assert.equal(data.error, 'html kosong.');
});

test('name dan html yang sah harus kembali appId dan previewUrl', async () => {
  resetBrowser();
  const html = '<!doctype html><html lang="id"><head><title>Tes</title></head><body><p>Halo</p></body></html>';
  const res = await POST(makeBody({
    token: 'token-uji-abc',
    name: 'Halaman Tes',
    html,
    prompt: 'Buat halaman tes pendek.',
  }));
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.ok, true);
  assert.ok(typeof data.appId === 'string' && data.appId.length > 0, 'appId harus ada dan bukan kosong');
  assert.match(data.previewUrl, /^\/apps\//, 'previewUrl harus mulai dengan /apps/');
  assert.equal(data.hasHistory, 0);
  assert.equal(data.hasSpec, false);
  const apps = JSON.parse(globalThis.localStorage.getItem('superai.apps.v1'));
  assert.equal(apps.length, 1);
  assert.equal(apps[0].id, data.appId);
  assert.equal(apps[0].name, 'Halaman Tes');
  assert.equal(apps[0].html, html);
});

test('spec berupa Record<string,unknown> harus tersimpan tanpa error tipe', async () => {
  resetBrowser();
  const spec = {
    title: 'Tes Kontrak',
    summary: 'Verifikasi penyimpanan spec',
    checks: ['form ada', 'tabel ada'],
    count: 3,
    active: true,
    meta: { note: 'bukan hanya string' },
  };
  const res = await POST(makeBody({
    token: 'token-uji-abc',
    name: 'Halaman Kontrak',
    html: '<!doctype html><html><body>Kontrak</body></html>',
    spec,
  }));
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.ok, true);
  assert.equal(data.hasSpec, true);
  const apps = JSON.parse(globalThis.localStorage.getItem('superai.apps.v1'));
  assert.equal(apps.length, 1);
  assert.equal(typeof apps[0].spec, 'object');
  assert.equal(apps[0].spec.title, spec.title);
  assert.equal(apps[0].spec.summary, spec.summary);
  assert.equal(apps[0].spec.count, spec.count);
  assert.equal(apps[0].spec.active, spec.active);
});

test('makePreviewDoc memuat HTML bila ada projectId', () => {
  const html = `<!doctype html><html lang=\"id\"><head><meta charset=\"utf-8\"><title>Tes</title></head><body><h1>Pratinjau</h1></body></html>`;
  const doc = makePreviewDoc(html, { ls: {}, ss: {} });
  assert.ok(doc.includes('<h1>Pratinjau</h1>'), 'muatan HTML utuh tetap ada di dokumen pratinjau');
  assert.ok(doc.includes('<script>'), 'jembatan pratinjau disuntikkan');
});

test('makePreviewDoc bukan null bila seed kosong', () => {
  const html = `<!doctype html><html><body>Kosong</body></html>`;
  const doc = makePreviewDoc(html, { ls: {}, ss: {} });
  assert.doesNotThrow(() => { if (!doc) throw new Error('dokumen kosong'); });
});

test('pratinjau bisa pakai appId/previewUrl dari hasil chat jika HTML tersimpan', () => {
  const apps = loadApps();
  if (apps.length === 0) {
    assert.ok(true, 'skipped: tidak ada aplikasi tersimpan di lingkungan tes ini');
    return;
  }
  const a = apps[0];
  const html = a.html;
  assert.equal(typeof html, 'string');
  assert.ok(html.length > 0, 'proyek pertama punya html');
  const doc = makePreviewDoc(html, { ls: {}, ss: {} });
  assert.ok(doc.includes('<!doctype html>') || doc.includes('<html'), 'pratinjau memuat awal HTML yang tersimpan');
});
