/** Integrasi brankas dengan semua penyimpanan sensitif.
 * Setiap store yang menyimpan data sensitif harus menggunakan fungsi ini
 * untuk memastikan enkripsi/dekripsi otomatis.
 */

import { vaultStatus, encryptDataWithSessionKey, decryptDataWithSessionKey } from './secret-vault';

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
      // Simpan plaintext jika vault terkunci
      localStorage.setItem(K_VAULT_PREFIX + key, json);
    }
    return true;
  } catch {
    return false;
  }
}

/** Baca data terdekripsi dari localStorage dengan prefix vault */
export async function vaultRead<T>(key: string): Promise<T | null> {
  if (typeof window === 'undefined') return null;

  try {
    const raw = localStorage.getItem(K_VAULT_PREFIX + key);
    if (!raw) return null;

    // Coba baca sebagai plaintext JSON terlebih dahulu.
    // Data plaintext harus tetap terbaca walau vault terkunci.
    try {
      return JSON.parse(raw) as T;
    } catch {
      // Bukan JSON plaintext, lanjut cek format terenkripsi.
    }

    // Format terenkripsi (ivB64:dataB64) — hanya baca jika vault terbuka
    const colonIdx = raw.indexOf(':');
    if (colonIdx > 0) {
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
      // Jika vault terkunci, tetap return null untuk data terenkripsi
      return null;
    }

    // Bukan plaintext dan bukan format terenkripsi
    return null;
  } catch {
    return null;
  }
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
