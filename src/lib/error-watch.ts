'use client';

/**
 * Pencatat kesalahan di peramban.
 *
 * Tanpa ini, kerusakan UI (tab putih kosong, efek yang gagal) hilang begitu saja di konsol dev.
 * Tab "Periksa & Perbaiki" membacanya supaya AI perbaikan punya bukti nyata, bukan dugaan.
 */

export interface CatatanError {
  sumber: 'konsol' | 'jendela' | 'janji';
  pesan: string;
  lokasi: string;
  ts: number;
  jumlah: number;
}

const BATAS = 40;
const cincin: CatatanError[] = [];
const penoton = new Set<(daftar: CatatanError[]) => void>();
let dipasang = false;
let consoleAsli: typeof console.error | null = null;

function ringkas(teks: unknown, maks = 320): string {
  const bersih = typeof teks === 'string' ? teks : teks instanceof Error ? `${teks.name}: ${teks.message}` : String(teks ?? '');
  return bersih.replace(/\s+/g, ' ').trim().slice(0, maks) || '(tanpa pesan)';
}

function catat(sumber: CatatanError['sumber'], pesan: string, lokasi: string) {
  const bersih = ringkas(pesan);
  if (!bersih) return;
  const lama = cincin.find((e) => e.sumber === sumber && e.pesan === bersih);
  if (lama) {
    lama.jumlah += 1;
    lama.ts = Date.now();
  } else {
    cincin.unshift({ sumber, pesan: bersih, lokasi: ringkas(lokasi, 160), ts: Date.now(), jumlah: 1 });
    if (cincin.length > BATAS) cincin.length = BATAS;
  }
  penoton.forEach((p) => p([...cincin]));
}

export function pasangPenjagaError(): void {
  if (dipasang || typeof window === 'undefined') return;
  dipasang = true;

  window.addEventListener(
    'error',
    (e) => catat('jendela', e.message ?? e.error, e.filename ? `${e.filename}:${e.lineno ?? '?'}` : ''),
    true,
  );
  window.addEventListener('unhandledrejection', (e) => catat('janji', e.reason ?? 'Janji ditolak tanpa penangkap', ''));

  // console.error sering dipakai library (React, Next) untuk melaporkan kegagalan yang tidak
  // sampai memicu window.onerror — tanpa ini sebagian besar retakan terlewat.
  consoleAsli = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    try {
      catat('konsol', args.map((a) => (typeof a === 'string' ? a : a instanceof Error ? `${a.name}: ${a.message}` : String(a))).join(' '), '');
    } catch {
      /* pencatatan tidak boleh mematikan aplikasi */
    }
    consoleAsli?.(...(args as Parameters<typeof console.error>));
  };
}

export const daftarError = (): CatatanError[] => cincin.map((e) => ({ ...e }));

export function bersihkanError(): void {
  cincin.length = 0;
  penoton.forEach((p) => p([]));
}

export function onErrorBaru(panggil: (daftar: CatatanError[]) => void): () => void {
  penoton.add(panggil);
  panggil([...cincin]);
  return () => {
    penoton.delete(panggil);
  };
}

/** Ringkasan untuk dikirim ke AI: maksimum 12 baris paling baru. */
export function ringkasanError(maks = 12): string {
  return ringkasanErrorSejak(0, maks);
}

export function ringkasanErrorSejak(sejak: number, maks = 12): string {
  const daftar = cincin.filter((e) => e.ts >= sejak);
  if (!daftar.length) return '(tidak ada kesalahan baru yang tercatat di peramban)';
  return daftar
    .slice(0, maks)
    .map((e) => `- [${e.sumber}×${e.jumlah}] ${e.pesan}${e.lokasi ? ` (${e.lokasi})` : ''}`)
    .join('\n');
}
