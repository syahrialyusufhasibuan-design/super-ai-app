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
  globalThis.indexedDB = fakeIndexedDB;
  const target = new EventTarget();
  globalThis.window = {
    addEventListener: (type, fn) => target.addEventListener(type, fn),
    removeEventListener: (type, fn) => target.removeEventListener(type, fn),
    dispatchEvent: (event) => target.dispatchEvent(event),
  };
  return target;
}

// Tiruan kecil IndexedDB untuk menyimpan CryptoKey perangkat di uji Node.
const idbStore = new Map();
const fakeIndexedDB = {
  open() {
    const req = {};
    queueMicrotask(() => {
      req.result = {
        objectStoreNames: { contains: () => true },
        createObjectStore() {},
        transaction() {
          const tx = { oncomplete: null, onerror: null };
          tx.objectStore = () => ({
            get(key) {
              const r = {};
              queueMicrotask(() => {
                r.result = idbStore.get(key);
                r.onsuccess?.();
              });
              return r;
            },
            put(value, key) {
              idbStore.set(key, value);
            },
          });
          queueMicrotask(() => tx.oncomplete?.());
          return tx;
        },
        close() {},
      };
      req.onsuccess?.();
    });
    return req;
  },
};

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

test('Antrean offline: permintaan disimpan berurutan dan bisa dibaca per percakapan', async () => {
  pasangLingkungan();
  assert.equal(await enqueueChat(antrean('a', 'conv-1', 'Pertama')), true);
  assert.equal(await enqueueChat(antrean('b', 'conv-2', 'Kedua')), true);
  assert.equal(await enqueueChat(antrean('c', 'conv-1', 'Ketiga')), true);

  const semua = await loadOfflineQueue();
  assert.deepEqual(semua.map((x) => x.id), ['a', 'b', 'c']);
  assert.equal(semua[0].body.messages[0].content, 'Pertama');
  assert.deepEqual((await queuedForConversation('conv-1')).map((x) => x.id), ['a', 'c']);
  const raw = globalThis.localStorage.getItem(OFFLINE_QUEUE_KEY);
  assert.equal(raw.includes('Pertama'), false, 'isi antrean tidak boleh tersimpan plaintext');
  const blob = JSON.parse(raw);
  assert.ok(blob.iv && blob.data, 'antrean tersimpan dalam format terenkripsi');

  await removeQueuedChat('b');
  assert.deepEqual((await loadOfflineQueue()).map((x) => x.id), ['a', 'c']);
});

test('Antrean offline: data rusak di penyimpanan tidak memblokir antrean', async () => {
  pasangLingkungan();
  globalThis.localStorage.setItem(OFFLINE_QUEUE_KEY, 'bukan json');
  assert.deepEqual(await loadOfflineQueue(), []);
  globalThis.localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify([{ id: 'rusak' }, antrean('baik', 'conv-1', 'Teks lama')]));
  assert.deepEqual((await loadOfflineQueue()).map((x) => x.id), ['baik']);
  // Data lama plaintext langsung dienkripsi ulang saat dibaca.
  const raw = globalThis.localStorage.getItem(OFFLINE_QUEUE_KEY);
  assert.equal(raw.includes('Teks lama'), false, 'data lama harus dimigrasikan ke bentuk terenkripsi');
  assert.ok(JSON.parse(raw).iv && JSON.parse(raw).data);
});

test('Antrean offline: perubahan antrean memberi tahu pendengar dan menyimpan ke localStorage', async () => {
  const target = pasangLingkungan();
  let dipanggil = 0;
  const lepas = subscribeOfflineQueue(() => {
    dipanggil += 1;
  });
  await enqueueChat(antrean('a'));
  assert.equal(dipanggil >= 1, true);
  assert.equal((await loadOfflineQueue()).length, 1);
  lepas();
  globalThis.window.dispatchEvent(new Event('superai:offline-queue'));
  const sesudahLepas = dipanggil;
  target.dispatchEvent(new Event('superai:offline-queue'));
  assert.equal(dipanggil, sesudahLepas, 'pendengar yang dilepas tidak boleh dipanggil lagi');
});

test('Antrean offline: flush mengirim semua item berurutan lalu mengosongkan antrean', async () => {
  pasangLingkungan();
  await enqueueChat(antrean('a'));
  await enqueueChat(antrean('b'));

  const dikirim = [];
  const hasil = await flushOfflineQueue(async (item) => {
    dikirim.push(item.id);
    return { ok: true, text: `jawaban ${item.id}` };
  });

  assert.deepEqual(dikirim, ['a', 'b']);
  assert.deepEqual(hasil, { sent: 2, failed: 0, remaining: 0 });
  assert.deepEqual(await loadOfflineQueue(), []);
  assert.equal(globalThis.localStorage.getItem(OFFLINE_QUEUE_KEY), null);
});

test('Antrean offline: ganggu koneksi menahan item dan sisa antrean untuk percobaan berikutnya', async () => {
  pasangLingkungan();
  await enqueueChat(antrean('a'));
  await enqueueChat(antrean('b'));

  const dikirim = [];
  const gagal = await flushOfflineQueue(async (item) => {
    dikirim.push(item.id);
    return { ok: false, network: true, error: 'Server tidak dapat dihubungi' };
  });

  assert.deepEqual(dikirim, ['a'], 'item kedua tidak dicoba setelah koneksi putus');
  assert.deepEqual(gagal, { sent: 0, failed: 0, remaining: 2 });
  assert.deepEqual((await loadOfflineQueue()).map((x) => x.id), ['a', 'b']);

  // Saat koneksi kembali, kedua item terkirim berurutan.
  const pulih = [];
  const hasil = await flushOfflineQueue(async (item) => {
    pulih.push(item.id);
    return { ok: true, text: 'ok' };
  });
  assert.deepEqual(pulih, ['a', 'b']);
  assert.deepEqual(hasil, { sent: 2, failed: 0, remaining: 0 });
  assert.deepEqual(await loadOfflineQueue(), []);
});

test('Antrean offline: saat offline tidak ada yang dikirim, antrean tetap utuh', async () => {
  pasangLingkungan();
  await enqueueChat(antrean('a'));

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
  assert.deepEqual((await loadOfflineQueue()).map((x) => x.id), ['a']);
});

test('Antrean offline: galat permanen membuang item tanpa menahan item lain', async () => {
  pasangLingkungan();
  await enqueueChat(antrean('a'));
  await enqueueChat(antrean('b'));

  const dikirim = [];
  const hasil = await flushOfflineQueue(async (item) => {
    dikirim.push(item.id);
    if (item.id === 'a') return { ok: false, network: false, error: 'Kunci API salah' };
    return { ok: true, text: 'ok' };
  });

  assert.deepEqual(dikirim, ['a', 'b']);
  assert.deepEqual(hasil, { sent: 1, failed: 1, remaining: 0 });
  assert.deepEqual(await loadOfflineQueue(), []);
});

test('Antrean offline: dua flush bersamaan tidak mengirim item yang sama dua kali', async () => {
  pasangLingkungan();
  await enqueueChat(antrean('a'));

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
  // Tunggu sampai flush pertama benar-benar memanggil pengirim (dekripsi AES-GCM berjalan async).
  for (let i = 0; i < 200 && dikirim.length === 0; i++) await new Promise((resolve) => setTimeout(resolve, 5));
  assert.deepEqual(dikirim, ['a'], 'flush kedua harus dilewati selama flush pertama berjalan');
  selesai();
  const [hasilPertama, hasilKedua] = await Promise.all([pertama, kedua]);
  assert.deepEqual(hasilPertama, { sent: 1, failed: 0, remaining: 0 });
  assert.equal(hasilKedua.sent, 0);
  assert.deepEqual(await loadOfflineQueue(), []);
});

const { migrateOfflineQueueToVault, flushOfflineQueueMigration } = await import('../src/lib/offline-queue.ts');
const vault = await import('../src/lib/secret-vault.ts');

test('Antrean offline: tanpa brankas, isi antrean dienkripsi dengan kunci perangkat non-ekstraktabel', async () => {
  pasangLingkungan();
  await enqueueChat(antrean('a', 'conv-1', 'Pesan tanpa brankas'));
  const raw = globalThis.localStorage.getItem(OFFLINE_QUEUE_KEY);
  assert.ok(raw, 'antrean tersimpan');
  assert.equal(raw.includes('Pesan tanpa brankas'), false, 'teks pesan tidak boleh tersimpan plaintext');
  assert.equal(raw.includes('conv-1'), false, 'id percakapan tidak boleh tersimpan plaintext');
  const blob = JSON.parse(raw);
  assert.ok(blob.iv && blob.data, 'format terenkripsi memuat iv dan data');

  const stored = idbStore.get('offline-queue');
  assert.ok(stored, 'kunci perangkat tersimpan di IndexedDB');
  assert.equal(stored.extractable, false, 'kunci perangkat tidak boleh bisa diekspor');
  assert.equal(stored.algorithm.name, 'AES-GCM');

  const list = await loadOfflineQueue();
  assert.equal(list.length, 1);
  assert.equal(list[0].body.messages[0].content, 'Pesan tanpa brankas');
});

test('Antrean offline: saat brankas terkunci, antrean tidak disimpan plaintext', async () => {
  pasangLingkungan();
  await vault.createVault('frasa-sandi-uji-panjang', { openrouterKey: 'sk-rahasia' });
  vault.lockVault();
  assert.equal(await enqueueChat(antrean('a', 'conv-1', 'Tidak boleh tersimpan')), false);
  assert.equal(globalThis.localStorage.getItem(OFFLINE_QUEUE_KEY), null);
});

test('Antrean offline: saat brankas terbuka, isi antrean dienkripsi dan tidak memuat teks asli', async () => {
  pasangLingkungan();
  try {
    await vault.createVault('frasa-sandi-uji-panjang', { openrouterKey: 'sk-rahasia' });
    await enqueueChat(antrean('a', 'conv-1', 'Pesan rahasia offline'));
    const raw = globalThis.localStorage.getItem(OFFLINE_QUEUE_KEY);
    assert.ok(raw, 'antrean tersimpan');
    assert.equal(raw.includes('Pesan rahasia offline'), false, 'teks pesan tidak boleh tersimpan plaintext');
    assert.equal(raw.includes('conv-1'), false, 'id percakapan tidak boleh tersimpan plaintext');
    const blob = JSON.parse(raw);
    assert.ok(blob.iv && blob.data, 'format terenkripsi memuat iv dan data');
    const list = await loadOfflineQueue();
    assert.equal(list.length, 1);
    assert.equal(list[0].body.messages[0].content, 'Pesan rahasia offline');
  } finally {
    vault.lockVault();
  }
});

test('Antrean offline: mengunci brankas membersihkan antrean yang menunggu', async () => {
  pasangLingkungan();
  await vault.createVault('frasa-sandi-uji-panjang', { openrouterKey: 'sk-rahasia' });
  await enqueueChat(antrean('a', 'conv-1', 'Menunggu dikirim'));
  assert.ok(globalThis.localStorage.getItem(OFFLINE_QUEUE_KEY));

  vault.lockVault();
  assert.equal(globalThis.localStorage.getItem(OFFLINE_QUEUE_KEY), null, 'antrean harus dihapus saat brankas dikunci');
  assert.deepEqual(await loadOfflineQueue(), []);
});

test('Antrean offline: kunci otomatis brankas menyimpan antrean terenkripsi sampai dibuka lagi', async () => {
  pasangLingkungan();
  vault.setVaultIdleTimeout(150);
  try {
    await vault.createVault('frasa-sandi-uji-panjang', { openrouterKey: 'sk-rahasia' });
    await enqueueChat(antrean('a', 'conv-1', 'Tetap menunggu'));
    const raw = globalThis.localStorage.getItem(OFFLINE_QUEUE_KEY);
    assert.ok(raw, 'antrean tersimpan');
    for (let i = 0; i < 100 && vault.vaultStatus() !== 'locked'; i++) await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(vault.vaultStatus(), 'locked', 'brankas terkunci otomatis saat idle');
    assert.equal(globalThis.localStorage.getItem(OFFLINE_QUEUE_KEY), raw, 'kunci otomatis tidak menghapus antrean terenkripsi');
    assert.equal(raw.includes('Tetap menunggu'), false, 'antrean tetap terenkripsi');
    assert.deepEqual(await loadOfflineQueue(), [], 'antrean tidak terbaca saat brankas terkunci');

    await vault.unlockVault('frasa-sandi-uji-panjang');
    const list = await loadOfflineQueue();
    assert.equal(list.length, 1);
    assert.equal(list[0].body.messages[0].content, 'Tetap menunggu');
  } finally {
    vault.setVaultIdleTimeout(vault.VAULT_IDLE_MS);
    vault.lockVault();
  }
});

test('Antrean offline: membuat brankas mengenkripsi ulang antrean lama dengan kunci brankas', async () => {
  pasangLingkungan();
  vault.removeVault();
  // Antrean dibuat sebelum brankas ada: terenkripsi dengan kunci perangkat.
  await enqueueChat(antrean('a', 'conv-1', 'Antrean sebelum brankas'));
  const rawLama = globalThis.localStorage.getItem(OFFLINE_QUEUE_KEY);
  assert.ok(rawLama, 'antrean tersimpan dengan kunci perangkat');

  const notice = [];
  const target = globalThis.window;
  const listener = (e) => notice.push(e.detail ?? {});
  target.addEventListener('superai:offline-queue', listener);
  try {
    await vault.createVault('frasa-sandi-uji-panjang', { openrouterKey: 'sk-rahasia' });
    await flushOfflineQueueMigration();
    const rawBaru = globalThis.localStorage.getItem(OFFLINE_QUEUE_KEY);
    assert.ok(rawBaru, 'antrean tetap ada setelah brankas dibuat');
    assert.notEqual(rawBaru, rawLama, 'antrean harus dienkripsi ulang dengan kunci brankas');
    assert.equal(rawBaru.includes('Antrean sebelum brankas'), false, 'isi antrean tetap terenkripsi');
    assert.ok(notice.some((d) => d.migrated === 1), 'pemberitahuan pemindahan dikirim');

    const list = await loadOfflineQueue();
    assert.deepEqual(list.map((x) => x.id), ['a'], 'antrean lama tetap terbaca setelah brankas dibuat');
    assert.equal(list[0].body.messages[0].content, 'Antrean sebelum brankas');
  } finally {
    target.removeEventListener('superai:offline-queue', listener);
    vault.lockVault();
  }
});

test('Antrean offline: antrean yang tidak bisa didekripsi dihapus dengan pemberitahuan jelas', async () => {
  pasangLingkungan();
  vault.removeVault();
  await vault.createVault('frasa-sandi-uji-panjang', { openrouterKey: 'sk-rahasia' });
  await flushOfflineQueueMigration();
  // Blob terenkripsi dengan kunci lain yang tidak bisa dibuka kunci brankas maupun kunci perangkat.
  const acak = (n) => Buffer.from(Array.from({ length: n }, (_, i) => (i * 37) % 256)).toString('base64');
  globalThis.localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify({ v: 1, iv: acak(12), data: acak(48) }));
  const notice = [];
  const target = globalThis.window;
  const listener = (e) => notice.push(e.detail ?? {});
  target.addEventListener('superai:offline-queue', listener);
  try {
    const hasil = await migrateOfflineQueueToVault();
    assert.deepEqual(hasil, { cleared: true });
    assert.equal(globalThis.localStorage.getItem(OFFLINE_QUEUE_KEY), null, 'antrean rusak dihapus, bukan dibiarkan');
    assert.ok(notice.some((d) => d.cleared === true), 'penghapusan diberitahukan dengan jelas');
  } finally {
    target.removeEventListener('superai:offline-queue', listener);
    vault.lockVault();
  }
});

test('Antrean offline: flush item terenkripsi saat brankas terbuka lalu kosong', async () => {
  pasangLingkungan();
  try {
    await vault.createVault('frasa-sandi-uji-panjang', { openrouterKey: 'sk-rahasia' });
    await enqueueChat(antrean('a', 'conv-1', 'Satu'));
    await enqueueChat(antrean('b', 'conv-1', 'Dua'));
    const dikirim = [];
    const hasil = await flushOfflineQueue(async (item) => {
      dikirim.push(item.body.messages[0].content);
      return { ok: true, text: 'ok' };
    });
    assert.deepEqual(dikirim, ['Satu', 'Dua']);
    assert.deepEqual(hasil, { sent: 2, failed: 0, remaining: 0 });
    assert.equal(globalThis.localStorage.getItem(OFFLINE_QUEUE_KEY), null);
  } finally {
    vault.lockVault();
  }
});

test('Antrean offline: tanpa IndexedDB, antrean tetap terenkripsi (tidak plaintext)', async () => {
  // Simulasikan IndexedDB tidak tersedia
  const savedIndexedDB = globalThis.indexedDB;
  delete globalThis.indexedDB;
  const ls = new FakeStorage();
  globalThis.localStorage = ls;
  const target = new EventTarget();
  globalThis.window = {
    addEventListener: (type, fn) => target.addEventListener(type, fn),
    removeEventListener: (type, fn) => target.removeEventListener(type, fn),
    dispatchEvent: (event) => target.dispatchEvent(event),
  };
  try {
    await enqueueChat(antrean('x', 'conv-1', 'Data tanpa IndexedDB'));
    const raw = ls.getItem(OFFLINE_QUEUE_KEY);
    assert.ok(raw, 'antrean tersimpan');
    assert.equal(raw.includes('Data tanpa IndexedDB'), false, 'teks pesan tidak boleh tersimpan plaintext');
    assert.equal(raw.includes('conv-1'), false, 'id percakapan tidak boleh tersimpan plaintext');
    const blob = JSON.parse(raw);
    assert.ok(blob.iv && blob.data, 'format terenkripsi memuat iv dan data');
  } finally {
    globalThis.indexedDB = savedIndexedDB;
  }
});


// Antrean offline: pembersihan antrean yang tidak bisa didekripsi diberitahukan dengan jelas di ChatPanel.
