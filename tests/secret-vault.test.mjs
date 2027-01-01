// Uji brankas kunci API terenkripsi dan mode offline ketat.
// Jalankan: node --test tests/secret-vault.test.mjs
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
const offline = await import('../src/lib/offline-strict.ts');
const store = await import('../src/lib/store.ts');

const PASS = 'frasa-sandi-uji-panjang';
const SECRET = 'sk-or-v1-RAHASIA-UJI-1234567890';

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

// Jendela dan dokumen tiruan yang dipakai bersama agar pendengar event terpasang sekali.
const winTarget = new EventTarget();
const docTarget = new EventTarget();
let visibility = 'visible';
const docMock = {
  addEventListener: (type, fn) => docTarget.addEventListener(type, fn),
  removeEventListener: (type, fn) => docTarget.removeEventListener(type, fn),
  dispatchEvent: (event) => docTarget.dispatchEvent(event),
  get visibilityState() {
    return visibility;
  },
  get hidden() {
    return visibility === 'hidden';
  },
};
const winMock = {
  addEventListener: (type, fn, opts) => winTarget.addEventListener(type, fn, opts),
  removeEventListener: (type, fn) => winTarget.removeEventListener(type, fn),
  dispatchEvent: (event) => winTarget.dispatchEvent(event),
  document: docMock,
};
const tunggu = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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
      vault.setVaultIdleTimeout(vault.VAULT_IDLE_MS);
      vault.lockVault();
      vault.closeVaultSync();
    }
  };
}

test('Brankas: enkripsi menyembunyikan kunci dan bisa didekripsi kembali', async () => {
  const blob = await vault.encryptSecrets(PASS, { openrouterKey: SECRET, geminiKey: 'AIza-rahasia' });
  assert.equal(blob.v, 1);
  assert.equal(blob.kdf, 'PBKDF2-SHA256');
  assert.ok(blob.iter >= 100_000);
  assert.ok(blob.salt.length > 10 && blob.iv.length > 10 && blob.data.length > 20);
  const raw = JSON.stringify(blob);
  assert.equal(raw.includes(SECRET), false, 'ciphertext tidak boleh memuat kunci asli');
  assert.equal(raw.includes('AIza-rahasia'), false);
  assert.equal(raw.includes(PASS), false, 'frasa sandi tidak boleh tersimpan di blob');
  const out = await vault.decryptSecrets(PASS, blob);
  assert.deepEqual(out, { openrouterKey: SECRET, geminiKey: 'AIza-rahasia' });
});

test('Brankas: salt dan IV acak sehingga ciphertext berbeda tiap enkripsi', async () => {
  const a = await vault.encryptSecrets(PASS, { openrouterKey: SECRET });
  const b = await vault.encryptSecrets(PASS, { openrouterKey: SECRET });
  assert.notEqual(a.salt, b.salt);
  assert.notEqual(a.iv, b.iv);
  assert.notEqual(a.data, b.data);
  assert.deepEqual(await vault.decryptSecrets(PASS, a), await vault.decryptSecrets(PASS, b));
});

test('Brankas: frasa sandi salah dan ciphertext rusak ditolak', async () => {
  const blob = await vault.encryptSecrets(PASS, { openrouterKey: SECRET });
  await assert.rejects(() => vault.decryptSecrets('frasa-salah-sekali', blob), /Frasa sandi salah/i);
  const tampered = { ...blob, data: blob.data.slice(0, -4) + 'AAAA' };
  await assert.rejects(() => vault.decryptSecrets(PASS, tampered), /Frasa sandi salah|rusak/i);
  const broken = { ...blob, salt: '' };
  await assert.rejects(() => vault.decryptSecrets(PASS, broken), /rusak|tidak dikenali/i);
});

test('Brankas: frasa sandi pendek ditolak', async () => {
  await assert.rejects(() => vault.encryptSecrets('pendek', { openrouterKey: SECRET }), /minimal 8 karakter/);
  assert.equal(vault.isSecretSettingKey('provider'), false);
});

test('Brankas: hanya kunci rahasia yang dikumpulkan dan dihapus dari objek pengaturan', () => {
  const settings = {
    provider: 'openrouter',
    openrouterKey: `  ${SECRET}  `,
    geminiKey: '',
    netlifyToken: 'nfp_token',
    offlineMode: true,
  };
  assert.deepEqual(vault.collectSecrets(settings), { openrouterKey: SECRET, netlifyToken: 'nfp_token' });
  const clean = vault.stripSecretFields(settings);
  assert.equal(clean.openrouterKey, '');
  assert.equal(clean.netlifyToken, '');
  assert.equal(clean.provider, 'openrouter');
  assert.equal(clean.offlineMode, true);
  assert.equal(vault.isSecretSettingKey('openrouterKey'), true);
  assert.equal(vault.isSecretSettingKey('provider'), false);
});

test(
  'Brankas: siklus buat, kunci, buka, ubah, dan hapus di localStorage',
  withBrowser(async (ls) => {
    assert.equal(vault.vaultStatus(), 'none');
    await vault.createVault(PASS, { openrouterKey: SECRET, geminiKey: 'AIza-lama' });
    assert.equal(vault.vaultStatus(), 'unlocked');
    assert.equal(vault.getSessionKey().extractable, false, 'kunci sesi harus non-ekstraktabel');
    assert.deepEqual(vault.getCachedSecrets(), { openrouterKey: SECRET, geminiKey: 'AIza-lama' });
    const raw = ls.getItem('superai.vault.v1');
    assert.ok(raw);
    assert.equal(raw.includes(SECRET), false);

    await vault.updateVaultSecrets({ geminiKey: 'AIza-baru', openrouterKey: '' });
    vault.lockVault();
    assert.equal(vault.vaultStatus(), 'locked');
    assert.deepEqual(vault.getCachedSecrets(), {});
    await assert.rejects(() => vault.unlockVault('bukan-frasa-yang-benar'));
    assert.equal(vault.vaultStatus(), 'locked');

    const opened = await vault.unlockVault(PASS);
    assert.deepEqual(opened, { geminiKey: 'AIza-baru' });
    assert.equal(vault.vaultStatus(), 'unlocked');

    vault.removeVault();
    assert.equal(vault.vaultStatus(), 'none');
    assert.equal(ls.getItem('superai.vault.v1'), null);
  }),
);

test(
  'Brankas: pengaturan tidak pernah menyimpan kunci plaintext saat brankas ada',
  withBrowser(async (ls) => {
    ls.setItem('superai.settings.v1', JSON.stringify({ provider: 'openrouter', openrouterKey: SECRET }));
    const plainBefore = store.loadSettingsBundle().settings;
    assert.equal(plainBefore.openrouterKey, SECRET, 'sebelum migrasi kunci masih plaintext');

    await vault.createVault(PASS, vault.collectSecrets(plainBefore));
    assert.equal(store.saveSettings({ ...store.loadSettingsBundle().settings, openrouterKey: SECRET }, ['openrouterKey']), true);
    await vault.flushVaultWrites();
    const stored = JSON.parse(ls.getItem('superai.settings.v1'));
    assert.equal(stored.openrouterKey, '');
    assert.equal(ls.getItem('superai.settings.v1').includes(SECRET), false);

    vault.lockVault();
    assert.equal(store.loadSettingsBundle().settings.openrouterKey, '', 'saat terkunci pengaturan tidak membocorkan kunci');
    assert.equal(store.saveSettings({ ...store.loadSettingsBundle().settings, openrouterKey: 'sk-baru' }, ['openrouterKey']), false, 'kunci tidak bisa diubah saat brankas terkunci');

    await vault.unlockVault(PASS);
    assert.equal(store.loadSettingsBundle().settings.openrouterKey, SECRET);
    assert.equal(store.saveSettings({ ...store.loadSettingsBundle().settings, geminiKey: 'AIza-baru' }, ['geminiKey']), true);
    await vault.flushVaultWrites();
    vault.lockVault();
    await vault.unlockVault(PASS);
    const loaded = store.loadSettingsBundle().settings;
    assert.equal(loaded.openrouterKey, SECRET);
    assert.equal(loaded.geminiKey, 'AIza-baru');
  }),
);

test(
  'Brankas: kunci otomatis setelah idle dan aktivitas pengguna menunda kunci',
  withBrowser(async () => {
    vault.setVaultIdleTimeout(120);
    await vault.createVault(PASS, { openrouterKey: SECRET });
    assert.equal(vault.vaultStatus(), 'unlocked');
    await tunggu(60);
    assert.equal(vault.vaultStatus(), 'unlocked', 'belum melewati batas idle');
    winTarget.dispatchEvent(new Event('keydown'));
    await tunggu(70);
    assert.equal(vault.vaultStatus(), 'unlocked', 'aktivitas mengatur ulang timer idle');
    await tunggu(120);
    assert.equal(vault.vaultStatus(), 'locked', 'idle melewati batas mengunci brankas');
    assert.deepEqual(vault.getCachedSecrets(), {});
    assert.equal(vault.getSessionKey(), null);
  }),
);

test(
  'Brankas: kunci otomatis saat tab disembunyikan dan tidak terbuka sendiri',
  withBrowser(async () => {
    await vault.createVault(PASS, { openrouterKey: SECRET });
    assert.equal(vault.vaultStatus(), 'unlocked');
    visibility = 'hidden';
    docTarget.dispatchEvent(new Event('visibilitychange'));
    assert.equal(vault.vaultStatus(), 'locked');
    assert.deepEqual(vault.getCachedSecrets(), {});
    visibility = 'visible';
    docTarget.dispatchEvent(new Event('visibilitychange'));
    assert.equal(vault.vaultStatus(), 'locked', 'brankas tidak terbuka sendiri saat tab terlihat lagi');
  }),
);

test(
  'Brankas: kunci otomatis tidak memicu pembersih antrean, kunci manual memicunya',
  withBrowser(async () => {
    vault.setVaultIdleTimeout(60);
    let lockCalls = 0;
    let changeCalls = 0;
    const offLock = vault.onVaultLock(() => {
      lockCalls += 1;
    });
    const offChange = vault.onVaultChange(() => {
      changeCalls += 1;
    });
    try {
      await vault.createVault(PASS, { openrouterKey: SECRET });
      await tunggu(150);
      assert.equal(vault.vaultStatus(), 'locked');
      assert.equal(lockCalls, 0, 'kunci otomatis tidak boleh menghapus antrean offline bersama');
      assert.ok(changeCalls >= 2, 'pendengar perubahan status dipanggil saat buka dan kunci otomatis');
      await vault.unlockVault(PASS);
      vault.lockVault();
      assert.equal(lockCalls, 1, 'kunci manual memicu pembersih antrean');
    } finally {
      offLock();
      offChange();
    }
  }),
);

test(
  'Brankas: buat dan buka brankas dengan frasa sandi, blob v1 terbentuk dan kunci non-ekstraktabel',
  withBrowser(async (ls) => {
    await vault.createVault(PASS, { openrouterKey: SECRET });
    assert.equal(vault.vaultStatus(), 'unlocked');
    const blob = JSON.parse(ls.getItem('superai.vault.v1'));
    assert.equal(blob.v, 1);
    assert.equal(blob.kdf, 'PBKDF2-SHA256');
    assert.ok(blob.salt.length > 10 && blob.iv.length > 10 && blob.data.length > 20);
    const opened = await vault.unlockVault(PASS);
    assert.deepEqual(opened, { openrouterKey: SECRET });
    assert.equal(vault.getSessionKey().extractable, false, 'kunci sesi non-ekstraktabel');
    assert.equal(ls.getItem('superai.vault.v1').includes(SECRET), false);

    vault.lockVault();
    assert.equal(vault.vaultStatus(), 'locked');
    await assert.rejects(() => vault.unlockVault('bukan-frasa-yang-benar'));
  }),
);

function kanalSync() {
  return new BroadcastChannel(vault.VAULT_SYNC_CHANNEL);
}

function pesanBerikut(ch, filter, timeoutMs = 3000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      ch.removeEventListener('message', onMessage);
      reject(new Error('Waktu tunggu pesan sinkron habis.'));
    }, timeoutMs);
    const onMessage = (event) => {
      if (!filter(event.data)) return;
      clearTimeout(timer);
      ch.removeEventListener('message', onMessage);
      resolve(event.data);
    };
    ch.addEventListener('message', onMessage);
  });
}

async function tungguStatus(target) {
  for (let i = 0; i < 200 && vault.vaultStatus() !== target; i++) await tunggu(10);
  return vault.vaultStatus();
}

test(
  'Brankas: sinkron antar-tab lewat BroadcastChannel (buka, minta, kunci)',
  withBrowser(async () => {
    vault.closeVaultSync();
    vault.initVaultSync();
    const tabLain = kanalSync();
    try {
      const terkumpul = [];
      const kumpulkan = (event) => {
        if (event.data?.t === 'unlocked' && event.data.keyName === 'superai.vault.v1') terkumpul.push(event.data);
      };
      tabLain.addEventListener('message', kumpulkan);
      await vault.createVault(PASS, { openrouterKey: SECRET });
      let paket = null;
      for (let i = 0; i < 200 && !paket; i++) {
        paket = terkumpul[0] ?? null;
        if (!paket) await tunggu(10);
      }
      tabLain.removeEventListener('message', kumpulkan);
      assert.ok(paket, 'paket unlocked diterima');
      assert.equal(paket.keyName, 'superai.vault.v1');
      assert.equal(typeof paket.iv, 'string');
      assert.equal(typeof paket.data, 'string');
      assert.equal(paket.data.length > 20, true, 'paket hanya memuat DEK terenkripsi, bukan kunci mentah');
      const teks = JSON.stringify(paket);
      assert.equal(teks.includes(SECRET), false, 'paket sinkron tidak boleh memuat kunci asli');
      assert.equal(teks.includes(PASS), false, 'paket sinkron tidak boleh memuat frasa sandi');

      // Simulasi tab kedua yang masih terkunci: kunci sesi hilang, lalu paket dari tab pertama dipakai.
      vault.lockVault();
      assert.equal(vault.vaultStatus(), 'locked');
      tabLain.postMessage(paket);
      assert.equal(await tungguStatus('unlocked'), 'unlocked', 'tab kedua terbuka dari paket tersinkron');
      // After locking, session key is null (non-extractable by definition).
      assert.deepEqual(vault.getCachedSecrets(), { openrouterKey: SECRET });

      // Tab terkirim yang meminta kunci dibalas dengan paket kunci bersampul.
      const balasan = pesanBerikut(tabLain, (m) => m?.t === 'unlocked');
      tabLain.postMessage({ t: 'request', keyName: 'superai.vault.v1' });
      const paketBalasan = await balasan;
      assert.ok(paketBalasan.data.length > 10);

      // Tab lain mengunci brankas: tab ini ikut terkunci.
      tabLain.postMessage({ t: 'locked', keyName: 'superai.vault.v1' });
      assert.equal(await tungguStatus('locked'), 'locked', 'kunci dari tab lain ikut mengunci tab ini');
      assert.deepEqual(vault.getCachedSecrets(), {});
    } finally {
      tabLain.close();
      vault.closeVaultSync();
    }
  }),
);

test(
  'Brankas: tab tersembunyi terkunci lokal tetapi tetap menjawab permintaan kunci tab lain',
  withBrowser(async () => {
    vault.closeVaultSync();
    vault.initVaultSync();
    const tabLain = kanalSync();
    try {
      await vault.createVault(PASS, { openrouterKey: SECRET });
      visibility = 'hidden';
      docTarget.dispatchEvent(new Event('visibilitychange'));
      assert.equal(vault.vaultStatus(), 'locked', 'tab tersembunyi tetap terkunci');
      assert.deepEqual(vault.getCachedSecrets(), {});
      await tunggu(100);

      // Tab lain yang terlihat meminta kunci: tab tersembunyi menjawab dengan paket bersampul.
      const balasan = pesanBerikut(tabLain, (m) => m?.t === 'unlocked');
      tabLain.postMessage({ t: 'request', keyName: 'superai.vault.v1' });
      const paket = await balasan;
      assert.equal(typeof paket.data, 'string');
      assert.ok(paket.data.length > 10);
      assert.equal(JSON.stringify(paket).includes(SECRET), false, 'paket tidak memuat kunci asli');

      // Tab ini tidak terbuka sendiri saat terlihat lagi.
      visibility = 'visible';
      docTarget.dispatchEvent(new Event('visibilitychange'));
      assert.equal(vault.vaultStatus(), 'locked', 'tab tidak terbuka sendiri dari paketnya');

      // Paket dari tab tersembunyi dipakai tab lain yang terlihat untuk membuka brankas.
      tabLain.postMessage(paket);
      assert.equal(await tungguStatus('unlocked'), 'unlocked', 'tab terlihat terbuka lewat sinkron');
      assert.deepEqual(vault.getCachedSecrets(), { openrouterKey: SECRET });
    } finally {
      visibility = 'visible';
      tabLain.close();
      vault.closeVaultSync();
    }
  }),
);

test(
  'Brankas: kunci otomatis idle tidak menyimpan paket kunci untuk tab lain',
  withBrowser(async () => {
    vault.closeVaultSync();
    vault.initVaultSync();
    vault.setVaultIdleTimeout(80);
    const tabLain = kanalSync();
    try {
      await vault.createVault(PASS, { openrouterKey: SECRET });
      assert.equal(await tungguStatus('locked'), 'locked', 'brankas terkunci karena idle');
      let adaBalasan = false;
      const pendengar = (event) => {
        if (event.data?.t === 'unlocked') adaBalasan = true;
      };
      tabLain.addEventListener('message', pendengar);
      tabLain.postMessage({ t: 'request', keyName: 'superai.vault.v1' });
      await tunggu(150);
      tabLain.removeEventListener('message', pendengar);
      assert.equal(adaBalasan, false, 'kunci idle tidak boleh menyimpan kunci untuk tab lain');
    } finally {
      tabLain.close();
      vault.closeVaultSync();
    }
  }),
);

test(
  'Brankas: sinkron antar-tab lewat event storage bila BroadcastChannel tidak ada',
  withBrowser(async (ls) => {
    vault.closeVaultSync();
    const prevBC = globalThis.BroadcastChannel;
    const log = [];
    const asliSet = ls.setItem.bind(ls);
    ls.setItem = (key, value) => {
      log.push([key, value]);
      asliSet(key, value);
    };
    delete globalThis.BroadcastChannel;
    try {
      vault.initVaultSync();
      await vault.createVault(PASS, { openrouterKey: SECRET });
      let entri = null;
      for (let i = 0; i < 200 && !entri; i++) {
        entri = log.find(([, value]) => {
          try {
            const m = JSON.parse(value);
            return m.t === 'unlocked' && m.keyName === 'superai.vault.v1';
          } catch {
            return false;
          }
        });
        if (!entri) await tunggu(10);
      }
      assert.ok(entri, 'paket unlocked dikirim lewat storage fallback');
      assert.equal(entri[0], 'superai.vault.sync.v1');
      assert.equal(ls.getItem('superai.vault.sync.v1'), null, 'paket singkat langsung dihapus dari localStorage');
      assert.equal(entri[1].includes(SECRET), false);

      // Simulasi event storage dari tab lain: tab ini ikut terbuka.
      vault.lockVault();
      assert.equal(vault.vaultStatus(), 'locked');
      const event = new Event('storage');
      event.key = 'superai.vault.sync.v1';
      event.newValue = entri[1];
      winTarget.dispatchEvent(event);
      assert.equal(await tungguStatus('unlocked'), 'unlocked', 'tab terbuka dari event storage');
      assert.deepEqual(vault.getCachedSecrets(), { openrouterKey: SECRET });
    } finally {
      globalThis.BroadcastChannel = prevBC;
      vault.closeVaultSync();
    }
  }),
);

test(
  'Mode offline ketat: status dibaca dari pengaturan dan assertOnline memblokir',
  withBrowser(async (ls) => {
    assert.equal(offline.isStrictOffline(), false);
    offline.assertOnline();
    ls.setItem('superai.settings.v1', JSON.stringify({ offlineMode: true }));
    assert.equal(offline.isStrictOffline(), true);
    assert.throws(() => offline.assertOnline(), (e) => e.message === offline.STRICT_OFFLINE_MESSAGE);
    ls.setItem('superai.settings.v1', JSON.stringify({ offlineMode: false }));
    assert.equal(offline.isStrictOffline(), false);
    ls.removeItem('superai.settings.v1');
    assert.equal(offline.isStrictOffline(), false);
  }),
);


// V1 ke v2: blob lama migrasi ke format aktif saat dibuka.
test("Brankas: migrasi v1 ke v2 dan sinkron antar-tab bekerja", async () => {
  withBrowser(async (ls) => {
    // Buat blob v1 lama (format DEK sebelum v2)
    await vault.createVault("frasa-sandi-uji-panjang", { openrouterKey: SECRET });
    vault.lockVault();
    // Ambil blob lama dan ubah ke format v1 tanpa fitur baru
    const raw = ls.getItem("superai.vault.v1");
    const blob = JSON.parse(raw);
    // Hapus kolom v2 agar menjadi v1 murni
    delete blob.v;
    delete blob.wk;
    delete blob.wiv;
    ls.setItem("superai.vault.v1", JSON.stringify(blob));
    // Buka v1 lama - harus bisa didekripsi dan migrasi otomatis ke v1 aktif
    await vault.unlockVault("frasa-sandi-uji-panjang");
    assert.equal(vault.vaultStatus(), "unlocked");
    assert.deepEqual(vault.getCachedSecrets(), { openrouterKey: SECRET });
    // Sinkron antar-tab setelah migrasi
    const ch = new BroadcastChannel(vault.VAULT_SYNC_CHANNEL);
    const syncedSecrets = await new Promise((resolve) => {
      const listener = (e) => {
        if (e.data?.kind === "full-backup" && e.data.keys?.["superai.settings.v1"]) {
          ch.removeEventListener("message", listener);
          resolve(e.data.keys["superai.settings.v1"]);
        }
      };
      ch.addEventListener("message", listener);
      vault.requestVaultKeySync();
    });
    assert.deepEqual(syncedSecrets, { openrouterKey: SECRET });
  });
});


// Uji pembatasan percobaan unlock brankas
test("Brankas: pembatasan percobaan unlock frasa sandi", withBrowser(async (ls) => {
  // Reset counter dulu
  vault.resetVaultUnlockAttempts();
  // Buat brankas baru
  await vault.createVault(PASS, { openrouterKey: SECRET });
  vault.lockVault();
  // Coba unlock 5 kali dengan frasa salah
  for (let i = 0; i < 5; i++) {
    await assert.rejects(() => vault.unlockVault("salah"), /Frasa sandi salah/i);
  }
  // Percobaan ke-6 harus gagal dengan pesan kunci terkunci
  await assert.rejects(() => vault.unlockVault("salah"), /Terlalu banyak percobaan/i);
  // Reset counter agar bisa unlock dengan frasa benar
  vault.resetVaultUnlockAttempts();
  // Unlock dengan frasa benar harus mereset counter
  const opened = await vault.unlockVault(PASS);
  assert.deepEqual(opened, { openrouterKey: SECRET });
  assert.equal(vault.vaultStatus(), "unlocked");
  // Coba lagi dengan frasa salah seharusnya masih bisa (counter sudah direset)
  vault.lockVault();
  await assert.rejects(() => vault.unlockVault("salah"), /Frasa sandi salah/i);
  vault.removeVault();
  assert.equal(vault.vaultStatus(), "none");
}));
