// Uji riwayat versi dan undo antar-sesi untuk hasil studio tersimpan.
// Jalankan: node --test tests/studio-history.test.mjs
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

const store = new Map();
globalThis.localStorage = {
  getItem(key) { return store.has(key) ? store.get(key) : null; },
  setItem(key, value) { store.set(key, String(value)); },
  removeItem(key) { store.delete(key); },
  clear() { store.clear(); },
};

const {
  saveStudioResult,
  loadStudioResult,
  loadStudioHistory,
  undoStudioResult,
  restoreStudioVersion,
  hapusHasilLamaSimpanan,
  recordStudioHistory,
  registerStudioHistoryAdapter,
  MAX_VERSIONS_PER_STUDIO,
} = await import('../src/lib/studio-save.ts');

test('Riwayat: menyimpan versi lama saat hasil ditimpa dan mengabaikan simpan ulang isi sama', () => {
  store.clear();
  saveStudioResult('dakwah', 'Versi A');
  assert.equal(loadStudioHistory('dakwah').length, 0);
  saveStudioResult('dakwah', 'Versi A');
  assert.equal(loadStudioHistory('dakwah').length, 0);
  saveStudioResult('dakwah', 'Versi B');
  assert.equal(loadStudioResult('dakwah'), 'Versi B');
  const history = loadStudioHistory('dakwah');
  assert.equal(history.length, 1);
  assert.equal(history[0].data, 'Versi A');
});

test('Riwayat: undo bertahap mundur ke versi sebelumnya', () => {
  store.clear();
  saveStudioResult('klipper', 'Satu');
  saveStudioResult('klipper', 'Dua');
  saveStudioResult('klipper', 'Tiga');
  assert.equal(undoStudioResult('klipper'), 'Dua');
  assert.equal(loadStudioResult('klipper'), 'Dua');
  assert.equal(undoStudioResult('klipper'), 'Satu');
  assert.equal(loadStudioResult('klipper'), 'Satu');
  assert.equal(undoStudioResult('klipper'), null);
});

test('Riwayat: pulihkan versi lama mencatat hasil saat ini agar bisa dibatalkan', () => {
  store.clear();
  saveStudioResult('creative', 'A');
  saveStudioResult('creative', 'B');
  saveStudioResult('creative', 'C');
  // Riwayat sekarang: [B, A]
  assert.equal(loadStudioHistory('creative')[0].data, 'B');
  assert.equal(restoreStudioVersion('creative', 1), 'A');
  assert.equal(loadStudioResult('creative'), 'A');
  const history = loadStudioHistory('creative');
  assert.equal(history[0].data, 'C');
  assert.equal(history.some((v) => v.data === 'B'), true);
  assert.equal(history.some((v) => v.data === 'A'), false);
});

test('Riwayat: dibatasi per studio dan melewati data terlalu besar', () => {
  store.clear();
  for (let i = 0; i < MAX_VERSIONS_PER_STUDIO + 4; i += 1) saveStudioResult('tool', `Isi ${i}`);
  const history = loadStudioHistory('tool');
  assert.equal(history.length, MAX_VERSIONS_PER_STUDIO);
  assert.equal(history[0].data, `Isi ${MAX_VERSIONS_PER_STUDIO + 2}`);

  store.clear();
  saveStudioResult('besar', 'kecil');
  saveStudioResult('besar', 'x'.repeat(300_000));
  // Versi lama (kecil) tetap tercatat; versi raksasa tidak ikut disimpan ke riwayat.
  assert.deepEqual(loadStudioHistory('besar').map((v) => v.data), ['kecil']);
  saveStudioResult('besar', 'y'.repeat(300_000));
  assert.deepEqual(loadStudioHistory('besar').map((v) => v.data), ['kecil']);
});

test('Riwayat: hapus semua hasil ikut membersihkan riwayat', () => {
  store.clear();
  saveStudioResult('ads', 'Lama');
  saveStudioResult('ads', 'Baru');
  assert.equal(loadStudioHistory('ads').length, 1);
  hapusHasilLamaSimpanan();
  assert.equal(loadStudioResult('ads'), null);
  assert.equal(loadStudioHistory('ads').length, 0);
});

test('Riwayat: recordStudioHistory mencatat versi lama tanpa menulis hasil utama', () => {
  store.clear();
  recordStudioHistory('chatai', 'Percakapan lama');
  recordStudioHistory('chatai', 'Percakapan lama');
  assert.equal(loadStudioResult('chatai'), null);
  assert.deepEqual(loadStudioHistory('chatai').map((v) => v.data), ['Percakapan lama']);
  recordStudioHistory('chatai', '');
  assert.deepEqual(loadStudioHistory('chatai').map((v) => v.data), ['Percakapan lama']);
});

test('Riwayat: adaptor penyimpanan sendiri dipakai untuk undo dan pulihkan', () => {
  store.clear();
  let milikSendiri = 'Isi B';
  let ditulis = [];
  const lepas = registerStudioHistoryAdapter('aicode', {
    read: () => milikSendiri,
    write: (data) => {
      milikSendiri = data;
      ditulis.push(data);
    },
  });
  try {
    recordStudioHistory('aicode', 'Isi A');
    assert.equal(undoStudioResult('aicode'), 'Isi A');
    assert.equal(milikSendiri, 'Isi A');
    assert.deepEqual(ditulis, ['Isi A']);
    // Hasil utama di penyimpanan umum tidak tersentuh.
    assert.equal(loadStudioResult('aicode'), null);
    assert.equal(loadStudioHistory('aicode').length, 0);

    recordStudioHistory('aicode', 'Isi X');
    recordStudioHistory('aicode', 'Isi Y');
    assert.deepEqual(loadStudioHistory('aicode').map((v) => v.data), ['Isi Y', 'Isi X']);
    assert.equal(milikSendiri, 'Isi A');
    assert.equal(restoreStudioVersion('aicode', 1), 'Isi X');
    assert.equal(milikSendiri, 'Isi X');
    // Hasil saat ini (Isi A) dicatat ke riwayat agar pemulihan bisa dibatalkan.
    assert.deepEqual(loadStudioHistory('aicode').map((v) => v.data), ['Isi A', 'Isi Y']);
  } finally {
    lepas();
  }
});
