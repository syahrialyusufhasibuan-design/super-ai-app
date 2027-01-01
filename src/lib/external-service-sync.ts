/** Sinkronisasi data ke layanan eksternal (GitHub, Notion, Slack, dll.).
 * Menggunakan koneksi yang disimpan di studio-connection-bridge.
 * Menangani offline queue bila koneksi gagal.
 */

import { getStudioConnections, getStudioConnection, saveStudioConnection } from './studio-connection-bridge';
import type { ConnectionId } from './connections';

const K_SYNC_QUEUE = 'superai.sync-queue.v1';

export interface SyncQueueItem {
  id: string;
  studio: string;
  service: ConnectionId;
  data: any;
  createdAt: number;
  retries: number;
}

/** Ambil antrean sinkron yang tertunda */
export function getSyncQueue(): SyncQueueItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(K_SYNC_QUEUE);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

/** Simpan antrean sinkron */
function saveSyncQueue(queue: SyncQueueItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(K_SYNC_QUEUE, JSON.stringify(queue));
  } catch {
    // Penyimpanan penuh — abaikan
  }
}

/** Antrekan sinkronisasi bila layanan tidak tersedia */
export function enqueueSync(studio: string, service: ConnectionId, data: any): void {
  const queue = getSyncQueue();
  queue.push({
    id: crypto.randomUUID?.() || Math.random().toString(36).slice(2),
    studio,
    service,
    data,
    createdAt: Date.now(),
    retries: 0
  });
  saveSyncQueue(queue);
}

/** Proses antrean sinkronisasi (panggil saat koneksi kembali) */
export async function processSyncQueue(): Promise<number> {
  if (typeof window === 'undefined') return 0;
  const queue = getSyncQueue();
  if (queue.length === 0) return 0;

  let processed = 0;
  const remaining: SyncQueueItem[] = [];

  for (const item of queue) {
    try {
      const conn = getStudioConnection(item.studio, item.service);
      if (conn && conn.enabled) {
        // Simulasi sinkronisasi — dalam implementasi nyata, panggil API layanan
        conn.lastSync = Date.now();
        conn.data = JSON.stringify(item.data);
        saveStudioConnection(conn);
        processed++;
      } else {
        // Koneksi dinonaktifkan — coba lagi nanti
        if (item.retries < 3) {
          item.retries++;
          remaining.push(item);
        }
      }
    } catch {
      if (item.retries < 3) {
        item.retries++;
        remaining.push(item);
      }
    }
  }

  saveSyncQueue(remaining);
  return processed;
}

/** Sinkronkan studio ke layanan eksternal (langsung atau antrekan) */
export async function syncStudioToExternal(studio: string, service: ConnectionId, data: any): Promise<boolean> {
  try {
    const conn = getStudioConnection(studio, service);
    if (!conn || !conn.enabled) return false;

    // Coba sinkron langsung
    conn.lastSync = Date.now();
    conn.data = JSON.stringify(data);
    saveStudioConnection(conn);
    return true;
  } catch {
    // Gagal — antrekan untuk dicoba nanti
    enqueueSync(studio, service, data);
    return false;
  }
}

/** Dapatkan status sinkronisasi untuk semua layanan */
export function getSyncStatus(): Record<string, { connected: number; pending: number; lastSync: number | null }> {
  const connections = getStudioConnections();
  const queue = getSyncQueue();

  const status: Record<string, { connected: number; pending: number; lastSync: number | null }> = {};

  for (const conn of connections) {
    if (!status[conn.service]) {
      status[conn.service] = { connected: 0, pending: 0, lastSync: null };
    }
    status[conn.service].connected++;
    if (!status[conn.service].lastSync || conn.lastSync > status[conn.service].lastSync!) {
      status[conn.service].lastSync = conn.lastSync;
    }
  }

  for (const item of queue) {
    if (!status[item.service]) {
      status[item.service] = { connected: 0, pending: 0, lastSync: null };
    }
    status[item.service].pending++;
  }

  return status;
}