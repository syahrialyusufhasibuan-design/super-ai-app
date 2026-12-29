import path from 'node:path';

/** Folder hasil ekstrak zip lampiran yang boleh dibaca studio. */
export const FOLDER_ARSIP = new Set(['cdocx', 'Qoder', 'Gameku_Retro_SNES', 'tekken-3-recompiled-2-1']);

export function cekPathArsip(
  folder: string,
  rel: string,
): { ok: true; ext: string; penuh: string } | { ok: false; status: number; error: string } {
  if (!FOLDER_ARSIP.has(folder)) {
    return { ok: false, status: 400, error: 'Folder arsip tidak dikenal.' };
  }
  if (!rel || rel.includes('\0') || path.isAbsolute(rel)) {
    return { ok: false, status: 400, error: 'Path berkas tidak valid.' };
  }
  const akar = path.resolve(process.cwd(), folder);
  const penuh = path.resolve(akar, rel);
  if (!penuh.startsWith(akar + path.sep)) {
    return { ok: false, status: 400, error: 'Path berkas di luar folder arsip.' };
  }
  return { ok: true, ext: path.extname(rel).slice(1).toLowerCase(), penuh };
}
