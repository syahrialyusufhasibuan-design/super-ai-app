/**
 * Penjaga keluar Panel Admin: saat ada berkas Tiens yang belum disimpan,
 * perpindahan tab ditahan sampai pengguna memilih lanjut atau batal.
 */
type PenjagaKeluar = () => Promise<boolean>;

let penjaga: PenjagaKeluar | null = null;

/** Pasang penjaga; fungsi yang dikembalikan melepasnya lagi. */
export function pasangPenjagaKeluar(fn: PenjagaKeluar): () => void {
  penjaga = fn;
  return () => {
    if (penjaga === fn) penjaga = null;
  };
}

/** Tanya penjaga aktif (bila ada). Tanpa penjaga, perpindahan selalu boleh. */
export async function bolehTinggalkanPanel(): Promise<boolean> {
  return penjaga ? penjaga() : true;
}
