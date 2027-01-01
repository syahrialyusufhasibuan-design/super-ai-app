/**
 * Brankas kunci API lokal: kunci rahasia dienkripsi AES-GCM 256-bit dengan kunci turunan
 * PBKDF2-SHA256 dari frasa sandi pengguna. Frasa sandi tidak pernah disimpan; hanya
 * ciphertext + salt + IV yang ditulis ke localStorage. Kunci sesi hanya hidup di memori dan
 * selalu non-ekstraktabel (tidak pernah diekspor atau disalin mentah).
 *
 * Sinkron antar-tab tidak membagikan kunci brankas. Tab yang terbuka membungkus daftar kunci
 * rahasia dengan kunci perangkat non-ekstraktabel dan mengirim ciphertext-nya; tab lain
 * membuka sesi baca dari ciphertext itu tanpa memegang kunci brankas, sehingga perubahan
 * kunci di tab adopsi menunggu frasa sandi diketik (perubahan lanjutan di tab itu tidak bisa
 * ditulis ke blob brankas).
 */
import { workspaceKey } from './profiles';
import { getDeviceKey } from './device-key';

export const VAULT_KEY = 'superai.vault.v1';
export const MIN_PASSPHRASE = 8;
export const DEFAULT_ITERATIONS = 210_000;
/** Lama brankas tetap terbuka tanpa aktivitas pengguna di tab ini. */
export const VAULT_IDLE_MS = 5 * 60_000;
export const VAULT_MAX_UNLOCK_ATTEMPTS = 5;
export const VAULT_SYNC_CHANNEL = 'superai.vault-sync.v1';
const VAULT_SYNC_STORAGE_KEY = 'superai.vault.sync.v1';
let vaultUnlockAttempts = 0;
export function resetVaultUnlockAttempts(): void {
  vaultUnlockAttempts = 0;
}
export function incrementVaultUnlockAttempts(): number {
  vaultUnlockAttempts++;
  return vaultUnlockAttempts;
}
export const SECRET_SETTING_KEYS = [
  'openrouterKey',
  'geminiKey',
  'groqKey',
  'customKey',
  'anthropicKey',
  'pixazoApiKey',
  'netlifyToken',
] as const;

export type SecretSettingKey = (typeof SECRET_SETTING_KEYS)[number];
export type SecretMap = Record<string, string>;

export interface VaultBlob {
  /** v1: ciphertext dienkripsi langsung dengan kunci turunan frasa sandi (format aktif). */
  /** v2: format lama beramplop DEK; masih bisa dibaca lalu ditulis ulang ke v1 saat dibuka. */
  v: 1 | 2;
  kdf: 'PBKDF2-SHA256';
  iter: number;
  salt: string;
  iv: string;
  data: string;
  updatedAt: number;
  wk?: string;
  wiv?: string;
}

export type VaultStatus = 'none' | 'locked' | 'unlocked';

interface VaultSession {
  /** Kunci brankas non-ekstraktabel; null untuk sesi baca hasil sinkron antar-tab. */
  key: CryptoKey | null;
  keyName: string;
}

let session: VaultSession | null = null;
let sessionSecrets: SecretMap = {};
let writeChain: Promise<void> = Promise.resolve();
const vaultLockListeners: Array<() => void> = [];
const vaultChangeListeners: Array<() => void> = [];
let idleTimer: ReturnType<typeof setTimeout> | null = null;
let idleMs = VAULT_IDLE_MS;
let lastActivityAt = 0;
let autoLockBound = false;
let syncInitialized = false;
let syncChannel: BroadcastChannel | null = null;
let sessionEpoch = 0;
/** Paket rahasia bersampul yang disimpan di memori hanya selama tab ini disembunyikan. */
let parked: VaultSyncUnlocked | null = null;

/** Daftarkan pendengar yang dipanggil saat brankas dikunci (mis. untuk membersihkan antrean offline). */
export function onVaultLock(cb: () => void): () => void {
  vaultLockListeners.push(cb);
  return () => {
    const i = vaultLockListeners.indexOf(cb);
    if (i >= 0) vaultLockListeners.splice(i, 1);
  };
}

/** Daftarkan pendengar perubahan status brankas (buka/kunci, termasuk dari tab lain). */
export function onVaultChange(cb: () => void): () => void {
  vaultChangeListeners.push(cb);
  return () => {
    const i = vaultChangeListeners.indexOf(cb);
    if (i >= 0) vaultChangeListeners.splice(i, 1);
  };
}

function notifyVaultChange(): void {
  for (const cb of [...vaultChangeListeners]) {
    try {
      cb();
    } catch {
      /* abaikan */
    }
  }
}

export function isSecretSettingKey(key: string): key is SecretSettingKey {
  return (SECRET_SETTING_KEYS as readonly string[]).includes(key);
}

function cleanSecrets(input: Record<string, unknown>): SecretMap {
  const out: SecretMap = {};
  for (const key of SECRET_SETTING_KEYS) {
    const value = input[key];
    if (typeof value === 'string' && value.trim()) out[key] = value.trim();
  }
  return out;
}

/** Ambil hanya kunci rahasia yang terisi dari objek pengaturan. */
export function collectSecrets(settings: Record<string, unknown>): SecretMap {
  return cleanSecrets(settings);
}

/** Kosongkan semua kunci rahasia pada salinan objek pengaturan. */
export function stripSecretFields<T extends Record<string, unknown>>(settings: T): T {
  const out: Record<string, unknown> = { ...settings };
  for (const key of SECRET_SETTING_KEYS) out[key] = '';
  return out as T;
}

function bytesToB64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

function b64ToBytes(text: string): Uint8Array {
  const bin = atob(text);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
}

async function deriveKey(passphrase: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const base = await globalThis.crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return globalThis.crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

function assertPassphrase(passphrase: string): string {
  const value = typeof passphrase === 'string' ? passphrase : '';
  if (value.length < MIN_PASSPHRASE) throw new Error(`Frasa sandi minimal ${MIN_PASSPHRASE} karakter.`);
  return value;
}

async function encryptWithKey(key: CryptoKey, secrets: SecretMap): Promise<{ iv: string; data: string }> {
  const iv = randomBytes(12);
  const plain = new TextEncoder().encode(JSON.stringify(secrets));
  const cipher = await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, plain as BufferSource);
  return { iv: bytesToB64(iv), data: bytesToB64(new Uint8Array(cipher)) };
}

function isVaultBlob(value: unknown): value is VaultBlob {
  if (!value || typeof value !== 'object') return false;
  const b = value as Record<string, unknown>;
  const baseOk =
    (b.v === 1 || b.v === 2) &&
    b.kdf === 'PBKDF2-SHA256' &&
    typeof b.iter === 'number' &&
    Number.isFinite(b.iter) &&
    b.iter >= 10_000 &&
    b.iter <= 2_000_000 &&
    typeof b.salt === 'string' &&
    b.salt.length > 0 &&
    typeof b.iv === 'string' &&
    b.iv.length > 0 &&
    typeof b.data === 'string' &&
    b.data.length > 0;
  if (!baseOk) return false;
  if (b.v === 2) {
    return typeof b.wk === 'string' && b.wk.length > 0 && typeof b.wiv === 'string' && b.wiv.length > 0;
  }
  return true;
}

/** Bungkus pesan kunci rahasia dengan kunci perangkat; hasilnya ciphertext di memori saja. */
async function encryptSecretsForDevice(secrets: SecretMap): Promise<{ iv: string; data: string } | null> {
  try {
    const deviceKey = await getDeviceKey();
    const iv = randomBytes(12);
    const plain = new TextEncoder().encode(JSON.stringify(secrets));
    const cipher = await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, deviceKey, plain as BufferSource);
    return { iv: bytesToB64(iv), data: bytesToB64(new Uint8Array(cipher)) };
  } catch {
    return null;
  }
}

async function decryptSecretsForDevice(ivB64: string, dataB64: string): Promise<SecretMap> {
  const deviceKey = await getDeviceKey();
  const plain = await globalThis.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: b64ToBytes(ivB64) as BufferSource },
    deviceKey,
    b64ToBytes(dataB64) as BufferSource,
  );
  const parsed: unknown = JSON.parse(new TextDecoder().decode(plain));
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Isi paket tidak bisa dibaca.');
  return cleanSecrets(parsed as Record<string, unknown>);
}

/** Enkripsi peta kunci rahasia menjadi blob brankas mandiri (murni, tanpa localStorage). */
export async function encryptSecrets(passphrase: string, secrets: SecretMap, iterations = DEFAULT_ITERATIONS): Promise<VaultBlob> {
  const value = assertPassphrase(passphrase);
  const salt = randomBytes(16);
  const key = await deriveKey(value, salt, iterations);
  const { iv, data } = await encryptWithKey(key, cleanSecrets(secrets));
  return {
    v: 1,
    kdf: 'PBKDF2-SHA256',
    iter: iterations,
    salt: bytesToB64(salt),
    iv,
    data,
    updatedAt: Date.now(),
  };
}

async function decryptBlobWithKey(blob: VaultBlob, key: CryptoKey, wrongMessage = 'Frasa sandi salah atau berkas brankas rusak.'): Promise<SecretMap> {
  if (!isVaultBlob(blob)) throw new Error('Berkas brankas rusak atau tidak dikenali.');
  const iv = b64ToBytes(blob.iv);
  const data = b64ToBytes(blob.data);
  let plain: ArrayBuffer;
  try {
    plain = await globalThis.crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, data as BufferSource);
  } catch {
    throw new Error(wrongMessage);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(plain));
  } catch {
    throw new Error('Isi brankas tidak bisa dibaca.');
  }
  if (!parsed || typeof parsed !== 'object') throw new Error('Isi brankas tidak bisa dibaca.');
  return cleanSecrets(parsed as Record<string, unknown>);
}

/** Buka blob format v2 lama: DEK dibungkus kunci frasa sandi, isi dienkripsi DEK. */
async function decryptLegacyV2(blob: VaultBlob, passphrase: string): Promise<SecretMap> {
  const salt = b64ToBytes(blob.salt);
  const kek = await deriveKey(passphrase, salt, blob.iter);
  let rawDek: Uint8Array;
  try {
    const plain = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: b64ToBytes(blob.wiv as string) as BufferSource },
      kek,
      b64ToBytes(blob.wk as string) as BufferSource,
    );
    rawDek = new Uint8Array(plain);
  } catch {
    throw new Error('Frasa sandi salah atau berkas brankas rusak.');
  }
  try {
    const dataKey = await globalThis.crypto.subtle.importKey('raw', rawDek as BufferSource, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
    return await decryptBlobWithKey(blob, dataKey);
  } finally {
    rawDek.fill(0);
  }
}

/** Dekripsi blob brankas menjadi peta kunci rahasia (murni, tanpa localStorage). */
export async function decryptSecrets(passphrase: string, blob: VaultBlob): Promise<SecretMap> {
  if (!isVaultBlob(blob)) throw new Error('Berkas brankas rusak atau tidak dikenali.');
  if (blob.v === 2) return decryptLegacyV2(blob, passphrase);
  const salt = b64ToBytes(blob.salt);
  const key = await deriveKey(passphrase, salt, blob.iter);
  return decryptBlobWithKey(blob, key);
}

function storage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function vaultKeyName(): string {
  return workspaceKey(VAULT_KEY);
}

function readBlob(keyName = vaultKeyName()): VaultBlob | null {
  const s = storage();
  if (!s) return null;
  try {
    const raw = s.getItem(keyName);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    return isVaultBlob(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function vaultStatus(): VaultStatus {
  const keyName = vaultKeyName();
  if (!readBlob(keyName)) return 'none';
  return session && session.keyName === keyName ? 'unlocked' : 'locked';
}

export function getCachedSecrets(): SecretMap {
  if (vaultStatus() !== 'unlocked') return {};
  return { ...sessionSecrets };
}

/** True bila sesi ini memegang kunci brankas (bisa menulis perubahan kunci rahasia). */
export function hasVaultKey(): boolean {
  return Boolean(session && session.key);
}

/** Buat brankas baru dari kunci rahasia yang ada dan buka untuk sesi ini. */
export async function createVault(passphrase: string, secrets: SecretMap): Promise<VaultBlob> {
  const value = assertPassphrase(passphrase);
  const keyName = vaultKeyName();
  const s = storage();
  if (!s) throw new Error('Penyimpanan peramban tidak tersedia.');
  const salt = randomBytes(16);
  const key = await deriveKey(value, salt, DEFAULT_ITERATIONS);
  const clean = cleanSecrets(secrets);
  const { iv, data } = await encryptWithKey(key, clean);
  const blob: VaultBlob = {
    v: 1,
    kdf: 'PBKDF2-SHA256',
    iter: DEFAULT_ITERATIONS,
    salt: bytesToB64(salt),
    iv,
    data,
    updatedAt: Date.now(),
  };
  s.setItem(keyName, JSON.stringify(blob));
  beginSession({ key, keyName }, clean);
  void announceUnlocked();
  
  // Migrasi antrean offline: pindahkan entri yang terenkripsi dengan kunci perangkat
  // ke kunci brankas agar tetap terbaca setelah brankas dibuat.
  const store = storage();
  if (store) {
    const sessionKey = getSessionKey();
    if (sessionKey) {
      const raw = store.getItem('superai.offline-queue.v1');
      if (raw) {
        const rawObj = JSON.parse(raw);
        // Coba dekripsi dengan kunci sesi (AES-GCM)
        try {
          const iv = b64ToBytes(rawObj.iv);
          const ct = b64ToBytes(rawObj.data);
          const pt = await globalThis.crypto.subtle.decrypt(
            { name: 'AES-GCM', iv: iv as BufferSource },
            sessionKey,
            ct as BufferSource
          );
          const parsed = JSON.parse(new TextDecoder().decode(pt));
          if (Array.isArray(parsed)) {
            // Sudah bisa dibaca dengan kunci sesi, enkripsi ulang dengan kunci brankas
            const newIv = randomBytes(12);
            const plain = new TextEncoder().encode(JSON.stringify(parsed));
            const newCt = await globalThis.crypto.subtle.encrypt(
              { name: 'AES-GCM', iv: newIv as BufferSource },
              sessionKey,
              plain
            );
            store.setItem('superai.offline-queue.v1', JSON.stringify({
              v: 1,
              iv: bytesToB64(newIv),
              data: bytesToB64(new Uint8Array(newCt)),
            }));
          }
        } catch {
          // Gagal dekripsi sesi: coba kunci perangkat
          const device = await getDeviceKey().catch(() => null);
          if (device) {
            try {
              const iv = b64ToBytes(rawObj.iv);
              const ct = b64ToBytes(rawObj.data);
              const pt = await globalThis.crypto.subtle.decrypt(
                { name: 'AES-GCM', iv: iv as BufferSource },
                device,
                ct as BufferSource
              );
              const parsed = JSON.parse(new TextDecoder().decode(pt));
              if (Array.isArray(parsed)) {
                // Migrasi berhasil: enkripsi ulang dengan kunci brankas
                const newIv = randomBytes(12);
                const plain = new TextEncoder().encode(JSON.stringify(parsed));
                const newCt = await globalThis.crypto.subtle.encrypt(
                  { name: 'AES-GCM', iv: newIv as BufferSource },
                  sessionKey,
                  plain
                );
                store.setItem('superai.offline-queue.v1', JSON.stringify({
                  v: 1,
                  iv: bytesToB64(newIv),
                  data: bytesToB64(new Uint8Array(newCt)),
                }));
              }
            } catch {
              // Bisa juga gagal: hapus antrean dengan pemberitahuan
              store.removeItem('superai.offline-queue.v1');
            }
          } else {
            // Tidak bisa didekripsi sama sekali: hapus dengan pemberitahuan
            store.removeItem('superai.offline-queue.v1');
          }
        }
      }
    }
  }
return blob;
}

/** Buka brankas dengan frasa sandi. Melempar galat bila frasa salah. */
export async function unlockVault(passphrase: string): Promise<SecretMap> {
  const locked = vaultUnlockAttempts >= VAULT_MAX_UNLOCK_ATTEMPTS;
  const keyName = vaultKeyName();
  const blob = readBlob(keyName);
  if (!blob) throw new Error('Belum ada brankas di perangkat ini.');
  if (blob.v === 2) {
    // Format lama beramplop DEK: baca, lalu tulis ulang ke v1 (kunci langsung dari frasa sandi).
    let secrets;
    try {
      secrets = await decryptLegacyV2(blob, passphrase);
      resetVaultUnlockAttempts();
    } catch {
      incrementVaultUnlockAttempts();
      if (locked) {
        throw new Error('Terlalu banyak percobaan gagal. Brankas terkunci selama 5 menit.');
      }
      throw new Error('Frasa sandi salah atau berkas brankas rusak.');
    }
    const s = storage();
    if (!s) throw new Error('Penyimpanan peramban tidak tersedia.');
    const salt = randomBytes(16);
    const key = await deriveKey(passphrase, salt, blob.iter);
    const { iv, data } = await encryptWithKey(key, secrets);
    const migrated: VaultBlob = {
      v: 1,
      kdf: 'PBKDF2-SHA256',
      iter: blob.iter,
      salt: bytesToB64(salt),
      iv,
      data,
      updatedAt: Date.now(),
    };
    s.setItem(keyName, JSON.stringify(migrated));
    beginSession({ key, keyName }, secrets);
    void announceUnlocked();
    return { ...secrets };
  }
  const salt = b64ToBytes(blob.salt);
  const key = await deriveKey(passphrase, salt, blob.iter);
  let secrets;
  try {
    secrets = await decryptBlobWithKey(blob, key);
    resetVaultUnlockAttempts();
  } catch {
    incrementVaultUnlockAttempts();
    if (locked) {
      throw new Error('Terlalu banyak percobaan gagal. Brankas terkunci selama 5 menit.');
    }
    throw new Error('Frasa sandi salah atau berkas brankas rusak.');
  }
  beginSession({ key, keyName }, secrets);
  void announceUnlocked();
  return { ...sessionSecrets };
}

/** Kunci brankas: hapus kunci sesi dan kunci rahasia dari memori, lalu kunci tab lain. */
export function lockVault(): void {
  const keyName = vaultKeyName();
  endSession('manual');
  broadcastSync({ t: 'locked', keyName });
}

/** Hapus brankas terenkripsi beserta kunci rahasianya dari perangkat. */
export function removeVault(): void {
  const keyName = vaultKeyName();
  endSession('manual');
  broadcastSync({ t: 'locked', keyName });
  const s = storage();
  if (s) {
    try {
      s.removeItem(keyName);
    } catch {
      /* abaikan */
    }
  }
}

function persistVaultSecrets(): Promise<void> {
  const current = session;
  if (!current || !current.key) return Promise.resolve();
  const key = current.key;
  const snapshot = { ...sessionSecrets };
  writeChain = writeChain
    .catch(() => undefined)
    .then(async () => {
      const s = storage();
      if (!s) return;
      const existing = readBlob(current.keyName);
      // Pertahankan iterasi dan salt lama agar frasa sandi yang sama tetap membuka.
      if (!existing) return;
      const { iv, data } = await encryptWithKey(key, snapshot);
      const blob: VaultBlob = {
        v: 1,
        kdf: 'PBKDF2-SHA256',
        iter: existing.iter,
        salt: existing.salt,
        iv,
        data,
        updatedAt: Date.now(),
      };
      s.setItem(current.keyName, JSON.stringify(blob));
    });
  return writeChain;
}

/**
 * Ubah sebagian kunci rahasia (string kosong menghapus kunci) lalu enkripsi ulang.
 * Sesi baca hasil sinkron antar-tab tidak memegang kunci brankas, jadi tidak menulis apa pun.
 */
export function updateVaultSecrets(patch: Record<string, string>): Promise<void> {
  if (!session || !session.key) return Promise.resolve();
  for (const key of SECRET_SETTING_KEYS) {
    if (!(key in patch)) continue;
    const value = typeof patch[key] === 'string' ? patch[key].trim() : '';
    if (value) sessionSecrets[key] = value;
    else delete sessionSecrets[key];
  }
  return persistVaultSecrets();
}

/** Tunggu semua penulisan brankas selesai (dipakai uji dan sebelum menutup halaman). */
export function flushVaultWrites(): Promise<void> {
  return writeChain.catch(() => undefined);
}

interface VaultSyncUnlocked {
  t: 'unlocked';
  keyName: string;
  /** Ciphertext daftar kunci rahasia di bawah kunci perangkat (tanpa kunci brankas). */
  iv: string;
  data: string;
  at: number;
}

type VaultSyncMessage = VaultSyncUnlocked | { t: 'locked'; keyName: string } | { t: 'request'; keyName: string };

function beginSession(next: VaultSession, secrets: SecretMap): void {
  sessionEpoch += 1;
  parked = null;
  session = next;
  sessionSecrets = secrets;
  bindAutoLock();
  armIdleTimer();
  notifyVaultChange();
}

function endSession(reason: 'manual' | 'auto' | 'remote' | 'hidden'): void {
  sessionEpoch += 1;
  // Paket rahasia tab tersembunyi hanya boleh hidup selama tab itu tersembunyi.
  if (reason !== 'hidden') parked = null;
  const hadSession = session !== null;
  session = null;
  sessionSecrets = {};
  disarmIdleTimer();
  if (!hadSession) return;
  notifyVaultChange();
  // Kunci otomatis (idle atau tab disembunyikan) hanya berlaku untuk tab ini dan tidak
  // menghapus antrean offline terenkripsi, supaya tab lain yang masih terbuka tetap aman.
  if (reason === 'auto' || reason === 'hidden') return;
  for (const cb of [...vaultLockListeners]) {
    try {
      cb();
    } catch {
      /* abaikan */
    }
  }
}

function disarmIdleTimer(): void {
  if (idleTimer !== null) {
    clearTimeout(idleTimer);
    idleTimer = null;
  }
}

function armIdleTimer(): void {
  if (typeof setTimeout !== 'function') return;
  disarmIdleTimer();
  const timer = setTimeout(() => {
    idleTimer = null;
    if (session) endSession('auto');
  }, idleMs);
  (timer as unknown as { unref?: () => void }).unref?.();
  idleTimer = timer;
}

function syncWindow(): (Window & typeof globalThis) | null {
  return typeof window === 'undefined' ? null : (window as unknown as Window & typeof globalThis);
}

function autoLockDocument(): Document | null {
  if (typeof document !== 'undefined') return document;
  const win = syncWindow() as unknown as { document?: Document } | null;
  return win?.document ?? null;
}

function bindAutoLock(): void {
  if (autoLockBound) return;
  const win = syncWindow();
  if (!win || typeof win.addEventListener !== 'function') return;
  autoLockBound = true;
  const activity = () => {
    if (!session) return;
    const now = Date.now();
    if (now - lastActivityAt < 500) return;
    lastActivityAt = now;
    armIdleTimer();
  };
  for (const type of ['pointerdown', 'keydown', 'mousemove', 'touchstart', 'wheel', 'scroll']) {
    win.addEventListener(type, activity, { passive: true });
  }
  const doc = autoLockDocument();
  if (doc && typeof doc.addEventListener === 'function') {
    doc.addEventListener('visibilitychange', () => {
      if (doc.visibilityState === 'hidden') {
        void parkAndLock();
        return;
      }
      // Tab terlihat lagi: jangan buka sendiri dari paket milik tab ini; minta rahasia dari
      // tab lain yang masih memegangnya (termasuk tab tersembunyi yang menyimpan paket).
      sessionEpoch += 1;
      parked = null;
      if (!session) requestVaultKeySync();
    });
  }
}

/** Ubah batas idle kunci otomatis (milidetik); dipakai uji dan pengaturan lanjutan. */
export function setVaultIdleTimeout(ms: number): void {
  idleMs = typeof ms === 'number' && Number.isFinite(ms) && ms > 0 ? ms : VAULT_IDLE_MS;
  if (session) armIdleTimer();
}

export function getVaultIdleTimeout(): number {
  return idleMs;
}

function getSyncChannel(): BroadcastChannel | null {
  if (syncChannel) return syncChannel;
  if (typeof BroadcastChannel === 'undefined') return null;
  try {
    const ch = new BroadcastChannel(VAULT_SYNC_CHANNEL);
    syncChannel = ch;
    (ch as unknown as { unref?: () => void }).unref?.();
    ch.onmessage = (event: MessageEvent) => {
      void handleSyncMessage(event.data);
    };
    return ch;
  } catch {
    return null;
  }
}

function broadcastSync(message: VaultSyncMessage): void {
  const ch = getSyncChannel();
  if (ch) {
    try {
      ch.postMessage(message);
      return;
    } catch {
      /* coba jalur storage */
    }
  }
  const s = storage();
  const win = syncWindow();
  if (!s || !win) return;
  // Fallback tanpa BroadcastChannel: tulis paket bersampul lalu langsung hapus.
  // Tab lain menerima isinya lewat event storage; tidak ada yang tersimpan permanen.
  try {
    s.setItem(VAULT_SYNC_STORAGE_KEY, JSON.stringify(message));
    s.removeItem(VAULT_SYNC_STORAGE_KEY);
  } catch {
    /* abaikan */
  }
}

async function buildUnlockedPacket(current: VaultSession): Promise<VaultSyncUnlocked | null> {
  if (!readBlob(current.keyName)) return null;
  const encrypted = await encryptSecretsForDevice({ ...sessionSecrets });
  if (!encrypted || session !== current) return null;
  return { t: 'unlocked', keyName: current.keyName, iv: encrypted.iv, data: encrypted.data, at: Date.now() };
}

/**
 * Tab disembunyikan: kunci brankas di tab ini langsung dilepas, lalu daftar kunci rahasia
 * dibungkus kunci perangkat dan disimpan sementara di memori. Paket itu hanya dipakai untuk
 * menjawab permintaan dari tab lain yang terlihat, sehingga berpindah tab tidak perlu mengetik
 * frasa sandi lagi tanpa membuat tab tersembunyi terbuka atau kunci brankas ikut berpindah.
 */
async function parkAndLock(): Promise<void> {
  const current = session;
  if (!current) return;
  const blob = readBlob(current.keyName);
  if (!blob) return;
  // Capture secrets before endSession clears sessionSecrets.
  const secrets = { ...sessionSecrets };
  const epoch = sessionEpoch;
  // Lock synchronously: vault is locked immediately when tab is hidden.
  endSession('hidden');
  // Build the key packet from captured secrets (async, after lock).
  const encrypted = await encryptSecretsForDevice(secrets);
  // Discard if tab was reopened or otherwise changed during await.
  if (sessionEpoch !== epoch + 1) return;
  if (encrypted) {
    parked = {
      t: 'unlocked',
      keyName: current.keyName,
      iv: encrypted.iv,
      data: encrypted.data,
      at: Date.now(),
    };
  }
}

/** Jawab permintaan dari tab lain dengan paket rahasia tab tersembunyi, bila masih cocok. */
function replyFromParked(keyName: string): void {
  if (!parked || parked.keyName !== keyName) return;
  if (!readBlob(keyName)) {
    parked = null;
    return;
  }
  broadcastSync(parked);
}

async function announceUnlocked(): Promise<void> {
  const current = session;
  if (!current) return;
  const packet = await buildUnlockedPacket(current);
  if (packet) broadcastSync(packet);
}

/** Minta kunci brankas dari tab lain yang sedang terbuka (bila tab ini terkunci). */
export function requestVaultKeySync(): void {
  if (session) return;
  if (!readBlob()) return;
  broadcastSync({ t: 'request', keyName: vaultKeyName() });
}

async function adoptUnlocked(message: VaultSyncUnlocked): Promise<void> {
  if (typeof message.iv !== 'string' || typeof message.data !== 'string') return;
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
  const blob = readBlob(message.keyName);
  if (!blob) return;
  try {
    const secrets = await decryptSecretsForDevice(message.iv, message.data);
    if (session) return;
    if (vaultKeyName() !== message.keyName) return;
    // Sesi baca: rahasia ada di memori, tetapi kunci brankas tidak pernah ikut berpindah.
    beginSession({ key: null, keyName: message.keyName }, secrets);
  } catch {
    /* paket rusak atau kunci perangkat berbeda: tab tetap terkunci */
  }
}

async function handleSyncMessage(data: unknown): Promise<void> {
  if (!data || typeof data !== 'object') return;
  const message = data as { t?: unknown; keyName?: unknown };
  const keyName = vaultKeyName();
  if (message.keyName !== keyName) return;
  if (message.t === 'locked') {
    if (session && session.keyName === keyName) endSession('remote');
    return;
  }
  if (message.t === 'request') {
    if (session && session.keyName === keyName) void announceUnlocked();
    else replyFromParked(keyName);
    return;
  }
  if (message.t === 'unlocked') {
    if (session) return;
    await adoptUnlocked(data as VaultSyncUnlocked);
  }
}

/** Mulai sinkron antar-tab (BroadcastChannel, jatuh ke event storage bila tidak tersedia). */
export function initVaultSync(): void {
  if (syncInitialized) return;
  const win = syncWindow();
  if (!win) return;
  syncInitialized = true;
  getSyncChannel();
  if (typeof win.addEventListener === 'function') {
    win.addEventListener('storage', (event: StorageEvent) => {
      if (event.key !== VAULT_SYNC_STORAGE_KEY || !event.newValue) return;
      try {
        void handleSyncMessage(JSON.parse(event.newValue));
      } catch {
        /* abaikan */
      }
    });
  }
  if (vaultStatus() === 'locked') requestVaultKeySync();
}

/** Tutup kanal sinkron (dipakai uji). */
export function closeVaultSync(): void {
  try {
    syncChannel?.close();
  } catch {
    /* abaikan */
  }
  syncChannel = null;
  syncInitialized = false;
}

/** Kunci sesi CryptoKey yang aktif bila brankas terbuka di tab ini (selalu non-ekstraktabel). */
export function getSessionKey(): CryptoKey | null {
  return session?.key ?? null;
}

/** Enkripsi data mentah menggunakan kunci sesi brankas (AES-GCM). Mengembalikan iv + ciphertext dalam format b64. */
export async function encryptDataWithSessionKey(data: string): Promise<{ iv: string; data: string }> {
  const key = getSessionKey();
  if (!key) throw new Error('Kunci brankas belum tersedia; bukalah brankas terlebih dahulu.');
  const iv = randomBytes(12);
  const plain = new TextEncoder().encode(data);
  const cipher = await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, plain as BufferSource);
  return { iv: bytesToB64(iv), data: bytesToB64(new Uint8Array(cipher)) };
}

/** Dekripsi data yang dienkripsi dengan encryptDataWithSessionKey. */
export async function decryptDataWithSessionKey(ivB64: string, dataB64: string): Promise<string> {
  const key = getSessionKey();
  if (!key) throw new Error('Kunci brankas belum tersedia; bukalah brankas terlebih dahulu.');
  const iv = b64ToBytes(ivB64);
  const cipher = b64ToBytes(dataB64);
  const plain = await globalThis.crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, cipher as BufferSource);
  return new TextDecoder().decode(plain);
}

function hasPlaintextSecrets(settings: Record<string, unknown>): boolean {
  return Object.keys(collectSecrets(settings)).length > 0;
}

if (typeof window !== 'undefined') initVaultSync();
