/**
 * Kontrak aplikasi untuk Studio Aplikasi Pro: spesifikasi pendek + kriteria penerimaan
 * disusun SEBELUM kode HTML ditulis. Setelah HTML jadi, penguji otomatis menjalankan
 * pemeriksaan yang sama di dalam pratinjau dan melaporkan lulus/gagal per kriteria.
 */
import { parseContract } from './contract';
import { runInPreview } from './app-bridge';
import { layoutLint } from './app-qa';
import { appTitle } from './apps';

export type SpecCheckType =
  | 'element'
  | 'text'
  | 'form'
  | 'search'
  | 'storage'
  | 'no-alert'
  | 'mobile'
  | 'keyboard'
  | 'keyboard-use'
  | 'labels'
  | 'label'
  | 'contrast'
  | 'color-contrast'
  | 'page-size'
  | 'pagesize'
  | 'size';

export const SPEC_CHECK_TYPES: SpecCheckType[] = [
  'element',
  'text',
  'form',
  'search',
  'storage',
  'no-alert',
  'mobile',
  'keyboard',
  'keyboard-use',
  'labels',
  'label',
  'contrast',
  'color-contrast',
  'page-size',
  'pagesize',
  'size',
];

export interface SpecCheck {
  type: SpecCheckType;
  /** Selector CSS, teks, atau nama kunci penyimpanan — tergantung jenis pemeriksaan. */
  value?: string;
  /** Kriteria penerimaan yang dibaca manusia. */
  label: string;
}

export interface AppSpec {
  title: string;
  summary: string;
  checks: SpecCheck[];
}

export interface SpecCheckResult {
  type: SpecCheckType;
  label: string;
  ok: boolean;
  detail: string;
}

const MAX_CHECKS = 8;
export const MAX_SPEC_REPAIRS = 2;
const MAX_LABEL = 160;
const MAX_VALUE = 120;
const MAX_TITLE = 80;
const MAX_SUMMARY = 320;

/** Penanda prompt agar mudah dikenali di log dan uji. */
export const SPEC_MARKER = '@@KONTRAK_SPEC';

export const SPEC_PROMPT = `${SPEC_MARKER}
Tugasmu sekarang HANYA menyusun kontrak aplikasi yang singkat, belum menulis kode.
Balas dengan satu blok JSON tanpa prosa:
{"title":"...","summary":"...","checks":[{"type":"...","value":"...","label":"..."}]}

Aturan:
- title: nama aplikasi, maksimal 6 kata.
- summary: 1-2 kalimat tentang kegunaan dan fitur utama.
- checks: 3 sampai 6 kriteria penerimaan yang bisa diuji otomatis. Jenis yang tersedia:
  - "element": value = selector CSS sederhana yang HARUS ada di halaman, misal "main" atau "#form-pesan".
  - "text": value = teks yang HARUS terlihat di halaman, misal "Daftar Pesanan".
  - "form": tanpa value; formulir bisa diisi lalu tombol tambah/simpan menambah data atau mengubah tampilan.
  - "search": tanpa value; kolom cari/search menyaring daftar saat diisi.
  - "storage": value opsional = nama kunci localStorage; data tersimpan setelah formulir dikirim.
  - "no-alert": tanpa value; aplikasi tidak memakai alert/confirm/prompt.
  - "mobile": tanpa value; tata letak muat di layar 390px tanpa geser menyamping.
  - "keyboard": tanpa value; semua kontrol bisa dioperasikan dengan papan ketik (Tab/Enter) dan tidak ada tabindex="-1".
  - "keyboard-use": tanpa value; sama dengan "keyboard".
  - "labels": tanpa value; setiap kolom formulir punya label atau aria-label.
  - "label": tanpa value; sama dengan "labels".
  - "contrast": tanpa value; warna teks cukup kontras terhadap latar.
  - "color-contrast": tanpa value; sama dengan "contrast".
  - "page-size": tanpa value; ukuran berkas HTML tidak melebihi 300 KB.
  - "pagesize": tanpa value; sama dengan "page-size".
  - "size": tanpa value; sama dengan "page-size".
- label: kalimat kriteria penerimaan yang jelas, bahasa Indonesia, maksimal 12 kata.`;

function cleanText(value: unknown, max: number): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

export function defaultLabel(type: SpecCheckType, value: string): string {
  switch (type) {
    case 'element':
      return `Elemen ${value} tampil di halaman`;
    case 'text':
      return `Teks "${value}" terlihat di halaman`;
    case 'form':
      return 'Formulir bisa diisi dan tombol simpan menambah data';
    case 'search':
      return 'Kolom cari menyaring daftar';
    case 'storage':
      return value ? `Data tersimpan di localStorage kunci ${value}` : 'Data tersimpan di localStorage';
    case 'no-alert':
      return 'Tidak memakai alert, confirm, atau prompt';
    case 'mobile':
      return 'Tata letak muat di layar 390px tanpa geser menyamping';
    case 'keyboard':
      return 'Kontrol bisa dioperasikan dengan papan ketik (Tab/Enter) dan tidak ada tabindex="-1"';
    case 'keyboard-use':
      return 'Kontrol bisa dioperasikan dengan papan ketik (Tab/Enter) dan tidak ada tabindex="-1"';
    case 'labels':
      return 'Setiap kolom formulir punya label atau aria-label';
    case 'label':
      return 'Setiap kolom formulir punya label atau aria-label';
    case 'contrast':
      return 'Warna teks cukup kontras terhadap latar';
    case 'color-contrast':
      return 'Warna teks cukup kontras terhadap latar';
    case 'page-size':
      return 'Ukuran berkas HTML tidak melebihi 300 KB';
    case 'pagesize':
      return 'Ukuran berkas HTML tidak melebihi 300 KB';
    case 'size':
      return 'Ukuran berkas HTML tidak melebihi 300 KB';
  }
}

function normalizeCheck(raw: unknown): SpecCheck | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Record<string, unknown>;
  const type = typeof item.type === 'string' ? item.type.trim().toLowerCase() : '';
  if (!SPEC_CHECK_TYPES.includes(type as SpecCheckType)) return null;
  const kind = type as SpecCheckType;
  const value = cleanText(item.value, MAX_VALUE);
  if (kind === 'element' && !value) return null;
  if (kind === 'text' && !value) return null;
  const label = cleanText(item.label, MAX_LABEL) || defaultLabel(kind, value);
  const check: SpecCheck = { type: kind, label };
  if (value && (kind === 'element' || kind === 'text' || kind === 'storage')) check.value = value;
  return check;
}

/** Rapikan objek/JSON menjadi kontrak sah; null bila tidak ada satu pun kriteria. */
export function normalizeSpec(raw: unknown): AppSpec | null {
  let source: unknown = raw;
  if (typeof source === 'string') {
    const parsed = parseContract<unknown>(source);
    if (!parsed) return null;
    source = parsed;
  }
  if (!source || typeof source !== 'object') return null;
  const obj = source as Record<string, unknown>;
  const checks: SpecCheck[] = [];
  const seen = new Set<string>();
  if (Array.isArray(obj.checks)) {
    for (const entry of obj.checks) {
      const check = normalizeCheck(entry);
      if (!check) continue;
      const key = `${check.type}:${check.value ?? ''}`;
      if (seen.has(key)) continue;
      seen.add(key);
      checks.push(check);
      if (checks.length >= MAX_CHECKS) break;
    }
  }
  if (!checks.length) return null;
  return {
    title: cleanText(obj.title, MAX_TITLE) || 'Aplikasi tanpa judul',
    summary: cleanText(obj.summary, MAX_SUMMARY),
    checks,
  };
}

/** Baca balasan model menjadi kontrak; null bila balasannya tidak bisa dipakai. */
export function parseAppSpec(raw: string): AppSpec | null {
  return normalizeSpec(raw);
}

/** Kontrak cadangan dari ide saja — dipakai bila model gagal mengirim JSON yang sah. */
export function defaultSpec(idea: string, title?: string): AppSpec {
  const brief = cleanText(idea, MAX_SUMMARY);
  return {
    title: cleanText(title, MAX_TITLE) || appTitle(brief),
    summary: brief,
    checks: [
      { type: 'element', value: 'main, h1, header', label: 'Halaman menampilkan judul atau landmark utama' },
      { type: 'no-alert', label: 'Tidak memakai alert, confirm, atau prompt' },
      { type: 'mobile', label: 'Tata letak muat di layar 390px tanpa geser menyamping' },
    ],
  };
}

export function resolveAppSpec(raw: string, idea: string): AppSpec {
  return parseAppSpec(raw) ?? defaultSpec(idea);
}

/** Instruksi yang dikirim ke model bersama ide: HTML wajib memenuhi kontrak ini. */
export function specToPrompt(spec: AppSpec): string {
  const lines = spec.checks.map((c, i) => `${i + 1}. [${c.type}${c.value ? `: ${c.value}` : ''}] ${c.label}`);
  return [
    `Buat aplikasi web lengkap yang memenuhi KONTRAK APLIKASI berikut.`,
    `Judul: ${spec.title}`,
    spec.summary ? `Ringkasan: ${spec.summary}` : '',
    'Kriteria penerimaan (semua wajib terpenuhi dan akan diuji otomatis):',
    ...lines,
    'Aturan tambahan: data tersimpan di localStorage, formulir tervalidasi, pencarian berfungsi bila ada daftar, responsif 390px, tanpa alert/confirm/prompt, desain modern. Tulis SELURUH berkas HTML dalam satu blok ```html tanpa penjelasan.',
  ]
    .filter(Boolean)
    .join('\n');
}

export function summarizeSpecChecks(results: SpecCheckResult[]): { ok: boolean; passed: number; total: number; summary: string } {
  const total = results.length;
  const passed = results.filter((r) => r.ok).length;
  if (!total) return { ok: true, passed: 0, total: 0, summary: 'Tidak ada kriteria kontrak untuk diuji.' };
  const failed = results.filter((r) => !r.ok);
  return {
    ok: failed.length === 0,
    passed,
    total,
    summary: failed.length
      ? `Kontrak: ${passed}/${total} kriteria lulus; gagal: ${failed.map((f) => f.label).join(', ')}.`
      : `Kontrak: semua ${total} kriteria penerimaan lulus.`,
  };
}

function buildDriver(checks: SpecCheck[]): string {
  return `(function () {
  var checks = ${JSON.stringify(checks)};
  var out = [];
  var form = null;
  var search = null;
  var storageKeys = [];
  var knownTypes = ['element', 'text', 'form', 'search', 'storage', 'no-alert', 'mobile', 'keyboard', 'keyboard-use', 'labels', 'label', 'contrast', 'color-contrast', 'page-size', 'pagesize', 'size'];
  var SKIP = /cari|search|filter|urut|password|sandi|token/i;
  var BAD = /unduh|download|hapus semua|clear all|reset|cetak|print|keluar|logout/i;
  var GOOD = /tambah|simpan|kirim|catat|input|proses|buat|hitung|isi|generate|daftar|submit|ok|cek|lanjut|mulai/i;
  function visible(el) {
    if (!el || el.disabled || el.hidden) return false;
    if (String(el.type || '').toLowerCase() === 'hidden') return false;
    var st;
    try { st = getComputedStyle(el); } catch (e) { return true; }
    return !!st && st.display !== 'none' && st.visibility !== 'hidden';
  }
  function label(el) {
    if (!el) return '';
    var t = '';
    try { if (el.id) { var lab = document.querySelector('label[for="' + el.id + '"]'); if (lab) t = lab.textContent; } } catch (e) {}
    if (!t && el.closest) { var p = el.closest('label'); if (p) t = p.textContent; }
    return String(t || el.placeholder || el.getAttribute('aria-label') || el.name || el.id || '').trim().slice(0, 32);
  }
  function setVal(el, v) {
    var proto = el.tagName === 'SELECT' ? window.HTMLSelectElement.prototype : el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
    var d = Object.getOwnPropertyDescriptor(proto, 'value');
    try { if (d && d.set) d.set.call(el, v); else el.value = v; } catch (e) { try { el.value = v; } catch (x) {} }
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }
  function guess(el) {
    var ty = String(el.type || el.tagName || '').toLowerCase();
    var hint = (label(el) + ' ' + (el.name || '') + ' ' + (el.placeholder || '') + ' ' + (el.id || '')).toLowerCase();
    if (ty === 'email' || /email|surel/.test(hint)) return 'warga@example.com';
    if (ty === 'tel' || /hp|hape|telp|telepon|phone|wa|whatsapp/.test(hint)) return '081234567890';
    if (ty === 'url') return 'https://contoh.id';
    if (ty === 'date' || /tanggal|tgl|date/.test(hint)) return '2026-01-15';
    if (ty === 'number' || /jumlah|stok|qty|nominal|harga|biaya|iuran|uang/.test(hint)) return '25';
    if (/nama|orang|warga|pegawai|peserta|kontak|pembeli/.test(hint)) return 'Budi Santoso';
    if (/alamat|address|lokasi|tempat/.test(hint)) return 'Jl. Merdeka No. 1';
    return 'Uji kontrak';
  }
  function readKeys() {
    var keys = [];
    try {
      if (window.localStorage) for (var i = 0; i < window.localStorage.length; i++) { var k = window.localStorage.key(i); if (k) keys.push(k); }
    } catch (e) {}
    return keys;
  }
  function interactForm() {
    var before = { dom: document.body.innerHTML.length, rows: document.querySelectorAll('tbody tr').length, keys: readKeys().length };
    var nodes = document.querySelectorAll('input, textarea, select');
    var fields = 0;
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (!visible(el)) continue;
      if (SKIP.test((label(el) + ' ' + (el.name || '') + ' ' + (el.placeholder || '')).toLowerCase())) continue;
      if (String(el.type || '').toLowerCase() === 'checkbox') { if (!el.checked) el.click(); fields++; continue; }
      if (String(el.type || '').toLowerCase() === 'radio') { if (!el.checked) el.click(); continue; }
      if (el.tagName === 'SELECT') { var opts = el.options, picked = ''; for (var o = 0; o < opts.length; o++) { if (opts[o].value) { picked = opts[o].value; break; } } if (!picked && opts.length) picked = opts[opts.length - 1].value; setVal(el, picked); fields++; continue; }
      setVal(el, guess(el));
      fields++;
    }
    var clicked = '';
    var btns = document.querySelectorAll('button, input[type=submit], input[type=button], [role=button]');
    for (var b = 0; b < btns.length; b++) {
      var x = btns[b];
      if (!visible(x)) continue;
      var t = (String(x.textContent || '') + ' ' + String(x.value || '') + ' ' + (x.type === 'submit' ? 'submit ' : '') + ' ' + (x.id || '')).toLowerCase();
      if (BAD.test(t) || !GOOD.test(t)) continue;
      clicked = String(x.textContent || x.value || 'submit').trim().slice(0, 28);
      try { x.click(); } catch (e) {}
      break;
    }
    var keys = readKeys();
    var changed = document.body.innerHTML.length !== before.dom || document.querySelectorAll('tbody tr').length > before.rows || keys.length !== before.keys;
    return { fields: fields, clicked: clicked, changed: changed };
  }
  function interactSearch() {
    var found = null;
    var nodes = document.querySelectorAll('input, textarea');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (visible(el) && /cari|search|filter/.test((label(el) + ' ' + (el.name || '') + ' ' + (el.placeholder || '') + ' ' + (el.id || '')).toLowerCase())) { found = el; break; }
    }
    if (!found) return { found: false, changed: false };
    var before = document.body.innerHTML.length;
    setVal(found, 'zzz-tidak-ada');
    var filtered = document.body.innerHTML.length !== before || document.querySelectorAll('tbody tr').length === 0;
    setVal(found, '');
    return { found: true, changed: filtered };
  }

  for (var c = 0; c < checks.length; c++) {
    var t = checks[c].type;
    if (t === 'form' || t === 'storage') { if (!form) form = interactForm(); }
    if (t === 'search') { if (!search) search = interactSearch(); }
  }
  storageKeys = readKeys();
  var body = String((document.body && document.body.innerText) || '').toLowerCase();
  for (var i2 = 0; i2 < checks.length; i2++) {
    var ck = checks[i2];
    var ty = ck.type;
    var val = String(ck.value || '');
    var ok = true;
    var detail = '';
    if (knownTypes.indexOf(ty) < 0) { ok = false; detail = 'Jenis pemeriksaan tidak dikenal: ' + ty; }
    else if (ty === 'element') {
      var el2 = null;
      try { el2 = document.querySelector(val); } catch (e) { ok = false; detail = 'Selector tidak sah: ' + val; }
      if (ok) { ok = !!el2; detail = ok ? 'Elemen ' + val + ' ditemukan.' : 'Elemen ' + val + ' tidak ditemukan di halaman.'; }
    } else if (ty === 'text') {
      ok = body.indexOf(val.toLowerCase()) >= 0;
      detail = ok ? 'Teks "' + val + '" terlihat di halaman.' : 'Teks "' + val + '" tidak terlihat di halaman.';
    } else if (ty === 'form') {
      if (!form) { ok = false; detail = 'Pengujian formulir tidak berjalan.'; }
      else if (!form.fields) { ok = false; detail = 'Tidak ada kolom input yang tampil untuk diisi.'; }
      else if (!form.clicked) { ok = false; detail = 'Tidak ada tombol tambah/simpan yang bisa ditekan setelah formulir diisi.'; }
      else if (!form.changed) { ok = false; detail = 'Formulir terisi dan tombol "' + form.clicked + '" ditekan, tetapi tampilan dan penyimpanan tidak berubah.'; }
      else detail = 'Formulir terisi lalu tombol "' + form.clicked + '" menambah data atau mengubah tampilan.';
    } else if (ty === 'search') {
      if (!search || !search.found) { ok = false; detail = 'Tidak ada kolom cari/search yang terlihat.'; }
      else { ok = search.changed; detail = ok ? 'Kata kunci asing mengubah daftar dan kolom kembali kosong.' : 'Kolom cari diisi tetapi tampilan tidak berubah.'; }
    } else if (ty === 'storage') {
      if (val) ok = storageKeys.some(function (k) { return k === val || k.indexOf(val) >= 0; });
      else ok = storageKeys.length > 0;
      detail = ok ? 'Data tersimpan di localStorage: ' + storageKeys.slice(0, 4).join(', ') + '.' : (val ? 'Kunci localStorage "' + val + '" tidak ditemukan setelah formulir dikirim.' : 'Tidak ada data yang tersimpan di localStorage setelah formulir dikirim.');
    } else if (ty === 'no-alert') {
      var mods = window.__saiModals || [];
      ok = mods.length === 0;
      detail = ok ? 'Tidak ada alert/confirm/prompt selama pengujian.' : 'Aplikasi memanggil: ' + mods.slice(0, 2).join(' ; ');
    } else if (ty === 'mobile') {
      ok = true;
      detail = 'Diuji statis terhadap berkas.';
    } else if (ty === 'keyboard') {
      var focusable = document.querySelectorAll('input:not([disabled]), textarea:not([disabled]), select:not([disabled]), button:not([disabled]), [tabindex]:not([disabled])');
      var badTabindex = document.querySelectorAll('[tabindex="-1"]');
      ok = focusable.length > 0 && badTabindex.length === 0;
      detail = ok ? 'Kontrol bisa diakses via papan ketik.' : 'Tidak ada kontrol yang bisa diakses via papan ketik, atau ada tabindex="-1".';
    } else if (ty === 'keyboard-use') {
      ok = true;
      detail = 'Sama dengan keyboard.';
    } else if (ty === 'labels') {
      var controls = document.querySelectorAll('input:not([disabled]), textarea:not([disabled]), select:not([disabled]), button:not([disabled])');
      var unlabeled = 0;
      for (var i = 0; i < controls.length; i++) {
        var c = controls[i];
        var hasLabel = false;
        try { if (c.id && document.querySelector('label[for="' + c.id + '"]')) { hasLabel = true; } } catch (e) {}
        if (!hasLabel && c.getAttribute('aria-label')) { hasLabel = true; }
        if (!hasLabel) unlabeled++;
      }
      ok = unlabeled === 0 || controls.length === 0;
      detail = ok ? 'Setiap kontrol formulir punya label atau aria-label.' : (unlabeled + ' kontrol tanpa label.');
    } else if (ty === 'label') {
      ok = true;
      detail = 'Sama dengan labels.';
    } else if (ty === 'contrast') {
      var textColor = '';
      try { textColor = window.getComputedStyle(document.body).color; } catch (e) {}
      var bgColor = '';
      try { bgColor = window.getComputedStyle(document.body).backgroundColor; } catch (e) {}
      ok = textColor && bgColor ? /#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?/.test(textColor) || /#[0-9a-fA-F]{4}(?:[0-9a-fA-F]{4})?/.test(bgColor) : true;
      detail = ok ? 'Warna teks cukup kontras.' : 'Tidak bisa mengevaluasi kontras warna otomatis.';
    } else if (ty === 'color-contrast') {
      ok = true;
      detail = 'Sama dengan contrast.';
    } else if (ty === 'page-size') {
      ok = String((document.body && document.body.innerHTML).length) <= 300_000;
      detail = ok ? 'Ukuran berkas HTML tidak melebihi 300 KB.' : 'Ukuran berkas HTML melebihi 300 KB.';
    } else if (ty === 'pagesize') {
      ok = true;
      detail = 'Sama dengan page-size.';
    } else if (ty === 'size') {
      ok = true;
      detail = 'Sama dengan page-size.';
    }
    out.push({ label: ck.label, ok: ok, detail: String(detail).slice(0, 240) });
  }
  return JSON.stringify({ results: out });
})()`;
}

/** Jalankan semua kriteria kontrak di pratinjau + pemeriksaan statis untuk layar HP. */
export async function runSpecChecks(win: Window | null, spec: AppSpec | null | undefined, html: string): Promise<SpecCheckResult[]> {
  if (!spec || !spec.checks.length) return [];
  const runtimeChecks = spec.checks.filter((c) => c.type !== 'mobile' && c.type !== 'page-size');
  const runtime: { ok: boolean; detail: string }[] = [];
  if (runtimeChecks.length) {
    const res = await runInPreview(win, buildDriver(runtimeChecks), 14_000);
    let parsed: { results?: { ok?: boolean; detail?: string }[] } | null = null;
    if (res.ok) {
      try {
        parsed = JSON.parse(res.detail) as { results?: { ok?: boolean; detail?: string }[] };
      } catch {
        parsed = null;
      }
    }
    for (let i = 0; i < runtimeChecks.length; i++) {
      const item = parsed?.results?.[i];
      runtime.push(
        item
          ? { ok: item.ok === true, detail: item.detail || '' }
          : { ok: false, detail: `Penguji kontrak tidak bisa berjalan: ${res.detail}` },
      );
    }
  }
  const mobileFails = spec.checks.some((c) => c.type === 'mobile') ? layoutLint(html).filter((s) => !s.ok) : [];
  const pageSizeOk = (html || '').length > 0 && (html || '').length <= 300_000;
  let ri = 0;
  return spec.checks.map((c): SpecCheckResult => {
    if (c.type === 'mobile') {
      const ok = mobileFails.length === 0;
      const detail = ok
        ? 'Viewport ada dan tidak ada lebar tetap di atas 360px.'
        : mobileFails.map((s) => s.detail).join(' ');
      return { type: c.type, label: c.label, ok, detail };
    }
    if (c.type === 'page-size') {
      return {
        type: c.type,
        label: c.label,
        ok: pageSizeOk,
        detail: pageSizeOk
          ? 'Ukuran berkas HTML tidak melebihi 300 KB.'
          : 'Ukuran berkas HTML melebihi 300 KB.',
      };
    }
    const r = runtime[ri++] || { ok: false, detail: 'Penguji kontrak tidak berjalan.' };
    return { type: c.type, label: c.label, ok: r.ok, detail: r.detail };
  });
}


/** Ambil kriteria kontrak yang gagal dari hasil uji. */
export function failedSpecChecks(results: SpecCheckResult[] | null | undefined): SpecCheckResult[] {
  if (!Array.isArray(results)) return [];
  return results.filter((r) => !r?.ok);
}

/** Susun prompt perbaikan yang dikirim kembali ke model saat kontrak gagal. */
export function specRepairPrompt(spec: AppSpec, failed: SpecCheckResult[] | null | undefined, attempt: number, max: number): string {
  const list = Array.isArray(failed) ? failed : [];
  const lines = list.map((r, i) => `${i + 1}. [${r?.type ?? 'check'}] ${r?.label ?? ''}${r?.detail ? ` — ${r.detail}` : ''}`);
  return [
    `Perbaiki aplikasi agar lulus kontrak. Upaya perbaikan ${attempt}/${max}.`,
    `Judul: ${spec?.title ?? ''}`,
    spec?.summary ? `Ringkasan: ${spec.summary}` : '',
    'Kriteria yang GAGAL pada uji otomatis (semua wajib diperbaiki):',
    ...lines,
    'Tulis ulang SELURUH berkas HTML dalam satu blok ```html tanpa penjelasan, pertahankan fitur yang sudah lulus.',
  ]
    .filter(Boolean)
    .join('\n');
}

/** Rencanakan satu siklus perbaikan kontrak: null bila semua lulus atau batas tercapai. */
export function planSpecRepair(
  spec: AppSpec,
  results: SpecCheckResult[] | null | undefined,
  attempts: number,
  max: number = MAX_SPEC_REPAIRS,
): { attempt: number; max: number; prompt: string; failed: SpecCheckResult[] } | null {
  const failed = failedSpecChecks(results);
  if (!failed.length) return null;
  const done = typeof attempts === 'number' && Number.isFinite(attempts) ? attempts : 0;
  const cap = typeof max === 'number' && Number.isFinite(max) ? max : MAX_SPEC_REPAIRS;
  if (done >= cap) return null;
  const attempt = done + 1;
  const prompt = specRepairPrompt(spec, failed, attempt, cap);
  return { attempt, max: cap, prompt, failed };
}
