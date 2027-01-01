/** Bus data antar studio dengan enkripsi otomatis menggunakan kunci brankas.
 * Setiap studio dapat membaca/mengirim data ke bus, dan data akan
 * otomatis dienkripsi jika vault terbuka, atau disimpan plaintext jika terkunci.
 * Pesan disimpan sebagai daftar (list) agar tidak saling menimpa.
 */

import { vaultStatus, encryptDataWithSessionKey, decryptDataWithSessionKey } from './secret-vault';
import { laporkanGagalSimpan } from './store';
import type { StudioResult } from './studio-save';

const K_BUS = 'superai.studio-bus.v1';

export interface BusMessage {
  from: string;
  to?: string;
  type: 'result' | 'input' | 'notification';
  data: string;
  timestamp: number;
}

function tryParseJSON(raw: string): any {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/** Baca daftar pesan dari bus (terdekripsi jika terenkripsi) */
async function readMessageList(): Promise<BusMessage[]> {
  if (typeof window === 'undefined') return [];

  const raw = localStorage.getItem(K_BUS);
  if (!raw) return [];

  // Coba plaintext dulu (format: array JSON)
  const plain = tryParseJSON(raw);
  if (Array.isArray(plain)) return plain as BusMessage[];

  // Format terenkripsi (ivB64:dataB64) — hanya baca jika vault terbuka
  const colonIdx = raw.indexOf(':');
  if (colonIdx >= 0) {
    const vault = vaultStatus();
    if (vault === 'unlocked') {
      try {
        const ivB64 = raw.slice(0, colonIdx);
        const dataB64 = raw.slice(colonIdx + 1);
        const decrypted = await decryptDataWithSessionKey(ivB64, dataB64);
        if (decrypted) {
          const parsed = JSON.parse(decrypted);
          if (Array.isArray(parsed)) return parsed as BusMessage[];
        }
      } catch {
        return [];
      }
    }
  }
  return [];
}

/** Tulis daftar pesan ke bus (terenkripsi jika vault terbuka) */
async function writeMessageList(messages: BusMessage[]): Promise<void> {
  if (typeof window === 'undefined') return;

  const json = JSON.stringify(messages);
  const vault = vaultStatus();

  if (vault === 'unlocked') {
    try {
      const { iv, data } = await encryptDataWithSessionKey(json);
      localStorage.setItem(K_BUS, iv + ':' + data);
      return;
    } catch (e) {
      laporkanGagalSimpan('Bus data studio', e);
    }
  }

  // Fallback plaintext
  localStorage.setItem(K_BUS, json);
}

/** Simpan pesan ke bus (append ke daftar) */
export async function busSend(message: BusMessage): Promise<void> {
  if (typeof window === 'undefined') return;

  const messages = await readMessageList();
  messages.push(message);
  // Batasi jumlah pesan (maks 100)
  const trimmed = messages.slice(-100);
  await writeMessageList(trimmed);
}

/** Baca pesan terbaru dari bus */
export async function busRead(): Promise<BusMessage | null> {
  const messages = await readMessageList();
  if (messages.length === 0) return null;
  return messages[messages.length - 1];
}

/** Dapatkan semua pesan dari bus */
export async function busGetHistory(): Promise<BusMessage[]> {
  return readMessageList();
}

/** Kirim hasil dari studio ke bus (append ke daftar). Hasil identik berturut-turut dilewati. */
export async function busSendResult(studio: string, data: any): Promise<boolean> {
  try {
    const dataStr = JSON.stringify(data);
    // Lewati bila hasil terakhir dari studio ini sama persis (mis. dipanggil dari dua jalur simpan).
    const messages = await readMessageList();
    const last = [...messages].reverse().find((m) => m.from === studio && m.type === 'result');
    if (last) {
      try {
        const prev = JSON.parse(last.data) as StudioResult;
        if (prev?.studio === studio && prev?.data === dataStr) return true;
      } catch {
        // Pesan lama rusak — lanjut kirim.
      }
    }

    const result: StudioResult = {
      studio,
      data: dataStr,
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
  const messages = await readMessageList();
  // Cari pesan terbaru dari studio tertentu (dari belakang)
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].from === studio) {
      try {
        return JSON.parse(messages[i].data) as StudioResult;
      } catch {
        return null;
      }
    }
  }
  return null;
}

/** Dapatkan semua hasil dari studio tertentu */
export async function busGetResultsByStudio(studio: string): Promise<StudioResult[]> {
  const messages = await readMessageList();
  const results: StudioResult[] = [];
  for (const msg of messages) {
    if (msg.from === studio) {
      try {
        results.push(JSON.parse(msg.data) as StudioResult);
      } catch {
        // Abaikan pesan yang gagal parse
      }
    }
  }
  return results;
}