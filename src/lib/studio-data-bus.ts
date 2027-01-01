/** Bus data antar studio dengan enkripsi otomatis menggunakan kunci brankas.
 * Setiap studio dapat membaca/mengirim data ke bus, dan data akan
 * otomatis dienkripsi jika vault terbuka, atau disimpan plaintext jika terkunci.
 */

import { vaultStatus, encryptDataWithSessionKey, decryptDataWithSessionKey } from './secret-vault';
import type { StudioResult } from './studio-save';

const K_BUS = 'superai.studio-bus.v1';

export interface BusMessage {
  from: string;      // Studio ID that sent the message
  to?: string;       // Target studio (optional, broadcast if omitted)
  type: 'result' | 'input' | 'notification';
  data: string;      // JSON string data
  timestamp: number;
}

/** Simpan ke bus localStorage (terenkripsi jika vault terbuka) */
export async function busSend(message: BusMessage): Promise<void> {
  if (typeof window === 'undefined') return;

  let payload = typeof message.data === 'string' ? message.data : JSON.stringify(message.data);

  // Enkripsi jika vault terbuka
  const vault = vaultStatus();
  if (vault === 'unlocked') {
    try {
      const { iv, data } = await encryptDataWithSessionKey(payload);
      payload = iv + ':' + data;
    } catch {
      // Jika gagal, simpan plaintext
    }
  }

  localStorage.setItem(K_BUS, payload);
}

/** Baca dari bus localStorage (dekripsi jika terenkripsi) */
export async function busRead(): Promise<StudioResult | null> {
  if (typeof window === 'undefined') return null;

  try {
    const raw = localStorage.getItem(K_BUS);
    if (!raw) return null;

    // Coba baca sebagai plaintext JSON terlebih dahulu.
    try {
      return JSON.parse(raw);
    } catch {
      // Bukan JSON plaintext, lanjut cek format terenkripsi.
    }

    // Format terenkripsi (ivB64:dataB64)
    const colonIdx = raw.indexOf(':');
    if (colonIdx > 0) {
      const vault = vaultStatus();
      if (vault === 'unlocked') {
        try {
          const ivB64 = raw.slice(0, colonIdx);
          const dataB64 = raw.slice(colonIdx + 1);
          const decrypted = await decryptDataWithSessionKey(ivB64, dataB64);
          if (decrypted) return JSON.parse(decrypted);
        } catch {
          return null;
        }
      }
    }
    return null;
  } catch {
    return null;
  }
}

/** Dapatkan semua pesan dari bus (sebagai array) */
export async function busGetHistory(): Promise<StudioResult[]> {
  if (typeof window === 'undefined') return [];

  try {
    const raw = localStorage.getItem(K_BUS);
    if (!raw) return [];

    // Coba baca sebagai plaintext JSON terlebih dahulu.
    try {
      return [JSON.parse(raw)];
    } catch {
      // Bukan JSON plaintext, lanjut cek format terenkripsi.
    }

    // Format terenkripsi (ivB64:dataB64)
    const colonIdx = raw.indexOf(':');
    if (colonIdx > 0) {
      const vault = vaultStatus();
      if (vault === 'unlocked') {
        try {
          const ivB64 = raw.slice(0, colonIdx);
          const dataB64 = raw.slice(colonIdx + 1);
          const decrypted = await decryptDataWithSessionKey(ivB64, dataB64);
          if (decrypted) return [JSON.parse(decrypted)];
        } catch {}
      }
    }
    return [];
  } catch {
    return [];
  }
}

/** Kirim hasil dari studio ke bus (dengan validasi) */
export async function busSendResult(studio: string, data: any): Promise<boolean> {
  try {
    const result: StudioResult = {
      studio,
      data: JSON.stringify(data),
      at: Date.now()
    };

    await busSend({
      from: studio,
      type: 'result',
      data: JSON.stringify(result),
      timestamp: Date.now()
    });

    return true;
  } catch {
    return false;
  }
}

/** Dapatkan hasil terbaru dari studio tertentu */
export async function busGetLatest(studio: string): Promise<StudioResult | null> {
  const history = await busGetHistory();
  return history.find(r => r.studio === studio) || null;
}
