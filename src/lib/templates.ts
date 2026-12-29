/**
 * Templat starter — spesifikasi singkat yang ditempel ke prompt Studio Aplikasi / Coder Agent.
 * Tujuan: keluaran konsisten, punya id/struktur yang bisa diperiksa penguji otomatis
 * (tombol .catat/simpan, tabel tbody, input cari, localStorage, viewport 390px).
 */

export interface Template {
  id: string;
  name: string;
  kind: 'app' | 'game';
  blurb: string;
  spec: string;
}

export const TEMPLATES: Template[] = [
  {
    id: 'pencatat',
    name: 'Pencatat + tabel',
    kind: 'app',
    blurb: 'Formulir → tabel data → hitung total → simpan lokal → CSV',
    spec:
      'JENIS: aplikasi pencatat satu halaman.\n' +
      'WAJIB ADA:\n' +
      '- form id="form-data" dengan input id="nama", id="jumlah" (number), id="tanggal" (date) dan tombol type="submit" bertuliskan "Simpan".\n' +
      '- tombol "Cari" / input id="cari" yang menyaring baris tabel secara langsung.\n' +
      '- tabel id="tabel" dengan <thead> (Nama, Jumlah, Tanggal) dan <tbody> tempat baris data.\n' +
      '- kartu total: elemen id="total" berisi penjumlahan kolom jumlah, diperbarui tiap data berubah.\n' +
      '- penyimpanan localStorage kunci "data-v1"; muat ulang halaman datanya tetap ada; tombol "Hapus" per baris boleh ada, jangan tombol "reset" atau "hapus semua" yang langsung jalan.\n' +
      '- tombol "Unduh CSV" yang menyusun CSV dari tabel (tanpa library eksternal).\n' +
      'Validasi: tolak nama kosong dan jumlah bukan angka, tampilkan pesan di dalam halaman (bukan alert).',
  },
  {
    id: 'kasir',
    name: 'Kasir sederhana',
    kind: 'app',
    blurb: 'Keranjang, subtotal, diskon, struk, laporan harian',
    spec:
      'JENIS: aplikasi kasir (point of sale) satu halaman.\n' +
      'WAJIB ADA:\n' +
      '- daftar barang (id="menu") dari array bawaan berisi 6 barang {nama, harga}; pencarian input id="cari".\n' +
      '- tombol "Tambah" per barang yang memasukkan barang ke keranjang (id="keranjang") dengan pengatur jumlah (id="qty-naik", id="qty-turun").\n' +
      '- tabel id="tabel-keranjang" dengan <tbody> dan kolom Nama, Qty, Harga, Jumlah.\n' +
      '- elemen id="subtotal", id="diskon" (input persen), id="total" yang dihitung ulang setiap perubahan.\n' +
      '- tombol "Simpan Transaksi" yang menyimpan ke localStorage kunci "transaksi-v1" lalu menampilkan struk (div id="struk") berisi nomor transaksi, tanggal, dan total.\n' +
      '- kartu "Total harian" (id="total-hari") yang menjumlahkan transaksi hari ini dan ikut terisi dari data contoh.\n' +
      'Jangan pakai alert/confirm/prompt; semua umpan balik di dalam halaman. Sertakan <meta name="viewport"> dan tata letak tetap rapi pada lebar 390px.',
  },
  {
    id: 'absensi',
    name: 'Absensi pegawai',
    kind: 'app',
    blurb: 'Daftar nama, tandai hadir, rekap per tanggal',
    spec:
      'JENIS: aplikasi absensi satu halaman.\n' +
      'WAJIB ADA:\n' +
      '- input id="nama" + tombol "Tambah Pegawai" (menyimpan ke array + localStorage "pegawai-v1").\n' +
      '- tabel id="tabel" dengan <tbody>: Nama, Status (hadir/izin/sakit/absen lewat select id="status-i"), Keterangan.\n' +
      '- pemilih tanggal id="tanggal" sebagai kunci rekap harian.\n' +
      '- tombol "Simpan Absensi" yang menulis rekap ke localStorage kunci "absensi-v1" (format {tanggal, items:[{nama,status,ket}]}).\n' +
      '- kartu rekap id="rekap" berisi jumlah hadir, izin, sakit, absen yang berubah saat status dipilih.\n' +
      '- input id="cari" untuk menyaring baris tabel.\n' +
      'Tanpa alert/confirm; tampilkan pesan validasi di halaman. Responsif sampai lebar 390px.',
  },
  {
    id: 'chat-pesan',
    name: 'Chat ala WhatsApp',
    kind: 'app',
    blurb: 'Daftar chat, gelembung pesan, centang, balasan otomatis, cari, tema gelap',
    spec:
      'JENIS: aplikasi pesan instan satu halaman, gaya WhatsApp, tanpa server.\n' +
      'WAJIB ADA:\n' +
      '- data contoh minimal 4 kontak {id, nama, avatar (huruf awal), status} dan percakapan awalnya; disimpan di localStorage kunci "chat-v1".\n' +
      '- sidebar daftar chat ber-id="daftar-chat", tiap item ber-class "chat-item" (nama, cuplikan pesan terakhir, jam, lencana belum dibaca) yang bisa diklik untuk membuka percakapan.\n' +
      '- input cari ber-id="cari" yang menyaring daftar chat berdasarkan nama atau isi pesan.\n' +
      '- area percakapan dengan judul kontak aktif dan daftar gelembung ber-id="daftar-pesan"; tiap pesan adalah elemen ber-class "bubble" berisi teks, jam, dan tanda centang (\u2713 terkirim, \u2713\u2713 dibaca). Pesan sendiri rata kanan (hijau), lawan bicara rata kiri (abu).\n' +
      '- form id="form-pesan" dengan input/textarea id="pesan" dan tombol type="submit" bertuliskan "Kirim". Pesan kosong ditolak dengan pesan di halaman (bukan alert). Setelah dikirim, pesan masuk daftar, tersimpan, dan kontak membalas otomatis dalam \u00b11 detik (balasan sederhana dari kalimat siap pakai).\n' +
      '- tombol "Chat Baru" (id="chat-baru") yang menambah kontak dari input nama (id="nama-baru"), tanpa prompt/alert.\n' +
      '- tombol tema terang/gelap (id="tema") yang mengganti variabel warna dan tersimpan di localStorage.\n' +
      '- tangkapan waktu "09:41" pada tiap pesan, dan tanggal di header.\n' +
      'Tata letak: dua kolom di layar lebar, tetapi pada lebar 390px hanya satu kolom yang tampil (daftar chat ATAU percakapan) dengan tombol kembali; tidak boleh ada lebar tetap di atas 360px, gunakan persen/minmax(0,1fr) dan overflow-y:auto pada daftar. Jangan memakai alert/confirm/prompt; jangan memakai library eksternal; semua CSS dan JS inline; sertakan <meta name="viewport">. Buat tampilan modern: header aplikasi, avatar bulat berwarna, sudut membulat, ikon memakai karakter Unicode (bukan gambar luar).',
  },
  {
    id: 'channel-grup',
    name: 'Grup & Channel ala Telegram',
    kind: 'app',
    blurb: 'Grup dan channel siaran, pin, reaksi emoji, daftar anggota, pencarian',
    spec:
      'JENIS: aplikasi grup dan channel ala Telegram satu halaman, tanpa server.\n' +
      'WAJIB ADA:\n' +
      '- data contoh minimal 3 grup/channel {id, nama, jenis (grup|channel), anggota, ikon huruf, pesan-pesan awal}; disimpan di localStorage kunci "tele-v1".\n' +
      '- sidebar ber-id="daftar-chat" dengan item ber-class "chat-item" (ikon huruf, nama, jenis, jumlah anggota, cuplikan pesan terakhir).\n' +
      '- input cari id="cari" untuk menyaring grup/channel.\n' +
      '- panel percakapan berisi header (nama, jenis, jumlah anggota), daftar pesan ber-id="daftar-pesan" dengan gelembung ber-class "bubble", jam pesan, nama pengirim, dan tombol reaksi emoji (\ud83d\udc4d \u2764\ufe0f \ud83d\ude02) yang menambah/menghapus reaksi pada pesan dan tersimpan.\n' +
      '- tombol "Sematkan" pada tiap pesan yang menandai satu pesan tersemat di bagian atas percakapan (id="disematkan").\n' +
      '- form id="form-pesan" dengan input id="pesan" dan tombol submit "Kirim"; pesan tersimpan ke grup/channel aktif. Untuk channel, hanya pengelola yang bisa mengirim: tampilkan keterangan dan nonaktifkan input dengan benar.\n' +
      '- tombol "Buat Grup" (id="buat-grup") dengan input nama (id="nama-baru") dan pilihan jenis (id="jenis-baru"), tanpa prompt/alert.\n' +
      '- panel anggota ber-id="anggota" yang menampilkan daftar anggota grup aktif.\n' +
      'Responsif sampai 390px (satu kolom bergantian antara daftar dan percakapan), tanpa lebar tetap di atas 360px, tanpa alert/confirm/prompt, tanpa library eksternal. Semua CSS dan JS inline, sertakan <meta name="viewport">, sudut membulat, dan warna aksen biru ala Telegram.',
  },
  {
    id: 'toko-online',
    name: 'Toko Online ala Marketplace',
    kind: 'app',
    blurb: 'Katalog produk, keranjang, kupon, ongkir, checkout, riwayat pesanan',
    spec:
      'JENIS: toko online satu halaman, tanpa server.\n' +
      'WAJIB ADA:\n' +
      '- data contoh minimal 8 produk {id, nama, harga, kategori, stok, ikon (huruf/emoji)}; pesanan dan keranjang disimpan di localStorage kunci "toko-v1".\n' +
      '- grid katalog ber-id="katalog" dengan kartu produk (nama, harga rupiah, kategori, stok) dan tombol "Tambah" per produk; input cari id="cari" yang menyaring nama produk; select id="kategori" untuk menyaring kategori.\n' +
      '- panel keranjang ber-id="keranjang" berisi tabel id="tabel-keranjang" dengan <tbody> (Nama, Qty, Harga, Jumlah), tombol qty + dan - per baris, serta tombol hapus baris.\n' +
      '- input kupon id="kupon" (kode "HEMAT10" memberi diskon 10%, kode lain ditolak dengan pesan di halaman), select id="ongkir" (Reguler 15000, Kilat 25000, Ambil sendiri 0).\n' +
      '- ringkasan id="subtotal", id="diskon", id="ongkir-tampil", dan id="total" yang dihitung ulang tiap perubahan.\n' +
      '- form checkout id="form-checkout" dengan input id="nama", id="hp", id="alamat" dan tombol type="submit" bertuliskan "Buat Pesanan"; pesanan kosong ditolak dengan pesan di halaman (bukan alert). Saat berhasil, pesanan masuk riwayat (localStorage), stok berkurang, keranjang dikosongkan, dan struk ringkas tampil di id="struk" berisi nomor pesanan, tanggal, item, dan total.\n' +
      '- daftar riwayat pesanan ber-id="riwayat-pesanan" (nomor, tanggal, total, status) dengan tombol "Batalkan" yang mengembalikan stok.\n' +
      '- penyimpanan otomatis: muat ulang halaman, katalog, keranjang, dan riwayat tetap ada.\n' +
      'Tata letak: dua kolom di layar lebar (katalog | keranjang), pada lebar 390px menjadi satu kolom yang bisa digulir; tidak ada lebar tetap di atas 360px, gunakan persen/minmax(0,1fr), bungkus tabel dengan overflow-x:auto. Tanpa alert/confirm/prompt, tanpa library eksternal, semua CSS dan JS inline, sertakan <meta name="viewport">, warna aksen oranye, sudut membulat.',
  },
  {
    id: 'keuangan-grafik',
    name: 'Dasbor Keuangan + Grafik',
    kind: 'app',
    blurb: 'Pemasukan/pengeluaran, saldo, grafik canvas, filter bulan, ekspor-impor JSON/CSV',
    spec:
      'JENIS: aplikasi keuangan pribadi satu halaman.\n' +
      'WAJIB ADA:\n' +
      '- data contoh 6 transaksi {id, nama, jumlah, jenis (pemasukan|pengeluaran), kategori, tanggal} dan disimpan di localStorage kunci "keuangan-v1".\n' +
      '- form id="form-transaksi" dengan input id="nama", id="jumlah" (number), select id="jenis" (pemasukan/pengeluaran), select id="kategori" (Makan, Transportasi, Gaji, Belanja, Lainnya), input id="tanggal" (date), dan tombol type="submit" bertuliskan "Simpan". Validasi di halaman: nama kosong atau jumlah bukan angka positif ditolak dengan pesan (bukan alert).\n' +
      '- kartu ringkasan id="saldo", id="total-masuk", id="total-keluar" yang dihitung ulang tiap data berubah.\n' +
      '- tabel id="tabel-transaksi" dengan <tbody> (Tanggal, Nama, Kategori, Jenis, Jumlah) dan tombol "Hapus" per baris.\n' +
      '- grafik batang di <canvas id="grafik" width="640" height="260"> yang menggambar total pemasukan vs pengeluaran per kategori atau per bulan dari data nyata (tanpa library); tampilkan keterangan teks di id="grafik-info".\n' +
      '- filter bulan select id="bulan" (Semua bulan + bulan yang ada datanya) dan input cari id="cari" yang menyaring tabel; keduanya memperbarui ringkasan dan grafik.\n' +
      '- tombol "Unduh CSV" yang menyusun CSV transaksi yang sedang tampil, dan tombol "Cadangkan JSON" serta input file id="impor-json" untuk memuat kembali data dari berkas cadangan (data salah ditolak dengan pesan di halaman).\n' +
      'Responsif sampai 390px (ringkasan bertumpuk, tabel dalam wadah overflow-x:auto), tanpa alert/confirm/prompt, tanpa library eksternal, semua CSS dan JS inline, sertakan <meta name="viewport">, tema terang dengan aksen hijau.',
  },
  {
    id: 'tebak-angka',
    name: 'Game tebak angka',
    kind: 'game',
    blurb: 'Tebak + skor + rekor localStorage',
    spec:
      'JENIS: game tebak angka satu halaman (tanpa canvas).\n' +
      'WAJIB ADA:\n' +
      '- angka rahasia 1-100 dihasilkan saat mulai; tombol "Mulai" id="mulai" dan tombol "Cek" (type submit) pada form id="form-tebak".\n' +
      '- input id="tebakan" (number). Petunjuk di div id="petunjuk" berisi "terlalu besar/terlalu kecil/benar".\n' +
      '- penghitung percobaan id="percobaan" dan skor id="skor" (menambah saat benar, sesuai jarak tebakan).\n' +
      '- rekor terbaik di localStorage kunci "rekor-v1" ditampilkan pada id="rekor"; perbarui hanya bila skor lebih tinggi.\n' +
      '- tabel id="riwayat" dengan <tbody> berisi baris percobaan (tebakan, hasil) agar mudah diuji otomatis.\n' +
      'Jangan pakai alert/confirm. Sertakan <meta name="viewport"> dan layout tetap dipakai di lebar 390px.',
  },
  {
    id: 'canvas-1d',
    name: 'Game canvas "hindari rintangan"',
    kind: 'game',
    blurb: 'requestAnimationFrame, skor, tab/spasi, highscore',
    spec:
      'JENIS: game 2D satu berkas dengan <canvas id="game" width="800" height="450"> (skala otomatis ke lebar layar).\n' +
      'WAJIB ADA:\n' +
      '- loop requestAnimationFrame + delta waktu (tidak bergantung FPS).\n' +
      '- pemain kotak yang melompat dengan tombol spasi/panah atas dan tombol di layar id="lompat" (penting untuk uji otomatis: klik tombol harus effectif sama dengan tekan spasi).\n' +
      '- rintangan yang bergerak dari kanan ke kiri, tumbukan menghentikan game.\n' +
      '- skor id="skor" yang bertambah tiap rintangan terlewati dan tinggi skor (level) ikut naik.\n' +
      '- tombol "Mulai" id="mulai" dan "Isi ulang" id="reset-game"; highscore disimpan di localStorage kunci "highscore-v1" dan tampil di id="highscore".\n' +
      '- teks status game di id="status" (siap/main/selesai) supaya penguji bisa membaca hasil.\n' +
      'Semua kode dalam satu berkas HTML (style + script inline), tanpa library eksternal, tanpa alert.',
  },
  {
    id: 'kuis',
    name: 'Kuis pilihan ganda',
    kind: 'game',
    blurb: 'Bank soal, progress, nilai akhir, review',
    spec:
      'JENIS: aplikasi kuis satu halaman.\n' +
      'WAJIB ADA:\n' +
      '- array 8 soal {tanya, opsi:[4], benar:index} bawaan (data contoh).\n' +
      '- progress "soal ke-N dari 8" pada id="progress" dan bar progress visual.\n' +
      '- tombol opsi (class "opsi") yang menandai jawaban dipilih lalu menonaktifkan opsi lain; tombol "Lanjut" id="lanjut" untuk pindah soal (jawaban kosong ditolak dengan pesan di halaman, bukan alert).\n' +
      '- nilai akhir di id="nilai" (persentase) dan tabel review id="tabel-review" dengan <tbody>: nomor, status benar/salah.\n' +
      '- tombol "Kerjakan lagi" id="mulai-ulang"; skor terbaik disimpan di localStorage kunci "kuis-terbaik-v1" dan tampil di id="terbaik".\n' +
      'Responsif pada 390px; tanpa dependensi eksternal.',
  },
];

/** Templat starter khusus situs web untuk Studio Website. */
export const WEBSITE_TEMPLATES: Template[] = [
  {
    id: 'landing-produk',
    name: 'Landing page produk',
    kind: 'app',
    blurb: 'Hero, fitur, harga, testimoni, CTA, formulir kontak',
    spec:
      'JENIS: landing page produk satu halaman.\n' +
      'WAJIB ADA:\n' +
      '- header dengan logo/nama produk dan navigasi jangkar ke bagian #fitur, #harga, #testimoni, #kontak.\n' +
      '- hero berisi judul, subjudul, dan tombol CTA utama yang menggulir ke #kontak.\n' +
      '- bagian fitur (minimal 3 kartu), tabel harga (minimal 2 paket dengan tombol pilih), dan testimoni (minimal 3 kutipan).\n' +
      '- formulir kontak id="form-kontak" dengan input id="nama", id="email", textarea id="pesan" dan tombol type="submit" bertuliskan "Kirim"; validasi email dan nama kosong ditampilkan di halaman (bukan alert).\n' +
      '- footer dengan tautan navigasi, kontak, dan tahun berjalan.\n' +
      'Sertakan <meta name="viewport">, <meta name="description">, <title> yang jelas, dan tag Open Graph dasar. Responsif sampai 390px (menu bisa menyusut/hamburger), tanpa library eksternal, CSS dan JS inline.',
  },
  {
    id: 'portofolio',
    name: 'Portofolio',
    kind: 'app',
    blurb: 'Galeri karya, filter kategori, lightbox, tentang, kontak',
    spec:
      'JENIS: situs portofolio pribadi satu halaman.\n' +
      'WAJIB ADA:\n' +
      '- header dengan nama pemilik dan navigasi jangkar ke #karya, #tentang, #kontak.\n' +
      '- bagian karya berupa galeri (minimal 6 item data contoh {judul, kategori, warna/emoji}) yang dirender dari array; input cari id="cari" atau tombol filter kategori (class "filter") yang menyaring galeri.\n' +
      '- klik item membuka lightbox (elemen id="lightbox" tersembunyi secara default) berisi judul, keterangan, dan tombol tutup; tombol Escape juga menutup.\n' +
      '- bagian tentang berisi biografi singkat dan daftar keahlian.\n' +
      '- bagian kontak id="kontak" dengan alamat email (mailto) dan tautan media sosial.\n' +
      '- footer dengan hak cipta.\n' +
      'Sertakan <meta name="viewport">, <meta name="description">, <title> yang jelas. Responsif sampai 390px, tanpa library eksternal, CSS dan JS inline.',
  },
  {
    id: 'umkm-lokal',
    name: 'Website UMKM',
    kind: 'app',
    blurb: 'Beranda, katalog, pemesanan WhatsApp, peta, jam buka',
    spec:
      'JENIS: situs usaha kecil satu halaman.\n' +
      'WAJIB ADA:\n' +
      '- header dengan nama usaha dan navigasi jangkar ke #produk, #lokasi, #kontak.\n' +
      '- hero singkat dengan deskripsi usaha dan tombol "Pesan Sekarang".\n' +
      '- katalog produk (minimal 6 item data contoh {nama, harga, kategori}) dengan input cari id="cari" untuk menyaring nama produk.\n' +
      '- tombol "Pesan via WhatsApp" yang membuka tautan wa.me dengan teks pesanan berisi nama produk dan harga (tanpa server).\n' +
      '- bagian lokasi berisi alamat, jam buka (tabel hari dan jam), dan tautan peta ke OpenStreetMap berdasarkan alamat (tanpa embed berat).\n' +
      '- bagian kontak dengan nomor telepon, email, dan tautan media sosial.\n' +
      '- footer dengan nama usaha dan tahun berjalan.\n' +
      'Sertakan <meta name="viewport">, <meta name="description">, <title> yang jelas. Responsif sampai 390px, tanpa library eksternal, CSS dan JS inline.',
  },
  {
    id: 'blog-artikel',
    name: 'Blog sederhana',
    kind: 'app',
    blurb: 'Daftar artikel, halaman baca, pencarian, tag',
    spec:
      'JENIS: situs blog statis satu halaman dengan tampilan berpindah antar-tampilan (bukan server).\n' +
      'WAJIB ADA:\n' +
      '- data contoh minimal 5 artikel {id, judul, ringkasan, isi, tag, tanggal}.\n' +
      '- header dengan nama blog dan input cari id="cari" yang menyaring artikel berdasarkan judul, ringkasan, atau tag.\n' +
      '- daftar artikel ber-id="daftar-artikel" dengan kartu ber-class "kartu-artikel" (judul, tanggal, tag, ringkasan) dan tombol "Baca".\n' +
      '- tautan/daftar tag yang menyaring artikel bila diklik.\n' +
      '- tampilan baca artikel (id="baca-artikel") yang menampilkan judul, tanggal, tag, isi lengkap, dan tombol "Kembali" ke daftar; hanya satu tampilan yang terlihat pada satu waktu.\n' +
      '- footer dengan nama blog dan tahun berjalan.\n' +
      'Sertakan <meta name="viewport">, <meta name="description">, <title> yang jelas. Responsif sampai 390px, tanpa library eksternal, CSS dan JS inline.',
  },
];

/** Templat aplikasi bertema AI untuk Studio Aplikasi (klon aplikasi AI populer, tanpa server). */
export const AI_APP_TEMPLATES: Template[] = [
  {
    id: 'ai-kode-cursor',
    name: 'Editor kode ala Cursor',
    kind: 'app',
    blurb: 'Daftar berkas, editor kode, chat AI tiruan lokal, terapkan usulan',
    spec:
      'JENIS: aplikasi editor kode satu halaman ala Cursor AI, tanpa server dan tanpa AI sungguhan.\n' +
      'WAJIB ADA:\n' +
      '- sidebar daftar berkas ber-id="daftar-berkas" (minimal 3 berkas contoh: index.html, styles.css, app.js) yang bisa diklik untuk membuka isinya di editor.\n' +
      '- editor textarea id="editor" berisi isi berkas aktif, tombol "Simpan" yang menyimpan ke array + localStorage kunci "aikode-v1".\n' +
      '- panel chat AI ber-id="panel-chat" dengan riwayat pesan (class "pesan"), textarea/input id="perintah" dan tombol "Kirim".\n' +
      '- balasan AI tiruan dibuat lokal dari aturan sederhana (mis. perintah mengandung "tambah komentar" → menambahkan komentar ke berkas aktif; "perbaiki" → pesan saran). Tampilkan usulan perubahan pada elemen id="usulan" dengan tombol "Terapkan" dan "Tolak". Terapkan menulis usulan ke berkas aktif dan menyimpannya.\n' +
      '- indikator berkas aktif id="berkas-aktif" dan jumlah berkas.\n' +
      'Tata letak dua kolom (sidebar/editor | chat), satu kolom di lebar 390px. Tanpa alert/confirm/prompt, tanpa library eksternal, CSS dan JS inline, sertakan <meta name="viewport">.',
  },
  {
    id: 'ai-chat-gpt',
    name: 'Chat AI ala ChatGPT',
    kind: 'app',
    blurb: 'Percakapan, riwayat, preset prompt, balasan tiruan lokal',
    spec:
      'JENIS: aplikasi chat AI satu halaman ala ChatGPT, tanpa server.\n' +
      'WAJIB ADA:\n' +
      '- sidebar daftar percakapan ber-id="daftar-chat" dengan tombol "Obrolan Baru" (id="chat-baru") yang membuat percakapan kosong; percakapan disimpan di localStorage kunci "aichat-v1".\n' +
      '- area pesan ber-id="daftar-pesan" dengan gelembung user (kanan) dan asisten (kiri); setiap balasan asisten berupa teks tiruan lokal dari kata kunci (mis. kata "kode" → blok kode contoh, "ringkas" → ringkasan kalimat pengguna).\n' +
      '- form id="form-pesan" dengan textarea id="pesan" dan tombol type="submit" "Kirim"; pesan kosong ditolak dengan pesan di halaman (bukan alert).\n' +
      '- pilihan preset prompt (minimal 3 chip) yang mengisi kolom pesan saat diklik.\n' +
      '- tombol salin jawaban asisten dan tombol hapus percakapan; tindakan hapus memakai konfirmasi di dalam halaman.\n' +
      'Responsif: sidebar disembunyikan/dibuka dengan tombol di lebar 390px. Tanpa alert/confirm/prompt, tanpa library eksternal, CSS dan JS inline, sertakan <meta name="viewport">.',
  },
  {
    id: 'ai-jawab-perplexity',
    name: 'Pencari jawaban ala Perplexity',
    kind: 'app',
    blurb: 'Tanya jawab, daftar sumber tiruan, riwayat pencarian',
    spec:
      'JENIS: aplikasi tanya jawab bergaya mesin pencari AI ala Perplexity, tanpa server.\n' +
      'WAJIB ADA:\n' +
      '- form id="form-tanya" dengan input id="tanya" dan tombol type="submit" "Tanya"; pertanyaan kosong ditolak dengan pesan di halaman.\n' +
      '- setelah bertanya, tampilkan kotak jawaban ber-id="jawaban" berisi teks tiruan lokal yang merangkum pertanyaan, diikuti daftar sumber ber-id="sumber" (minimal 3 kartu sumber tiruan dengan judul, domain, dan kutipan; domain tidak boleh dibuat seolah situs nyata — beri label "contoh").\n' +
      '- saran pertanyaan lanjutan (minimal 3 tombol chip) yang mengisi kolom tanya saat diklik.\n' +
      '- daftar riwayat pertanyaan ber-id="riwayat" yang tersimpan di localStorage kunci "aitanya-v1" dan bisa diklik untuk menampilkan lagi jawabannya; tombol "Hapus riwayat" dengan konfirmasi di dalam halaman.\n' +
      '- label jelas "Mode demo lokal, bukan pencarian internet nyata" agar pengguna tidak tertipu.\n' +
      'Responsif sampai 390px, tanpa alert/confirm/prompt, tanpa library eksternal, CSS dan JS inline, sertakan <meta name="viewport">.',
  },
  {
    id: 'ai-gambar',
    name: 'Pembuat gambar AI tiruan',
    kind: 'app',
    blurb: 'Prompt → gambar abstrak di canvas, galeri, unduh PNG',
    spec:
      'JENIS: aplikasi pembuat gambar AI tiruan satu halaman, tanpa server dan tanpa model AI.\n' +
      'WAJIB ADA:\n' +
      '- form id="form-gambar" dengan input id="prompt" dan tombol type="submit" "Buat"; prompt kosong ditolak dengan pesan di halaman.\n' +
      '- tombol opsi gaya (minimal 3 chip: mis. Neon, Pastel, Gelap) dan select id="ukuran" (Persegi, Lanskap, Potret).\n' +
      '- hasil berupa <canvas id="kanvas" width="512" height="512"> yang menggambar pola abstrak/histogram dari hash teks prompt (warna, bentuk, gradien) secara deterministik — prompt sama menghasilkan gambar sama. Tidak ada gambar eksternal.\n' +
      '- galeri riwayat ber-id="galeri" (minimal menyimpan prompt, gaya, dan dataURL kecil) di localStorage kunci "aigambar-v1"; tiap item bisa diklik untuk ditampilkan ulang dan punya tombol "Unduh PNG".\n' +
      '- label jelas "Gambar tiruan lokal (bukan hasil model AI)".\n' +
      'Responsif sampai 390px, tanpa alert/confirm/prompt, tanpa library eksternal, CSS dan JS inline, sertakan <meta name="viewport">.',
  },
];

/** Tempel spesifikasi templat ke ide pengguna. */
export function withTemplate(idea: string, t: Template): string {
  const raw = idea.trim();
  const marker = 'IDE PAKAIAN:\n';
  // Menekan chip templat lain mengganti spesifikasi lama, bukan menumpuknya.
  const base = raw.includes(marker) ? raw.slice(raw.indexOf(marker) + marker.length).trim() : raw;
  return `${t.spec}\n\nIDE PAKAIAN:\n${base || t.blurb}`;
}
