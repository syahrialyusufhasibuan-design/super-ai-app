// Uji cadangan lengkap: opsi tanpa kunci/riwayat, enkripsi frasa sandi, dan pembacaan berkas.
// Jalankan: node --test tests/backup.test.mjs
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

const backup = await import('../src/lib/backup.ts');

const PASS = 'frasa-sandi-cadangan-panjang';
const SECRET = 'sk-or-v1-RAHASIA-CADANGAN-1234567890';
const GEMINI = 'AIza-rahasia-cadangan';

class MockStorage {
  map = new Map();
  get length() {
    return this.map.size;
  }
  key(i) {
    return Array.from(this.map.keys())[i] ?? null;
  }
  getItem(key) {
    return this.map.has(key) ? this.map.get(key) : null;
  }
  setItem(key, value) {
    this.map.set(String(key), String(value));
  }
  removeItem(key) {
    this.map.delete(key);
  }
  clear() {
    this.map.clear();
  }
}

function pasangLingkungan() {
  const ls = new MockStorage();
  globalThis.localStorage = ls;
  globalThis.window = { dispatchEvent() {} };
  ls.setItem('superai.profiles.v1', JSON.stringify([{ id: 'utama', name: 'Utama', createdAt: 1, updatedAt: 1 }]));
  ls.setItem('superai.active-profile.v1', 'utama');
  ls.setItem(
    'superai.settings.v1',
    JSON.stringify({ provider: 'openrouter', openrouterKey: SECRET, geminiKey: GEMINI, temperature: 0.7 }),
  );
  ls.setItem(
    'superai.vault.v1',
    JSON.stringify({ v: 1, kdf: 'PBKDF2-SHA256', iter: 210_000, salt: 'c2FsdA==', iv: 'aXY=', data: 'ZGF0YQ==' }),
  );
  ls.setItem(
    'superai.conversations.v1',
    JSON.stringify([{ id: 'c1', title: 'Percakapan pribadi', messages: [{ role: 'user', content: 'Isi percakapan rahasia' }] }]),
  );
  ls.setItem('superai.agent.memory.v1', JSON.stringify({ index: 'Memori agen pribadi', topics: [] }));
  return ls;
}

test('Cadangan lengkap: default membawa data non-rahasia dan membuang kunci', async () => {
  pasangLingkungan();
  const data = await backup.exportFullBackup();
  assert.equal(data.kind, 'full-backup');
  assert.equal(data.profiles.length, 1);
  assert.ok(data.keys['superai.settings.v1']);
  assert.equal(data.keys['superai.vault.v1'], undefined, 'brankas tidak ikut tanpa frasa sandi');
  assert.ok(data.keys['superai.conversations.v1']);
  assert.ok(data.keys['superai.agent.memory.v1']);
  const raw = JSON.stringify(data);
  assert.equal(raw.includes(SECRET), false, 'kunci rahasia tidak boleh ikut tanpa frasa sandi');
  assert.equal(raw.includes(GEMINI), false);
  const settings = JSON.parse(data.keys['superai.settings.v1']);
  assert.equal(settings.openrouterKey, '');
  assert.equal(settings.provider, 'openrouter');
  assert.ok(raw.includes('Isi percakapan rahasia'));
});

test('Cadangan lengkap: opsi tanpa kunci membuang brankas dan mengosongkan kunci API', async () => {
  pasangLingkungan();
  const data = await backup.exportFullBackup({ includeKeys: false });
  assert.equal(data.keys['superai.vault.v1'], undefined, 'brankas tidak boleh ikut tanpa opsi kunci');
  const settings = JSON.parse(data.keys['superai.settings.v1']);
  assert.equal(settings.openrouterKey, '', 'kunci OpenRouter harus dikosongkan');
  assert.equal(settings.geminiKey, '', 'kunci Gemini harus dikosongkan');
  assert.equal(settings.provider, 'openrouter', 'pengaturan non-rahasia tetap ikut');
  assert.equal(settings.temperature, 0.7);
  const raw = JSON.stringify(data);
  assert.equal(raw.includes(SECRET), false, 'kunci asli tidak boleh ada di cadangan tanpa kunci');
  assert.equal(raw.includes(GEMINI), false);
  assert.ok(data.keys['superai.conversations.v1'], 'riwayat tetap ikut bila tidak dimatikan');
});

test('Cadangan lengkap: opsi tanpa riwayat membuang percakapan tanpa membuang kunci', async () => {
  pasangLingkungan();
  const data = await backup.exportFullBackup({ includeHistory: false, passphrase: PASS });
  assert.equal(data.keys['superai.conversations.v1'], undefined, 'riwayat percakapan tidak boleh ikut');
  assert.equal(data.keys['superai.conversations.deleted.v1'], undefined);
  assert.deepEqual(data.workspaces, {}, 'workspace berkas tidak ikut tanpa riwayat');
  assert.ok(data.keys['superai.vault.v1'], 'kunci tetap ikut bila tidak dimatikan');
  assert.ok(data.keys['superai.settings.v1']);
  assert.equal(JSON.parse(data.keys['superai.settings.v1']).openrouterKey, SECRET, 'kunci ikut bila ada frasa sandi');
  assert.equal(JSON.stringify(data).includes('Isi percakapan rahasia'), false);
  assert.equal(data.source.keys, Object.keys(data.keys).length);
});

test('Cadangan lengkap: tanpa riwayat dan tanpa kunci sekaligus', async () => {
  pasangLingkungan();
  const result = await backup.buildFullBackupFile({ includeKeys: false, includeHistory: false });
  assert.equal(result.encrypted, false);
  assert.match(result.filename, /^superai-cadangan-penuh-\d{4}-\d{2}-\d{2}\.json$/);
  const raw = result.content;
  assert.equal(raw.includes(SECRET), false);
  assert.equal(raw.includes(GEMINI), false);
  assert.equal(raw.includes('Isi percakapan rahasia'), false);
  assert.ok(raw.includes('Memori agen pribadi'), 'data lain tetap ada');
  // Berkas polos tetap bisa dibaca seperti biasa.
  const parsed = await backup.parseFullBackupFile(raw);
  assert.equal(parsed.profiles.length, 1);
  assert.equal(JSON.parse(parsed.keys['superai.settings.v1']).provider, 'openrouter');
});

test('Cadangan lengkap: enkripsi frasa sandi menyembunyikan seluruh isi dan bisa dibuka kembali', async () => {
  pasangLingkungan();
  const result = await backup.buildFullBackupFile({ passphrase: PASS });
  assert.equal(result.encrypted, true);
  assert.match(result.filename, /-terenkripsi\.json$/);
  const text = result.content;
  assert.equal(text.includes(SECRET), false, 'kunci API tidak boleh terbaca di berkas terenkripsi');
  assert.equal(text.includes(GEMINI), false);
  assert.equal(text.includes('Isi percakapan rahasia'), false);
  assert.equal(text.includes(PASS), false, 'frasa sandi tidak boleh tersimpan');
  const envelope = JSON.parse(text);
  assert.equal(envelope.encrypted, true);
  assert.equal(envelope.kdf, 'PBKDF2-SHA256');
  assert.ok(envelope.iter >= 100_000);
  assert.ok(envelope.salt.length > 10 && envelope.iv.length > 10 && envelope.data.length > 20);
  assert.equal(envelope.profiles, undefined);
  assert.equal(envelope.keys, undefined);

  // Parser polos menolak berkas terenkripsi dengan pesan jelas.
  assert.throws(() => backup.parseFullBackup(text), /terenkripsi/i);
  await assert.rejects(() => backup.parseFullBackupFile(text), /frasa sandi/i);
  await assert.rejects(() => backup.parseFullBackupFile(text, 'frasa-salah-sekali'), /salah atau berkas rusak/i);

  const opened = await backup.parseFullBackupFile(text, PASS);
  assert.equal(opened.kind, 'full-backup');
  const settings = JSON.parse(opened.keys['superai.settings.v1']);
  assert.equal(settings.openrouterKey, SECRET);
  assert.ok(opened.keys['superai.conversations.v1']);
});

test('Cadangan lengkap: frasa sandi pendek dan ciphertext rusak ditolak', async () => {
  pasangLingkungan();
  const data = await backup.exportFullBackup();
  await assert.rejects(() => backup.encryptFullBackup(data, 'pendek'), /minimal 8 karakter/);
  const envelope = await backup.encryptFullBackup(data, PASS);
  const tampered = { ...envelope, data: envelope.data.slice(0, -4) + 'AAAA' };
  await assert.rejects(() => backup.parseFullBackupFile(JSON.stringify(tampered), PASS), /salah atau berkas rusak/i);
  const broken = { ...envelope, salt: '' };
  await assert.rejects(() => backup.parseFullBackupFile(JSON.stringify(broken), PASS), /rusak atau tidak dikenali/i);
});

// Enkripsi menyembunyikan kunci API dan isi chat di dalam berkas terenkripsi.
test('Cadangan lengkap: enkripsi menyembunyikan kunci API di dalam berkas terenkripsi', async () => {
  pasangLingkungan();
  const result = await backup.buildFullBackupFile({ passphrase: PASS });
  const text = result.content;
  const envelope = JSON.parse(text);
  assert.equal(envelope.encrypted, true);
  // Kunci API tidak boleh terbaca di berkas terenkripsi.
  assert.equal(text.includes(SECRET), false, 'OpenRouter key tidak boleh terbaca');
  assert.equal(text.includes(GEMINI), false, 'Gemini key tidak boleh terbaca');
  // Isi chat tidak boleh terbaca di berkas terenkripsi.
  assert.equal(text.includes('Isi percakapan rahasia'), false);
});

// Enkripsi cadangan terenkripsi bisa dibuka kembali dengan frase sandi yang benar.
test('Cadangan lengkap: berkas terenkripsi bisa dibuka kembali dengan frase sandi yang benar', async () => {
  pasangLingkungan();
  const result = await backup.buildFullBackupFile({ passphrase: PASS });
  const opened = await backup.parseFullBackupFile(result.content, PASS);
  assert.equal(opened.kind, 'full-backup');
  assert.equal(JSON.parse(opened.keys['superai.settings.v1']).openrouterKey, SECRET);
  assert.ok(opened.keys['superai.conversations.v1']);
});

// Enkripsi frasa sandi pendek dan ciphertext rusak ditolak
test('Cadangan lengkap: frasa sandi pendek dan ciphertext rusak ditolak', async () => {
  pasangLingkungan();
  const data = await backup.exportFullBackup();
  await assert.rejects(() => backup.encryptFullBackup(data, 'pendek'), /minimal 8 karakter/);
  const envelope = await backup.encryptFullBackup(data, PASS);
  const tampered = { ...envelope, data: envelope.data.slice(0, -4) + 'AAAA' };
  await assert.rejects(() => backup.parseFullBackupFile(JSON.stringify(tampered), PASS), /salah atau berkas rusak/i);
  const broken = { ...envelope, salt: '' };
  await assert.rejects(() => backup.parseFullBackupFile(JSON.stringify(broken), PASS), /rusak atau tidak dikenali/i);
});

// Cadangan tanpa frasa sandi tidak menyimpan kunci brankas plaintext.
test('Cadangan tanpa frasa sandi: kunci brankas tidak tersimpan plaintext', async () => {
  pasangLingkungan();
  const result = await backup.buildFullBackupFile();
  const content = result.content;
  // Kunci brankas tidak boleh terbaca di berkas cadangan tanpa enkripsi.
  assert.equal(content.includes('superai.vault.v1'), false, 'vault key tidak boleh plaintext');
  // Tapi pengaturan masih bisa ada (dengan salt dikosongkan).
  assert.ok(content.includes('superai.settings.v1'), 'settings key masih ada tapi akan dikosongkan kunci di dalam');
});

// Enkripsi frasa sandi pendek dan ciphertext rusak ditolak
test('Cadangan lengkap: frasa sandi pendek dan ciphertext rusak ditolak', async () => {
  pasangLingkungan();
  const data = await backup.exportFullBackup();
  await assert.rejects(() => backup.encryptFullBackup(data, 'pendek'), /minimal 8 karakter/);
  const envelope = await backup.encryptFullBackup(data, PASS);
  const tampered = { ...envelope, data: envelope.data.slice(0, -4) + 'AAAA' };
  await assert.rejects(() => backup.parseFullBackupFile(JSON.stringify(tampered), PASS), /salah atau berkas rusak/i);
  const broken = { ...envelope, salt: '' };
  await assert.rejects(() => backup.parseFullBackupFile(JSON.stringify(broken), PASS), /rusak atau tidak dikenali/i);
});
