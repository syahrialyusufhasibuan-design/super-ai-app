'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Umpan balik tombol salin yang seragam: label `copied` terisi selama `ms` setelah
 * teks berhasil ditulis ke clipboard, lalu kembali kosong.
 */
export function useCopied(ms = 1500) {
  const [copied, setCopied] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const copy = useCallback(
    async (label: string, text: string): Promise<boolean> => {
      if (!text) return false;
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        return false;
      }
      setCopied(label);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(''), ms);
      return true;
    },
    [ms],
  );

  return { copied, copy };
}
