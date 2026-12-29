# Penyelarasan SuperAI Studio dengan Nexus

Dokumen ini memetakan **prioritas fitur** dan **arsitektur** [Nexus (nexus-research-lab/nexus)](https://github.com/nexus-research-lab/nexus) ke SuperAI Studio, lalu mencatat apa yang sudah diselaraskan di kode, apa yang belum, dan apa yang sengaja tidak diadopsi.

Sumber acuan Nexus: `README.md` dan `docs/nexus-architecture-blueprint.md` (status 2026-08-11).

## 1. Ringkasan keputusan

Nexus adalah platform kolaborasi multi-agen dengan produk Go + Web + desktop, Runtime `nxs` terpisah (proses sendiri, protokol `stream-json`), Room, Goal/WorkGraph, Echo, Skill, Connector, dan basis data produk.

SuperAI Studio adalah workspace AI lokal di browser: UI Next.js, API route Next.js, penyedia AI gratis tanpa kunci, dan hampir semua data di perangkat pengguna.

Yang disatukan adalah **konsep dan prioritasnya**, bukan tumpukan teknologinya:

| Konsep Nexus | Padanan di SuperAI Studio | Status |
| --- | --- | --- |
| DM (percakapan persisten dengan satu agen) | Tab Chat & Agen, 16 mode ahli, riwayat per profil | Sudah ada |
| Agent loop + tools (baca/tulis/uji) | Coder Agent (`src/lib/agent.ts`, `src/lib/workfs.ts`) | Sudah ada |
| Skills (dokumen, slide, PDF, data) | Studio Aplikasi, DocForge, File Forge, PDF Studio, Studio Data, Studio Slide/Surat | Sudah ada, lebih luas |
| Deliverable Word/PDF/PPT/Excel | DocForge, File Forge, PDF Studio, Studio Surat/Slide | Sudah ada |
| Memori agen berbasis berkas (`MEMORY.md` + `memory/<topik>.md`) | **Baru:** `src/lib/nexus.ts` + panel "Memori agen" di Pengaturan | **Disinkronkan sekarang** |
| Negosiasi Capability | **Baru:** blok `nexus` di `/api/status` (produk hanya memakai kapabilitas yang siap) | **Disinkronkan sekarang** |
| Semantik pengiriman pesan `durable` / `ephemeral` / `transient` | **Baru:** `DELIVERY_SEMANTICS` di `nexus.ts` dan `nexus.delivery` di `/api/status` | **Disinkronkan sekarang** |
| Product ↔ Runtime terpisah lewat Bridge | Batas sudah ada secara fungsional: UI (produk) ↔ `/api/chat` + `agent.ts` + `providers.ts` (runtime di server lokal) | Sebagian (dipetakan, bukan proses terpisah) |
| Room (kolaborasi multi-agen) | Super Mode (panel model paralel + judge) sudah mendekati, belum ada Room dengan banyak agen bernama dan berbagi berkas | Belum |
| Goal & WorkGraph | Rencana Coder Agent (`src/lib/code-plan.ts`) sudah berupa checklist + ACCEPT | Sebagian |
| Proactive Execution (Echo, tugas terjadwal) | Belum ada penjadwal latar | Belum |
| Connector / MCP / Channel IM | Tidak ada; aplikasi lokal tanpa akun | Sengaja tidak diadopsi |
| Scheduler Echo, AutoDream, Compact | Belum ada; riwayat dipotong di `store.ts` (120 pesan) dan `agent.ts` (16 giliran) | Sebagian |

## 2. Pemetaan arsitektur

| Lapisan Nexus | Nexus | SuperAI Studio | Catatan sinkronisasi |
| --- | --- | --- | --- |
| Product (kontrol produk) | Go backend, React Web, SQLite/Postgres | UI React/Next.js + route API di `src/app/api` | Sudah terpisah dari loop agen |
| Agent Runtime | Proses `nxs` / Claude Code lewat Bridge `stream-json` | Modul server `src/lib/agent.ts`, `providers.ts`, `super.ts` di dalam proses Next.js | **Tidak** dijadikan proses terpisah; alasan: aplikasi ini dijalankan pengguna dengan `jalan.bat` di satu PC, tanpa layanan latar |
| Bridge / protokol | Baris `stream-json` | HTTP JSON + SSE (`/api/chat`, event `meta`, `delta`, `note`, `done`, `error`, `provider_skipped`) | Semantik acara sudah setara; tidak ada WebSocket |
| Capability | Runtime menyatakan capability, produk tidak menebak dari nama | `capabilities` di `/api/status` + `nexus.capabilities` (daftar yang benar-benar siap) | **Disinkronkan** |
| Data milik pengguna | DB produk, workspace agen, Transcript, state host | localStorage per profil + IndexedDB ruang kerja berkas + `.superai-cache` di server | Tidak ada DB produk |
| Memori | `MEMORY.md` + `memory/` di workspace agen, dijaga Runtime | `superai.agent.memory.v1`: indeks `MEMORY.md` + topik `memory/<slug>.md`, disimpan per profil di perangkat | **Disinkronkan** (versi browser) |
| Semantik pesan | `durable`, `ephemeral`, `transient` | Hex: `nexus.delivery`; `durable` = riwayat/artefak/memori/pengaturan, `ephemeral` = panel & antrean, `transient` = delta SSE, `note`, `provider_skipped` | **Disinkronkan** sebagai kontrak terdokumentasi |
| Keamanan berkas | `confinedfs`, `os.Root`, isolasi proses | Ruang kerja sandbox `srcdoc`, validasi path `sanitizePath`, route perbaikan dikunci ke localhost + token | Sudah ada, berbeda mekanisme |
| Kredensial | Disimpan produk, disuntik ke Runtime | Kunci hanya di localStorage pengguna, diteruskan per permintaan ke route lokal | Sudah ada |

## 3. Perubahan kode pada sinkronisasi ini

1. **`src/lib/nexus.ts` (baru)**
   - Tipe `AgentMemory`, `MemoryTopic`; kunci `superai.agent.memory.v1`.
   - `loadAgentMemory`, `saveAgentMemory`, `withMemoryIndex`, `withMemoryTopic`, `withoutMemoryTopic`, `memoryMarkdown`, `memoryPrompt`.
   - `DELIVERY_SEMANTICS`: pemetaan `durable` / `ephemeral` / `transient` ke mekanisme aplikasi.
2. **`src/lib/types.ts`** — `ChatRequest.memory?: string`.
3. **`src/app/api/chat/route.ts`** — blok memori (maks. 6.000 karakter) disisipkan ke prompt sistem; ikut dalam kunci cache sehingga memori baru langsung terpakai.
4. **`src/lib/agent.ts` + `src/components/CoderAgent.tsx`** — memori ikut ke `brief` setiap langkah Coder Agent.
5. **`src/components/ChatPanel.tsx`** — mengirim `memoryPrompt()` pada setiap permintaan Chat.
6. **`src/components/SettingsPanel.tsx`** — kartu **Memori agen (MEMORY.md + topik)**: sunting indeks, tambah/timpa topik, hapus topik, unduh `MEMORY.md`. Pos memori masuk daftar yang bisa dihapus di meter penyimpanan.
7. **`src/lib/storage-meter.ts`** — label "Memori agen (MEMORY.md)".
8. **`src/app/api/status/route.ts` + `src/lib/client.ts`** — blok `nexus` berisi acuan arsitektur, protokol, runtime, daftar kapabilitas siap, semantik pengiriman, lokasi memori, dan daftar yang sengaja tidak diadopsi.

Batas memori: 2.000 karakter indeks, 20 topik, 4.000 karakter per topik, 6.000 karakter yang dikirim ke model. Memori adalah data pengguna di perangkat, bukan rahasia yang disandikan; jangan menyimpan kunci API di dalamnya.

## 4. Prioritas berikutnya (belum dikerjakan)

Urutan mengikuti nilai Nexus yang paling terasa untuk pengguna aplikasi ini:

1. **Goal & WorkGraph ringan** — tujuan dengan kondisi selesai, daftar tugas, status, dan bukti yang bisa dilanjutkan lintas sesi; Coder Agent sudah punya `code-plan.ts` sebagai fondasi.
2. **Echo / tindak lanjut proaktif** — pengingat dan usulan langkah berikutnya dari tujuan yang belum selesai (tetap harus dibuka pengguna; aplikasi ini tidak punya layanan latar).
3. **Room multi-agen bernama** — memperluas Super Mode menjadi beberapa agen dengan peran, berkas bersama, dan penyelesaian tugas bergiliran.
4. **Ringkasan memori otomatis (AutoMemory)** — usulan topik memori dari percakapan yang harus disetujui pengguna sebelum disimpan.
5. **Compaction riwayat** — ringkasan bertahap untuk percakapan panjang selain pemotongan 120 pesan saat ini.

## 5. Yang sengaja tidak diadopsi

- **Runtime Go `nxs` sebagai subprocess** — menambah binary eksternal dan proses latar ke aplikasi yang sekarang cukup dijalankan lewat browser + satu `npm run dev`.
- **WebSocket, database produk (SQLite/Postgres), akun dan login** — aplikasi ini tanpa akun dan menyimpan data per profil di perangkat.
- **Connector OAuth, Channel IM, isolasi OS (cgroup/Landlock)** — di luar kebutuhan workspace lokal ini.

Bila salah satu dari itu dibutuhkan, itu keputusan produk baru, bukan sinkronisasi.
