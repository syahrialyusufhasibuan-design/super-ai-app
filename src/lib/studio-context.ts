'use client';
import { useEffect, useRef } from 'react';

export type StudioContextProvider = () => string;

const providers = new Map<string, StudioContextProvider>();

/** Studio mendaftarkan pembaca draf aktifnya agar side chat memakai data terbaru, bukan simpanan. */
export function registerStudioContext(tab: string, provider: StudioContextProvider): () => void {
  providers.set(tab, provider);
  return () => {
    if (providers.get(tab) === provider) providers.delete(tab);
  };
}

/** Ambil konteks langsung dari studio terdaftar; string kosong bila belum ada. */
export function liveStudioContext(tab: string): string {
  try {
    return providers.get(tab)?.() ?? '';
  } catch {
    return '';
  }
}

/** Hook untuk studio: pembaca diperbarui tiap render sehingga selalu memakai state terbaru. */
export function useStudioContext(tab: string, provider: StudioContextProvider): void {
  const ref = useRef(provider);
  ref.current = provider;
  useEffect(() => {
    const fn = () => ref.current();
    return registerStudioContext(tab, fn);
  }, [tab]);
}
