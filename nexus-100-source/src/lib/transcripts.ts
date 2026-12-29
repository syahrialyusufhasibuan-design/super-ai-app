import { workspaceKey } from './profiles';

export interface TranscriptArtifact {
  id: string;
  title: string;
  text: string;
  source: string;
  language?: string;
  duration?: number;
  model?: string;
  savedAt: number;
}

const KEY = 'superai.transcripts.v1';
const MAX_ITEMS = 60;

export function loadTranscripts(): TranscriptArtifact[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(workspaceKey(KEY));
    const list = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(list)) return [];
    return list.filter((item) => item && typeof item.id === 'string' && typeof item.text === 'string' && item.text.trim())
      .map((item) => ({ ...item, title: String(item.title || 'Transkrip').slice(0, 120), source: String(item.source || 'Studio Suara').slice(0, 160) }))
      .sort((a, b) => b.savedAt - a.savedAt);
  } catch {
    return [];
  }
}

export function saveTranscript(input: Omit<TranscriptArtifact, 'id' | 'savedAt'> & { id?: string }): TranscriptArtifact[] {
  const savedAt = Date.now();
  const item: TranscriptArtifact = {
    ...input,
    id: input.id || `transkrip-${savedAt}-${Math.random().toString(36).slice(2, 8)}`,
    title: input.title.trim().slice(0, 120) || 'Transkrip tanpa judul',
    source: input.source.trim().slice(0, 160) || 'Studio Suara',
    text: input.text.trim(),
    savedAt,
  };
  if (!item.text) throw new Error('Transkrip masih kosong.');
  const next = [item, ...loadTranscripts().filter((old) => old.id !== item.id)].slice(0, MAX_ITEMS);
  localStorage.setItem(workspaceKey(KEY), JSON.stringify(next));
  return next;
}

export function removeTranscript(id: string): void {
  const next = loadTranscripts().filter((item) => item.id !== id);
  localStorage.setItem(workspaceKey(KEY), JSON.stringify(next));
}

export function clearTranscripts(): void {
  localStorage.removeItem(workspaceKey(KEY));
}
