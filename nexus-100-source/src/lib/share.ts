/**
 * Berbagi tanpa server: artefak dikodekan ke dalam URL itu sendiri.
 *
 * Tautan `#bagikan=…` memuat kontraknya (bukan salinan ke cloud), jadi tidak ada berkas yang
 * diunggah ke mana pun. Penerima membuka tautan, kontrak dibersihkan dengan sanitizer yang sama
 * dipakai panel aslinya, lalu dimasukkan ke perangkat penerima.
 */
import { cleanSong, type SongSpec } from './music';
import { cleanTask, type ReasonTask } from './reason';
import { cleanBlueprint, type Blueprint } from './design';
import { cleanGame, type GameSpec } from './game';
import { saveSong } from './songs-store';
import { savePlan } from './reason-store';
import { saveDesign } from './design-store';
import { saveGame } from './game-store';

export type ShareKind = 'design' | 'song' | 'plan' | 'game';

export interface SharePayload {
  v: 1;
  kind: ShareKind;
  label: string;
  data: unknown;
}

export const MAX_LINK = 14_000;

const b64urlEncode = (s: string): string => {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const b64urlDecode = (t: string): string => {
  const pad = t.length % 4 ? '='.repeat(4 - (t.length % 4)) : '';
  const bin = atob(t.replace(/-/g, '+').replace(/_/g, '/') + pad);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
};

/** Tautan berbagi; null bila isinya terlalu panjang untuk dibagikan sebagai URL. */
export function makeShareLink(kind: ShareKind, label: string, data: unknown): string | null {
  if (typeof window === 'undefined') return null;
  const payload: SharePayload = { v: 1, kind, label: label.slice(0, 80), data };
  const link = `${window.location.origin}${window.location.pathname}#bagikan=${b64urlEncode(JSON.stringify(payload))}`;
  return link.length <= MAX_LINK ? link : null;
}

export interface ShareImport {
  kind: ShareKind;
  label: string;
  note: string;
}

/**
 * Baca dan hapus hash berbagi. Kontrak yang tidak sah ditolak oleh sanitizer modul terkait,
 * jadi tautan rusak tidak pernah membuat aplikasi membuka tab kosong.
 */
export function consumeShare(): ShareImport | null {
  if (typeof window === 'undefined') return null;
  const raw = new URLSearchParams(window.location.hash.replace(/^#/, '')).get('bagikan');
  if (!raw) return null;
  try {
    const p = JSON.parse(b64urlDecode(raw)) as SharePayload;
    if (!p || p.v !== 1) return null;

    if (p.kind === 'song') {
      const { song, problems } = cleanSong(p.data as SongSpec);
      if (!song) return { kind: p.kind, label: p.label, note: `Lagu dalam tautan tidak sah: ${problems.join(' ')}` };
      saveSong(song, `tautan berbagi: ${p.label}`);
      return { kind: 'song', label: song.title, note: `Lagu "${song.title}" masuk ke Music Lab dan Artefak.` };
    }

    if (p.kind === 'plan') {
      const { task, problems } = cleanTask(p.data as ReasonTask);
      if (!task) return { kind: p.kind, label: p.label, note: `Rencana dalam tautan tidak sah: ${problems.join(' ')}` };
      savePlan(task, { results: [], logs: [], ok: false, timedOut: false }, `tautan berbagi: ${p.label}`);
      return { kind: 'plan', label: task.title, note: `Rencana "${task.title}" masuk ke Reason Lab. Tekan "Buktikan ulang" untuk mengujinya di perangkatmu.` };
    }

    if (p.kind === 'design') {
      const { bp, problems } = cleanBlueprint(p.data as Blueprint);
      if (!bp) return { kind: p.kind, label: p.label, note: `Cetak biru dalam tautan tidak sah: ${problems.join(' ')}` };
      saveDesign(bp, `tautan berbagi: ${p.label}`);
      return { kind: 'design', label: bp.title, note: `Cetak biru "${bp.title}" masuk ke Studio Desain.` };
    }

    if (p.kind === 'game') {
      const { spec, problems } = cleanGame(p.data as GameSpec);
      if (!spec) return { kind: p.kind, label: p.label, note: `Spesifikasi game dalam tautan tidak sah: ${problems.join(' ')}` };
      saveGame(spec, `tautan berbagi: ${p.label}`);
      return { kind: 'game', label: spec.title, note: `Game "${spec.title}" masuk ke Studio Game.` };
    }

    return null;
  } catch {
    return null;
  }
}

export const TAB_FOR_SHARE: Record<ShareKind, 'music' | 'reason' | 'design' | 'game'> = {
  song: 'music',
  plan: 'reason',
  design: 'design',
  game: 'game',
};

/** Bersihkan hash supaya reload tidak mengimpor ulang artefak yang sama. */
export function clearShareHash(): void {
  if (typeof window === 'undefined') return;
  const clean = `${window.location.pathname}${window.location.search}`;
  window.history.replaceState(null, '', clean);
}
