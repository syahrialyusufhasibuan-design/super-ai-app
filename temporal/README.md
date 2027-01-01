# Temporal untuk permintaan chat SuperAI Studio

When a step fails, Temporal retries it. When the process crashes, the workflow resumes from the last saved step instead of starting over. Temporal calls this durable execution, and it is open source (MIT).

Halaman ini merencanakan dan menjalankan satu proses nyata di backend SuperAI Studio sebagai workflow Temporal. Kode aplikasi tidak diubah sama sekali; semua berkas Temporal ada di folder `temporal/`.

## Proses yang dipilih

**Permintaan chat AI** di `src/app/api/chat/route.ts` bersama `src/lib/providers.ts` (`prepareChat`). Sebelum prompt dikirim ke penyedia AI, aplikasi menyamarkan data sensitif dengan penjaga privasi, merangkum lampiran teks yang panjang, lalu mengirim prompt ke penyedia AI.

Langkah proses sebagai aktivitas Temporal (nomor sesuai urutan di `temporal/workflows.mjs`):

1. **`samarkanTeks`** — membungkus `redactPrivacy` dari `src/lib/privacy-guard.ts`. Menyamarkan kunci API, token OAuth, private key PEM, connection string database, kata sandi, nomor rekening, kartu, NIK, email, dan telepon. Kegagalan yang bisa diulang: galat tak terduga saat membaca atau memproses teks (misalnya worker restart di tengah langkah).
2. **`ringkasLampiran`** — membungkus `ringkasEkstraktif` dari `src/lib/summarize-fit.ts`. Merangkum lampiran teks yang lebih panjang dari `ATTACHMENT_FIT_CHARS`. Kegagalan yang bisa diulang: worker berhenti saat merangkum lampiran besar.
3. **`kirimKePenyedia`** — membungkus `quickText` dari `src/lib/providers.ts`. Mengirim prompt dan lampiran yang sudah aman ke penyedia AI. Kegagalan yang bisa diulang: penyedia AI membalas galat, waktu habis, atau jaringan putus. Langkah inilah yang diuji ulang di `temporal/check.mjs` dengan pengganti (stand-in).

## Kebijakan retry

`workflows.mjs` memanggil aktivitas lewat `proxyActivities` dengan `startToCloseTimeout: '2 minutes'` (di atas waktu terlama kirim ke penyedia AI) dan kebijakan retry `{ initialInterval: '1 second', backoffCoefficient: 2, maximumAttempts: 5 }`.

## Isi folder

- `temporal/workflows.mjs` — workflow `permintaanChat`. Impor hanya `@temporalio/workflow`. Menjalankan tiga aktivitas berurutan. Tetap deterministik: tidak ada panggilan jaringan, berkas, atau database di sini.
- `temporal/activities.mjs` — aktivitas yang membungkus fungsi asli aplikasi (`redactPrivacy`, `ringkasEkstraktif`, `quickText`). Fungsi TypeScript diimpor lewat jalur `.ts` karena dijalankan dengan `tsx`.
- `temporal/worker.mjs` — worker dengan `NativeConnection.connect(connectionOptions)` dan `Worker.create({ connection, namespace, taskQueue, workflowsPath, activities })`, lalu `worker.run()`. Konfigurasi koneksi dari `loadClientConnectConfig()` (`@temporalio/envconfig`). Tanpa `.env` Temporal, bawaannya tersambung ke `http://localhost:7233` namespace `default`.
- `temporal/starter.mjs` — pembuat permintaan. Menyiapkan koneksi dengan `loadClientConnectConfig()`, membuat `Client`, lalu memulai workflow `permintaanChat` di task queue `superai-chat`. Prompt diambil dari argumen baris perintah; bila kosong dipakai prompt contoh tanpa data sensitif.
- `temporal/server.mjs` — server Temporal lokal untuk pengembangan dengan Web UI di `http://localhost:8233` (port 7233, `ui: true`). Riwayat hanya di memori. Berhenti dengan SIGINT atau SIGTERM. Hanya untuk pengembangan.
- `temporal/check.mjs` — uji `node:test` yang menjalankan workflow asli di server lokal `TestWorkflowEnvironment.createLocal` dengan aktivitas pengganti bernama asli. Aktivitas `kirimKePenyedia` pengganti gagal sekali lalu berhasil. Uji memastikan workflow selesai dan aktivitas itu dipanggil tepat dua kali. Tidak ada layanan nyata yang dipanggil.

## Perintah pengembang

Jalankan di tiga terminal, dengan SDK sudah terpasang (`npm install`):

1. `npm run temporal:server` — menyalakan server Temporal lokal dan Web UI.
2. `npm run temporal:worker` — menjalankan worker yang mendengarkan task queue `superai-chat`.
3. `npm run temporal:start` — memulai workflow `permintaanChat` (bisa ditambah argumen prompt: `npm run temporal:start -- "Ringkas laporan ini"`).

Lalu buka Web UI di `http://localhost:8233` untuk melihat riwayat workflow, tiap langkah, dan setiap percobaan ulang.

Uji terisolasi: `npm run temporal:test` (menjalankan `node temporal/check.mjs`). Uji ini memakai server lokal dan aktivitas pengganti, jadi tidak perlu server yang sedang hidup dan tidak ada efek samping.

## Efek nyata dari starter

`npm run temporal:start` menjalankan aktivitas asli: `kirimKePenyedia` memanggil penyedia AI sungguhan lewat `quickText`, sesuai konfigurasi penyedia di aplikasi. Ini bisa memakai kuota penyedia atau kunci API di `.env`. Jangan jalankan starter bila tidak ingin panggilan AI nyata.

## Idempotensi

Setiap permintaan memakai `workflowId` tetap (`chat-<timestamp>`) sehingga Temporal tidak menjalankan permintaan yang sama dua kali bila starter diulang dengan ID yang sama. Penyedia AI di proyek ini tidak menerima kunci idempotensi, jadi bila nanti penyedia menerimanya, kirim kunci yang sama (`workflowId`) di header permintaannya. Aktivitas yang diulang dapat mengulang panggilan ke penyedia, dan itu disengaja.

## Data sensitif

Temporal menyimpan setiap input dan hasil aktivitas di riwayat workflow. Langkah 1 menyamarkan prompt sebelum dikirim, tetapi input workflow itu sendiri juga tersimpan. Karena itu `temporal/starter.mjs` sudah menyamarkan prompt dan lampiran dengan `redactPrivacy` sebelum memulai workflow, dan aktivitas `samarkanTeks` memeriksa ulang sebagai lapis kedua.

## Aplikasi tidak berubah

Integrasi ini hanya menambah folder `temporal/`, skrip npm, dan paket SDK. Rute `/api/chat` dan semua kode di `src/` tetap sama; Temporal belum disambungkan ke aplikasi. Setelah cocok, rute chat dapat memanggil starter ini sebagai pengganti panggilan penyedia langsung.

Panduan resmi: https://learn.temporal.io/getting_started/typescript/

Opsional untuk agen pemrogram: `npx skills add temporalio/skill-temporal-developer`
