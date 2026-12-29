import { activeProfileId, workspaceKey } from './profiles';
import { studioModule } from './studio-catalog';

const FAVORIT_KEY = 'superai.studio-favorites.v1';
const RECENT_KEY = 'superai.studio-recent.v1';
const MAKS_FAVORIT = 500;
const MAKS_RECENT = 16;

export interface StudioCatalogPrefs {
  favorites: string[];
  recent: { id: string; at: number }[];
}

function bacaIds(key: string): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = JSON.parse(localStorage.getItem(workspaceKey(key, activeProfileId())) ?? '[]');
    if (!Array.isArray(raw)) return [];
    return Array.from(new Set(raw.filter((id): id is string => typeof id === 'string' && Boolean(studioModule(id))))).slice(0, MAKS_FAVORIT);
  } catch {
    return [];
  }
}

function bacaRecent(): { id: string; at: number }[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = JSON.parse(localStorage.getItem(workspaceKey(RECENT_KEY, activeProfileId())) ?? '[]');
    if (!Array.isArray(raw)) return [];
    const seen = new Set<string>();
    return raw
      .filter((item): item is { id: string; at: number } => Boolean(item && typeof item.id === 'string' && Number.isFinite(item.at) && studioModule(item.id)))
      .filter((item) => {
        if (seen.has(item.id)) return false;
        seen.add(item.id);
        return true;
      })
      .sort((a, b) => b.at - a.at)
      .slice(0, MAKS_RECENT);
  } catch {
    return [];
  }
}

export function loadStudioCatalogPrefs(): StudioCatalogPrefs {
  return { favorites: bacaIds(FAVORIT_KEY), recent: bacaRecent() };
}

function simpan(key: string, value: unknown): void {
  try {
    localStorage.setItem(workspaceKey(key, activeProfileId()), JSON.stringify(value));
  } catch {
    // Katalog tetap dapat dipakai walau preferensi tidak tersimpan.
  }
}

export function toggleStudioFavorite(id: string): StudioCatalogPrefs {
  const favorites = bacaIds(FAVORIT_KEY);
  const next = favorites.includes(id) ? favorites.filter((item) => item !== id) : [id, ...favorites].slice(0, MAKS_FAVORIT);
  simpan(FAVORIT_KEY, next);
  return { favorites: next, recent: bacaRecent() };
}

export function markStudioRecent(id: string): StudioCatalogPrefs {
  if (!studioModule(id)) return loadStudioCatalogPrefs();
  const recent = [{ id, at: Date.now() }, ...bacaRecent().filter((item) => item.id !== id)].slice(0, MAKS_RECENT);
  simpan(RECENT_KEY, recent);
  return { favorites: bacaIds(FAVORIT_KEY), recent };
}
