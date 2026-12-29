import { activeProfileId, workspaceKey } from './profiles';

const KEY = 'superai.notes.v1';

export interface Note {
  id: string;
  title: string;
  content: string;
  updatedAt: number;
}

/** Semua catatan tersimpan untuk profil aktif, terbaru lebih dulu. Tidak pernah melempar galat. */
export function loadNotes(): Note[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = JSON.parse(localStorage.getItem(workspaceKey(KEY, activeProfileId())) ?? '[]');
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((item): item is Note => Boolean(item && typeof item.id === 'string' && typeof item.content === 'string'))
      .map((item) => ({
        id: item.id,
        title: typeof item.title === 'string' && item.title ? item.title : 'Tanpa judul',
        content: item.content,
        updatedAt: Number(item.updatedAt) || Date.now(),
      }))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

export function saveNotes(list: Note[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(workspaceKey(KEY, activeProfileId()), JSON.stringify(list));
  } catch {
    /* penyimpanan penuh — catatan tetap ada di layar */
  }
}
