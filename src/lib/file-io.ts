/** Bantuan bersama untuk mengunduh berkas dan membaca berkas cadangan proyek. */

export function safeFileName(name: string, fallback: string): string {
  return name.trim().replace(/[^\w\-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || fallback;
}

export function downloadFile(fileName: string, data: string | Uint8Array, mime: string): void {
  const part: BlobPart = typeof data === 'string' ? data : (data as BlobPart);
  const url = URL.createObjectURL(new Blob([part], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export interface DownloadResult {
  ok: boolean;
  fileName: string;
  mime: string;
  size: number;
  message: string;
}

/** Unduh satu berkas dan hasilkan laporan berhasil/gagal untuk satu status bar. */
export function downloadReport(
  fileName: string,
  data: string | Uint8Array,
  mime: string,
  setStatus: (msg: { kind: 'ok' | 'err'; text: string } | null) => void,
  successLabel: string = 'Berhasil diunduh.',
): DownloadResult {
  const size = data instanceof Uint8Array ? data.byteLength : new Blob([data]).size;
  try {
    downloadFile(fileName, data, mime);
    setStatus({ kind: 'ok', text: `${successLabel} (${size.toLocaleString('id-ID')} byte).` });
    return { ok: true, fileName, mime, size, message: `Unduh ${fileName} berhasil.` };
  } catch (e) {
    setStatus({ kind: 'err', text: typeof e === 'string' ? e : `Gagal mengunduh ${fileName}.` });
    return { ok: false, fileName, mime, size, message: typeof e === 'string' ? e : `Gagal mengunduh ${fileName}.` };
  }
}

export async function readProjectFile(file: File): Promise<string> {
  try {
    return await file.text();
  } catch {
    throw new Error('Berkas tidak bisa dibaca. Coba pilih ulang berkasnya.');
  }
}

export function parseProjectJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error('Berkas JSON tidak valid. Pastikan berkas berasal dari tombol "Ekspor proyek".');
  }
}

/** Pakai id dari berkas bila belum dipakai; selain itu buat id baru agar proyek tidak menimpa proyek lain. */
export function uniqueProjectId(id: unknown, exists: boolean): string {
  if (!exists && typeof id === 'string' && id.trim()) return id.trim();
  return `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}
