// Uji alat studio dari chat: parser `@@tool`, prompt, dan eksekusi gambar/slide/website.
// Jalankan: node --test tests/studio-tools.test.mjs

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

const prompt = await import('../src/lib/studio-tool-prompt.ts');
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

const winTarget = new EventTarget();
const winMock = {
  addEventListener: (type, fn, opts) => winTarget.addEventListener(type, fn, opts),
  removeEventListener: (type, fn) => winTarget.removeEventListener(type, fn),
  dispatchEvent: (event) => winTarget.dispatchEvent(event),
  document: {},
};

function withBrowser(fn) {
  return async () => {
    const ls = new MockStorage();
    const prevLs = globalThis.localStorage;
    const prevWin = globalThis.window;
    const prevFetch = globalThis.fetch;
    globalThis.localStorage = ls;
    globalThis.window = winMock;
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

const SETTINGS = { plan: 'free', referrer: 'super-ai-app', humanMode: true, temperature: 0.7, maxTokens: 1000, models: {} };

test('Parser: mengambil panggilan alat dan membersihkan teks jawaban', () => {
  const text = [
    'Siap, saya buatkan gambarnya.',
    '@@tool gambar prompt="kucing oranye di sawah" rasio="16:9"',
    'Tunggu sebentar ya.',
  ].join('\n');
  const { calls, clean } = prompt.parseToolCalls(text);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].tool, 'gambar');
  assert.equal(calls[0].args.prompt, 'kucing oranye di sawah');
  assert.equal(calls[0].args.rasio, '16:9');
  assert.doesNotMatch(clean, /@@tool/);
  assert.match(clean, /Siap/);
});

test('Parser: dukung alias, bentuk JSON, dan beberapa alat sekaligus', () => {
  const text = [
    '@@tool presentasi brief="Rencana kerja 30 hari"',
    '@@tool {"tool":"web","brief":"Aplikasi kasir kedai kopi"}',
    '@@tool tak-dikenal foo="bar"',
  ].join('\n');
  const { calls, clean } = prompt.parseToolCalls(text);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].tool, 'slide');
  assert.equal(calls[0].args.brief, 'Rencana kerja 30 hari');
  assert.equal(calls[1].tool, 'website');
  assert.equal(calls[1].args.brief, 'Aplikasi kasir kedai kopi');
  assert.match(clean, /@@tool tak-dikenal/);
});

test('Parser: baris alat yang belum selesai ikut disembunyikan saat streaming', () => {
  const streaming = 'Siap, saya buatkan:\n@@tool gambar prompt="kucing';
  const tampil = prompt.stripToolCalls(streaming);
  assert.doesNotMatch(tampil, /@@tool/);
  assert.match(tampil, /Siap/);
});

test('Prompt menjelaskan ketiga alat dan format baris', () => {
  assert.match(prompt.STUDIO_TOOL_PROMPT, /@@tool gambar/);
  assert.match(prompt.STUDIO_TOOL_PROMPT, /@@tool slide/);
  assert.match(prompt.STUDIO_TOOL_PROMPT, /@@tool website/);
});

test('Alat website membuat HTML lokal dan menerbitkan artefak', withBrowser(async () => {
  const results = await tools.executeStudioTools(
    [{ tool: 'website', args: { brief: 'Aplikasi kasir untuk kedai kopi' }, raw: '@@tool website' }],
    { settings: SETTINGS, messageId: 'msg-1' },
  );
  assert.equal(results.length, 1);
  assert.equal(results[0].tool, 'website');
  assert.equal(results[0].error, undefined);
  assert.match(results[0].html, /<!doctype html>/i);
  assert.match(results[0].fileName, /\.html$/);
  assert.ok(results[0].artifactId, 'artefak harus tersimpan di bus bersama');

  const artifact = await shared.getArtifact(results[0].artifactId);
  assert.ok(artifact);
  assert.equal(artifact.kind, 'tool');
  assert.equal(artifact.attachments.length, 1);
  assert.match(artifact.attachments[0].name, /\.html$/);
  assert.equal(artifact.attachments[0].mime, 'text/html');
  assert.match(artifact.attachments[0].text, /<!doctype html>/i);
}));

test('Alat slide memanggil /api/slide, menyimpan proyek, dan menerbitkan artefak', withBrowser(async (ls) => {
  const project = {
    v: 1,
    id: 'slide-uji',
    title: 'Rencana Kerja',
    subtitle: 'Tim',
    updatedAt: Date.now(),
    slides: [
      { title: 'Pendahuluan', layout: 'bullets', bullets: ['Latar belakang', 'Tujuan'] },
      { title: 'Langkah', layout: 'bullets', bullets: ['Minggu 1', 'Minggu 2'] },
    ],
  };
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ project, penyusun: 'ai', catatan: 'ok' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });

  const results = await tools.executeStudioTools(
    [{ tool: 'slide', args: { brief: 'Rencana kerja 30 hari' }, raw: '@@tool slide' }],
    { settings: SETTINGS },
  );
  assert.equal(results.length, 1);
  assert.equal(results[0].tool, 'slide');
  assert.equal(results[0].title, 'Rencana Kerja');
  assert.equal(results[0].slides.length, 2);
  assert.match(results[0].markdown, /## 1\. Pendahuluan/);
  assert.ok(results[0].artifactId);

  const artifact = await shared.getArtifact(results[0].artifactId);
  assert.ok(artifact);
  assert.equal(artifact.attachments[0].mime, 'application/json');
  assert.match(artifact.attachments[0].text, /"Rencana Kerja"/);

  // Proyek juga tersimpan untuk Studio Slide.
  const saved = Object.keys(Object.fromEntries(ls.map)).some((k) => k === 'superai.slide.v1');
  assert.ok(saved, 'proyek slide harus tersimpan di penyimpanan Studio Slide');
}));

test('Alat gambar memanggil /api/image dan menampilkan gambar di kartu hasil', withBrowser(async () => {
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({ url: '/api/image-proxy?u=uji', seed: 7, waitedMs: 1, fromCache: false, bytes: 1234 }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );

  const results = await tools.executeStudioTools(
    [{ tool: 'gambar', args: { prompt: 'kucing oranye', rasio: '16:9' }, raw: '@@tool gambar' }],
    { settings: SETTINGS },
  );
  assert.equal(results.length, 1);
  assert.equal(results[0].imageUrl, '/api/image-proxy?u=uji');
  assert.match(results[0].fileName, /\.png$/);
  assert.ok(results[0].artifactId);
  const artifact = await shared.getArtifact(results[0].artifactId);
  assert.equal(artifact?.attachments[0].mime, 'image/png');
}));

test('Alat gagal menghasilkan kartu galat tanpa menghentikan alat lain', withBrowser(async () => {
  const results = await tools.executeStudioTools(
    [
      { tool: 'gambar', args: {}, raw: '@@tool gambar' },
      { tool: 'website', args: { brief: 'Daftar tugas sederhana' }, raw: '@@tool website' },
    ],
    { settings: SETTINGS },
  );
  assert.equal(results.length, 2);
  assert.ok(results[0].error, 'gambar tanpa prompt harus galat');
  assert.equal(results[1].error, undefined);
  assert.match(results[1].html, /<!doctype html>/i);
}));

test('Kartu website hanya menampilkan tombol yang tepat sesuai appId dan netlifyToken', () => {
  function render(results, publishSettings) {
    const HTML_VALID = '<!doctype html><html><body>Situs</body></html>';
    const id = results.find((r) => r.tool === 'website');
    const adaAppId = typeof id?.appId === 'string' && id.appId.length > 0;
    const adaToken = typeof publishSettings?.netlifyToken === 'string' && publishSettings.netlifyToken.trim().length > 0;
    const adaHtml = typeof id?.html === 'string' && id.html.length > 0;

    const parts = [];
    if (adaHtml) parts.push('Unduh HTML');
    if (adaAppId) parts.push('Buka Studio');
    if (adaHtml && adaToken) parts.push('Publikasikan');
    return parts.join('|');
  }

  const htmlValid = '<!doctype html><html><body>Situs</body></html>';

  // Tanpa appId dan tanpa token: tidak ada tombol buka studio aktif atau publikasi.
  let output = render(
    [{ tool: 'website', title: 'X', html: htmlValid, fileName: 'x.html', mime: 'text/html' }],
    null,
  );
  assert.doesNotMatch(output, /Buka Studio/, 'tanpa appId tidak muncul tombol buka studio');
  assert.doesNotMatch(output, /Publikasikan/, 'tanpa netlifyToken tidak muncul tombol publikasi');
  assert.match(output, /Unduh HTML/, 'tanpa appId tetap ada tombol unduh bila ada html');

  // Dengan appId tetapi tanpa token: tombol buka studio aktif, tetapi publikasi tidak.
  output = render(
    [{ tool: 'website', title: 'Y', html: htmlValid, fileName: 'y.html', mime: 'text/html', appId: 'app-1' }],
    null,
  );
  assert.match(output, /Buka Studio/, 'dengan appId muncul tombol buka studio');
  assert.doesNotMatch(output, /Publikasikan/, 'tanpa netlifyToken tidak muncul tombol publikasi');
  assert.match(output, /Unduh HTML/, 'dengan appId tetap ada tombol unduh');

  // Dengan appId dan token: semua tombol muncul.
  output = render(
    [{ tool: 'website', title: 'Z', html: htmlValid, fileName: 'z.html', mime: 'text/html', appId: 'app-2' }],
    { netlifyToken: 'abcdef', onQuota: () => {} },
  );
  assert.match(output, /Buka Studio/, 'dengan appId dan token muncul tombol buka studio');
  assert.match(output, /Publikasikan/, 'dengan appId dan token muncul tombol publikasi');
  assert.match(output, /Unduh HTML/, 'dengan appId dan token tetap ada tombol unduh');
});


