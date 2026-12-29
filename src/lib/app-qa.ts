import { runInPreview } from './app-bridge';

/**
 * Penguji otomatis: driver ini masuk ke dalam pratinjau, mengisi formulir dengan nilai yang
 * masuk akal, menekan tombol simpan, lalu membuktikan datanya benar-benar bertambah.
 * Pratinjau biasa hanya menampilkan aplikasi — di sini aplikasinya benar-benar dijalankan.
 */

export interface QaStep {
  name: string;
  ok: boolean;
  detail: string;
  kind: 'check' | 'info';
}

export interface QaReport {
  ok: boolean;
  steps: QaStep[];
  errors: string[];
  summary: string;
  ts: number;
}

const SKIP_FIELD = /cari|search|filter|urut|password|sandi|token/i;
const BAD_BUTTON = /unduh|download|hapus semua|clear all|reset|cetak|print|keluar|logout/i;
const GOOD_BUTTON = /tambah|simpan|kirim|catat|input|proses|buat|hitung|isi|generate|daftar|submit|ok|cek|lanjut|mulai|main|jawab|lompat/i;

const DRIVER = `(function () {
  var SKIP = /${SKIP_FIELD.source}/i;
  var BAD = /${BAD_BUTTON.source}/i;
  var GOOD = /${GOOD_BUTTON.source}/i;
  var steps = [];
  var live = window.__saiErrs || (window.__saiErrs = []);
  function add(name, ok, detail, kind) {
    steps.push({ name: name, ok: !!ok, detail: String(detail == null ? '' : detail).slice(0, 220), kind: kind || 'check' });
  }
  function label(el) {
    if (!el) return '';
    var t = '';
    try {
      if (el.id) { var lab = document.querySelector('label[for="' + el.id + '"]'); if (lab) t = lab.textContent; }
    } catch (e) {}
    if (!t && el.closest) { var p = el.closest('label'); if (p) t = p.textContent; }
    return String(t || el.placeholder || el.getAttribute('aria-label') || el.name || el.id || '').trim().slice(0, 32);
  }
  function visible(el) {
    if (!el || el.disabled || el.hidden) return false;
    if (String(el.type || '').toLowerCase() === 'hidden') return false;
    var st;
    try { st = getComputedStyle(el); } catch (e) { return true; }
    if (!st || st.display === 'none' || st.visibility === 'hidden') return false;
    return true;
  }
  function setVal(el, v) {
    var proto = el.tagName === 'SELECT' ? window.HTMLSelectElement.prototype : el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
    var d = Object.getOwnPropertyDescriptor(proto, 'value');
    try { if (d && d.set) d.set.call(el, v); else el.value = v; } catch (e) { try { el.value = v; } catch (x) {} }
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  var now = new Date();
  var iso = now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
  function guess(el) {
    var ty = String(el.type || el.tagName || '').toLowerCase();
    var hint = (label(el) + ' ' + (el.name || '') + ' ' + (el.placeholder || '') + ' ' + (el.id || '')).toLowerCase();
    if (ty === 'email' || /email|surel/.test(hint)) return 'warga@example.com';
    if (ty === 'tel' || /hp|hape|telp|telepon|phone|wa|whatsapp/.test(hint)) return '081234567890';
    if (ty === 'url') return 'https://contoh.id';
    if (ty === 'date' || /tanggal|tgl|date/.test(hint)) return iso;
    if (ty === 'month') return iso.slice(0, 7);
    if (ty === 'time') return '09:30';
    if (ty === 'number' || /jumlah|kuoti|kuota|stok|qty|nominal|biaya|iuran|uang|usia|nilai/.test(hint)) return '25';
    if (/nama|orang|warga|pegawai|peserta|kontak|pelapor/.test(hint)) return 'Budi Santoso';
    if (/alamat|address|lokasi|tempat/.test(hint)) return 'Jl. Merdeka No. 1';
    if (/pekerjaan|jabatan|profesi|tujuan|keperluan|kategori|jenis|kegiatan|status|bagian|departemen/.test(hint)) return 'Kepentingan umum';
    if (/catatan|keterangan|uraian|deskripsi|detail|alasan|pesan|isi/.test(hint)) return 'Catatan dari uji otomatis.';
    return 'Uji otomatis';
  }
  function footprint() {
    var tr = document.querySelectorAll('tbody tr');
    if (tr.length) return { n: tr.length, where: 'baris tabel' };
    var FORM = /^(INPUT|SELECT|TEXTAREA|BUTTON|LABEL|SCRIPT|STYLE|NOSCRIPT)$/;
    var HINT = /(list|table|row|item|card|grid|data|riwayat|kunjung|hasil|inventaris|absen|laporan|pesan|chat|bubble|gelembung|thread|channel)/i;
    function count(c) {
      var kids = c.children;
      if (kids.length < 2) return 0;
      var want = kids[0].tagName;
      if (FORM.test(want)) return 0;
      var same = 0, txt = 0;
      for (var j = 0; j < kids.length; j++) {
        var kid = kids[j];
        if (kid.tagName !== want) continue;
        same++;
        if (kid.textContent && kid.textContent.trim()) txt++;
      }
      return same >= 2 && txt * 2 >= same ? same : 0;
    }
    var best = 0, tag = '';
    var hinted = document.querySelectorAll('[id],[class]');
    for (var h = 0; h < hinted.length; h++) {
      var hc = hinted[h];
      if (!HINT.test(hc.id + ' ' + hc.className)) continue;
      var hn = count(hc);
      if (hn > best) { best = hn; tag = hc.children[0].tagName.toLowerCase(); }
    }
    if (best >= 2) return { n: best, where: 'daftar <' + tag + '>' };
    var all = document.querySelectorAll('body *');
    for (var i = 0; i < all.length; i++) {
      if (all[i].tagName === 'FORM') continue;
      var n = count(all[i]);
      if (n > best) { best = n; tag = all[i].children[0].tagName.toLowerCase(); }
    }
    return best >= 2 ? { n: best, where: 'daftar <' + tag + '>' } : { n: 0, where: '' };
  }
  var before = footprint();
  var htmlBefore = document.body.innerHTML.length;

  var fields = [];
  var nodes = document.querySelectorAll('input, textarea, select');
  for (var k = 0; k < nodes.length; k++) {
    var el = nodes[k];
    if (!visible(el)) continue;
    if (SKIP.test((label(el) + ' ' + (el.name || '') + ' ' + (el.placeholder || '')).toLowerCase())) continue;
    fields.push(el);
  }
  var filled = [];
  for (var f = 0; f < fields.length; f++) {
    var fe = fields[f];
    var ty = String(fe.type || '').toLowerCase();
    if (ty === 'checkbox') { if (!fe.checked) fe.click(); filled.push(label(fe) || 'kotak centang'); continue; }
    if (ty === 'radio') { if (!fe.checked) fe.click(); continue; }
    if (fe.tagName === 'SELECT') {
      var opts = fe.options, picked = '';
      for (var o = 0; o < opts.length; o++) { if (opts[o].value) { picked = opts[o].value; break; } }
      if (!picked && opts.length) picked = opts[opts.length - 1].value;
      setVal(fe, picked);
      filled.push(label(fe) || 'pilhan');
      continue;
    }
    setVal(fe, guess(fe));
    filled.push(label(fe) || 'kolom');
  }
  if (fields.length) add('Mengisi formulir', true, 'Terisi ' + fields.length + ' kolom: ' + filled.slice(0, 6).join(', '), 'info');
  else add('Formulir', true, 'Tidak ada kolom input yang tampil — aplikasi hanya menampilkan data.', 'info');

  function findButton() {
    var btns = document.querySelectorAll('button, input[type=submit], input[type=button], [role=button]');
    for (var b = 0; b < btns.length; b++) {
      var x = btns[b];
      if (!visible(x)) continue;
      var t = (String(x.textContent || '') + ' ' + String(x.value || '') + ' ' + (x.type === 'submit' ? 'submit ' : '') + ' ' + (x.id || '') + ' ' + (x.name || '')).toLowerCase();
      if (BAD.test(t)) continue;
      if (GOOD.test(t)) return x;
    }
    return null;
  }
  var target = fields.length ? findButton() : null;
  if (fields.length && !target) {
    add('Menekan tombol simpan', false, 'Kolom sudah diisi tapi tidak ada tombol Tambah/Simpan yang bisa ditekan. Semua tombol: ' +
      Array.prototype.slice.call(document.querySelectorAll('button')).map(function (x) { return String(x.textContent || x.value || '').trim(); }).filter(Boolean).slice(0, 8).join(' | '));
  } else if (target) {
    target.click();
    add('Menekan tombol simpan', true, 'Menekan "' + String(target.textContent || target.value || 'submit').trim().slice(0, 24) + '"', 'info');
  }
  if (!before.where && !fields.length) add('Daftar data', true, 'Tidak ada daftar berulang yang bisa dibandingkan.', 'info');
  else if (!before.where && fields.length) {
    add('Tampilan berubah', document.body.innerHTML.length !== htmlBefore, 'Hasil dikirim tetapi DOM tidak berubah sama sekali.', 'check');
  } else {
    var after = footprint();
    if (after.where === before.where) {
      add('Data bertambah', after.n > before.n, after.n > before.n
        ? before.where + ' naik dari ' + before.n + ' menjadi ' + after.n + '.'
        : 'Jumlah ' + before.where + ' tetap ' + before.n + ' setelah tombol simpan ditekan — data kemungkinan tidak tersimpan.');
    } else add('Data bertambah', true, 'Struktur daftar berubah (' + (before.where || 'kosong') + ' -> ' + after.where + ').', 'info');
  }
  try {
    if (window.localStorage && window.localStorage.length) {
      var keys = [];
      for (var q = 0; q < window.localStorage.length; q++) keys.push(window.localStorage.key(q));
      add('Penyimpanan otomatis', true, 'Aplikasi menyimpan ' + keys.length + ' kunci: ' + keys.slice(0, 5).join(', '), 'info');
    }
  } catch (e) {}
  var search = null;
  var snodes = document.querySelectorAll('input, textarea');
  for (var s2 = 0; s2 < snodes.length; s2++) {
    var se = snodes[s2];
    if (visible(se) && /cari|search|filter/.test((label(se) + ' ' + (se.name || '') + ' ' + (se.placeholder || '')).toLowerCase())) { search = se; break; }
  }
  if (search) {
    var errsBefore = live.length;
    // Pencarian boleh menyaring tabel ATAU daftar kartu; DOM yang sama sekali tidak berubah
    // berarti kolom cari tidak terhubung ke apa pun.
    var snap = function () {
      return { rows: document.querySelectorAll('tbody tr').length, list: footprint().n, dom: document.body.innerHTML.length };
    };
    var b1 = snap();
    setVal(search, 'zzz-tidak-ada');
    var b2 = snap();
    setVal(search, '');
    var b3 = snap();
    var noError = live.length === errsBefore;
    var filtered = b2.dom !== b1.dom || b2.rows < b1.rows || b2.list < b1.list;
    var restored = b3.dom === b1.dom || b3.rows >= b1.rows || b3.list >= b1.list;
    var nothing = !b1.rows && !b1.list;
    var byRows = b2.rows < b1.rows;
    var total = byRows ? b1.rows : b1.list;
    var left = byRows ? b2.rows : b2.list;
    if (!byRows && b2.list >= b1.list) { total = Math.max(b1.rows, b1.list); left = Math.max(b2.rows, b2.list); }
    add('Fitur cari', noError && (filtered || nothing) && restored,
      filtered
        ? (byRows || b2.list < b1.list
            ? 'Kata kunci asing menyisakan ' + left + ' dari ' + total + ' item'
            : 'Kata kunci asing mengubah tampilan (daftar utama tetap ' + total + ' item — yang tersaring daftar lain)') +
          (restored ? ', dan daftar kembali utuh saat kolom dikosongkan.' : ', TETAPI tidak kembali setelah kolom dikosongkan.')
        : (nothing
          ? 'Kolom cari ada; belum ada data untuk disaring tetapi pencarian tidak memicu error.'
          : 'Tampilan tidak berubah sama sekali saat kolom cari diisi kata kunci asing — pencarian kemungkinan tidak menyaring apa pun.'));
  }
  var mods = window.__saiModals || [];
  if (mods.length) add('Dialog saat pengujian', false, 'Aplikasi memanggil ' + mods.slice(0, 3).join(' ; ') + ' — biasanya validasinya menolak nilai uji atau alurnya macet.');
  add('Tidak ada error runtime', live.length === 0, live.length ? live.slice(0, 6).join(' ; ') : 'Konsol bersih selama pengujian.');

  // —— Skenario tambahan: rendered content, aksesibilitas, ketahanan klik, penyimpanan ——
  var bodyText = String((document.body && document.body.innerText) || '').replace(/\s+/g, ' ').trim();
  add('Konten terlihat', bodyText.length > 8, bodyText.length ? ('Teks terlihat ~' + bodyText.length + ' karakter') : 'Body kosong — aplikasi mungkin gagal render.', 'check');

  var hasMain = !!document.querySelector('main, [role="main"], #app, #root, .app, .container');
  var hasHeading = !!document.querySelector('h1, h2, header');
  add('Struktur halaman', hasMain || hasHeading, hasHeading ? 'Ada heading/header' : (hasMain ? 'Ada landmark main/app' : 'Tidak ketemu heading atau landmark — sulit dinavigasi.'), 'info');

  var primaries = document.querySelectorAll('button, [type="submit"], input[type="submit"]');
  var enabled = 0, disabled = 0;
  for (var pi = 0; pi < primaries.length; pi++) {
    var pb = primaries[pi];
    if (!visible(pb)) continue;
    if (pb.disabled) disabled++; else enabled++;
  }
  add('Tombol interaktif', enabled > 0 || primaries.length === 0,
    enabled ? (enabled + ' tombol aktif') : (disabled ? 'Semua tombol disabled — alur mungkin macet' : 'Tidak ada tombol terlihat'), 'check');

  var beforeErr = live.length;
  var goodBtn = null;
  for (var gi = 0; gi < primaries.length; gi++) {
    var gb = primaries[gi];
    if (!visible(gb) || gb.disabled) continue;
    var gt = String(gb.textContent || gb.value || '').toLowerCase();
    if (BAD.test(gt)) continue;
    if (GOOD.test(gt)) { goodBtn = gb; break; }
  }
  if (goodBtn) {
    try { goodBtn.click(); goodBtn.click(); } catch (e) {}
    var afterErr = live.length;
    add('Tahan double-click', afterErr <= beforeErr + 1,
      afterErr > beforeErr + 1 ? 'Double-click memicu error tambahan di konsol' : 'Double-click tidak meledakkan konsol', 'check');
  }

  var storeNote = 'localStorage asli bisa dipakai';
  try {
    window.localStorage.setItem('__sai_probe', '1');
    window.localStorage.removeItem('__sai_probe');
  } catch (e) {
    storeNote = 'localStorage diblokir sandbox — aplikasi wajib memakai penyimpanan internal halaman (variabel + render ulang) agar tetap jalan.';
  }
  add('Penyimpanan', true, storeNote, 'info');

  return JSON.stringify({ steps: steps, errors: live.slice(0, 6) });
})()`;

/**
 * Audit layar HP. Dijalankan di bingkai uji kedua yang sejak awal 390x844, jadi media query
 * aplikasi benar-benar ditata ulang seperti di ponsel. Yang dicari: halaman bergeser menyamping,
 * kontrol tertutup elemen lain (tidak bisa diklik), tombol terlalu kecil untuk jari, huruf kecil.
 */
const MOBILE_DRIVER = `(function () {
  var W = window.innerWidth, H = window.innerHeight;
  var steps = [];
  var live = window.__saiErrs || (window.__saiErrs = []);
  function add(name, ok, detail, kind) {
    steps.push({ name: name, ok: !!ok, detail: String(detail == null ? '' : detail).slice(0, 240), kind: kind || 'check' });
  }
  function visible(el) {
    if (!el || el.hidden || el.disabled) return false;
    var st;
    try { st = getComputedStyle(el); } catch (e) { return false; }
    if (!st || st.display === 'none' || st.visibility === 'hidden' || String(st.opacity) === '0') return false;
    return true;
  }
  function name(el) {
    var t = String(el.tagName).toLowerCase();
    var id = el.id ? '#' + el.id : '';
    var cls = (el.className && typeof el.className === 'string')
      ? '.' + el.className.trim().split(/\\s+/).slice(0, 2).join('.')
      : '';
    return (t + id + cls).slice(0, 42);
  }
  var wide = document.documentElement.scrollWidth - W;
  if (wide > 4) {
    var culprits = [];
    var all = document.querySelectorAll('body *');
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      if (!visible(el)) continue;
      var r = el.getBoundingClientRect();
      if (r.right > W + 4 && r.width > 24) culprits.push(name(el) + ' +' + Math.round(r.right - W) + 'px');
    }
    add('Layout layar HP', false, 'Kanvas ' + W + 'px tetapi isi ' + document.documentElement.scrollWidth + 'px (lebih ' + wide +
      'px), jadi halaman bisa digeser menyamping. Paling melebar: ' +
      (culprits.length ? culprits.slice(0, 3).join(', ') : 'tidak ketahuan elemennya') + '.');
  } else add('Layout layar HP', true, 'Isi ' + document.documentElement.scrollWidth + 'px muat di kanvas ' + W + 'px.', 'info');

  var blocked = [];
  var small = [];
  var nodes = document.querySelectorAll('button, a, input, select, textarea');
  for (var n = 0; n < nodes.length; n++) {
    var c = nodes[n];
    if (!visible(c)) continue;
    var cr = c.getBoundingClientRect();
    if (cr.width < 2 || cr.height < 2) continue;
    var cx = Math.min(Math.max(cr.left + cr.width / 2, 1), Math.max(W - 1, 1));
    var cy = cr.top + cr.height / 2;
    if (cx > W - 2) { blocked.push(name(c) + ' berada di luar layar'); continue; }
    if (cy < 1 || cy > H - 1) continue;
    var top;
    try { top = document.elementFromPoint(cx, cy); } catch (e) { top = null; }
    if (top && top !== c && !c.contains(top) && !top.contains(c)) blocked.push(name(c) + ' tertutup ' + name(top));
    if (cr.height < 30 || cr.width < 30) small.push(name(c) + ' ' + Math.round(cr.width) + 'x' + Math.round(cr.height));
  }
  add('Kontrol bisa disentuh', blocked.length === 0,
    blocked.length ? 'Tidak bisa diklik di layar HP: ' + blocked.slice(0, 4).join('; ') : 'Semua tombol dan kolom menerima sentuhan di titik tengahnya.');
  if (small.length) add('Ukuran area sentuh', true, small.length + ' kontrol lebih kecil dari 30px: ' + small.slice(0, 4).join(', '), 'info');

  var tiny = 0, sample = '';
  var tnodes = document.querySelectorAll('body *');
  for (var t = 0; t < tnodes.length; t++) {
    var te = tnodes[t];
    if (!visible(te)) continue;
    if (!te.textContent || !te.textContent.trim()) continue;
    var fs = parseFloat(getComputedStyle(te).fontSize);
    if (fs > 0 && fs < 11) { tiny++; if (!sample) sample = name(te); }
  }
  if (tiny) add('Ukuran huruf', true, tiny + ' elemen memakai huruf < 11px (contoh ' + sample + ') — kecil tapi masih terbaca.', 'info');
  return JSON.stringify({ steps: steps, errors: live.slice(0, 6), tight: !W || !H });
})()`;

/**
 * `<meta name="viewport">` tidak bisa dideteksi dari geometri: tanpa meta itu browser HP tetap
 * menata halaman pada kanvas 980px lalu mengecilkan seluruhnya, jadi tulisannya tak terbaca.
 */
export function viewportCheck(html: string): QaStep[] {
  if (/viewport/i.test(html)) return [];
  return [
    {
      name: 'Meta viewport',
      ok: false,
      detail: 'Berkas tidak punya <meta name="viewport" content="width=device-width,initial-scale=1">, jadi di browser HP seluruh halaman diperkecil seperti poster.',
      kind: 'check',
    },
  ];
}

/**
 * Bila bingkai uji tidak mendapat viewport sama sekali (lingkungan otomatis), geometri tidak
 * berarti — periksa berkasnya secara statis dan tangkap dua kebiasaan model yang merusak tampilan HP.
 */
export function layoutLint(html: string): QaStep[] {
  const out = viewportCheck(html);
  const re = /(?:^|[^-\w])((?:min-)?width)\s*:\s*(\d{3,4})\s*px/gim;
  let m: RegExpExecArray | null;
  let worst = 0;
  let where = '';
  while ((m = re.exec(html))) {
    const n = parseInt(m[2], 10);
    if (n >= 380 && n > worst) {
      worst = n;
      where = m[1];
    }
  }
  if (worst) {
    out.push({
      name: 'Lebar tetap di CSS',
      ok: false,
      detail: `Ada ${where}: ${worst}px — lebih lebar dari layar HP biasa (360px). Pakai persen, minmax(0,1fr), atau max-width.`,
      kind: 'check',
    });
  }
  if (!out.length) out.push({ name: 'Layout layar HP', ok: true, detail: 'Viewport ada dan tidak ada lebar tetap di atas 360px.', kind: 'info' });
  return out;
}

function parse(detail: string, flag = false): { steps: QaStep[]; errors: string[]; tight: boolean } {
  try {
    const raw = JSON.parse(detail) as { steps?: QaStep[]; errors?: string[]; tight?: boolean };
    return {
      steps: Array.isArray(raw.steps) ? raw.steps : [],
      errors: Array.isArray(raw.errors) ? raw.errors : [],
      tight: flag ? raw.tight === true : false,
    };
  } catch {
    return { steps: [], errors: [], tight: false };
  }
}

export function summarize(steps: QaStep[], errors: string[] = []): Pick<QaReport, 'ok' | 'summary'> {
  if (!steps.length) {
    return { ok: false, summary: 'Laporan penguji kosong — tidak ada satu pun pemeriksaan yang selesai, jadi tidak bisa disebut lulus.' };
  }
  const failed = steps.filter((s) => s.kind === 'check' && !s.ok);
  if (!failed.length) {
    return {
      ok: true,
      summary: errors.length
        ? 'Uji lewat, tetapi masih ada ' + errors.length + ' pesan error di konsol.'
        : 'Semua uji lewat — aplikasi mengisi, menyimpan, menyaring, dan muat di layar HP tanpa error.',
    };
  }
  return { ok: false, summary: `Ditemukan ${failed.length} masalah: ${failed.map((f) => f.name.toLowerCase()).join(', ')}.` };
}

/** Audit layar HP: geometri bila bingkai punya viewport, pemeriksaan statis bila tidak. */
export async function runMobileAudit(win: Window | null, html: string): Promise<QaStep[]> {
  const res = await runInPreview(win, MOBILE_DRIVER, 12_000);
  if (!res.ok) {
    return [{ name: 'Audit layar HP', ok: false, detail: `Penguji layout tidak bisa berjalan: ${res.detail}`, kind: 'info' }];
  }
  const { steps, tight } = parse(res.detail, true);
  if (tight) {
    // Lingkungan uji tanpa viewport (bingkai terisolasi): jangan pernah melaporkan "aman".
    const lint = layoutLint(html);
    return [{ name: 'Cara audit layout', ok: true, detail: 'Bingkai uji tidak punya ukuran layar, jadi berkasnya diperiksa secara statis.', kind: 'info' }, ...lint];
  }
  if (!steps.length) steps.push({ name: 'Audit layar HP', ok: true, detail: 'Tidak ada masalah layout yang terdeteksi.', kind: 'info' });
  // Meta viewport tidak terbaca dari geometri bingkai, jadi selalu diperiksa dari source-nya.
  return [...steps, ...viewportCheck(html)];
}

export async function runQa(win: Window | null): Promise<QaReport> {
  const res = await runInPreview(win, DRIVER);
  if (!res.ok) {
    return {
      ok: false,
      steps: [{ name: 'Mesin penguji', ok: false, detail: res.detail, kind: 'check' }],
      errors: [res.detail],
      summary: 'Penguji gagal berjalan: aplikasi mungkin memblokir skripnya sendiri.',
      ts: Date.now(),
    };
  }
  const { steps, errors } = parse(res.detail);
  const verdict = summarize(steps, errors);
  return { ok: verdict.ok, steps, errors, summary: verdict.summary, ts: Date.now() };
}

/** Laporan yang dikirim balik ke AI supaya kode ditulis ulang dengan bug-nya diketahui. */
export function qaToPrompt(r: QaReport): string {
  const lines = r.steps.map((s) => `${s.ok ? 'OK  ' : 'GAGAL'} ${s.name}: ${s.detail}`);
  const layout = r.steps.some((s) => !s.ok && (s.name === 'Layout layar HP' || s.name === 'Kontrol bisa disentuh'));
  return (
    'HASIL UJI OTOMATIS pada aplikasi di atas (formulir diisi nilai wajar, tombol simpan ditekan, daftar dihitung ulang, ' +
    'lalu tata letaknya diperiksa ulang pada lebar layar 390px):\n' +
    lines.join('\n') +
    (r.errors.length ? `\n\nERROR RUNTIME DARI KONSOL:\n${r.errors.slice(0, 6).map((e) => `- ${e}`).join('\n')}` : '') +
    '\n\nPerbaiki AKAR masalahnya, bukan gejala uji-nya: handler yang tidak terikat, id yang tidak cocok, validasi yang menolak nilai wajar, ' +
    'data yang tidak pernah di-render ulang, atau penyimpanan yang gagal.' +
    (layout
      ? '\nTata letaknya juga harus beres di layar HP: jangan ada lebar tetap yang melebihi 360px, gunakan box-sizing: border-box, ' +
        'grid/flex dengan minmax(0,1fr) dan flex-wrap, tabel boleh dibungkus wadah dengan overflow-x:auto, ' +
        'dan pastikan tidak ada elemen overlay yang menutupi tombol.'
      : '') +
    '\nJika semuanya memang sudah benar dan kegagalan hanya karena penguji tidak memahami tujuan aplikasi, balas hanya dengan kata OK. ' +
    'Jika ada perbaikan, tulis ulang SELURUH berkas dalam satu blok ```html tanpa penjelasan.'
  );
}
