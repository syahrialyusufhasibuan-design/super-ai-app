/** Bus bersama: satu alur data untuk studio, chat, dan AI.
 *
 * Menyatukan tiga jalur yang sebelumnya terpisah:
 * - studio-data-bus: menyimpan artefak (terenkripsi bila brankas terbuka) beserta lampiran.
 * - module-event-bus: memberi tahu semua modul saat artefak terbit atau lampiran bertambah.
 * - studio-connection-bridge: menyinkronkan artefak ke layanan eksternal yang terhubung.
 *
 * Setiap item artefak boleh membawa lampiran (attachments).
 */

import {
  busAddAttachments,
  busGetHistory,
  busGetMessage,
  busSendArtifact,
  busSendResult,
  normalizeBusAttachments,
  type BusAttachment,
  type BusMessage,
  type BusMessageType,
} from './studio-data-bus';
import { emitModuleEvent, onModuleEvent } from './module-event-bus';
import { getStudioConnections, syncStudioToService } from './studio-connection-bridge';

export type SharedArtifactType = BusMessageType;

export interface SharedArtifact {
  id: string;
  from: string;
  to?: string;
  type: SharedArtifactType;
  kind: string;
  /** Isi artefak (JSON string atau teks). */
  data: string;
  attachments: BusAttachment[];
  timestamp: number;
}

export interface PublishArtifactInput {
  from: string;
  to?: string;
  type?: SharedArtifactType;
  kind?: string;
  data: unknown;
  attachments?: BusAttachment[];
}

export interface ArtifactFilter {
  from?: string;
  to?: string;
  type?: SharedArtifactType;
  kind?: string;
}

function normalizeArtifact(msg: BusMessage, index: number): SharedArtifact {
  return {
    id: msg.id || `legacy-${index}-${msg.from}-${msg.timestamp}`,
    from: msg.from,
    to: msg.to,
    type: msg.type,
    kind: msg.kind || (msg.type === 'result' ? 'studio' : msg.type),
    data: msg.data,
    attachments: normalizeBusAttachments(msg.attachments),
    timestamp: msg.timestamp,
  };
}

async function syncArtifactToConnections(message: BusMessage): Promise<void> {
  const conns = getStudioConnections().filter((c) => c.studio === message.from && c.enabled);
  for (const conn of conns) {
    const meta = {
      artifactId: message.id,
      from: message.from,
      type: message.type,
      kind: message.kind ?? message.type,
      to: message.to,
      at: message.timestamp,
    };
    try {
      const ok = await syncStudioToService(message.from, conn.service, meta, message.attachments);
      emitModuleEvent(ok ? 'external-service:synced' : 'external-service:failed', message.from, {
        service: conn.service,
        artifactId: message.id,
      });
    } catch {
      emitModuleEvent('external-service:failed', message.from, {
        service: conn.service,
        artifactId: message.id,
      });
    }
  }
}

/** Terbitkan satu artefak ke bus bersama. Item hasil studio memakai jalur hasil, lainnya jalur artefak umum. */
export async function publishArtifact(input: PublishArtifactInput): Promise<SharedArtifact | null> {
  if (typeof window === 'undefined') return null;
  const type = input.type ?? 'result';
  const attachments = normalizeBusAttachments(input.attachments);

  if (type === 'result') {
    const ok = await busSendResult(input.from, input.data, {
      to: input.to,
      kind: input.kind,
      attachments,
    });
    if (!ok) return null;
    const history = await busGetHistory();
    for (let i = history.length - 1; i >= 0; i -= 1) {
      if (history[i].from === input.from && history[i].type === 'result') {
        await syncArtifactToConnections(history[i]);
        return normalizeArtifact(history[i], i);
      }
    }
    return null;
  }

  const message = await busSendArtifact(input.from, input.data, {
    to: input.to,
    type,
    kind: input.kind,
    attachments,
  });
  if (!message) return null;
  await syncArtifactToConnections(message);
  return { ...normalizeArtifact(message, 0), id: message.id as string };
}

/** Tambah lampiran ke item artefak yang sudah ada. */
export async function addArtifactAttachments(id: string, attachments: BusAttachment[]): Promise<SharedArtifact | null> {
  const message = await busAddAttachments(id, attachments);
  if (!message) return null;
  return normalizeArtifact(message, 0);
}

/** Ambil satu artefak berdasarkan id. */
export async function getArtifact(id: string): Promise<SharedArtifact | null> {
  const message = await busGetMessage(id);
  return message ? normalizeArtifact(message, 0) : null;
}

/** Daftar artefak di bus bersama, bisa disaring asal, tujuan, tipe, atau jenis. */
export async function getSharedArtifacts(filter: ArtifactFilter = {}): Promise<SharedArtifact[]> {
  const history = await busGetHistory();
  const out: SharedArtifact[] = [];
  history.forEach((msg, i) => {
    const artifact = normalizeArtifact(msg, i);
    if (filter.from && artifact.from !== filter.from) return;
    if (filter.to && artifact.to !== filter.to && artifact.to !== '*') return;
    if (filter.type && artifact.type !== filter.type) return;
    if (filter.kind && artifact.kind !== filter.kind) return;
    out.push(artifact);
  });
  return out;
}

/** Ambil artefak terbaru, opsional dari asal tertentu. */
export async function getLatestArtifact(from?: string): Promise<SharedArtifact | null> {
  const list = await getSharedArtifacts(from ? { from } : {});
  return list.length ? list[list.length - 1] : null;
}

/** Dengarkan artefak baru atau lampiran baru yang masuk ke bus bersama. */
export function onArtifact(
  handler: (artifact: SharedArtifact) => void,
  filter: ArtifactFilter = {},
): () => void {
  const seen = new Set<string>();
  const handle = (event: { payload?: { id?: string } }) => {
    const id = event.payload?.id;
    void (async () => {
      const list = await getSharedArtifacts(filter);
      const found = id ? list.find((a) => a.id === id) : list[list.length - 1];
      if (!found) return;
      const key = `${found.id}:${found.attachments.length}`;
      if (seen.has(key)) return;
      seen.add(key);
      handler(found);
    })();
  };
  const offPublished = onModuleEvent('artifact:published', handle);
  const offAttached = onModuleEvent('artifact:attached', handle);
  return () => {
    offPublished();
    offAttached();
  };
}
