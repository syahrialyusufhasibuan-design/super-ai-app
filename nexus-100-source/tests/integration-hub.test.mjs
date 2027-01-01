// Uji hub integrasi utama
// Jalankan: node --test tests/integration-hub.test.mjs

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

const hub = await import('../src/lib/integration-hub.ts');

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

test('Hub: status integrasi', withBrowser(async (ls) => {
  const status = hub.getIntegrationStatus();
  assert.strictEqual(status.vault, 'none');
  assert.strictEqual(status.busActive, true);
  assert.strictEqual(status.studioConnections, 0);
}));

test('Hub: vault ready check', withBrowser(async (ls) => {
  assert.strictEqual(hub.isVaultReady(), false);
}));

test('Hub: sinkronkan hasil studio ke semua tempat', withBrowser(async (ls) => {
  await hub.syncStudioEverywhere('studio-a', { result: 42 });
  const raw = ls.getItem('superai.vault-data.studio:studio-a');
  assert.ok(raw, 'data harus tersimpan di vault');
}));

test('Hub: init integration', withBrowser(async (ls) => {
  // Tidak boleh throw
  hub.initIntegration();
  assert.ok(true);
}));