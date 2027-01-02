/** Daftar lampiran aktif per studio/tab agar bus bersama bisa menempelkannya ke item. */

import type { BusAttachment } from './studio-data-bus';

const current = new Map<string, BusAttachment[]>();

/** Simpan lampiran aktif untuk satu cakupan (tab/studio). */
export function setScopeAttachments(scope: string, items: BusAttachment[]): void {
  if (!items.length) current.delete(scope);
  else current.set(scope, [...items]);
}

/** Ambil lampiran aktif untuk satu cakupan; kosong bila tidak ada. */
export function getScopeAttachments(scope: string): BusAttachment[] {
  return [...(current.get(scope) ?? [])];
}

/** Hapus lampiran aktif satu cakupan. */
export function clearScopeAttachments(scope: string): void {
  current.delete(scope);
}
