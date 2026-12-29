// Service worker SuperAI Studio: cukup untuk syarat pasang PWA dan halaman offline dasar.
// Chunk Next.js dan route /api sengaja tidak di-cache agar aplikasi tidak memakai kode basi.
const CACHE = 'super-ai-v2';
const PRECACHE = [
  '/manifest.webmanifest',
  '/icon.svg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .catch(() => undefined)
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/_next/')) return;

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok && url.pathname === '/') {
          caches.open(CACHE).then((cache) => cache.put('/', response.clone())).catch(() => undefined);
        }
        return response;
      })
      .catch(() => caches.match('/') || Response.error())
  );
});
