import type { PickedAttachment } from './attachments';

/** Simpan daftar lampiran tiap studio di IndexedDB agar bertahan saat pindah tab dan muat ulang. */

const DB_NAME = 'superai-attachments';
const DB_VERSION = 1;
const STORE = 'lists';

interface StoredAttachmentList {
  key: string;
  items: PickedAttachment[];
  updatedAt: number;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB tidak tersedia di browser ini.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'key' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Tidak dapat membuka penyimpanan lampiran.'));
    request.onblocked = () => reject(new Error('Penyimpanan lampiran sedang dipakai tab lain.'));
  });
}

function validItems(value: unknown): PickedAttachment[] {
  if (!Array.isArray(value) || typeof File === 'undefined') return [];
  return value.filter((item): item is PickedAttachment => {
    if (!item || typeof item !== 'object') return false;
    const row = item as Partial<PickedAttachment>;
    return row.file instanceof File && typeof row.path === 'string';
  });
}

export async function loadAttachmentList(key: string): Promise<PickedAttachment[]> {
  try {
    const db = await openDatabase();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE, 'readonly');
      const request = tx.objectStore(STORE).get(key);
      request.onsuccess = () => resolve(validItems((request.result as StoredAttachmentList | undefined)?.items));
      request.onerror = () => resolve([]);
      tx.oncomplete = () => db.close();
      tx.onerror = () => {
        db.close();
        resolve([]);
      };
      tx.onabort = () => {
        db.close();
        resolve([]);
      };
    });
  } catch {
    return [];
  }
}

export interface SaveAttachmentResult {
  ok: boolean;
  /** true bila penyimpanan penuh/diblokir, sehingga lampiran bisa hilang saat muat ulang. */
  penuh?: boolean;
}

function sebabPenyimpanan(e: unknown): boolean {
  const pesan = e instanceof Error ? e.message : String(e ?? '');
  const nama = e instanceof Error ? e.name : '';
  return /quota|penuh|full|denied|security/i.test(pesan) || /QuotaExceeded|SecurityError/i.test(nama);
}

export async function saveAttachmentList(key: string, items: PickedAttachment[]): Promise<SaveAttachmentResult> {
  try {
    const db = await openDatabase();
    return await new Promise<SaveAttachmentResult>((resolve) => {
      let tx: IDBTransaction;
      try {
        tx = db.transaction(STORE, 'readwrite');
      } catch (e) {
        db.close();
        resolve({ ok: false, penuh: sebabPenyimpanan(e) });
        return;
      }
      const store = tx.objectStore(STORE);
      if (items.length) store.put({ key, items, updatedAt: Date.now() } satisfies StoredAttachmentList);
      else store.delete(key);
      tx.oncomplete = () => {
        db.close();
        resolve({ ok: true });
      };
      tx.onerror = () => {
        db.close();
        resolve({ ok: false, penuh: sebabPenyimpanan(tx.error ?? new Error('Gagal simpan')) });
      };
      tx.onabort = () => {
        db.close();
        resolve({ ok: false, penuh: sebabPenyimpanan(tx.error ?? new Error('Transaksi dibatalkan')) });
      };
    });
  } catch (e) {
    /* Penyimpanan gagal atau penuh; daftar lampiran tetap ada di memori. */
    return { ok: false, penuh: sebabPenyimpanan(e) };
  }
}
