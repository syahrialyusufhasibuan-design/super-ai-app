/** Hub sinkronisasi antar studio.
 * Setiap studio dapat mengirim dan menerima data dari studio lain
 * melalui bus data terenkripsi dan event bus.
 */

import { busSendResult, busGetLatest, busGetHistory } from './studio-data-bus';
import { emitModuleEvent, onModuleEvent, type ModuleEventType } from './module-event-bus';
import type { StudioResult } from './studio-save';

const K_STUDIO_SHARE = 'superai.studio-shares.v1';

export interface StudioShare {
  from: string;       // Studio ID pengirim
  to: string;         // Studio ID penerima (atau '*' untuk broadcast)
  type: 'result' | 'input' | 'notification' | 'handoff';
  data: any;
  at: number;
}

/** Kirim data dari satu studio ke studio lain */
export async function shareStudioData(from: string, to: string, type: StudioShare['type'], data: any): Promise<boolean> {
  try {
    const share: StudioShare = { from, to, type, data, at: Date.now() };

    // Simpan ke localStorage
    const raw = localStorage.getItem(K_STUDIO_SHARE);
    const shares: StudioShare[] = raw ? JSON.parse(raw) : [];
    shares.push(share);
    // Batasi jumlah share (maks 100)
    const trimmed = shares.slice(-100);
    localStorage.setItem(K_STUDIO_SHARE, JSON.stringify(trimmed));

    // Kirim ke bus data (terenkripsi)
    await busSendResult(from, { to, type, data });

    // Emit event untuk listener
    emitModuleEvent('studio:data-shared', from, { to, type });

    return true;
  } catch {
    return false;
  }
}

/** Ambil data yang dibagikan ke studio tertentu */
export function getSharedDataForStudio(studio: string): StudioShare[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(K_STUDIO_SHARE);
    if (!raw) return [];
    const shares: StudioShare[] = JSON.parse(raw);
    return shares.filter(s => s.to === studio || s.to === '*');
  } catch {
    return [];
  }
}

/** Ambil data terbaru dari studio tertentu (dibagikan ke siapa saja) */
export async function getLatestSharedFrom(studio: string): Promise<StudioShare | null> {
  const shares = getSharedDataForStudio('*');
  const fromStudio = shares.filter(s => s.from === studio);
  if (fromStudio.length === 0) return null;
  return fromStudio[fromStudio.length - 1];
}

/** Dapatkan semua studio yang pernah membagikan data */
export function getSharingStudios(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(K_STUDIO_SHARE);
    if (!raw) return [];
    const shares: StudioShare[] = JSON.parse(raw);
    return [...new Set(shares.map(s => s.from))];
  } catch {
    return [];
  }
}

/** Dengarkan data yang dibagikan ke studio tertentu */
export function onStudioDataReceived(
  studio: string,
  handler: (share: StudioShare) => void
): () => void {
  const unsub = onModuleEvent('studio:data-shared', (event) => {
    if (event.payload?.to === studio || event.payload?.to === '*') {
      // Ambil data terbaru dari localStorage
      const shares = getSharedDataForStudio(studio);
      const latest = shares[shares.length - 1];
      if (latest) handler(latest);
    }
  });
  return unsub;
}

/** Bersihkan data share lama (lebih dari 7 hari) */
export function cleanupOldShares(): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = localStorage.getItem(K_STUDIO_SHARE);
    if (!raw) return;
    const shares: StudioShare[] = JSON.parse(raw);
    const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const cleaned = shares.filter(s => s.at > cutoff);
    localStorage.setItem(K_STUDIO_SHARE, JSON.stringify(cleaned));
  } catch {
    // Abaikan
  }
}