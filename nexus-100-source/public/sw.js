// Service worker SuperAI Studio: cache PWA penuh untuk aset dan data utama.
// - Shell (HTML) di-cache saat install, lalu diperbarui network-first saat online.
// - Aset Next.js (/ _next/static) dan berkas statis di-cache cache-first.
// - Data utama dari API tertentu di-cache network-first agar tetap terbaca saat offline.
// - Data pengguna (hasil studio, catatan, dll.) sudah tersimpan di localStorage.
const VERSION = 'v3';
const SHELL = `super-ai-shell-${VERSION}`;
const ASSETS = `super-ai-assets-${VERSION}`;
const API = `super-ai-api-${VERSION}`;
const KEEP = new Set([SHELL, ASSETS, API]);
const PRECACHE = ['/', '/manifest.webmanifest', '/icon.svg', '/icon-192.png', '/icon-512.png'];
const MAX_API_CACHE_BYTES = 4 * 1024 * 1024;

const OFFLINE_HTML = `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SuperAI Studio — Offline</title><style>body{margin:0;display:grid;place-items:center;min-height:100vh;background:#090b10;color:#e4e4e7;font:15px/1.6 system-ui,sans-serif;text-align:center;padding:24px}a{color:#22d3ee}</style></head><body><div><h1>SuperAI Studio sedang offline</h1><p>Halaman ini belum tersimpan di perangkat. Buka aplikasi sekali saat online agar semua aset tersimpan.</p><p><a href="/">Coba buka beranda</a></p></div></body></html>`;

async function simpanUrl(cacheName, url) {
  try {
    const res = await fetch(url, { cache: 'reload' });
    if (bolehDisimpan(res)) {
      const cache = await caches.open(cacheName);
      await cache.put(url, res.clone());
    }
  } catch {
    /* satu aset gagal tidak membatalkan install */
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      // Cache halaman awal beserta semua aset /_next/static yang dirujuknya,
      // supaya muatan pertama yang belum dikendalikan service worker tetap tersedia offline.
      const urls = new Set(PRECACHE.filter((url) => url !== '/'));
      try {
        const res = await fetch('/', { cache: 'reload' });
        if (bolehDisimpan(res)) {
          const html = await res.clone().text();
          await simpan(SHELL, '/', res.clone());
          for (const match of html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g)) urls.add(match[1]);
          for (const match of html.matchAll(/(?:src|href)="(\/[^"#?]+\.(?:js|css|woff2?|png|svg|ico|webmanifest)(?:\?[^"]*)?)"/g)) {
            urls.add(match[1]);
          }
        }
      } catch {
        /* offline saat install: shell akan di-cache pada kunjungan online berikutnya */
      }
      await Promise.allSettled([...urls].map((url) => simpanUrl(ASSETS, url)));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith('super-ai-') && !KEEP.has(key))
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

function isStaticAsset(pathname) {
  return (
    pathname.startsWith('/_next/static/') ||
    /\.(?:js|mjs|css|woff2?|ttf|otf|eot|png|jpe?g|gif|svg|webp|ico|json|wasm|txt|map)$/i.test(pathname)
  );
}

function isCacheableApi(pathname) {
  return (
    pathname === '/api/status' ||
    pathname === '/api/tiens' ||
    pathname.startsWith('/api/tiens/') ||
    pathname === '/api/arsip-lampiran' ||
    pathname.startsWith('/api/arsip-lampiran/')
  );
}

function bolehDisimpan(response) {
  return Boolean(response && response.ok && response.type === 'basic');
}

async function simpan(cacheName, request, response) {
  try {
    const cache = await caches.open(cacheName);
    await cache.put(request, response);
  } catch {
    /* kuota atau respons tidak bisa disimpan — abaikan */
  }
}

async function tanganiNavigasi(request) {
  try {
    const res = await fetch(request);
    if (bolehDisimpan(res)) {
      await simpan(SHELL, '/', res.clone());
      await simpan(SHELL, request, res.clone());
    }
    return res;
  } catch {
    const cached =
      (await caches.match(request)) ||
      (await caches.match('/')) ||
      (await caches.match('/offline-fallback'));
    if (cached) return cached;
    return new Response(OFFLINE_HTML, {
      status: 503,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
  }
}

async function tanganiAset(request) {
  const cache = await caches.open(ASSETS);
  const cached = await cache.match(request, { ignoreSearch: true });
  if (cached) return cached;
  try {
    const res = await fetch(request);
    if (bolehDisimpan(res)) await simpan(ASSETS, request, res.clone());
    return res;
  } catch {
    return cached || Response.error();
  }
}

async function tanganiApi(request) {
  try {
    const res = await fetch(request);
    if (bolehDisimpan(res)) {
      const panjang = Number(res.headers.get('content-length') || 0);
      if (!panjang || panjang <= MAX_API_CACHE_BYTES) await simpan(API, request, res.clone());
    }
    return res;
  } catch {
    const cached = await caches.match(request);
    if (cached) return cached;
    return new Response(JSON.stringify({ ok: false, offline: true, error: 'Offline dan data ini belum pernah dimuat.' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }
}

async function tanganiLainnya(request) {
  try {
    const res = await fetch(request);
    if (bolehDisimpan(res)) await simpan(ASSETS, request, res.clone());
    return res;
  } catch {
    const cached = await caches.match(request);
    return cached || Response.error();
  }
}

// Halaman mengirim daftar aset yang sudah dimuatnya (termasuk chunk dinamis) agar ikut tersimpan.
self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || data.type !== 'CACHE_URLS' || !Array.isArray(data.urls)) return;
  event.waitUntil(
    (async () => {
      const urls = [];
      for (const raw of data.urls) {
        try {
          const url = new URL(String(raw), self.location.origin);
          if (url.origin !== self.location.origin) continue;
          if (!url.pathname.startsWith('/_next/static/') && !isStaticAsset(url.pathname)) continue;
          urls.push(url.href);
        } catch {
          /* abaikan URL tidak sah */
        }
      }
      await Promise.allSettled(urls.map((url) => simpanUrl(ASSETS, url)));
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (!url.protocol.startsWith('http')) return;

  if (request.mode === 'navigate') {
    event.respondWith(tanganiNavigasi(request));
    return;
  }
  if (url.pathname.startsWith('/api/')) {
    if (isCacheableApi(url.pathname)) event.respondWith(tanganiApi(request));
    return;
  }
  if (isStaticAsset(url.pathname)) {
    event.respondWith(tanganiAset(request));
    return;
  }
  event.respondWith(tanganiLainnya(request));
});
