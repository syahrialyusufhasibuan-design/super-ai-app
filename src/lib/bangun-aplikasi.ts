/**
 * Bangun Aplikasi — pembuat aplikasi web satu berkas secara lokal.
 * Brief dan jenis aplikasi menentukan judul dan kolom; hasilnya HTML mandiri yang bisa dipratinjau dan diunduh.
 */

export type JenisAplikasi = 'kasir' | 'absensi' | 'inventaris' | 'catatan' | 'tugas' | 'jadwal' | 'keuangan' | 'umum';

export interface KolomAplikasi {
  key: string;
  label: string;
  tipe: 'teks' | 'angka' | 'tanggal' | 'pilihan' | 'catatan';
  pilihan?: string[];
}

export interface DefAplikasi {
  id: JenisAplikasi;
  label: string;
  hint: string;
  /** Kalimat yang menjelaskan untuk apa aplikasi ini dipakai. */
  kegunaan: string;
  judulBawaan: string;
  kolom: KolomAplikasi[];
  /** Baris contoh. Nilai `@hari` diganti tanggal saat aplikasi dibuat. */
  contoh: Record<string, string>[];
  /** Kolom angka yang dijumlahkan untuk kartu ringkasan, mis. nilai stok. */
  jumlah?: { label: string; hitung: (baris: Record<string, string>) => number; ekspresi: string };
}

export const JENIS_APLIKASI: DefAplikasi[] = [
  {
    id: 'kasir',
    label: 'Kasir / POS',
    hint: 'Daftar produk dengan harga dan jumlah, total nilai otomatis',
    kegunaan: 'Mencatat produk yang dijual, lengkap dengan kategori, harga, dan jumlah, lalu menghitung total nilai barang.',
    judulBawaan: 'Kasir Sederhana',
    kolom: [
      { key: 'nama', label: 'Nama produk', tipe: 'teks' },
      { key: 'kategori', label: 'Kategori', tipe: 'teks' },
      { key: 'harga', label: 'Harga', tipe: 'angka' },
      { key: 'jumlah', label: 'Jumlah', tipe: 'angka' },
    ],
    contoh: [
      { nama: 'Kopi susu', kategori: 'Minuman', harga: '18000', jumlah: '12' },
      { nama: 'Roti bakar', kategori: 'Makanan', harga: '15000', jumlah: '8' },
      { nama: 'Air mineral', kategori: 'Minuman', harga: '5000', jumlah: '24' },
    ],
    jumlah: { label: 'Total nilai', hitung: (b) => Number(b.harga || 0) * Number(b.jumlah || 0), ekspresi: 'Number(b.harga || 0) * Number(b.jumlah || 0)' },
  },
  {
    id: 'absensi',
    label: 'Absensi',
    hint: 'Catat kehadiran harian per orang',
    kegunaan: 'Mencatat kehadiran tiap orang pada satu tanggal: hadir, izin, sakit, atau alpa, plus catatan bila perlu.',
    judulBawaan: 'Absensi Harian',
    kolom: [
      { key: 'nama', label: 'Nama', tipe: 'teks' },
      { key: 'tanggal', label: 'Tanggal', tipe: 'tanggal' },
      { key: 'status', label: 'Status', tipe: 'pilihan', pilihan: ['Hadir', 'Izin', 'Sakit', 'Alpa'] },
      { key: 'catatan', label: 'Catatan', tipe: 'catatan' },
    ],
    contoh: [
      { nama: 'Siti Rahma', tanggal: '@hari', status: 'Hadir', catatan: '' },
      { nama: 'Budi Santoso', tanggal: '@hari', status: 'Izin', catatan: 'Keperluan keluarga' },
      { nama: 'Dewi Lestari', tanggal: '@hari', status: 'Sakit', catatan: 'Surat dokter menyusul' },
    ],
  },
  {
    id: 'inventaris',
    label: 'Inventaris',
    hint: 'Daftar barang, jumlah, harga, dan lokasi',
    kegunaan: 'Mencatat barang yang dimiliki: berapa jumlahnya, harga satuannya, dan di lokasi mana barang itu disimpan.',
    judulBawaan: 'Inventaris Barang',
    kolom: [
      { key: 'nama', label: 'Nama barang', tipe: 'teks' },
      { key: 'jumlah', label: 'Jumlah', tipe: 'angka' },
      { key: 'harga', label: 'Harga satuan', tipe: 'angka' },
      { key: 'lokasi', label: 'Lokasi', tipe: 'teks' },
    ],
    contoh: [
      { nama: 'Kursi lipat', jumlah: '20', harga: '75000', lokasi: 'Gudang A' },
      { nama: 'Proyektor', jumlah: '2', harga: '2500000', lokasi: 'Ruang rapat' },
      { nama: 'Spidol whiteboard', jumlah: '15', harga: '8000', lokasi: 'Lemari ATK' },
    ],
    jumlah: { label: 'Total nilai', hitung: (b) => Number(b.harga || 0) * Number(b.jumlah || 0), ekspresi: 'Number(b.harga || 0) * Number(b.jumlah || 0)' },
  },
  {
    id: 'catatan',
    label: 'Catatan',
    hint: 'Catatan bebas dengan tanggal',
    kegunaan: 'Menyimpan catatan dengan judul, tanggal, dan isi agar bisa dicari lagi nanti.',
    judulBawaan: 'Catatan Saya',
    kolom: [
      { key: 'judul', label: 'Judul', tipe: 'teks' },
      { key: 'tanggal', label: 'Tanggal', tipe: 'tanggal' },
      { key: 'isi', label: 'Isi', tipe: 'catatan' },
    ],
    contoh: [
      { judul: 'Ide menu minggu ini', tanggal: '@hari', isi: 'Senin soto, Rabu nasi goreng, Jumat mie ayam.' },
      { judul: 'Yang harus diingat', tanggal: '@hari', isi: 'Bayar listrik sebelum tanggal 5 dan cek stok gula.' },
    ],
  },
  {
    id: 'tugas',
    label: 'Daftar Tugas',
    hint: 'Tugas dengan prioritas dan status',
    kegunaan: 'Mencatat pekerjaan yang harus diselesaikan, beserta prioritas, status, dan tenggat.',
    judulBawaan: 'Daftar Tugas',
    kolom: [
      { key: 'judul', label: 'Tugas', tipe: 'teks' },
      { key: 'prioritas', label: 'Prioritas', tipe: 'pilihan', pilihan: ['Tinggi', 'Sedang', 'Rendah'] },
      { key: 'status', label: 'Status', tipe: 'pilihan', pilihan: ['Belum', 'Sedang dikerjakan', 'Selesai'] },
      { key: 'tenggat', label: 'Tenggat', tipe: 'tanggal' },
    ],
    contoh: [
      { judul: 'Susun daftar belanja', prioritas: 'Tinggi', status: 'Sedang dikerjakan', tenggat: '@hari' },
      { judul: 'Hubungi pemasok kopi', prioritas: 'Sedang', status: 'Belum', tenggat: '@hari' },
      { judul: 'Rapikan meja kasir', prioritas: 'Rendah', status: 'Selesai', tenggat: '@hari' },
    ],
  },
  {
    id: 'jadwal',
    label: 'Jadwal',
    hint: 'Kegiatan dengan tanggal, jam, dan tempat',
    kegunaan: 'Mencatat kegiatan yang akan atau sudah berjalan, lengkap dengan tanggal, jam, dan tempat.',
    judulBawaan: 'Jadwal Kegiatan',
    kolom: [
      { key: 'kegiatan', label: 'Kegiatan', tipe: 'teks' },
      { key: 'tanggal', label: 'Tanggal', tipe: 'tanggal' },
      { key: 'jam', label: 'Jam', tipe: 'teks' },
      { key: 'tempat', label: 'Tempat', tipe: 'teks' },
    ],
    contoh: [
      { kegiatan: 'Buka kasir pagi', tanggal: '@hari', jam: '07.00', tempat: 'Warung depan' },
      { kegiatan: 'Cek stok bahan', tanggal: '@hari', jam: '10.00', tempat: 'Dapur' },
      { kegiatan: 'Tutup dan hitung kas', tanggal: '@hari', jam: '21.00', tempat: 'Kasir' },
    ],
  },
  {
    id: 'keuangan',
    label: 'Keuangan',
    hint: 'Catat pemasukan dan pengeluaran sederhana',
    kegunaan: 'Mencatat setiap pemasukan dan pengeluaran, lalu menghitung saldo dari selisih keduanya.',
    judulBawaan: 'Buku Keuangan',
    kolom: [
      { key: 'keterangan', label: 'Keterangan', tipe: 'teks' },
      { key: 'jenis', label: 'Jenis', tipe: 'pilihan', pilihan: ['Pemasukan', 'Pengeluaran'] },
      { key: 'jumlah', label: 'Jumlah', tipe: 'angka' },
      { key: 'tanggal', label: 'Tanggal', tipe: 'tanggal' },
    ],
    contoh: [
      { keterangan: 'Penjualan pagi', jenis: 'Pemasukan', jumlah: '350000', tanggal: '@hari' },
      { keterangan: 'Beli bahan baku', jenis: 'Pengeluaran', jumlah: '120000', tanggal: '@hari' },
      { keterangan: 'Ongkos antar', jenis: 'Pengeluaran', jumlah: '25000', tanggal: '@hari' },
    ],
    jumlah: {
      label: 'Saldo (pemasukan − pengeluaran)',
      hitung: (b) => (b.jenis === 'Pengeluaran' ? -1 : 1) * Number(b.jumlah || 0),
      ekspresi: "(b.jenis === 'Pengeluaran' ? -1 : 1) * Number(b.jumlah || 0)",
    },
  },
  {
    id: 'umum',
    label: 'Daftar umum',
    hint: 'Daftar serbaguna: nama, keterangan, jumlah',
    kegunaan: 'Menyimpan daftar item berisi nama, keterangan, dan jumlah untuk keperluan apa pun.',
    judulBawaan: 'Aplikasi Daftar',
    kolom: [
      { key: 'nama', label: 'Nama', tipe: 'teks' },
      { key: 'keterangan', label: 'Keterangan', tipe: 'teks' },
      { key: 'jumlah', label: 'Jumlah', tipe: 'angka' },
    ],
    contoh: [
      { nama: 'Item pertama', keterangan: 'Contoh keterangan', jumlah: '1' },
      { nama: 'Item kedua', keterangan: 'Bisa diubah atau dihapus', jumlah: '3' },
    ],
    jumlah: { label: 'Total jumlah', hitung: (b) => Number(b.jumlah || 0), ekspresi: 'Number(b.jumlah || 0)' },
  },
];

const KATA_KUNCI: { jenis: JenisAplikasi; pola: RegExp }[] = [
  { jenis: 'kasir', pola: /\b(kasir|pos|penjualan|toko|warung|produk|harga|keranjang)\b/i },
  { jenis: 'absensi', pola: /\b(absensi|kehadiran|presensi|hadir|pegawai|karyawan|siswa)\b/i },
  { jenis: 'inventaris', pola: /\b(inventaris|stok|gudang|barang|persediaan|aset)\b/i },
  { jenis: 'keuangan', pola: /\b(keuangan|pemasukan|pengeluaran|saldo|kas|anggaran|biaya|utang|tabungan)\b/i },
  { jenis: 'tugas', pola: /\b(tugas|todo|to-do|pekerjaan|proyek|target|deadline)\b/i },
  { jenis: 'jadwal', pola: /\b(jadwal|agenda|kegiatan|acara|rapat|kalender|piket)\b/i },
  { jenis: 'catatan', pola: /\b(catatan|notulen|jurnal|buku|diary|memo)\b/i },
];

export function deteksiJenis(brief: string): JenisAplikasi {
  for (const { jenis, pola } of KATA_KUNCI) {
    if (pola.test(brief)) return jenis;
  }
  return 'umum';
}

export function defAplikasi(jenis: JenisAplikasi): DefAplikasi {
  return JENIS_APLIKASI.find((j) => j.id === jenis) ?? JENIS_APLIKASI[JENIS_APLIKASI.length - 1];
}

function esc(teks: string): string {
  return teks.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function judulDariBrief(brief: string, def: DefAplikasi): string {
  const bersih = brief.replace(/\s+/g, ' ').trim();
  const calon = bersih.split(/[.\n,!?]/)[0].trim();
  if (!calon) return def.judulBawaan;
  const pendek = calon.length > 46 ? `${calon.slice(0, 46).trim()}…` : calon;
  return pendek.charAt(0).toUpperCase() + pendek.slice(1);
}

function hashTeks(teks: string): number {
  let h = 2166136261;
  for (let i = 0; i < teks.length; i++) {
    h ^= teks.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function kunciSimpan(jenis: JenisAplikasi, judul: string): string {
  return `superai-bangunapp-${jenis}-${hashTeks(`${jenis}|${judul}`).toString(36)}`;
}

export interface HasilAplikasi {
  judul: string;
  jenis: JenisAplikasi;
  html: string;
  ringkasan: string;
  kegunaan: string;
  item: string[];
}

function hariIni(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function contohSiap(def: DefAplikasi): Record<string, string>[] {
  const tgl = hariIni();
  return def.contoh.map((baris) => {
    const out: Record<string, string> = {};
    for (const [kunci, nilai] of Object.entries(baris)) out[kunci] = nilai === '@hari' ? tgl : nilai;
    return out;
  });
}

function artiKolom(kolom: KolomAplikasi): string {
  if (kolom.tipe === 'angka') return 'angka';
  if (kolom.tipe === 'tanggal') return 'tanggal';
  if (kolom.tipe === 'catatan') return 'catatan';
  if (kolom.tipe === 'pilihan') return 'pilihan';
  return 'teks';
}

function teksKegunaan(brief: string, def: DefAplikasi): string {
  const bersih = brief.replace(/\s+/g, ' ').trim();
  const permintaan = bersih.charAt(0).toUpperCase() + bersih.slice(1);
  const sudahAda = def.kegunaan.toLowerCase().includes(bersih.toLowerCase());
  if (sudahAda || bersih.length < 8) return def.kegunaan;
  return `${def.kegunaan} Permintaan: ${permintaan.replace(/[.]+$/, '')}.`;
}

/** Susun aplikasi web satu berkas (HTML + CSS + JS) dari brief dan jenis yang dipilih. */
export function buatAplikasi(brief: string, jenis?: JenisAplikasi): HasilAplikasi {
  const bersih = brief.replace(/\s+/g, ' ').trim();
  if (!bersih) throw new Error('Tulis brief aplikasi lebih dulu.');
  const jenisFinal = jenis ?? deteksiJenis(bersih);
  const def = defAplikasi(jenisFinal);
  const judul = judulDariBrief(bersih, def);
  const simpan = kunciSimpan(jenisFinal, judul);
  const kegunaan = teksKegunaan(bersih, def);
  const contoh = contohSiap(def);
  const item = def.kolom.map((k) => k.label);

  const html = `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(judul)}</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 20px 14px 48px; background: #f4f6fb; color: #172033; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; line-height: 1.5; }
  main { max-width: 880px; margin: 0 auto; }
  header h1 { margin: 0; font-size: 22px; line-height: 1.25; }
  header p { margin: 4px 0 0; font-size: 13px; color: #5b6780; }
  .kartu { background: #fff; border: 1px solid #e2e8f2; border-radius: 14px; padding: 14px; margin-top: 14px; box-shadow: 0 6px 18px rgba(23, 32, 51, 0.05); }
  .baris { display: flex; flex-wrap: wrap; gap: 10px; align-items: flex-end; }
  .bidang { display: flex; flex-direction: column; gap: 4px; flex: 1 1 160px; min-width: 130px; }
  .bidang label { font-size: 11px; font-weight: 600; color: #5b6780; }
  input, select, textarea { font: inherit; font-size: 13px; padding: 8px 10px; border: 1px solid #cbd5e6; border-radius: 9px; background: #fff; color: inherit; }
  input:focus, select:focus, textarea:focus { outline: 2px solid #4f7cff; outline-offset: 1px; }
  textarea { min-height: 64px; resize: vertical; }
  button { font: inherit; font-size: 13px; font-weight: 600; padding: 9px 14px; border-radius: 9px; border: 0; cursor: pointer; }
  .utama { background: #3558f0; color: #fff; }
  .utama:hover { background: #2847cf; }
  .halus { background: #eef2fb; color: #334155; }
  .halus:hover { background: #e2e8f5; }
  .bahaya { background: transparent; color: #b42318; padding: 4px 8px; font-size: 12px; }
  .statistik { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 14px; }
  .stat { flex: 1 1 160px; background: #fff; border: 1px solid #e2e8f2; border-radius: 14px; padding: 12px 14px; }
  .stat span { display: block; font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; color: #5b6780; }
  .stat strong { display: block; margin-top: 2px; font-size: 20px; }
  .cari { margin-top: 14px; display: flex; gap: 8px; }
  .cari input { flex: 1; }
  .tabel-bungkus { overflow-x: auto; margin-top: 10px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid #edf1f8; vertical-align: top; }
  th { font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: #5b6780; background: #f8fafd; }
  td.angka, th.angka { text-align: right; white-space: nowrap; }
  .kosong { text-align: center; color: #7b879c; padding: 22px 10px; font-size: 13px; }
  .lencana { display: inline-block; margin: 0 0 8px; padding: 3px 8px; border-radius: 999px; background: #e8eeff; color: #2a45c4; font-size: 11px; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; }
  h2.bagian { margin: 0 0 8px; font-size: 15px; }
  .pengantar { margin: 0 0 10px; font-size: 13px; color: #5b6780; }
  .chip { display: flex; flex-wrap: wrap; gap: 8px; margin: 0; padding: 0; list-style: none; }
  .chip li { background: #f4f7ff; border: 1px solid #d9e2f5; border-radius: 999px; padding: 5px 10px; font-size: 12px; font-weight: 600; }
  .chip small { margin-left: 6px; color: #5b6780; font-weight: 500; }
  .catatan-contoh { margin: 8px 0 0; font-size: 12px; color: #3d5a32; background: #eef8ea; border-radius: 9px; padding: 8px 10px; }
  @media (max-width: 560px) { body { padding: 14px 10px 40px; } header h1 { font-size: 19px; } }
</style>
</head>
<body>
<main>
  <header>
    <p class="lencana">${esc(def.label)}</p>
    <h1>${esc(judul)}</h1>
    <p><strong>Kegunaan.</strong> ${esc(kegunaan)} Data tetap di perangkat ini.</p>
  </header>

  <section class="kartu">
    <h2 class="bagian">Item di dalamnya</h2>
    <p class="pengantar">Setiap baris di daftar menyimpan item berikut.</p>
    <ul class="chip">
      ${def.kolom.map((k) => `<li>${esc(k.label)}<small>${esc(artiKolom(k))}</small></li>`).join('')}
    </ul>
  </section>

  <section class="statistik">
    <div class="stat"><span>Jumlah item</span><strong id="stat-jumlah">0</strong></div>
    ${def.jumlah ? `<div class="stat"><span>${esc(def.jumlah.label)}</span><strong id="stat-total">0</strong></div>` : ''}
  </section>

  <section class="kartu">
    <h2 class="bagian">Tambah item</h2>
    <form id="form" class="baris" autocomplete="off">
      ${def.kolom
        .map((k, idxK) => {
          const id = `f-${k.key}`;
          if (k.tipe === 'pilihan') {
            return `<div class="bidang"><label for="${id}">${esc(k.label)}</label><select id="${id}" name="${k.key}">${(k.pilihan ?? [])
              .map((p) => `<option>${esc(p)}</option>`)
              .join('')}</select></div>`;
          }
          if (k.tipe === 'catatan') {
            return `<div class="bidang" style="flex-basis:100%"><label for="${id}">${esc(k.label)}</label><textarea id="${id}" name="${k.key}" rows="2"></textarea></div>`;
          }
          const tipe = k.tipe === 'angka' ? 'number' : k.tipe === 'tanggal' ? 'date' : 'text';
          const min = k.tipe === 'angka' ? ' min="0" step="any"' : '';
          const wajib = k.tipe === 'teks' && idxK === 0 ? ' required' : '';
          return `<div class="bidang"><label for="${id}">${esc(k.label)}</label><input id="${id}" name="${k.key}" type="${tipe}"${min}${wajib}></div>`;
        })
        .join('')}
      <div class="bidang" style="flex:0 0 auto;min-width:0"><button type="submit" class="utama">Tambah</button></div>
    </form>
  </section>

  <section class="kartu">
    <h2 class="bagian">Daftar item</h2>
    <p id="info-contoh" class="catatan-contoh" hidden>Baris di bawah ini contoh agar isi aplikasi langsung terlihat. Hapus atau ganti dengan data Anda.</p>
    <div class="cari">
      <input id="cari" type="search" placeholder="Cari item…" aria-label="Cari item">
      <button type="button" id="ekspor" class="halus">Ekspor CSV</button>
    </div>
    <div class="tabel-bungkus">
      <table>
        <thead><tr>${def.kolom.map((k) => `<th${k.tipe === 'angka' ? ' class="angka"' : ''}>${esc(k.label)}</th>`).join('')}<th></th></tr></thead>
        <tbody id="isi"></tbody>
      </table>
    </div>
    <p id="kosong" class="kosong" hidden>Belum ada item. Tambah lewat formulir di atas.</p>
  </section>
</main>
<script>
(function () {
  var KOLOM = ${JSON.stringify(def.kolom)};
  var TIPE = ${JSON.stringify(def.jumlah ? def.jumlah.label : '')};
  var KUNCI = ${JSON.stringify(simpan)};
  var CONTOH = ${JSON.stringify(contoh)};
  var data = [];
  var cari = '';
  var contohAktif = false;

  function muat() {
    try {
      var raw = localStorage.getItem(KUNCI);
      var arr = raw ? JSON.parse(raw) : [];
      data = Array.isArray(arr) ? arr : [];
    } catch (e) { data = []; }
    if (!data.length && CONTOH.length) {
      data = CONTOH.map(function (b) {
        var o = {};
        for (var k in b) o[k] = b[k];
        return o;
      });
      contohAktif = true;
      simpan();
    }
  }
  function simpan() {
    try { localStorage.setItem(KUNCI, JSON.stringify(data)); } catch (e) { /* pratinjau berpasir: simpan dilewati */ }
  }
  function esc(teks) {
    return String(teks == null ? '' : teks).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function angka(n) {
    var v = Number(n || 0);
    if (!isFinite(v)) return '0';
    return v.toLocaleString('id-ID', { maximumFractionDigits: 2 });
  }
  function total() {
    var t = 0;
    for (var i = 0; i < data.length; i++) {
      var b = data[i];
      t += ${def.jumlah ? def.jumlah.ekspresi : '0'};
    }
    return t;
  }
  function gambar() {
    var tbody = document.getElementById('isi');
    var kata = cari.trim().toLowerCase();
    var tampil = data.filter(function (b) {
      if (!kata) return true;
      return KOLOM.some(function (k) { return String(b[k.key] == null ? '' : b[k.key]).toLowerCase().indexOf(kata) >= 0; });
    });
    var html = '';
    for (var i = 0; i < tampil.length; i++) {
      var b = tampil[i];
      var idx = data.indexOf(b);
      html += '<tr>';
      for (var j = 0; j < KOLOM.length; j++) {
        var k = KOLOM[j];
        var isi = b[k.key];
        if (k.tipe === 'angka') html += '<td class="angka">' + angka(isi) + '</td>';
        else html += '<td>' + esc(isi) + '</td>';
      }
      html += '<td><button type="button" class="bahaya" data-hapus="' + idx + '">Hapus</button></td></tr>';
    }
    tbody.innerHTML = html;
    document.getElementById('stat-jumlah').textContent = angka(data.length);
    var elTotal = document.getElementById('stat-total');
    if (elTotal) {
      var t = total();
      elTotal.textContent = TIPE.indexOf('Saldo') === 0 ? 'Rp ' + angka(t) : angka(t);
    }
    document.getElementById('kosong').hidden = tampil.length > 0;
    var info = document.getElementById('info-contoh');
    if (info) info.hidden = !contohAktif || tampil.length === 0;
  }
  function tambah(ev) {
    ev.preventDefault();
    var form = document.getElementById('form');
    var baris = {};
    var adaIsi = false;
    for (var i = 0; i < KOLOM.length; i++) {
      var k = KOLOM[i];
      var el = form.elements[k.key];
      var v = el ? String(el.value || '').trim() : '';
      if (k.tipe === 'angka' && v !== '') v = Number(v);
      baris[k.key] = v;
      if (String(v) !== '') adaIsi = true;
    }
    if (!adaIsi) return;
    contohAktif = false;
    data.push(baris);
    simpan();
    gambar();
    form.reset();
    var pertama = form.querySelector('input, select, textarea');
    if (pertama) pertama.focus();
  }
  function hapus(idx) {
    if (idx < 0 || idx >= data.length) return;
    contohAktif = false;
    data.splice(idx, 1);
    simpan();
    gambar();
  }
  function ekspor() {
    var baris = [KOLOM.map(function (k) { return '"' + k.label.replace(/"/g, '""') + '"'; }).join(',')];
    for (var i = 0; i < data.length; i++) {
      baris.push(KOLOM.map(function (k) {
        var v = String(data[i][k.key] == null ? '' : data[i][k.key]).replace(/"/g, '""');
        return '"' + v + '"';
      }).join(','));
    }
    var blob = new Blob(['\\ufeff' + baris.join('\\r\\n')], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'data.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }
  document.getElementById('form').addEventListener('submit', tambah);
  document.getElementById('isi').addEventListener('click', function (ev) {
    var t = ev.target;
    if (t && t.getAttribute) {
      var h = t.getAttribute('data-hapus');
      if (h !== null) hapus(Number(h));
    }
  });
  document.getElementById('cari').addEventListener('input', function (ev) { cari = ev.target.value || ''; gambar(); });
  document.getElementById('ekspor').addEventListener('click', ekspor);
  muat();
  gambar();
})();
</script>
</body>
</html>`;

  return {
    judul,
    jenis: jenisFinal,
    html,
    ringkasan: `${def.label} · ${item.length} item · ${judul}`,
    kegunaan,
    item,
  };
}
