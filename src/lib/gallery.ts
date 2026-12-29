import { workspaceKey } from './profiles';

export interface GalleryItem {
  id: string;
  url: string;
  prompt: string;
  seed: number;
  ratio: string;
  ts: number;
}

const KEY = 'superai.gallery.v1';

export function loadGallery(): GalleryItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(workspaceKey(KEY));
    const list = raw ? (JSON.parse(raw) as GalleryItem[]) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function saveGallery(items: GalleryItem[]) {
  try {
    localStorage.setItem(workspaceKey(KEY), JSON.stringify(items.slice(0, 60)));
  } catch {
    /* penyimpanan browser penuh */
  }
}

export function addGallery(item: Omit<GalleryItem, 'id' | 'ts'>): GalleryItem[] {
  const full = { ...item, id: `${item.seed}-${Date.now()}`, ts: Date.now() };
  const next = [full, ...loadGallery()].slice(0, 60);
  saveGallery(next);
  return next;
}

export function removeGallery(id: string): GalleryItem[] {
  const next = loadGallery().filter((g) => g.id !== id);
  saveGallery(next);
  return next;
}
