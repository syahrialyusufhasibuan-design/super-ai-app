/**
 * Mode offline ketat: saat aktif, semua panggilan jaringan ke server/AI diblokir
 * sebelum fetch dijalankan. Status dibaca langsung dari pengaturan di localStorage
 * supaya modul jaringan tidak bergantung pada React.
 */
import { workspaceKey } from './profiles';

export const OFFLINE_MODE_EVENT = 'superai:offline-mode';
export const STRICT_OFFLINE_MESSAGE =
  'Mode offline ketat aktif: semua panggilan jaringan diblokir. Matikan mode ini di Pengaturan untuk memakai AI lagi.';

export function isStrictOffline(): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    const raw = localStorage.getItem(workspaceKey('superai.settings.v1'));
    if (!raw) return false;
    const data = JSON.parse(raw) as { offlineMode?: unknown };
    return data?.offlineMode === true;
  } catch {
    return false;
  }
}

export function assertOnline(): void {
  if (isStrictOffline()) throw new Error(STRICT_OFFLINE_MESSAGE);
}
