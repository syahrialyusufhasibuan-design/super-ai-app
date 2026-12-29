import type { WorkspaceTab } from './router';

/** Checklist bersama untuk semua studio: judul, input, hasil, simpan, muat, kirim. */
export const MINIMAL_STUDIO_FIELDS = ['title', 'input', 'result', 'save', 'load', 'send'] as const;

export type MinimalStudioField = (typeof MINIMAL_STUDIO_FIELDS)[number];
export type StudioStatus = 'selesai' | 'stub';

export interface MinimalStudioSpec {
  tab: WorkspaceTab;
  status: StudioStatus;
  title: boolean;
  input: boolean;
  result: boolean;
  save: boolean;
  load: boolean;
  send: boolean;
}

export const MINIMAL_STUDIO_ALWAYS_REQUIRED: readonly MinimalStudioField[] = ['title', 'input', 'result'];
export const MINIMAL_STUDIO_FINISHED_REQUIRED: readonly MinimalStudioField[] = ['save', 'load', 'send'];

export interface MinimalStudioCheck {
  ok: boolean;
  missing: MinimalStudioField[];
  optional: MinimalStudioField[];
}

/**
 * Judul, input, dan hasil wajib untuk semua studio.
 * Simpan, muat, dan kirim wajib untuk studio yang sudah selesai; opsional hanya di stub.
 */
export function checkMinimalStudio(spec: MinimalStudioSpec): MinimalStudioCheck {
  const missing: MinimalStudioField[] = [];
  const optional: MinimalStudioField[] = [];
  for (const field of MINIMAL_STUDIO_FIELDS) {
    const has = spec[field];
    if (MINIMAL_STUDIO_FINISHED_REQUIRED.includes(field)) {
      if (!has && spec.status === 'selesai') missing.push(field);
      if (!has && spec.status === 'stub') optional.push(field);
    } else if (!has) {
      missing.push(field);
    }
  }
  return { ok: missing.length === 0, missing, optional };
}

/** Studio yang sudah diaudit terhadap checklist. Tambahkan entri saat kelompok studio selesai. */
export const MINIMAL_STUDIO_SPECS: MinimalStudioSpec[] = [
  { tab: 'translate', status: 'selesai', title: true, input: true, result: true, save: true, load: true, send: true },
  { tab: 'notes', status: 'selesai', title: true, input: true, result: true, save: true, load: true, send: true },
  { tab: 'copywriting', status: 'selesai', title: true, input: true, result: true, save: true, load: true, send: true },
  { tab: 'surat', status: 'selesai', title: true, input: true, result: true, save: true, load: true, send: true },
  { tab: 'ringkas', status: 'selesai', title: true, input: true, result: true, save: true, load: true, send: true },
  { tab: 'headline', status: 'selesai', title: true, input: true, result: true, save: true, load: true, send: true },
  { tab: 'seo', status: 'selesai', title: true, input: true, result: true, save: true, load: true, send: true },
  { tab: 'json', status: 'selesai', title: true, input: true, result: true, save: true, load: true, send: true },
  { tab: 'srt', status: 'selesai', title: true, input: true, result: true, save: true, load: true, send: true },
  { tab: 'palet', status: 'selesai', title: true, input: true, result: true, save: true, load: true, send: true },
  { tab: 'level', status: 'selesai', title: true, input: true, result: true, save: true, load: true, send: true },
  { tab: 'tabel', status: 'selesai', title: true, input: true, result: true, save: true, load: true, send: true },
  { tab: 'daftar', status: 'selesai', title: true, input: true, result: true, save: true, load: true, send: true },
  { tab: 'sitasi', status: 'selesai', title: true, input: true, result: true, save: true, load: true, send: true },
];

export function minimalStudioSpec(tab: WorkspaceTab): MinimalStudioSpec | undefined {
  return MINIMAL_STUDIO_SPECS.find((spec) => spec.tab === tab);
}
