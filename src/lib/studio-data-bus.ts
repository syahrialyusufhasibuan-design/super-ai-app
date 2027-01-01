/** Bus data antar studio dengan enkripsi otomatis menggunakan kunci brankas. */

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

export async function busSend(message: BusMessage): Promise<void> {
  if (typeof window === 'undefined') return;

  let payload = typeof message.data === 'string' ? message.data : JSON.stringify(message.data);

  const vault = vaultStatus();
  if (vault === 'unlocked') {
    try {
      const { iv, data } = await encryptDataWithSessionKey(payload);
      payload = iv + ':' + data;
    } catch {
      // Jika gagal, simpan plaintext
    }
  }

  try {
    localStorage.setItem(K_BUS, payload);
  } catch (e) {
    laporkanGagalSimpan('Bus data studio', e);
  }
}

export async function busRead(): Promise<StudioResult | null> {
  if (typeof window === 'undefined') return null;

  const raw = localStorage.getItem(K_BUS);
  if (!raw) return null;

  const plain = tryParseJSON(raw);
  if (plain) return plain as StudioResult;

  const colonIdx = raw.indexOf(':');
  if (colonIdx >= 0) {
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
}

export async function busGetHistory(): Promise<StudioResult[]> {
  if (typeof window === 'undefined') return [];

  const raw = localStorage.getItem(K_BUS);
  if (!raw) return [];

  const plain = tryParseJSON(raw);
  if (plain) return [plain];

  const colonIdx = raw.indexOf(':');
  if (colonIdx >= 0) {
    const vault = vaultStatus();
    if (vault === 'unlocked') {
      try {
        const ivB64 = raw.slice(0, colonIdx);
        const dataB64 = raw.slice(colonIdx + 1);
        const decrypted = await decryptDataWithSessionKey(ivB64, dataB64);
        if (decrypted) return [JSON.parse(decrypted)];
      } catch {
        return [];
      }
    }
  }
  return [];
}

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

export async function busGetLatest(studio: string): Promise<StudioResult | null> {
  const history = await busGetHistory();
  return history.find(r => r.studio === studio) || null;
}