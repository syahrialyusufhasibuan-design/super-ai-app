'use client';

/**
 * Pemeriksaan mandiri SuperAI Studio.
 *
 * Rangkaian probe cepat yang dijalankan di peramban: server, batas masukan tiap route AI,
 * penyimpanan perangkat, kemampuan browser, logika router/tautan berbagi, dan catatan kesalahan.
 * Hasilnya dipakai tab "Periksa & Perbaiki" — yang gagal sekaligus membawa berkas kandidat
 * supaya AI perbaikan membaca kode yang benar, bukan menebak-nebak.
 */

import { daftarError } from './error-watch';
import { loadSettings } from './store';
import { repairFetch } from './repair-client';
import { workspaceKey } from './profiles';
import { routePrompt } from './router';
import { MAX_LINK, makeShareLink } from './share';
import { streamChat } from './client';
import { DEFAULT_SETTINGS } from './types';
import { buildLocalVideoPrompt } from './video-prompt';
import { buildLocalFilm } from './film';
import { buildLocalAnimationProject } from './animation';
import { createAnimationKeyframes } from './animation-frames';
import { cleanData, parseDataText, profileData } from './data-studio';
import { createWorkspaceFile, createWorkspaceFolder, emptyWorkspace, getWorkspaceEntry, importWorkspaceFiles, renameWorkspaceEntry, updateWorkspaceFileContent, workspaceStats } from './file-workspace';
import { defaultLetter, letterToHtml } from './letter-studio';
import { defaultSlideProject, slidesFromText } from './slide-studio';
import { canvasBlob, defaultPhotoEdits, renderPhoto } from './photo-editor';
import { sapaanHangat, sapaanSekarang, withHumanTone } from './human-tone';
import { FILE_FAMILIES } from './file-studios';
import { STUDIO_CATEGORIES, STUDIO_INTENT_COUNT, STUDIO_VARIANT_COUNT, STUDIO_MODULES, filterStudioModules, studioModule, validateStudioCatalog } from './studio-catalog';
import type { Settings } from './types';

export type StatusPeriksa = 'ok' | 'gagal' | 'lewati';

export interface HasilPeriksa {
  id: string;
  kelompok: 'server' | 'batas' | 'perangkat' | 'browser' | 'logika' | 'konsol';
  label: string;
  status: StatusPeriksa;
  detail: string;
  ms: number;
  petunjuk?: string;
  /** Berkas sumber kandidat — dibaca server /api/repair saat menyusun tambalan. */
  berkas?: string[];
}

export interface OpsiPeriksa {
  settings?: Settings;
  /** Uji AI sungguhan memakai kuota penyedia gratis — dimatikan secara bawaan. */
  sertakanAi?: boolean;
  signal?: AbortSignal;
}

/**
 * Permintaan pertama ke sebuah route di `npm run dev` harus mengompilasi route itu dulu — di mesin
 * kecil itu bisa 10-15 detik dan bukan berarti servernya mati. Probe memakai anggaran yang lebih
 * besar daripada waktu tunggu wajar supaya yang dilaporkan hanya kematian sungguhan.
 */
const BATAS_PROBE = 20_000;

function denganBatas<T>(janji: Promise<T>, ms: number, label: string): Promise<T> {
  let sudah = false;
  return Promise.race([
    janji.finally(() => {
      sudah = true;
    }),
    new Promise<T>((_, tolak) =>
      setTimeout(() => {
        if (!sudah) tolak(new Error(`${label} melebihi ${Math.round(ms / 1000)} detik`));
      }, ms),
    ),
  ]);
}

async function probeHttp(url: string, init: RequestInit, ms = BATAS_PROBE, fetcher: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response> = fetch): Promise<{ status: number; teks: string; json: any }> {
  const res = await denganBatas(fetcher(url, { cache: 'no-store', ...init }), ms, url);
  const teks = await res.text().catch(() => '');
  let json: any = null;
  try {
    json = JSON.parse(teks);
  } catch {
    /* balasan bukan JSON — biarkan json null */
  }
  return { status: res.status, teks, json };
}

/** 1 — Server lokal hidup dan menjawab daftar penyedia, plus status kedua mesin gambar tanpa kunci. */
async function probeServer(): Promise<HasilPeriksa[]> {
  const mulai = performance.now();
  const berkas = ['src/app/api/status/route.ts', 'src/lib/gate.ts', 'src/lib/providers.ts'];
  const badan: RequestInit = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ settings: {} }) };
  let perluUlang = false;
  async function statusSekarang(): Promise<{ status: number; json: any }> {
    try {
      return await probeHttp('/api/status', badan);
    } catch (e) {
      // Batas waktu yang pertama hampir selalu kompile malas di `npm run dev`, bukan server mati —
      // panggilan kedua memakai route yang sudah hangat, jadi hanya kematian sungguhan yang gagal dua kali.
      if (!/melebihi/.test((e as Error).message)) throw e;
      perluUlang = true;
      return await probeHttp('/api/status', badan, 45_000);
    }
  }
  try {
    const { status, json } = await statusSekarang();
    if (status !== 200) {
      return [{ id: 'server', kelompok: 'server', label: 'Server lokal /api/status', status: 'gagal', detail: `HTTP ${status}: ${(json?.error ?? '').slice(0, 160) || 'balasan tanpa pesan error'}`, ms: performance.now() - mulai, berkas }];
    }
    const aktif = Object.entries((json?.providers ?? {}) as Record<string, { active?: boolean }>).filter(([, p]) => p?.active).map(([id]) => id);
    const katalog = (json?.catalog?.models ?? []).length;
    const hasil: HasilPeriksa[] = [
      {
        id: 'server',
        kelompok: 'server',
        label: 'Server lokal /api/status',
        status: aktif.length ? 'ok' : 'lewati',
        detail: `HTTP 200 · ${aktif.length ? `penyedia aktif: ${aktif.join(', ')}` : 'tidak ada penyedia aktif saat ini'} · katalog ${katalog} model · antre teks ${Math.ceil((json?.gate?.text ?? 0) / 1000)}s${perluUlang ? ' · panggilan pertama dipakai mengompilasi route, jawaban diukur setelah hangat' : ''}`,
        ms: performance.now() - mulai,
        petunjuk: aktif.length ? undefined : 'Semua penyedia sedang antrian/oss. Coba lagi beberapa menit, atau isi kunci di Pengaturan.',
        berkas,
      },
    ];

    const mesin: any[] = json?.image?.mesin ?? [];
    if (mesin.length) {
      const hidup = mesin.filter((m) => m.hidup);
      const mati = mesin.filter((m) => !m.hidup);
      const antre = mesin.map((m) => `${m.id} ${Math.ceil((m.antreMs ?? 0) / 1000)}s`).join(' · ');
      hasil.push({
        id: 'mesin-gambar',
        kelompok: 'server',
        label: 'Mesin gambar tanpa kunci',
        status: hidup.length === 0 ? 'gagal' : mati.length ? 'lewati' : 'ok',
        detail: `${hidup.length}/${mesin.length} hidup (${mesin.map((m) => m.id).join(', ')}) · antrean ${antre}`,
        ms: performance.now() - mulai,
        petunjuk: hidup.length === 0
          ? 'Tidak ada mesin gambar yang terjangkau — Studio Gambar dan keyframe video akan gagal. Periksa jaringan atau endpoint publik OVH/Pollinations.'
          : mati.length
            ? `Mesin ${mati.map((m) => m.id).join(', ')} tidak terlihat; selama satu mesin masih hidup, studio tetap jalan tetapi jatuh otomatisnya berkurang.`
            : undefined,
        berkas: ['src/lib/image-store.ts', 'src/lib/gate.ts', 'src/app/api/status/route.ts'],
      });
    }
    return hasil;
  } catch (e) {
    return [{ id: 'server', kelompok: 'server', label: 'Server lokal /api/status', status: 'gagal', detail: `Tidak menjawab: ${(e as Error).message}. Jalankan npm run dev bila server mati.`, ms: performance.now() - mulai, berkas }];
  }
}

const RUTE_AI = [
  { url: '/api/chat', berkas: 'src/app/api/chat/route.ts' },
  { url: '/api/image', berkas: 'src/app/api/image/route.ts' },
  { url: '/api/audio', berkas: 'src/app/api/audio/route.ts' },
  { url: '/api/video', berkas: 'src/app/api/video/route.ts' },
  { url: '/api/film', berkas: 'src/app/api/film/route.ts' },
  { url: '/api/animation', berkas: 'src/app/api/animation/route.ts' },
  { url: '/api/enhance', berkas: 'src/app/api/enhance/route.ts' },
  { url: '/api/translate', berkas: 'src/app/api/translate/route.ts' },
  { url: '/api/search', berkas: 'src/app/api/search/route.ts' },
  { url: '/api/letter', berkas: 'src/app/api/letter/route.ts' },
  { url: '/api/slide', berkas: 'src/app/api/slide/route.ts' },
  { url: '/api/transcribe', berkas: 'src/app/api/transcribe/route.ts' },
  { url: '/api/repair', berkas: 'src/app/api/repair/route.ts' },
  { url: '/api/publish', berkas: 'src/app/api/publish/route.ts' },
];

/** 2 — Masukan rusak harus ditolak rapi (HTTP 400 berpesan), bukan 500 atau menggantung. */
async function probeBatas(): Promise<HasilPeriksa[]> {
  const hasil = await Promise.all(
    RUTE_AI.map(async (r): Promise<HasilPeriksa> => {
      const mulai = performance.now();
      const dasar: HasilPeriksa = { id: `batas-${r.url}`, kelompok: 'batas', label: `Tolak masukan rusak di ${r.url}`, status: 'ok', detail: '', ms: 0, berkas: [r.berkas] };
      try {
        const fetcher = r.url === '/api/repair' ? (_input: RequestInfo | URL, init?: RequestInit) => repairFetch(init ?? {}) : fetch;
        const rusak = await probeHttp(r.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"' }, BATAS_PROBE, fetcher);
        const kosong = await probeHttp(r.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }, BATAS_PROBE, fetcher);
        if (rusak.status !== 400 || typeof rusak.json?.error !== 'string') {
          return { ...dasar, status: 'gagal', detail: `JSON rusak dijawab HTTP ${rusak.status} (harap 400 berpesan): ${rusak.teks.slice(0, 120)}`, ms: performance.now() - mulai, petunjuk: 'Route harus memakai bodyJson() dari server-utils agar masukan rusak ditolak rapi.' };
        }
        if (kosong.status === 200) {
          return { ...dasar, status: 'gagal', detail: `Body {} dilayani (HTTP 200) — permintaan ke penyedia gratis terbuang untuk menjawab ruang hampa`, ms: performance.now() - mulai, petunjuk: 'Tolak lebih dulu: bila tidak ada pesan pengguna (atau lampiran) balas 400 berpesan sebelum memakai kuota.' };
        }
        if (kosong.status >= 500) {
          return { ...dasar, status: 'gagal', detail: `Body {} memicu HTTP ${kosong.status}: ${kosong.teks.slice(0, 120)} · (JSON rusak sudah rapi)`, ms: performance.now() - mulai, petunjuk: 'Tambahkan validasi bidang wajib sebelum memakai masukan.' };
        }
        return { ...dasar, detail: `JSON rusak → 400 "${rusak.json.error.slice(0, 70)}" · body {} → HTTP ${kosong.status}`, ms: performance.now() - mulai };
      } catch (e) {
        return { ...dasar, status: 'gagal', detail: `Permintaan tidak selesai: ${(e as Error).message}`, ms: performance.now() - mulai };
      }
    }),
  );
  return hasil;
}

/** 3 — localStorage benar-benar menulis tanpa menyentuh pengaturan atau riwayat pengguna. */
async function probePenyimpanan(): Promise<HasilPeriksa> {
  const mulai = performance.now();
  const berkas = ['src/lib/store.ts', 'src/lib/hooks.ts'];
  const kunci = workspaceKey('superai.uji.v1');
  try {
    const sampel = `probe-${Date.now()}`;
    localStorage.setItem(kunci, sampel);
    const kembali = localStorage.getItem(kunci);
    localStorage.removeItem(kunci);
    if (kembali !== sampel) return { id: 'penyimpanan', kelompok: 'perangkat', label: 'Penyimpanan perangkat', status: 'gagal', detail: 'Tulis-baca localStorage tidak cocok — riwayat tidak akan bertahan.', ms: performance.now() - mulai, berkas };
    let byte = 0;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k) byte += k.length + (localStorage.getItem(k)?.length ?? 0);
    }
    const rusak: string[] = [];
    for (const [nama, key] of [['pengaturan', 'superai.settings.v1'], ['riwayat', 'superai.conversations.v1']] as const) {
      const raw = localStorage.getItem(workspaceKey(key));
      if (!raw) continue;
      try { JSON.parse(raw); } catch { rusak.push(nama); }
    }
    const mb = (byte / 1024 / 1024).toFixed(2);
    return {
      id: 'penyimpanan',
      kelompok: 'perangkat',
      label: 'Penyimpanan perangkat',
      status: rusak.length ? 'gagal' : 'ok',
      detail: `±${mb} MB terpakai · ${localStorage.length} kunci · putar-balik data uji berhasil${rusak.length ? ` · JSON ${rusak.join(' + ')} rusak` : ' · pengaturan dan riwayat tidak diubah'}`,
      ms: performance.now() - mulai,
      petunjuk: rusak.length ? `Data ${rusak.join(' dan ')} tidak dapat dibaca. Cadangkan lalu hapus hanya entri itu dari Penyimpanan pada Pengaturan.` : undefined,
      berkas,
    };
  } catch (e) {
    return { id: 'penyimpanan', kelompok: 'perangkat', label: 'Penyimpanan perangkat', status: 'gagal', detail: `localStorage tidak bisa dipakai: ${(e as Error).message}`, ms: performance.now() - mulai, berkas };
  }
}

/** 4 — Kemampuan browser yang dipakai studio; yang hilang bukan rusak aplikasi, tapi fiturnya pincang. */
function probeBrowser(): HasilPeriksa {
  const punya: string[] = [];
  const tidak: string[] = [];
  const cek = (nama: string, ada: boolean) => (ada ? punya.push(nama) : tidak.push(nama));
  cek('TTS peramban', typeof window !== 'undefined' && 'speechSynthesis' in window);
  cek('Mikrofon+MediaRecorder', typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia) && typeof MediaRecorder !== 'undefined');
  cek('Berkas virtual (object URL)', typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function');
  cek('Kriptografi (tautan berbagi)', typeof crypto !== 'undefined' && Boolean(crypto.subtle));
  cek('IndexedDB (artefak)', typeof indexedDB !== 'undefined');
  cek('Canvas 2D', typeof document !== 'undefined' && Boolean(document.createElement('canvas').getContext('2d')));
  return {
    id: 'browser',
    kelompok: 'browser',
    label: 'Kemampuan browser ini',
    status: tidak.length ? 'lewati' : 'ok',
    detail: `Siap: ${punya.join(', ') || '—'}${tidak.length ? ` · Tidak ada: ${tidak.join(', ')} (fiturnya otomatis memakai jalan cadangan)` : ''}`,
    ms: 0,
  };
}

/** 5 — Router maksud + tautan berbagi: pure function, harus tetap konsisten. */
function probeLogika(): HasilPeriksa[] {
  const mulai = performance.now();
  const harapan: { teks: string; tab: string }[] = [
    { teks: 'pakai @@write untuk menulis berkas src/util.ts', tab: 'coder' },
    { teks: 'kompres pdf laporan tahunan biar di bawah 1 MB', tab: 'pdf' },
    { teks: 'buat game 3d tembak alien di webgl', tab: 'game' },
    { teks: 'rancang desain palet warna aplikasi kasir', tab: 'design' },
    { teks: 'buatkan aplikasi kasir sederhana untuk toko', tab: 'app' },
    { teks: 'ubah docx laporan jadi pdf', tab: 'pdf' },
    { teks: 'bikin presentasi 10 slide tentang stunting', tab: 'doc' },
    { teks: 'kenapa aplikasi ku error terus, perbaiki', tab: 'health' },
    { teks: 'buat continuity bible dan prompt video seedance 60 detik', tab: 'promptvideo' },
    { teks: 'buat studio film dan shot list untuk drama pendek', tab: 'film' },
    { teks: 'analisis csv dan bersihkan data duplikat', tab: 'data' },
    { teks: 'upload folder lalu konversi xlsx semua lembar', tab: 'files' },
    { teks: 'buka katalog 1000 studio', tab: 'catalog' },
    { teks: 'terjemahkan dokumen ini ke bahasa Inggris', tab: 'translate' },
    { teks: 'tulis catatan rapat dan notulen untuk kegiatan desa', tab: 'notes' },
  ];
  const salah: string[] = [];
  let crash = '';
  for (const h of harapan) {
    try {
      const r = routePrompt(h.teks);
      if (r.primary?.kind !== 'tab' || r.primary.tab !== h.tab) salah.push(`"${h.teks.slice(0, 28)}…" → ${r.primary?.kind === 'tab' ? r.primary.tab : `mode ${r.primary?.mode}`} (harap ${h.tab})`);
    } catch (e) {
      crash = `${(e as Error).message} saat mengklasifikasi "${h.teks.slice(0, 30)}"`;
      break;
    }
  }
  const hasilRouter: HasilPeriksa = {
    id: 'router',
    kelompok: 'logika',
    label: 'Router maksud (dasbor → tab)',
    status: crash ? 'gagal' : salah.length ? 'gagal' : 'ok',
    detail: crash || (salah.length ? salah.join(' | ') : `${harapan.length} contoh prompt mendarat di tab yang benar`),
    ms: performance.now() - mulai,
    berkas: ['src/lib/router.ts'],
    petunjuk: crash ? 'Router melempar galat — periksa aturan pola dan nilai kembaliannya.' : salah.length ? 'Sesuaikan bobot/pola aturan di RULES agar tab tujuan cocok dengan maksud prompt.' : undefined,
  };

  const mulaiMode = performance.now();
  const harapanMode: { teks: string; mode: string }[] = [
    { teks: 'buat aplikasi android pencatat iuran warga pakai kotlin', mode: 'mobile' },
    { teks: 'script gerakan player di unity c# untuk game lari', mode: 'gamecode' },
    { teks: 'latih model klasifikasi dengan scikit-learn dan pandas', mode: 'data' },
    { teks: 'hardening ssh dan firewall ubuntu server dinas', mode: 'security' },
    { teks: 'berapa kompleksitas O(n log n) solusi ini dibanding hash map', mode: 'sysdesign' },
    { teks: 'perbaiki aksesibilitas dan lcp halaman laporan ini', mode: 'webdev' },
  ];
  const salahMode: string[] = [];
  let crashMode = '';
  for (const h of harapanMode) {
    try {
      const r = routePrompt(h.teks);
      const dapat = r.primary?.kind === 'mode' ? r.primary.mode : r.primary?.mode;
      if (dapat !== h.mode) salahMode.push(`"${h.teks.slice(0, 30)}…" → ${dapat ?? 'chat'} (harap ${h.mode})`);
    } catch (e) {
      crashMode = `${(e as Error).message} saat mengklasifikasi "${h.teks.slice(0, 30)}"`;
      break;
    }
  }
  const hasilMode: HasilPeriksa = {
    id: 'router-mode',
    kelompok: 'logika',
    label: 'Router mode ahli (6 jalur karier)',
    status: crashMode ? 'gagal' : salahMode.length ? 'gagal' : 'ok',
    detail: crashMode || (salahMode.length ? salahMode.join(' | ') : `${harapanMode.length} prompt ahli mendarat di mode yang benar`),
    ms: performance.now() - mulaiMode,
    berkas: ['src/lib/router.ts', 'src/lib/modes.ts'],
    petunjuk: salahMode.length ? 'Naikkan bobot aturan mode terkait atau perketat polanya agar tidak direbut aturan umum.' : undefined,
  };

  const mulaiBagi = performance.now();
  let status: StatusPeriksa = 'ok';
  let detail = '';
  try {
    const kecil = makeShareLink('plan', 'Uji', { id: 'x', judul: 'probe', langkah: [] });
    const besar = makeShareLink('plan', 'Uji', { id: 'x', judul: 'probe', langkah: ['y'.repeat(MAX_LINK * 2)] });
    if (!kecil || !kecil.includes('#bagikan=')) {
      status = 'gagal';
      detail = 'makeShareLink tidak menghasilkan tautan #bagikan= — encode/payload rusak.';
    } else if (besar !== null) {
      status = 'gagal';
      detail = 'Tautan terlalu panjang tetap dikembalikan; browser akan memotong dan impor gagal.';
    } else {
      detail = `Tautan uji ${kecil.length} karakter · payload kebesaran ditolak sesuai batas ${MAX_LINK}.`;
    }
  } catch (e) {
    status = 'gagal';
    detail = `Galat: ${(e as Error).message}`;
  }
  return [
    hasilRouter,
    hasilMode,
    { id: 'bagikan', kelompok: 'logika', label: 'Tautan berbagi portabel', status, detail, ms: performance.now() - mulaiBagi, berkas: ['src/lib/share.ts'], petunjuk: status === 'gagal' ? 'Periksa b64urlEncode/b64urlDecode dan batas MAX_LINK di share.ts.' : undefined },
  ];
}

/** 6 — Hanya galat baru selama putaran pemeriksaan agar kesalahan lama tidak menyesatkan. */
function probeKonsol(sejak: number): HasilPeriksa {
  const daftar = daftarError().filter((e) => e.ts >= sejak);
  const berat = daftar.filter((e) => e.sumber !== 'konsol');
  const jumlah = daftar.reduce((a, e) => a + e.jumlah, 0);
  const berkas = Array.from(new Set(daftar.flatMap((e) => (e.lokasi.match(/src\/[\w./-]+\.(?:tsx?|ts)/g) ?? [])))).slice(0, 4);
  const ringkas = daftar.slice(0, 6).map((e) => `- [${e.sumber}×${e.jumlah}] ${e.pesan}${e.lokasi ? ` (${e.lokasi})` : ''}`).join('\n');
  return {
    id: 'konsol',
    kelompok: 'konsol',
    label: 'Catatan kesalahan peramban',
    status: jumlah ? 'gagal' : 'ok',
    detail: jumlah ? `${jumlah} kejadian baru (terbaru ${daftar[0]?.lokasi || '—'}):\n${ringkas}` : 'Tidak ada galat baru selama pemeriksaan berjalan.',
    ms: 0,
    petunjuk: jumlah ? 'Kirim „Minta AI mendiagnosis“ — hanya catatan baru pada putaran ini yang ikut dikirim.' : undefined,
    berkas: berat.length ? berkas : [],
  };
}

/** 7 — Jawaban AI nyata (memakai kuota penyedia gratis; hanya kalau diminta). */
async function probeAi(settings: Settings): Promise<HasilPeriksa> {
  const mulai = performance.now();
  const kendali = new AbortController();
  const pemotong = setTimeout(() => kendali.abort(), 60_000);
  const penanda = 'SUPERAISIAP';
  let teks = '';
  let galat = '';
  try {
    await denganBatas(
      streamChat(
        { messages: [{ role: 'user', content: `Balas persis kata ini tanpa tambahan apa pun: ${penanda}` }], mode: 'chat', settings, lean: true },
        { onDelta: (t) => (teks += t), onError: (m) => (galat = m) },
        kendali.signal,
      ),
      62_000,
      '/api/chat',
    );
    return {
      id: 'ai',
      kelompok: 'server',
      label: 'Jawaban AI nyata (/api/chat)',
      status: galat ? 'lewati' : teks.includes(penanda) ? 'ok' : 'gagal',
      detail: galat ? `Penyedia menolak: ${galat.slice(0, 160)}` : teks ? `"${teks.slice(0, 80)}" (${teks.length} karakter)` : 'Aliran kosong — tidak ada satu potong jawaban pun.',
      ms: performance.now() - mulai,
      petunjuk: !galat && !teks.trim() ? 'Periksa jalur streaming SSE di chat route dan withFallback(): meta/delta harus tetap terkirim walau penyedia pertama gagal.' : undefined,
      berkas: ['src/app/api/chat/route.ts', 'src/lib/providers.ts', 'src/lib/server-utils.ts'],
    };
  } catch (e) {
    return { id: 'ai', kelompok: 'server', label: 'Jawaban AI nyata (/api/chat)', status: 'lewati', detail: `Tidak selesai: ${(e as Error).message} (kuota gratis bisa sedang antri)`, ms: performance.now() - mulai, berkas: ['src/app/api/chat/route.ts'] };
  } finally {
    clearTimeout(pemotong);
  }
}

/** 7 — Storyboard rakit lokal: kerangka Studio Video harus tetap ada walau kuota teks habis. */
async function probeStoryboardLokal(): Promise<HasilPeriksa> {
  const mulai = performance.now();
  const berkas = ['src/app/api/video/route.ts', 'src/components/VideoStudio.tsx'];
  try {
    const { status, json } = await probeHttp(
      '/api/video',
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt: 'pemeriksaan storyboard lokal', ratio: '16:9', scenes: 3, secondsPerScene: 4, penyusun: 'lokal', settings: {} }) },
      15_000,
    );
    const daftar: any[] = json?.scenes ?? [];
    const lengkap =
      daftar.length === 3 &&
      daftar.every((s) => typeof s.narration === 'string' && s.narration.trim().length > 8 && typeof s.url === 'string' && s.url.startsWith('/api/image-proxy'));
    return {
      id: 'storyboard-lokal',
      kelompok: 'server',
      label: 'Storyboard nol kuota (/api/video)',
      status: status === 200 && lengkap ? 'ok' : 'gagal',
      detail: `HTTP ${status} · ${daftar.length} adegan · ${Math.round(performance.now() - mulai)} ms · nol permintaan ke mesin teks`,
      ms: performance.now() - mulai,
      petunjuk: !lengkap ? 'Periksa rakitLokal di src/app/api/video/route.ts: tiap adegan wajib punya narasi dan URL keyframe /api/image-proxy.' : undefined,
      berkas,
    };
  } catch (e) {
    return { id: 'storyboard-lokal', kelompok: 'server', label: 'Storyboard nol kuota (/api/video)', status: 'gagal', detail: `Tidak menjawab: ${(e as Error).message}`, ms: performance.now() - mulai, berkas };
  }
}

async function probeAnimasiLokal(): Promise<HasilPeriksa> {
  const mulai = performance.now();
  const berkas = ['src/app/api/animation/route.ts', 'src/lib/animation.ts'];
  try {
    const { status, json } = await probeHttp(
      '/api/animation',
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt: 'pemeriksaan animasi lokal', genre: 'kartun', sceneCount: 3, penyusun: 'lokal', settings: {} }) },
      15_000,
    );
    const project = json?.project;
    const lengkap = project?.v === 1 && project?.genre === 'kartun' && Array.isArray(project.scenes) && project.scenes.length === 3;
    return {
      id: 'animasi-lokal',
      kelompok: 'server',
      label: 'Animasi nol kuota (/api/animation)',
      status: status === 200 && lengkap ? 'ok' : 'gagal',
      detail: `HTTP ${status} · ${project?.scenes?.length ?? 0} adegan · ${project?.genre ?? 'tanpa genre'} · nol permintaan ke mesin teks`,
      ms: performance.now() - mulai,
      petunjuk: !lengkap ? 'Periksa buildLocalAnimationProject di src/lib/animation.ts dan fallback route /api/animation.' : undefined,
      berkas,
    };
  } catch (e) {
    return { id: 'animasi-lokal', kelompok: 'server', label: 'Animasi nol kuota (/api/animation)', status: 'gagal', detail: `Tidak menjawab: ${(e as Error).message}`, ms: performance.now() - mulai, berkas };
  }
}

async function probeFilmLokal(): Promise<HasilPeriksa> {
  const mulai = performance.now();
  const berkas = ['src/app/api/film/route.ts', 'src/lib/film.ts'];
  try {
    const { status, json } = await probeHttp(
      '/api/film',
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt: 'pemeriksaan film lokal', genre: 'drama', sceneCount: 3, shotsPerScene: 2, penyusun: 'lokal', settings: {} }) },
      15_000,
    );
    const project = json?.project;
    const shots = project?.scenes?.reduce((n: number, scene: { shots?: unknown[] }) => n + (scene.shots?.length ?? 0), 0) ?? 0;
    const lengkap = project?.v === 1 && project?.genre === 'drama' && project?.scenes?.length === 3 && shots === 6;
    return {
      id: 'film-lokal', kelompok: 'server', label: 'Film nol kuota (/api/film)', status: status === 200 && lengkap ? 'ok' : 'gagal',
      detail: `HTTP ${status} · ${project?.scenes?.length ?? 0} adegan · ${shots} shot · nol permintaan ke mesin teks`,
      ms: performance.now() - mulai, petunjuk: !lengkap ? 'Periksa buildLocalFilm di src/lib/film.ts dan fallback route /api/film.' : undefined, berkas,
    };
  } catch (e) {
    return { id: 'film-lokal', kelompok: 'server', label: 'Film nol kuota (/api/film)', status: 'gagal', detail: `Tidak menjawab: ${(e as Error).message}`, ms: performance.now() - mulai, berkas };
  }
}

function probeFilmGeneratorLokal(): HasilPeriksa {
  const mulai = performance.now();
  try {
    const project = buildLocalFilm({ idea: 'proyek uji film', genre: 'drama', ratio: '16:9', sceneCount: 3, secondsPerShot: 4, shotsPerScene: 2, characterBrief: '', locationBrief: '', style: '', tone: '' });
    const lengkap = project.scenes.length === 3 && project.scenes.every((scene) => scene.shots.length === 2 && scene.shots.every((shot) => shot.prompt.includes('FILM SHOT')));
    return {
      id: 'film-generator-lokal', kelompok: 'logika', label: 'Generator naskah & shot list', status: lengkap ? 'ok' : 'gagal',
      detail: `${project.scenes.length} adegan · ${project.scenes.reduce((n, scene) => n + scene.shots.length, 0)} shot · ${lengkap ? 'semua prompt visual lengkap' : 'struktur shot belum lengkap'}`,
      ms: performance.now() - mulai, berkas: ['src/lib/film.ts', 'src/components/FilmStudio.tsx'],
      petunjuk: lengkap ? undefined : 'Periksa buildLocalFilm dan refreshFilmPrompts.',
    };
  } catch (e) {
    return { id: 'film-generator-lokal', kelompok: 'logika', label: 'Generator naskah & shot list', status: 'gagal', detail: (e as Error).message, ms: performance.now() - mulai, berkas: ['src/lib/film.ts'] };
  }
}

function probeAnimasiFrameLokal(): HasilPeriksa {
  const mulai = performance.now();
  try {
    const project = buildLocalAnimationProject({ prompt: 'proyek uji animasi lokal', genre: 'kartun', ratio: '16:9', sceneCount: 3, seconds: 2, characterBrief: '', style: '' });
    const frames = createAnimationKeyframes(project);
    const lengkap = Object.keys(frames).length === 3 && Object.values(frames).every((frame) => frame.startsWith('data:image/png'));
    return {
      id: 'animasi-frame-lokal', kelompok: 'logika', label: 'Keyframe demo animasi lokal', status: lengkap ? 'ok' : 'gagal',
      detail: `${Object.keys(frames).length} keyframe canvas · ${lengkap ? 'siap diputar tanpa kuota' : 'keyframe tidak lengkap'}`,
      ms: performance.now() - mulai, berkas: ['src/lib/animation-frames.ts', 'src/components/AnimationStudio.tsx'],
      petunjuk: lengkap ? undefined : 'Periksa createAnimationKeyframes dan alur terapkanProyek.',
    };
  } catch (e) {
    return { id: 'animasi-frame-lokal', kelompok: 'logika', label: 'Keyframe demo animasi lokal', status: 'gagal', detail: (e as Error).message, ms: performance.now() - mulai, berkas: ['src/lib/animation-frames.ts'] };
  }
}

function probeDataStudioLokal(): HasilPeriksa {
  const mulai = performance.now();
  try {
    const parsed = parseDataText('Nama,Usia,Kota\nRina,30,Nias\nBudi,25,Nias\nRina,30,Nias\n,,', 'probe.csv');
    const profile = profileData(parsed.table);
    const cleaned = cleanData(parsed.table, { trim: true, removeEmptyRows: true, removeDuplicates: true, dropEmptyColumns: false, fillMissing: false, fillValue: '-' });
    const lengkap = profile.rows === 3 && profile.duplicateRows === 1 && cleaned.table.rows.length === 2 && cleaned.removedRows === 1;
    return {
      id: 'data-studio-lokal', kelompok: 'logika', label: 'Studio Data lokal', status: lengkap ? 'ok' : 'gagal',
      detail: `${profile.rows} baris · ${profile.duplicateRows} duplikat · ${cleaned.table.rows.length} baris setelah dibersihkan`,
      ms: performance.now() - mulai, berkas: ['src/lib/data-studio.ts', 'src/components/DataStudio.tsx'],
      petunjuk: lengkap ? undefined : 'Periksa parseDataText, profileData, dan cleanData.',
    };
  } catch (e) {
    return { id: 'data-studio-lokal', kelompok: 'logika', label: 'Studio Data lokal', status: 'gagal', detail: (e as Error).message, ms: performance.now() - mulai, berkas: ['src/lib/data-studio.ts'] };
  }
}

async function probeFileEditorLokal(): Promise<HasilPeriksa> {
  const mulai = performance.now();
  try {
    let workspace = createWorkspaceFolder(emptyWorkspace('Probe Editor'), '', 'dokumen');
    workspace = createWorkspaceFile(workspace, 'dokumen', 'catatan.txt', 'awal');
    workspace = renameWorkspaceEntry(workspace, 'dokumen', 'arsip');
    workspace = updateWorkspaceFileContent(workspace, 'arsip/catatan.txt', 'isi diperbarui');
    const result = await importWorkspaceFiles(workspace, [{ file: new File(['a,b\n1,2'], 'data.csv', { type: 'text/csv' }), path: 'data/data.csv' }]);
    const stats = workspaceStats(result.workspace);
    const lengkap = getWorkspaceEntry(result.workspace.entries, 'arsip/catatan.txt')?.content === 'isi diperbarui'
      && getWorkspaceEntry(result.workspace.entries, 'data/data.csv')?.content === 'a,b\n1,2'
      && stats.files === 2 && stats.folders === 2 && result.problems.length === 0;
    return {
      id: 'file-editor-lokal', kelompok: 'logika', label: 'Editor file & folder lokal', status: lengkap ? 'ok' : 'gagal',
      detail: `${stats.files} berkas · ${stats.folders} folder · ${lengkap ? 'CRUD, rename, edit, dan impor jalan' : 'struktur workspace belum lengkap'}`,
      ms: performance.now() - mulai, berkas: ['src/lib/file-workspace.ts', 'src/lib/file-workspace-store.ts', 'src/components/FileEditorStudio.tsx'],
      petunjuk: lengkap ? undefined : 'Periksa create/rename/update/importWorkspaceFiles dan penyimpanan IndexedDB.',
    };
  } catch (e) {
    return { id: 'file-editor-lokal', kelompok: 'logika', label: 'Editor file & folder lokal', status: 'gagal', detail: (e as Error).message, ms: performance.now() - mulai, berkas: ['src/lib/file-workspace.ts', 'src/components/FileEditorStudio.tsx'] };
  }
}

function probeLetterStudioLokal(): HasilPeriksa {
  const mulai = performance.now();
  try {
    const draft = defaultLetter('permohonan');
    const html = letterToHtml(draft);
    const lengkap = html.includes('<article class="page">') && html.includes(draft.perihal) && draft.isi.length > 40;
    return {
      id: 'letter-studio-lokal', kelompok: 'logika', label: 'Studio Surat lokal', status: lengkap ? 'ok' : 'gagal',
      detail: `${draft.template} · ${draft.isi.length} karakter · ${lengkap ? 'pratinjau surat siap' : 'struktur surat belum lengkap'}`,
      ms: performance.now() - mulai, berkas: ['src/lib/letter-studio.ts', 'src/components/LetterStudio.tsx'],
      petunjuk: lengkap ? undefined : 'Periksa defaultLetter dan letterToHtml.',
    };
  } catch (e) {
    return { id: 'letter-studio-lokal', kelompok: 'logika', label: 'Studio Surat lokal', status: 'gagal', detail: (e as Error).message, ms: performance.now() - mulai, berkas: ['src/lib/letter-studio.ts'] };
  }
}

function probeSlideStudioLokal(): HasilPeriksa {
  const mulai = performance.now();
  try {
    const project = slidesFromText('Rapat Koordinasi\n\nSlide 1: Kondisi awal\n- Data lengkap\n- Mitra hadir\n\nSlide 2: Rencana\n- Tetapkan jadwal\n- Evaluasi bulanan');
    const lengkap = project.slides.length === 2 && project.slides.every((slide) => slide.title && slide.bullets?.length);
    return {
      id: 'slide-studio-lokal', kelompok: 'logika', label: 'Studio Slide lokal', status: lengkap ? 'ok' : 'gagal',
      detail: `${project.slides.length} slide · ${lengkap ? 'rakitan teks dan layout siap' : 'slide belum lengkap'}`,
      ms: performance.now() - mulai, berkas: ['src/lib/slide-studio.ts', 'src/components/SlideStudio.tsx'],
      petunjuk: lengkap ? undefined : 'Periksa slidesFromText dan defaultSlideProject.',
    };
  } catch (e) {
    return { id: 'slide-studio-lokal', kelompok: 'logika', label: 'Studio Slide lokal', status: 'gagal', detail: (e as Error).message, ms: performance.now() - mulai, berkas: ['src/lib/slide-studio.ts'] };
  }
}

async function probePhotoEditorLokal(): Promise<HasilPeriksa> {
  const mulai = performance.now();
  try {
    const image = new Image();
    image.src = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    await image.decode();
    const canvas = document.createElement('canvas');
    const edits = { ...defaultPhotoEdits(image), rotation:90, brightness:110 };
    renderPhoto(canvas, image, edits);
    const blob = await canvasBlob(canvas, 'image/png');
    const lengkap = canvas.width === edits.width && canvas.height === edits.height && blob.size > 50;
    return {
      id: 'photo-editor-lokal', kelompok: 'logika', label: 'Editor foto canvas lokal', status: lengkap ? 'ok' : 'gagal',
      detail: `${canvas.width}×${canvas.height} · ${blob.size} byte · ${lengkap ? 'render dan ekspor siap' : 'hasil canvas tidak valid'}`,
      ms: performance.now() - mulai, berkas: ['src/lib/photo-editor.ts', 'src/components/PhotoStudio.tsx'],
      petunjuk: lengkap ? undefined : 'Periksa renderPhoto dan canvasBlob.',
    };
  } catch (e) {
    return { id: 'photo-editor-lokal', kelompok: 'logika', label: 'Editor foto canvas lokal', status: 'gagal', detail: (e as Error).message, ms: performance.now() - mulai, berkas: ['src/lib/photo-editor.ts'] };
  }
}

async function probeIndexedDb(): Promise<HasilPeriksa> {
  const mulai = performance.now();
  const berkas = ['src/lib/file-workspace-store.ts', 'src/lib/storage-meter.ts'];
  try {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('superai-file-editor', 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains('workspaces')) request.result.createObjectStore('workspaces', { keyPath: 'profileId' });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('IndexedDB tidak dapat dibuka.'));
    });
    const ok = await new Promise<boolean>((resolve, reject) => {
      const tx = db.transaction('workspaces', 'readwrite');
      const store = tx.objectStore('workspaces');
      store.put({ profileId: '__health_probe__', workspace: { v: 1, name: 'probe', entries: [], updatedAt: Date.now() } });
      const get = store.get('__health_probe__');
      get.onsuccess = () => {
        const cocok = get.result?.workspace?.name === 'probe';
        store.delete('__health_probe__');
        resolve(cocok);
      };
      get.onerror = () => reject(get.error ?? new Error('IndexedDB tidak dapat dibaca.'));
      tx.oncomplete = () => db.close();
      tx.onerror = () => { db.close(); reject(tx.error ?? new Error('Transaksi IndexedDB gagal.')); };
    });
    return {
      id: 'indexeddb', kelompok: 'perangkat', label: 'Penyimpanan workspace IndexedDB', status: ok ? 'ok' : 'gagal',
      detail: ok ? 'Tulis-baca-hapus data uji berhasil; workspace Editor Berkas dapat bertahan.' : 'Data uji tidak cocok setelah dibaca.',
      ms: performance.now() - mulai, berkas, petunjuk: ok ? undefined : 'Periksa openDatabase dan transaksi store workspaces.',
    };
  } catch (e) {
    return { id: 'indexeddb', kelompok: 'perangkat', label: 'Penyimpanan workspace IndexedDB', status: 'gagal', detail: (e as Error).message, ms: performance.now() - mulai, berkas };
  }
}

async function probeRepairHistory(): Promise<HasilPeriksa> {
  const mulai = performance.now();
  const berkas = ['src/app/api/repair/route.ts', 'src/components/HealthStudio.tsx'];
  try {
    const { status, json } = await probeHttp('/api/repair', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'history' }) }, 15_000, (_input, init) => repairFetch(init ?? {}));
    const ok = status === 200 && Array.isArray(json?.riwayat);
    return {
      id: 'repair-history', kelompok: 'server', label: 'Riwayat perbaikan lokal', status: ok ? 'ok' : 'gagal',
      detail: ok ? `HTTP 200 · ${json.riwayat.length} titik cadangan terbaca` : `HTTP ${status}: ${String(json?.error ?? '').slice(0, 120)}`,
      ms: performance.now() - mulai, berkas, petunjuk: ok ? undefined : 'Periksa mode history dan pembacaan manifest .repair/.',
    };
  } catch (e) {
    return { id: 'repair-history', kelompok: 'server', label: 'Riwayat perbaikan lokal', status: 'gagal', detail: (e as Error).message, ms: performance.now() - mulai, berkas };
  }
}

async function probeAiStudioLokal(): Promise<HasilPeriksa> {
  const mulai = performance.now();
  const berkas = ['src/app/api/letter/route.ts', 'src/app/api/slide/route.ts'];
  try {
    const [letter, slide] = await Promise.all([
      probeHttp('/api/letter', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ draft: { template: 'permohonan', isi: 'Isi surat uji lokal.' }, penyusun: 'lokal' }) }, 15_000),
      probeHttp('/api/slide', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brief: 'Presentasi uji\\n\\nSlide 1: Judul\\n- Poin', penyusun: 'lokal' }) }, 15_000),
    ]);
    const ok = letter.status === 200 && letter.json?.penyusun === 'lokal' && slide.status === 200 && slide.json?.penyusun === 'lokal' && slide.json?.project?.slides?.length === 1;
    return {
      id: 'ai-studio-lokal', kelompok: 'server', label: 'AI Surat & Slide mode lokal', status: ok ? 'ok' : 'gagal',
      detail: ok ? 'Kedua endpoint mengembalikan draf lokal tanpa kuota.' : `Surat HTTP ${letter.status} · Slide HTTP ${slide.status}`,
      ms: performance.now() - mulai, berkas, petunjuk: ok ? undefined : 'Periksa fallback lokal /api/letter dan /api/slide.',
    };
  } catch (e) {
    return { id: 'ai-studio-lokal', kelompok: 'server', label: 'AI Surat & Slide mode lokal', status: 'gagal', detail: (e as Error).message, ms: performance.now() - mulai, berkas };
  }
}

function probeKatalogStudio(): HasilPeriksa {
  const mulai = performance.now();
  try {
    const errors = validateStudioCatalog();
    const pertama = STUDIO_MODULES[0];
    const terakhir = STUDIO_MODULES[STUDIO_MODULES.length - 1];
    const cari = filterStudioModules('surat desa', 'pemerintahan', 'surat', '', [], 24);
    const lengkap =
      errors.length === 0 &&
      STUDIO_CATEGORIES.length === 10 &&
      Boolean(studioModule(pertama?.id)) &&
      Boolean(studioModule(terakhir?.id)) &&
      cari.some((item) => item.engine === 'surat') &&
      studioModule('studio-tidak-ada') === null;
    return {
      id: 'katalog-studio', kelompok: 'logika', label: 'Katalog 1.100.000 Studio',
      status: lengkap ? 'ok' : 'gagal',
      detail: lengkap
        ? `${STUDIO_MODULES.length.toLocaleString('id-ID')} modul · ${STUDIO_CATEGORIES.length} kategori · 100 bidang · ${STUDIO_INTENT_COUNT} jenis karya · ${STUDIO_VARIANT_COUNT} macam · pencarian & deep link valid`
        : errors[0] ?? `${STUDIO_MODULES.length} modul, struktur/pencarian katalog belum sesuai`,
      ms: performance.now() - mulai,
      berkas: ['src/lib/studio-catalog.ts', 'src/components/StudioCatalog.tsx'],
      petunjuk: lengkap ? undefined : 'Periksa registri CATEGORIES × INTENTS dan fungsi validateStudioCatalog di src/lib/studio-catalog.ts.',
    };
  } catch (e) {
    return { id: 'katalog-studio', kelompok: 'logika', label: 'Katalog 1.100.000 Studio', status: 'gagal', detail: (e as Error).message, ms: performance.now() - mulai, berkas: ['src/lib/studio-catalog.ts'] };
  }
}

function probeHumanTone(): HasilPeriksa {
  const mulai = performance.now();
  try {
    const aktif = withHumanTone('Dasar', true);
    const nonaktif = withHumanTone('Dasar', false);
    const jamUji = new Date('2026-11-30T08:00:00');
    const ok =
      aktif.includes('hangat') &&
      aktif.length > nonaktif.length &&
      nonaktif === 'Dasar' &&
      sapaanSekarang(jamUji) === 'Selamat pagi' &&
      sapaanHangat(jamUji).includes('pagi') &&
      sapaanHangat(jamUji) !== sapaanHangat(new Date('2026-11-30T20:00:00'));
    return {
      id: 'human-tone', kelompok: 'logika', label: 'Mode bahasa manusiawi', status: ok ? 'ok' : 'gagal',
      detail: ok ? 'Prompt manusiawi, mode standar, dan sapaan waktu bekerja.' : 'Instruksi gaya bahasa atau sapaan tidak sesuai.',
      ms: performance.now() - mulai, berkas: ['src/lib/human-tone.ts', 'src/app/api/chat/route.ts'],
      petunjuk: ok ? undefined : 'Periksa withHumanTone dan sapaanSekarang.',
    };
  } catch (e) {
    return { id: 'human-tone', kelompok: 'logika', label: 'Mode bahasa manusiawi', status: 'gagal', detail: (e as Error).message, ms: performance.now() - mulai, berkas: ['src/lib/human-tone.ts'] };
  }
}

function probePromptVideoLokal(): HasilPeriksa {
  const mulai = performance.now();
  try {
    const project = buildLocalVideoPrompt({ idea: 'proyek uji kontinuitas', template: 'sinematik', duration: 60, ratio: '16:9', sceneCount: 6 });
    const lengkap = project.scenes.length === 6 && project.scenes.every((scene) => scene.prompt.includes('END FRAME') && scene.prompt.includes('CHARACTER IDENTITY'));
    return {
      id: 'prompt-video-lokal', kelompok: 'logika', label: 'Prompt video lokal & kontinuitas', status: lengkap ? 'ok' : 'gagal',
      detail: `${project.scenes.length} adegan · ${project.duration} detik · ${lengkap ? 'semua prompt memuat identitas dan END FRAME' : 'struktur prompt belum lengkap'}`,
      ms: performance.now() - mulai, berkas: ['src/lib/video-prompt.ts', 'src/components/PromptVideoStudio.tsx'],
      petunjuk: lengkap ? undefined : 'Periksa buildLocalVideoPrompt dan refreshVideoPromptPrompts.',
    };
  } catch (e) {
    return { id: 'prompt-video-lokal', kelompok: 'logika', label: 'Prompt video lokal & kontinuitas', status: 'gagal', detail: (e as Error).message, ms: performance.now() - mulai, berkas: ['src/lib/video-prompt.ts'] };
  }
}

function probeFileStudioLokal(): HasilPeriksa {
  const mulai = performance.now();
  const ids = new Set(FILE_FAMILIES.map((family) => family.id));
  const lengkap = FILE_FAMILIES.length === 8 && ids.size === 8 && FILE_FAMILIES.every((family) => family.targets.length > 0);
  return {
    id: 'file-studio-lokal', kelompok: 'logika', label: 'Registry 8 Studio Berkas', status: lengkap ? 'ok' : 'gagal',
    detail: `${FILE_FAMILIES.length} keluarga · ${FILE_FAMILIES.reduce((n, family) => n + family.targets.length, 0)} target · ${lengkap ? 'semua keluarga punya jalur nyata' : 'keluarga/target belum lengkap'}`,
    ms: performance.now() - mulai, berkas: ['src/lib/file-studios.ts', 'src/lib/file-forge.ts', 'src/components/FileStudio.tsx'],
    petunjuk: lengkap ? undefined : 'Pastikan delapan keluarga unik dan setiap target dipanggil forge().',
  };
}

/** 8 — Cache gambar: URL yang sama tidak boleh menembak penyedia dua kali. Memakai kuota, jadi opt-in. */
async function probeCacheGambar(): Promise<HasilPeriksa> {
  const mulai = performance.now();
  const berkas = ['src/lib/image-store.ts', 'src/app/api/image-proxy/route.ts'];
  const opsi = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt: 'pemeriksaan cache superai', ratio: '1:1', seed: 90210, settings: {} }) };
  try {
    const pertama = await probeHttp('/api/image', opsi, 120_000);
    if (pertama.status !== 200)
      return {
        id: 'cache-gambar',
        kelompok: 'server',
        label: 'Cache gambar permanen',
        status: 'lewati',
        detail: `Jemputan pertama HTTP ${pertama.status}: ${String(pertama.json?.error ?? '').slice(0, 140)}`,
        ms: performance.now() - mulai,
        berkas,
      };
    const awalDua = performance.now();
    const kedua = await probeHttp('/api/image', opsi, 30_000);
    const lapisan = String(kedua.json?.lapisan ?? '?');
    const hemat = (lapisan === 'memori' || lapisan === 'disk') && Number(kedua.json?.waitedMs) === 0;
    const disk = pertama.json?.cache?.disk ?? {};
    return {
      id: 'cache-gambar',
      kelompok: 'server',
      label: 'Cache gambar permanen',
      status: hemat ? 'ok' : 'gagal',
      detail: `#1 ${pertama.json?.lapisan ?? 'baru'} (${pertama.json?.engine ?? '?'}, ${pertama.json?.bytes ?? 0} B) → #2 ${lapisan} dalam ${Math.round(performance.now() - awalDua)} ms · ${disk.items ?? 0} berkas di disk`,
      ms: performance.now() - mulai,
      petunjuk: hemat
        ? undefined
        : 'Periksa panen()/bacaDisk() di src/lib/image-store.ts: hasil jemputan harus ditulis ke memori dan disk, lalu dibaca ulang tanpa menyentuh antrean penyedia.',
      berkas,
    };
  } catch (e) {
    return { id: 'cache-gambar', kelompok: 'server', label: 'Cache gambar permanen', status: 'lewati', detail: `Tidak selesai: ${(e as Error).message}`, ms: performance.now() - mulai, berkas };
  }
}

export async function jalankanPemeriksaan(opts: OpsiPeriksa = {}): Promise<HasilPeriksa[]> {
  if (opts.signal?.aborted) throw new DOMException('Pemeriksaan dibatalkan.', 'AbortError');
  const settings = opts.settings ?? (typeof window === 'undefined' ? DEFAULT_SETTINGS : loadSettings());
  const baselineError = Date.now();
  const hasil: HasilPeriksa[] = [];
  // Kelompok yang saling bebas dijalankan bersamaan supaya pemeriksaan tidak terasa macet
  // ketika satu route perlu waktu lama atau server sedang sibuk.
  const [server, storyboard, animasi, film, batas, repair, aiStudio, penyimpanan, indexeddb, fileEditor, photoEditor] = await Promise.all([
    probeServer(),
    probeStoryboardLokal(),
    probeAnimasiLokal(),
    probeFilmLokal(),
    probeBatas(),
    probeRepairHistory(),
    probeAiStudioLokal(),
    probePenyimpanan(),
    probeIndexedDb(),
    probeFileEditorLokal(),
    probePhotoEditorLokal(),
  ]);
  hasil.push(...server, storyboard, animasi, film, ...batas, repair, aiStudio, penyimpanan, indexeddb);
  hasil.push(probeBrowser());
  hasil.push(...probeLogika(), probeHumanTone(), probeKatalogStudio());
  hasil.push(probePromptVideoLokal(), probeFileStudioLokal(), probeFilmGeneratorLokal(), probeDataStudioLokal(), probeAnimasiFrameLokal(), fileEditor, probeLetterStudioLokal(), probeSlideStudioLokal(), photoEditor);
  if (opts.sertakanAi) hasil.push(...(await Promise.all([probeAi(settings), probeCacheGambar()])));
  hasil.push(probeKonsol(baselineError));
  return hasil;
}

export function ringkasHasil(daftar: HasilPeriksa[]) {
  const ok = daftar.filter((h) => h.status === 'ok').length;
  const gagal = daftar.filter((h) => h.status === 'gagal');
  const lewati = daftar.filter((h) => h.status === 'lewati').length;
  return { ok, gagal, lewati, jumlah: daftar.length };
}

/** Berkas kandidat dari semua probe yang gagal — dipakai sebagai fokus diagnosis AI. */
export function berkasTercurigai(daftar: HasilPeriksa[]): string[] {
  const set = new Set<string>();
  daftar.filter((h) => h.status === 'gagal').forEach((h) => (h.berkas ?? []).forEach((b) => set.add(b)));
  return Array.from(set).slice(0, 6);
}
