/**
 * Jembatan pratinjau: aplikasi hasil AI dijalankan di iframe bersandbox (tanpa asal sendiri),
 * sementara seluruh kemampuan aslinya — konsol, error runtime, dan penyimpanan — diteruskan
 * ke SuperAI lewat postMessage. Ini yang memungkinkan uji otomatis dan perbaikan mandiri.
 */
import type { AppSeed } from './apps';

export interface BridgeEventLog {
  t: 'log';
  level: string;
  text: string;
}
export interface BridgeEventError {
  t: 'error';
  text: string;
}
export interface BridgeEventStore {
  t: 'store';
  store: string;
  key: string;
  value: string | null;
}
export interface BridgeEventReady {
  t: 'ready';
}
export interface BridgeEventTest {
  t: 'test';
  id: number;
  ok: boolean;
  detail: string;
}
export type BridgeEvent = BridgeEventLog | BridgeEventError | BridgeEventStore | BridgeEventReady | BridgeEventTest;

const SEED_PLACEHOLDER_TOKEN = 'SEED_PLACEHOLDER';
const SEED_SESSION_PLACEHOLDER_TOKEN = 'SEED_SESSION_PLACEHOLDER';
const MODAL_PLACEHOLDER_TOKEN = 'MODAL_CAPTURE_PLACEHOLDER';

/** Skrip yang disuntikkan ke dalam dokumen pratinjau. Disimpan sebagai teks karena dieksekusi di iframe. */
const CLIENT = `(function () {
  var errs = [];
  window.__saiErrs = errs;
  function post(m) { try { parent.postMessage({ __sai: m }, '*'); } catch (e) {} }
  function txt(x) {
    if (typeof x === 'string') return x;
    if (x === undefined) return '';
    try { var s = JSON.stringify(x); return typeof s === 'string' ? s : String(x); } catch (e) { return String(x); }
  }
  ['log', 'info', 'warn', 'error'].forEach(function (lvl) {
    var orig = console[lvl];
    console[lvl] = function () {
      var a = Array.prototype.slice.call(arguments).map(txt).join(' ');
      post({ t: 'log', level: lvl, text: a.slice(0, 300) });
      if (lvl === 'error') errs.push(a.slice(0, 300));
      if (orig) orig.apply(console, arguments);
    };
  });
  window.addEventListener('error', function (e) {
    var m = (e && e.message ? e.message : 'Kesalahan skrip') + (e && e.lineno ? ' (baris ' + e.lineno + ')' : '');
    errs.push(m);
    post({ t: 'error', text: m.slice(0, 300) });
  });
  window.addEventListener('unhandledrejection', function (e) {
    var r = e && e.reason;
    var m = 'Janji ditolak: ' + ((r && r.message) || txt(r));
    errs.push(m.slice(0, 300));
    post({ t: 'error', text: m.slice(0, 300) });
  });
  function bind(name, seedRaw) {
    var data = {};
    try { data = JSON.parse(seedRaw) || {}; } catch (e) { data = {}; }
    var api = {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
      setItem: function (k, v) { data[k] = String(v); post({ t: 'store', store: name, key: k, value: data[k] }); },
      removeItem: function (k) { delete data[k]; post({ t: 'store', store: name, key: k, value: null }); },
      clear: function () { data = {}; post({ t: 'store', store: name, key: '*', value: null }); },
      key: function (i) { return Object.keys(data)[i] || null; }
    };
    Object.defineProperty(api, 'length', { get: function () { return Object.keys(data).length; } });
    try { Object.defineProperty(window, name, { value: api, configurable: true }); } catch (e) {}
  }
  bind('localStorage', SEED_PLACEHOLDER);
  bind('sessionStorage', SEED_SESSION_PLACEHOLDER);
  if (MODAL_CAPTURE_PLACEHOLDER) {
    var mods = [];
    window.__saiModals = mods;
    var tell = function (kind, m) {
      mods.push(kind + ': ' + String(m).slice(0, 160));
      post({ t: 'log', level: 'warn', text: kind + '() ditahan: ' + String(m).slice(0, 160) });
    };
    window.alert = function (m) { tell('alert', m); };
    window.confirm = function (m) { tell('confirm', m); return true; };
    window.prompt = function (m) { tell('prompt', m); return ''; };
    window.open = function (u) { tell('window.open', u); return null; };
    document.addEventListener('click', function (ev) {
      var el = ev.target;
      while (el && el !== document) {
        if (el.tagName === 'A' && el.hasAttribute && el.hasAttribute('download')) {
          ev.preventDefault();
          ev.stopPropagation();
          tell('unduhan diblokir', el.getAttribute('download') || 'berkas');
          return;
        }
        el = el.parentNode;
      }
    }, true);
  }
  window.addEventListener('message', function (ev) {
    var d = ev && ev.data;
    if (!d || typeof d.__saiRun !== 'string') return;
    var ok = true, out;
    try { out = new Function('return (' + d.__saiRun + ')')(); } catch (e) { ok = false; out = (e && e.message) || String(e); }
    // Laporan penguji berupa JSON panjang; memotongnya membuat hasil uji tidak terbaca
    // dan tanpa langkah yang diperiksa, "lewat" akan menjadi kesimpulan palsu.
    post({ t: 'test', id: d.__saiRunId, ok: ok, detail: txt(out).slice(0, 40000) });
  });
  function announce() { post({ t: 'ready' }); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', announce);
  else announce();
})();`;

function literal(value: unknown): string {
  // Di dalam <script>, "</" harus dipecah agar tidak menutup tag lebih awal.
  return JSON.stringify(JSON.stringify(value)).replace(/<\//g, '<\\/');
}

/** Dokumen siap-serve: peramban penyimpanan + penangkap error dipasang di awal <head>. */
export function makePreviewDoc(html: string, seed: AppSeed, captureModals = false): string {
  const client = CLIENT.replace(SEED_PLACEHOLDER_TOKEN, literal(seed.ls))
    .replace(SEED_SESSION_PLACEHOLDER_TOKEN, literal(seed.ss))
    .replace(MODAL_PLACEHOLDER_TOKEN, captureModals ? 'true' : 'false');
  const tag = `<script>${client}<\/script>`;
  if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, (h) => `${h}${tag}`);
  if (/<html[^>]*>/i.test(html)) return html.replace(/<html[^>]*>/i, (h) => `${h}<head>${tag}</head>`);
  return `${tag}${html}`;
}

export interface BridgeHandlers {
  onLog?: (entry: { level: string; text: string }) => void;
  onError?: (text: string) => void;
  onStore?: (e: { store: string; key: string; value: string | null }) => void;
  onReady?: () => void;
  onTest?: (r: { id: number; ok: boolean; detail: string }) => void;
}

/** Hanya menerima pesan dari frame pratinjau milik kita sendiri. */
export function openBridge(getWindow: () => Window | null, h: BridgeHandlers): () => void {
  const listener = (ev: MessageEvent) => {
    const frame = getWindow();
    if (!frame || ev.source !== frame) return;
    const data = ev.data as { __sai?: BridgeEvent } | null;
    const e = data && data.__sai;
    if (!e || typeof e !== 'object' || typeof e.t !== 'string') return;
    if (e.t === 'log') h.onLog?.({ level: e.level, text: e.text });
    else if (e.t === 'error') h.onError?.(e.text);
    else if (e.t === 'store') h.onStore?.({ store: e.store, key: e.key, value: e.value });
    else if (e.t === 'ready') h.onReady?.();
    else if (e.t === 'test') {
      deliverTest(e);
      h.onTest?.({ id: e.id, ok: e.ok, detail: e.detail });
    }
  };
  window.addEventListener('message', listener);
  return () => window.removeEventListener('message', listener);
}

let runId = 0;
const pending = new Map<number, (r: { ok: boolean; detail: string }) => void>();

/** Menjalankan skrip uji di dalam iframe dan menunggu laporannya. */
export function runInPreview(win: Window | null, source: string, timeoutMs = 8_000): Promise<{ ok: boolean; detail: string }> {
  return new Promise((resolve) => {
    if (!win) return resolve({ ok: false, detail: 'Pratinjau belum siap.' });
    const id = ++runId;
    let settled = false;
    const done = (r: { ok: boolean; detail: string }) => {
      if (settled) return;
      settled = true;
      pending.delete(id);
      clearTimeout(timer);
      resolve(r);
    };
    const timer = setTimeout(() => done({ ok: false, detail: 'Pratinjau tidak merespons (mungkin skripnya macet).' }), timeoutMs);
    pending.set(id, done);
    win.postMessage({ __saiRun: source, __saiRunId: id }, '*');
  });
}

export function deliverTest(event: { id: number; ok: boolean; detail: string }): boolean {
  const cb = pending.get(event.id);
  if (!cb) return false;
  cb({ ok: event.ok, detail: event.detail });
  return true;
}
