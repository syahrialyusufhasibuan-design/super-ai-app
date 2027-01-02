# Alur Chat → Aplikasi

## Ringkasan
Chat bisa membuat website lewat aksi `@@tool website`. Hasilnya disimpan lewat `/api/app-publish` sebagai proyek aplikasi kecil yang punya `appId` dan `previewUrl`. Di chat, kartu hasil (`ChatToolCards`) menampilkan pratinjau website, tombol **Unduh HTML**, tombol **Buka Studio Aplikasi**, dan tombol **Publikasikan** satu klik.

## Urutan langkah
1. Ketik `@@tool website` di chat dengan deskripsi singkat.
2. Chat menjalankan alat website dan menyimpan hasilnya ke `/api/app-publish`.
3. Kartu hasil muncul di chat dengan pratinjau, tombol unduh, tombol buka studio, dan tombol publikasi.
4. Bila `appId` ada, tombol **Buka Studio Aplikasi** memindahkan ke tab `app` dan membuka proyek yang sesuai, bukan proyek pertama.
5. Di Studio Aplikasi, tombol **Publikasikan** mengunggah paket PWA dan menampilkan tautan HTTPS bila proses berhasil.

## Syarat
- Publikasi satu klik: pengaturan harus memuat `netlifyToken` (di Pengaturan → Publikasi PWA). Bila token kosong, tombol **Publikasikan** tidak aktif dan tidak menampilkan hasil publikasi.
- Kartu website hanya menampilkan tombol unduh dan buka studio bila hasilnya punya HTML.
- Buka studio dari kartu dibuka lewat `onOpenAppStudio` dari panel chat; `AppStudio` memuat proyek awal dari `initialProjectId`.

## Tes yang menjangkau alur ini
- `tests/app-publish.test.mjs`: rute `/api/app-publish`, penyimpanan aplikasi, `appId`, `previewUrl`, dan alat website.
- `tests/studio-tools.test.mjs`: eksekusi alat website dan artefak hasil.
- `tests/app-preview.test.mjs`: pratinjau AppStudio memuat HTML yang tersimpan.
- `tests/check-chat-website-result.mjs`: verifikasi kartu website (jika tersedia dan stabil).
