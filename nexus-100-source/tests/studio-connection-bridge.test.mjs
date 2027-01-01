// Uji jembatan koneksi studio ke layanan eksternal
// Jalankan: node --test tests/studio-connection-bridge.test.mjs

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

const bridge = await import('../src/lib/studio-connection-bridge.ts');

class MockStorage {
  constructor() { this.map = new Map(); }
  get length() { return this.map.size; }
  key(i) { return Array.from(this.map.keys())[i] ?? null; }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) { this.map.set(String(k), String(v)); }
  removeItem(k) { this.map.delete(k); }
  clear() { this.map.clear(); }
}

const winMock = { document: {} };

function withBrowser(fn) {
  return async () => {
    const ls = new MockStorage();
    const prevLs = globalThis.localStorage;
    const prevWin = globalThis.window;
    globalThis.localStorage = ls;
    globalThis.window = winMock;
    try {
      await fn(ls);
    } finally {
      if (prevLs === undefined) delete globalThis.localStorage;
      else globalThis.localStorage = prevLs;
      if (prevWin === undefined) delete globalThis.window;
      else globalThis.window = prevWin;
    }
  };
}

test('Bridge: simpan koneksi studio', withBrowser(async (ls) => {
  bridge.saveStudioConnection({ studio: 'studio-a', service: 'github', enabled: true, lastSync: Date.now() });
  const conns = bridge.getStudioConnections();
  assert.strictEqual(conns.length, 1);
  assert.strictEqual(conns[0].studio, 'studio-a');
  assert.strictEqual(conns[0].service, 'github');
}));

test('Bridge: ambil koneksi studio ke layanan tertentu', withBrowser(async (ls) => {
  bridge.saveStudioConnection({ studio: 'studio-b', service: 'notion', enabled: true, lastSync: Date.now() });
  const conn = bridge.getStudioConnection('studio-b', 'notion');
  assert.notStrictEqual(conn, null);
  assert.strictEqual(conn?.service, 'notion');
}));

test('Bridge: koneksi tidak ditemukan', withBrowser(async (ls) => {
  const conn = bridge.getStudioConnection('nonexistent', 'slack');
  assert.strictEqual(conn, null);
}));

test('Bridge: sync ke layanan yang enabled', withBrowser(async (ls) => {
  bridge.saveStudioConnection({ studio: 'studio-c', service: 'github', enabled: true, lastSync: 0 });
  const ok = await bridge.syncStudioToService('studio-c', 'github', { result: 42 });
  assert.strictEqual(ok, true);
  const updated = bridge.getStudioConnection('studio-c', 'github');
  assert.ok(updated?.lastSync > 0);
}));

test('Bridge: sync ke layanan yang disabled gagal', withBrowser(async (ls) => {
  bridge.saveStudioConnection({ studio: 'studio-d', service: 'github', enabled: false, lastSync: 0 });
  const ok = await bridge.syncStudioToService('studio-d', 'github', { result: 42 });
  assert.strictEqual(ok, false);
}));

test('Bridge: ambil data dari layanan', withBrowser(async (ls) => {
  bridge.saveStudioConnection({ studio: 'studio-e', service: 'notion', enabled: true, lastSync: Date.now(), data: JSON.stringify({ content: 'hello' }) });
  const data = bridge.getStudioDataFromService('studio-e', 'notion');
  assert.notStrictEqual(data, null);
  assert.strictEqual(data?.content, 'hello');
}));