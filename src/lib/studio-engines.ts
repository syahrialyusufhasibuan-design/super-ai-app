/**
 * Mesin lokal untuk studio yang sebelumnya hanya menghasilkan narasi.
 * Setiap fungsi membangun satu berkas HTML mandiri yang benar-benar berjalan di browser:
 * game 2D, game 4D, animasi 3D, dan animasi 4D. Tanpa pustaka eksternal dan tanpa kuota.
 */

export type StudioEngineKind = 'game2d' | 'game4d' | 'animation3d' | 'animation4d';

export interface StudioEngineResult {
  kind: StudioEngineKind;
  title: string;
  filename: string;
  html: string;
  summary: string;
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const bersih = (s: string) => s.replace(/\s+/g, ' ').trim();

const judulDari = (brief: string, fallback: string) => {
  const line = bersih(brief).split(/[.!?]/)[0] || fallback;
  return line.slice(0, 58) || fallback;
};

const slug = (s: string, fallback: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 42) || fallback;

/** Pilih palet dari isi brief supaya hasil tiap ide terasa berbeda. */
function palet(brief: string) {
  const daftar = [
    { bg: '#070b1a', panel: '#111a33', a: '#38bdf8', b: '#a78bfa', c: '#fbbf24', teks: '#e2e8f0' },
    { bg: '#0b1410', panel: '#12251c', a: '#34d399', b: '#60a5fa', c: '#f472b6', teks: '#e5f2ea' },
    { bg: '#170b12', panel: '#2a1620', a: '#fb7185', b: '#f59e0b', c: '#38bdf8', teks: '#f8e7ec' },
    { bg: '#0d1024', panel: '#1b2045', a: '#818cf8', b: '#22d3ee', c: '#facc15', teks: '#e6e8ff' },
  ];
  let h = 0;
  for (let i = 0; i < brief.length; i++) h = (h * 31 + brief.charCodeAt(i)) >>> 0;
  return daftar[h % daftar.length];
}

function dokumen(title: string, bg: string, teks: string, body: string, script: string): string {
  return [
    '<!doctype html>',
    '<html lang="id">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<title>' + esc(title) + '</title>',
    '<style>',
    '*{box-sizing:border-box}',
    'body{margin:0;background:' + bg + ';color:' + teks + ';font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;min-height:100vh;display:flex;flex-direction:column}',
    'header{padding:14px 18px;display:flex;flex-wrap:wrap;align-items:center;gap:10px;border-bottom:1px solid rgba(255,255,255,.1)}',
    'h1{font-size:17px;margin:0;font-weight:700;flex:1 1 220px}',
    '.hint{font-size:12px;opacity:.75}',
    'main{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:14px;gap:12px}',
    'canvas{width:100%;max-width:900px;height:auto;border-radius:16px;border:1px solid rgba(255,255,255,.14);box-shadow:0 18px 50px rgba(0,0,0,.45);touch-action:none;background:#000}',
    '.bar{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;align-items:center;max-width:900px;width:100%}',
    'button,select,input[type=range]{font:inherit}',
    'button{cursor:pointer;border:0;border-radius:10px;padding:9px 14px;font-weight:600;background:rgba(255,255,255,.13);color:inherit}',
    'button:hover{background:rgba(255,255,255,.22)}',
    '.pad{display:grid;grid-template-columns:repeat(3,64px);gap:8px;justify-content:center;max-width:900px;width:100%}',
    '.pad button{height:52px;font-size:17px;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.16);user-select:none;-webkit-user-select:none;touch-action:none}',
    '.pad .spasi{grid-column:2}',
    'label{font-size:12px;display:flex;align-items:center;gap:6px;opacity:.9}',
    '</style>',
    '</head>',
    '<body>',
    body,
    '<script>',
    script,
    '</script>',
    '</body>',
    '</html>',
  ].join('\n');
}

/* ── Game 2D ───────────────────────────────────────────────────────────────── */

export function game2dHtml(brief: string): StudioEngineResult {
  const title = judulDari(brief, 'Petualangan 2D');
  const p = palet(brief);
  const body = [
    '<header><h1>' + esc(title) + '</h1><span class="hint">Kumpulkan semua koin, hindari musuh. ←/→ atau A/D untuk jalan, Spasi/↑ untuk lompat.</span></header>',
    '<main>',
    '<canvas id="c" width="900" height="540"></canvas>',
    '<div class="bar"><span id="hud" class="hint"></span><button id="restart" type="button">Mulai ulang</button></div>',
    '<div class="pad" aria-label="Kontrol sentuh">',
    '<button type="button" data-k="left">◀</button><button type="button" class="spasi" data-k="jump">Lompat</button><button type="button" data-k="right">▶</button>',
    '</div>',
    '</main>',
  ].join('\n');
  const script = `
(function(){
  var cv = document.getElementById('c');
  var ctx = cv.getContext('2d');
  var W = cv.width, H = cv.height;
  var hud = document.getElementById('hud');
  var keys = { left: false, right: false, jump: false };
  var state = 'main';
  var worldW = 2500;
  var platforms = [
    { x: 0, y: 470, w: 2500, h: 70 },
    { x: 280, y: 380, w: 180, h: 18 },
    { x: 560, y: 320, w: 180, h: 18 },
    { x: 850, y: 390, w: 220, h: 18 },
    { x: 1180, y: 330, w: 180, h: 18 },
    { x: 1460, y: 270, w: 190, h: 18 },
    { x: 1780, y: 370, w: 240, h: 18 },
    { x: 2140, y: 310, w: 200, h: 18 }
  ];
  var coinPos = [
    [320, 330], [380, 330], [600, 270], [660, 270], [900, 340], [980, 340],
    [1220, 280], [1290, 280], [1510, 220], [1570, 220], [1840, 320], [2210, 260]
  ];
  var enemyData = [
    { x: 880, y: 352, min: 850, max: 1050, dir: 1 },
    { x: 1500, y: 232, min: 1460, max: 1630, dir: 1 },
    { x: 1820, y: 332, min: 1780, max: 2000, dir: 1 }
  ];
  var player, coins, enemies, lives, score, msg, tick;

  function reset() {
    player = { x: 60, y: 380, w: 34, h: 44, vx: 0, vy: 0, ground: false, face: 1 };
    coins = coinPos.map(function(c){ return { x: c[0], y: c[1], r: 10, taken: false }; });
    enemies = enemyData.map(function(e){ return { x: e.x, y: e.y, w: 34, h: 34, dir: e.dir, min: e.min, max: e.max }; });
    lives = 3;
    score = 0;
    msg = '';
    state = 'main';
    tick = 0;
  }

  function overlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  function update() {
    tick++;
    if (state !== 'main') return;
    var speed = 4.3;
    player.vx = (keys.right ? speed : 0) - (keys.left ? speed : 0);
    if (player.vx > 0) player.face = 1;
    else if (player.vx < 0) player.face = -1;
    if (keys.jump && player.ground) {
      player.vy = -12.4;
      player.ground = false;
      keys.jump = false;
    }
    player.vy = Math.min(player.vy + 0.68, 18);
    player.x += player.vx;
    if (player.x < 0) player.x = 0;
    if (player.x + player.w > worldW) player.x = worldW - player.w;

    for (var i = 0; i < platforms.length; i++) {
      var pl = platforms[i];
      if (overlap(player, pl)) {
        if (player.vx > 0) player.x = pl.x - player.w;
        else if (player.vx < 0) player.x = pl.x + pl.w;
      }
    }
    player.y += player.vy;
    player.ground = false;
    for (var j = 0; j < platforms.length; j++) {
      var pf = platforms[j];
      if (overlap(player, pf)) {
        if (player.vy > 0) {
          player.y = pf.y - player.h;
          player.vy = 0;
          player.ground = true;
        } else if (player.vy < 0) {
          player.y = pf.y + pf.h;
          player.vy = 0;
        }
      }
    }
    if (player.y > H + 120) {
      lives--;
      if (lives <= 0) { state = 'lost'; msg = 'Nyawa habis — tekan Mulai ulang.'; }
      else { player.x = 60; player.y = 380; player.vy = 0; }
    }

    for (var k = 0; k < coins.length; k++) {
      var c = coins[k];
      if (!c.taken && Math.abs((player.x + player.w / 2) - c.x) < 24 && Math.abs((player.y + player.h / 2) - c.y) < 26) {
        c.taken = true;
        score += 10;
      }
    }
    var sisa = 0;
    for (var m = 0; m < coins.length; m++) if (!coins[m].taken) sisa++;
    if (sisa === 0 && state === 'main') { state = 'won'; msg = 'Semua koin terkumpul! Skor ' + score + '.'; }

    for (var n = 0; n < enemies.length; n++) {
      var en = enemies[n];
      en.x += en.dir * 1.35;
      if (en.x < en.min) { en.x = en.min; en.dir = 1; }
      if (en.x + en.w > en.max) { en.x = en.max - en.w; en.dir = -1; }
      if (state === 'main' && overlap(player, en)) {
        lives--;
        if (lives <= 0) { state = 'lost'; msg = 'Dimakan musuh — tekan Mulai ulang.'; }
        else { player.x = 60; player.y = 380; player.vy = 0; }
      }
    }
  }

  function draw() {
    var cam = Math.max(0, Math.min(worldW - W, player.x - W * 0.38));
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '${p.bg}');
    g.addColorStop(1, '${p.panel}');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // gunung latar
    ctx.fillStyle = 'rgba(255,255,255,.06)';
    for (var b = 0; b < 9; b++) {
      var bx = (b * 420 - cam * 0.25) % 3800;
      ctx.beginPath();
      ctx.moveTo(bx, 470);
      ctx.lineTo(bx + 190, 210 + (b % 3) * 35);
      ctx.lineTo(bx + 380, 470);
      ctx.fill();
    }
    ctx.save();
    ctx.translate(-cam, 0);
    for (var i = 0; i < platforms.length; i++) {
      var pl = platforms[i];
      ctx.fillStyle = '${p.a}';
      ctx.beginPath();
      ctx.roundRect(pl.x, pl.y, pl.w, pl.h, 9);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.22)';
      ctx.fillRect(pl.x + 8, pl.y + 4, Math.max(0, pl.w - 16), 4);
    }
    for (var k = 0; k < coins.length; k++) {
      var c = coins[k];
      if (c.taken) continue;
      var bob = Math.sin(tick * 0.08 + k) * 4;
      ctx.fillStyle = '${p.c}';
      ctx.beginPath();
      ctx.arc(c.x, c.y + bob, c.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.55)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    for (var n = 0; n < enemies.length; n++) {
      var en = enemies[n];
      ctx.fillStyle = '${p.b}';
      ctx.beginPath();
      ctx.roundRect(en.x, en.y, en.w, en.h, 8);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.fillRect(en.x + 8, en.y + 10, 6, 6);
      ctx.fillRect(en.x + 20, en.y + 10, 6, 6);
    }
    var px = player.x, py = player.y;
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(px + 3, py - 3, player.w, player.h, 10);
    ctx.fill();
    ctx.fillStyle = '${p.a}';
    ctx.beginPath();
    ctx.roundRect(px, py, player.w, player.h, 10);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(px + player.w / 2 + player.face * 8, py + 15, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    ctx.fillRect(12, 12, 250, 34);
    ctx.fillStyle = '#fff';
    ctx.font = '600 15px system-ui, sans-serif';
    ctx.fillText('Nyawa ' + lives + '  ·  Koin ' + score, 24, 34);
    if (state !== 'main') {
      ctx.fillStyle = 'rgba(0,0,0,.65)';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#fff';
      ctx.font = '700 32px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(state === 'won' ? 'Kamu Menang!' : 'Game Selesai', W / 2, H / 2 - 16);
      ctx.font = '600 18px system-ui, sans-serif';
      ctx.fillText(msg, W / 2, H / 2 + 26);
      ctx.textAlign = 'start';
    }
    var sisa = 0;
    for (var q = 0; q < coins.length; q++) if (!coins[q].taken) sisa++;
    hud.textContent = 'Sisa koin: ' + sisa + ' · Skor: ' + score + ' · Nyawa: ' + lives;
  }

  function loop() { update(); draw(); requestAnimationFrame(loop); }

  function setKey(e, down) {
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keys.left = down;
    else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keys.right = down;
    else if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') keys.jump = down;
    if ([' ', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'ArrowDown'].indexOf(e.key) >= 0) e.preventDefault();
  }
  window.addEventListener('keydown', function(e){ setKey(e, true); });
  window.addEventListener('keyup', function(e){ setKey(e, false); });

  var tombol = document.querySelectorAll('[data-k]');
  for (var t = 0; t < tombol.length; t++) {
    (function(btn){
      var k = btn.getAttribute('data-k');
      var tekan = function(ev){ ev.preventDefault(); keys[k] = true; };
      var lepas = function(ev){ ev.preventDefault(); if (k !== 'jump') keys[k] = false; };
      btn.addEventListener('pointerdown', tekan);
      btn.addEventListener('pointerup', lepas);
      btn.addEventListener('pointerleave', lepas);
      btn.addEventListener('pointercancel', lepas);
    })(tombol[t]);
  }
  document.getElementById('restart').addEventListener('click', reset);
  reset();
  loop();
})();
`;
  return {
    kind: 'game2d',
    title,
    filename: slug(title, 'game').slice(0, 32) + '-game2d.html',
    html: dokumen(title + ' — Game 2D', p.bg, p.teks, body, script),
    summary: 'Game platformer 2D dengan 12 koin, 3 musuh, nyawa, skor, dan kontrol keyboard/sentuh.',
  };
}

/* ── Game 4D ───────────────────────────────────────────────────────────────── */

export function game4dHtml(brief: string): StudioEngineResult {
  const title = judulDari(brief, 'Teka-Teki Dimensi 4D');
  const p = palet(brief);
  const body = [
    '<header><h1>' + esc(title) + '</h1><span class="hint">Kumpulkan 4 kristal di empat lapisan dimensi, lalu capai portal. Gerak: WASD/panah · Ganti lapisan: Q/E.</span></header>',
    '<main>',
    '<canvas id="c" width="760" height="580"></canvas>',
    '<div class="bar"><span id="hud" class="hint"></span><button id="restart" type="button">Mulai ulang</button></div>',
    '<div class="bar"><button type="button" data-l="-1">◀ Lapisan (Q)</button><button type="button" data-l="1">Lapisan (E) ▶</button></div>',
    '<div class="pad" aria-label="Kontrol gerak">',
    '<button type="button" style="grid-column:2" data-m="up">▲</button>',
    '<button type="button" data-m="left">◀</button><button type="button" data-m="down">▼</button><button type="button" data-m="right">▶</button>',
    '</div>',
    '</main>',
  ].join('\n');
  const script = `
(function(){
  var cv = document.getElementById('c');
  var ctx = cv.getContext('2d');
  var W = cv.width, H = cv.height;
  var hud = document.getElementById('hud');
  var N = 4;
  var state = 'main';
  var layers = [
    { name: 'Ruang-X', color: '${p.a}' },
    { name: 'Ruang-Y', color: '${p.b}' },
    { name: 'Waktu', color: '${p.c}' },
    { name: 'Cermin', color: '#f472b6' }
  ];
  var crystals = [
    { x: 1, y: 0, z: 1, taken: false },
    { x: 3, y: 1, z: 2, taken: false },
    { x: 0, y: 3, z: 3, taken: false },
    { x: 2, y: 2, z: 0, taken: false }
  ];
  var walls = [
    { x: 2, y: 0, z: 0 }, { x: 1, y: 1, z: 0 }, { x: 3, y: 2, z: 0 },
    { x: 0, y: 1, z: 1 }, { x: 3, y: 3, z: 1 }, { x: 1, y: 2, z: 1 },
    { x: 2, y: 1, z: 2 }, { x: 0, y: 2, z: 2 }, { x: 3, y: 0, z: 2 },
    { x: 1, y: 0, z: 3 }, { x: 2, y: 3, z: 3 }, { x: 3, y: 2, z: 3 }
  ];
  var player, tick, msg, elapsed;

  function reset() {
    player = { x: 0, y: 0, z: 0 };
    crystals.forEach(function(c){ c.taken = false; });
    // Pastikan posisi awal tidak tertimpa dinding pada lapisan mana pun.
    walls = walls.filter(function(w){ return !(w.x === 0 && w.y === 0); });
    tick = 0;
    elapsed = 0;
    msg = '';
    state = 'main';
  }

  function adaDinding(x, y, z) {
    for (var i = 0; i < walls.length; i++) {
      if (walls[i].x === x && walls[i].y === y && walls[i].z === z) return true;
    }
    return false;
  }

  function pindah(dx, dy) {
    if (state !== 'main') return;
    var nx = player.x + dx, ny = player.y + dy;
    if (nx < 0 || ny < 0 || nx >= N || ny >= N) return;
    if (adaDinding(nx, ny, player.z)) return;
    player.x = nx;
    player.y = ny;
    cek();
  }

  function gantiLapisan(d) {
    if (state !== 'main') return;
    var nz = (player.z + d + N) % N;
    if (adaDinding(player.x, player.y, nz)) return;
    player.z = nz;
    cek();
  }

  function cek() {
    for (var i = 0; i < crystals.length; i++) {
      var c = crystals[i];
      if (!c.taken && c.x === player.x && c.y === player.y && c.z === player.z) c.taken = true;
    }
    var sisa = 0;
    for (var j = 0; j < crystals.length; j++) if (!crystals[j].taken) sisa++;
    if (sisa === 0 && player.z === 0 && player.x === 3 && player.y === 3) {
      state = 'won';
      msg = 'Portal terbuka! Semua dimensi selaras.';
    }
  }

  function drawGrid(ox, oy, size, z, aktif) {
    var cell = size / N;
    var col = layers[z].color;
    ctx.save();
    ctx.globalAlpha = aktif ? 1 : 0.35;
    ctx.fillStyle = '${p.panel}';
    ctx.beginPath();
    ctx.roundRect(ox, oy, size, size, 16);
    ctx.fill();
    ctx.strokeStyle = col;
    ctx.lineWidth = aktif ? 3 : 1.5;
    ctx.stroke();
    for (var i = 0; i <= N; i++) {
      ctx.strokeStyle = 'rgba(255,255,255,.1)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(ox + i * cell, oy + 28);
      ctx.lineTo(ox + i * cell, oy + size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(ox, oy + 28 + i * cell);
      ctx.lineTo(ox + size, oy + 28 + i * cell);
      ctx.stroke();
    }
    ctx.fillStyle = col;
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.fillText('L' + (z + 1) + ' · ' + layers[z].name, ox + 12, oy + 19);
    var gTop = oy + 28;
    for (var w = 0; w < walls.length; w++) {
      var wl = walls[w];
      if (wl.z !== z) continue;
      ctx.fillStyle = 'rgba(255,255,255,.28)';
      ctx.beginPath();
      ctx.roundRect(ox + wl.x * cell + 5, gTop + wl.y * cell + 5, cell - 10, cell - 10, 7);
      ctx.fill();
    }
    for (var c = 0; c < crystals.length; c++) {
      var cr = crystals[c];
      if (cr.taken || cr.z !== z) continue;
      var pulse = 1 + Math.sin(tick * 0.1) * 0.12;
      ctx.fillStyle = '${p.c}';
      ctx.beginPath();
      ctx.arc(ox + cr.x * cell + cell / 2, gTop + cr.y * cell + cell / 2, Math.min(16, cell * 0.22) * pulse, 0, Math.PI * 2);
      ctx.fill();
    }
    if (z === 0) {
      var px = ox + 3 * cell + cell / 2, py = gTop + 3 * cell + cell / 2;
      var semua = crystals.every(function(c){ return c.taken; });
      ctx.strokeStyle = semua ? '#fff' : 'rgba(255,255,255,.25)';
      ctx.lineWidth = semua ? 4 : 2;
      ctx.beginPath();
      ctx.arc(px, py, Math.min(20, cell * 0.27), 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = semua ? 'rgba(255,255,255,.22)' : 'rgba(255,255,255,.06)';
      ctx.fill();
    }
    if (z === player.z) {
      var cell2 = cell / N;
      var ppx = ox + player.x * cell + cell / 2, ppy = gTop + player.y * cell + cell / 2;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(ppx, ppy, Math.min(17, cell * 0.25), 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.restore();
    }

  function draw() {
    tick++;
    ctx.fillStyle = '${p.bg}';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,.04)';
    for (var g = 0; g < 7; g++) {
      ctx.beginPath();
      ctx.arc(W - 80, 70, 20 + g * 26 + Math.sin(tick * 0.02 + g) * 8, 0, Math.PI * 2);
      ctx.fill();
    }
    drawGrid(30, 46, 300, 0, player.z === 0);
    drawGrid(430, 46, 300, 1, player.z === 1);
    drawGrid(30, 292, 260, 2, player.z === 2);
    drawGrid(430, 292, 260, 3, player.z === 3);
    // panel info dimensi
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    ctx.beginPath();
    ctx.roundRect(30, 520, 700, 42, 12);
    ctx.fill();
    ctx.fillStyle = layers[player.z].color;
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.fillText('Posisi: (' + player.x + ',' + player.y + ') · Lapisan aktif: L' + (player.z + 1) + ' ' + layers[player.z].name, 46, 547);
    if (state !== 'main') {
      ctx.fillStyle = 'rgba(0,0,0,.72)';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.font = '700 34px system-ui, sans-serif';
      ctx.fillText('Dimensi Selaras!', W / 2, H / 2 - 12);
      ctx.font = '600 17px system-ui, sans-serif';
      ctx.fillText(msg, W / 2, H / 2 + 28);
      ctx.textAlign = 'start';
    }
    var sisa = crystals.filter(function(c){ return !c.taken; }).length;
    hud.textContent = 'Kristal tersisa: ' + sisa + ' · Semua kristal di 4 lapisan lalu capai portal di L1 (kanan atas).';
  }

  function loop() {
    if (state === 'main') elapsed++;
    draw();
    requestAnimationFrame(loop);
  }

  window.addEventListener('keydown', function(e){
    var k = e.key.toLowerCase();
    if (k === 'arrowleft' || k === 'a') { pindah(-1, 0); e.preventDefault(); }
    else if (k === 'arrowright' || k === 'd') { pindah(1, 0); e.preventDefault(); }
    else if (k === 'arrowup' || k === 'w') { pindah(0, -1); e.preventDefault(); }
    else if (k === 'arrowdown' || k === 's') { pindah(0, 1); e.preventDefault(); }
    else if (k === 'q') { gantiLapisan(-1); e.preventDefault(); }
    else if (k === 'e') { gantiLapisan(1); e.preventDefault(); }
  });
  var gerak = document.querySelectorAll('[data-m]');
  for (var i = 0; i < gerak.length; i++) {
    (function(btn){
      btn.addEventListener('click', function(){
        var m = btn.getAttribute('data-m');
        if (m === 'left') pindah(-1, 0);
        else if (m === 'right') pindah(1, 0);
        else if (m === 'up') pindah(0, -1);
        else if (m === 'down') pindah(0, 1);
      });
    })(gerak[i]);
  }
  var lap = document.querySelectorAll('[data-l]');
  for (var j = 0; j < lap.length; j++) {
    (function(btn){
      btn.addEventListener('click', function(){ gantiLapisan(Number(btn.getAttribute('data-l'))); });
    })(lap[j]);
  }
  document.getElementById('restart').addEventListener('click', reset);
  reset();
  loop();
})();
`;
  return {
    kind: 'game4d',
    title,
    filename: slug(title, 'game').slice(0, 32) + '-game4d.html',
    html: dokumen(title + ' — Game 4D', p.bg, p.teks, body, script),
    summary: 'Game teka-teki 4 lapisan dimensi: kumpulkan 4 kristal, hindari dinding, buka portal.',
  };
}

/* ── Animasi 3D ────────────────────────────────────────────────────────────── */

export function animation3dHtml(brief: string): StudioEngineResult {
  const title = judulDari(brief, 'Animasi 3D');
  const p = palet(brief);
  const body = [
    '<header><h1>' + esc(title) + '</h1><span class="hint">Animasi 3D real-time di kanvas: rotasi kubus, cincin, dan partikel.</span></header>',
    '<main>',
    '<canvas id="c" width="900" height="560"></canvas>',
    '<div class="bar">',
    '<button id="toggle" type="button">Jeda</button>',
    '<label>Kecepatan <input id="speed" type="range" min="0" max="200" value="100"></label>',
    '<label>Warna <select id="theme"><option value="0">Sian Ungu</option><option value="1">Hijau Biru</option><option value="2">Emas Merah</option></select></label>',
    '</div>',
    '</main>',
  ].join('\n');
  const script = `
(function(){
  var cv = document.getElementById('c');
  var ctx = cv.getContext('2d');
  var W = cv.width, H = cv.height;
  var palettes = [
    ['${p.a}', '${p.b}', '${p.c}'],
    ['#34d399', '#60a5fa', '#f472b6'],
    ['#f59e0b', '#fb7185', '#38bdf8']
  ];
  var theme = 0;
  var running = true;
  var speed = 1;
  var t = 0;
  var verts = [
    [-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],
    [-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]
  ];
  var edges = [[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]];
  var stars = [];
  for (var i = 0; i < 90; i++) {
    stars.push({ x: Math.random() * W, y: Math.random() * H, z: 0.4 + Math.random() * 2, r: 0.6 + Math.random() * 1.8, s: 0.2 + Math.random() * 0.8 });
  }

  function project(x, y, z) {
    var fov = 3.6;
    var scale = fov / (z + 4.2);
    return { x: W / 2 + x * scale * 128, y: H / 2 + y * scale * 128, s: scale };
  }

  function rotate(p, ax, ay, az) {
    var x = p[0], y = p[1], z = p[2];
    var c = Math.cos(ax), s = Math.sin(ax);
    var y1 = y * c - z * s, z1 = y * s + z * c;
    c = Math.cos(ay); s = Math.sin(ay);
    var x1 = x * c + z1 * s, z2 = -x * s + z1 * c;
    c = Math.cos(az); s = Math.sin(az);
    return [x1 * c - y1 * s, x1 * s + y1 * c, z2];
  }

  function draw() {
    if (running) t += 0.012 * speed;
    var pal = palettes[theme];
    var g = ctx.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, W * 0.65);
    g.addColorStop(0, pal[1] + '22');
    g.addColorStop(1, '${p.bg}');
    ctx.fillStyle = '${p.bg}';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    for (var s = 0; s < stars.length; s++) {
      var st = stars[s];
      var sx = (st.x + t * 40 * st.s * st.z) % W;
      if (sx < 0) sx += W;
      ctx.fillStyle = 'rgba(255,255,255,' + (0.2 + 0.5 / st.z) + ')';
      ctx.beginPath();
      ctx.arc(sx, st.y, st.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // cincin orbit
    for (var ring = 0; ring < 3; ring++) {
      ctx.strokeStyle = pal[ring % 3] + '66';
      ctx.lineWidth = 2;
      ctx.beginPath();
      var rx = 150 + ring * 46, ry = 48 + ring * 16;
      for (var a = 0; a <= 64; a++) {
        var ang = a / 64 * Math.PI * 2;
        var ox = Math.cos(ang + t * (1.1 + ring * 0.3)) * rx;
        var oy = Math.sin(ang + t * (0.9 + ring * 0.2)) * ry;
        var pj = project(ox / 128, oy / 128, Math.sin(ang + t) * 0.7);
        if (a === 0) ctx.moveTo(pj.x, pj.y);
        else ctx.lineTo(pj.x, pj.y);
      }
      ctx.stroke();
    }

    var proj = [];
    for (var v = 0; v < verts.length; v++) {
      var r = rotate(verts[v], t * 0.9 + 0.4, t * 1.2, t * 0.35);
      r[2] += Math.sin(t * 1.5) * 0.35;
      proj.push({ p: project(r[0], r[1], r[2]), z: r[2] });
    }
    // isi bidang
    var faces = [[0,1,2,3],[4,5,6,7],[0,1,5,4],[2,3,7,6],[1,2,6,5],[0,3,7,4]];
    var sorted = faces.slice().sort(function(a, b){
      var za = (proj[a[0]].z + proj[a[1]].z + proj[a[2]].z + proj[a[3]].z) / 4;
      var zb = (proj[b[0]].z + proj[b[1]].z + proj[b[2]].z + proj[b[3]].z) / 4;
      return zb - za;
    });
    for (var f = 0; f < sorted.length; f++) {
      var fc = sorted[f];
      ctx.beginPath();
      ctx.moveTo(proj[fc[0]].p.x, proj[fc[0]].p.y);
      for (var q = 1; q < 4; q++) ctx.lineTo(proj[fc[q]].p.x, proj[fc[q]].p.y);
      ctx.closePath();
      ctx.fillStyle = (f % 2 === 0 ? pal[0] : pal[1]) + '2e';
      ctx.fill();
    }
    for (var e = 0; e < edges.length; e++) {
      var ed = edges[e];
      var a1 = proj[ed[0]], a2 = proj[ed[1]];
      ctx.strokeStyle = e % 2 === 0 ? pal[0] : pal[2];
      ctx.lineWidth = Math.max(1.6, 3.2 * (a1.p.s + a2.p.s) * 0.28);
      ctx.beginPath();
      ctx.moveTo(a1.p.x, a1.p.y);
      ctx.lineTo(a2.p.x, a2.p.y);
      ctx.stroke();
    }
    for (var pv = 0; pv < proj.length; pv++) {
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(proj[pv].p.x, proj[pv].p.y, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,.7)';
    ctx.font = '600 14px system-ui, sans-serif';
    ctx.fillText('${esc(title)}', 20, 28);
  }

  function loop() { draw(); requestAnimationFrame(loop); }
  document.getElementById('toggle').addEventListener('click', function(){
    running = !running;
    this.textContent = running ? 'Jeda' : 'Lanjut';
  });
  document.getElementById('speed').addEventListener('input', function(e){ speed = Number(e.target.value) / 100; });
  document.getElementById('theme').addEventListener('change', function(e){ theme = Number(e.target.value); });
  loop();
})();
`;
  return {
    kind: 'animation3d',
    title,
    filename: slug(title, 'animasi').slice(0, 32) + '-animasi3d.html',
    html: dokumen(title + ' — Animasi 3D', p.bg, p.teks, body, script),
    summary: 'Animasi 3D real-time: kubus berputar, cincin orbit, partikel, kontrol jeda, kecepatan, dan warna.',
  };
}

/* ── Animasi 4D ────────────────────────────────────────────────────────────── */

export function animation4dHtml(brief: string): StudioEngineResult {
  const title = judulDari(brief, 'Animasi 4D');
  const p = palet(brief);
  const body = [
    '<header><h1>' + esc(title) + '</h1><span class="hint">Tesseract 4D berputar di empat dimensi lalu diproyeksikan ke layar.</span></header>',
    '<main>',
    '<canvas id="c" width="900" height="560"></canvas>',
    '<div class="bar">',
    '<button id="toggle" type="button">Jeda</button>',
    '<label>Kecepatan <input id="speed" type="range" min="0" max="200" value="100"></label>',
    '<button id="swap" type="button">Ganti Bidang Rotasi</button>',
    '</div>',
    '</main>',
  ].join('\n');
  const script = `
(function(){
  var cv = document.getElementById('c');
  var ctx = cv.getContext('2d');
  var W = cv.width, H = cv.height;
  var running = true;
  var speed = 1;
  var t = 0;
  var mode = 0;
  var pal = ['${p.a}', '${p.b}', '${p.c}', '#f472b6'];

  var v4 = [];
  for (var i = 0; i < 16; i++) {
    v4.push([(i & 1) ? 1 : -1, (i & 2) ? 1 : -1, (i & 4) ? 1 : -1, (i & 8) ? 1 : -1]);
  }
  var e4 = [];
  for (var a = 0; a < 16; a++) {
    for (var b = a + 1; b < 16; b++) {
      var diff = a ^ b;
      if (diff === 1 || diff === 2 || diff === 4 || diff === 8) e4.push([a, b]);
    }
  }
  var trail = [];

  function rotate4(p, angles) {
    var x = p[0], y = p[1], z = p[2], w = p[3];
    var c = Math.cos(angles.xw), s = Math.sin(angles.xw);
    var x1 = x * c - w * s, w1 = x * s + w * c;
    c = Math.cos(angles.yw); s = Math.sin(angles.yw);
    var y1 = y * c - w1 * s, w2 = y * s + w1 * c;
    c = Math.cos(angles.zw); s = Math.sin(angles.zw);
    var z1 = z * c - w2 * s, w3 = z * s + w2 * c;
    c = Math.cos(angles.xy); s = Math.sin(angles.xy);
    var x2 = x1 * c - y1 * s, y2 = x1 * s + y1 * c;
    return [x2, y2, z1, w3];
  }

  function project4(p) {
    var dist = 4.6;
    var k4 = 3.2 / (dist - p[3] * 0.72);
    var x3 = p[0] * k4, y3 = p[1] * k4, z3 = p[2] * k4;
    var k3 = 3.9 / (z3 + 4.3);
    return { x: W / 2 + x3 * k3 * 110, y: H / 2 + y3 * k3 * 110, s: k3, w: p[3] };
  }

  function draw() {
    if (running) t += 0.01 * speed;
    ctx.fillStyle = '${p.bg}';
    ctx.fillRect(0, 0, W, H);
    var bg = ctx.createRadialGradient(W / 2, H / 2, 30, W / 2, H / 2, W * 0.7);
    bg.addColorStop(0, pal[1] + '20');
    bg.addColorStop(1, '${p.bg}');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    var angles;
    if (mode === 0) angles = { xw: t * 0.9, yw: t * 0.6, zw: t * 0.45, xy: t * 0.3 };
    else if (mode === 1) angles = { xw: t * 1.4, yw: -t * 0.8, zw: t * 0.5, xy: 0 };
    else angles = { xw: t * 0.5, yw: t * 1.1, zw: t * 0.9, xy: t * 0.2 };

    var proj = v4.map(function(v){ return project4(rotate4(v, angles)); });

    trail.push({ pts: proj.map(function(q){ return { x: q.x, y: q.y }; }), life: 1 });
    if (trail.length > 22) trail.shift();
    for (var tr = 0; tr < trail.length; tr++) {
      var item = trail[tr];
      var alpha = (tr + 1) / trail.length * 0.16;
      ctx.strokeStyle = pal[2] + Math.round(alpha * 255).toString(16).padStart(2, '0');
      ctx.lineWidth = 1;
      for (var te = 0; te < e4.length; te++) {
        var et = e4[te];
        ctx.beginPath();
        ctx.moveTo(item.pts[et[0]].x, item.pts[et[0]].y);
        ctx.lineTo(item.pts[et[1]].x, item.pts[et[1]].y);
        ctx.stroke();
      }
    }

    for (var e = 0; e < e4.length; e++) {
      var ed = e4[e];
      var pa = proj[ed[0]], pb = proj[ed[1]];
      var depth = (pa.w + pb.w) / 2;
      var col = depth > 0 ? pal[0] : pal[1];
      ctx.strokeStyle = col;
      ctx.lineWidth = Math.max(1.2, 2.8 * (pa.s + pb.s) * 0.26);
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
      ctx.stroke();
    }
    for (var v = 0; v < proj.length; v++) {
      var q = proj[v];
      ctx.fillStyle = q.w > 0 ? pal[2] : '#ffffff';
      ctx.beginPath();
      ctx.arc(q.x, q.y, Math.max(2.2, 4.4 * q.s * 0.3), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,.72)';
    ctx.font = '600 14px system-ui, sans-serif';
    ctx.fillText('${esc(title)} — ' + (mode === 0 ? 'XW/YW/ZW' : mode === 1 ? 'XW cepat' : 'YW/ZW'), 20, 28);
    ctx.fillText('Tesseract: 16 titik · 32 rusuk · 4 dimensi', 20, 50);
  }

  function loop() { draw(); requestAnimationFrame(loop); }
  document.getElementById('toggle').addEventListener('click', function(){
    running = !running;
    this.textContent = running ? 'Jeda' : 'Lanjut';
  });
  document.getElementById('speed').addEventListener('input', function(e){ speed = Number(e.target.value) / 100; });
  document.getElementById('swap').addEventListener('click', function(){ mode = (mode + 1) % 3; });
  loop();
})();
`;
  return {
    kind: 'animation4d',
    title,
    filename: slug(title, 'animasi').slice(0, 32) + '-animasi4d.html',
    html: dokumen(title + ' — Animasi 4D', p.bg, p.teks, body, script),
    summary: 'Animasi tesseract 4D real-time dengan proyeksi ke 2D, jejak gerak, kontrol jeda, kecepatan, dan bidang rotasi.',
  };
}

export function studioEngineHtml(kind: StudioEngineKind, brief: string): StudioEngineResult {
  if (kind === 'game2d') return game2dHtml(brief);
  if (kind === 'game4d') return game4dHtml(brief);
  if (kind === 'animation3d') return animation3dHtml(brief);
  return animation4dHtml(brief);
}
