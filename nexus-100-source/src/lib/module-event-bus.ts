/** Bus event global untuk komunikasi antar modul internal.
 * Setiap modul dapat memancarkan event dan mendengarkan event dari modul lain.
 * Event disimpan di localStorage agar tab lain juga menerima.
 */

const K_EVENTS = 'superai.module-events.v1';
const EVENT_TTL_MS = 30_000; // Event kadaluarsa setelah 30 detik

export type ModuleEventType =
  | 'vault:unlocked'
  | 'vault:locked'
  | 'vault:created'
  | 'vault:migrated'
  | 'conversation:saved'
  | 'conversation:loaded'
  | 'offline-queue:flushed'
  | 'offline-queue:enqueued'
  | 'backup:created'
  | 'backup:restored'
  | 'settings:changed'
  | 'studio:result-saved'
  | 'studio:data-shared'
  | 'artifact:published'
  | 'artifact:attached'
  | 'external-service:synced'
  | 'external-service:failed';

export interface ModuleEvent {
  type: ModuleEventType;
  source: string;        // Nama modul yang memancarkan
  payload?: any;         // Data tambahan
  timestamp: number;
  tabId: string;         // ID tab yang memancarkan (untuk deduplikasi)
}

const tabId = typeof crypto !== 'undefined' && crypto.randomUUID
  ? crypto.randomUUID()
  : Math.random().toString(36).slice(2);

/** Dapatkan event yang belum kadaluarsa */
function getRecentEvents(): ModuleEvent[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(K_EVENTS);
    if (!raw) return [];
    const events: ModuleEvent[] = JSON.parse(raw);
    const now = Date.now();
    return events.filter(e => now - e.timestamp < EVENT_TTL_MS);
  } catch {
    return [];
  }
}

/** Emit event ke semua modul (termasuk tab lain) */
export function emitModuleEvent(type: ModuleEventType, source: string, payload?: any): void {
  if (typeof window === 'undefined') return;
  try {
    const events = getRecentEvents();
    events.push({ type, source, payload, timestamp: Date.now(), tabId });
    // Batasi jumlah event agar tidak membesar
    const trimmed = events.slice(-50);
    localStorage.setItem(K_EVENTS, JSON.stringify(trimmed));
    // Dispatch event lokal untuk listener di tab yang sama
    window.dispatchEvent(new CustomEvent('superai:module-event', { detail: { type, source, payload } }));
  } catch {
    // Penyimpanan penuh atau diblokir — abaikan
  }
}

/** Dengarkan event dari modul lain */
export function onModuleEvent(
  type: ModuleEventType | '*',
  handler: (event: ModuleEvent) => void
): () => void {
  if (typeof window === 'undefined') return () => {};

  const handleStorage = (e: StorageEvent) => {
    if (e.key !== K_EVENTS || !e.newValue) return;
    try {
      const events: ModuleEvent[] = JSON.parse(e.newValue);
      const latest = events[events.length - 1];
      if (latest && latest.tabId !== tabId && (type === '*' || latest.type === type)) {
        handler(latest);
      }
    } catch {
      // Abaikan error parse
    }
  };

  const handleLocal = (e: Event) => {
    const detail = (e as CustomEvent).detail;
    if (detail && (type === '*' || detail.type === type)) {
      handler({ type: detail.type, source: detail.source, payload: detail.payload, timestamp: Date.now(), tabId });
    }
  };

  window.addEventListener('storage', handleStorage);
  window.addEventListener('superai:module-event', handleLocal);

  return () => {
    window.removeEventListener('storage', handleStorage);
    window.removeEventListener('superai:module-event', handleLocal);
  };
}

/** Ambil semua event terbaru dari tipe tertentu */
export function getModuleEvents(type?: ModuleEventType): ModuleEvent[] {
  const events = getRecentEvents();
  if (!type) return events;
  return events.filter(e => e.type === type);
}