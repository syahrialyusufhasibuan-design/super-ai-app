// Aktivitas Temporal: membungkus fungsi asli aplikasi tanpa mengubahnya.
// Dijalankan dengan tsx karena mengimpor sumber TypeScript lewat jalur .ts.
import { redactPrivacy } from '../src/lib/privacy-guard.ts';
import { ATTACHMENT_FIT_CHARS, ringkasEkstraktif } from '../src/lib/summarize-fit.ts';
import { quickText } from '../src/lib/providers.ts';

/** Langkah 1: samarkan kunci API, token, kata sandi, dan data pribadi. */
export async function samarkanTeks({ teks }) {
  return redactPrivacy(String(teks ?? '')).text;
}

/** Langkah 2: ringkas lampiran teks yang lebih panjang dari batas aplikasi. */
export async function ringkasLampiran({ teks }) {
  const isi = String(teks ?? '');
  return isi.length > ATTACHMENT_FIT_CHARS ? ringkasEkstraktif(isi, '', ATTACHMENT_FIT_CHARS) : isi;
}

/** Langkah 3: kirim prompt dan lampiran aman ke penyedia AI (panggilan jaringan nyata). */
export async function kirimKePenyedia({ prompt, lampiran = [], system = '' }) {
  const blok = lampiran.map((l) => `\n\n--- Berkas: ${l.nama || 'tanpa nama'} ---\n${l.teks}`).join('');
  return quickText(`${prompt}${blok}`, undefined, system || undefined);
}
