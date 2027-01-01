import type { ChatRequest, Source } from './types';
import { getSessionKey, onVaultChange, onVaultLock, vaultStatus } from './secret-vault';
import { getDeviceKey } from './device-key';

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

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function encryptList(list: QueuedChat[], key: CryptoKey): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12)) as Uint8Array<ArrayBuffer>;
  const plaintext = new TextEncoder().encode(JSON.stringify(list));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext);
  return JSON.stringify({ v: 1, iv: bytesToBase64(iv), data: bytesToBase64(new Uint8Array(ct)) });
}

async function decryptList(raw: string, key: CryptoKey): Promise<QueuedChat[] | null> {
  try {
    const obj = JSON.parse(raw);
    if (!obj || typeof obj !== 'object' || !obj.iv || !obj.data) return null;
    const iv = base64ToBytes(obj.iv) as Uint8Array<ArrayBuffer>;
    const ct = base64ToBytes(obj.data) as Uint8Array<ArrayBuffer>;
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
    const parsed = JSON.parse(new TextDecoder().decode(pt));
    if (!Array.isArray(parsed)) return null;
    return parsed as QueuedChat[];
  } catch {
    return null;
  }
}

/** Kunci enkripsi aktif, atau null bila brankas ada tetapi sedang terkunci. */
async function queueKey(): Promise<CryptoKey | null> {
  const session = getSessionKey();
  if (session) return session;
  if (vaultStatus() !== 'none') return null;
  return getDeviceKey();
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
    const key = await queueKey();
    let parsed: unknown = null;
    let legacyPlaintext = false;
    if (key) {
      const dec = await decryptList(raw, key);
      if (dec) parsed = dec;
      else {
        // Data lama dari versi yang masih menulis plaintext: baca sekali, lalu simpan ulang terenkripsi.
        try {
          const legacy = JSON.parse(raw);
          if (Array.isArray(legacy)) {
            parsed = legacy;
            legacyPlaintext = true;
          }
        } catch {
          /* bukan plaintext lama; coba kunci perangkat di bawah */
        }
        // Brankas terbuka tetapi antrean masih terkunci kunci perangkat (dibuat sebelum brankas ada):
        // dekripsi dengan kunci perangkat lalu enkripsi ulang dengan kunci brankas.
        if (!parsed && getSessionKey()) {
          const device = await getDeviceKey().catch(() => null);
          const fromDevice = device ? await decryptList(raw, device) : null;
          if (fromDevice) {
            parsed = fromDevice;
            legacyPlaintext = true;
          }
        }
      }
    } else {
      // Brankas terkunci di tab ini: data terenkripsi dibiarkan (tidak bisa dibaca) sampai
      // brankas dibuka lagi; hanya data lama plaintext yang masih dibaca lalu dienkripsi ulang.
      try {
        parsed = JSON.parse(raw);
      } catch {
        store.removeItem(OFFLINE_QUEUE_KEY);
        return [];
      }
      if (!Array.isArray(parsed)) return [];
    }
    if (!Array.isArray(parsed)) return [];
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
      const key = await queueKey();
      // Jangan pernah menulis plaintext: tanpa kunci yang tersedia, antrean tidak disimpan.
      if (!key) return false;
      store.setItem(OFFLINE_QUEUE_KEY, await encryptList(list, key));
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
    if (await decryptList(raw, sessionKey)) return {};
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
      const device = await getDeviceKey().catch(() => null);
      const fromDevice = device ? await decryptList(raw, device) : null;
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
    if (items.length) store.setItem(OFFLINE_QUEUE_KEY, await encryptList(items, sessionKey));
    else store.removeItem(OFFLINE_QUEUE_KEY);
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
