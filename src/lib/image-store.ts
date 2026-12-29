import { createHash } from 'crypto';
import { promises as fs } from 'fs';
import path from 'path';
const HOST = 'https://image.pollinations.ai';
/**
 * Mesin kedua tanpa kunci. Endpoint publik OVHcloud melayani Stable Diffusion XL tanpa API
 * (terverifikasi 2026-11-18): hanya ukuran 1024x1024 yang diterima, dan `seed` diabaikan sehingga
 * tiap panggilan menghasilkan gambar baru — karena itu ia dipakai sebagai cadangan, bukan
 * pengganti tetap (variasi berbasis seed tetap menjadi milik Pollinations).
 */
const SDXL_URL = 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/images/generations';
const SDXL_MODEL = 'stable-diffusion-xl-base-v10';
const TTL_MS = 12 * 60 * 60 * 1000;
const MAX_ITEMS = 120;
/**
 * Lapisan kedua: berkas di disk. Kunci URL sudah memuat prompt + seed, jadi gambar yang sama
 * memang gambar yang sama — setelah restart server pun tidak perlu dibuat ulang. Ini yang
 * membuat galeri lama, keyframe reel yang sudah pernah ada, dan prompt yang diulang gratis
 * sepenuhnya (nol permintaan ke penyedia), bukan cuma hemat untuk satu sesi proses.
 */
const DIR_DISK = path.join(process.cwd(), '.superai-cache', 'gambar');
const TTL_DISK = 180 * 24 * 60 * 60 * 1000;
const MAKS_DISK = 150;
/** Berkas SDXL bisa 2 MB, jadi lapisan memori dibatasi byte — bukan cuma jumlah item. */
const MAKS_BYTE_MEMORI = 96 * 1024 * 1024;

export type MesinGambar = 'pollinations' | 'ovh-sdxl';

type Shot = { bytes: ArrayBuffer; type: string; ts: number; engine: MesinGambar };
type Gambar = {
  bytes: ArrayBuffer;
  type: string;
  waitedMs: number;
  fromCache: boolean;
  engine: MesinGambar;
  lapisan?: 'memori' | 'disk';
};
const store = new Map<string, Shot>();
/** URL yang sedang dijemput sekarang, agar permintaan paralel tidak membakar kuota dua kali. */
const berjalan = new Map<string, Promise<Gambar>>();
let jumlahDisk = -1;
let panenDisk = 0;
let tulisKe = 0;

void fs
  .readdir(DIR_DISK)
  .then((isi) => {
    jumlahDisk = isi.filter((n) => n.endsWith('.bin')).length;
  })
  .catch(() => {
    jumlahDisk = 0;
  });

let byteMemori = 0;

function remember(url: string, shot: Shot) {
  const lama = store.get(url);
  if (lama) byteMemori -= lama.bytes.byteLength;
  store.set(url, shot);
  byteMemori += shot.bytes.byteLength;
  // Buang yang paling tua sampai masuk anggaran; entri yang baru saja dimasukkan tidak pernah
  // dibuang sendiri, supaya satu gambar besar tetap bisa dipakai sesi ini.
  while (store.size > MAX_ITEMS || byteMemori > MAKS_BYTE_MEMORI) {
    const tertua = Array.from(store.keys()).find((k) => k !== url);
    if (tertua === undefined) break;
    const buang = store.get(tertua);
    if (buang) byteMemori -= buang.bytes.byteLength;
    store.delete(tertua);
  }
}

export function cachedImage(url: string): Shot | undefined {
  const hit = store.get(url);
  if (!hit) return undefined;
  if (Date.now() - hit.ts > TTL_MS) {
    store.delete(url);
    byteMemori -= hit.bytes.byteLength;
    return undefined;
  }
  return hit;
}

/**
 * Mengambil satu gambar tanpa antrean: utama lewat Pollinations, cadangan lewat OVH SDXL.
 * Bila Pollinations menolak atau membatasi permintaan, mesin kedua langsung dipakai.
 */
export function fetchImage(url: string): Promise<Gambar> {
  const hit = cachedImage(url);
  if (hit) return Promise.resolve({ bytes: hit.bytes, type: hit.type, waitedMs: 0, fromCache: true, engine: hit.engine, lapisan: 'memori' });

  // Dua tab (atau <img> plus renderer) yang meminta URL yang sama saat itu juga cukup menjemput
  // sekali; yang kedua ikut hasil yang pertama, jadi kuota penyedia tidak terbelah dua.
  const sedang = berjalan.get(url);
  if (sedang) return sedang;
  const janji = ambil(url).finally(() => berjalan.delete(url));
  berjalan.set(url, janji);
  return janji;
}

async function ambil(url: string): Promise<Gambar> {
  const dariDisk = await bacaDisk(url);
  if (dariDisk) {
    remember(url, dariDisk);
    return { bytes: dariDisk.bytes, type: dariDisk.type, waitedMs: 0, fromCache: true, engine: dariDisk.engine, lapisan: 'disk' };
  }

  const outcome = await pull(url);
  if (outcome.kind === 'ok') {
    await panen(url, outcome.bytes, outcome.type, 'pollinations');
    return { bytes: outcome.bytes, type: outcome.type, waitedMs: 0, fromCache: false, engine: 'pollinations' };
  }
  const cadangan = await lewatCadangan(url);
  if (cadangan) return cadangan;
  throw new Error(outcome.message);
}

/** Simpan hasil jemput di kedua lapisan: memori untuk sesi ini, disk untuk selama-lamanya. */
async function panen(url: string, bytes: ArrayBuffer, type: string, engine: MesinGambar): Promise<void> {
  remember(url, { bytes, type, ts: Date.now(), engine });
  await tulisDisk(url, { bytes, type, ts: Date.now(), engine });
}

function kunciDisk(url: string): string {
  return createHash('sha1').update(url).digest('hex').slice(0, 28);
}

async function bacaDisk(url: string): Promise<Shot | undefined> {
  const id = kunciDisk(url);
  try {
    const meta = JSON.parse(await fs.readFile(path.join(DIR_DISK, `${id}.json`), 'utf8')) as { type?: string; ts?: number; engine?: string };
    if (!meta?.type || !meta.ts || Date.now() - meta.ts > TTL_DISK) return undefined;
    const buf = await fs.readFile(path.join(DIR_DISK, `${id}.bin`));
    const bytes = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
    const tipe = tandaiGambar(bytes);
    if (!tipe) return undefined;
    panenDisk++;
    // Umur di memori disegarkan supaya entri ini tidak langsung ditendang TTL lapisan pertama.
    return { bytes, type: tipe, ts: Date.now(), engine: meta.engine === 'ovh-sdxl' ? 'ovh-sdxl' : 'pollinations' };
  } catch {
    return undefined;
  }
}

/** Cache adalah penghemat kuota, bukan syarat berhasil: berkas yang gagal tulis diabaikan. */
async function tulisDisk(url: string, shot: Shot): Promise<void> {
  const id = kunciDisk(url);
  try {
    await fs.mkdir(DIR_DISK, { recursive: true });
    await fs.writeFile(path.join(DIR_DISK, `${id}.bin`), Buffer.from(shot.bytes));
    await fs.writeFile(path.join(DIR_DISK, `${id}.json`), JSON.stringify({ type: shot.type, ts: shot.ts, engine: shot.engine }));
    if (jumlahDisk >= 0) jumlahDisk++;
    if (++tulisKe % 16 === 0) await pangkasDisk();
  } catch {
    /* sistem berkas hanya-baca atau penuh — lapisan memori tetap bekerja */
  }
}

async function pangkasDisk(): Promise<void> {
  try {
    const isi = await fs.readdir(DIR_DISK);
    const berkas = isi.filter((n) => n.endsWith('.bin'));
    if (berkas.length <= MAKS_DISK) return;
    const berumur = await Promise.all(berkas.map(async (n) => ({ n, t: (await fs.stat(path.join(DIR_DISK, n))).mtimeMs })));
    berumur.sort((a, b) => a.t - b.t);
    for (const lebih of berumur.slice(0, berumur.length - MAKS_DISK)) {
      await fs.rm(path.join(DIR_DISK, lebih.n), { force: true }).catch(() => undefined);
      await fs.rm(path.join(DIR_DISK, `${lebih.n.slice(0, -4)}.json`), { force: true }).catch(() => undefined);
    }
    jumlahDisk = MAKS_DISK;
  } catch {
    /* biarkan saja: memangkas bukan pekerjaan penting */
  }
}

function promptDariUpstream(url: string): string | undefined {  try {
    const u = new URL(url);
    if (u.hostname !== 'image.pollinations.ai') return undefined;
    const prompt = decodeURIComponent(u.pathname.replace(/^\/prompt\/?/, '')).trim();
    return prompt ? prompt.slice(0, 900) : undefined;
  } catch {
    return undefined;
  }
}

/** null berarti cadangan tidak bisa dipakai dan pemanggil harus melanjutkan error aslinya. */
async function lewatCadangan(url: string): Promise<Gambar | null> {
  const prompt = promptDariUpstream(url);
  if (!prompt) return null;
  try {
    const shot = await tarikSdxl(prompt);
    await panen(url, shot.bytes, shot.type, 'ovh-sdxl');
    return { bytes: shot.bytes, type: shot.type, waitedMs: 0, fromCache: false, engine: 'ovh-sdxl' };
  } catch {
    // Cadangan ikut gagal — biarkan error mesin utama yang sampai ke pengguna, lebih informatif.
    return null;
  }
}

async function tarikSdxl(prompt: string): Promise<{ bytes: ArrayBuffer; type: string }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 120_000);
  try {
    const res = await fetch(SDXL_URL, {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: SDXL_MODEL, prompt, n: 1, size: '1024x1024', response_format: 'b64_json' }),
    });
    const teks = await res.text().catch(() => '');
    if (!res.ok) throw new Error(`OVH SDXL membalas HTTP ${res.status} ${teks.slice(0, 160)}`);
    const b64 = String((JSON.parse(teks)?.data?.[0]?.b64_json ?? ''));
    if (!b64) throw new Error('OVH SDXL tidak mengirim berkas gambar.');
    const buf = Buffer.from(b64, 'base64');
    const bytes = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
    const type = tandaiGambar(bytes);
    if (!type) throw new Error('OVH SDXL membalas berkas yang bukan gambar.');
    return { bytes, type };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Pollinations kadang membalas 200 dengan HTML error atau berkas nol byte. Tanpa pemeriksaan ini,
 * balasan itu tersimpan di cache dan muncul sebagai "gambar berhasil" yang rusak di browser.
 */
function tandaiGambar(bytes: ArrayBuffer): string | undefined {
  if (bytes.byteLength < 512) return undefined;
  const b = new Uint8Array(bytes);
  const mulai = (pakem: number[]) => pakem.every((v, i) => b[i] === v);
  if (mulai([0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (mulai([0x89, 0x50, 0x4e, 0x47])) return 'image/png';
  if (mulai([0x47, 0x49, 0x46, 0x38])) return 'image/gif';
  if (mulai([0x52, 0x49, 0x46, 0x46]) && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  return undefined;
}

type Pull = { kind: 'ok'; bytes: ArrayBuffer; type: string } | { kind: 'fail'; message: string };

/** Satu panggilan ke penyedia gambar — tanpa lemparan, agar pemanggil bisa langsung memakai cadangan. */
async function pull(url: string): Promise<Pull> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 150_000);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (res.ok) {
      const bytes = await res.arrayBuffer();
      const tipe = tandaiGambar(bytes);
      if (!tipe) {
        const cuplikan = new TextDecoder().decode(bytes.slice(0, 200)).replace(/\s+/g, ' ').trim();
        return { kind: 'fail', message: `Penyedia gambar membalas 200 tapi isinya bukan gambar (${bytes.byteLength} B). ${cuplikan}` };
      }
      return { kind: 'ok', bytes, type: tipe };
    }
    const body = (await res.text().catch(() => '')).slice(0, 300);
    if (res.status === 402 || res.status === 429)
      return { kind: 'fail', message: `Penyedia gambar gratis sedang membatasi permintaan (HTTP ${res.status}). Coba lagi beberapa saat.` };
    return { kind: 'fail', message: `Penghasil gambar membalas HTTP ${res.status} ${body}` };
  } catch (e) {
    return { kind: 'fail', message: e instanceof Error ? `Penghasil gambar tak terjangkau (${e.message})` : 'Penghasil gambar tak terjangkau' };
  } finally {
    clearTimeout(timer);
  }
}

export function isAllowedHost(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' && u.hostname === HOST.replace('https://', '');
  } catch {
    return false;
  }
}

export function imageCacheInfo() {
  return {
    items: store.size,
    cooldownMs: 0,
    cadanganCooldownMs: 0,
    disk: { items: Math.max(jumlahDisk, 0), panenSesi: panenDisk },
    menjemput: berjalan.size,
  };
}
