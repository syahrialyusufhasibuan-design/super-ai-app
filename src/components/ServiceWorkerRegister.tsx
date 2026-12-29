'use client';

import { useEffect } from 'react';

/** Daftarkan service worker di browser agar aplikasi bisa dipasang sebagai PWA. */
export default function ServiceWorkerRegister() {
  useEffect(() => {
    let supported = false;
    try {
      supported = 'serviceWorker' in navigator;
    } catch {
      supported = false;
    }
    if (!supported) return;
    try {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch((err) => {
        console.warn('Gagal mendaftarkan service worker:', err instanceof Error ? err.message : String(err));
      });
    } catch (err) {
      console.warn('Gagal mendaftarkan service worker:', err instanceof Error ? err.message : String(err));
    }
  }, []);
  return null;
}
