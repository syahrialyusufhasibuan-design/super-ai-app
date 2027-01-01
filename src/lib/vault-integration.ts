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

    // Cek format terenkripsi
    if (raw.startsWith('iv:')) {
      const vault = vaultStatus();
      if (vault === 'unlocked') {
        try {
          const parts = raw.slice(3).split(':');
          if (parts.length === 2) {
            const decrypted = await decryptDataWithSessionKey(parts[0], parts[1]);
            if (decrypted) return JSON.parse(decrypted) as T;
          }
        } catch {}
      }
      return null;
    }

    // Format plaintext
    return JSON.parse(raw) as T;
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
