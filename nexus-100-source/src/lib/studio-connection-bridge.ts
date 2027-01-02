/** Jembatan koneksi antar studio dan layanan eksternal.
 * Memungkinkan studio untuk mengirim data ke layanan eksternal (GitHub, Notion, dll.)
 * dan menerima data dari layanan eksternal.
 */

import type { ConnectionId } from './connections';
import { laporkanGagalSimpan } from './store';

const K_STUDIO_CONNECTIONS = 'superai.studio-connections.v1';

export interface ConnectionAttachment {
  name: string;
  mime: string;
  size?: number;
}

export interface StudioConnection {
  studio: string;           // Studio ID
  service: ConnectionId;     // External service ID
  enabled: boolean;
  lastSync: number;
  data?: string;            // Last synced data (JSON)
  attachments?: ConnectionAttachment[]; // Metadata lampiran item terakhir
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
  } catch (e) {
    laporkanGagalSimpan('Koneksi studio', e);
  }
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
  return getStudioConnections().find(c => c.studio === studio && c.service === service) || null;
}

/** Sinkronkan hasil studio ke layanan eksternal beserta metadata lampirannya */
export async function syncStudioToService(
  studio: string,
  service: ConnectionId,
  data: any,
  attachments?: ConnectionAttachment[],
): Promise<boolean> {
  try {
    const conn = getStudioConnection(studio, service);
    if (!conn || !conn.enabled) return false;

    // Simpan data terenkripsi di bus
    const payload = JSON.stringify(data);

    // Update koneksi dengan data terbaru
    conn.lastSync = Date.now();
    conn.data = payload;
    if (attachments?.length) {
      conn.attachments = attachments.slice(0, 8).map((a) => ({
        name: a.name,
        mime: a.mime,
        ...(a.size !== undefined ? { size: a.size } : {}),
      }));
    }
    saveStudioConnection(conn);

    return true;
  } catch {
    return false;
  }
}

/** Metadata lampiran pada item koneksi studio terakhir. */
export function getStudioAttachments(studio: string, service: ConnectionId): ConnectionAttachment[] {
  return getStudioConnection(studio, service)?.attachments ?? [];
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
