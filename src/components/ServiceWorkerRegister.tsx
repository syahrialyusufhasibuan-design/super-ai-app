'use client';

import { useEffect } from 'react';

/** Daftarkan service worker di browser agar aplikasi bisa dipasang sebagai PWA. */
export default function ServiceWorkerRegister() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch((err) => {
      console.warn('Gagal mendaftarkan service worker:', err instanceof Error ? err.message : String(err));
    });
  }, []);
  return null;
}
