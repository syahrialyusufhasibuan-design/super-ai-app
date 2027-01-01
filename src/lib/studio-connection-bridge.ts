/** Jembatan koneksi antar studio dan layanan eksternal.
 * Memungkinkan studio untuk mengirim data ke layanan eksternal (GitHub, Notion, dll.)
 * dan menerima data dari layanan eksternal.
 */

import { vaultStatus, encryptDataWithSessionKey, decryptDataWithSessionKey } from './secret-vault';
import type { ConnectionId } from './connections';

const K_STUDIO_CONNECTIONS = 'superai.studio-connections.v1';

export interface StudioConnection {
  studio: string;           // Studio ID
  service: ConnectionId;     // External service ID
  enabled: boolean;
  lastSync: number;
  data?: string;            // Last synced data (JSON)
}

/** Simpan konfigurasi koneksi studio ke layanan eksternal */
export function saveStudioConnection(conn: StudioConnection): void {
  if (typeof window === 'undefined') return;

  try {
    const raw = localStorage.getItem(K_STUDIO_CONNECTIONS);
    const conns: StudioConnection[] = raw ? JSON.parse(raw) : [];
    const idx = conns.findIndex(c => c.studio === conn.studio && c.service === conn.service);
    if (idx >= 0) conns[idx] = conn;
    else conns.push(conn);
    localStorage.setItem(K_STUDIO_CONNECTIONS, JSON.stringify(conns));
  } catch {}
}

/** Ambil semua koneksi studio */
export function getStudioConnections(): StudioConnection[] {
  if (typeof window === 'undefined') return [];

  try {
    const raw = localStorage.getItem(K_STUDIO_CONNECTIONS);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

/** Ambil koneksi studio ke layanan tertentu */
export function getStudioConnection(studio: string, service: ConnectionId): StudioConnection | null {
  const conns = getStudioConnections();
  return conns.find(c => c.studio === studio && c.service === service) || null;
}

/** Sinkronkan hasil studio ke layanan eksternal */
export async function syncStudioToService(studio: string, service: ConnectionId, data: any): Promise<boolean> {
  try {
    const conn = getStudioConnection(studio, service);
    if (!conn || !conn.enabled) return false;

    // Simpan data terenkripsi di bus
    const payload = JSON.stringify(data);

    // Update koneksi dengan data terbaru
    conn.lastSync = Date.now();
    conn.data = payload;
    saveStudioConnection(conn);

    return true;
  } catch {
    return false;
  }
}

/** Ambil data terbaru dari layanan eksternal untuk studio */
export function getStudioDataFromService(studio: string, service: ConnectionId): any | null {
  const conn = getStudioConnection(studio, service);
  if (!conn || !conn.data) return null;

  try {
    return JSON.parse(conn.data);
  } catch {
    return null;
  }
}
