/**
 * Template siap pakai untuk Studio Website & Studio Aplikasi.
 * HTML berdiri sendiri: tanpa server, tanpa library luar, bisa langsung dipratinjau dan diekspor
 * memakai alur proyek Studio Aplikasi yang sudah ada (pratinjau, uji otomatis, unduh HTML/PWA).
 */
export interface ReadyTemplate {
  id: 'marketplace' | 'pemerintah' | 'claude-chat' | 'emergen';
  name: string;
  blurb: string;
  highlights: string[];
  prompt: string;
  html: string;
}

const MARKETPLACE_HTML = `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="PasarKita — template marketplace dengan katalog, keranjang, kupon, ongkir, checkout, dan riwayat pesanan.">
<title>PasarKita — Marketplace Lokal</title>
<style>
:root{--bg:#f7f7f5;--card:#ffffff;--ink:#1f2328;--muted:#5b6470;--line:#e4e2dc;--brand:#e8590c;--brand-dark:#c2410c;--soft:#fff3e8;--ok:#15803d;--err:#b91c1c;--radius:14px}
*{box-sizing:border-box}
html{scroll-behavior:smooth}
body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;background:var(--bg);color:var(--ink);line-height:1.5}
img{max-width:100%}
button,input,select,textarea{font:inherit}
button{cursor:pointer}
.skip{position:absolute;top:8px;left:8px;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0;background:#111;color:#fff;border-radius:8px;z-index:99}
.skip:focus{width:auto;height:auto;margin:0;padding:10px 14px;overflow:visible;clip:auto}
.wrap{width:100%;max-width:1120px;margin:0 auto;padding:0 16px}
.top{background:var(--card);border-bottom:1px solid var(--line);position:sticky;top:0;z-index:20}
.topbar{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 0}
.brand{display:flex;align-items:center;gap:10px;min-width:0}
.logo{display:grid;place-items:center;width:40px;height:40px;border-radius:12px;background:var(--brand);color:#fff;font-weight:800;flex:none}
.brand strong{display:block;font-size:17px;line-height:1.2}
.brand small{display:block;color:var(--muted);font-size:12px}
.cart-btn{border:1px solid var(--line);background:var(--soft);color:var(--brand-dark);font-weight:700;padding:9px 14px;border-radius:999px;display:inline-flex;align-items:center;gap:8px;min-height:42px}
.cart-btn:hover{background:#ffe4cc}
#jumlah-keranjang{background:var(--brand);color:#fff;border-radius:999px;min-width:24px;padding:1px 7px;text-align:center;font-size:12px}
main{padding:20px 0 40px}
.hero{display:grid;grid-template-columns:1fr;gap:14px;background:linear-gradient(135deg,#1f2328,#3d2b1f);color:#fff;border-radius:20px;padding:24px;margin-bottom:22px}
.eyebrow{margin:0 0 6px;color:#ffc699;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.12em}
.hero h1{margin:0;font-size:clamp(24px,4vw,36px);line-height:1.15;letter-spacing:-.02em}
.hero p{margin:10px 0 0;color:#e7dcd2;max-width:60ch}
.promo{align-self:start;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.2);border-radius:var(--radius);padding:12px 14px;font-size:14px}
.promo strong{color:#ffd7b8}
section{margin-bottom:24px}
.section-head{display:flex;flex-wrap:wrap;align-items:end;justify-content:space-between;gap:8px;margin-bottom:10px}
h2{margin:0;font-size:20px;letter-spacing:-.01em}
.muted{color:var(--muted);font-size:13px}
.filters{display:grid;grid-template-columns:1fr;gap:10px;margin-bottom:14px}
input[type=search],input[type=text],input[type=tel],input[type=email],select,textarea{width:100%;border:1px solid var(--line);border-radius:10px;padding:10px 12px;background:#fff;color:var(--ink);min-height:44px}
input:focus-visible,select:focus-visible,textarea:focus-visible,button:focus-visible,a:focus-visible{outline:3px solid #f59e0b;outline-offset:2px}
textarea{resize:vertical}
.grid-produk{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.produk{background:var(--card);border:1px solid var(--line);border-radius:var(--radius);padding:12px;display:flex;flex-direction:column;gap:8px;min-width:0}
.produk .ikon{font-size:30px;line-height:1;background:var(--soft);border-radius:12px;width:56px;height:56px;display:grid;place-items:center}
.produk h3{margin:0;font-size:14px;line-height:1.3}
.produk .kategori{font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:.06em;font-weight:700}
.produk .harga{font-weight:800;color:var(--brand-dark);font-size:15px}
.produk .stok{font-size:12px;color:var(--muted)}
.produk button{margin-top:auto;border:0;background:var(--brand);color:#fff;font-weight:700;border-radius:10px;padding:10px;min-height:42px}
.produk button:hover{background:var(--brand-dark)}
.produk button:disabled{background:#c9c7c1;cursor:not-allowed}
.panel{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:16px}
.table-wrap{overflow-x:auto;margin-top:10px}
table{width:100%;border-collapse:collapse;min-width:520px}
th,td{text-align:left;padding:9px 8px;border-bottom:1px solid var(--line);font-size:13px;vertical-align:middle}
th{font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted)}
td.num,th.num{text-align:right;white-space:nowrap}
.qty{display:inline-flex;align-items:center;gap:6px}
.qty button{width:32px;height:32px;border-radius:8px;border:1px solid var(--line);background:#fff;font-weight:700}
.hapus{border:0;background:transparent;color:var(--err);font-size:12px;text-decoration:underline;padding:4px}
.ringkasan{margin-top:14px;display:grid;gap:10px;max-width:440px;margin-left:auto}
.kupon-row{display:grid;grid-template-columns:1fr;gap:6px}
.ringkasan dl{display:grid;grid-template-columns:1fr auto;gap:6px 12px;margin:4px 0 0;font-size:14px}
.ringkasan dt{color:var(--muted)}
.ringkasan dd{margin:0;text-align:right;font-variant-numeric:tabular-nums}
.ringkasan .total{font-size:20px;font-weight:800;color:var(--brand-dark)}
#form-checkout{display:grid;gap:6px;margin-top:8px}
#form-checkout label{font-size:13px;font-weight:600;margin-top:8px}
#form-checkout button{margin-top:14px;border:0;background:var(--brand);color:#fff;font-weight:800;border-radius:12px;padding:12px 18px;min-height:46px}
#form-checkout button:hover{background:var(--brand-dark)}
.error{color:var(--err);font-size:13px;margin:6px 0 0}
.ok{color:var(--ok);font-weight:600}
.struk{margin-top:14px;border:1px dashed var(--brand);background:var(--soft);border-radius:12px;padding:14px;font-size:13px}
.struk h3{margin:0 0 6px;font-size:16px}
.struk ul{margin:6px 0;padding-left:18px}
.riwayat{display:grid;gap:10px;margin-top:10px}
.order{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px;display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between}
.order small{display:block;color:var(--muted);font-size:12px}
.badge{display:inline-block;font-size:11px;font-weight:700;padding:3px 9px;border-radius:999px;background:#dcfce7;color:#166534}
.badge.batal{background:#fee2e2;color:#991b1b}
.order button{border:1px solid var(--line);background:#fff;border-radius:9px;padding:7px 12px;min-height:38px;font-size:12px;color:var(--err)}
.order button:disabled{color:#9ca3af;cursor:not-allowed}
footer{border-top:1px solid var(--line);padding:18px 0;color:var(--muted);font-size:12px}
.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);border:0}
[hidden]{display:none!important}
@media (min-width:640px){.filters{grid-template-columns:1fr 220px}.grid-produk{grid-template-columns:repeat(3,minmax(0,1fr))}.hero{grid-template-columns:1.6fr 1fr;align-items:center}.kupon-row{grid-template-columns:auto 1fr auto;align-items:center;gap:8px}}
@media (min-width:960px){.grid-produk{grid-template-columns:repeat(4,minmax(0,1fr))}}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
</style>
</head>
<body>
<a class="skip" href="#katalog">Lewati ke katalog produk</a>
<header class="top">
  <div class="wrap topbar">
    <div class="brand"><span class="logo" aria-hidden="true">PK</span><div><strong>PasarKita</strong><small>Toko lokal, kirim cepat</small></div></div>
    <button type="button" class="cart-btn" id="tombol-keranjang" aria-label="Lihat keranjang belanja">Keranjang <span id="jumlah-keranjang" aria-live="polite">0</span></button>
  </div>
</header>
<main class="wrap">
  <section class="hero" aria-label="Sorotan toko">
    <div>
      <p class="eyebrow">Marketplace lokal</p>
      <h1>Belanja kebutuhan harian dari penjual di sekitar Anda.</h1>
      <p>Katalog lengkap, keranjang, kupon, pilihan pengiriman, dan checkout satu halaman. Data tersimpan di perangkat ini.</p>
    </div>
    <div class="promo">Pakai kupon <strong>HEMAT10</strong> untuk potongan 10% dari subtotal.</div>
  </section>

  <section aria-labelledby="judul-katalog">
    <div class="section-head"><h2 id="judul-katalog">Katalog produk</h2><span class="muted" id="info-produk" aria-live="polite"></span></div>
    <div class="filters">
      <div><label class="sr-only" for="cari">Cari produk</label><input id="cari" type="search" placeholder="Cari produk atau kategori…" autocomplete="off"></div>
      <div><label class="sr-only" for="kategori">Filter kategori</label><select id="kategori"><option value="">Semua kategori</option></select></div>
    </div>
    <div id="katalog" class="grid-produk"></div>
    <p id="katalog-kosong" class="muted" hidden>Produk tidak ditemukan. Coba kata kunci lain atau pilih semua kategori.</p>
    <p id="pesan-katalog" class="error" role="status" hidden></p>
  </section>

  <section id="keranjang" class="panel" aria-labelledby="judul-keranjang">
    <h2 id="judul-keranjang">Keranjang belanja</h2>
    <div class="table-wrap">
      <table id="tabel-keranjang">
        <thead><tr><th>Produk</th><th>Qty</th><th class="num">Harga</th><th class="num">Jumlah</th><th>Aksi</th></tr></thead>
        <tbody></tbody>
      </table>
    </div>
    <p id="keranjang-kosong" class="muted">Keranjang masih kosong. Tekan “Tambah” pada produk untuk memulai.</p>
    <div class="ringkasan">
      <div class="kupon-row">
        <label for="kupon">Kupon</label>
        <input id="kupon" type="text" placeholder="Contoh: HEMAT10" autocomplete="off">
        <span id="pesan-kupon" class="muted" aria-live="polite">Masukkan kode lalu lihat total diperbarui.</span>
      </div>
      <label for="ongkir">Pengiriman</label>
      <select id="ongkir">
        <option value="15000">Reguler — Rp15.000</option>
        <option value="25000">Kilat — Rp25.000</option>
        <option value="0">Ambil sendiri — Gratis</option>
      </select>
      <dl>
        <dt>Subtotal</dt><dd id="subtotal">Rp0</dd>
        <dt>Diskon</dt><dd id="diskon">Rp0</dd>
        <dt>Ongkir</dt><dd id="ongkir-tampil">Rp0</dd>
        <dt class="total">Total</dt><dd class="total" id="total">Rp0</dd>
      </dl>
    </div>
  </section>

  <section id="checkout" class="panel" aria-labelledby="judul-checkout">
    <h2 id="judul-checkout">Checkout</h2>
    <p class="muted">Isi data penerima. Pesanan tersimpan di riwayat dan stok produk ikut berkurang.</p>
    <form id="form-checkout" novalidate>
      <label for="nama">Nama penerima</label>
      <input id="nama" type="text" autocomplete="name" placeholder="Nama lengkap">
      <label for="hp">Nomor HP</label>
      <input id="hp" type="tel" inputmode="tel" autocomplete="tel" placeholder="08xx xxxx xxxx">
      <label for="alamat">Alamat lengkap</label>
      <textarea id="alamat" rows="2" placeholder="Jalan, nomor rumah, kelurahan, kota"></textarea>
      <button type="submit">Buat Pesanan</button>
      <p id="pesan-checkout" class="error" role="alert" hidden></p>
    </form>
    <div id="struk" class="struk" aria-live="polite" hidden></div>
  </section>

  <section aria-labelledby="judul-riwayat">
    <div class="section-head"><h2 id="judul-riwayat">Riwayat pesanan</h2><span class="muted" id="info-riwayat"></span></div>
    <div id="riwayat-pesanan" class="riwayat"></div>
    <p id="riwayat-kosong" class="muted">Belum ada pesanan.</p>
  </section>
</main>
<footer><div class="wrap">PasarKita — template marketplace lokal. Data disimpan di localStorage peramban ini; bukan toko sungguhan dan tidak memproses pembayaran.</div></footer>
<script>
(function () {
  'use strict';
  var PRODUK_AWAL = [
    { id: 'p1', nama: 'Kopi Susu Gula Aren 1L', harga: 68000, kategori: 'Minuman', stok: 12, ikon: '🥤' },
    { id: 'p2', nama: 'Biji Kopi Lokal 250g', harga: 45000, kategori: 'Minuman', stok: 18, ikon: '☕' },
    { id: 'p3', nama: 'Roti Sobek Cokelat', harga: 22000, kategori: 'Makanan', stok: 9, ikon: '🍞' },
    { id: 'p4', nama: 'Keripik Pisang Asin', harga: 18000, kategori: 'Camilan', stok: 25, ikon: '🍌' },
    { id: 'p5', nama: 'Sambal Botol 200g', harga: 27000, kategori: 'Makanan', stok: 14, ikon: '🌶️' },
    { id: 'p6', nama: 'Tote Bag Kanvas', harga: 55000, kategori: 'Gaya Hidup', stok: 7, ikon: '👜' },
    { id: 'p7', nama: 'Lilin Aromaterapi 100g', harga: 39000, kategori: 'Gaya Hidup', stok: 6, ikon: '🕯️' },
    { id: 'p8', nama: 'Paket Oleh-oleh Khas', harga: 89000, kategori: 'Camilan', stok: 8, ikon: '🎁' }
  ];
  var KUNCI = 'pasar-kita-v1';
  var state = { produk: PRODUK_AWAL.map(function (p) { return Object.assign({}, p); }), cart: {}, orders: [], kupon: '', ongkir: '15000', checkout: { nama: '', hp: '', alamat: '' } };
  try {
    var simpanan = JSON.parse(localStorage.getItem(KUNCI) || 'null');
    if (simpanan && Array.isArray(simpanan.produk)) {
      state.produk = simpanan.produk;
      state.cart = simpanan.cart && typeof simpanan.cart === 'object' ? simpanan.cart : {};
      state.orders = Array.isArray(simpanan.orders) ? simpanan.orders : [];
      state.kupon = typeof simpanan.kupon === 'string' ? simpanan.kupon : '';
      state.ongkir = typeof simpanan.ongkir === 'string' ? simpanan.ongkir : '15000';
      if (simpanan.checkout && typeof simpanan.checkout === 'object') {
        state.checkout = {
          nama: String(simpanan.checkout.nama || ''),
          hp: String(simpanan.checkout.hp || ''),
          alamat: String(simpanan.checkout.alamat || '')
        };
      }
    }
  } catch (e) {}
  function el(id) { return document.getElementById(id); }
  function simpan() { try { localStorage.setItem(KUNCI, JSON.stringify(state)); } catch (e) {} }
  function rupiah(n) { return 'Rp' + Math.round(n).toLocaleString('id-ID'); }
  function cariProduk(id) { for (var i = 0; i < state.produk.length; i++) if (state.produk[i].id === id) return state.produk[i]; return null; }
  function jumlahItem() { var n = 0; for (var id in state.cart) if (state.cart[id] > 0) n += state.cart[id]; return n; }
  function isiKategori() {
    var sel = el('kategori'); var ada = {}; var i;
    for (i = 0; i < state.produk.length; i++) ada[state.produk[i].kategori] = true;
    var sekarang = sel.value;
    sel.innerHTML = '';
    var optSemua = document.createElement('option'); optSemua.value = ''; optSemua.textContent = 'Semua kategori'; sel.appendChild(optSemua);
    Object.keys(ada).sort().forEach(function (k) { var o = document.createElement('option'); o.value = k; o.textContent = k; sel.appendChild(o); });
    sel.value = ada[sekarang] ? sekarang : '';
  }
  function renderKatalog() {
    var q = el('cari').value.trim().toLowerCase();
    var kat = el('kategori').value;
    var grid = el('katalog'); grid.innerHTML = '';
    var cocok = state.produk.filter(function (p) {
      var teks = (p.nama + ' ' + p.kategori).toLowerCase();
      return (!q || teks.indexOf(q) >= 0) && (!kat || p.kategori === kat);
    });
    cocok.forEach(function (p) {
      var kartu = document.createElement('article'); kartu.className = 'produk';
      var ikon = document.createElement('div'); ikon.className = 'ikon'; ikon.setAttribute('aria-hidden', 'true'); ikon.textContent = p.ikon;
      var k = document.createElement('div'); k.className = 'kategori'; k.textContent = p.kategori;
      var h = document.createElement('h3'); h.textContent = p.nama;
      var hr = document.createElement('div'); hr.className = 'harga'; hr.textContent = rupiah(p.harga);
      var st = document.createElement('div'); st.className = 'stok'; st.textContent = p.stok > 0 ? 'Stok ' + p.stok : 'Stok habis';
      var btn = document.createElement('button'); btn.type = 'button'; btn.textContent = 'Tambah'; btn.setAttribute('data-tambah', p.id);
      btn.setAttribute('aria-label', 'Tambah ' + p.nama + ' ke keranjang'); btn.disabled = p.stok <= 0;
      kartu.appendChild(ikon); kartu.appendChild(k); kartu.appendChild(h); kartu.appendChild(hr); kartu.appendChild(st); kartu.appendChild(btn);
      grid.appendChild(kartu);
    });
    el('katalog-kosong').hidden = cocok.length > 0;
    el('info-produk').textContent = 'Menampilkan ' + cocok.length + ' dari ' + state.produk.length + ' produk';
  }
  function hitung() {
    var subtotal = 0;
    for (var id in state.cart) { var p = cariProduk(id); if (p && state.cart[id] > 0) subtotal += p.harga * state.cart[id]; }
    var kode = el('kupon').value.trim().toUpperCase();
    state.kupon = kode;
    var diskon = kode === 'HEMAT10' ? Math.round(subtotal * 0.1) : 0;
    if (kode && kode !== 'HEMAT10') el('pesan-kupon').textContent = 'Kode kupon tidak dikenal. Coba HEMAT10.';
    else if (kode === 'HEMAT10') el('pesan-kupon').textContent = 'Kupon HEMAT10 aktif: potongan 10%.';
    else el('pesan-kupon').textContent = 'Masukkan kode lalu lihat total diperbarui.';
    var ongkir = Number(el('ongkir').value) || 0;
    state.ongkir = String(ongkir);
    el('subtotal').textContent = rupiah(subtotal);
    el('diskon').textContent = '−' + rupiah(diskon);
    el('ongkir-tampil').textContent = rupiah(ongkir);
    el('total').textContent = rupiah(Math.max(0, subtotal - diskon + ongkir));
    simpan();
    return { subtotal: subtotal, diskon: diskon, ongkir: ongkir, total: Math.max(0, subtotal - diskon + ongkir) };
  }
  function renderKeranjang() {
    var tbody = el('tabel-keranjang').querySelector('tbody'); tbody.innerHTML = '';
    var ids = Object.keys(state.cart);
    ids.forEach(function (id) {
      var p = cariProduk(id); var qty = state.cart[id];
      if (!p || qty <= 0) return;
      var tr = document.createElement('tr');
      var tdNama = document.createElement('td'); tdNama.textContent = p.nama;
      var tdQty = document.createElement('td'); var kotak = document.createElement('span'); kotak.className = 'qty';
      var kurang = document.createElement('button'); kurang.type = 'button'; kurang.textContent = '−'; kurang.setAttribute('data-aksi', 'kurang'); kurang.setAttribute('data-id', id); kurang.setAttribute('aria-label', 'Kurangi ' + p.nama);
      var angka = document.createElement('span'); angka.textContent = String(qty);
      var tambah = document.createElement('button'); tambah.type = 'button'; tambah.textContent = '+'; tambah.setAttribute('data-aksi', 'tambah'); tambah.setAttribute('data-id', id); tambah.setAttribute('aria-label', 'Tambah ' + p.nama); tambah.disabled = qty >= p.stok;
      kotak.appendChild(kurang); kotak.appendChild(angka); kotak.appendChild(tambah); tdQty.appendChild(kotak);
      var tdHarga = document.createElement('td'); tdHarga.className = 'num'; tdHarga.textContent = rupiah(p.harga);
      var tdJumlah = document.createElement('td'); tdJumlah.className = 'num'; tdJumlah.textContent = rupiah(p.harga * qty);
      var tdAksi = document.createElement('td'); var hapus = document.createElement('button'); hapus.type = 'button'; hapus.className = 'hapus'; hapus.textContent = 'Hapus'; hapus.setAttribute('data-aksi', 'hapus'); hapus.setAttribute('data-id', id);
      tdAksi.appendChild(hapus);
      tr.appendChild(tdNama); tr.appendChild(tdQty); tr.appendChild(tdHarga); tr.appendChild(tdJumlah); tr.appendChild(tdAksi); tbody.appendChild(tr);
    });
    el('keranjang-kosong').hidden = ids.length > 0;
    el('jumlah-keranjang').textContent = String(jumlahItem());
    hitung();
    simpan();
  }
  function renderRiwayat() {
    var wadah = el('riwayat-pesanan'); wadah.innerHTML = '';
    el('info-riwayat').textContent = state.orders.length ? state.orders.length + ' pesanan' : '';
    el('riwayat-kosong').hidden = state.orders.length > 0;
    state.orders.slice().reverse().forEach(function (o) {
      var kartu = document.createElement('article'); kartu.className = 'order';
      var kiri = document.createElement('div');
      var judul = document.createElement('strong'); judul.textContent = o.id + ' · ' + rupiah(o.total);
      var detail = document.createElement('small'); detail.textContent = o.tanggal + ' · ' + o.nama + ' · ' + o.items.reduce(function (s, it) { return s + it.qty; }, 0) + ' barang';
      kiri.appendChild(judul); kiri.appendChild(detail);
      var kanan = document.createElement('div');
      var badge = document.createElement('span'); badge.className = 'badge' + (o.status === 'Dibatalkan' ? ' batal' : ''); badge.textContent = o.status;
      kanan.appendChild(badge);
      if (o.status === 'Diproses') {
        var batal = document.createElement('button'); batal.type = 'button'; batal.textContent = 'Batalkan'; batal.setAttribute('data-batal', o.id);
        kanan.appendChild(document.createTextNode(' ')); kanan.appendChild(batal);
      }
      kartu.appendChild(kiri); kartu.appendChild(kanan); wadah.appendChild(kartu);
    });
  }
  function pesanKatalog(teks) { var p = el('pesan-katalog'); p.textContent = teks; p.hidden = !teks; }
  function tambahKeKeranjang(id) {
    var p = cariProduk(id); if (!p) return;
    var qty = state.cart[id] || 0;
    if (qty >= p.stok) { pesanKatalog('Stok ' + p.nama + ' tidak cukup.'); return; }
    pesanKatalog('');
    state.cart[id] = qty + 1;
    renderKeranjang();
  }
  el('katalog').addEventListener('click', function (e) {
    var t = e.target.closest('[data-tambah]'); if (t) tambahKeKeranjang(t.getAttribute('data-tambah'));
  });
  el('tabel-keranjang').addEventListener('click', function (e) {
    var t = e.target.closest('[data-aksi]'); if (!t) return;
    var id = t.getAttribute('data-id'); var aksi = t.getAttribute('data-aksi'); var p = cariProduk(id); if (!p) return;
    if (aksi === 'tambah') { if ((state.cart[id] || 0) < p.stok) state.cart[id] = (state.cart[id] || 0) + 1; }
    else if (aksi === 'kurang') { state.cart[id] = (state.cart[id] || 0) - 1; if (state.cart[id] <= 0) delete state.cart[id]; }
    else if (aksi === 'hapus') delete state.cart[id];
    renderKeranjang();
  });
  el('cari').addEventListener('input', renderKatalog);
  el('kategori').addEventListener('change', renderKatalog);
  el('kupon').addEventListener('input', hitung);
  el('ongkir').addEventListener('change', hitung);
  el('tombol-keranjang').addEventListener('click', function () { el('keranjang').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
  el('form-checkout').addEventListener('submit', function (e) {
    e.preventDefault();
    var pesan = el('pesan-checkout');
    var nama = el('nama').value.trim(); var hp = el('hp').value.trim(); var alamat = el('alamat').value.trim();
    if (!jumlahItem()) { pesan.textContent = 'Keranjang masih kosong. Tambah produk dulu sebelum membuat pesanan.'; pesan.hidden = false; el('nama').focus(); return; }
    if (nama.length < 2) { pesan.textContent = 'Nama penerima wajib diisi minimal 2 huruf.'; pesan.hidden = false; el('nama').focus(); return; }
    if (!/^[0-9+\\-\\s]{8,18}$/.test(hp)) { pesan.textContent = 'Nomor HP tidak valid. Gunakan angka 8–18 digit.'; pesan.hidden = false; el('hp').focus(); return; }
    if (alamat.length < 6) { pesan.textContent = 'Alamat terlalu singkat. Tulis jalan, nomor rumah, dan kota.'; pesan.hidden = false; el('alamat').focus(); return; }
    var total = hitung();
    var items = [];
    for (var id in state.cart) {
      var p = cariProduk(id); var qty = state.cart[id];
      if (!p || qty <= 0) continue;
      items.push({ id: p.id, nama: p.nama, qty: qty, harga: p.harga });
      p.stok = Math.max(0, p.stok - qty);
    }
    var now = new Date();
    var nomor = 'PK-' + String(now.getFullYear()).slice(2) + String(now.getMonth() + 1).padStart(2, '0') + String(now.getDate()).padStart(2, '0') + '-' + String(Date.now()).slice(-4);
    var order = { id: nomor, tanggal: now.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }), nama: nama, hp: hp, alamat: alamat, items: items, ongkir: total.ongkir, diskon: total.diskon, total: total.total, status: 'Diproses' };
    state.orders.push(order);
    state.cart = {}; state.kupon = '';
    state.checkout = { nama: '', hp: '', alamat: '' };
    el('kupon').value = '';
    el('form-checkout').reset();
    pesan.hidden = true;
    var struk = el('struk'); struk.innerHTML = '';
    var h = document.createElement('h3'); h.textContent = 'Pesanan berhasil: ' + order.id;
    var info = document.createElement('div'); info.textContent = order.tanggal + ' · ' + order.nama + ' · ' + order.alamat;
    var ul = document.createElement('ul');
    order.items.forEach(function (it) { var li = document.createElement('li'); li.textContent = it.nama + ' × ' + it.qty + ' = ' + rupiah(it.harga * it.qty); ul.appendChild(li); });
    var tot = document.createElement('div'); tot.innerHTML = '<strong>Total dibayar: ' + rupiah(order.total) + '</strong> (ongkir ' + rupiah(order.ongkir) + ', diskon ' + rupiah(order.diskon) + ')';
    struk.appendChild(h); struk.appendChild(info); struk.appendChild(ul); struk.appendChild(tot); struk.hidden = false;
    renderKatalog(); renderKeranjang(); renderRiwayat();
  });
  el('riwayat-pesanan').addEventListener('click', function (e) {
    var t = e.target.closest('[data-batal]'); if (!t) return;
    var id = t.getAttribute('data-batal');
    for (var i = 0; i < state.orders.length; i++) {
      var o = state.orders[i];
      if (o.id !== id || o.status !== 'Diproses') continue;
      o.items.forEach(function (it) { var p = cariProduk(it.id); if (p) p.stok += it.qty; });
      o.status = 'Dibatalkan';
    }
    simpan(); renderKatalog(); renderRiwayat();
  });
  ['nama', 'hp', 'alamat'].forEach(function (id) {
    el(id).addEventListener('input', function () {
      state.checkout[id] = el(id).value;
      simpan();
    });
  });
  el('nama').value = state.checkout.nama || '';
  el('hp').value = state.checkout.hp || '';
  el('alamat').value = state.checkout.alamat || '';
  el('ongkir').value = state.ongkir;
  el('kupon').value = state.kupon || '';
  isiKategori(); renderKatalog(); renderKeranjang(); renderRiwayat();
})();
</script>
</body>
</html>`;

const PEMERINTAH_HTML = `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="Portal Layanan Warga — template aplikasi pemerintah dengan formulir layanan, nomor tiket, cek status, dan aksesibilitas.">
<title>Portal Layanan Warga — Desa Sukamaju</title>
<style>
:root{--bg:#f2f5f9;--card:#ffffff;--ink:#0f172a;--muted:#475569;--line:#cbd5e1;--brand:#1d4ed8;--brand-dark:#1e3a8a;--soft:#e8efff;--ok:#166534;--ok-bg:#dcfce7;--err:#b91c1c;--err-bg:#fee2e2;--radius:14px}
*{box-sizing:border-box}
html{scroll-behavior:smooth}
body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;background:var(--bg);color:var(--ink);line-height:1.6;font-size:16px}
button,input,select,textarea{font:inherit}
button{cursor:pointer}
a{color:var(--brand-dark)}
.skip{position:absolute;top:8px;left:8px;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0;background:#0f172a;color:#fff;border-radius:8px;z-index:99;font-weight:700}
.skip:focus{width:auto;height:auto;margin:0;padding:10px 14px;overflow:visible;clip:auto}
.wrap{width:100%;max-width:1080px;margin:0 auto;padding:0 16px}
header.top{background:var(--brand-dark);color:#fff}
.topbar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;padding:14px 0}
.brand{display:flex;align-items:center;gap:12px;min-width:0}
.logo{width:44px;height:44px;border-radius:12px;background:#fff;color:var(--brand-dark);display:grid;place-items:center;font-weight:800;font-size:18px;flex:none}
.brand strong{display:block;font-size:17px;line-height:1.25}
.brand small{display:block;color:#dbeafe;font-size:12px}
nav.topnav{display:flex;flex-wrap:wrap;gap:4px}
nav.topnav a{color:#fff;text-decoration:none;padding:9px 12px;border-radius:9px;font-size:14px;font-weight:600;min-height:42px;display:inline-flex;align-items:center}
nav.topnav a:hover,nav.topnav a:focus-visible{background:rgba(255,255,255,.16);text-decoration:underline}
.intro{background:linear-gradient(135deg,#1d4ed8,#1e3a8a);color:#fff;padding:26px 0 30px}
.intro h1{margin:0 0 8px;font-size:clamp(24px,4vw,34px);line-height:1.15;letter-spacing:-.02em}
.intro p{margin:0;max-width:65ch;color:#dbeafe}
main{padding:22px 0 40px}
section{margin-bottom:26px}
.panel{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:18px}
h2{margin:0 0 6px;font-size:21px;letter-spacing:-.01em}
h3{margin:0 0 6px;font-size:16px}
.muted{color:var(--muted);font-size:14px}
.layanan-grid{display:grid;grid-template-columns:1fr;gap:12px;margin-top:12px}
.layanan{border:1px solid var(--line);border-radius:var(--radius);padding:14px;background:#fbfdff}
.layanan p{margin:0;font-size:14px;color:var(--muted)}
.grid-form{display:grid;grid-template-columns:1fr;gap:14px}
.field{display:flex;flex-direction:column;gap:5px;min-width:0}
.field label{font-weight:700;font-size:14px}
.field .hint{font-size:12.5px;color:var(--muted)}
input[type=text],input[type=email],input[type=tel],input[type=search],select,textarea{width:100%;border:1.5px solid #94a3b8;border-radius:10px;padding:11px 12px;background:#fff;color:var(--ink);min-height:46px}
textarea{resize:vertical}
input:focus-visible,select:focus-visible,textarea:focus-visible,button:focus-visible,a:focus-visible{outline:3px solid #f59e0b;outline-offset:2px}
[aria-invalid="true"]{border-color:var(--err);background:#fff7f7}
.check{display:flex;align-items:flex-start;gap:10px;font-size:14px}
.check input{width:22px;height:22px;margin-top:3px;flex:none}
.aksi{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-top:6px}
.btn{border:0;border-radius:11px;padding:12px 18px;font-weight:800;min-height:46px;font-size:15px}
.btn-primary{background:var(--brand);color:#fff}
.btn-primary:hover{background:var(--brand-dark)}
.btn-ghost{background:#fff;color:var(--brand-dark);border:1.5px solid var(--brand)}
.btn-ghost:hover{background:var(--soft)}
.galat{background:var(--err-bg);border:1.5px solid var(--err);color:#7f1d1d;border-radius:12px;padding:12px 14px;margin-bottom:14px;font-size:14px}
.galat:focus{outline:3px solid #f59e0b;outline-offset:2px}
.galat ul{margin:6px 0 0;padding-left:20px}
.ok-box{background:var(--ok-bg);border:1.5px solid #16a34a;color:#14532d;border-radius:12px;padding:12px 14px;font-size:14px;margin-top:12px}
.tiket{font-size:22px;font-weight:800;letter-spacing:.02em;color:var(--ok)}
.table-wrap{overflow-x:auto;margin-top:12px}
table{width:100%;border-collapse:collapse;min-width:620px}
th,td{text-align:left;padding:10px 8px;border-bottom:1px solid var(--line);font-size:14px;vertical-align:top}
th{font-size:12px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted)}
.badge{display:inline-block;font-size:12px;font-weight:700;padding:3px 10px;border-radius:999px;background:var(--soft);color:var(--brand-dark);white-space:nowrap}
.cari-row{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-top:10px}
.cari-row input{flex:1 1 220px}
.lacak-grid{display:grid;grid-template-columns:1fr;gap:10px;margin-top:10px}
.hasil-lacak{background:#f8fafc;border:1px solid var(--line);border-radius:12px;padding:14px;margin-top:12px;font-size:14px}
.langkah{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0 0;padding:0;list-style:none}
.langkah li{padding:5px 10px;border-radius:999px;font-size:12.5px;font-weight:700;background:#e2e8f0;color:#475569}
.langkah li.aktif{background:var(--brand);color:#fff}
footer{border-top:1px solid var(--line);background:#fff;padding:18px 0;color:var(--muted);font-size:13px}
[hidden]{display:none!important}
@media (min-width:680px){.layanan-grid{grid-template-columns:repeat(3,minmax(0,1fr))}.grid-form{grid-template-columns:1fr 1fr}.grid-form .penuh{grid-column:1/-1}.lacak-grid{grid-template-columns:1fr auto}}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
</style>
</head>
<body>
<a class="skip" href="#konten">Lewati ke konten utama</a>
<header class="top">
  <div class="wrap topbar">
    <div class="brand"><span class="logo" aria-hidden="true">DS</span><div><strong>Portal Layanan Warga</strong><small>Desa Sukamaju · Template aplikasi pemerintah</small></div></div>
    <nav class="topnav" aria-label="Navigasi utama">
      <a href="#layanan">Layanan</a>
      <a href="#permohonan">Ajukan Permohonan</a>
      <a href="#daftar">Daftar Permohonan</a>
      <a href="#lacak">Cek Status</a>
    </nav>
  </div>
</header>
<div class="intro">
  <div class="wrap">
    <h1>Layanan administrasi warga, satu formulir.</h1>
    <p>Ajukan surat keterangan atau pengaduan tanpa antre. Semua kolom berlabel, dapat dipakai dengan papan ketik, dan galat diumumkan ke pembaca layar.</p>
  </div>
</div>
<main id="konten" class="wrap" tabindex="-1">
  <section id="layanan" aria-labelledby="judul-layanan">
    <h2 id="judul-layanan">Layanan yang tersedia</h2>
    <p class="muted">Pilih jenis layanan pada formulir di bawah. Contoh data pratinjau, bukan layanan resmi.</p>
    <div class="layanan-grid">
      <article class="layanan"><h3>Surat Keterangan Domisili</h3><p>Untuk keperluan sekolah, kerja, atau administrasi bank. Maksimal 2 hari kerja.</p></article>
      <article class="layanan"><h3>Surat Keterangan Usaha</h3><p>Untuk pelaku UMKM yang membutuhkan bukti usaha. Maksimal 3 hari kerja.</p></article>
      <article class="layanan"><h3>Pengaduan Warga</h3><p>Laporkan jalan rusak, sampah, atau layanan publik. Diteruskan ke petugas terkait.</p></article>
    </div>
  </section>

  <section id="permohonan" class="panel" aria-labelledby="judul-permohonan">
    <h2 id="judul-permohonan">Formulir permohonan layanan</h2>
    <p class="muted">Kolom bertanda wajib harus diisi. Data hanya disimpan di peramban ini untuk keperluan pratinjau.</p>
    <div id="ringkasan-galat" class="galat" role="alert" tabindex="-1" hidden></div>
    <form id="form-layanan" novalidate style="margin-top:12px">
      <div class="grid-form">
        <div class="field">
          <label for="nama">Nama lengkap <span aria-hidden="true">*</span></label>
          <input id="nama" type="text" autocomplete="name" required aria-required="true" aria-describedby="bantuan-nama">
          <span class="hint" id="bantuan-nama">Tulis nama sesuai dokumen resmi.</span>
        </div>
        <div class="field">
          <label for="email">Email aktif <span aria-hidden="true">*</span></label>
          <input id="email" type="email" autocomplete="email" required aria-required="true" aria-describedby="bantuan-email">
          <span class="hint" id="bantuan-email">Contoh: warga@contoh.id</span>
        </div>
        <div class="field">
          <label for="telepon">Nomor HP <span aria-hidden="true">*</span></label>
          <input id="telepon" type="tel" inputmode="tel" autocomplete="tel" required aria-required="true" aria-describedby="bantuan-telepon">
          <span class="hint" id="bantuan-telepon">Angka 8–18 digit, boleh memakai tanda hubung.</span>
        </div>
        <div class="field">
          <label for="jenis-layanan">Jenis layanan <span aria-hidden="true">*</span></label>
          <select id="jenis-layanan" required aria-required="true" aria-describedby="bantuan-layanan">
            <option value="">— Pilih layanan —</option>
            <option value="Surat Keterangan Domisili">Surat Keterangan Domisili</option>
            <option value="Surat Keterangan Usaha">Surat Keterangan Usaha</option>
            <option value="Pengaduan Warga">Pengaduan Warga</option>
          </select>
          <span class="hint" id="bantuan-layanan">Pilih salah satu layanan yang tersedia.</span>
        </div>
        <div class="field penuh">
          <label for="alamat">Alamat lengkap <span aria-hidden="true">*</span></label>
          <textarea id="alamat" rows="2" required aria-required="true" aria-describedby="bantuan-alamat"></textarea>
          <span class="hint" id="bantuan-alamat">Jalan, nomor rumah, RT/RW, dan kelurahan.</span>
        </div>
        <div class="field penuh">
          <label for="keperluan">Keperluan (opsional)</label>
          <textarea id="keperluan" rows="2" aria-describedby="bantuan-keperluan"></textarea>
          <span class="hint" id="bantuan-keperluan">Jelaskan singkat keperluan permohonan Anda.</span>
        </div>
        <div class="field penuh">
          <label class="check" for="setuju"><input id="setuju" type="checkbox" required aria-required="true" aria-describedby="bantuan-setuju"><span>Dengan mengirim, saya menyatakan data yang saya isi benar dan setuju diproses untuk keperluan layanan ini. <span aria-hidden="true">*</span></span></label>
          <span class="hint" id="bantuan-setuju">Wajib dicentang sebelum permohonan dikirim.</span>
        </div>
      </div>
      <div class="aksi">
        <button type="submit" class="btn btn-primary">Kirim Permohonan</button>
        <button type="reset" class="btn btn-ghost">Bersihkan Formulir</button>
      </div>
    </form>
    <div id="bukti" class="ok-box" aria-live="polite" hidden></div>
  </section>

  <section id="daftar" class="panel" aria-labelledby="judul-daftar">
    <div class="section-head"><h2 id="judul-daftar">Daftar permohonan</h2><span class="muted" id="info-daftar" aria-live="polite"></span></div>
    <div class="cari-row">
      <label for="cari">Cari permohonan (nama, tiket, atau layanan)</label>
      <input id="cari" type="search" placeholder="Mis. Budi atau PD-2026…" autocomplete="off">
    </div>
    <div class="table-wrap">
      <table id="tabel-permohonan">
        <thead><tr><th>Tiket</th><th>Nama pemohon</th><th>Layanan</th><th>Tanggal</th><th>Status</th></tr></thead>
        <tbody></tbody>
      </table>
    </div>
    <p id="daftar-kosong" class="muted" hidden>Permohonan tidak ditemukan.</p>
  </section>

  <section id="lacak" class="panel" aria-labelledby="judul-lacak">
    <h2 id="judul-lacak">Cek status permohonan</h2>
    <p class="muted">Masukkan nomor tiket yang Anda terima saat mengirim permohonan.</p>
    <form id="form-cek" class="lacak-grid" novalidate>
      <div><label for="cek-tiket">Nomor tiket</label><input id="cek-tiket" type="text" placeholder="Contoh: PD-20261210-2210" autocomplete="off"></div>
      <button type="submit" class="btn btn-primary">Cek Status</button>
    </form>
    <div id="hasil-status" class="hasil-lacak" role="status" aria-live="polite" hidden></div>
  </section>
</main>
<footer><div class="wrap">Portal Layanan Warga — template aplikasi pemerintah untuk pratinjau dan ekspor. Bukan situs resmi instansi mana pun. Data tersimpan lokal di peramban.</div></footer>
<script>
(function () {
  'use strict';
  var KUNCI = 'layanan-warga-v1';
  var AWAL = [
    { tiket: 'PD-20261201-1042', nama: 'Siti Aminah', email: 'siti@contoh.id', telepon: '081234567801', alamat: 'Jl. Melati No. 8, RT 02/RW 01', layanan: 'Surat Keterangan Domisili', keperluan: 'Persyaratan sekolah anak', tanggal: '1 Des 2026', status: 'Diterima' },
    { tiket: 'PD-20261210-2210', nama: 'Andi Pratama', email: 'andi@contoh.id', telepon: '081234567802', alamat: 'Jl. Mawar No. 3, RT 04/RW 02', layanan: 'Surat Keterangan Usaha', keperluan: 'Pengajuan kredit usaha', tanggal: '10 Des 2026', status: 'Diproses' }
  ];
  var daftar = [];
  try {
    var simpanan = JSON.parse(localStorage.getItem(KUNCI) || 'null');
    daftar = Array.isArray(simpanan) && simpanan.length ? simpanan : AWAL.map(function (x) { return Object.assign({}, x); });
  } catch (e) { daftar = AWAL.map(function (x) { return Object.assign({}, x); }); }
  function el(id) { return document.getElementById(id); }
  function simpan() { try { localStorage.setItem(KUNCI, JSON.stringify(daftar)); } catch (e) {} }
  function renderTabel() {
    var q = el('cari').value.trim().toLowerCase();
    var tbody = el('tabel-permohonan').querySelector('tbody'); tbody.innerHTML = '';
    var cocok = daftar.filter(function (r) { return !q || (r.tiket + ' ' + r.nama + ' ' + r.layanan).toLowerCase().indexOf(q) >= 0; });
    cocok.forEach(function (r) {
      var tr = document.createElement('tr');
      [r.tiket, r.nama, r.layanan, r.tanggal].forEach(function (teks) { var td = document.createElement('td'); td.textContent = teks; tr.appendChild(td); });
      var tdStatus = document.createElement('td'); var sp = document.createElement('span'); sp.className = 'badge'; sp.textContent = r.status; tdStatus.appendChild(sp); tr.appendChild(tdStatus);
      tbody.appendChild(tr);
    });
    el('daftar-kosong').hidden = cocok.length > 0;
    el('info-daftar').textContent = 'Menampilkan ' + cocok.length + ' dari ' + daftar.length + ' permohonan';
  }
  var ATURAN = [
    { id: 'nama', pesan: 'Nama lengkap wajib diisi minimal 2 huruf.', uji: function (v) { return v.trim().length >= 2; } },
    { id: 'email', pesan: 'Email tidak valid. Contoh yang benar: warga@contoh.id', uji: function (v) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim()); } },
    { id: 'telepon', pesan: 'Nomor HP tidak valid. Gunakan 8–18 angka.', uji: function (v) { return /^[0-9+\-\s]{8,18}$/.test(v.trim()); } },
    { id: 'jenis-layanan', pesan: 'Pilih jenis layanan lebih dulu.', uji: function (v) { return v.trim().length > 0; } },
    { id: 'alamat', pesan: 'Alamat lengkap wajib diisi minimal 6 karakter.', uji: function (v) { return v.trim().length >= 6; } },
    { id: 'setuju', pesan: 'Centang pernyataan kebenaran data sebelum mengirim.', uji: function (v, field) { return field.checked; } }
  ];
  function bersihkanGalat() {
    ATURAN.forEach(function (a) { var f = el(a.id); f.removeAttribute('aria-invalid'); if (f.type !== 'checkbox') f.removeAttribute('aria-describedby'); });
    el('ringkasan-galat').hidden = true; el('ringkasan-galat').innerHTML = '';
  }
  el('form-layanan').addEventListener('submit', function (e) {
    e.preventDefault();
    bersihkanGalat();
    var galat = [];
    ATURAN.forEach(function (a) {
      var f = el(a.id);
      if (!a.uji(f.value, f)) { f.setAttribute('aria-invalid', 'true'); galat.push({ id: a.id, pesan: a.pesan }); }
    });
    var kotak = el('ringkasan-galat');
    if (galat.length) {
      var judul = document.createElement('strong'); judul.textContent = 'Periksa ' + galat.length + ' kolom berikut:'; kotak.appendChild(judul);
      var ul = document.createElement('ul');
      galat.forEach(function (g) { var li = document.createElement('li'); li.textContent = g.pesan; ul.appendChild(li); });
      kotak.appendChild(ul); kotak.hidden = false; kotak.focus();
      el(galat[0].id).focus();
      return;
    }
    var now = new Date();
    function pad(n) { return String(n).padStart(2, '0'); }
    var tiket = 'PD-' + now.getFullYear() + pad(now.getMonth() + 1) + pad(now.getDate()) + '-' + String(Math.floor(1000 + Math.random() * 9000));
    var req = {
      tiket: tiket, nama: el('nama').value.trim(), email: el('email').value.trim(), telepon: el('telepon').value.trim(),
      alamat: el('alamat').value.trim(), layanan: el('jenis-layanan').value, keperluan: el('keperluan').value.trim(),
      tanggal: now.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }), status: 'Diterima'
    };
    daftar.unshift(req); simpan();
    el('form-layanan').reset();
    var bukti = el('bukti'); bukti.innerHTML = '';
    var p1 = document.createElement('div'); p1.textContent = 'Permohonan berhasil dicatat. Simpan nomor tiket berikut untuk cek status:';
    var p2 = document.createElement('div'); p2.className = 'tiket'; p2.textContent = req.tiket;
    var p3 = document.createElement('div'); p3.textContent = req.nama + ' · ' + req.layanan + ' · status awal: Diterima';
    bukti.appendChild(p1); bukti.appendChild(p2); bukti.appendChild(p3); bukti.hidden = false;
    renderTabel();
  });
  el('form-layanan').addEventListener('reset', function () { bersihkanGalat(); });
  el('cari').addEventListener('input', renderTabel);
  el('form-cek').addEventListener('submit', function (e) {
    e.preventDefault();
    var kode = el('cek-tiket').value.trim().toUpperCase();
    var kotak = el('hasil-status'); kotak.innerHTML = '';
    if (!kode) { kotak.textContent = 'Tulis nomor tiket lebih dulu. Nomor tiket ada di bukti pengiriman.'; kotak.hidden = false; return; }
    var ketemu = null;
    for (var i = 0; i < daftar.length; i++) if (daftar[i].tiket.toUpperCase() === kode) { ketemu = daftar[i]; break; }
    if (!ketemu) { kotak.textContent = 'Tiket ' + kode + ' tidak ditemukan. Periksa kembali penulisan nomor tiket.'; kotak.hidden = false; return; }
    var judul = document.createElement('strong'); judul.textContent = 'Tiket ' + ketemu.tiket + ' — ' + ketemu.nama;
    var info = document.createElement('div'); info.textContent = ketemu.layanan + ' · diajukan ' + ketemu.tanggal + ' · status: ' + ketemu.status;
    var langkah = document.createElement('ol'); langkah.className = 'langkah';
    var urutan = ['Diterima', 'Diproses', 'Selesai'];
    var posisi = urutan.indexOf(ketemu.status);
    urutan.forEach(function (nama, idx) { var li = document.createElement('li'); li.textContent = (idx + 1) + '. ' + nama; if (idx <= posisi) li.className = 'aktif'; langkah.appendChild(li); });
    kotak.appendChild(judul); kotak.appendChild(info); kotak.appendChild(langkah); kotak.hidden = false;
  });
  renderTabel();
})();
</script>
</body>
</html>`;

const CLAUDE_CHAT_HTML = `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="Asisten AI ala Claude — template chat dengan riwayat percakapan, balasan lokal, dan tema terang/gelap.">
<title>Asisten AI — Chat ala Claude</title>
<style>
:root{--bg:#f7f6f2;--panel:#ffffff;--ink:#1f1e1c;--muted:#6b6760;--line:#e5e1d8;--brand:#c96442;--radius:14px}
*{box-sizing:border-box}
body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;background:var(--bg);color:var(--ink)}
body.gelap{--bg:#1f1e1c;--panel:#2b2a28;--ink:#f3f0e9;--muted:#a8a299;--line:#3a3835}
body.gelap aside{background:#171614}
body.gelap .chat-item.aktif{background:#2b2a28}
button,textarea{font:inherit}
.app{display:flex;height:100dvh}
aside{width:260px;flex:none;background:#efede7;border-right:1px solid var(--line);display:flex;flex-direction:column;padding:12px;gap:8px}
.brand{font-weight:800;font-size:16px;display:flex;align-items:center;gap:8px}
.logo{width:30px;height:30px;border-radius:9px;background:var(--brand);color:#fff;display:grid;place-items:center;font-weight:800}
#baru{border:0;background:var(--brand);color:#fff;font-weight:700;border-radius:10px;padding:10px;cursor:pointer;min-height:42px}
#daftar-chat{flex:1;overflow-y:auto;display:flex;flex-direction:column;gap:4px}
.chat-item{border:0;background:transparent;text-align:left;padding:8px 10px;border-radius:9px;cursor:pointer;color:var(--ink);font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.chat-item:hover{background:rgba(0,0,0,.06)}
.chat-item.aktif{background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.08);font-weight:600}
main{flex:1;min-width:0;display:flex;flex-direction:column}
header{padding:12px 16px;border-bottom:1px solid var(--line);display:flex;align-items:center;gap:8px}
header h1{margin:0;font-size:15px;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#tema{border:1px solid var(--line);background:var(--panel);border-radius:9px;padding:7px 10px;cursor:pointer;font-size:12px}
#wadah{flex:1;overflow-y:auto;padding:20px 16px;display:flex;flex-direction:column;gap:14px}
.kosong{max-width:620px;margin:auto;text-align:center;color:var(--muted)}
.kosong h2{color:var(--ink);margin:0 0 8px;font-size:24px}
.bubble{max-width:760px;width:100%;margin:0 auto;line-height:1.6;font-size:15px;white-space:pre-wrap;word-wrap:break-word}
.bubble.user{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:12px 14px;max-width:600px;margin-right:0}
.bubble.bot{display:flex;gap:10px;align-items:flex-start}
.avatar{width:28px;height:28px;border-radius:8px;background:var(--brand);color:#fff;display:grid;place-items:center;font-weight:800;font-size:12px;flex:none}
.isi{flex:1;min-width:0}
footer{border-top:1px solid var(--line);padding:12px 16px;background:var(--bg)}
form{max-width:760px;margin:0 auto;display:flex;gap:8px;align-items:flex-end}
#input{flex:1;resize:none;border:1px solid var(--line);border-radius:12px;padding:11px 12px;background:var(--panel);color:var(--ink);min-height:46px;max-height:160px;font-size:14px}
#kirim{border:0;background:var(--brand);color:#fff;font-weight:700;border-radius:10px;padding:11px 16px;cursor:pointer;min-height:46px}
#kirim:disabled{opacity:.45;cursor:not-allowed}
.galat{max-width:760px;margin:0 auto 8px;color:#b91c1c;font-size:13px}
@media (max-width:760px){aside{width:64px;padding:8px}.brand span.nama,#baru span.teks{display:none}#baru{padding:10px 0}.chat-item{display:none}body.tampil-daftar aside{width:100%;position:absolute;inset:0;z-index:5}body.tampil-daftar .chat-item{display:block}}
</style>
</head>
<body>
<div class="app">
  <aside aria-label="Daftar percakapan">
    <div class="brand"><span class="logo">AI</span><span class="nama">Asisten</span></div>
    <button type="button" id="baru">+ <span class="teks">Percakapan Baru</span></button>
    <div id="daftar-chat" role="list"></div>
  </aside>
  <main>
    <header><button type="button" id="tema" aria-label="Ganti tema">Tema</button><h1 id="judul">Percakapan baru</h1></header>
    <div id="wadah" aria-live="polite"></div>
    <footer>
      <p id="galat" class="galat" role="alert" hidden></p>
      <form id="form-pesan" novalidate>
        <textarea id="input" rows="1" placeholder="Tulis pesan… (Enter kirim, Shift+Enter baris baru)" aria-label="Tulis pesan"></textarea>
        <button type="submit" id="kirim" disabled>Kirim</button>
      </form>
    </footer>
  </main>
</div>
<script>
(function () {
  'use strict';
  var KUNCI = 'claude-chat-v1';
  var state = { chats: [], aktif: '' };
  try {
    var simpanan = JSON.parse(localStorage.getItem(KUNCI) || 'null');
    if (simpanan && Array.isArray(simpanan.chats)) state = simpanan;
  } catch (e) {}
  if (!state.chats.length) {
    state.chats.push({ id: 'c1', judul: 'Percakapan baru', pesan: [] });
    state.aktif = 'c1';
  }
  if (!state.chats.some(function (c) { return c.id === state.aktif; })) state.aktif = state.chats[0].id;
  function el(id) { return document.getElementById(id); }
  function simpan() { try { localStorage.setItem(KUNCI, JSON.stringify(state)); } catch (e) {} }
  function aktif() { return state.chats.filter(function (c) { return c.id === state.aktif; })[0]; }
  function buatId() { return 'c' + Date.now().toString(36) + Math.floor(Math.random() * 1000); }
  function renderDaftar() {
    var wadah = el('daftar-chat'); wadah.innerHTML = '';
    state.chats.forEach(function (c) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'chat-item' + (c.id === state.aktif ? ' aktif' : '');
      b.textContent = c.judul || 'Percakapan baru';
      b.onclick = function () { state.aktif = c.id; simpan(); render(); document.body.classList.remove('tampil-daftar'); };
      wadah.appendChild(b);
    });
  }
  function balas(teks) {
    var t = teks.toLowerCase();
    if (t.indexOf('halo') >= 0 || t.indexOf('hai') >= 0) return 'Halo! Ada yang bisa saya bantu hari ini?';
    if (t.indexOf('ringkas') >= 0) return 'Ringkasan singkat: ' + teks.slice(0, 120) + (teks.length > 120 ? '…' : '');
    return 'Saya mencatat: "' + teks + '". Ini balasan lokal tiruan — sambungkan ke API AI untuk jawaban nyata.';
  }
  function render() {
    var c = aktif(); var wadah = el('wadah'); wadah.innerHTML = '';
    el('judul').textContent = c.judul || 'Percakapan baru';
    if (!c.pesan.length) {
      var k = document.createElement('div'); k.className = 'kosong';
      var h = document.createElement('h2'); h.textContent = 'Halo, ada yang bisa saya bantu?';
      var p = document.createElement('p'); p.textContent = 'Tulis pertanyaan di bawah. Riwayat percakapan tersimpan di perangkat ini.';
      k.appendChild(h); k.appendChild(p); wadah.appendChild(k);
    }
    c.pesan.forEach(function (m) {
      var d = document.createElement('div');
      if (m.role === 'user') { d.className = 'bubble user'; d.textContent = m.teks; }
      else {
        d.className = 'bubble bot';
        var av = document.createElement('span'); av.className = 'avatar'; av.textContent = 'AI';
        var isi = document.createElement('div'); isi.className = 'isi'; isi.textContent = m.teks;
        d.appendChild(av); d.appendChild(isi);
      }
      wadah.appendChild(d);
    });
    wadah.scrollTop = wadah.scrollHeight;
  }
  function kirimTeks() {
    var input = el('input'); var teks = input.value.trim(); var galat = el('galat');
    if (!teks) { galat.textContent = 'Pesan tidak boleh kosong.'; galat.hidden = false; input.focus(); return; }
    galat.hidden = true;
    var c = aktif();
    c.pesan.push({ role: 'user', teks: teks });
    if (c.pesan.length === 1) c.judul = teks.slice(0, 40);
    c.pesan.push({ role: 'assistant', teks: balas(teks) });
    state.chats = [c].concat(state.chats.filter(function (x) { return x.id !== c.id; }));
    input.value = ''; el('kirim').disabled = true;
    simpan(); renderDaftar(); render();
  }
  el('form-pesan').addEventListener('submit', function (e) { e.preventDefault(); kirimTeks(); });
  el('input').addEventListener('input', function () { el('kirim').disabled = !this.value.trim(); });
  el('input').addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (!el('kirim').disabled) kirimTeks(); }
  });
  el('baru').addEventListener('click', function () {
    var c = { id: buatId(), judul: 'Percakapan baru', pesan: [] };
    state.chats.unshift(c); state.aktif = c.id; simpan(); renderDaftar(); render(); el('input').focus();
  });
  el('tema').addEventListener('click', function () {
    document.body.classList.toggle('gelap');
    try { localStorage.setItem('claude-chat-tema', document.body.classList.contains('gelap') ? 'gelap' : 'terang'); } catch (e) {}
  });
  try {
    if (localStorage.getItem('claude-chat-tema') === 'gelap') document.body.classList.add('gelap');
  } catch (e) {}
  renderDaftar(); render();
})();
</script>
</body>
</html>`;

const EMERGEN_HTML = `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="Emergen — template platform AI app builder: tulis ide, buat aplikasi, lihat daftar proyek dan pratinjau.">
<title>Emergen — AI App Builder</title>
<style>
:root{--bg:#0b0c10;--panel:#14161d;--ink:#eef0f5;--muted:#9aa1b2;--line:#242836;--brand:#7c5cff;--ok:#22c55e;--radius:14px}
*{box-sizing:border-box}
body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;background:var(--bg);color:var(--ink);line-height:1.5}
button,textarea,select{font:inherit}
.wrap{max-width:1080px;margin:0 auto;padding:20px 16px 40px}
.top{display:flex;align-items:center;gap:10px;margin-bottom:22px}
.logo{width:36px;height:36px;border-radius:10px;background:linear-gradient(135deg,#7c5cff,#22c55e);display:grid;place-items:center;font-weight:800}
.top strong{font-size:18px}
.top small{display:block;color:var(--muted);font-size:12px}
.hero{background:linear-gradient(160deg,#171a26,#0f1118);border:1px solid var(--line);border-radius:20px;padding:24px;margin-bottom:22px}
.hero h1{margin:0 0 8px;font-size:clamp(24px,4vw,34px);line-height:1.15;letter-spacing:-.02em}
.hero p{margin:0 0 16px;color:var(--muted);max-width:60ch}
.form{display:grid;gap:10px}
textarea,select{width:100%;border:1px solid var(--line);border-radius:10px;background:#0f1118;color:var(--ink);padding:11px 12px}
textarea{resize:vertical;min-height:86px}
.baris{display:grid;grid-template-columns:1fr;gap:10px}
.btn{border:0;border-radius:11px;background:var(--brand);color:#fff;font-weight:800;padding:12px 18px;min-height:46px;cursor:pointer}
.btn:hover{filter:brightness(1.1)}
.btn:disabled{opacity:.45;cursor:not-allowed}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
.chip{border:1px solid var(--line);background:#0f1118;color:#cfd5e6;border-radius:999px;padding:6px 11px;font-size:12px;cursor:pointer}
.chip:hover{border-color:var(--brand)}
.galat{color:#f87171;font-size:13px;margin:8px 0 0}
.grid{display:grid;grid-template-columns:1fr;gap:12px;margin-top:14px}
.proyek{background:var(--panel);border:1px solid var(--line);border-radius:var(--radius);padding:14px;display:flex;flex-direction:column;gap:8px}
.proyek h3{margin:0;font-size:15px}
.proyek p{margin:0;color:var(--muted);font-size:12px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.proyek .kaki{display:flex;align-items:center;gap:8px;margin-top:auto}
.badge{font-size:11px;font-weight:700;color:#86efac;background:rgba(34,197,94,.12);border-radius:999px;padding:3px 9px}
.proyek .hapus{margin-left:auto;border:0;background:transparent;color:#f87171;font-size:12px;cursor:pointer;text-decoration:underline}
.kosong{color:var(--muted);font-size:13px;border:1px dashed var(--line);border-radius:var(--radius);padding:18px;text-align:center}
.modal{position:fixed;inset:0;background:rgba(0,0,0,.75);display:flex;align-items:center;justify-content:center;padding:16px;z-index:10}
.modal[hidden]{display:none}
.modal .kotak{background:#14161d;border:1px solid var(--line);border-radius:16px;width:100%;max-width:860px;max-height:90vh;display:flex;flex-direction:column;overflow:hidden}
.modal header{display:flex;align-items:center;gap:8px;padding:12px 14px;border-bottom:1px solid var(--line)}
.modal header strong{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.modal header button{border:0;background:transparent;color:var(--muted);cursor:pointer;font-size:13px}
.modal iframe{flex:1;min-height:420px;border:0;background:#fff}
@media (min-width:680px){.baris{grid-template-columns:1fr auto}.grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
</style>
</head>
<body>
<main class="wrap">
  <div class="top"><span class="logo" aria-hidden="true">E</span><div><strong>Emergen</strong><small>AI App Builder — dari ide jadi aplikasi</small></div></div>
  <section class="hero" aria-labelledby="judul-hero">
    <h1 id="judul-hero">Tulis idenya. Emergen menyusun aplikasinya.</h1>
    <p>Contoh: toko online, chat AI, dasbor, atau landing page. Proyek tersimpan di perangkat ini.</p>
    <form id="form-buat" class="form" novalidate>
      <label for="ide">Ide aplikasi</label>
      <textarea id="ide" placeholder="Contoh: toko online dengan katalog, keranjang, dan checkout"></textarea>
      <div class="baris">
        <label><span class="sr-only">Jenis aplikasi</span><select id="jenis">
          <option value="Landing Page">Landing Page</option>
          <option value="Toko Online">Toko Online</option>
          <option value="Chat AI">Chat AI</option>
          <option value="Dasbor">Dasbor</option>
        </select></label>
        <button type="submit" class="btn" id="buat">Buat aplikasi</button>
      </div>
      <p id="galat" class="galat" role="alert" hidden></p>
    </form>
    <div class="chips">
      <button type="button" class="chip" data-isi="Toko online ala marketplace dengan katalog produk, keranjang, kupon, dan checkout">Toko ala Shopee</button>
      <button type="button" class="chip" data-isi="Chat AI ala Claude dengan riwayat percakapan dan tema gelap">Chat ala Claude</button>
      <button type="button" class="chip" data-isi="Dasbor analitik penjualan dengan grafik dan ringkasan">Dasbor analitik</button>
    </div>
  </section>

  <section aria-labelledby="judul-proyek">
    <h2 id="judul-proyek">Proyek dibuat</h2>
    <div id="grid" class="grid"></div>
    <p id="kosong" class="kosong">Belum ada proyek. Tulis ide di atas lalu tekan “Buat aplikasi”.</p>
  </section>
</main>
<div id="modal" class="modal" hidden>
  <div class="kotak" role="dialog" aria-modal="true" aria-label="Pratinjau aplikasi">
    <header><strong id="modal-judul">Pratinjau</strong><button type="button" id="tutup">Tutup</button></header>
    <iframe id="modal-frame" title="Pratinjau aplikasi" sandbox="allow-scripts"></iframe>
  </div>
</div>
<script>
(function () {
  'use strict';
  var KUNCI = 'emergen-v1';
  var proyek = [];
  try {
    var simpanan = JSON.parse(localStorage.getItem(KUNCI) || 'null');
    if (Array.isArray(simpanan)) proyek = simpanan;
  } catch (e) {}
  function el(id) { return document.getElementById(id); }
  function simpan() { try { localStorage.setItem(KUNCI, JSON.stringify(proyek)); } catch (e) {} }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function pratinjau(p) {
    var warna = p.jenis === 'Toko Online' ? '#e8590c' : p.jenis === 'Chat AI' ? '#c96442' : p.jenis === 'Dasbor' ? '#22c55e' : '#7c5cff';
    return '<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0;font-family:system-ui,sans-serif;background:#f7f7f5;color:#1f2328}header{background:' + warna + ';color:#fff;padding:22px}main{max-width:720px;margin:24px auto;padding:0 16px}.kartu{background:#fff;border:1px solid #e4e2dc;border-radius:14px;padding:16px;margin-bottom:12px}h1{margin:0;font-size:26px}h2{font-size:18px}</style></head><body><header><h1>' + esc(p.judul) + '</h1><p>' + esc(p.jenis) + '</p></header><main><div class="kartu"><h2>Brief</h2><p>' + esc(p.ide) + '</p></div><div class="kartu"><h2>Langkah berikutnya</h2><p>Template pratinjau Emergen. Gunakan prompt di Studio Aplikasi untuk versi lengkap dengan data dan formulir nyata.</p></div></main></body></html>';
  }
  function render() {
    var grid = el('grid'); grid.innerHTML = '';
    el('kosong').hidden = proyek.length > 0;
    proyek.forEach(function (p) {
      var k = document.createElement('article'); k.className = 'proyek';
      var h = document.createElement('h3'); h.textContent = p.judul;
      var d = document.createElement('p'); d.textContent = p.ide;
      var kaki = document.createElement('div'); kaki.className = 'kaki';
      var b = document.createElement('span'); b.className = 'badge'; b.textContent = p.jenis;
      var buka = document.createElement('button'); buka.type = 'button'; buka.className = 'chip'; buka.textContent = 'Buka pratinjau';
      buka.onclick = function () { el('modal-judul').textContent = p.judul; el('modal-frame').srcdoc = pratinjau(p); el('modal').hidden = false; };
      var hapus = document.createElement('button'); hapus.type = 'button'; hapus.className = 'hapus'; hapus.textContent = 'Hapus';
      hapus.onclick = function () { proyek = proyek.filter(function (x) { return x.id !== p.id; }); simpan(); render(); };
      kaki.appendChild(b); kaki.appendChild(buka); kaki.appendChild(hapus);
      k.appendChild(h); k.appendChild(d); k.appendChild(kaki); grid.appendChild(k);
    });
  }
  el('form-buat').addEventListener('submit', function (e) {
    e.preventDefault();
    var ide = el('ide').value.trim(); var galat = el('galat');
    if (ide.length < 4) { galat.textContent = 'Tulis ide aplikasi minimal 4 karakter.'; galat.hidden = false; el('ide').focus(); return; }
    galat.hidden = true;
    var jenis = el('jenis').value;
    var p = { id: 'p' + Date.now().toString(36), judul: ide.slice(0, 36), ide: ide, jenis: jenis, waktu: Date.now() };
    proyek.unshift(p); simpan(); render();
    el('ide').value = '';
    el('modal-judul').textContent = p.judul; el('modal-frame').srcdoc = pratinjau(p); el('modal').hidden = false;
  });
  document.querySelectorAll('.chip[data-isi]').forEach(function (c) {
    c.addEventListener('click', function () { el('ide').value = c.getAttribute('data-isi'); el('ide').focus(); });
  });
  el('tutup').addEventListener('click', function () { el('modal').hidden = true; });
  el('modal').addEventListener('click', function (e) { if (e.target === el('modal')) el('modal').hidden = true; });
  render();
})();
</script>
</body>
</html>`;

export const READY_TEMPLATES: ReadyTemplate[] = [
  {
    id: 'marketplace',
    name: 'Marketplace Siap Pakai',
    blurb: 'Katalog, keranjang, kupon, ongkir, checkout, riwayat pesanan',
    highlights: ['8 produk contoh + cari & filter kategori', 'Keranjang dengan qty, HEMAT10, ongkir', 'Checkout tervalidasi + stok berkurang', 'Riwayat pesanan + batalkan'],
    prompt: 'Marketplace lokal satu halaman: katalog produk dengan pencarian dan kategori, keranjang dengan qty, kupon HEMAT10, pilihan ongkir, checkout tervalidasi, riwayat pesanan, dan batalkan pesanan.',
    html: MARKETPLACE_HTML,
  },
  {
    id: 'pemerintah',
    name: 'Portal Layanan Pemerintah',
    blurb: 'Formulir layanan warga, validasi, nomor tiket, aksesibilitas',
    highlights: ['Formulir 6 kolom + persetujuan', 'Validasi NIK/email + ringkasan galat', 'Nomor tiket + cek status', 'Aksesibilitas: skip link, label, fokus, kontras'],
    prompt: 'Portal layanan pemerintah satu halaman: formulir permohonan layanan warga dengan validasi, nomor tiket, cek status, tabel permohonan, dan aksesibilitas penuh.',
    html: PEMERINTAH_HTML,
  },
  {
    id: 'claude-chat',
    name: 'AI Chat ala Claude',
    blurb: 'Sidebar percakapan, gelembung chat, riwayat lokal, tema terang/gelap',
    highlights: ['Percakapan baru + daftar riwayat', 'Kirim dengan Enter, Shift+Enter baris baru', 'Balasan lokal tiruan siap diganti API', 'Tema terang/gelap tersimpan'],
    prompt: 'Aplikasi chat AI ala Claude satu halaman: sidebar daftar percakapan, percakapan baru, gelembung pesan pengguna dan asisten, input dengan Enter untuk kirim, riwayat tersimpan di localStorage, dan tombol tema terang/gelap.',
    html: CLAUDE_CHAT_HTML,
  },
  {
    id: 'emergen',
    name: 'Platform AI ala Emergen',
    blurb: 'AI app builder: tulis ide, pilih jenis, daftar proyek, pratinjau',
    highlights: ['Form ide + pilihan jenis aplikasi', 'Chip ide cepat: toko, chat, dasbor', 'Daftar proyek tersimpan lokal', 'Pratinjau proyek di dalam modal'],
    prompt: 'Platform AI app builder ala Emergen: halaman gelap dengan form ide aplikasi, pilihan jenis (landing page, toko online, chat AI, dasbor), tombol buat, daftar proyek tersimpan di localStorage, dan modal pratinjau aplikasi.',
    html: EMERGEN_HTML,
  },
];
