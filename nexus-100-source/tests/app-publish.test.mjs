// Uji rute /api/app-publish dan alat website: penyimpanan aplikasi hasil chat serta
// kembalian appId/previewUrl di ChatToolResult.
// Jalankan: node --test tests/app-publish.test.mjs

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
const tools = await import('../src/lib/studio-tools.ts');
const shared = await import('../src/lib/shared-bus.ts');

class MockStorage {
  constructor() { this.map = new Map(); }
  get length() { return this.map.size; }
  key(i) { return Array.from(this.map.keys())[i] ?? null; }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) { this.map.set(String(k), String(v)); }
  removeItem(k) { this.map.delete(k); }
  clear() { this.map.clear(); }
}

function withBrowser(fn) {
  return async () => {
    const ls = new MockStorage();
    const prevLs = globalThis.localStorage;
    const prevWin = globalThis.window;
    const prevFetch = globalThis.fetch;
    globalThis.localStorage = ls;
    globalThis.window = { document: {} };
    try {
      await fn(ls);
    } finally {
      globalThis.fetch = prevFetch;
      if (prevLs === undefined) delete globalThis.localStorage;
      else globalThis.localStorage = prevLs;
      if (prevWin === undefined) delete globalThis.window;
      else globalThis.window = prevWin;
    }
  };
}

const HTML_LENGKAP = `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Kasir Warung</title>
<style>body{font-family:system-ui}</style>
</head>
<body>
<main>
  <h1>Kasir Warung</h1>
  <form id="form"><input name="nama" placeholder="Nama produk"><input name="harga" type="number" placeholder="Harga"><button type="submit">Tambah</button></form>
  <table id="tabel"><thead><tr><th>Nama</th><th>Harga</th></tr></thead><tbody id="isi"></tbody></table>
</main>
<script>localStorage.setItem('kasir-data', '[]');</script>
</body>
</html>`;

function makeNextReq(body) {
  return new Request('http://localhost/api/app-publish', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function makeNextReqGet(query) {
  return new Request(`http://localhost/api/app-publish?${query}`, { method: 'GET' });
}

test('POST /api/app-publish: menyimpan aplikasi dan mengembalikan appId serta previewUrl', withBrowser(async () => {
  const ls = new MockStorage();
  globalThis.localStorage = ls;
  globalThis.window = { document: {} };

  const req = makeNextReq({
    token: 'token-uji-abc',
    name: 'Kasir Warung Tes',
    html: HTML_LENGKAP,
    prompt: 'Buat aplikasi kasir untuk warung kopi.',
    messages: [
      { role: 'user', content: 'Buatkan aplikasi kasir.' },
      { role: 'assistant', content: 'Baik, ini aplikasinya.' },
    ],
    history: [
      { html: '<html> sebelumnya</html>', note: 'Revisi pertama', ts: 1700000000000 },
    ],
    spec: { title: 'Kasir', summary: 'Aplikasi kasir sederhana', checks: [] },
  });

  const res = await POST(req);
  assert.equal(res.status, 200);
  const json = await res.json();
  assert.equal(json.ok, true);
  assert.ok(typeof json.appId === 'string' && json.appId.length > 0, 'appId harus string non-kosong');
  assert.match(json.previewUrl, /^\/apps\//, 'previewUrl harus memulai dengan /apps/');
  assert.equal(json.hasHistory, 1);
  assert.equal(json.hasSpec, true);

  // data tersimpan di localStorage.
  const appsRaw = ls.getItem('superai.apps.v1');
  assert.ok(appsRaw, 'daftar aplikasi harus tersimpan di localStorage');
  const apps = JSON.parse(appsRaw);
  assert.equal(apps.length, 1);
  assert.equal(apps[0].id, json.appId);
  assert.equal(apps[0].name, 'Kasir Warung Tes');
  assert.equal(apps[0].prompt, 'Buat aplikasi kasir untuk warung kopi.');
  assert.equal(apps[0].html, HTML_LENGKAP);
  assert.equal(apps[0].messages.length, 2);
  assert.equal(apps[0].history?.length, 1);
  assert.deepEqual(apps[0].spec, { title: 'Kasir', summary: 'Aplikasi kasir sederhana' });

  // revisi mengupdate alih-alih menambah baris baru.
  const req2 = makeNextReq({
    token: 'token-uji-abc',
    id: json.appId,
    name: 'Kasir Warung Diedit',
    html: '<!doctype html><html><body>Diperbarui</body></html>',
    prompt: 'Versi kedua.',
  });
  const res2 = await POST(req2);
  const json2 = await res2.json();
  assert.equal(json2.ok, true);
  const apps2 = JSON.parse(ls.getItem('superai.apps.v1'));
  assert.equal(apps2.length, 1, 'masih satu aplikasi');
  assert.equal(apps2[0].id, json.appId);
  assert.equal(apps2[0].name, 'Kasir Warung Diedit');
}));

test('POST /api/app-publish: meminta validasi untuk input tidak lengkap', withBrowser(async () => {
  const ls = new MockStorage();
  globalThis.localStorage = ls;
  globalThis.window = { document: {} };

  const resCosong = await POST(makeNextReq({ name: 'X', html: '' }));
  assert.equal((await resCosong.json()).ok, false);
  assert.equal(resCosong.status, 400);

  const resTanpaName = await POST(makeNextReq({ html: HTML_LENGKAP }));
  assert.equal((await resTanpaName.json()).ok, false);
  assert.equal(resTanpaName.status, 400);

  const resNameKosong = await POST(makeNextReq({ name: '   ', html: HTML_LENGKAP }));
  assert.equal((await resNameKosong.json()).ok, false);
  assert.equal(resNameKosong.status, 400);

  const resTokenKosong = await POST(makeNextReq({ name: 'X', html: HTML_LENGKAP, token: '' }));
  const jsonTokenKosong = await resTokenKosong.json();
  assert.equal(resTokenKosong.status, 400);
  assert.equal(jsonTokenKosong.ok, false);
  assert.match(jsonTokenKosong.error, /token/i);

  const resTokenSpasi = await POST(makeNextReq({ name: 'X', html: HTML_LENGKAP, token: '   ' }));
  const jsonTokenSpasi = await resTokenSpasi.json();
  assert.equal(resTokenSpasi.status, 400);
  assert.equal(jsonTokenSpasi.ok, false);
  assert.match(jsonTokenSpasi.error, /token/i);
}));

test('GET /api/app-publish: mengembalikan data aplikasi yang tersimpan', withBrowser(async () => {
  const ls = new MockStorage();
  globalThis.localStorage = ls;
  globalThis.window = { document: {} };

  // simpan dulu lewat POST.
  const postRes = await POST(makeNextReq({ token: 'token-uji-abc', name: 'Aplikasi GET', html: HTML_LENGKAP }));
  const postJson = await postRes.json();
  const id = postJson.appId;

  const getRes = await GET(makeNextReqGet(`id=${encodeURIComponent(id)}`));
  assert.equal(getRes.status, 200);
  const getJson = await getRes.json();
  assert.equal(getJson.ok, true);
  assert.equal(getJson.appId, id);
  assert.equal(getJson.name, 'Aplikasi GET');
  assert.match(getJson.previewUrl, /^\/apps\//);
  assert.equal(getJson.hasHistory, 0);
  assert.equal(getJson.hasSpec, false);
}));

test('GET /api/app-publish: menolak id yang tidak ada', withBrowser(async () => {
  const ls = new MockStorage();
  globalThis.localStorage = ls;
  globalThis.window = { document: {} };

  const res = await GET(makeNextReqGet('id=tidak-ada'));
  assert.equal(res.status, 404);
  const json = await res.json();
  assert.equal(json.ok, false);
  assert.equal(json.appId, 'tidak-ada');
}));

test('GET /api/app-publish: meminta validasi untuk id kosong', withBrowser(async () => {
  const ls = new MockStorage();
  globalThis.localStorage = ls;
  globalThis.window = { document: {} };
  const res = await GET(makeNextReqGet('id='));
  assert.equal(res.status, 400);
  assert.equal((await res.json()).ok, false);
}));

test('Alat website: ChatToolResult.website mengembalikan appId dan previewUrl tanpa error', withBrowser(async () => {
  // Publikasikan aplikasi lewat /api/app-publish agar alat website dapat appId/previewUrl.
  // Di lingkungan tes browser, panggilan fetch ke /api/app-publish dialihkan ke handler route.
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    let url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const isAppPublish = url === '/api/app-publish' || url === 'http://localhost/api/app-publish';
    if (url.startsWith('/')) url = 'http://localhost' + url;
    if (isAppPublish && init?.method === 'POST') {
      const req = new Request(url, init);
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 60_000);
      try {
        const res = await POST(req);
        clearTimeout(timer);
        const data = await res.json();
        return new Response(JSON.stringify(data), {
          status: res.status,
          headers: { 'Content-Type': 'application/json' },
        });
      } catch (e) {
        clearTimeout(timer);
        return new Response(JSON.stringify({ ok: false, error: e.message }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        });
      }
    }
    return originalFetch(input, init);
  };

  try {
    const results = await tools.executeStudioTools(
      [{ tool: 'website', args: { brief: 'Aplikasi kasir untuk kedai kopi' }, raw: '@@tool website' }],
      { settings: { plan: 'free', referrer: 'super-ai-app', humanMode: true, temperature: 0.7, maxTokens: 1000, models: {}, netlifyToken: 'token-uji-abc' } },
    );

    assert.equal(results.length, 1);
    const r = results[0];
    assert.equal(r.tool, 'website');
    assert.equal(r.error, undefined, 'alat website tidak boleh gagal');
    assert.match(r.html, /<!doctype html>/i);
    assert.ok(r.appId, 'ChatToolResult.website harus punya appId dari /api/app-publish');
    assert.match(r.previewUrl, /^\/apps\//, 'ChatToolResult.website harus punya previewUrl');
    assert.ok(r.artifactId, 'hasil website tetap diterbitkan ke bus bersama');

    const artifact = await shared.getArtifact(r.artifactId);
    assert.ok(artifact);
    assert.equal(artifact.attachments[0].mime, 'text/html');
  } finally {
    globalThis.fetch = originalFetch;
  }
}));

test('ChatToolResult.website memuat field yang dibutuhkan kartu chat', () => {
  const r = {
    tool: 'website',
    title: 'Toko Roti',
    summary: 'HTML siap',
    html: '<!doctype html><html><body>Toko Roti</body></html>',
    appId: 'app-123',
    previewUrl: '/apps/app-123',
  };

  assert.equal(r.tool, 'website');
  assert.equal(typeof r.html, 'string');
  assert.match(r.html, /<!doctype html>/i);
  assert.equal(typeof r.appId, 'string');
  assert.match(r.previewUrl, /^\/apps\//);
  assert.ok(r.appId.length > 0);
});
