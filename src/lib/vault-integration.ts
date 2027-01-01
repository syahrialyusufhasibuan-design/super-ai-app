/** Integrasi brankas dengan semua penyimpanan sensitif.
 * Setiap store yang menyimpan data sensitif harus menggunakan fungsi ini
 * untuk memastikan enkripsi/dekripsi otomatis.
 */

import { vaultStatus, getSessionKey, encryptDataWithSessionKey, decryptDataWithSessionKey } from './secret-vault';
import { getDeviceKey } from './device-key';
import { laporkanGagalSimpan } from './store';

const K_VAULT_PREFIX = 'superai.vault-data.';

/** Simpan data terenkripsi di localStorage dengan prefix vault */
export async function vaultSave(key: string, data: unknown): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  try {
    const json = JSON.stringify(data);
    const vault = vaultStatus();
    if (vault === 'unlocked') {
      const { iv, data: encrypted } = await encryptDataWithSessionKey(json);
      localStorage.setItem(K_VAULT_PREFIX + key, iv + ':' + encrypted);
    } else {
      localStorage.setItem(K_VAULT_PREFIX + key, json);
    }
    return true;
  } catch (e) {
    laporkanGagalSimpan(`Vault data ${key}`, e);
    return false;
  }
}

/** Baca data terdekripsi dari localStorage dengan prefix vault */
export async function vaultRead<T>(key: string): Promise<T | null> {
  if (typeof window === 'undefined') return null;
  const raw = localStorage.getItem(K_VAULT_PREFIX + key);
  if (!raw) return null;

  // Coba plaintext dulu (terbaca walau vault terkunci)
  try {
    return JSON.parse(raw) as T;
  } catch {
    // Bukan JSON plaintext, lanjut cek format terenkripsi
  }

  // Format terenkripsi (ivB64:dataB64) — hanya baca jika vault terbuka
  const colonIdx = raw.indexOf(':');
  if (colonIdx >= 0) {
    const vault = vaultStatus();
    if (vault === 'unlocked') {
      try {
        const ivB64 = raw.slice(0, colonIdx);
        const dataB64 = raw.slice(colonIdx + 1);
        const decrypted = await decryptDataWithSessionKey(ivB64, dataB64);
        if (decrypted) return JSON.parse(decrypted) as T;
      } catch {
        return null;
      }
    }
  }
  return null;
}

/** Hapus data dari localStorage vault */
export function vaultDelete(key: string): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(K_VAULT_PREFIX + key);
}

/** Daftar semua kunci vault */
export function vaultListKeys(): string[] {
  if (typeof window === 'undefined') return [];

  const keys: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key && key.startsWith(K_VAULT_PREFIX)) {
      keys.push(key.slice(K_VAULT_PREFIX.length));
    }
  }
  return keys;
}

/* ── Data sensitif yang wajib selalu terenkripsi (mis. antrean offline) ── */

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

async function encryptEnvelopeWithKey(plaintext: string, key: CryptoKey): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12)) as Uint8Array<ArrayBuffer>;
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(plaintext));
  return JSON.stringify({ v: 1, iv: bytesToBase64(iv), data: bytesToBase64(new Uint8Array(ct)) });
}

async function decryptEnvelopeWithKey(raw: string, key: CryptoKey): Promise<string | null> {
  try {
    const obj = JSON.parse(raw) as { iv?: string; data?: string };
    if (!obj || typeof obj.iv !== 'string' || typeof obj.data !== 'string') return null;
    const iv = base64ToBytes(obj.iv) as Uint8Array<ArrayBuffer>;
    const ct = base64ToBytes(obj.data) as Uint8Array<ArrayBuffer>;
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
    return new TextDecoder().decode(pt);
  } catch {
    return null;
  }
}

/** Enkripsi dengan kunci sesi brankas; null bila brankas tidak terbuka. */
export async function encryptVaultDataWithSession(data: string): Promise<string | null> {
  const session = getSessionKey();
  if (!session) return null;
  try {
    return await encryptEnvelopeWithKey(data, session);
  } catch {
    return null;
  }
}

/** Dekripsi dengan kunci sesi brankas; null bila gagal atau brankas tertutup. */
export async function decryptVaultDataWithSession(raw: string): Promise<string | null> {
  const session = getSessionKey();
  if (!session) return null;
  return decryptEnvelopeWithKey(raw, session);
}

/** Dekripsi dengan kunci perangkat (untuk antrean yang dibuat sebelum brankas ada). */
export async function decryptVaultDataWithDeviceKey(raw: string): Promise<string | null> {
  try {
    const device = await getDeviceKey();
    return await decryptEnvelopeWithKey(raw, device);
  } catch {
    return null;
  }
}

/**
 * Enkripsi data sensitif yang selalu wajib terenkripsi: kunci sesi brankas bila terbuka,
 * kunci perangkat bila brankas belum ada. null bila brankas terkunci (jangan tulis plaintext).
 */
export async function encryptVaultData(data: string): Promise<string | null> {
  const session = getSessionKey();
  if (session) {
    try {
      return await encryptEnvelopeWithKey(data, session);
    } catch {
      return null;
    }
  }
  if (vaultStatus() !== 'none') return null;
  try {
    const device = await getDeviceKey();
    return await encryptEnvelopeWithKey(data, device);
  } catch {
    return null;
  }
}

/** Dekripsi data sensitif dengan kunci sesi (bila terbuka) atau kunci perangkat. */
export async function decryptVaultData(raw: string): Promise<string | null> {
  const session = getSessionKey();
  if (session) {
    const withSession = await decryptEnvelopeWithKey(raw, session);
    if (withSession !== null) return withSession;
    return decryptVaultDataWithDeviceKey(raw);
  }
  if (vaultStatus() !== 'none') return null;
  return decryptVaultDataWithDeviceKey(raw);
}
