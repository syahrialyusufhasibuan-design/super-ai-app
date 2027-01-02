// Uji integrasi brankas dengan penyimpanan sensitif
// Jalankan: node --test tests/vault-integration.test.mjs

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
const vaultIntegration = await import('../src/lib/vault-integration.ts');
const store = await import('../src/lib/store.ts');

const PASS = 'frasa-sandi-uji-panjang';

class MockStorage {
  constructor() {
    this.map = new Map();
  }
  get length() {
    return this.map.size;
  }
  key(i) {
    return Array.from(this.map.keys())[i] ?? null;
  }
  getItem(k) {
    return this.map.has(k) ? this.map.get(k) : null;
  }
  setItem(k, v) {
    this.map.set(String(k), String(v));
  }
  removeItem(k) {
    this.map.delete(k);
  }
  clear() {
    this.map.clear();
  }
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

test('Vault integration: simpan data terenkripsi saat vault terbuka', withBrowser(async (ls) => {
  await vault.createVault(PASS, { openrouterKey: 'sk-test' });
  await vaultIntegration.vaultSave('test-key', { data: 'value' });
  const raw = ls.getItem('superai.vault-data.test-key');
  assert.ok(raw, 'harus ada data di localStorage');
  assert.ok(raw.includes(':'), 'harus memiliki format terenkripsi');
}));

test('Vault integration: pengaturan memakai satu sumber dan salinan vault lama diabaikan', withBrowser(async (ls) => {
  await vault.createVault(PASS, { openrouterKey: 'sk-test' });
  const before = store.loadSettingsBundle().settings;
  assert.equal(store.saveSettings({ ...before, provider: 'openrouter', temperature: 0.4 }, ['provider', 'temperature']), true);
  // Simpan berjalan serentak: localStorage langsung berisi pengaturan terbaru.
  const saved = JSON.parse(ls.getItem('superai.settings.v1'));
  assert.equal(saved.provider, 'openrouter');
  assert.equal(saved.temperature, 0.4);
  assert.equal(saved.openrouterKey, '', 'kunci rahasia tidak boleh ikut ke localStorage');
  assert.equal(ls.getItem('superai.vault-data.superai.settings.v1'), null, 'tidak boleh ada salinan pengaturan kedua');
  // Salinan lama dari versi sebelumnya tidak boleh menimpa pengaturan terbaru dan dibersihkan.
  ls.setItem('superai.vault-data.superai.settings.v1', JSON.stringify({ provider: 'lama', temperature: 0.9 }));
  const bundle = store.loadSettingsBundle();
  assert.equal(bundle.settings.provider, 'openrouter', 'pengaturan terbaru dari localStorage yang dipakai');
  assert.equal(bundle.settings.temperature, 0.4);
  assert.equal(bundle.settings.openrouterKey, 'sk-test', 'kunci rahasia tetap dari brankas');
  assert.equal(ls.getItem('superai.vault-data.superai.settings.v1'), null, 'salinan pengaturan lama dibersihkan');
}));

test('Vault integration: baca data terdekripsi saat vault terbuka', withBrowser(async (ls) => {
  await vault.createVault(PASS, { openrouterKey: 'sk-test' });
  await vaultIntegration.vaultSave('read-test', { secret: 'hello' });
  const result = await vaultIntegration.vaultRead('read-test');
  assert.notStrictEqual(result, null, 'harus dapat membaca data');
  assert.strictEqual(result?.secret, 'hello', 'data harus sesuai');
}));

test('Vault integration: tidak bisa baca data saat vault terkunci', withBrowser(async (ls) => {
  await vault.createVault(PASS, { openrouterKey: 'sk-test' });
  await vaultIntegration.vaultSave('locked-test', { secret: 'should-not-read' });
  vault.lockVault();
  const result = await vaultIntegration.vaultRead('locked-test');
  assert.strictEqual(result, null, 'tidak boleh bisa membaca data saat terkunci');
}));

test('Vault integration: plaintext fallback saat vault terkunci', withBrowser(async (ls) => {
  // Simulasi vault terkunci, langsung simpan JSON
  ls.setItem('superai.vault-data.plain-text', JSON.stringify({ ok: true }));
  const result = await vaultIntegration.vaultRead('plain-text');
  assert.notStrictEqual(result, null, 'harus bisa baca plaintext');
  assert.strictEqual(result?.ok, true, 'plaintext harus terbaca');
}));

test('Vault integration: hapus data dari vault', withBrowser(async (ls) => {
  await vault.createVault(PASS, { openrouterKey: 'sk-test' });
  await vaultIntegration.vaultSave('delete-test', { data: 'to-delete' });
  vaultIntegration.vaultDelete('delete-test');
  const raw = ls.getItem('superai.vault-data.delete-test');
  assert.strictEqual(raw, null, 'data harus dihapus');
}));

test('Vault integration: daftar kunci vault', withBrowser(async (ls) => {
  await vault.createVault(PASS, { openrouterKey: 'sk-test' });
  await vaultIntegration.vaultSave('key1', { data: 'a' });
  await vaultIntegration.vaultSave('key2', { data: 'b' });
  const keys = vaultIntegration.vaultListKeys();
  assert.ok(keys.includes('key1'), 'harus ada key1');
  assert.ok(keys.includes('key2'), 'harus ada key2');
}));