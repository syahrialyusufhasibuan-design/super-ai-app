import { NextRequest } from 'next/server';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { bodyJson, describeError } from '@/lib/server-utils';
import { rateLimit, tooMany } from '@/lib/rateLimit';
import { quickText } from '@/lib/providers';
import { aksesRepairDitolak, responsTokenRepair, settingsRepairAman, tokenRepairSah } from '@/lib/repair-safety';
import type { Settings } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Perbaikan mandiri.
 *
 * Empat tahap: diagnosis (apa penyebabnya) → tambal (usulkan diff nyata) → terapkan (dengan
 * cadangan + rollback) → uji ulang. Model hanya boleh menyebut berkas yang benar-benar ada di
 * dalam src/, dan terpotong kalau cocok tidak persis satu kali, supaya tidak ada karangan.
 */

const ROOT = process.cwd();
const SRC = path.join(ROOT, 'src');
const KADAR = path.join(ROOT, '.repair');
const MAKS_BERKAS = 3;
const MAKS_KARAKTER_BERKAS = 40_000;
const MAKS_TAMBALAN = 6;
const MAKS_BADAN = 1_500_000;
const BERKAS_DILINDUNGI = new Set([
  'src/app/api/repair/route.ts',
  'src/lib/repair-safety.ts',
  'src/lib/repair-client.ts',
  'src/lib/server-utils.ts',
  'src/lib/rateLimit.ts',
  'src/lib/providers.ts',
  'src/lib/gate.ts',
  'src/lib/models.ts',
  'src/lib/client.ts',
  'src/lib/health.ts',
  'src/lib/error-watch.ts',
  'src/components/HealthStudio.tsx',
]);
let sedangMenulis = false;

interface Tambalan {
  berkas?: unknown;
  potongan_lama?: unknown;
  potongan_baru?: unknown;
  alasan?: unknown;
}

interface Usulan extends Tambalan {
  berkas: string;
  potongan_lama: string;
  potongan_baru: string;
  alasan: string;
  sah: boolean;
  sebab?: string;
  baris?: number;
  sidik?: string;
}

/** Hanya berkas sumber nyata di dalam src/; symlink dan mesin perbaikan sendiri dilindungi. */
function jalurAman(rel: unknown): { ok: true; abs: string; bersih: string } | { ok: false; sebab: string } {
  if (typeof rel !== 'string' || !rel.trim()) return { ok: false, sebab: 'nama berkas kosong' };
  const dibersihkan = rel.trim().replace(/\\/g, '/').replace(/^\.\/+/, '');
  if (!dibersihkan.startsWith('src/')) return { ok: false, sebab: 'harus di dalam folder src/' };
  if (dibersihkan.split('/').includes('..')) return { ok: false, sebab: 'berisi „..“ (penulisan di luar src ditolak)' };
  if (BERKAS_DILINDUNGI.has(dibersihkan) || dibersihkan.startsWith('src/app/api/repair/')) return { ok: false, sebab: 'berkas inti mesin perbaikan dilindungi' };
  if (!/\.tsx?$/.test(dibersihkan)) return { ok: false, sebab: 'hanya berkas .ts/.tsx' };
  try {
    const abs = path.resolve(/*turbopackIgnore: true*/ ROOT, dibersihkan);
    const srcNyata = fs.realpathSync(/*turbopackIgnore: true*/ SRC);
    const absNyata = fs.realpathSync(/*turbopackIgnore: true*/ abs);
    if (!absNyata.startsWith(srcNyata + path.sep)) return { ok: false, sebab: 'berkasnya ternyata di luar src/' };
    if (!fs.lstatSync(/*turbopackIgnore: true*/ abs).isFile() || fs.lstatSync(/*turbopackIgnore: true*/ abs).isSymbolicLink()) return { ok: false, sebab: 'hanya berkas biasa, symlink ditolak' };
    return { ok: true, abs, bersih: dibersihkan };
  } catch {
    return { ok: false, sebab: 'berkas tidak ada atau tidak dapat dibaca' };
  }
}

function sidik(teks: string): string {
  let h = 5381;
  for (let i = 0; i < teks.length; i++) h = ((h << 5) + h + teks.charCodeAt(i)) | 0;
  return `${teks.length}-${(h >>> 0).toString(16)}`;
}

function hitungJumlah(konten: string, carian: string): number {
  let n = 0;
  let i = konten.indexOf(carian);
  while (i >= 0) {
    n++;
    i = konten.indexOf(carian, i + 1);
  }
  return n;
}

function barisKe(konten: string, posisi: number): number {
  return konten.slice(0, posisi).split('\n').length;
}

function daftarBerkas(): string[] {
  const hasil: string[] = [];
  const jalan = (dir: string, sedalam: number) => {
    if (sedalam > 8 || hasil.length > 500) return;
    let isi: fs.Dirent[];
    try {
      isi = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entri of isi) {
      const abs = path.join(dir, entri.name);
      if (entri.isDirectory()) {
        if (['node_modules', '.next', '.repair', 'dist', 'build'].includes(entri.name)) continue;
        jalan(abs, sedalam + 1);
      } else if (/\.tsx?$/.test(entri.name)) {
        hasil.push(path.relative(ROOT, abs).replace(/\\/g, '/'));
      }
    }
  };
  jalan(SRC, 0);
  return hasil.sort();
}

/** Balasan model sering dibungkus pagar kode atau ada kalimat tambahan — ambil objek terluarnya. */
function bacaJson(teks: string): any {
  const polos = teks.replace(/^\s*```[a-z]*/i, '').replace(/```\s*$/, '');
  const mulai = polos.indexOf('{');
  const akhir = polos.lastIndexOf('}');
  if (mulai < 0 || akhir <= mulai) throw new Error('balasan tidak memuat objek JSON');
  return JSON.parse(polos.slice(mulai, akhir + 1));
}

function siapkanTambalan(mentah: unknown, daftarDipakai: Set<string>): { sah: Usulan[]; buang: string[] } {
  const mentahArray = Array.isArray(mentah) ? mentah.slice(0, MAKS_TAMBALAN) : [];
  const sah: Usulan[] = [];
  const buang: string[] = [];
  for (const nilai of mentahArray as Tambalan[]) {
    if (!nilai || typeof nilai !== 'object' || Array.isArray(nilai)) {
      buang.push('(kosong/tidak valid): tambalan harus berupa objek');
      continue;
    }
    const t = nilai;
    const jalur = jalurAman(t.berkas);
    if (!jalur.ok) {
      buang.push(`${String(t.berkas ?? '(kosong)')}: ${jalur.sebab}`);
      continue;
    }
    if (daftarDipakai.size && !daftarDipakai.has(jalur.bersih)) {
      buang.push(`${jalur.bersih}: tidak ada di daftar berkas proyek`);
      continue;
    }
    const lama = typeof t.potongan_lama === 'string' ? t.potongan_lama : '';
    const baru = typeof t.potongan_baru === 'string' ? t.potongan_baru : '';
    const alasan = typeof t.alasan === 'string' ? t.alasan.slice(0, 400) : '';
    if (lama.length < 3) { buang.push(`${jalur.bersih}: potongan_lama terlalu pendek (min. 3 karakter)`); continue; }
    if (lama.length > 4000) { buang.push(`${jalur.bersih}: potongan_lama lebih dari 4000 karakter`); continue; }
    if (!baru.trim()) { buang.push(`${jalur.bersih}: potongan_baru kosong atau hanya spasi (hapus kode lewat mesin ini tidak diizinkan)`); continue; }
    if (baru.length > 12_000) { buang.push(`${jalur.bersih}: potongan_baru lebih dari 12000 karakter`); continue; }
    if (lama === baru) { buang.push(`${jalur.bersih}: potongan_baru sama persis dengan potongan_lama`); continue; }
    let konten: string;
    try {
      konten = fs.readFileSync(/*turbopackIgnore: true*/ jalur.abs, 'utf8');
    } catch (e) {
      buang.push(`${jalur.bersih}: tidak terbaca (${describeError(e)})`);
      continue;
    }
    if (konten.length > MAKS_KARAKTER_BERKAS) { buang.push(`${jalur.bersih}: berkas ${konten.length} karakter, terlalu besar ditambal otomatis`); continue; }
    const jumpah = hitungJumlah(konten, lama);
    if (jumpah === 0) { buang.push(`${jalur.bersih}: potongan_lama tidak ditemukan di berkas (model mengarang)`); continue; }
    if (jumpah > 1) { buang.push(`${jalur.bersih}: potongan_lama muncul ${jumpah} kali, harus dipersempit`); continue; }
    const posisi = konten.indexOf(lama);
    sah.push({ berkas: jalur.bersih, potongan_lama: lama, potongan_baru: baru, alasan, sah: true, baris: barisKe(konten, posisi), sidik: sidik(konten) });
  }
  return { sah, buang };
}

function stem(): string {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

function manifestDir(waktu: string): string {
  return path.join(KADAR, waktu);
}

function tulisBerkas(abs: string, konten: string): void {
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, konten, 'utf8');
}

function jalankanTsc(): Promise<{ ok: boolean; keluaran: string; detik: number }> {
  const mulai = Date.now();
  return new Promise((resolve) => {
    let keluar = '';
    let galat = '';
    let selesai = false;
    const anak = spawn('npx', ['tsc', '--noEmit'], { cwd: ROOT, shell: true, windowsHide: true });
    const pemotong = setTimeout(() => {
      if (selesai) return;
      selesai = true;
      try {
        anak.kill('SIGTERM');
      } catch {
        /* sudah mati */
      }
      resolve({ ok: false, keluaran: `${keluar}${galat}\nUji tsc dihentikan setelah 180 detik.`.slice(-6000), detik: (Date.now() - mulai) / 1000 });
    }, 180_000);
    anak.stdout?.on('data', (d) => (keluar += d.toString()));
    anak.stderr?.on('data', (d) => (galat += d.toString()));
    anak.on('error', (e) => {
      if (selesai) return;
      selesai = true;
      clearTimeout(pemotong);
      resolve({ ok: false, keluaran: `Gagal menjalankan tsc: ${describeError(e)}`, detik: (Date.now() - mulai) / 1000 });
    });
    anak.on('close', (kode) => {
      if (selesai) return;
      selesai = true;
      clearTimeout(pemotong);
      const gabung = `${keluar}${galat}`.trim();
      resolve({ ok: kode === 0, keluaran: (gabung || '(tanpa keluaran)').slice(-6000), detik: (Date.now() - mulai) / 1000 });
    });
  });
}

const SITEMANE = 'Kamu mesin perbaikan aplikasi web SuperAI Studio (Next.js 16, React 19, TypeScript, semua UI berbahasa Indonesia). Jawab HANYA JSON valid tanpa penjelasan di luar JSON.';

export async function GET(req: NextRequest) {
  return responsTokenRepair(req);
}

export async function POST(req: NextRequest) {
  const ditolak = aksesRepairDitolak(req);
  if (ditolak) return ditolak;
  if (!tokenRepairSah(req)) return Response.json({ error: 'Token perbaikan lokal tidak valid. Muat ulang tab Periksa & Perbaiki.' }, { status: 401 });
  const rl = rateLimit(req, 'repair', 30, 60_000, 'lokal');
  if (!rl.ok) return tooMany(rl.retryAfterSec);

  try {
    const parsed = await bodyJson<{
      mode?: string;
      temuan?: { label?: string; detail?: string; status?: string }[];
      catatanBrowser?: string;
      berkas?: string[];
      tambalan?: Tambalan[];
      waktu?: string;
      settings?: Partial<Settings>;
    }>(req, MAKS_BADAN);
    if (!parsed.ok) return Response.json({ error: parsed.message }, { status: parsed.status ?? 400 });

    const body = parsed.data;
    if (!body.mode) return Response.json({ error: 'Mode perbaikan wajib dipilih: diagnosis, patch, apply, rollback, history, atau verify.' }, { status: 400 });
    if (typeof body.mode !== 'string') return Response.json({ error: 'Mode perbaikan harus berupa teks.' }, { status: 400 });
    const mode = body.mode;
    if (body.temuan !== undefined && (!Array.isArray(body.temuan) || body.temuan.length > 30 || body.temuan.some((t) => !t || typeof t !== 'object' || Array.isArray(t)))) {
      return Response.json({ error: 'temuan harus berupa array berisi maksimal 30 objek.' }, { status: 400 });
    }
    if (body.catatanBrowser !== undefined && typeof body.catatanBrowser !== 'string') return Response.json({ error: 'catatanBrowser harus berupa teks.' }, { status: 400 });
    if (body.berkas !== undefined && (!Array.isArray(body.berkas) || body.berkas.some((b) => typeof b !== 'string'))) return Response.json({ error: 'berkas harus berupa array nama berkas.' }, { status: 400 });
    if (body.berkas && body.berkas.length > MAKS_BERKAS) return Response.json({ error: `Pembacaan berkas dibatasi ${MAKS_BERKAS} per permintaan.` }, { status: 400 });
    if (body.tambalan !== undefined && (!Array.isArray(body.tambalan) || body.tambalan.some((t) => !t || typeof t !== 'object' || Array.isArray(t)))) return Response.json({ error: 'tambalan harus berupa array berisi objek.' }, { status: 400 });
    if (body.tambalan && body.tambalan.length > MAKS_TAMBALAN) return Response.json({ error: `Tambalan dibatasi ${MAKS_TAMBALAN} per penerapan.` }, { status: 400 });
    if (body.waktu !== undefined && typeof body.waktu !== 'string') return Response.json({ error: 'waktu cadangan harus berupa teks.' }, { status: 400 });
    const settingsAman = settingsRepairAman(body.settings);
    if (!settingsAman.ok) return Response.json({ error: settingsAman.sebab }, { status: 400 });
    const settings: Settings = settingsAman.value;
    const temuan = (body.temuan ?? []).map((t) => `- ${String(t.label ?? '').slice(0, 160)}: ${String(t.detail ?? '').slice(0, 500)}`);
    const berkasProyek = daftarBerkas();
    const setProyek = new Set(berkasProyek);

    const laporan = `${temuan.join('\n') || '(tidak ada temuan)'}\n\nCatatan galat peramban:\n${(body.catatanBrowser ?? '(kosong)').slice(0, 4000)}`;

    if (process.env.NODE_ENV === 'production' && (mode === 'apply' || mode === 'rollback') && process.env.SUPERAI_REPAIR_WRITE !== '1') {
      return Response.json({ error: 'Penulisan sumber dinonaktifkan pada server produksi. Jalankan lewat jalan.bat (mode development), atau aktifkan SUPERAI_REPAIR_WRITE=1 secara sadar.' }, { status: 403 });
    }
    if (mode === 'diagnosis') {
      if (!temuan.length && !String(body.catatanBrowser ?? '').trim()) {
        return Response.json({
          ringkasan: 'Tidak ada temuan atau catatan galat untuk didiagnosis. Jalankan pemeriksaan lebih dulu.',
          penyebab: [],
          langkah: ['Buka tab Periksa & Perbaiki lalu tekan Jalankan pemeriksaan.'],
          berkas: [],
          lokal: true,
        });
      }
      const prompt = `Hasil pemeriksaan mandiri aplikasi (probe otomatis yang baru dijalankan di peramban):
${laporan}

Daftar berkas sumber yang ada di proyek (hanya boleh menyebut nama dari daftar ini):
${berkasProyek.slice(0, 260).join('\n')}

Balas JSON dengan bentuk tepat:
{"ringkasan":"1-2 kalimat bahasa Indonesia","penyebab":["dugaan penyebab urut paling mungkin","..."],"langkah":["tindakan konkret","..."],"berkas":["src/...","..."]}`;
      const mentah = await quickText(`${prompt}\n\n(Waktu permintaan: ${Date.now()} supaya jawaban tidak memakai cache lama)`, settings, SITEMANE);
      const json = bacaJson(mentah);
      const berkas = (Array.isArray(json.berkas) ? json.berkas : []).filter((b: unknown) => typeof b === 'string' && setProyek.has(b)).slice(0, 6);
      return Response.json({
        ringkasan: typeof json.ringkasan === 'string' ? json.ringkasan : '',
        penyebab: (Array.isArray(json.penyebab) ? json.penyebab : []).map(String).slice(0, 6),
        langkah: (Array.isArray(json.langkah) ? json.langkah : []).map(String).slice(0, 8),
        berkas,
      });
    }

    if (mode === 'patch') {
      if (!temuan.length && !String(body.catatanBrowser ?? '').trim()) {
        return Response.json({ error: 'Belum ada temuan untuk dibuatkan tambalan. Jalankan pemeriksaan atau minta diagnosis lebih dulu.' }, { status: 400 });
      }
      const fokus = (body.berkas ?? []).filter((b) => typeof b === 'string' && setProyek.has(b)).slice(0, MAKS_BERKAS);
      if (!fokus.length) return Response.json({ error: 'Tidak ada berkas sumber yang boleh dibaca untuk ditambal. Jalankan pemeriksaan dulu.' }, { status: 400 });
      const isiBerkas = fokus
        .map((b) => {
          try {
            const teks = fs.readFileSync(/*turbopackIgnore: true*/ path.resolve(/*turbopackIgnore: true*/ ROOT, b), 'utf8');
            return `=== BERKAS ${b} (${teks.length} karakter) ===\n${teks.length > MAKS_KARAKTER_BERKAS ? teks.slice(0, MAKS_KARAKTER_BERKAS) : teks}`;
          } catch (e) {
            return `=== BERKAS ${b} gagal dibaca: ${describeError(e)} ===`;
          }
        })
        .join('\n\n');
      const prompt = `Temuan yang harus diperbaiki:
${laporan}

Isi berkas saat ini:
${isiBerkas}

Buat tambalan sekecil mungkin yang memperbaiki temuan di atas. Aturan wajib:
1. potongan_lama harus disalin PERSIS dari isi berkas (termasuk spasi/indentasi) dan hanya muncul satu kali.
2. potongan_baru adalah penggantinya; jangan menghapus fitur; jangan mengubah nama fungsi yang dipakai berkas lain tanpa ikut ditambal.
3. Bahasa komentar dan teks antarmuka tetap bahasa Indonesia.
4. Kalau temuan tidak bisa diperbaiki dari berkas ini, kembalikan tambalan kosong dan jelaskan di alasan.

Balas JSON dengan bentuk tepat:
{"ringkasan":"...","alasan_umum":"...","tambalan":[{"berkas":"src/...","potongan_lama":"...","potongan_baru":"...","alasan":"..."}]}`;
      const mentah = await quickText(`${prompt}\n\n(Nonce: ${Date.now()})`, settings, SITEMANE);
      const json = bacaJson(mentah);
      const { sah, buang } = siapkanTambalan(json.tambalan, setProyek);
      const usulan = sah.map((s) => {
        const jalur = jalurAman(s.berkas);
        const konten = jalur.ok ? fs.readFileSync(/*turbopackIgnore: true*/ jalur.abs, 'utf8') : '';
        const posisi = konten.indexOf(s.potongan_lama);
        const ekor = posisi + s.potongan_lama.length;
        return {
          ...s,
          konteks_sebelum: konten.slice(Math.max(0, posisi - 260), posisi),
          konteks_sesudah: konten.slice(ekor, ekor + 260),
        };
      });
      return Response.json({ ringkasan: json.ringkasan ?? '', alasan_umum: json.alasan_umum ?? '', usulan, ditolak: buang, berkas_dibaca: fokus });
    }

    if (mode === 'apply') {
      const { sah, buang } = siapkanTambalan(body.tambalan, setProyek);
      const dimohon = Array.isArray(body.tambalan) ? body.tambalan.length : 0;
      if (!sah.length) return Response.json({ error: `Tidak ada tambalan yang sah: ${buang.join(' | ') || '(kosong)'}`, ditolak: buang }, { status: 400 });
      if (buang.length) return Response.json({ error: `Sebagian tambalan ditolak (${buang.length} dari ${dimohon}); tidak ada berkas yang diubah.`, ditolak: buang }, { status: 400 });
      if (sedangMenulis) return Response.json({ error: 'Ada penerapan atau pemulihan lain yang sedang berjalan. Coba lagi setelah selesai.' }, { status: 409 });
      sedangMenulis = true;
      try {
        type Karya = { berkas: string; abs: string; asal: string; baru: string };
        const karya = new Map<string, Karya>();
        for (const t of sah) {
          const jalur = jalurAman(t.berkas);
          if (!jalur.ok) return Response.json({ error: `${t.berkas}: ${jalur.sebab}` }, { status: 400 });
          let item = karya.get(jalur.abs);
          if (!item) {
            const asal = fs.readFileSync(/*turbopackIgnore: true*/ jalur.abs, 'utf8');
            item = { berkas: jalur.bersih, abs: jalur.abs, asal, baru: asal };
            karya.set(jalur.abs, item);
          }
          if (hitungJumlah(item.baru, t.potongan_lama) !== 1) return Response.json({ error: `${t.berkas} berubah sejak tambalan diusulkan — buat ulang usulannya.`, ditolak: [`${t.berkas}: potongan_lama tidak lagi cocok persis satu kali`] }, { status: 409 });
          const posisi = item.baru.indexOf(t.potongan_lama);
          item.baru = item.baru.slice(0, posisi) + t.potongan_baru + item.baru.slice(posisi + t.potongan_lama.length);
        }

        const dasarWaktu = stem();
        let waktu = dasarWaktu;
        let urutan = 1;
        while (fs.existsSync(manifestDir(waktu))) waktu = `${dasarWaktu}-${urutan++}`;
        const dir = manifestDir(waktu);
        fs.mkdirSync(dir, { recursive: true });
        const tercatat: { berkas: string; cadangan: string; sidik_asal: string }[] = [];
        let nomor = 0;
        for (const item of karya.values()) {
          const nama = `${String(++nomor).padStart(2, '0')}-${sidik(item.berkas)}.asal`;
          fs.writeFileSync(path.join(dir, nama), item.asal, 'utf8');
          tercatat.push({ berkas: item.berkas, cadangan: nama, sidik_asal: sidik(item.asal) });
        }
        const manifest = {
          waktu,
          dibuat: new Date().toISOString(),
          berkas: tercatat.map((c) => c.berkas),
          tercatat,
          catatan: sah.map((s) => s.alasan).filter(Boolean),
          status: 'menulis',
          ditulis: [] as string[],
        };
        fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');

        const ditulis: Karya[] = [];
        const pulihkan = (): string[] => {
          const gagal: string[] = [];
          for (const item of [...ditulis].reverse()) {
            try { tulisBerkas(item.abs, item.asal); } catch (e) { gagal.push(`${item.berkas}: ${describeError(e)}`); }
          }
          return gagal;
        };
        try {
          for (const item of karya.values()) {
            tulisBerkas(item.abs, item.baru);
            ditulis.push(item);
          }
        } catch (e) {
          const gagal = pulihkan();
          manifest.status = gagal.length ? 'gagal_pulih' : 'dibatalkan';
          manifest.ditulis = ditulis.map((item) => item.berkas);
          fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ ...manifest, galat: describeError(e), gagal_pulih: gagal }, null, 2), 'utf8');
          return Response.json({ error: `Penulisan tambalan gagal${gagal.length ? ' dan pemulihan otomatis belum sempurna' : '; semua berkas dikembalikan ke isi asal'}: ${describeError(e)}`, waktu, ditolak: gagal }, { status: gagal.length ? 500 : 409 });
        }

        const hasil = await jalankanTsc();
        if (!hasil.ok) {
          const gagal = pulihkan();
          manifest.status = gagal.length ? 'gagal_pulih' : 'dibatalkan_tsc';
          manifest.ditulis = ditulis.map((item) => item.berkas);
          fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ ...manifest, tsc: hasil, gagal_pulih: gagal }, null, 2), 'utf8');
          return Response.json({
            error: `Tambalan dibatalkan karena TypeScript gagal${gagal.length ? '; pemulihan otomatis belum sempurna' : '; semua berkas sudah dikembalikan'}. ${hasil.keluaran.slice(-1200)}`,
            waktu,
            keluaran: hasil.keluaran,
            dipulihkan: gagal.length ? [] : ditulis.map((item) => item.berkas),
          }, { status: gagal.length ? 500 : 409 });
        }
        manifest.status = 'aktif';
        manifest.ditulis = ditulis.map((item) => item.berkas);
        fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ ...manifest, tsc: { ok: true, detik: hasil.detik } }, null, 2), 'utf8');
        return Response.json({ waktu, dicadangkan: tercatat.map((c) => c.cadangan), ditulis: manifest.ditulis, jumlah: tercatat.length, verifikasi: { ok: true, detik: hasil.detik } });
      } finally {
        sedangMenulis = false;
      }
    }

    if (mode === 'rollback') {
      if (sedangMenulis) return Response.json({ error: 'Ada penerapan atau pemulihan lain yang sedang berjalan. Coba lagi setelah selesai.' }, { status: 409 });
      sedangMenulis = true;
      try {
        const cadangan = daftarCadangan();
        if (body.waktu !== undefined && !/^[\w.-]+$/.test(body.waktu)) return Response.json({ error: 'Nama cadangan tidak valid.' }, { status: 400 });
        const waktu = body.waktu || cadangan[0]?.waktu || '';
        const dir = waktu ? manifestDir(waktu) : '';
        if (!dir || !fs.existsSync(dir)) return Response.json({ error: 'Tidak ada cadangan untuk dipulihkan.' }, { status: 404 });
        const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')) as { tercatat?: { berkas: string; cadangan: string }[]; status?: string };
        if (!Array.isArray(manifest.tercatat) || !manifest.tercatat.length) return Response.json({ error: 'Cadangan ini tidak memuat daftar berkas yang valid.' }, { status: 400 });
        const persiapan: { berkas: string; abs: string; isi: string; asalSekarang: string }[] = [];
        for (const c of manifest.tercatat) {
          const jalur = jalurAman(c?.berkas);
          const namaCadangan = typeof c?.cadangan === 'string' ? path.basename(c.cadangan) : '';
          const sumber = namaCadangan ? path.join(dir, namaCadangan) : '';
          if (!jalur.ok || !namaCadangan || namaCadangan !== c.cadangan || !/^[\w.-]+$/.test(namaCadangan) || !fs.existsSync(sumber)) {
            return Response.json({ error: `Cadangan tidak valid untuk ${String(c?.berkas ?? '(tidak dikenal)')}; tidak ada berkas yang diubah.` }, { status: 400 });
          }
          const sumberNyata = fs.realpathSync(/*turbopackIgnore: true*/ sumber);
          if (path.dirname(sumberNyata) !== fs.realpathSync(/*turbopackIgnore: true*/ dir) || !fs.lstatSync(/*turbopackIgnore: true*/ sumber).isFile() || fs.lstatSync(/*turbopackIgnore: true*/ sumber).isSymbolicLink()) {
            return Response.json({ error: 'Berkas cadangan berada di luar folder cadangan atau bukan berkas biasa.' }, { status: 400 });
          }
          persiapan.push({ berkas: jalur.bersih, abs: jalur.abs, isi: fs.readFileSync(sumber, 'utf8'), asalSekarang: fs.readFileSync(/*turbopackIgnore: true*/ jalur.abs, 'utf8') });
        }
        const ditulis: typeof persiapan = [];
        try {
          for (const item of persiapan) {
            tulisBerkas(item.abs, item.isi);
            ditulis.push(item);
          }
        } catch (e) {
          const gagal: string[] = [];
          for (const item of [...ditulis].reverse()) {
            try { tulisBerkas(item.abs, item.asalSekarang); } catch (restoreError) { gagal.push(`${item.berkas}: ${describeError(restoreError)}`); }
          }
          fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ ...manifest, status: gagal.length ? 'gagal_pulih' : 'dibatalkan', galat_pemulihan: describeError(e), gagal_pulih: gagal }, null, 2), 'utf8');
          return Response.json({ error: `Pemulihan gagal${gagal.length ? ' dan belum sempurna' : '; perubahan dibatalkan'}: ${describeError(e)}`, waktu, ditolak: gagal }, { status: gagal.length ? 500 : 409 });
        }
        const dipulihkan = persiapan.map((item) => item.berkas);
        fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ ...manifest, status: 'dipulihkan', dipulihkan: new Date().toISOString() }, null, 2), 'utf8');
        return Response.json({ waktu: path.basename(dir), dipulihkan });
      } finally {
        sedangMenulis = false;
      }
    }

    if (mode === 'history') {
      return Response.json({ riwayat: daftarCadangan() });
    }

    if (mode === 'verify') {
      const hasil = await jalankanTsc();
      return Response.json(hasil);
    }

    return Response.json({ error: `Mode tidak dikenal: ${mode}` }, { status: 400 });
  } catch (e) {
    return Response.json({ error: `Perbaikan gagal: ${describeError(e)}` }, { status: 500 });
  }
}

function daftarCadangan(): { waktu: string; berkas: string[]; dipulihkan: boolean; status: string }[] {
  let nama: string[];
  try {
    nama = fs.readdirSync(KADAR);
  } catch {
    return [];
  }
  return nama
    .filter((n) => /^[\w.-]+$/.test(n) && fs.existsSync(path.join(KADAR, n, 'manifest.json')))
    .map((n) => {
      try {
        const m = JSON.parse(fs.readFileSync(path.join(KADAR, n, 'manifest.json'), 'utf8')) as { berkas?: string[]; dipulihkan?: string; status?: string };
        return { waktu: n, berkas: Array.isArray(m.berkas) ? m.berkas : [], dipulihkan: Boolean(m.dipulihkan), status: typeof m.status === 'string' ? m.status : m.dipulihkan ? 'dipulihkan' : 'aktif' };
      } catch {
        return { waktu: n, berkas: [], dipulihkan: false, status: 'rusak' };
      }
    })
    .sort((a, b) => (a.waktu < b.waktu ? 1 : -1))
    .slice(0, 20);
}
