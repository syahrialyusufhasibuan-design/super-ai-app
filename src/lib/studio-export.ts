import { downloadReport } from '@/lib/file-io';
import { buildZip } from '@/lib/file-zip';
import { teksKeDocx } from '@/lib/office-doc';
import { buildPdfLibBytes } from '@/lib/doc-export';

export type ExportStatus = (msg: { kind: 'ok' | 'err'; text: string } | null) => void;

export interface ExportResult {
  ok: boolean;
  fileName: string;
  size: number;
  message: string;
}

/** Ekspor teks menjadi DOCX, dengan kop/logo opsional. */
export async function exportDocx(options: {
  fileName: string;
  text: string;
  judul?: string;
  logo?: string;
  signature?: string;
  setStatus: ExportStatus;
  successLabel?: string;
}): Promise<ExportResult> {
  try {
    const result = await teksKeDocx(options.text, options.judul, options.logo, options.signature);
    const report = downloadReport(options.fileName, result.bytes as unknown as Uint8Array, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', options.setStatus, options.successLabel ?? 'DOCX berhasil diunduh.');
    return { ok: report.ok, fileName: report.fileName, size: report.size, message: report.message };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    options.setStatus({ kind: 'err', text: `DOCX gagal: ${message}` });
    return { ok: false, fileName: options.fileName, size: 0, message };
  }
}

/** Ekspor bagian teks menjadi PDF, dengan logo opsional. */
export async function exportPdf(options: {
  fileName: string;
  title: string;
  sections: { heading: string; body: string }[];
  logo?: string;
  signature?: string;
  setStatus: ExportStatus;
  successLabel?: string;
}): Promise<ExportResult> {
  try {
    const bytes = await buildPdfLibBytes({ title: options.title, sections: options.sections, logo: options.logo, signature: options.signature });
    const report = downloadReport(options.fileName, bytes, 'application/pdf', options.setStatus, options.successLabel ?? 'PDF berhasil diunduh.');
    return { ok: report.ok, fileName: report.fileName, size: report.size, message: report.message };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    options.setStatus({ kind: 'err', text: `PDF gagal: ${message}` });
    return { ok: false, fileName: options.fileName, size: 0, message };
  }
}

/** Ekspor HTML mentah. */
export function exportHtml(options: {
  fileName: string;
  html: string;
  setStatus: ExportStatus;
  successLabel?: string;
}): ExportResult {
  const report = downloadReport(options.fileName, options.html, 'text/html;charset=utf-8', options.setStatus, options.successLabel ?? 'HTML berhasil diunduh.');
  return { ok: report.ok, fileName: report.fileName, size: report.size, message: report.message };
}

/** Bangun byte DOCX tanpa unduhan (untuk pratinjau/ZIP massal). */
export async function buildDocxBytes(options: { text: string; judul?: string; logo?: string; signature?: string }): Promise<Uint8Array> {
  const result = await teksKeDocx(options.text, options.judul, options.logo, options.signature);
  return result.bytes;
}

/** Bangun byte PDF tanpa unduhan (untuk ZIP massal). */
export async function buildPdfBytes(options: { title: string; sections: { heading: string; body: string }[]; logo?: string; signature?: string }): Promise<Uint8Array> {
  return buildPdfLibBytes({ title: options.title, sections: options.sections, logo: options.logo, signature: options.signature });
}

/** Bangun byte ZIP tanpa unduhan (untuk pratinjau dan uji). */
export async function buildZipBytes(options: { files: { name: string; data: string | Uint8Array }[] }): Promise<Uint8Array> {
  const entries = options.files.map((f) => ({
    path: f.name,
    data: typeof f.data === 'string' ? new TextEncoder().encode(f.data) : f.data,
  }));
  return buildZip(entries as any);
}

/** Unduh beberapa berkas sekaligus dalam satu ZIP. */
export async function exportZip(options: {
  fileName: string;
  files: { name: string; data: string | Uint8Array }[];
  setStatus: ExportStatus;
  successLabel?: string;
}): Promise<ExportResult> {
  try {
    const bytes = await buildZipBytes(options);
    const report = downloadReport(options.fileName, bytes, 'application/zip', options.setStatus, options.successLabel ?? 'ZIP berhasil diunduh.');
    return { ok: report.ok, fileName: report.fileName, size: report.size, message: report.message };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    options.setStatus({ kind: 'err', text: `ZIP gagal: ${message}` });
    return { ok: false, fileName: options.fileName, size: 0, message };
  }
}

// Re-ekspor helper doc-export agar semua studio mengekspor lewat studio-export.
export { exportPptx, exportPdfLibReport, pptxBytes, exportPdfLibBytes, mergePdfReports } from '@/lib/doc-export';
export type { DeckIn, ReportIn, SlideIn, ChartSeries, SlideChart } from '@/lib/doc-export';