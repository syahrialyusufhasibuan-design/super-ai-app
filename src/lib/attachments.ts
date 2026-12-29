import type { Attachment } from './types';
import { fileToDataUrl, fileToText } from './browser-ai';
import { formatBytes, rejectDataUrl, rejectImage } from './storage-meter';
import { ATTACHMENT_FIT_CHARS, ATTACHMENT_READ_CHARS, ringkasEkstraktif, sudahDiringkas } from './summarize-fit';

export interface PickedAttachment {
  file: File;
  path: string;
  dataUrl?: string;
  text?: string;
  /** Teks asli sebelum diringkas lewat kontrol lampiran; dipakai untuk mengembalikan. */
  originalText?: string;
  /** Teks lampiran sudah diringkas ekstraktif agar muat di konteks AI. */
  summarized?: boolean;
}

export interface AttachmentReadOptions {
  maxFileBytes?: number;
  maxTotalBytes?: number;
  maxFiles?: number;
  allowBinary?: boolean;
  maxImageBytes?: number;
}

export interface AttachmentReadResult {
  items: PickedAttachment[];
  errors: string[];
}

export interface ChatAttachmentResult {
  attachments: Attachment[];
  errors: string[];
  used: number;
  skipped: number;
}

const EKSTENSI_KANTOR = new Set(['docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp', 'rtf']);
const MAKS_BERKAS = 12 * 1024 * 1024;
const MAKS_TOTAL = 50 * 1024 * 1024;
const MAKS_JUMLAH = 500;
const MAKS_KONTEKS_AI = 4 * 1024 * 1024;
const MAKS_GAMBAR_AI = 2.5 * 1024 * 1024;
const MAKS_DATA_GAMBAR = 3_500_000;

export const ATTACHMENT_LIMITS = {
  maxFileBytes: MAKS_BERKAS,
  maxTotalBytes: MAKS_TOTAL,
  maxFiles: MAKS_JUMLAH,
  maxImageBytes: MAKS_GAMBAR_AI,
  maxAiBytes: MAKS_KONTEKS_AI,
} as const;

export function attachmentName(item: PickedAttachment): string {
  return item.path || item.file.name;
}

export function mergeAttachments(current: PickedAttachment[], incoming: PickedAttachment[]): PickedAttachment[] {
  const out = [...current];
  const seen = new Set(current.map((a) => `${a.path}\u0000${a.file.size}`));
  for (const item of incoming) {
    const key = `${item.path}\u0000${item.file.size}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

function entryFile(entry: FileSystemFileEntry): Promise<File> {
  return new Promise((resolve, reject) => entry.file(resolve, reject));
}

function readEntries(reader: FileSystemDirectoryReader): Promise<FileSystemEntry[]> {
  return new Promise((resolve, reject) => reader.readEntries(resolve, reject));
}

async function walkEntry(entry: FileSystemEntry): Promise<File[]> {
  if (entry.isFile) {
    const file = await entryFile(entry as FileSystemFileEntry);
    if (!file.webkitRelativePath) {
      try {
        Object.defineProperty(file, 'webkitRelativePath', { value: entry.fullPath.replace(/^\/+/, '') });
      } catch {
        /* sebagian browser tidak mengizinkan properti ini ditimpa */
      }
    }
    return [file];
  }
  if (!entry.isDirectory) return [];
  const reader = (entry as FileSystemDirectoryEntry).createReader();
  const files: File[] = [];
  for (;;) {
    const batch = await readEntries(reader);
    if (!batch.length) break;
    for (const child of batch) files.push(...(await walkEntry(child)));
  }
  return files;
}

export async function filesFromDataTransfer(transfer: DataTransfer): Promise<File[]> {
  const entries = Array.from(transfer.items || [])
    .map((item) => (item as DataTransferItem & { webkitGetAsEntry?: () => FileSystemEntry | null }).webkitGetAsEntry?.())
    .filter((entry): entry is FileSystemEntry => Boolean(entry));
  if (!entries.length) return Array.from(transfer.files || []);
  const files: File[] = [];
  for (const entry of entries) files.push(...(await walkEntry(entry)));
  return files;
}

async function bacaSatu(file: File): Promise<Omit<PickedAttachment, 'file' | 'path'>> {
  if (file.type.startsWith('image/')) return { dataUrl: await fileToDataUrl(file) };
  const text = await fileToText(file);
  if (text !== undefined) {
    if (!text.trim()) throw new Error('berkas kosong');
    return { text };
  }
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (ext === 'pdf') {
    const { pdfToText } = await import('./pdf-text');
    const teks = await pdfToText(new Uint8Array(await file.arrayBuffer()));
    if (!teks.trim()) throw new Error('PDF tidak memuat teks yang bisa dibaca (mungkin hasil pindai)');
    return { text: teks.slice(0, ATTACHMENT_READ_CHARS) };
  }
  if (EKSTENSI_KANTOR.has(ext)) {
    const { kantorKeTeks } = await import('./office-doc');
    const hasil = await kantorKeTeks(new Uint8Array(await file.arrayBuffer()), file.name, true);
    if (!hasil.teks.trim()) throw new Error('dokumen tidak memuat teks yang bisa dibaca');
    return { text: hasil.teks.slice(0, ATTACHMENT_READ_CHARS) };
  }
  return {};
}

export async function readAttachments(
  list: FileList | File[] | null,
  options: AttachmentReadOptions = {},
): Promise<AttachmentReadResult> {
  if (!list?.length) return { items: [], errors: [] };
  const maxFileBytes = options.maxFileBytes ?? MAKS_BERKAS;
  const maxTotalBytes = options.maxTotalBytes ?? MAKS_TOTAL;
  const maxFiles = options.maxFiles ?? MAKS_JUMLAH;
  const allowBinary = options.allowBinary ?? true;
  const maxImageBytes = options.maxImageBytes ?? MAKS_GAMBAR_AI;
  const incoming = Array.from(list);
  const errors: string[] = [];
  const items: PickedAttachment[] = [];
  let total = 0;

  if (incoming.length > maxFiles) errors.push(`Maksimal ${maxFiles} berkas per unggahan; ${incoming.length - maxFiles} berkas tidak diambil.`);

  for (const file of incoming.slice(0, maxFiles)) {
    const path = file.webkitRelativePath || file.name;
    if (file.size > maxFileBytes) {
      errors.push(`«${path}» ${formatBytes(file.size)} — melebihi batas ${formatBytes(maxFileBytes)}.`);
      continue;
    }
    if (file.type.startsWith('image/') && file.size > maxImageBytes) {
      errors.push(rejectImage(file) ?? `Gambar «${path}» ${formatBytes(file.size)} — melebihi batas ${formatBytes(maxImageBytes)} agar muat dalam konteks AI dan penyimpanan riwayat.`);
      continue;
    }
    if (total + file.size > maxTotalBytes) {
      errors.push(`Total unggahan dibatasi ${formatBytes(maxTotalBytes)}; «${path}» dan berkas berikutnya dilewati.`);
      continue;
    }
    total += file.size;
    try {
      const content = await bacaSatu(file);
      if (!content.dataUrl && !content.text && !allowBinary) {
        errors.push(`«${path}» bukan gambar, teks, PDF, atau dokumen Office yang bisa dibaca.`);
        continue;
      }
      items.push({ file, path, ...content });
    } catch (e) {
      errors.push(`«${path}» gagal dibaca: ${(e as Error).message || 'format tidak dikenali'}.`);
    }
  }
  return { items, errors };
}

export function toChatAttachments(
  items: PickedAttachment[],
  maxBytes = MAKS_KONTEKS_AI,
): ChatAttachmentResult {
  const attachments: Attachment[] = [];
  const errors: string[] = [];
  let usedBytes = 0;
  let images = 0;
  let skipped = 0;
  const binary: string[] = [];

  for (const item of items) {
    const name = attachmentName(item);
    if (item.dataUrl) {
      if (images >= 8) {
        skipped++;
        binary.push(`${name} (gambar ke-${images + 1})`);
        continue;
      }
      const size = item.dataUrl.length;
      const ditolak = rejectDataUrl(item.dataUrl, name);
      if (ditolak) {
        skipped++;
        errors.push(ditolak);
        continue;
      }
      if (size > MAKS_DATA_GAMBAR) {
        skipped++;
        errors.push(`Gambar «${name}» terlalu besar untuk dikirim ke model; kecilkan resolusi atau ekspor ulang sebagai JPG.`);
        continue;
      }
      if (usedBytes + size > maxBytes) {
        skipped++;
        errors.push(`Konteks AI dibatasi ${formatBytes(maxBytes)}; «${name}» tidak dikirim.`);
        continue;
      }
      usedBytes += size;
      images++;
      attachments.push({ name, mime: item.file.type, dataUrl: item.dataUrl });
      continue;
    }
    if (item.text) {
      // Alur ringkas-agar-muat juga berlaku untuk studio yang memakai kontrol lampiran bersama.
      const teksAwal = item.text.length > ATTACHMENT_FIT_CHARS && !sudahDiringkas(item.text)
        ? ringkasEkstraktif(item.text, '', ATTACHMENT_FIT_CHARS)
        : item.text;
      const size = teksAwal.length;
      if (usedBytes + size > maxBytes) {
        const room = maxBytes - usedBytes;
        const muat = room - 220;
        if (muat > 500) {
          const penandaPotong = `\n\n[DIPOTONG: teks asli ${size.toLocaleString('id-ID')} karakter; hanya awal yang muat dalam anggaran konteks.]`;
          const text = sudahDiringkas(teksAwal)
            ? `${teksAwal.slice(0, Math.max(0, room - penandaPotong.length))}${penandaPotong}`
            : ringkasEkstraktif(teksAwal, '', Math.min(ATTACHMENT_FIT_CHARS, muat));
          usedBytes += text.length;
          attachments.push({ name, mime: item.file.type || 'text/plain', dataUrl: '', text });
          errors.push(`«${name}» diringkas agar muat; ${(size - text.length).toLocaleString('id-ID')} karakter tidak dikirim.`);
        } else {
          skipped++;
          errors.push(`Konteks AI dibatasi ${formatBytes(maxBytes)}; «${name}» tidak dikirim.`);
        }
        continue;
      }
      usedBytes += size;
      attachments.push({ name, mime: item.file.type || 'text/plain', dataUrl: '', text: teksAwal });
      continue;
    }
    skipped++;
    binary.push(`${name} (${item.file.type || 'tipe tidak dikenal'}, ${formatBytes(item.file.size)})`);
  }

  if (binary.length) {
    const manifest = `DAFTAR BERKAS BINER/KONTEN TIDAK DIEKSTRAK:\n${binary.join('\n')}\n\nNama dan ukuran dicantumkan sebagai konteks; isi binernya tidak dikirim ke model.`;
    if (usedBytes + manifest.length <= maxBytes) attachments.push({ name: 'Daftar lampiran.txt', mime: 'text/plain', dataUrl: '', text: manifest });
  }

  return { attachments, errors, used: attachments.length, skipped };
}
