'use client';

import { useEffect } from 'react';

/**
 * Daftarkan service worker di browser agar aplikasi bisa dipasang sebagai PWA
 * dan tetap jalan offline. Setelah halaman dimuat, daftar aset yang sudah dimuat
 * (termasuk chunk dinamis) dikirim ke service worker supaya ikut di-cache.
 */
export default function ServiceWorkerRegister() {
  useEffect(() => {
    let supported = false;
    try {
      supported = 'serviceWorker' in navigator;
    } catch {
      supported = false;
    }
    if (!supported) return;

    let reg: ServiceWorkerRegistration | null = null;
    try {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/', updateViaCache: 'none' })
        .then((r) => {
          reg = r;
        })
        .catch((err) => {
          console.warn('Gagal mendaftarkan service worker:', err instanceof Error ? err.message : String(err));
        });
    } catch (err) {
      console.warn('Gagal mendaftarkan service worker:', err instanceof Error ? err.message : String(err));
    }

    const kirimAset = () => {
      try {
        const asal = window.location.origin;
        const urls = new Set<string>();
        for (const entry of performance.getEntriesByType('resource')) {
          const name = (entry as PerformanceResourceTiming).name;
          if (name.startsWith(asal) && name.includes('/_next/static/')) urls.add(name);
        }
        document.querySelectorAll<HTMLScriptElement | HTMLLinkElement>('script[src], link[href]').forEach((el) => {
          const url = el instanceof HTMLScriptElement ? el.src : el.href;
          if (url && url.startsWith(asal) && (url.includes('/_next/static/') || /\.(?:js|css|woff2?|png|svg|ico|json)(?:\?|$)/.test(url))) {
            urls.add(url);
          }
        });
        if (!urls.size) return;
        const target = navigator.serviceWorker.controller ?? reg?.active;
        target?.postMessage({ type: 'CACHE_URLS', urls: [...urls] });
      } catch {
        /* abaikan */
      }
    };

    const timers: number[] = [];
    const jadwalkan = () => {
      navigator.serviceWorker.ready.then(() => {
        kirimAset();
        timers.push(window.setTimeout(kirimAset, 1200), window.setTimeout(kirimAset, 3500));
      }).catch(() => undefined);
    };
    jadwalkan();
    const onLoad = () => kirimAset();
    window.addEventListener('load', onLoad);
    return () => {
      window.removeEventListener('load', onLoad);
      for (const id of timers) window.clearTimeout(id);
    };
  }, []);
  return null;
}
