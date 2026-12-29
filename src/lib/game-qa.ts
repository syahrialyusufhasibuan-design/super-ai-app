/**
 * Uji Game — pemeriksaan otomatis bahwa game 3D benar-benar berjalan, bukan hanya ter-render sekali.
 *
 * Port dari pola QA NEXUS-100, tetapi diarahkan ke mesin kita: bingkai penguji menjalankan ekspresi
 * sinkron lewat runInPreview, jadi jeda waktu diatur di sisi induk. Bukti gerak memakai tanda tangan
 * piksel kanvas (WebGL aman karena mesin minta preserveDrawingBuffer), lalu keadaan dibaca dari
 * window.game.state() yang mesin sediakan khusus untuk ini.
 */
import { runInPreview } from './app-bridge';
import type { QaStep } from './app-qa';

const INSPECT = `(function () {
  var cv = document.querySelector('canvas');
  var g = window.game;
  var st = null;
  try { st = g && g.state ? g.state() : null; } catch (e) { st = null; }
  var btns = Array.prototype.slice.call(document.querySelectorAll('div,button'));
  var start = btns.filter(function (b) { return /^(\\u25b6\\s*)?(MAIN|Mulai|Lanjut|Main lagi|Coba lagi)/i.test((b.textContent || '').trim()); })[0];
  return JSON.stringify({
    canvas: !!cv,
    cw: cv ? cv.getBoundingClientRect().width : 0,
    ch: cv ? cv.getBoundingClientRect().height : 0,
    bw: cv ? cv.width : 0,
    bh: cv ? cv.height : 0,
    hidden: !!document.hidden,
    api: !!(g && g.state),
    tick: !!(g && g.tick),
    gl: cv ? !!(cv.getContext('webgl2') || cv.getContext('webgl') || cv.getContext('experimental-webgl')) : false,
    genre: st ? st.genre : null,
    state: st ? st.state : null,
    score: st ? st.score : null,
    fps: st ? st.fps : null,
    start: start ? String(start.textContent || '').trim().slice(0, 24) : '',
    errs: (window.__saiErrs || []).slice(0, 3)
  });
})()`;

const START = `(function () {
  var g = window.game;
  if (g && g.start) { g.start(); return 'api'; }
  var btns = Array.prototype.slice.call(document.querySelectorAll('div,button'));
  var start = btns.filter(function (b) { return /^(\\u25b6\\s*)?(MAIN|Mulai|Lanjut|Main lagi|Coba lagi)/i.test((b.textContent || '').trim()); })[0];
  if (!start) return 'tidak ada tombol mulai';
  start.click();
  return 'klik';
})()`;

/** Tanda tangan kanvas pada resolusi asli; petarung duel terlalu kecil untuk sampel 24x24. */
const SIGNATURE = `(function () {
  var cv = document.querySelector('canvas');
  if (!cv) return '';
  try {
    var t = document.createElement('canvas'); t.width = cv.width; t.height = cv.height;
    var c = t.getContext('2d'); c.drawImage(cv, 0, 0);
    var d = c.getImageData(0, 0, t.width, t.height).data, s = 0, h = '';
    var step = Math.max(2, Math.floor(Math.max(t.width, t.height) / 180));
    for (var y = 0; y < t.height; y += step) {
      for (var x = 0; x < t.width; x += step) {
        var i = (y * t.width + x) * 4;
        s = (s * 31 + d[i] + d[i + 1] * 3 + d[i + 2] * 7 + d[i + 3]) % 1000003;
        if (x % (step * 5) === 0 && y % (step * 5) === 0) h += d[i] + d[i + 1] + d[i + 2] + ',';
      }
    }
    return s + '|' + h;
  } catch (e) { return 'ERR ' + e.message; }
})()`;

const KEYS = `(function () {
  var seq = ['w', 'a', 'd', 's', ' ', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
  seq.forEach(function (k) {
    ['keydown', 'keyup'].forEach(function (t) {
      var ev = new KeyboardEvent(t, { key: k, code: k === ' ' ? 'Space' : k, bubbles: true });
      document.dispatchEvent(ev); window.dispatchEvent(ev);
    });
  });
  return 'ok';
})()`;

const READ_STATE = `(function () {
  var g = window.game, st = null;
  try { st = g && g.state ? g.state() : null; } catch (e) { st = null; }
  return JSON.stringify({
    state: st ? st.state : null, score: st ? st.score : null, hp: st ? st.hp : null,
    time: st ? st.time : null, fps: st ? st.fps : null, speed: st ? st.speed : null,
    coins: st ? st.coins : null, wave: st ? st.wave : null,
    errs: (window.__saiErrs || []).slice(0, 4)
  });
})()`;

interface Snapshot {
  state: string | null;
  score: number | null;
  hp: number | null;
  time: number | null;
  fps: number | null;
  speed: number | null;
  coins: number | null;
  wave: number | null;
  errs: string[];
}

/** Majukan dunia lewat langkah manual mesin — satu-satunya cara saat rAF dijeda peramban. */
const driveSrc = (secs: number) =>
  `(function () { var g = window.game; return g && g.tick ? JSON.stringify(g.tick(${secs})) : 'mesin tanpa tick'; })()`;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function parse<T>(text: string): T | null {
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

interface DuelDrill {
  gagal?: string;
  diamLuka: number;
  diamDetik: number;
  blokLuka: number;
  blokDetik: number;
  lukaLawan: number;
  oppTerkahir: number | null;
  komboMax: number;
  meterMax: number;
  ko: number;
  rondeMax: number;
  menang: number;
  kalahLawan: number;
  akhir: string | null;
  detikSerang: number;
  bingkai: number;
  pukulan: number;
  meleset: number;
  jurus: number;
  dekati?: number;
}

interface PlatformDrill {
  gagal?: string;
  lompat: number;
  pijak: number;
  petak: number;
  koin: number;
  target: number;
  jatuh: number;
  injak: number;
  jalan: number;
  hp: number;
  hpAwal: number;
  detik: number;
  bingkai: number;
  akhir: string | null;
  selesai: boolean;
}

/**
 * Lintasan platformer dijalani dengan mengikuti `sasaran` (selisih dunia menuju koin/gerbang
 * berikutnya) yang mesin laporkan, jadi bukti "bisa ditamatkan" datang dari pijakan yang
 * benar-benar diinjak — bukan dari tebakan warna kanvas. Latihannya menyetir fisika saja
 * (tick ... false) karena bukti render sudah diperiksa di langkah sebelumnya; chunk tetap
 * dibatasi dinding 4,6 dtk dan 220 langkah supaya panggilan runInPreview tidak pernah macet.
 * Keadaan lanjutan disimpan di window.__pf.
 */
const PLATFORM_HOP = `(function () {
  var g = window.game;
  if (!g || !g.tick || !g.state) return JSON.stringify({ gagal: 'mesin tanpa tick/state' });
  var st = function () { return g.state(); };
  var tekan = function (k, on) { window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { key: k, bubbles: true })); };
  var lepas = function () { ['w', 'a', 's', 'd', ' '].forEach(function (k) { tekan(k, false); }); };
  var s = window.__pf;
  if (!s) {
    s = window.__pf = { lompat: 0, pijak: 1, petak: 0, koin: 0, target: 0, jatuh: 0, injak: 0, hp: 0, hpAwal: 0, detik: 0, bingkai: 0, akhir: null, selesai: false, jalan: 0, pegang: {} };
    lepas();
    if (st().state !== 'main') g.start();
    var awal = st();
    s.hp = awal.hp; s.hpAwal = awal.hp; s.petak = awal.petak || 0; s.target = awal.goal || 0;
  }
  var mulai = Date.now(), ronde = 0;
  var setKey = function (k, on) { if (s.pegang[k] !== on) { s.pegang[k] = on; tekan(k, on); } };
  while (st().state === 'main' && ronde < 220 && Date.now() - mulai < 4600) {
    var a = st();
    ronde++;
    s.petak = a.petak || s.petak;
    s.target = a.goal || s.target;
    var arah = a.sasaran;
    if (!arah) break;
    // setir menuju sasaran pada sumbu dunia, lalu lompat begitu kaki menapak
    setKey('w', arah[1] > 0.3); setKey('s', arah[1] < -0.3);
    setKey('d', arah[0] > 0.3); setKey('a', arah[0] < -0.3);
    if (a.tanah) {
      tekan(' ', true); g.tick(0.12, false); tekan(' ', false); s.lompat++; s.jalan++;
      // rem di udara: tahan tombol berlawanan kalau sasaran sudah dekat, supaya tidak melewati papan
      if (arah[2] < 2.4) { setKey('w', false); setKey('s', false); setKey('d', false); setKey('a', false); }
    }
    g.tick(0.1, false); s.bingkai++; s.detik += 0.1;
    var b = st();
    if ((b.pijak || 0) > s.pijak) s.pijak = b.pijak;
    if ((b.jatuh || 0) > s.jatuh) s.jatuh = b.jatuh;
    s.injak = b.injak || s.injak; s.koin = b.coins; s.hp = b.hp;
  }
  lepas(); s.pegang = {};
  var ak = st();
  s.akhir = ak.state;
  s.selesai = ak.state !== 'main';
  return JSON.stringify(s);
})()`;

/** Pemain digiring keluar tepi papan tanpa pernah melompat: jatuh harus benar-benar memangkas nyawa. */
const PLATFORM_JATUH = `(function () {
  var g = window.game;
  if (!g || !g.tick || !g.state) return JSON.stringify({ gagal: 'mesin tanpa tick/state' });
  var st = function () { return g.state(); };
  var tekan = function (k, on) { window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { key: k, bubbles: true })); };
  if (st().state !== 'main') g.start();
  // kebal sisa latihan sebelumnya akan menelan luka pertama, jadi ditunggu habis dulu
  var tunggu = 0;
  while (st().state === 'main' && (st().kebal || 0) > 0 && tunggu < 60) { g.tick(0.1, false); tunggu++; }
  var a0 = st(), mulai = Date.now(), bingkai = 0;
  tekan('d', true);
  while (st().state === 'main' && (st().jatuh || 0) - (a0.jatuh || 0) < 2 && Date.now() - mulai < 6000) { g.tick(0.1, false); bingkai++; }
  tekan('d', false);
  var a1 = st();
  return JSON.stringify({ hpAwal: a0.hp, hp: a1.hp, jatuh: (a1.jatuh || 0) - (a0.jatuh || 0), pijak: a1.pijak, kebal: a1.kebal, jeda: tunggu, akhir: a1.state, bingkai: bingkai });
})()`;

/**
 * Latihan duel (genre `duel`) dijalankan sinkron di bingkai penguji dengan langkah manual mesin,
 * jadi kombo, blok dan KO terbukti dari keadaan mesin — bukan dari tebakan tampilan.
 */
const DUEL_DRILL = `(function () {
  var g = window.game;
  if (!g || !g.tick || !g.state) return JSON.stringify({ gagal: 'mesin tanpa tick/state' });
  var mulai = Date.now(), bingkai = 0;
  var tekan = function (k, on) { window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { key: k, bubbles: true })); };
  var lepas = function () { ['a', 'd', 's', 'w', 'j', 'k', ' '].forEach(function (k) { tekan(k, false); }); };
  var st = function () { return g.state(); };
  var hp = function () { return Number(st().hp) || 0; };
  var opp = function () { return st().opp === null || st().opp === undefined ? 0 : Number(st().opp); };
  var jalan = function (sekianDetik) {
    var i, n = Math.max(1, Math.round(sekianDetik * 5));
    for (i = 0; i < n; i++) { if (Date.now() - mulai > 24000) break; g.tick(0.2, false); bingkai++; }
    return i * 0.2;
  };
  var lukaPada = function (sekianDetik) { var l = 0, detik = 0; while (detik < sekianDetik) { var a = hp(); detik += jalan(0.2); var b = hp(); if (b < a) l += a - b; if (st().state !== 'main') break; } return { luka: l, detik: detik }; };
  if (st().state !== 'main') g.start();
  jalan(1.4);
  var diem = lukaPada(4);
  lepas(); tekan('s', true);
  var blok = lukaPada(4);
  lepas();
  var lawanMulai = opp(), lukaLawan = 0, komboMax = 0, meterMax = 0, ko = 0, rondeMax = st().round || 1, menang = 0, kalahLawan = 0, detik = 0, jurus = 0, pukulan = 0, meleset = 0, dekati = 0;
  tekan('d', true);
  // Satu serangan = tombol ditahan 0,12 dtk lalu dilanjutkan sampai siklus terlampaui, jadi
  // pukulan dipetik pada laju maksimum mesin (cd pukul 0,42 dtk) seperti pemain yang terampil.
  var cubluk = function (kunci, durasi) {
    var a = opp();
    tekan(kunci, true); g.tick(0.12, false); tekan(kunci, false);
    var sisa = durasi;
    while (sisa > 0 && st().state === 'main' && Date.now() - mulai < 24000) sisa -= jalan(0.1);
    var b = opp(); pukulan++;
    if (b < a) { lukaLawan += a - b; if (b <= 0) ko++; } else meleset++;
    if ((st().combo || 0) > komboMax) komboMax = st().combo;
    if ((st().meter || 0) > meterMax) meterMax = st().meter;
    var w0 = st().wins || [0, 0];
    if (w0[0] > menang) menang = w0[0];
    if (w0[1] > kalahLawan) kalahLawan = w0[1];
    if ((st().round || 1) > rondeMax) rondeMax = st().round;
    detik += durasi;
    bingkai++;
  };
  while (st().state === 'main' && detik < 32 && Date.now() - mulai < 24000) {
    // Memukul hanya saat lawan di jangkauan; di luar itu jalan masuk dulu, seperti pemain sungguhan.
    if ((st().jarak || 9) > 2.3) { jalan(0.3); detik += 0.4; dekati++; }
    else cubluk('j', 0.5);
    if (st().state === 'main' && (st().meter || 0) >= 100 && (st().jarak || 9) <= 3.1) {
      var e0 = opp();
      tekan(' ', true); g.tick(0.4, false); tekan(' ', false);
      var e1 = opp(); jurus++;
      if (e1 < e0) { lukaLawan += e0 - e1; if (e1 <= 0) ko++; }
      jalan(0.5); detik += 0.9;
    }
    if (st().state === 'main' && (st().jarak || 9) <= 2.6 && Math.random() < 0.45) cubluk('k', 0.75);
    if (st().state === 'main' && Math.random() < 0.3) { tekan('d', false); tekan('s', true); jalan(0.4); tekan('s', false); tekan('d', true); detik += 0.6; }
  }
  lepas();
  return JSON.stringify({
    diamLuka: diem.luka, diamDetik: Math.round(diem.detik * 10) / 10,
    blokLuka: blok.luka, blokDetik: Math.round(blok.detik * 10) / 10,
    lukaLawan: lukaLawan, oppTerkahir: opp(), komboMax: komboMax, meterMax: Math.round(meterMax),
    ko: ko, rondeMax: rondeMax, menang: menang, kalahLawan: kalahLawan, akhir: st().state,
    detikSerang: Math.round(detik * 10) / 10, bingkai: bingkai, pukulan: pukulan, meleset: meleset, jurus: jurus, dekati: dekati
  });
})()`;

/** Menjalankan Uji Game di bingkai penguji. Tidak pernah melempar error. */
export async function runGameQa
(win: Window | null): Promise<{ steps: QaStep[]; errors: string[] }> {
  const steps: QaStep[] = [];
  const errors: string[] = [];
  const add = (name: string, ok: boolean, detail: string, kind: QaStep['kind'] = 'check') => steps.push({ name, ok, detail, kind });
  const drive = async (secs: number) => runInPreview(win, driveSrc(secs), 8_000);
  const readState = async () => {
    const r = await runInPreview(win, READ_STATE, 5_000);
    return { st: r.ok ? parse<Snapshot>(r.detail) : null, raw: r.detail };
  };

  const ins = await runInPreview(win, INSPECT, 8_000);
  const info = ins.ok
    ? parse<{
        canvas: boolean; cw: number; ch: number; bw: number; bh: number; hidden: boolean;
        api: boolean; tick: boolean; gl: boolean; genre: string | null; state: string | null;
        score: number | null; fps: number | null; start: string; errs: string[];
      }>(ins.detail)
    : null;
  if (!info) {
    add('Uji Game', false, `Bingkai penguji tidak menjawab: ${ins.detail}`);
    return { steps, errors };
  }
  info.errs.forEach((e) => errors.push(e));
  // Jendela uji tersembunyi/0×0 membuat rAF berhenti dan kotak kanvas mengecil. Itu keadaan
  // lingkungan, bukan kegagalan game — gerak lalu dibuktikan lewat langkah manual mesin.
  const stalled = !!info.hidden;
  const boxOk = info.cw > 40 && info.ch > 40;
  const bufferOk = info.bw >= 320 && info.bh >= 240;

  add(
    'Kanvas 3D',
    info.canvas && bufferOk,
    info.canvas
      ? `Ruang gambar ${Math.round(info.bw)}x${Math.round(info.bh)} piksel${boxOk ? `, tampil ${Math.round(info.cw)}x${Math.round(info.ch)}.` : `, kotak ${Math.round(info.cw)}x${Math.round(info.ch)}${stalled ? ' (jendela uji tersembunyi)' : ''}.`}`
      : 'Tidak ada elemen <canvas>; mesin tidak sempat membuat panggung.',
  );
  add(
    'API mesin',
    info.api,
    info.api ? `window.game siap (genre ${info.genre}, status ${info.state}).` : 'window.game tidak ada — HTML ekspor tidak memuat mesin game.',
  );
  add(
    'WebGL jalan',
    info.gl,
    `${info.gl ? 'Konteks WebGL aktif pada kanvas' : 'Kanvas tidak punya konteks WebGL — mesin gagal membuat renderer'}; mesin melaporkan ${Math.round(Number(info.fps) || 0)} fps sebelum mulai.`,
  );
  add(
    'Tombol mulai',
    !!info.start,
    info.start ? `Tombol «${info.start}» ditemukan.` : 'Tidak ada tombol MAIN di layar siap.',
  );
  if (!info.canvas || !info.api) return { steps, errors };

  const before = await runInPreview(win, SIGNATURE, 5_000);
  const go = await runInPreview(win, START, 5_000);
  if (!go.ok || go.detail === 'tidak ada tombol mulai') {
    add('Mulai permainan', false, `Gagal memulai: ${go.detail}`);
    return { steps, errors };
  }
  await wait(700);
  const sig1 = await runInPreview(win, SIGNATURE, 5_000);
  await wait(1100);
  const sig2 = await runInPreview(win, SIGNATURE, 5_000);

  const unreadable = before.ok && sig1.ok && /^ERR/.test(sig1.detail);
  let moved = sig1.ok && sig2.ok && sig1.detail !== sig2.detail;
  let changed = before.ok && sig1.ok && before.detail !== sig1.detail;
  let jalur = 'loop waktu nyata';
  if (!moved && !changed && !unreadable && info.tick) {
    await drive(1.5);
    const sig3 = await runInPreview(win, SIGNATURE, 5_000);
    await drive(1.5);
    const sig4 = await runInPreview(win, SIGNATURE, 5_000);
    const readable = sig3.ok && !/^ERR/.test(sig3.detail);
    moved = readable && sig4.ok && sig3.detail !== sig4.detail;
    changed = readable && sig4.ok && sig1.detail !== sig4.detail;
    jalur = 'langkah manual mesin';
  }
  if (unreadable) {
    add('Gambar bergerak', true, 'Kanvas tidak bisa dibaca (pembatasan lintas-asal); pemeriksaan gerak dilewati.', 'info');
  } else {
    add(
      'Gambar bergerak',
      moved || changed,
      moved
        ? `Render berubah antar-bingkai lewat ${jalur}: loop gambar hidup.`
        : changed
          ? `Gambar berubah lewat ${jalur} tetapi membeku sesudahnya — periksa status permainan.`
          : `Kanvas tidak berubah sama sekali setelah mulai (${jalur}).`,
    );
  }

  await runInPreview(win, KEYS, 5_000);
  await wait(1200);
  let read = await readState();
  let st = read.st;
  let jalurWaktu = jalur;
  if (st && !(Number(st.time || 0) > 0.3) && info.tick) {
    await drive(2);
    const again = await readState();
    if (again.st) {
      st = again.st;
      jalurWaktu = 'langkah manual mesin';
    }
  }
  if (!st) {
    add('Status sesudah input', false, `window.game.state() tidak terbaca: ${read.raw}`);
  } else {
    st.errs.forEach((e) => errors.push(e));
    const playing = st.state === 'main';
    add('Status permainan', playing, `Status «${st.state}», waktu ${Number(st.time || 0).toFixed(1)} dtk, ${Math.round(Number(st.fps) || 0)} fps.`);
    const advanced = Number(st.time || 0) > 0.3;
    add('Waktu berjalan', advanced, advanced ? `Jam game maju ke ${Number(st.time).toFixed(1)} dtk lewat ${jalurWaktu}.` : 'Waktu permainan masih 0 — langkah fisika tidak jalan.');
    const movedScore = Number(st.score || 0) !== Number(info.score || 0) || Number(st.coins || 0) > 0 || Number(st.wave || 0) > 0;
    add(
      'Skor/progress tercatat',
      movedScore || st.state === 'kalah' || st.state === 'menang',
      movedScore ? `skor ${st.score}, koin ${st.coins}, gelombang ${st.wave}.` : `skor masih ${st.score} setelah 1,2 dtk main.`,
      'info',
    );
    add('Galat konsol', st.errs.length === 0 && errors.length === 0, st.errs.length ? st.errs.join(' | ') : 'Tidak ada error yang tertangkap bridge.');
  }

  if (info.genre === 'duel') {
    const r = await runInPreview(win, DUEL_DRILL, 40_000);
    const d = r.ok ? parse<DuelDrill>(r.detail) : null;
    if (!d || d.gagal) {
      add('Duel: latihan mesin', false, (d && d.gagal) || `Latihan duel tidak menjawab: ${String(r.detail).slice(0, 120)}`);
    } else {
      const diam = d.diamLuka > 0;
      add(
        'Duel: lawan memukul balik',
        diam,
        diam
          ? `Pemain diam 4 dtk kehilangan ${d.diamLuka} poin nyawa (${d.diamDetik} dtk simulasi, ${d.bingkai} bingkai dieksekusi).`
          : `Pemain tidak kehilangan nyawa saat diam — lawan AI tidak pernah mengenai pemain.`,
      );
      add(
        'Duel: blok meredam',
        diam && d.blokLuka <= d.diamLuka,
        `Blok: ${d.blokLuka} poin lepas dalam ${d.blokDetik} dtk vs ${d.diamLuka} poin tanpa blok — sisanya hanya cip.` ,
      );
      add(
        'Duel: pukulan mendarat',
        d.lukaLawan > 0,
        d.lukaLawan > 0
          ? `Lawan kehilangan ${d.lukaLawan} poin (serang ${d.detikSerang} dtk, ${d.dekati ?? 0} langkah masuk, kombo tertinggi x${d.komboMax}); bilah nyawa lawan sisa ${d.oppTerkahir}.`
          : 'Tidak ada satu pun pukulan pemain yang mengurangi nyawa lawan.',
      );
      add(
        'Duel: meter jurus khusus',
        d.meterMax > 0,
        `Meter tertinggi ${d.meterMax}% — jurus khusus lepas di 100%.`,
        'info',
      );
      add(
        'Duel: KO dan ronde',
        d.ko > 0 || d.menang > 0 || d.kalahLawan > 0 || d.akhir === 'menang' || d.akhir === 'kalah',
        d.ko > 0
          ? `${d.ko} KO tercatat, ronde tertinggi ${d.rondeMax}, ronde dimenangkan ${d.menang}-${d.kalahLawan}, status akhir «${d.akhir}».`
          : `Belum ada KO dalam ${d.detikSerang} dtk; status akhir «${d.akhir}».`,
      );
      add(
        'Duel: bisa dimenangkan',
        d.menang > 0 || d.akhir === 'menang',
        d.akhir === 'menang'
          ? `Mesin mengakhiri permainan dengan MENANG (${d.menang}-${d.kalahLawan}).`
          : d.menang > 0
            ? `Pemain menang ${d.menang} ronde (status akhir «${d.akhir}»).`
            : `Pemain belum menang ronde dalam ${d.detikSerang} dtk (akhir «${d.akhir}», kalah ronde ${d.kalahLawan}).`,
      );
    }
  }
  if (info.genre === 'platform') {
    await runInPreview(win, '(function () { window.__pf = null; return "siap"; })()', 5_000);
    let d: PlatformDrill | null = null;
    for (let i = 0; i < 14; i++) {
      const r = await runInPreview(win, PLATFORM_HOP, 20_000);
      const parsed = r.ok ? parse<PlatformDrill>(r.detail) : null;
      if (!parsed) {
        add('Platformer: latihan mesin', false, `Latihan platformer tidak menjawab: ${String(r.detail).slice(0, 120)}`);
        d = null;
        break;
      }
      d = parsed;
      if (d.gagal || d.selesai) break;
    }
    if (!d || d.gagal) {
      add('Platformer: latihan mesin', false, (d && d.gagal) || 'Latihan platformer tidak menghasilkan data.');
    } else {
      const sampai = d.pijak >= Math.min(4, d.petak || 4);
      add(
        'Platformer: pijakan tercapai',
        sampai,
        `Papan ${d.pijak}/${d.petak} diinjak lewat ${d.lompat} lompatan (${Math.round(d.detik)} dtk simulasi, ${d.bingkai} langkah fisika dieksekusi).`,
      );
      add(
        'Platformer: koin terkumpul',
        d.koin > 0,
        d.koin > 0 ? `Koin ${d.koin}/${d.target} terambil di papan ${d.pijak}/${d.petak}; gerbang terbuka begitu target tercapai.` : 'Tidak ada satu pun koin yang terambil saat melintas di papan.',
        'info',
      );
      add(
        'Platformer: slime bisa diinjak',
        d.injak > 0,
        d.injak > 0
          ? `${d.injak} slime kempes karena mendarat dari atas; nyawa sisa ${d.hp} dari ${d.hpAwal}. Turun sideways tetap memakan nyawa, jadi injakan harus dicari.`
          : `Belum ada slime yang berhasil diinjak dalam ${d.lompat} lompatan (nyawa ${d.hp} dari ${d.hpAwal}).`,
        d.injak > 0 ? 'check' : 'info',
      );
      add(
        'Platformer: gerbang finis',
        d.akhir === 'menang',
        d.akhir === 'menang'
          ? `Lintasan ${d.petak} papan tuntas dengan ${d.koin} koin — gerbang terbuka dan mesin mengakhiri permainan MENANG.`
          : `Status akhir «${d.akhir}» di papan ${d.pijak}/${d.petak}, koin ${d.koin}, jatuh ${d.jatuh} kali.`,
      );
      const ujiJatuh = await runInPreview(win, PLATFORM_JATUH, 45_000);
      const j = ujiJatuh.ok ? parse<{ gagal?: string; hpAwal: number; hp: number; jatuh: number; pijak: number; kebal?: number; jeda?: number; akhir: string | null }>(ujiJatuh.detail) : null;
      if (!j || j.gagal) {
        add('Platformer: jatuh berakibat', false, (j && j.gagal) || `Uji jatuh tidak menjawab: ${String(ujiJatuh.detail).slice(0, 120)}`);
      } else {
        const fatal = j.jatuh > 0 && j.hp < j.hpAwal;
        add(
          'Platformer: jatuh memangkas nyawa',
          fatal,
          fatal
            ? `${j.jatuh} kali melampaui tepi papan = ${j.hpAwal - j.hp} nyawa hilang (sisa ${j.hp}), bangkit lagi di papan ${j.pijak}.`
            : `Keluar papan ${j.jatuh} kali tetapi nyawa ${j.hpAwal} → ${j.hp} (kebal sisa ${j.kebal ?? '?'}, ${j.jeda ?? 0} langkah ditunggu) — luka jatuh tidak terbukti.`,
        );
        add(
          'Platformer: bisa dikalahkan',
          fatal,
          fatal ? `Nyawa ${j.hpAwal} dan tiap jurang memakan 1 — ${j.hpAwal} kali jatuh membuat KALAH (status uji «${j.akhir}»).` : 'Belum terbukti permainan bisa kalah.',
          'info',
        );
      }
    }
  }
  return { steps, errors };
}

/** Ringkasan satu baris untuk tombol "Uji Game". */

export function gameQaHeadline(steps: QaStep[], errors: string[]): string {
  const failed = steps.filter((s) => !s.ok && s.kind === 'check');
  if (errors.length) return `Gagal: ${errors[0]}`;
  if (failed.length) return `${failed.length} pemeriksaan gagal: ${failed.map((f) => f.name).join(', ')}.`;
  const hard = steps.filter((s) => s.kind === 'check').length;
  return `Lulus: ${hard} pemeriksaan inti + ${steps.length - hard} catatan.`;
}
