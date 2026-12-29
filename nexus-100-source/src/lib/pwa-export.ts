/**
 * Ekspor aplikasi hasil Studio Aplikasi sebagai paket PWA (Progressive Web App).
 * Satu paket ZIP berisi halaman + manifest + service worker + ikon, sehingga aplikasi bisa
 * dipasang seperti aplikasi biasa di Android, iPhone/iPad, Windows, macOS, dan Linux.
 */
import { buildZip } from './file-zip';
import { text, type ZipEntry } from './artifact-zip';
import { downloadFile, safeFileName } from './file-io';

const THEME = '#0B0E17';
const BG = '#090B10';

function escapeAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function shortName(name: string): string {
  const clean = name.replace(/\s+/g, ' ').trim() || 'Aplikasi';
  return clean.length > 24 ? `${clean.slice(0, 23)}…` : clean;
}

function slug(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32) || 'aplikasi';
}

function initials(name: string): string {
  const words = name.replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
  const letters = words.slice(0, 2).map((w) => w[0]?.toUpperCase() || '').join('');
  return letters || 'A';
}

function iconSvg(name: string): string {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4f46e5"/><stop offset="1" stop-color="#22d3ee"/></linearGradient></defs>` +
    `<rect width="512" height="512" rx="96" fill="url(#g)"/>` +
    `<text x="256" y="270" text-anchor="middle" dominant-baseline="middle" font-family="system-ui,-apple-system,Segoe UI,sans-serif" font-size="210" font-weight="800" fill="#ffffff">${initials(name)}</text>` +
    `</svg>`
  );
}

/** Buat PNG ikon lewat canvas peramban; null bila canvas tidak tersedia (mis. saat build server). */
async function iconPng(name: string, size: number): Promise<Uint8Array | null> {
  if (typeof document === 'undefined') return null;
  try {
    const cv = document.createElement('canvas');
    cv.width = size;
    cv.height = size;
    const ctx = cv.getContext('2d');
    if (!ctx) return null;
    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, '#4f46e5');
    grad.addColorStop(1, '#22d3ee');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 ${Math.round(size * 0.42)}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initials(name), size / 2, size / 2 + size * 0.02);
    const blob = await new Promise<Blob | null>((resolve) => cv.toBlob(resolve, 'image/png'));
    return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

function pwaManifest(name: string, includePng: boolean): string {
  const short = shortName(name);
  const icons = [
    ...(includePng
      ? [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ]
      : []),
    { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
  ];
  return JSON.stringify(
    {
      name,
      short_name: short,
      start_url: './index.html',
      display: 'standalone',
      background_color: BG,
      theme_color: THEME,
      icons: [
        ...(includePng
          ? [
              { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
              { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
              { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
            ]
          : []),
        { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
      ],
    },
    null,
    2,
  );
}

function buildVersion(html: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < html.length; i++) {
    h ^= html.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${h.toString(16).padStart(8, '0')}-${html.length.toString(36)}`;
}

function pwaServiceWorker(name: string, includePng: boolean, version: string): string {
  const cache = `superai-${slug(name)}-v1-${version}`;
  const assets = ["'./'", "'./index.html'", "'./manifest.webmanifest'", "'./icon.svg'"];
  if (includePng) assets.push("'./icon-192.png'", "'./icon-512.png'");
  return `// build ${version}
const CACHE = '${cache}';
const ASSETS = [${assets.join(', ')}];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()).catch(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    caches.match(e.request).then((hit) => {
      if (hit) return hit;
      return fetch(e.request)
        .then((res) => {
          if (res && res.ok && new URL(e.request.url).origin === location.origin) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match('./index.html'));
    }),
  );
});
`;
}

/** Sisipkan tautan manifest, ikon, tombol pasang, dan pendaftaran service worker ke halaman aplikasi. */
function injectPwaIntoHtml(html: string, name: string, includePng: boolean): string {
  const head =
    `<meta name="theme-color" content="${THEME}">` +
    `<meta name="mobile-web-app-capable" content="yes">` +
    `<meta name="apple-mobile-web-app-capable" content="yes">` +
    `<meta name="apple-mobile-web-app-title" content="${escapeAttr(shortName(name))}">` +
    `<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">` +
    `<link rel="manifest" href="manifest.webmanifest">` +
    `<link rel="icon" href="icon.svg" type="image/svg+xml">` +
    (includePng ? `<link rel="apple-touch-icon" href="icon-192.png">` : '');
  const bar =
    `<div id="pwa-install-bar" style="display:none;position:fixed;left:12px;right:12px;bottom:12px;z-index:9999;align-items:center;justify-content:space-between;gap:8px;padding:10px 12px;border-radius:12px;background:#0B0E17;color:#fff;font:14px/1.4 system-ui,-apple-system,Segoe UI,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.35)"><span id="pwa-install-text">Pasang aplikasi ini di perangkat Anda. Tombol Pasang hanya bekerja setelah aplikasi diunggah ke hosting HTTPS.</span><button id="pwa-install-btn" title="Tombol Pasang hanya bekerja setelah aplikasi diunggah ke hosting HTTPS" style="border:0;border-radius:8px;padding:6px 12px;background:#22d3ee;color:#0B0E17;font-weight:700;cursor:pointer">Pasang</button></div>`;
  const script = `<script>(function(){
  var bar = document.getElementById('pwa-install-bar');
  var text = document.getElementById('pwa-install-text');
  var btn = document.getElementById('pwa-install-btn');
  if (!bar || !text || !btn) return;
  var deferred = null;
  var needReload = false;
  function show(message, label) {
    text.textContent = message;
    btn.textContent = label;
    btn.style.display = '';
    bar.style.display = 'flex';
  }
  var secure = window.isSecureContext || location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if (!secure) {
    text.textContent = 'Tombol Pasang hanya bekerja setelah aplikasi ini diunggah ke hosting HTTPS. Membuka berkas lewat file:// atau HTTP biasa tidak bisa memasang aplikasi.';
    btn.style.display = 'none';
    bar.style.display = 'flex';
  }
  window.addEventListener('beforeinstallprompt', function(e) {
    e.preventDefault();
    deferred = e;
    needReload = false;
    show('Pasang aplikasi ini di perangkat Anda. Tombol Pasang hanya bekerja lewat hosting HTTPS.', 'Pasang');
  });
  btn.addEventListener('click', function() {
    if (needReload) { window.location.reload(); return; }
    if (!deferred) return;
    var promptEvent = deferred;
    deferred = null;
    try { promptEvent.prompt(); } catch (err) { bar.style.display = 'none'; return; }
    Promise.resolve(promptEvent.userChoice).then(function(){ bar.style.display = 'none'; }, function(){ bar.style.display = 'none'; });
  });
  window.addEventListener('appinstalled', function(){ bar.style.display = 'none'; });
  function showUpdate() {
    needReload = true;
    deferred = null;
    show('Pembaruan tersedia.', 'Muat ulang');
  }
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function() {
      navigator.serviceWorker.register('sw.js').then(function(reg) {
        if (reg.waiting && navigator.serviceWorker.controller) showUpdate();
        reg.addEventListener('updatefound', function() {
          var nw = reg.installing;
          if (!nw) return;
          nw.addEventListener('statechange', function() {
            if (nw.state === 'installed' && navigator.serviceWorker.controller) showUpdate();
          });
        });
      }).catch(function(){});
    });
  }
})();</script>`;

  let out = html;
  if (/<\/head>/i.test(out)) out = out.replace(/<\/head>/i, `${head}</head>`);
  else if (/<head[^>]*>/i.test(out)) out = out.replace(/<head[^>]*>/i, (m) => `${m}${head}`);
  else out = `${head}${out}`;

  if (/<\/body>/i.test(out)) out = out.replace(/<\/body>/i, `${bar}${script}</body>`);
  else out = `${out}${bar}${script}`;
  return out;
}

function pwaReadme(name: string, includePng: boolean): string {
  const iconLine = includePng ? '- icon.svg / icon-192.png / icon-512.png : ikon aplikasi' : '- icon.svg               : ikon aplikasi (ikon PNG tidak tersedia saat ekspor)';
  return `${name} — paket aplikasi (PWA) dari SuperAI Studio

PENTING — BACA DULU:
Hosting HTTPS masih diperlukan sebelum tombol "Pasang" bisa bekerja. Memasang
(install) aplikasi ini dan pemberitahuan "Pembaruan tersedia" hanya bekerja
jika aplikasi dibuka dari alamat hosting HTTPS. Jika berkas dibuka langsung
lewat file:// (klik dua kali index.html) atau HTTP biasa, halaman tetap bisa
dipakai di browser, tetapi tombol "Pasang" tidak bisa memasang aplikasi
(tombol disembunyikan dan muncul pesan bahwa hosting HTTPS diperlukan) dan
pembaruan otomatis tidak berjalan.

Isi paket:
- index.html            : aplikasinya
- manifest.webmanifest  : identitas aplikasi (nama, ikon, warna, mode layar penuh)
- sw.js                 : service worker, membuat aplikasi tetap jalan tanpa internet
${iconLine}

Cara memasang di semua platform (Android, iPhone/iPad, Windows, macOS, Linux):
1. Unggah SEMUA berkas di folder ini ke hosting statis HTTPS gratis, misalnya
   GitHub Pages, Netlify Drop, Cloudflare Pages, atau Vercel.
2. Buka alamat HTTPS-nya di browser:
   - Android (Chrome/Edge): tunggu bilah "Pasang" di bawah halaman, atau menu tiga titik -> "Instal aplikasi" / "Tambahkan ke layar utama".
   - iPhone/iPad (Safari): tombol Bagikan -> "Tambahkan ke Layar Utama" (tombol "Pasang" di dalam halaman tidak muncul di iPhone/iPad).
   - Windows/Linux (Chrome/Edge): ikon instal di kanan bilah alamat -> "Instal".
   - macOS (Chrome/Edge/Safari): menu File/Berkas -> "Instal ke Dock" atau "Tambahkan ke Dock".
3. Setelah dipasang, aplikasi muncul dengan ikon sendiri, terbuka di jendela penuh,
   dan tetap berjalan tanpa internet.

Aplikasi ini juga tetap bisa dibuka langsung dari berkas .html tunggal di browser mana pun,
termasuk lewat file://, tetapi tanpa fitur pasang dan tanpa pembaruan otomatis.
`;
}

/** Periksa seluruh bagian PWA sebelum paket dibangun. Galat memblokir ekspor; peringatan tidak. */
function auditPwa(input: {
  html: string;
  i192: Uint8Array | null;
  i512: Uint8Array | null;
  svg: string;
  manifest: string;
  sw: string;
}): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const hasPng = Boolean(input.i192 && input.i512);

  if (!input.html.trim()) errors.push('HTML aplikasi kosong.');
  if (!input.svg.trim()) errors.push('Ikon SVG tidak dapat dibuat.');
  if (!hasPng) warnings.push('Ikon PNG tidak dapat dibuat; paket memakai ikon SVG saja.');

  try {
    const m = JSON.parse(input.manifest) as { name?: unknown; short_name?: unknown; start_url?: unknown; display?: unknown; icons?: unknown };
    if (!m.name || !m.short_name || !m.start_url || !m.display) {
      errors.push('Manifest tidak lengkap: butuh name, short_name, start_url, dan display.');
    }
    if (!Array.isArray(m.icons) || m.icons.length === 0) {
      errors.push('Manifest tidak memiliki ikon.');
    } else {
      const icons = m.icons as { src?: unknown }[];
      const needsPng = icons.some((icon) => typeof icon?.src === 'string' && icon.src.endsWith('.png'));
      if (needsPng && !hasPng) errors.push('Manifest merujuk ikon PNG yang tidak ada di paket.');
    }
  } catch {
    errors.push('Manifest PWA bukan JSON yang valid.');
  }

  if (!input.sw.trim()) {
    errors.push('Service worker kosong.');
  } else {
    if (!/addEventListener\(\s*['"]install['"]/.test(input.sw) || !/addEventListener\(\s*['"]fetch['"]/.test(input.sw)) {
      errors.push('Service worker tidak lengkap: butuh penanganan install dan fetch agar aplikasi bisa jalan offline.');
    }
    if (/\.\/icon-(192|512)\.png/.test(input.sw) && !hasPng) {
      errors.push('Service worker merujuk ikon PNG yang tidak ada di paket.');
    }
  }

  const external =
    /(src|href)\s*=\s*["'](https?:)?\/\//i.test(input.html) ||
    /url\(\s*["']?(https?:)?\/\//i.test(input.html) ||
    /@import\s+(url\()?\s*["'](https?:)?\/\//i.test(input.html);
  if (external) warnings.push('Aplikasi memuat sumber eksternal; mungkin tidak jalan offline.');
  if (!/<meta[^>]+name\s*=\s*["']viewport["']/i.test(input.html)) {
    warnings.push('Aplikasi tidak memiliki meta viewport; tampilan di layar HP bisa tidak pas.');
  }
  return { errors, warnings };
}

/** Bangun paket ZIP PWA siap unggah, beserta peringatan audit yang tidak memblokir. */
export async function buildPwaZip(input: { name: string; html: string }): Promise<{ bytes: Uint8Array; warnings: string[] }> {
  const name = input.name.trim() || 'Aplikasi';
  const [i192, i512] = await Promise.all([iconPng(name, 192), iconPng(name, 512)]);
  const includePng = Boolean(i192 && i512);
  const svg = iconSvg(name);
  const manifest = pwaManifest(name, includePng);
  // Sidik isi aplikasi (nama + HTML) masuk ke sw.js: publikasi ulang setelah aplikasi berubah
  // menghasilkan berkas service worker baru, sehingga browser menampilkan pemberitahuan "Pembaruan tersedia".
  const sw = pwaServiceWorker(name, includePng, buildVersion(`${name}\n${input.html}`));
  const { errors, warnings } = auditPwa({ html: input.html, i192, i512, svg, manifest, sw });
  if (errors.length) throw new Error(`Audit PWA gagal: ${errors.join(' ')}`);
  const entries: ZipEntry[] = [
    { path: 'index.html', data: text(injectPwaIntoHtml(input.html, name, includePng)) },
    { path: 'manifest.webmanifest', data: text(manifest) },
    { path: 'sw.js', data: text(sw) },
    { path: 'icon.svg', data: text(svg) },
    { path: 'README.txt', data: text(pwaReadme(name, includePng)) },
  ];
  if (i192 && i512) {
    entries.push({ path: 'icon-192.png', data: i192 }, { path: 'icon-512.png', data: i512 });
  }
  return { bytes: await buildZip(entries), warnings };
}

/** Unduh paket PWA yang sudah dibangun sebagai berkas .zip lewat peramban. Kembalikan peringatan audit. */
export async function downloadPwaZip(input: { name: string; html: string }): Promise<string[]> {
  const name = input.name.trim() || 'Aplikasi';
  const { bytes, warnings } = await buildPwaZip({ name, html: input.html });
  downloadFile(`${safeFileName(name, 'aplikasi')}-pwa.zip`, bytes, 'application/zip');
  return warnings;
}
