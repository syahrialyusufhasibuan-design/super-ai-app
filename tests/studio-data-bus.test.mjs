// Uji bus data antar studio
// Jalankan: node --test tests/studio-data-bus.test.mjs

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

const vault = await import('../src/lib/secret-vault.ts');
const bus = await import('../src/lib/studio-data-bus.ts');
const studioSave = await import('../src/lib/studio-save.ts');

const PASS = 'frasa-sandi-uji-panjang';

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
const docTarget = new EventTarget();
let visibility = 'visible';
const docMock = {
  addEventListener: (type, fn) => docTarget.addEventListener(type, fn),
  removeEventListener: (type, fn) => docTarget.removeEventListener(type, fn),
  dispatchEvent: (event) => docTarget.dispatchEvent(event),
  get visibilityState() { return visibility; },
  get hidden() { return visibility === 'hidden'; },
};
const winMock = {
  addEventListener: (type, fn, opts) => winTarget.addEventListener(type, fn, opts),
  removeEventListener: (type, fn) => winTarget.removeEventListener(type, fn),
  dispatchEvent: (event) => winTarget.dispatchEvent(event),
  document: docMock,
};

function withBrowser(fn) {
  return async () => {
    const ls = new MockStorage();
    const prevLs = globalThis.localStorage;
    const prevWin = globalThis.window;
    const prevDoc = globalThis.document;
    visibility = 'visible';
    globalThis.localStorage = ls;
    globalThis.window = winMock;
    globalThis.document = docMock;
    try {
      await fn(ls);
    } finally {
      if (prevLs === undefined) delete globalThis.localStorage;
      else globalThis.localStorage = prevLs;
      if (prevWin === undefined) delete globalThis.window;
      else globalThis.window = prevWin;
      if (prevDoc === undefined) delete globalThis.document;
      else globalThis.document = prevDoc;
      vault.lockVault();
      vault.closeVaultSync();
    }
  };
}

test('Bus: kirim dan baca data plaintext saat vault terkunci', withBrowser(async (ls) => {
  await bus.busSend({ from: 'studio-a', type: 'result', data: JSON.stringify({ msg: 'hello' }), timestamp: Date.now() });
  const read = await bus.busRead();
  assert.notStrictEqual(read, null);
  assert.strictEqual(read?.from, 'studio-a');
}));

test('Bus: kirim dan baca data terenkripsi saat vault terbuka', withBrowser(async (ls) => {
  await vault.createVault(PASS, { openrouterKey: 'sk-test' });
  await bus.busSend({ from: 'studio-a', type: 'result', data: JSON.stringify({ msg: 'secret' }), timestamp: Date.now() });
  const read = await bus.busRead();
  assert.notStrictEqual(read, null);
}));

test('Bus: kirim hasil studio dan baca latest', withBrowser(async (ls) => {
  await vault.createVault(PASS, { openrouterKey: 'sk-test' });
  const ok = await bus.busSendResult('studio-a', { result: 42 });
  assert.strictEqual(ok, true);
  const latest = await bus.busGetLatest('studio-a');
  assert.notStrictEqual(latest, null);
  assert.strictEqual(latest?.studio, 'studio-a');
}));

test('Bus: saveStudioResult otomatis mengirim hasil ke bus', withBrowser(async () => {
  studioSave.saveStudioResult('dakwah', 'Naskah uji bus');
  let latest = null;
  for (let i = 0; i < 30; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 10));
    latest = await bus.busGetLatest('dakwah');
    if (latest) break;
  }
  assert.ok(latest, 'saveStudioResult harus mengirim hasil ke bus');
  assert.strictEqual(latest.studio, 'dakwah');
  assert.match(String(latest.data), /Naskah uji bus/);

  // Simpan isi yang sama tidak menambah pesan ganda.
  studioSave.saveStudioResult('dakwah', 'Naskah uji bus');
  await new Promise((resolve) => setTimeout(resolve, 60));
  const history = await bus.busGetHistory();
  assert.strictEqual(history.filter((m) => m.from === 'dakwah').length, 1);
}));

test('Bus: history kosong saat tidak ada data', withBrowser(async (ls) => {
  const history = await bus.busGetHistory();
  assert.deepStrictEqual(history, []);
}));

test('Bus: tidak bisa baca encrypted data saat vault terkunci', withBrowser(async (ls) => {
  // Simulasi data terenkripsi (format iv:data)
  ls.setItem('superai.studio-bus.v1', 'AAAAAAAAAAAAAAAA:BBBBBBBBBBBBBBBB');
  const read = await bus.busRead();
  assert.strictEqual(read, null);
}));

test('Bus: plaintext tetap terbaca saat vault terkunci', withBrowser(async (ls) => {
  const msg = { from: 'test', type: 'result', data: JSON.stringify({ studio: 'test', data: 'hello', at: 123 }), timestamp: Date.now() };
  ls.setItem('superai.studio-bus.v1', JSON.stringify([msg]));
  const read = await bus.busRead();
  assert.notStrictEqual(read, null);
  assert.strictEqual(read?.from, 'test');
}));