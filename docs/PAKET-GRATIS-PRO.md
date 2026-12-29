# Paket Gratis & Pro — cara kerja dan cara implementasi

## 1. Yang berbeda

| Fitur | Gratis (Rp0) | Pro (Rp25.000/bulan) |
| --- | --- | --- |
| Semua studio, agen AI, 1.100.000 modul katalog | Ya | Ya |
| 10 studio alat lokal (Ringkas, Headline, SEO, JSON, SRT, Palet, Peta Level, Tabel, Daftar Isi, Sitasi) | Ya | Ya |
| Kuota permintaan AI per hari per profil | 30 | 500 |
| Ekspor TXT / Markdown / JSON | Ya | Ya |
| Ekspor Word (.docx) & PDF di 10 studio alat lokal | Terkunci | Ya |
| Badge Pro di sidebar & dasbor | Tidak | Ya |
| Dukungan pengembangan | Tidak | Ya |

Kuota dihitung per profil di perangkat (`localStorage`) dan direset tiap tengah malam lokal.
Alat lokal (10 studio baru) tidak memakai kuota AI sama sekali.

## 2. Arsitektur yang sudah terpasang

- `src/lib/plan.ts` — sumber tunggal aturan paket: `BATAS_AI`, `FITUR_GRATIS`, `FITUR_PRO`, `PERBANDINGAN_PAKET`, `hasFeature()`, `kuotaAi()`, `pakaiKuotaAi()`, `riwayatKuotaAi()`, `pesanKuotaHabis()`.
- `src/lib/client.ts` — semua panggilan AI dari peramban (`streamChat`, `postJson` untuk `/api/image`, `/api/video`, `/api/translate`, `/api/letter`, `/api/slide`, `/api/animation`, `/api/film`, `/api/audio`, `/api/enhance`, `/api/pixazo`) memakai satu jatah kuota. Bila habis, permintaan tidak dikirim dan UI menampilkan pesan ajakan ke Pro.
- `src/lib/providers.ts` — `quickText()` (dipakai studio AI) juga memakai jatah kuota saat berjalan di peramban; di server tidak dihitung.
- `src/lib/hooks.ts` — `useAiQuota(plan)` memberi angka kuota hidup ke Sidebar dan Dasbor (diperbarui lewat event `superai:ai-quota`).
- `src/components/ToolStudio.tsx` — tombol **Word** dan **PDF** memakai File Forge lokal; paket Gratis melihat kunci dan pesan upgrade, Pro langsung mengunduh.
- `src/lib/license-server.ts` + `src/app/api/license/route.ts` — lisensi Pro bertanda tangan HMAC-SHA256. Format: `SAI1.<payload base64url>.<tanda tangan base64url>`. Server memeriksa tanda tangan, paket, dan tanggal kedaluwarsa.
- `src/components/SettingsPanel.tsx` — kartu paket, tabel perbandingan, tautan pembayaran, dan form aktivasi kode lisensi. Tidak ada lagi tombol yang bisa mengubah Gratis → Pro tanpa kode sah.
- `src/app/page.tsx` — lisensi yang melewati tanggal kedaluwarsa otomatis menurunkan paket ke Gratis.
- `scripts/buat-lisensi.mjs` — pembuat kode lisensi untuk penjual.

## 3. Alur penjualan manual (sudah bisa dipakai hari ini)

1. Pemilik toko membuat tautan pembayaran di penyedia yang dipilih (mis. Midtrans Payment Link, Xendit Payment Link, atau Stripe Payment Link) lalu menempelkannya di **Pengaturan → Paket Gratis & Pro → Tautan pembayaran Pro**.
2. Pembeli membuka tautan itu, membayar Rp25.000, lalu mengirim bukti/nama.
3. Penjual membuat kode lisensi setelah dana masuk:

   ```bash
   npm run lisensi -- --nama "Budi Santoso" --bulan 1
   # atau masa tetap:
   npm run lisensi -- --nama "Budi Santoso" --sampai 2027-12-31
   ```

4. Penjual mengirim kode `SAI1.…` ke pembeli.
5. Pembeli membuka **Pengaturan → Paket Gratis & Pro**, menempel kode, menekan **Aktifkan lisensi Pro**. Aplikasi memverifikasi ke `/api/license`, menyimpan status Pro + tanggal kedaluwarsa di perangkat, dan langsung membuka kuota 500/hari serta ekspor Word/PDF.

### Rahasia lisensi

Atur `PRO_LICENSE_SECRET` di `.env` (server dan skrip harus memakai nilai yang sama). Nilai bawaan hanya untuk pengembangan.

```env
PRO_LICENSE_SECRET=ganti-dengan-string-acak-panjang
```

`scripts/buat-lisensi.mjs` membaca `process.env.PRO_LICENSE_SECRET`; jalankan dengan env yang sama, misalnya `PRO_LICENSE_SECRET=... npm run lisensi -- --nama "Budi" --bulan 1` di Git Bash atau isi lewat `.env` bila skrip memuatnya.

## 4. Otomatisasi pembayaran (webhook + email lisensi)

Webhook sudah terpasang untuk **Midtrans** dan **Xendit**. Setelah pembayaran lunas terverifikasi, server membuat kode lisensi Pro, mengirimnya ke email pembeli lewat Resend, dan mencatat transaksi di SQLite. Respons webhook tidak pernah memuat kode lisensi.

### Endpoint

- `POST /api/payment/webhook/midtrans` — verifikasi `signature_key` = SHA512(`order_id` + `status_code` + `gross_amount` + `MIDTRANS_SERVER_KEY`), dibandingkan dengan waktu konstan.
- `POST /api/payment/webhook/xendit` — verifikasi header `x-callback-token` terhadap `XENDIT_CALLBACK_TOKEN`.
- `GET /api/payment/transactions?limit=50` — riwayat transaksi terbaru (khusus admin).
- `POST /api/payment/transactions` dengan body `{"orderId":"PRO-1001","email":"opsional@contoh.id"}` — kirim ulang email lisensi (khusus admin).

Kedua endpoint admin memakai header `Authorization: Bearer <PAYMENT_ADMIN_KEY>` atau `x-admin-key`. Status respons webhook: `200` untuk notifikasi sah (termasuk duplikat dan status non-lunas), `401` tanda tangan/token salah, `400` payload tidak valid, `404` gateway tidak dikenal, `503` env gateway belum diatur.

### Variabel env

Salin `.env.example` ke `.env.local` di server, lalu isi nilainya:

```env
PRO_LICENSE_SECRET=string-acak-panjang-yang-sama-dengan-skrip-lisensi
MIDTRANS_SERVER_KEY=SB-Mid-server-...
XENDIT_CALLBACK_TOKEN=token-callback-dari-dashboard-xendit
PAYMENT_ADMIN_KEY=string-acak-panjang-untuk-admin
PAYMENT_DB_FILE=data/payments.sqlite
PRO_PRICE_IDR=25000
PRO_MONTHS=1
RESEND_API_KEY=re_...
LICENSE_FROM_EMAIL=SuperAI Studio <lisensi@domain-anda.id>
```

- `PRO_PRICE_IDR` adalah harga minimal; pembayaran dengan nominal lebih kecil dicatat `amount_mismatch` dan tidak menerbitkan lisensi. `PRO_MONTHS` menentukan masa berlaku lisensi yang diterbitkan.
- `LICENSE_FROM_EMAIL` harus memakai domain yang sudah diverifikasi di Resend. Bila `RESEND_API_KEY` belum diisi, lisensi tetap diterbitkan dan tercatat di riwayat dengan status pengiriman `failed`.

### Alur otomatis

1. Pembeli membuka tautan pembayaran Pro dari **Pengaturan → Paket Gratis & Pro**, lalu membayar.
2. Gateway mengirim callback ke URL webhook: Midtrans (Settings → Payment → Notification URL) `https://<domain>/api/payment/webhook/midtrans`; Xendit (Callback URL invoice/payment) `https://<domain>/api/payment/webhook/xendit`.
3. Server memverifikasi tanda tangan/token, lalu memetakan status: Midtrans `settlement` atau `capture` (fraud accept/kosong) dan Xendit `PAID`/`SETTLED` menjadi `paid`; `pending`, `failed`, `expired`, `refunded` hanya dicatat di riwayat.
4. Untuk status `paid`: nominal dicek, kode lisensi dibuat dengan `createLicenseCode({ name, months: PRO_MONTHS })`, disimpan lebih dulu, lalu dikirim lewat Resend.
5. Idempotensi: callback ulang untuk order yang sama tidak pernah membuat kode kedua. Bila email sebelumnya gagal, callback berikutnya (atau `POST /api/payment/transactions`) mengirim ulang kode yang sama. Refund menandai transaksi `refunded` tanpa menghapus kode dari riwayat.
6. Pembeli menempel kode dari email di **Pengaturan → Paket Gratis & Pro → Aktifkan lisensi Pro**.

### Uji lokal

```bash
# Riwayat transaksi (tanpa env admin → 503, kunci salah → 401)
curl -i http://127.0.0.1:3000/api/payment/transactions?limit=20 \
  -H "Authorization: Bearer $PAYMENT_ADMIN_KEY"

# Kirim ulang email lisensi untuk satu order
curl -X POST http://127.0.0.1:3000/api/payment/transactions \
  -H "Authorization: Bearer $PAYMENT_ADMIN_KEY" -H "Content-Type: application/json" \
  -d '{"orderId":"PRO-1001"}'
```

Verifikasi tanda tangan, pemetaan status, idempotensi, retry email, nominal kurang, refund, riwayat SQLite, dan template email diuji tanpa kredensial asli lewat `npm run check:parsers` (tes berawalan `Pembayaran:`). Callback gateway sungguhan dan pengiriman email nyata membutuhkan kunci Midtrans/Xendit/Resend di atas.

## 5. Batasan yang perlu diketahui

- Karena aplikasi berjalan di perangkat pengguna tanpa login, kuota AI dan status Pro disimpan di perangkat dan secara teknis bisa dimanipulasi pengguna yang paham devtools. Untuk model bisnis ketat, pindahkan verifikasi kuota dan langganan ke server dengan akun pengguna.
- Kode lisensi saat ini tidak terikat ke satu perangkat; siapa pun yang memegang kode bisa memakainya sampai kedaluwarsa. Tambahkan ID perangkat di payload bila perlu.
