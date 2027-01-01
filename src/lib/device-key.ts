/**
 * Kunci perangkat untuk enkripsi data lokal saat brankas belum dibuat.
 *
 * Kunci AES-GCM 256-bit dibuat sekali per peramban, disimpan sebagai CryptoKey
 * non-ekstraktabel di IndexedDB (tidak pernah menjadi teks/base64), lalu dipakai ulang
 * untuk mengenkripsi antrean offline. Bila IndexedDB tidak tersedia, kunci hanya hidup
 * di memori: data tetap tidak pernah ditulis plaintext, tetapi tidak terbaca setelah muat ulang.
 */

const DB_NAME = 'superai.device-keys';
const STORE_NAME = 'keys';
const DB_VERSION = 1;
const QUEUE_KEY_ID = 'offline-queue';

let cached: Promise<CryptoKey> | null = null;

function idbFactory(): IDBFactory | null {
  try {
    return typeof indexedDB === 'undefined' ? null : indexedDB;
  } catch {
    return null;
  }
}

function openDb(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = factory.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Gagal membuka penyimpanan kunci perangkat.'));
  });
}

function readStoredKey(db: IDBDatabase): Promise<CryptoKey | null> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(QUEUE_KEY_ID);
    req.onsuccess = () => {
      const value: unknown = req.result;
      resolve(value && typeof value === 'object' && 'type' in value ? (value as CryptoKey) : null);
    };
    req.onerror = () => reject(req.error ?? new Error('Gagal membaca kunci perangkat.'));
  });
}

function writeStoredKey(db: IDBDatabase, key: CryptoKey): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(key, QUEUE_KEY_ID);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Gagal menyimpan kunci perangkat.'));
  });
}

function generateKey(): Promise<CryptoKey> {
  return globalThis.crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

async function loadOrCreateKey(): Promise<CryptoKey> {
  const factory = idbFactory();
  if (factory) {
    try {
      const db = await openDb(factory);
      try {
        const existing = await readStoredKey(db);
        if (existing) return existing;
        const created = await generateKey();
        await writeStoredKey(db, created);
        return created;
      } finally {
        db.close();
      }
    } catch {
      /* IndexedDB diblokir/rusak: pakai kunci sesi memori di bawah. */
    }
  }
  return generateKey();
}

/** Ambil kunci perangkat (dibuat saat pertama dipakai). Kunci tidak bisa diekspor. */
export function getDeviceKey(): Promise<CryptoKey> {
  if (!cached) {
    cached = loadOrCreateKey().catch((e) => {
      cached = null;
      throw e;
    });
  }
  return cached;
}
