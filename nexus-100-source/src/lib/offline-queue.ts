import type { ChatRequest, Source } from './types';
import { getSessionKey, onVaultChange, onVaultLock, vaultStatus } from './secret-vault';
import {
  encryptVaultData,
  decryptVaultDataWithSession,
  decryptVaultDataWithDeviceKey,
  encryptVaultDataWithSession,
} from './vault-integration';

/**
 * Antrean permintaan chat saat offline.
 *
 * Permintaan yang dibuat tanpa koneksi disimpan di localStorage (perangkat) lalu dikirim
 * otomatis ketika koneksi kembali. Modul ini tidak bergantung pada React sehingga aman
 * dipakai di peramban maupun diuji langsung dengan Node.
 *
 * Isi antrean selalu dienkripsi AES-GCM dan tidak pernah ditulis plaintext:
 * - brankas terbuka  : pakai kunci sesi brankas;
 * - brankas belum ada: pakai kunci perangkat non-ekstraktabel (IndexedDB);
 * - brankas terkunci : antrean baru tidak disimpan; antrean terenkripsi lama dibersihkan
 *   saat brankas dikunci manual, atau menunggu dibuka lagi bila terkunci otomatis.
 */

export const OFFLINE_QUEUE_KEY = 'superai.offline-queue.v1';

/** Event internal agar panel chat memperbarui tampilan antrean di tab yang sama. */
export const OFFLINE_QUEUE_EVENT = 'superai:offline-queue';

export interface QueuedChat {
  id: string;
  conversationId: string;
  body: ChatRequest;
  createdAt: number;
}

export interface OfflineSendResult {
  ok: boolean;
  text?: string;
  provider?: string;
  sources?: Source[];
  error?: string;
  /** true = gangguan koneksi; item tetap di antrean dan dicoba lagi nanti. */
  network?: boolean;
}

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export interface OfflineQueueNotice {
  /** Jumlah item yang dienkripsi ulang ke kunci brankas. */
  migrated?: number;
  /** true = antrean tidak bisa didekripsi dengan kunci mana pun dan sudah dihapus. */
  cleared?: boolean;
}

function notify(detail?: OfflineQueueNotice): void {
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent(OFFLINE_QUEUE_EVENT, { detail: detail ?? {} }));
    }
  } catch {
    /* abaikan */
  }
}

/** Dekripsi daftar antrean menjadi array; null bila gagal atau bukan array. */
async function parseDecryptedList(plain: string | null): Promise<QueuedChat[] | null> {
  if (!plain) return null;
  try {
    const parsed = JSON.parse(plain);
    return Array.isArray(parsed) ? (parsed as QueuedChat[]) : null;
  } catch {
    return null;
  }
}

function validItems(parsed: unknown[]): QueuedChat[] {
  return parsed.filter(
    (item): item is QueuedChat =>
      Boolean(item) &&
      typeof item === 'object' &&
      typeof (item as QueuedChat).id === 'string' &&
      typeof (item as QueuedChat).conversationId === 'string' &&
      typeof (item as QueuedChat).createdAt === 'number' &&
      Boolean((item as QueuedChat).body) &&
      typeof (item as QueuedChat).body === 'object' &&
      Array.isArray((item as QueuedChat).body?.messages),
  );
}

/** Baca seluruh antrean; entri rusak dilewati agar satu data cacat tidak memblokir antrean. */
export async function loadOfflineQueue(): Promise<QueuedChat[]> {
  const store = storage();
  if (!store) return [];
  try {
    const raw = store.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    let parsed: unknown = null;
    let legacyPlaintext = false;
    // Brankas terkunci di tab ini: data terenkripsi dibiarkan (tidak bisa dibaca) sampai
    // brankas dibuka lagi. Jangan coba parse sebagai plaintext - data tidak boleh dibaca.
    if (vaultStatus() !== 'locked') {
      if (getSessionKey()) {
        // Brankas terbuka: coba kunci sesi, lalu kunci perangkat untuk antrean lama.
        const fromSession = await parseDecryptedList(await decryptVaultDataWithSession(raw));
        if (fromSession) parsed = fromSession;
        else {
          const fromDevice = await parseDecryptedList(await decryptVaultDataWithDeviceKey(raw));
          if (fromDevice) {
            parsed = fromDevice;
            legacyPlaintext = true;
          }
        }
      } else {
        // Brankas belum ada: antrean memakai kunci perangkat.
        const fromDevice = await parseDecryptedList(await decryptVaultDataWithDeviceKey(raw));
        if (fromDevice) parsed = fromDevice;
      }
      if (!parsed) {
        // Data lama dari versi yang masih menulis plaintext: baca sekali, lalu simpan ulang terenkripsi.
        try {
          const legacy = JSON.parse(raw);
          if (Array.isArray(legacy)) {
            parsed = legacy;
            legacyPlaintext = true;
          }
        } catch {
          /* bukan plaintext lama */
        }
      }
    }
    if (!parsed || !Array.isArray(parsed)) return [];
    const items = validItems(parsed);
    if (legacyPlaintext) await saveOfflineQueue(items);
    return items;
  } catch {
    return [];
  }
}

async function saveOfflineQueue(list: QueuedChat[]): Promise<boolean> {
  const store = storage();
  if (!store) return false;
  try {
    if (!list.length) store.removeItem(OFFLINE_QUEUE_KEY);
    else {
      // Jangan pernah menulis plaintext: tanpa kunci yang tersedia, antrean tidak disimpan.
      const encrypted = await encryptVaultData(JSON.stringify(list));
      if (!encrypted) return false;
      store.setItem(OFFLINE_QUEUE_KEY, encrypted);
    }
    return true;
  } catch {
    return false;
  }
}

export async function enqueueChat(item: QueuedChat): Promise<boolean> {
  const list = await loadOfflineQueue();
  if (list.some((x) => x.id === item.id)) return true;
  const ok = await saveOfflineQueue([...list, item]);
  if (ok) notify();
  return ok;
}

export async function removeQueuedChat(id: string): Promise<void> {
  const list = await loadOfflineQueue();
  const next = list.filter((x) => x.id !== id);
  if (next.length === list.length) return;
  if (await saveOfflineQueue(next)) notify();
}

export async function queuedForConversation(conversationId: string): Promise<QueuedChat[]> {
  const list = await loadOfflineQueue();
  return list.filter((x) => x.conversationId === conversationId);
}

/**
 * Saat brankas dibuat/dibuka, pindahkan antrean yang terenkripsi dengan kunci perangkat
 * (dibuat sebelum brankas ada) ke kunci brankas. Antrean yang tidak bisa didekripsi dengan
 * kunci mana pun dihapus dengan jelas lewat pemberitahuan, bukan diabaikan diam-diam.
 */
export async function migrateOfflineQueueToVault(): Promise<OfflineQueueNotice> {
  const store = storage();
  if (!store) return {};
  const sessionKey = getSessionKey();
  if (!sessionKey) return {};
  try {
    const raw = store.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return {};
    // Sudah terbaca dengan kunci brankas: tidak perlu dipindahkan.
    if (await decryptVaultDataWithSession(raw)) return {};
    let items: QueuedChat[] = [];
    let recoverable = false;
    try {
      const legacy = JSON.parse(raw);
      if (Array.isArray(legacy)) {
        items = validItems(legacy);
        recoverable = true;
      }
    } catch {
      /* terenkripsi, bukan plaintext */
    }
    if (!recoverable) {
      const fromDevice = await parseDecryptedList(await decryptVaultDataWithDeviceKey(raw));
      if (fromDevice) {
        items = validItems(fromDevice);
        recoverable = true;
      }
    }
    if (!recoverable) {
      store.removeItem(OFFLINE_QUEUE_KEY);
      notify({ cleared: true });
      return { cleared: true };
    }
    if (items.length) {
      const encrypted = await encryptVaultDataWithSession(JSON.stringify(items));
      if (encrypted) store.setItem(OFFLINE_QUEUE_KEY, encrypted);
      else store.removeItem(OFFLINE_QUEUE_KEY);
    } else store.removeItem(OFFLINE_QUEUE_KEY);
    notify({ migrated: items.length });
    return { migrated: items.length };
  } catch {
    return {};
  }
}

/** Bersihkan antrean (dipanggil saat brankas dikunci). */
export function clearOfflineQueue(): void {
  const store = storage();
  try {
    store?.removeItem(OFFLINE_QUEUE_KEY);
  } catch {
    /* abaikan */
  }
  notify();
}

// Bersihkan antrean otomatis saat brankas dikunci.
onVaultLock(() => {
  clearOfflineQueue();
});

let migrationChain: Promise<void> = Promise.resolve();

// Pindahkan antrean lama (kunci perangkat) ke kunci brankas saat brankas dibuat atau dibuka.
onVaultChange(() => {
  if (vaultStatus() !== 'unlocked') return;
  migrationChain = migrationChain
    .then(() => migrateOfflineQueueToVault())
    .then(() => undefined)
    .catch(() => undefined);
});

/** Tunggu pemindahan antrean otomatis selesai (dipakai uji dan sebelum menutup halaman). */
export function flushOfflineQueueMigration(): Promise<void> {
  return migrationChain.catch(() => undefined);
}

/** Berlangganan perubahan antrean (tab yang sama) dan perubahan dari tab lain. */
export function subscribeOfflineQueue(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const onStorage = (e: StorageEvent) => {
    if (e.key === OFFLINE_QUEUE_KEY || e.key === null) listener();
  };
  window.addEventListener(OFFLINE_QUEUE_EVENT, listener);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(OFFLINE_QUEUE_EVENT, listener);
    window.removeEventListener('storage', onStorage);
  };
}

let flushing = false;

export interface FlushSummary {
  sent: number;
  failed: number;
  remaining: number;
}

/**
 * Kirim antrean satu per satu sesuai urutan masuk. Item yang berhasil atau gagal permanen
 * dibuang dari antrean; item yang gagal karena koneksi tetap menunggu percobaan berikutnya.
 */
export async function flushOfflineQueue(
  send: (item: QueuedChat) => Promise<OfflineSendResult>,
  opts?: { isOnline?: () => boolean },
): Promise<FlushSummary> {
  const online = opts?.isOnline ?? (() => typeof navigator === 'undefined' || navigator.onLine !== false);
  if (flushing || !online()) {
    return { sent: 0, failed: 0, remaining: (await loadOfflineQueue()).length };
  }
  flushing = true;
  let sent = 0;
  let failed = 0;
  try {
    const snapshot = await loadOfflineQueue();
    for (const item of snapshot) {
      if (!online()) break;
      // Bisa saja item sudah dihapus (mis. percakapan dihapus) saat menunggu sebelumnya.
      if (!(await loadOfflineQueue()).some((x) => x.id === item.id)) continue;
      let result: OfflineSendResult;
      try {
        result = await send(item);
      } catch (e) {
        result = { ok: false, network: true, error: e instanceof Error ? e.message : String(e) };
      }
      if (result.ok) {
        await removeQueuedChat(item.id);
        sent += 1;
      } else if (result.network) {
        // Koneksi putus lagi di tengah pengiriman: hentikan, sisa antrean menunggu online berikutnya.
        break;
      } else {
        await removeQueuedChat(item.id);
        failed += 1;
      }
    }
  } finally {
    flushing = false;
  }
  return { sent, failed, remaining: (await loadOfflineQueue()).length };
}
