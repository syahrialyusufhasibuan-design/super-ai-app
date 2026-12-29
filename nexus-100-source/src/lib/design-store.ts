/**
 * Simpanan cetak biru + antrean oper-ke-Studio-Aplikasi.
 *
 * Handoff hanya sekali baca: begitu Studio Aplikasi mengambilnya, isinya dibersihkan supaya
 * revisi berikutnya tidak menimpa prompt yang sedang diketik pengguna.
 */
import type { Blueprint } from './design';
import { workspaceKey } from './profiles';

const KEY = 'superai.designs.v1';
const HANDOFF = 'superai.design.handoff.v1';
const MAX = 20;

export interface SavedDesign {
  id: string;
  savedAt: number;
  prompt: string;
  bp: Blueprint;
}

export function loadDesigns(): SavedDesign[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(workspaceKey(KEY));
    const list = raw ? (JSON.parse(raw) as SavedDesign[]) : [];
    return Array.isArray(list) ? list.filter((d) => d && d.bp && Array.isArray(d.bp.screens)) : [];
  } catch {
    return [];
  }
}

export function saveDesign(bp: Blueprint, prompt: string): SavedDesign {
  const full: SavedDesign = {
    id: `dsg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    savedAt: Date.now(),
    prompt: prompt.slice(0, 400),
    bp,
  };
  const next = [full, ...loadDesigns().filter((d) => d.bp.title !== bp.title)].slice(0, MAX);
  try {
    localStorage.setItem(workspaceKey(KEY), JSON.stringify(next));
  } catch {
    /* penyimpanan perangkat penuh */
  }
  return full;
}

export function removeDesign(id: string): SavedDesign[] {
  const next = loadDesigns().filter((d) => d.id !== id);
  try {
    localStorage.setItem(workspaceKey(KEY), JSON.stringify(next));
  } catch {
    /* abaikan */
  }
  return next;
}

/** Isi prompt yang disiapkan cetak biru untuk Studio Aplikasi; dibaca sekali lalu hilang. */
export function setHandoff(bp: Blueprint, prompt: string): string {
  const text = prompt.slice(0, 6000);
  try {
    localStorage.setItem(workspaceKey(HANDOFF), JSON.stringify({ title: bp.title, text, at: Date.now() }));
  } catch {
    /* abaikan */
  }
  return text;
}

export function takeHandoff(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(workspaceKey(HANDOFF));
    if (!raw) return null;
    localStorage.removeItem(workspaceKey(HANDOFF));
    const parsed = JSON.parse(raw) as { text?: string };
    return typeof parsed?.text === 'string' && parsed.text.length > 20 ? parsed.text : null;
  } catch {
    return null;
  }
}
