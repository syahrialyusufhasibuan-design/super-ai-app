/**
 * Aturan AI Studio Website Tiens (tahap awal):
 * - AI hanya boleh mengedit teks halaman aktif lewat operasi cari/ganti pada teks yang tampil.
 * - Tag HTML, atribut, komentar, script, dan style tidak boleh berubah tanpa izin admin.
 * - Menambah blok, mengubah halaman, dan menulis ke situs wajib izin admin lebih dulu.
 * Modul ini murni (tanpa dependensi browser/server) agar dipakai rute dan komponen.
 */

export type AksiTiensAi = 'teks' | 'blok' | 'halaman' | 'tulis';
export type AksiButuhIzin = Exclude<AksiTiensAi, 'teks'>;

export const BATAS_HTML_AI = 80_000;
export const BATAS_INSTRUKSI_AI = 2_000;
export const BATAS_PERUBAHAN_AI = 40;
export const BATAS_HASIL_AI = 200_000;

export const LABEL_AKSI_TIENS_AI: Record<AksiTiensAi, string> = {
  teks: 'mengedit teks halaman aktif',
  blok: 'menambah blok',
  halaman: 'mengubah halaman',
  tulis: 'menulis ke situs',
};

export const PESAN_BUTUH_IZIN: Record<AksiButuhIzin, string> = {
  blok: 'AI hanya boleh mengedit teks halaman aktif. Untuk menambah blok, minta izin admin dulu.',
  halaman: 'AI hanya boleh mengedit teks halaman aktif. Untuk mengubah halaman, minta izin admin dulu.',
  tulis: 'AI hanya boleh mengedit teks halaman aktif. Untuk menulis ke situs, minta izin admin dulu.',
};

export const PESAN_TULIS_BELUM_AKTIF =
  'Izin admin diterima, tetapi penulisan ke situs belum diaktifkan pada tahap ini. Perubahan hanya diterapkan di editor.';

export interface PerubahanTeksAi {
  cari: string;
  ganti: string;
}

export interface ResponsAiTiens {
  ok?: boolean;
  aksi?: AksiTiensAi;
  html?: string;
  ringkasan?: string;
  butuhIzin?: AksiButuhIzin;
  diizinkan?: boolean;
  error?: string;
}

interface TokenHtml {
  /** `tag` tidak pernah diubah; `teks` boleh diubah; `mentah` adalah isi script/style. */
  jenis: 'tag' | 'teks' | 'mentah';
  isi: string;
}

function ujungTag(html: string, awal: number): number {
  let kutip = '';
  for (let i = awal + 1; i < html.length; i++) {
    const c = html[i];
    if (kutip) {
      if (c === kutip) kutip = '';
    } else if (c === '"' || c === "'") {
      kutip = c;
    } else if (c === '>') {
      return i + 1;
    }
  }
  return html.length;
}

/** Pecah HTML menjadi token tag, teks tampil, dan isi mentah script/style. */
export function pecahTokenHtml(html: string): TokenHtml[] {
  const tokens: TokenHtml[] = [];
  let i = 0;
  while (i < html.length) {
    if (html[i] !== '<') {
      const next = html.indexOf('<', i);
      const akhir = next < 0 ? html.length : next;
      tokens.push({ jenis: 'teks', isi: html.slice(i, akhir) });
      i = akhir;
      continue;
    }
    if (html.startsWith('<!--', i)) {
      const tutup = html.indexOf('-->', i + 4);
      const akhir = tutup < 0 ? html.length : tutup + 3;
      tokens.push({ jenis: 'tag', isi: html.slice(i, akhir) });
      i = akhir;
      continue;
    }
    const akhirTag = ujungTag(html, i);
    const tag = html.slice(i, akhirTag);
    tokens.push({ jenis: 'tag', isi: tag });
    i = akhirTag;
    const bukaMentah = tag.match(/^<\s*(script|style)\b/i);
    if (bukaMentah && !/\/>\s*$/.test(tag)) {
      const nama = bukaMentah[1].toLowerCase();
      const polaTutup = new RegExp(`</\\s*${nama}\\b`, 'i');
      const sisa = html.slice(i);
      const cocok = polaTutup.exec(sisa);
      if (cocok) {
        if (cocok.index > 0) tokens.push({ jenis: 'mentah', isi: sisa.slice(0, cocok.index) });
        i += cocok.index;
      }
    }
  }
  return tokens;
}

/**
 * Terapkan perubahan cari/ganti hanya pada teks yang tampil (bukan tag, atribut,
 * komentar, script, atau style). Tanpa `bolehTag`, `ganti` yang memuat `<` atau `>`
 * ditolak karena berarti menambah atau mengubah blok HTML.
 */
export function terapkanPerubahanTeks(
  html: string,
  perubahan: PerubahanTeksAi[],
  opsi?: { bolehTag?: boolean },
): { ok: true; html: string; diubah: number } | { ok: false; error: string; butuhIzin?: AksiButuhIzin } {
  if (!Array.isArray(perubahan) || perubahan.length === 0) {
    return { ok: false, error: 'AI tidak mengirim perubahan teks untuk halaman ini.' };
  }
  if (perubahan.length > BATAS_PERUBAHAN_AI) {
    return { ok: false, error: `Perubahan teks dari AI terlalu banyak (maksimal ${BATAS_PERUBAHAN_AI} potongan).` };
  }
  const bolehTag = opsi?.bolehTag === true;
  const tokens = pecahTokenHtml(html);
  let diubah = 0;
  for (const item of perubahan) {
    const cari = typeof item?.cari === 'string' ? item.cari : '';
    const ganti = typeof item?.ganti === 'string' ? item.ganti : null;
    if (!cari.trim() || ganti === null) {
      return { ok: false, error: 'Format perubahan teks dari AI tidak lengkap.' };
    }
    if (/[<>]/.test(cari)) {
      return { ok: false, error: 'Permintaan AI memuat tag HTML pada teks yang dicari; itu di luar cakupan edit teks.' };
    }
    if (!bolehTag && /[<>]/.test(ganti)) {
      return {
        ok: false,
        error: 'AI mencoba menambah atau mengubah tag HTML. Itu di luar cakupan edit teks.',
        butuhIzin: 'blok',
      };
    }
    let kena = 0;
    for (const token of tokens) {
      if (token.jenis !== 'teks' || !token.isi.includes(cari)) continue;
      const bagian = token.isi.split(cari);
      kena += bagian.length - 1;
      token.isi = bagian.join(ganti);
    }
    if (!kena) {
      return { ok: false, error: `Teks "${cari.slice(0, 80)}" tidak ditemukan di halaman aktif.` };
    }
    diubah += kena;
  }
  const hasil = tokens.map((token) => token.isi).join('');
  if (hasil.length > BATAS_HASIL_AI) {
    return { ok: false, error: `Halaman hasil melebihi batas ${BATAS_HASIL_AI.toLocaleString('id-ID')} karakter.` };
  }
  return { ok: true, html: hasil, diubah };
}
