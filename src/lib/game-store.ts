/**
 * Simpanan game: spesifikasi + rekaman hasil main. Kontrak game yang ringan dibagikan lewat tautan,
 * berkas HTML-nya selalu dibangun ulang dari spesifikasi supaya tidak ada salinan mesin yang basi.
 */
import type { GameSpec } from './game';
import { workspaceKey } from './profiles';

const KEY = 'superai.games.v1';
const MAX = 24;

export interface SavedGame {
  id: string;
  savedAt: number;
  prompt: string;
  spec: GameSpec;
  best: number;
  playedAt: number;
}

export function loadGames(): SavedGame[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(workspaceKey(KEY));
    const list = raw ? (JSON.parse(raw) as SavedGame[]) : [];
    return Array.isArray(list) ? list.filter((g) => g && g.spec && typeof g.spec.genre === 'string') : [];
  } catch {
    return [];
  }
}

export function saveGame(spec: GameSpec, prompt: string, best = 0): SavedGame {
  const full: SavedGame = {
    id: `gam-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    savedAt: Date.now(),
    prompt: prompt.slice(0, 400),
    spec,
    best,
    playedAt: 0,
  };
  const next = [full, ...loadGames().filter((g) => g.spec.title !== spec.title)].slice(0, MAX);
  try {
    localStorage.setItem(workspaceKey(KEY), JSON.stringify(next));
  } catch {
    /* penyimpanan perangkat penuh */
  }
  return full;
}

/** Kembalikan game yang dihapus ke daftar tersimpan dengan id dan data yang sama. */
export function restoreGame(game: SavedGame): SavedGame[] {
  const next = [game, ...loadGames().filter((g) => g.id !== game.id)].slice(0, MAX);
  try {
    localStorage.setItem(workspaceKey(KEY), JSON.stringify(next));
  } catch {
    /* penyimpanan perangkat penuh */
  }
  return next;
}

export function recordGameScore(spec: GameSpec, best: number): void {
  if (!best) return;
  const list = loadGames();
  let touched = false;
  const next = list.map((g) => {
    if (g.spec.title !== spec.title || best <= g.best) return g;
    touched = true;
    return { ...g, best, playedAt: Date.now() };
  });
  if (!touched) return;
  try {
    localStorage.setItem(workspaceKey(KEY), JSON.stringify(next));
  } catch {
    /* abaikan */
  }
}

export function removeGame(id: string): SavedGame[] {
  const next = loadGames().filter((g) => g.id !== id);
  try {
    localStorage.setItem(workspaceKey(KEY), JSON.stringify(next));
  } catch {
    /* abaikan */
  }
  return next;
}
