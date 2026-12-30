// Uji antrean permintaan chat saat offline: simpan, kirim berurutan, dan tahan saat koneksi putus.
// Jalankan: node --test tests/offline-queue.test.mjs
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

const {
  OFFLINE_QUEUE_KEY,
  loadOfflineQueue,
  enqueueChat,
  removeQueuedChat,
  queuedForConversation,
  subscribeOfflineQueue,
  flushOfflineQueue,
} = await import('../src/lib/offline-queue.ts');

class FakeStorage {
  map = new Map();
  getItem(key) {
    return this.map.has(key) ? this.map.get(key) : null;
  }
  setItem(key, value) {
    this.map.set(key, String(value));
  }
  removeItem(key) {
    this.map.delete(key);
  }
  clear() {
    this.map.clear();
  }
}

function pasangLingkungan() {
  globalThis.localStorage = new FakeStorage();
  const target = new EventTarget();
  globalThis.window = {
    addEventListener: (type, fn) => target.addEventListener(type, fn),
    removeEventListener: (type, fn) => target.removeEventListener(type, fn),
    dispatchEvent: (event) => target.dispatchEvent(event),
  };
  return target;
}

function antrean(id, conversationId = 'conv-1', text = 'Halo') {
  return {
    id,
    conversationId,
    createdAt: Date.now(),
    body: {
      messages: [{ role: 'user', content: text }],
      mode: 'chat',
      settings: {},
    },
  };
}

test('Antrean offline: permintaan disimpan berurutan dan bisa dibaca per percakapan', () => {
  pasangLingkungan();
  assert.equal(enqueueChat(antrean('a', 'conv-1', 'Pertama')), true);
  assert.equal(enqueueChat(antrean('b', 'conv-2', 'Kedua')), true);
  assert.equal(enqueueChat(antrean('c', 'conv-1', 'Ketiga')), true);

  const semua = loadOfflineQueue();
  assert.deepEqual(semua.map((x) => x.id), ['a', 'b', 'c']);
  assert.equal(semua[0].body.messages[0].content, 'Pertama');
  assert.deepEqual(queuedForConversation('conv-1').map((x) => x.id), ['a', 'c']);
  assert.equal(JSON.parse(globalThis.localStorage.getItem(OFFLINE_QUEUE_KEY)).length, 3);

  removeQueuedChat('b');
  assert.deepEqual(loadOfflineQueue().map((x) => x.id), ['a', 'c']);
});

test('Antrean offline: data rusak di penyimpanan tidak memblokir antrean', () => {
  pasangLingkungan();
  globalThis.localStorage.setItem(OFFLINE_QUEUE_KEY, 'bukan json');
  assert.deepEqual(loadOfflineQueue(), []);
  globalThis.localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify([{ id: 'rusak' }, antrean('baik')]));
  assert.deepEqual(loadOfflineQueue().map((x) => x.id), ['baik']);
});

test('Antrean offline: perubahan antrean memberi tahu pendengar dan menyimpan ke localStorage', () => {
  const target = pasangLingkungan();
  let dipanggil = 0;
  const lepas = subscribeOfflineQueue(() => {
    dipanggil += 1;
  });
  enqueueChat(antrean('a'));
  assert.equal(dipanggil >= 1, true);
  assert.equal(loadOfflineQueue().length, 1);
  lepas();
  globalThis.window.dispatchEvent(new Event('superai:offline-queue'));
  const sesudahLepas = dipanggil;
  target.dispatchEvent(new Event('superai:offline-queue'));
  assert.equal(dipanggil, sesudahLepas, 'pendengar yang dilepas tidak boleh dipanggil lagi');
});

test('Antrean offline: flush mengirim semua item berurutan lalu mengosongkan antrean', async () => {
  pasangLingkungan();
  enqueueChat(antrean('a'));
  enqueueChat(antrean('b'));

  const dikirim = [];
  const hasil = await flushOfflineQueue(async (item) => {
    dikirim.push(item.id);
    return { ok: true, text: `jawaban ${item.id}` };
  });

  assert.deepEqual(dikirim, ['a', 'b']);
  assert.deepEqual(hasil, { sent: 2, failed: 0, remaining: 0 });
  assert.deepEqual(loadOfflineQueue(), []);
  assert.equal(globalThis.localStorage.getItem(OFFLINE_QUEUE_KEY), null);
});

test('Antrean offline: ganggu koneksi menahan item dan sisa antrean untuk percobaan berikutnya', async () => {
  pasangLingkungan();
  enqueueChat(antrean('a'));
  enqueueChat(antrean('b'));

  const dikirim = [];
  const gagal = await flushOfflineQueue(async (item) => {
    dikirim.push(item.id);
    return { ok: false, network: true, error: 'Server tidak dapat dihubungi' };
  });

  assert.deepEqual(dikirim, ['a'], 'item kedua tidak dicoba setelah koneksi putus');
  assert.deepEqual(gagal, { sent: 0, failed: 0, remaining: 2 });
  assert.deepEqual(loadOfflineQueue().map((x) => x.id), ['a', 'b']);

  // Saat koneksi kembali, kedua item terkirim berurutan.
  const pulih = [];
  const hasil = await flushOfflineQueue(async (item) => {
    pulih.push(item.id);
    return { ok: true, text: 'ok' };
  });
  assert.deepEqual(pulih, ['a', 'b']);
  assert.deepEqual(hasil, { sent: 2, failed: 0, remaining: 0 });
  assert.deepEqual(loadOfflineQueue(), []);
});

test('Antrean offline: saat offline tidak ada yang dikirim, antrean tetap utuh', async () => {
  pasangLingkungan();
  enqueueChat(antrean('a'));

  let dipanggil = 0;
  const hasil = await flushOfflineQueue(
    async () => {
      dipanggil += 1;
      return { ok: true };
    },
    { isOnline: () => false },
  );

  assert.equal(dipanggil, 0);
  assert.deepEqual(hasil, { sent: 0, failed: 0, remaining: 1 });
  assert.deepEqual(loadOfflineQueue().map((x) => x.id), ['a']);
});

test('Antrean offline: galat permanen membuang item tanpa menahan item lain', async () => {
  pasangLingkungan();
  enqueueChat(antrean('a'));
  enqueueChat(antrean('b'));

  const dikirim = [];
  const hasil = await flushOfflineQueue(async (item) => {
    dikirim.push(item.id);
    if (item.id === 'a') return { ok: false, network: false, error: 'Kunci API salah' };
    return { ok: true, text: 'ok' };
  });

  assert.deepEqual(dikirim, ['a', 'b']);
  assert.deepEqual(hasil, { sent: 1, failed: 1, remaining: 0 });
  assert.deepEqual(loadOfflineQueue(), []);
});

test('Antrean offline: dua flush bersamaan tidak mengirim item yang sama dua kali', async () => {
  pasangLingkungan();
  enqueueChat(antrean('a'));

  let selesai;
  const tunda = new Promise((resolve) => {
    selesai = resolve;
  });
  const dikirim = [];
  const sender = async (item) => {
    dikirim.push(item.id);
    await tunda;
    return { ok: true, text: 'ok' };
  };

  const pertama = flushOfflineQueue(sender);
  const kedua = flushOfflineQueue(sender);
  await Promise.resolve();
  assert.deepEqual(dikirim, ['a'], 'flush kedua harus dilewati selama flush pertama berjalan');
  selesai();
  const [hasilPertama, hasilKedua] = await Promise.all([pertama, kedua]);
  assert.deepEqual(hasilPertama, { sent: 1, failed: 0, remaining: 0 });
  assert.equal(hasilKedua.sent, 0);
  assert.deepEqual(loadOfflineQueue(), []);
});
