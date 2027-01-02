// Uji bahwa publishAppFromChat mengembalikan null tanpa error bila settings.netlifyToken kosong.
// Jalankan: node --test tests/netlify-null.test.mjs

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

const { executeStudioTools } = await import('../src/lib/studio-tools.ts');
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

/** Stub peramban minimal agar bus artefak bisa menyimpan hasil di localStorage. */
function withBrowser(fn) {
  return async () => {
    const prevLs = globalThis.localStorage;
    const prevWin = globalThis.window;
    globalThis.localStorage = new MockStorage();
    globalThis.window = winMock;
    try {
      await fn();
    } finally {
      if (prevLs === undefined) delete globalThis.localStorage;
      else globalThis.localStorage = prevLs;
      if (prevWin === undefined) delete globalThis.window;
      else globalThis.window = prevWin;
    }
  };
}

async function assertHtmlDanArtefak(r) {
  assert.ok(typeof r.html === 'string' && r.html.trim().length > 0, 'html website tetap ada walau token kosong');
  assert.match(r.html, /<!doctype html>/i, 'html website tetap dokumen lengkap');
  assert.ok(typeof r.artifactId === 'string' && r.artifactId.length > 0, 'artefak HTML tetap diterbitkan walau token kosong');
  const artifact = await shared.getArtifact(r.artifactId);
  assert.ok(artifact, 'artefak harus tersimpan di bus bersama');
  assert.equal(artifact.kind, 'tool');
  assert.equal(artifact.attachments.length, 1, 'artefak harus membawa satu lampiran HTML');
  assert.equal(artifact.attachments[0].mime, 'text/html');
  assert.match(artifact.attachments[0].text, /<!doctype html>/i);
}

test('publish tanpa netlifyToken tidak gagal dan kartu tetap punya html serta artefak', withBrowser(async () => {
  const results = await executeStudioTools(
    [{ tool: 'website', args: { brief: 'Halaman profil kecil' }, raw: '@@tool website' }],
    {
      settings: {
        plan: 'free',
        referrer: 'super-ai-app',
        humanMode: true,
        temperature: 0.7,
        maxTokens: 1000,
        models: {},
        netlifyToken: '',
      },
      onQuota: (ms) => {},
    },
  );

  assert.equal(results.length, 1);
  const r = results[0];
  assert.equal(r.tool, 'website');
  assert.equal(r.error, undefined, 'alat website tidak boleh gagal sekadar karena token kosong');
  assert.equal(r.appId, undefined, 'tanpa token, appId tidak diisi');
  assert.equal(r.previewUrl, undefined, 'tanpa token, previewUrl tidak diisi');
  await assertHtmlDanArtefak(r);
  assert.match(r.summary, /token/i, 'ringkasan kartu memuat pesan penolakan token yang jelas');
}));

test('publish dengan settings null pun tidak menimbulkan error', withBrowser(async () => {
  const results = await executeStudioTools(
    [{ tool: 'website', args: { brief: 'Halaman profil kecil' }, raw: '@@tool website' }],
    {
      settings: {
        plan: 'free',
        referrer: 'super-ai-app',
        humanMode: true,
        temperature: 0.7,
        maxTokens: 1000,
        models: {},
        netlifyToken: null,
      },
      onQuota: (ms) => {},
    },
  );

  assert.equal(results.length, 1);
  const r = results[0];
  assert.equal(r.tool, 'website');
  assert.equal(r.error, undefined, 'alat website tidak boleh gagal dengan settings null');
  assert.equal(r.appId, undefined, 'tanpa token, appId tidak diisi');
  assert.equal(r.previewUrl, undefined, 'tanpa token, previewUrl tidak diisi');
  await assertHtmlDanArtefak(r);
  assert.match(r.summary, /token/i, 'ringkasan kartu memuat pesan penolakan token yang jelas');
}));
