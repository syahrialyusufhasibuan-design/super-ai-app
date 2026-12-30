import type { ChatRequest, Source } from './types';

/**
 * Antrean permintaan chat saat offline.
 *
 * Permintaan yang dibuat tanpa koneksi disimpan di localStorage (perangkat) lalu dikirim
 * otomatis ketika koneksi kembali. Modul ini tidak bergantung pada React sehingga aman
 * dipakai di peramban maupun diuji langsung dengan Node.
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

function notify(): void {
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new Event(OFFLINE_QUEUE_EVENT));
    }
  } catch {
    /* abaikan */
  }
}

/** Baca seluruh antrean; entri rusak dilewati agar satu data cacat tidak memblokir antrean. */
export function loadOfflineQueue(): QueuedChat[] {
  const store = storage();
  if (!store) return [];
  try {
    const raw = store.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is QueuedChat =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.conversationId === 'string' &&
        typeof item.createdAt === 'number' &&
        Boolean(item.body) &&
        typeof item.body === 'object' &&
        Array.isArray(item.body?.messages),
    );
  } catch {
    return [];
  }
}

function saveOfflineQueue(list: QueuedChat[]): boolean {
  const store = storage();
  if (!store) return false;
  try {
    if (!list.length) store.removeItem(OFFLINE_QUEUE_KEY);
    else store.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

export function enqueueChat(item: QueuedChat): boolean {
  const list = loadOfflineQueue();
  if (list.some((x) => x.id === item.id)) return true;
  const ok = saveOfflineQueue([...list, item]);
  if (ok) notify();
  return ok;
}

export function removeQueuedChat(id: string): void {
  const list = loadOfflineQueue();
  const next = list.filter((x) => x.id !== id);
  if (next.length === list.length) return;
  if (saveOfflineQueue(next)) notify();
}

export function queuedForConversation(conversationId: string): QueuedChat[] {
  return loadOfflineQueue().filter((x) => x.conversationId === conversationId);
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
    return { sent: 0, failed: 0, remaining: loadOfflineQueue().length };
  }
  flushing = true;
  let sent = 0;
  let failed = 0;
  try {
    const snapshot = loadOfflineQueue();
    for (const item of snapshot) {
      if (!online()) break;
      // Bisa saja item sudah dihapus (mis. percakapan dihapus) saat menunggu sebelumnya.
      if (!loadOfflineQueue().some((x) => x.id === item.id)) continue;
      let result: OfflineSendResult;
      try {
        result = await send(item);
      } catch (e) {
        result = { ok: false, network: true, error: e instanceof Error ? e.message : String(e) };
      }
      if (result.ok) {
        removeQueuedChat(item.id);
        sent += 1;
      } else if (result.network) {
        // Koneksi putus lagi di tengah pengiriman: hentikan, sisa antrean menunggu online berikutnya.
        break;
      } else {
        removeQueuedChat(item.id);
        failed += 1;
      }
    }
  } finally {
    flushing = false;
  }
  return { sent, failed, remaining: loadOfflineQueue().length };
}
