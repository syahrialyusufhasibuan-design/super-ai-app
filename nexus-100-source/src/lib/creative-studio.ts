/**
 * Studio Creative — pembuat ide kreatif lokal.
 * Semua keluaran dibuat di perangkat tanpa API key; brief yang sama memberi hasil yang sama.
 */

export type CreativeMode = 'lengkap' | 'kampanye' | 'nama' | 'tagline' | 'konten' | 'moodboard';

export const CREATIVE_MODES: { id: CreativeMode; label: string; hint: string }[] = [
  { id: 'lengkap', label: 'Paket lengkap', hint: 'Big idea, konsep, nama, tagline, konten, moodboard' },
  { id: 'kampanye', label: 'Konsep kampanye', hint: 'Big idea + 3 konsep siap eksekusi' },
  { id: 'nama', label: 'Nama merek', hint: '10 alternatif nama' },
  { id: 'tagline', label: 'Tagline', hint: '10 kalimat penutup yang menjual' },
  { id: 'konten', label: 'Ide konten', hint: '10 ide konten media sosial + hook' },
  { id: 'moodboard', label: 'Moodboard', hint: 'Palet warna, tipografi, kata suasana' },
];

export type CreativeNada = 'santai' | 'profesional' | 'berani' | 'hangat';

export const CREATIVE_NOVE: { id: CreativeNada; label: string }[] = [
  { id: 'santai', label: 'Santai' },
  { id: 'profesional', label: 'Profesional' },
  { id: 'berani', label: 'Berani' },
  { id: 'hangat', label: 'Hangat' },
];

const STOPWORDS = new Set([
  'yang', 'dan', 'di', 'ke', 'dari', 'untuk', 'dengan', 'pada', 'dalam', 'adalah', 'itu', 'ini',
  'atau', 'akan', 'juga', 'oleh', 'sebagai', 'karena', 'bahwa', 'dapat', 'tidak', 'ada', 'para',
  'serta', 'agar', 'bisa', 'lebih', 'sudah', 'telah', 'kepada', 'tentang', 'sebuah', 'setiap',
  'secara', 'seperti', 'jika', 'maka', 'namun', 'tetapi', 'hanya', 'masih', 'bila', 'saat',
  'antara', 'tanpa', 'hingga', 'sampai', 'harus', 'merupakan', 'tersebut', 'kami', 'kita',
  'mereka', 'anda', 'kamu', 'saya', 'dia', 'atas', 'bawah', 'satu', 'dua', 'tiga', 'the', 'and',
  'for', 'with', 'that', 'this', 'from', 'are', 'was', 'were', 'have', 'has', 'not', 'but', 'you',
  'your', 'they', 'their', 'will', 'can', 'into', 'about', 'than', 'then', 'also', 'its', 'our',
  'baru', 'buat', 'bikin', 'membuat', 'sangat', 'ingin', 'mau', 'supaya', 'biar',
]);

function hashTeks(teks: string): number {
  let h = 2166136261;
  for (let i = 0; i < teks.length; i++) {
    h ^= teks.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function pembuatAcak(benih: number): () => number {
  let s = benih || 1;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pilih<T>(daftar: T[], acak: () => number): T {
  return daftar[Math.floor(acak() * daftar.length) % daftar.length];
}

function kapital(teks: string): string {
  return teks ? teks[0].toUpperCase() + teks.slice(1) : teks;
}

function hslHex(h: number, s: number, l: number): string {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r1, g1, b1] =
    h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  const hex = (v: number) =>
    Math.round((v + m) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${hex(r1)}${hex(g1)}${hex(b1)}`.toUpperCase();
}

export interface BriefKreatif {
  topik: string;
  kata: string[];
}

export function bacaBrief(brief: string): BriefKreatif {
  const bersih = brief.replace(/\s+/g, ' ').trim();
  const kataSemua = bersih.split(' ').filter((k) => /[A-Za-z0-9]/.test(k));
  const topik = kataSemua.slice(0, 9).join(' ') + (kataSemua.length > 9 ? '…' : '');
  const unik: string[] = [];
  for (const k of kataSemua) {
    const kecil = k.toLowerCase().replace(/[^a-z0-9-]/g, '');
    if (kecil.length >= 4 && !STOPWORDS.has(kecil) && !unik.includes(kecil)) unik.push(kecil);
  }
  const kata = (unik.length ? unik : kataSemua.map((k) => k.toLowerCase())).slice(0, 5);
  return { topik: topik || 'ide baru', kata: kata.length ? kata : ['kreatif'] };
}

const SUFFIX_NAMA = ['Studio', 'Karya', 'Ruang', 'Lab', 'Nusantara', 'Craft', 'Works', 'Space', 'Circle', 'Hub'];
const AWALAN_NAMA = ['Rasa', 'Cahaya', 'Langkah', 'Cerita', 'Warna', 'Suara', 'Ruang', 'Jejak'];
const SUASANA = ['hangat', 'ceria', 'bersih', 'berani', 'tenang', 'segar', 'elegan', 'ramah', 'modern', 'jujur'];
const FONT_PASANGAN = [
  ['Plus Jakarta Sans', 'Lora'],
  ['Inter', 'Playfair Display'],
  ['Poppins', 'DM Serif Display'],
  ['Manrope', 'Merriweather'],
  ['Space Grotesk', 'Source Serif 4'],
];

function buatNama(kata: string[], acak: () => number): string[] {
  const hasil = new Set<string>();
  let putar = 0;
  while (hasil.size < 10 && putar < 40) {
    const k = kapital(kata[putar % kata.length]);
    const k2 = kapital(kata[(putar + 1) % kata.length]);
    const pola = putar % 5;
    if (pola === 0) hasil.add(`${k} ${pilih(SUFFIX_NAMA, acak)}`);
    else if (pola === 1) hasil.add(`${pilih(AWALAN_NAMA, acak)} ${k}`);
    else if (pola === 2) hasil.add(`${k}${k2}`);
    else if (pola === 3) hasil.add(`${k} ${kapital(pilih(SUASANA, acak))}`);
    else hasil.add(`${k} ${k2} ${pilih(SUFFIX_NAMA, acak)}`);
    putar++;
  }
  return [...hasil].slice(0, 10);
}

function buatTagline(topik: string, kata: string[], nada: CreativeNada, acak: () => number): string[] {
  const k = kapital(kata[0] ?? 'kreatif');
  const k2 = kapital(kata[1] ?? kata[0] ?? 'kreatif');
  const dasar = [
    `Bikin ${topik} terasa lebih mudah.`,
    `${k}, tanpa repot.`,
    `Dari ide jadi nyata bersama ${k2}.`,
    `${k} yang bikin orang kembali.`,
    `Lebih dari ${topik}: pengalaman yang berkesan.`,
    `Untuk siapa pun yang peduli ${kata[0] ?? 'kualitas'}.`,
    `${k} hari ini, cerita baru besok.`,
    `Sederhana di mata, kuat di hati.`,
    `Pilih ${k}. Rasakan bedanya.`,
    `${k2} untuk momen yang berarti.`,
  ];
  const awal: Record<CreativeNada, string[]> = {
    santai: ['Santai saja,', 'Tenang,', 'Gampang kok:'],
    profesional: ['Solusi tepat:', 'Terukur dan rapi:', 'Fokus pada hasil:'],
    berani: ['Berani beda.', 'Jangan setengah hati:', 'Saatnya tampil:'],
    hangat: ['Dengan senyum,', 'Dari hati,', 'Untukmu,'],
  };
  const campur = [...awal[nada], ...dasar];
  const mulai = Math.floor(acak() * dasar.length);
  const hasil: string[] = [];
  for (let i = 0; i < 10; i++) {
    const isi = dasar[(mulai + i) % dasar.length];
    hasil.push(i % 3 === 2 ? `${pilih(awal[nada], acak)} ${isi.charAt(0).toLowerCase()}${isi.slice(1)}` : isi);
  }
  return [...new Set(hasil)].slice(0, 10);
}

function buatKonten(topik: string, kata: string[], acak: () => number): { format: string; hook: string; isi: string }[] {
  const k = kata[0] ?? 'kreatif';
  const format = [
    'Reel/Shorts 30 detik',
    'Carousel 7 slide',
    'Konten edukasi singkat',
    'Behind the scenes',
    'Potret pelanggan (UGC)',
    'Polling & tanya jawab',
    'Konten ASMR/proses',
    'Meme ringan relevan',
    'Mini tutorial langkah demi langkah',
    'Konten sebelum–sesudah',
  ];
  const hook = [
    `Tiga hal yang salah soal ${topik}.`,
    `POV: kamu baru tahu ${k} bisa seperti ini.`,
    `Kalau kamu masih repot dengan ${topik}, tonton ini.`,
    `Cara cepat memakai ${k} tanpa alat mahal.`,
    `Ini yang terjadi setelah 7 hari mencoba ${k}.`,
    `Jangan mulai ${topik} sebelum tahu ini.`,
    `Cerita di balik layar ${k} yang jarang dibagikan.`,
    `Tanya jawab: semua soal ${k} dalam 30 detik.`,
    `Pilih A atau B? Ini pendapat kami.`,
    `Langkah pertama yang bikin ${topik} terasa ringan.`,
  ];
  const isi = [
    `Buka dengan masalah nyata yang dirasakan penonton, lalu tunjukkan hasil akhirnya lebih dulu.`,
    `Pecah isi menjadi 3 poin utama dengan teks besar di layar; tutup dengan satu ajakan.`,
    `Tampilkan satu fakta mengejutkan, satu contoh, dan satu langkah yang bisa langsung dicoba.`,
    `Rekam proses dari awal sampai selesai dengan suara asli; tambahkan takarir singkat.`,
    `Bagikan ulasan pelanggan, sorot satu kebiasaan baik, lalu ajak penonton menceritakan pengalamannya.`,
    `Buat dua pilihan yang sama-sama masuk akal, beri alasan pilihan kami, minta penonton memilih.`,
    `Tunjukkan detail tekstur/gerakan yang memuaskan; sisipkan manfaat utama di tengah video.`,
    `Ambil situasi sehari-hari yang dekat, potong tajam ke momen lucu, akhiri dengan pesan singkat.`,
    `Bagi tutorial menjadi 4 langkah, beri tahu bom waktu kesalahan yang sering terjadi.`,
    `Tampilkan hasil sebelum dan sesudah; jelaskan apa yang berubah dan alasannya.`,
  ];
  const mulai = Math.floor(acak() * format.length);
  return format.map((_, i) => ({
    format: format[(mulai + i) % format.length],
    hook: hook[(mulai + i) % hook.length],
    isi: isi[(mulai + i) % isi.length],
  }));
}

function buatKonsep(topik: string, kata: string[], acak: () => number): { judul: string; ide: string; pesan: string; eksekusi: string }[] {
  const k = kapital(kata[0] ?? 'kreatif');
  const k2 = sebagaiKata(kata[1] ?? kata[0] ?? 'kreatif');
  const daftar = [
    {
      judul: 'Sudut pandang baru',
      ide: `Tampilkan ${topik} dari sisi yang jarang disadari orang: kebiasaan kecil yang ternyata berdampak besar.`,
      pesan: `${k} bukan formalitas — ini cara nyata membuat hari lebih baik.`,
      eksekusi: 'Video pendek 3 seri, satu kebiasaan per episode, ditutup dengan ajakan mencoba.',
    },
    {
      judul: 'Kontras & kejutan',
      ide: `Pasangkan ${topik} dengan situasi yang tak terduga agar orang berhenti scroll, lalu tunjukkan solusi ${k2}.`,
      pesan: 'Awalnya bikin penasaran, akhirnya bikin percaya.',
      eksekusi: 'Grafis poster seri dengan teks besar, dipotong untuk Reels dan dipasang di titik ramai.',
    },
    {
      judul: 'Cerita nyata',
      ide: `Ikuti satu orang yang memakai ${topik} dari ragu sampai puas; rekam momen jujur tanpa naskah kaku.`,
      pesan: 'Kepercayaan tumbuh dari pengalaman nyata, bukan klaim iklan.',
      eksekusi: 'Video testimoni 45 detik + potongan kutipan untuk carousel dan story.',
    },
    {
      judul: 'Tantangan 7 hari',
      ide: `Ajak audiens mencoba satu langkah ${topik} setiap hari selama seminggu dan bagikan perkembangannya.`,
      pesan: 'Perubahan besar dimulai dari langkah kecil yang bisa ditiru.',
      eksekusi: 'Konten harian singkat + stiker interaktif; peserta saling menandai akun.',
    },
  ];
  const mulai = Math.floor(acak() * daftar.length);
  return [0, 1, 2].map((i) => daftar[(mulai + i) % daftar.length]);
}

function sebagaiKata(teks: string): string {
  return teks.toLowerCase();
}

export interface HasilKreatif {
  output: string;
  note: string;
  papan: string;
}

/** Susun keluaran Studio Creative dalam Markdown dan papan konsep HTML. */
export function buatKreatif(brief: string, mode: CreativeMode, nada: CreativeNada, variasi = 0): HasilKreatif {
  const bersih = brief.replace(/\s+/g, ' ').trim();
  if (!bersih) throw new Error('Tulis brief atau topik lebih dulu.');
  const { topik, kata } = bacaBrief(bersih);
  const acak = pembuatAcak(hashTeks(`${bersih}|${mode}|${nada}|${variasi}`));
  const k = kapital(kata[0] ?? 'kreatif');
  const bagian: string[] = [];
  const judul = `Papan Konsep Kreatif — ${topik}`;

  bagian.push(`# ${judul}\n\n**Brief:** ${kapital(bersih)}\n\n**Nada:** ${nada} · **Kata kunci:** ${kata.join(', ')}`);

  if (mode === 'lengkap' || mode === 'kampanye') {
    const ideBesar = [
      `«${kapital(topik)}» bukan sekadar urusan fungsi — ini cara membuat orang merasa dimengerti.`,
      `Ubah ${topik} menjadi momen kecil yang dinanti: ${k} yang dekat, cepat, dan berkesan.`,
      `Satu janji sederhana: ${topik} tanpa ribet, tanpa gengsi, dan selalu relevan.`,
    ];
    bagian.push(`## Big Idea\n\n${pilih(ideBesar, acak)}`);
    const konsep = buatKonsep(topik, kata, acak);
    bagian.push(
      `## Tiga Konsep Kampanye\n\n` +
        konsep.map((c, i) => `${i + 1}. **${c.judul}**\n   - Ide: ${c.ide}\n   - Pesan kunci: ${c.pesan}\n   - Eksekusi: ${c.eksekusi}`).join('\n'),
    );
  }

  if (mode === 'lengkap' || mode === 'nama') {
    const nama = buatNama(kata, acak);
    bagian.push(`## Alternatif Nama\n\n` + nama.map((n, i) => `${i + 1}. **${n}** — ${pilih(SUASANA, acak)} dan mudah diucapkan`).join('\n'));
  }

  if (mode === 'lengkap' || mode === 'tagline') {
    const tagline = buatTagline(topik, kata, nada, acak);
    bagian.push(`## Tagline\n\n` + tagline.map((t, i) => `${i + 1}. ${t}`).join('\n'));
  }

  if (mode === 'lengkap' || mode === 'konten') {
    const konten = buatKonten(topik, kata, acak);
    bagian.push(
      `## Ide Konten\n\n` +
        konten
          .map((c, i) => `${i + 1}. **${c.format}**\n   - Hook: ${c.hook}\n   - Isi: ${c.isi}`)
          .join('\n'),
    );
  }

  if (mode === 'lengkap' || mode === 'moodboard') {
    const hAwal = hashTeks(`${bersih}|palet`) % 360;
    const palet = [
      hslHex(hAwal, 0.62, 0.32),
      hslHex((hAwal + 24) % 360, 0.72, 0.52),
      hslHex((hAwal + 180) % 360, 0.42, 0.86),
      hslHex(hAwal, 0.2, 0.16),
      hslHex((hAwal + 60) % 360, 0.7, 0.68),
    ];
    const font = pilih(FONT_PASANGAN, acak);
    const suasana = [...new Set([pilih(SUASANA, acak), pilih(SUASANA, acak), pilih(SUASANA, acak)])];
    bagian.push(
      `## Moodboard\n\n` +
        `- **Palet warna:** ${palet.join(' · ')}\n` +
        `- **Tipografi:** ${font[0]} untuk judul, ${font[1]} untuk isi\n` +
        `- **Kata suasana:** ${suasana.join(', ')}\n` +
        `- **Arah visual:** ruang lapang, foto jujur tanpa filter berlebihan, aksen warna pada satu elemen utama`,
    );
  }

  bagian.push(
    `## Langkah Berikutnya\n\n` +
      `1. Pilih satu nama dan satu tagline yang paling mewakili ${k}.\n` +
      `2. Uji hook konten pertama ke 5–10 orang sebelum produksi besar.\n` +
      `3. Kunci palet dan tipografi, lalu buat 3 aset contoh untuk melihat konsistensinya.`,
  );

  const output = bagian.join('\n\n');
  return {
    output,
    note: `Ide kreatif mode ${CREATIVE_MODES.find((m) => m.id === mode)?.label ?? mode} siap. Sunting bebas di kolom hasil.`,
    papan: papanKonsepHtml(judul, output),
  };
}

export interface BarisBanding {
  teks: string;
  beda: boolean;
}

export interface HasilBanding {
  kiri: BarisBanding[];
  kanan: BarisBanding[];
  sama: number;
  hanyaKiri: number;
  hanyaKanan: number;
}

/** Bandingkan dua paket ide baris demi baris; baris yang tidak punya pasangan ditandai `beda`. */
export function bandingkanPaket(kiri: string, kanan: string): HasilBanding {
  const kLines = kiri.split(/\r?\n/);
  const rLines = kanan.split(/\r?\n/);
  const hitung = (arr: string[]) => {
    const m = new Map<string, number>();
    for (const l of arr) {
      const k = l.trim();
      if (!k) continue;
      m.set(k, (m.get(k) ?? 0) + 1);
    }
    return m;
  };
  const sisaKanan = hitung(rLines);
  const sisaKiri = hitung(kLines);
  let sama = 0;
  const kiriOut: BarisBanding[] = kLines.map((l) => {
    const k = l.trim();
    if (!k) return { teks: l, beda: false };
    const n = sisaKanan.get(k) ?? 0;
    if (n > 0) {
      sisaKanan.set(k, n - 1);
      sama++;
      return { teks: l, beda: false };
    }
    return { teks: l, beda: true };
  });
  const kananOut: BarisBanding[] = rLines.map((l) => {
    const k = l.trim();
    if (!k) return { teks: l, beda: false };
    const n = sisaKiri.get(k) ?? 0;
    if (n > 0) {
      sisaKiri.set(k, n - 1);
      return { teks: l, beda: false };
    }
    return { teks: l, beda: true };
  });
  return {
    kiri: kiriOut,
    kanan: kananOut,
    sama,
    hanyaKiri: kiriOut.filter((b) => b.beda).length,
    hanyaKanan: kananOut.filter((b) => b.beda).length,
  };
}

function escHtml(teks: string): string {
  return teks.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Ubah hasil Markdown menjadi papan konsep HTML satu halaman untuk dirender di bingkai. */
export function papanKonsepHtml(judul: string, markdown: string): string {
  const baris = markdown.split('\n');
  const keluar: string[] = [];
  let dalamDaftar = false;
  const tutupDaftar = () => {
    if (dalamDaftar) {
      keluar.push('</ul>');
      dalamDaftar = false;
    }
  };
  const beriWarna = (teks: string) =>
    escHtml(teks).replace(/(#[0-9A-Fa-f]{6})/g, '<span class="warna"><i style="background:$1"></i>$1</span>');
  for (const mentah of baris) {
    const t = mentah.trim();
    if (!t) {
      tutupDaftar();
      continue;
    }
    if (t.startsWith('## ')) {
      tutupDaftar();
      keluar.push(`<h2>${beriWarna(t.slice(3))}</h2>`);
    } else if (t.startsWith('# ')) {
      tutupDaftar();
      keluar.push(`<h1>${beriWarna(t.slice(2))}</h1>`);
    } else if (/^\d+\.\s+/.test(t) || /^[-*]\s+/.test(t)) {
      if (!dalamDaftar) {
        keluar.push('<ul>');
        dalamDaftar = true;
      }
      const isi = t.replace(/^\d+\.\s+/, '').replace(/^[-*]\s+/, '');
      keluar.push(`<li>${beriWarna(isi).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')}</li>`);
    } else {
      tutupDaftar();
      keluar.push(`<p>${beriWarna(t).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')}</p>`);
    }
  }
  tutupDaftar();
  return `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escHtml(judul)}</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 28px 22px; background: #f7f5fb; color: #1e1b2e; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; line-height: 1.6; }
  main { max-width: 820px; margin: 0 auto; background: #fff; border: 1px solid #e7e2f2; border-radius: 18px; padding: 28px 30px; box-shadow: 0 10px 30px rgba(60, 40, 120, 0.08); }
  h1 { margin: 0 0 8px; font-size: 24px; line-height: 1.25; color: #4c1d95; }
  h2 { margin: 22px 0 8px; font-size: 15px; text-transform: uppercase; letter-spacing: 0.08em; color: #7c3aed; }
  p { margin: 6px 0; font-size: 13.5px; }
  ul { margin: 6px 0; padding-left: 20px; }
  li { margin: 5px 0; font-size: 13.5px; }
  strong { color: #2e1065; }
  .warna { display: inline-flex; align-items: center; gap: 5px; font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 12px; }
  .warna i { display: inline-block; width: 12px; height: 12px; border-radius: 3px; border: 1px solid rgba(0,0,0,0.15); }
</style>
</head>
<body>
<main>
${keluar.join('\n')}
</main>
</body>
</html>`;
}
