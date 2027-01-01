/**
 * Brankas kunci API lokal: kunci rahasia dienkripsi AES-GCM 256-bit dengan kunci turunan
 * PBKDF2-SHA256 dari frasa sandi pengguna. Frasa sandi tidak pernah disimpan; hanya
 * ciphertext + salt + IV yang ditulis ke localStorage. Kunci sesi hanya hidup di memori.
 */
import { workspaceKey } from './profiles';

export const VAULT_KEY = 'superai.vault.v1';
export const MIN_PASSPHRASE = 8;
export const DEFAULT_ITERATIONS = 210_000;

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
  v: 1;
  kdf: 'PBKDF2-SHA256';
  iter: number;
  salt: string;
  iv: string;
  data: string;
  updatedAt: number;
}

export type VaultStatus = 'none' | 'locked' | 'unlocked';

interface VaultSession {
  key: CryptoKey;
  salt: Uint8Array;
  iter: number;
  keyName: string;
}

let session: VaultSession | null = null;
let sessionSecrets: SecretMap = {};
let writeChain: Promise<void> = Promise.resolve();
const vaultLockListeners: Array<() => void> = [];

/** Daftarkan pendengar yang dipanggil saat brankas dikunci (mis. untuk membersihkan antrean offline). */
export function onVaultLock(cb: () => void): () => void {
  vaultLockListeners.push(cb);
  return () => {
    const i = vaultLockListeners.indexOf(cb);
    if (i >= 0) vaultLockListeners.splice(i, 1);
  };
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
  const cipher = await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, plain);
  return { iv: bytesToB64(iv), data: bytesToB64(new Uint8Array(cipher)) };
}

function isVaultBlob(value: unknown): value is VaultBlob {
  if (!value || typeof value !== 'object') return false;
  const b = value as Record<string, unknown>;
  return (
    b.v === 1 &&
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
    b.data.length > 0
  );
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

async function decryptBlob(blob: VaultBlob, passphrase: string): Promise<{ key: CryptoKey; secrets: SecretMap }> {
  if (!isVaultBlob(blob)) throw new Error('Berkas brankas rusak atau tidak dikenali.');
  const salt = b64ToBytes(blob.salt);
  const iv = b64ToBytes(blob.iv);
  const data = b64ToBytes(blob.data);
  const key = await deriveKey(passphrase, salt as Uint8Array, blob.iter);
  let plain: ArrayBuffer;
  try {
    plain = await globalThis.crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, data as BufferSource);
  } catch {
    throw new Error('Frasa sandi salah atau berkas brankas rusak.');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(plain));
  } catch {
    throw new Error('Isi brankas tidak bisa dibaca.');
  }
  if (!parsed || typeof parsed !== 'object') throw new Error('Isi brankas tidak bisa dibaca.');
  return { key, secrets: cleanSecrets(parsed as Record<string, unknown>) };
}

/** Dekripsi blob brankas menjadi peta kunci rahasia (murni, tanpa localStorage). */
export async function decryptSecrets(passphrase: string, blob: VaultBlob): Promise<SecretMap> {
  const { secrets } = await decryptBlob(blob, passphrase);
  return secrets;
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
  session = { key, salt, iter: DEFAULT_ITERATIONS, keyName };
  sessionSecrets = clean;
  return blob;
}

/** Buka brankas dengan frasa sandi. Melempar galat bila frasa salah. */
export async function unlockVault(passphrase: string): Promise<SecretMap> {
  const keyName = vaultKeyName();
  const blob = readBlob(keyName);
  if (!blob) throw new Error('Belum ada brankas di perangkat ini.');
  const { key, secrets } = await decryptBlob(blob, passphrase);
  session = { key, salt: b64ToBytes(blob.salt) as Uint8Array, iter: blob.iter, keyName };
  sessionSecrets = secrets;
  return { ...sessionSecrets };
}

/** Kunci brankas: hapus kunci sesi dan kunci rahasia dari memori. */
export function lockVault(): void {
  session = null;
  sessionSecrets = {};
  for (const cb of [...vaultLockListeners]) {
    try {
      cb();
    } catch {
      /* abaikan */
    }
  }
}

/** Hapus brankas terenkripsi beserta kunci rahasianya dari perangkat. */
export function removeVault(): void {
  lockVault();
  const s = storage();
  if (s) {
    try {
      s.removeItem(vaultKeyName());
    } catch {
      /* abaikan */
    }
  }
}

function persistVaultSecrets(): Promise<void> {
  const current = session;
  if (!current) return Promise.resolve();
  const snapshot = { ...sessionSecrets };
  writeChain = writeChain
    .catch(() => undefined)
    .then(async () => {
      const s = storage();
      if (!s) return;
      const { iv, data } = await encryptWithKey(current.key, snapshot);
      const existing = readBlob(current.keyName);
      const blob: VaultBlob = {
        v: 1,
        kdf: 'PBKDF2-SHA256',
        iter: current.iter,
        salt: bytesToB64(current.salt),
        iv,
        data,
        updatedAt: Date.now(),
      };
      // Pertahankan salt lama bila blob sudah ada agar frasa sandi yang sama tetap membuka.
      if (existing) blob.salt = existing.salt;
      s.setItem(current.keyName, JSON.stringify(blob));
    });
  return writeChain;
}

/** Ubah sebagian kunci rahasia (string kosong menghapus kunci) lalu enkripsi ulang. */
export function updateVaultSecrets(patch: Record<string, string>): Promise<void> {
  if (!session) return Promise.resolve();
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

/** Kunci sesi CryptoKey yang aktif bila brankas terbuka. */
export function getSessionKey(): CryptoKey | null {
  return session?.key ?? null;
}

function hasPlaintextSecrets(settings: Record<string, unknown>): boolean {
  return Object.keys(collectSecrets(settings)).length > 0;
}
