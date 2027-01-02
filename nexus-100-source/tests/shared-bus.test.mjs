// Uji bus bersama: artefak seragam untuk studio, chat, dan AI, lengkap dengan lampiran.
// Jalankan: node --test tests/shared-bus.test.mjs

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
const shared = await import('../src/lib/shared-bus.ts');
const bus = await import('../src/lib/studio-data-bus.ts');
const bridge = await import('../src/lib/studio-connection-bridge.ts');
const studioSave = await import('../src/lib/studio-save.ts');
const busAttachments = await import('../src/lib/bus-attachments.ts');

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
const docMock = {
  addEventListener: (type, fn) => docTarget.addEventListener(type, fn),
  removeEventListener: (type, fn) => docTarget.removeEventListener(type, fn),
  dispatchEvent: (event) => docTarget.dispatchEvent(event),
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

test('Bus bersama: chat mengirim artefak dengan lampiran dan bisa dibaca', withBrowser(async () => {
  const sent = await shared.publishArtifact({
    from: 'chat',
    to: 'chat',
    type: 'chat',
    kind: 'chat',
    data: { role: 'user', content: 'Halo' },
    attachments: [{ name: 'catatan.txt', mime: 'text/plain', size: 12, text: 'isi lampiran' }],
  });
  assert.ok(sent, 'artefak harus terbit');
  assert.ok(sent.id);
  assert.strictEqual(sent.from, 'chat');
  assert.strictEqual(sent.type, 'chat');
  assert.strictEqual(sent.attachments.length, 1);
  assert.strictEqual(sent.attachments[0].name, 'catatan.txt');
  assert.strictEqual(sent.attachments[0].text, 'isi lampiran');

  const latest = await shared.getLatestArtifact('chat');
  assert.ok(latest);
  assert.strictEqual(latest.attachments.length, 1);
  const list = await shared.getSharedArtifacts({ to: 'chat' });
  assert.ok(list.length >= 1);
}));

test('Bus bersama: artefak terenkripsi saat brankas terbuka dan tetap terbaca', withBrowser(async (ls) => {
  await vault.createVault(PASS, { openrouterKey: 'sk-test' });
  await shared.publishArtifact({
    from: 'ai',
    to: 'chat',
    type: 'ai',
    kind: 'chat',
    data: { role: 'assistant', content: 'Jawaban rahasia' },
  });
  const raw = ls.getItem('superai.studio-bus.v1');
  assert.ok(raw && !raw.startsWith('['), 'bus harus tersimpan terenkripsi');
  const latest = await shared.getLatestArtifact('ai');
  assert.ok(latest);
  assert.match(latest.data, /Jawaban rahasia/);
  assert.deepStrictEqual(latest.attachments, []);
}));

test('Bus bersama: hasil studio otomatis membawa lampiran aktif studio', withBrowser(async () => {
  busAttachments.setScopeAttachments('dakwah', [
    { name: 'naskah.pdf', mime: 'application/pdf', size: 2048, text: 'isi naskah' },
  ]);
  studioSave.saveStudioResult('dakwah', 'Naskah uji bus bersama');
  let found = null;
  for (let i = 0; i < 40; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 10));
    found = await shared.getLatestArtifact('dakwah');
    if (found) break;
  }
  assert.ok(found, 'hasil studio harus masuk bus bersama');
  assert.strictEqual(found.type, 'result');
  assert.strictEqual(found.kind, 'studio');
  assert.strictEqual(found.attachments.length, 1);
  assert.strictEqual(found.attachments[0].name, 'naskah.pdf');

  // Jalur hasil lama tetap berfungsi.
  const latest = await bus.busGetLatest('dakwah');
  assert.ok(latest);
  assert.match(String(latest.data), /Naskah uji bus bersama/);
  busAttachments.clearScopeAttachments('dakwah');
}));

test('Bus bersama: tambah lampiran ke item yang sudah ada tanpa duplikat', withBrowser(async () => {
  const sent = await shared.publishArtifact({ from: 'chat', type: 'chat', kind: 'chat', data: { role: 'user', content: 'A' } });
  assert.ok(sent);
  const updated = await shared.addArtifactAttachments(sent.id, [
    { name: 'a.txt', mime: 'text/plain', size: 1, text: 'a' },
    { name: 'a.txt', mime: 'text/plain', size: 1, text: 'a' },
  ]);
  assert.ok(updated);
  assert.strictEqual(updated.attachments.length, 1);
  const again = await shared.addArtifactAttachments(sent.id, [{ name: 'b.txt', mime: 'text/plain', size: 2, text: 'b' }]);
  assert.strictEqual(again?.attachments.length, 2);
  const reread = await shared.getArtifact(sent.id);
  assert.strictEqual(reread?.attachments.length, 2);
}));

test('Bus bersama: sinkron ke layanan eksternal membawa metadata lampiran', withBrowser(async () => {
  bridge.saveStudioConnection({ studio: 'studio-a', service: 'github', enabled: true, lastSync: 0 });
  await shared.publishArtifact({
    from: 'studio-a',
    type: 'notification',
    kind: 'studio',
    data: { pesan: 'selesai' },
    attachments: [{ name: 'hasil.png', mime: 'image/png', size: 100 }],
  });
  const conn = bridge.getStudioConnection('studio-a', 'github');
  assert.ok(conn?.lastSync > 0);
  const atts = bridge.getStudioAttachments('studio-a', 'github');
  assert.strictEqual(atts.length, 1);
  assert.strictEqual(atts[0].name, 'hasil.png');
}));

test('Bus bersama: pendengar artefak menerima item baru', withBrowser(async () => {
  const got = [];
  const off = shared.onArtifact((artifact) => got.push(artifact), { from: 'ai' });
  try {
    await shared.publishArtifact({ from: 'ai', to: 'chat', type: 'ai', kind: 'chat', data: { content: 'halo' } });
    for (let i = 0; i < 30 && !got.length; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.ok(got.length >= 1, 'pendengar harus menerima artefak');
    assert.strictEqual(got[0].from, 'ai');
  } finally {
    off();
  }
}));

test('Bus bersama: lampiran besar dipotong dan data URL besar hanya metadata', withBrowser(async () => {
  const sent = await shared.publishArtifact({
    from: 'chat',
    type: 'chat',
    kind: 'chat',
    data: 'x',
    attachments: [
      { name: 'panjang.txt', mime: 'text/plain', text: 'a'.repeat(30_000) },
      { name: 'besar.png', mime: 'image/png', dataUrl: 'data:image/png;base64,' + 'b'.repeat(500_000) },
    ],
  });
  assert.ok(sent);
  const teks = sent.attachments.find((a) => a.name === 'panjang.txt');
  assert.strictEqual(teks.text.length, 20_000);
  const gambar = sent.attachments.find((a) => a.name === 'besar.png');
  assert.strictEqual(gambar.dataUrl, undefined);
  assert.strictEqual(gambar.mime, 'image/png');
}));
