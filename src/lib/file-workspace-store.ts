import { sanitizeWorkspace, type FileWorkspace } from './file-workspace';

const DB_NAME = 'superai-file-editor';
const DB_VERSION = 1;
const STORE = 'workspaces';

export interface StoredWorkspace {
  profileId: string;
  workspace: FileWorkspace;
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
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'profileId' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Tidak dapat membuka penyimpanan workspace.'));
    request.onblocked = () => reject(new Error('Penyimpanan workspace sedang dipakai tab lain.'));
  });
}

export async function loadFileWorkspace(profileId: string): Promise<FileWorkspace | null> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const request = tx.objectStore(STORE).get(profileId);
    request.onsuccess = () => resolve(sanitizeWorkspace((request.result as StoredWorkspace | undefined)?.workspace));
    request.onerror = () => reject(request.error ?? new Error('Workspace tidak dapat dibaca.'));
    tx.oncomplete = () => db.close();
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Workspace tidak dapat dibaca.'));
    };
  });
}

export async function saveFileWorkspace(profileId: string, workspace: FileWorkspace): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put({ profileId, workspace } satisfies StoredWorkspace);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Workspace tidak dapat disimpan.'));
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error ?? new Error('Penyimpanan workspace dibatalkan.'));
    };
  });
}

/** Semua workspace file-editor per profil — dipakai cadangan lengkap perangkat. */
export async function loadAllFileWorkspaces(): Promise<StoredWorkspace[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const request = tx.objectStore(STORE).getAll();
    request.onsuccess = () => {
      const rows = (Array.isArray(request.result) ? request.result : []) as StoredWorkspace[];
      resolve(
        rows
          .filter((row) => row && typeof row.profileId === 'string')
          .map((row) => ({ profileId: row.profileId, workspace: sanitizeWorkspace(row.workspace) }))
          .filter((row): row is StoredWorkspace => Boolean(row.workspace)),
      );
    };
    request.onerror = () => reject(request.error ?? new Error('Workspace tidak dapat dibaca.'));
    tx.oncomplete = () => db.close();
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Workspace tidak dapat dibaca.'));
    };
  });
}

/** Tulis ulang seluruh workspace (opsional setelah dikosongkan) dalam satu transaksi. */
export async function replaceFileWorkspaces(items: StoredWorkspace[], clear = false): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    if (clear) store.clear();
    for (const item of items) store.put(item satisfies StoredWorkspace);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Workspace tidak dapat dipulihkan.'));
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error ?? new Error('Pemulihan workspace dibatalkan.'));
    };
  });
}

export async function deleteFileWorkspace(profileId: string): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(profileId);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Workspace tidak dapat dihapus.'));
    };
  });
}
