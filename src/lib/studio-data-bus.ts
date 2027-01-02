/** Bus data antar studio dengan enkripsi otomatis menggunakan kunci brankas.
 * Setiap studio, chat, dan AI dapat membaca/mengirim artefak ke bus, dan data akan
 * otomatis dienkripsi jika vault terbuka, atau disimpan plaintext jika terkunci.
 * Pesan disimpan sebagai daftar (list) agar tidak saling menimpa.
 * Setiap item boleh membawa lampiran (attachments).
 */

import { vaultStatus, encryptDataWithSessionKey, decryptDataWithSessionKey } from './secret-vault';
import { laporkanGagalSimpan } from './store';
import { emitModuleEvent } from './module-event-bus';
import type { StudioResult } from './studio-save';

const K_BUS = 'superai.studio-bus.v1';

/** Batas lampiran per item agar bus tetap ringan. */
export const MAX_BUS_ATTACHMENTS = 8;
export const MAX_BUS_ATTACHMENT_TEXT = 20_000;
export const MAX_BUS_ATTACHMENT_DATA_URL = 400_000;

/** Lampiran yang ikut menempel pada satu item bus (artefak). */
export interface BusAttachment {
  name: string;
  mime: string;
  size?: number;
  /** Isi teks lampiran (dipotong bila terlalu panjang). */
  text?: string;
  /** Data URL untuk gambar kecil; gambar besar hanya menyimpan nama dan tipe. */
  dataUrl?: string;
}

export type BusMessageType = 'result' | 'input' | 'notification' | 'handoff' | 'chat' | 'ai';

export interface BusMessage {
  id?: string;
  from: string;
  to?: string;
  type: BusMessageType;
  /** Asal artefak, mis. 'studio', 'chat', 'ai'. */
  kind?: string;
  data: string;
  attachments?: BusAttachment[];
  timestamp: number;
}

export interface BusSendOptions {
  to?: string;
  kind?: string;
  attachments?: BusAttachment[];
}

function newId(): string {
  return typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : `bus-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Rapikan lampiran: buang duplikat, batasi jumlah dan ukuran isi. */
export function normalizeBusAttachments(list: unknown): BusAttachment[] {
  if (!Array.isArray(list)) return [];
  const out: BusAttachment[] = [];
  const seen = new Set<string>();
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue;
    const row = raw as Record<string, unknown>;
    const name = typeof row.name === 'string' && row.name.trim() ? row.name.trim().slice(0, 200) : '';
    if (!name) continue;
    const mime = typeof row.mime === 'string' && row.mime ? row.mime : 'application/octet-stream';
    const size = typeof row.size === 'number' && Number.isFinite(row.size) ? row.size : undefined;
    const key = `${name}\u0000${mime}\u0000${size ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const item: BusAttachment = { name, mime };
    if (size !== undefined) item.size = size;
    if (typeof row.text === 'string' && row.text) item.text = row.text.slice(0, MAX_BUS_ATTACHMENT_TEXT);
    if (typeof row.dataUrl === 'string' && row.dataUrl && row.dataUrl.length <= MAX_BUS_ATTACHMENT_DATA_URL) item.dataUrl = row.dataUrl;
    out.push(item);
    if (out.length >= MAX_BUS_ATTACHMENTS) break;
  }
  return out;
}

function attachmentKey(item: BusAttachment): string {
  return `${item.name}\u0000${item.mime}\u0000${item.size ?? ''}`;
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
async function writeMessageList(messages: BusMessage[]): Promise<boolean> {
  if (typeof window === 'undefined') return false;

  const json = JSON.stringify(messages);
  const vault = vaultStatus();

  try {
    if (vault === 'unlocked') {
      try {
        const { iv, data } = await encryptDataWithSessionKey(json);
        localStorage.setItem(K_BUS, iv + ':' + data);
        return true;
      } catch (e) {
        laporkanGagalSimpan('Bus data studio', e);
      }
    }

    // Fallback plaintext
    localStorage.setItem(K_BUS, json);
    return true;
  } catch (e) {
    laporkanGagalSimpan('Bus data studio', e);
    return false;
  }
}

/** Simpan pesan ke bus (append ke daftar). */
export async function busSend(message: BusMessage): Promise<BusMessage | null> {
  if (typeof window === 'undefined') return null;

  const clean: BusMessage = {
    ...message,
    id: message.id || newId(),
    attachments: normalizeBusAttachments(message.attachments),
  };
  const messages = await readMessageList();
  messages.push(clean);
  // Batasi jumlah pesan (maks 100)
  const trimmed = messages.slice(-100);
  const written = await writeMessageList(trimmed);
  if (!written) return null;
  try {
    emitModuleEvent('artifact:published', clean.from, {
      id: clean.id,
      to: clean.to,
      type: clean.type,
      kind: clean.kind,
      attachments: clean.attachments?.length ?? 0,
    });
  } catch {
    /* abaikan */
  }
  return clean;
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

/** Cari satu pesan bus berdasarkan id. */
export async function busGetMessage(id: string): Promise<BusMessage | null> {
  const messages = await readMessageList();
  return messages.find((m) => m.id === id) ?? null;
}

/** Kirim hasil dari studio ke bus (append ke daftar). Hasil identik berturut-turut dilewati. */
export async function busSendResult(studio: string, data: any, options?: BusSendOptions): Promise<boolean> {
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

    const sent = await busSend({
      from: studio,
      to: options?.to,
      kind: options?.kind,
      type: 'result',
      data: JSON.stringify(result),
      attachments: options?.attachments,
      timestamp: Date.now()
    });

    return Boolean(sent);
  } catch {
    return false;
  }
}

/** Kirim artefak umum (chat, AI, studio, atau notifikasi) beserta lampirannya ke bus. */
export async function busSendArtifact(
  from: string,
  data: any,
  options?: BusSendOptions & { type?: BusMessageType },
): Promise<BusMessage | null> {
  try {
    const payload = typeof data === 'string' ? data : JSON.stringify(data);
    return await busSend({
      from,
      to: options?.to,
      kind: options?.kind,
      type: options?.type ?? 'notification',
      data: payload,
      attachments: options?.attachments,
      timestamp: Date.now(),
    });
  } catch {
    return null;
  }
}

/** Tambahkan lampiran ke item bus yang sudah ada. */
export async function busAddAttachments(id: string, attachments: unknown): Promise<BusMessage | null> {
  const messages = await readMessageList();
  const idx = messages.findIndex((m) => m.id === id);
  if (idx < 0) return null;
  const added = normalizeBusAttachments(attachments);
  if (!added.length) return messages[idx];
  const existing = normalizeBusAttachments(messages[idx].attachments);
  const seen = new Set(existing.map(attachmentKey));
  const merged = [...existing, ...added.filter((a) => !seen.has(attachmentKey(a)))].slice(0, MAX_BUS_ATTACHMENTS);
  const updated: BusMessage = { ...messages[idx], attachments: merged };
  messages[idx] = updated;
  const written = await writeMessageList(messages);
  if (!written) return null;
  try {
    emitModuleEvent('artifact:attached', updated.from, { id, attachments: merged.length });
  } catch {
    /* abaikan */
  }
  return updated;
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
