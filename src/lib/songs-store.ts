/**
 * Persistensi lagu Music Lab di localStorage.
 *
 * Yang disimpan adalah kontraknya (SongSpec), bukan audionya: dari kontrak yang sama,
 * renderer WAV/MIDI/MusicXML menghasilkan berkas identik, jadi riwayat tidak memakan kuota penyimpanan.
 */
import type { SongSpec } from './music';
import { workspaceKey } from './profiles';

const KEY = 'superai.songs.v1';
const MAX = 30;

export interface SavedSong {
  id: string;
  savedAt: number;
  prompt: string;
  spec: SongSpec;
}

export function loadSongs(): SavedSong[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(workspaceKey(KEY));
    const list = raw ? (JSON.parse(raw) as SavedSong[]) : [];
    return Array.isArray(list) ? list.filter((s) => s && s.spec && Array.isArray(s.spec.sections)) : [];
  } catch {
    return [];
  }
}

/** `tersimpan: false` berarti penyimpanan perangkat penuh — pemanggil wajib mengakuinya, bukan melaporkan sukses. */
export function saveSong(spec: SongSpec, prompt: string): { song: SavedSong; tersimpan: boolean } {
  const full: SavedSong = {
    id: `sng-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    savedAt: Date.now(),
    prompt: prompt.slice(0, 300),
    spec,
  };
  const next = [full, ...loadSongs().filter((s) => s.spec.title !== spec.title)].slice(0, MAX);
  let tersimpan = true;
  try {
    localStorage.setItem(workspaceKey(KEY), JSON.stringify(next));
  } catch {
    tersimpan = false;
  }
  return { song: full, tersimpan };
}

export function removeSong(id: string): SavedSong[] {
  const next = loadSongs().filter((s) => s.id !== id);
  try {
    localStorage.setItem(workspaceKey(KEY), JSON.stringify(next));
  } catch {
    /* abaikan */
  }
  return next;
}

export function clearSongs() {
  try {
    localStorage.removeItem(workspaceKey(KEY));
  } catch {
    /* abaikan */
  }
}
