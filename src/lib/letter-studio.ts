import { workspaceKey } from './profiles';

export type LetterTemplateId = 'resmi' | 'permohonan' | 'undangan' | 'pemberitahuan' | 'sertifikat';
export type LetterTone = 'formal' | 'santai' | 'tegas';
export type LetterKopGaris = 'ganda' | 'tunggal' | 'none';

export interface LetterTemplate {
  id: LetterTemplateId;
  title: string;
  description: string;
  perihal: string;
  pembuka: string;
  isi: string;
  penutup: string;
}

export interface LetterDraft {
  v: 1;
  id: string;
  template: LetterTemplateId;
  tone: LetterTone;
  namaInstansi: string;
  alamatInstansi: string;
  kontakInstansi: string;
  kopAktif: boolean;
  kopGaris: LetterKopGaris;
  kopLogo: string;
  ttdLogo: string;
  nomor: string;
  lampiran: string;
  perihal: string;
  tanggal: string;
  penerima: string;
  jabatanPenerima: string;
  alamatPenerima: string;
  pembuka: string;
  isi: string;
  penutup: string;
  namaPengirim: string;
  jabatanPengirim: string;
  updatedAt: number;
}

export const LETTER_TEMPLATES: LetterTemplate[] = [
  {
    id: 'resmi',
    title: 'Surat Resmi / Nota Dinas',
    description: 'Untuk komunikasi resmi antarinstansi atau internal pemerintah.',
    perihal: 'Undangan Rapat Koordinasi',
    pembuka: 'Dengan hormat,',
    isi: 'Dalam rangka meningkatkan koordinasi dan kesepahaman pelaksanaan program, kami mengundang Bapak/Ibu untuk hadir pada rapat yang akan dilaksanakan.\n\nKegiatan direncanakan pada:\nHari/tanggal: [isi tanggal]\nWaktu: [isi waktu]\nTempat: [isi tempat]\nAgenda: [isi agenda]',
    penutup: 'Demikian surat ini dibuat untuk menjadi perhatian dan tindak lanjut sesuai kewenangan masing-masing. Atas perhatian dan kehadiran Bapak/Ibu, kami ucapkan terima kasih.',
  },
  {
    id: 'permohonan',
    title: 'Surat Permohonan',
    description: 'Meminta bantuan, izin, layanan, atau persetujuan dengan bahasa yang jelas.',
    perihal: 'Permohonan Bantuan Sarana Kegiatan',
    pembuka: 'Dengan hormat,',
    isi: 'Kami bermaksud mengajukan permohonan terkait [uraikan kebutuhan]. Permohonan ini disampaikan untuk mendukung [tujuan kegiatan] bagi [penerima manfaat].\n\nSebagai bahan pertimbangan, kami melengkapi surat ini dengan dokumen pendukung yang relevan.',
    penutup: 'Kami berharap permohonan ini dapat ditindaklanjuti sesuai ketentuan yang berlaku. Atas perkenan dan bantuan Bapak/Ibu, kami mengucapkan terima kasih.',
  },
  {
    id: 'undangan',
    title: 'Undangan Kegiatan',
    description: 'Undangan rapat, pelatihan, peringatan, atau acuan komunitas.',
    perihal: 'Undangan Mengikuti Pelatihan',
    pembuka: 'Dengan hormat,',
    isi: 'Kami mengundang Bapak/Ibu untuk mengikuti kegiatan [nama kegiatan] yang bertujuan untuk [tujuan singkat].\n\nKegiatan akan berlangsung pada [hari, tanggal, waktu] di [tempat]. Kehadiran dan partisipasi Bapak/Ibu sangat kami harapkan.',
    penutup: 'Terima kasih atas perhatian dan partisipasi Bapak/Ibu. Informasi lebih lanjut dapat diperoleh melalui [kontak penanggung jawab].',
  },
  {
    id: 'pemberitahuan',
    title: 'Surat Pemberitahuan',
    description: 'Menyampaikan perubahan jadwal, layanan, kebijakan, atau informasi penting.',
    perihal: 'Pemberitahuan Perubahan Jadwal Layanan',
    pembuka: 'Dengan hormat,',
    isi: 'Kami sampaikan pemberitahuan mengenai [informasi yang disampaikan]. Perubahan ini mulai berlaku pada [tanggal] dan bertujuan untuk [alasan atau manfaat].\n\nMohon informasi ini dibagikan kepada pihak-pihak yang memerlukan.',
    penutup: 'Mohon maaf apabila perubahan ini menimbulkan ketidaknyamanan. Hubungi [kontak] apabila diperlukan klarifikasi lebih lanjut.',
  },
  {
    id: 'sertifikat',
    title: 'Sertifikat / Apresiasi',
    description: 'Penghargaan sederhana untuk peserta, relawan, atau mitra kegiatan.',
    perihal: 'Sertifikat Apresiasi',
    pembuka: 'Diberikan kepada,',
    isi: 'Atas partisipasi dan kontribusi yang diberikan dalam kegiatan [nama kegiatan] pada [tanggal], sertifikat ini diberikan sebagai bentuk apresiasi.\n\nSemoga kontribusi tersebut menjadi motivasi untuk terus berkarya dan bermanfaat.',
    penutup: 'Terima kasih atas dedikasi dan kerja samanya.',
  },
];

const STORAGE_KEY = 'superai.surat.v1';
const esc = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
const text = (value: unknown, max: number, fallback = '') => typeof value === 'string' ? value.trim().slice(0, max) : fallback;
const paragraphs = (value: string) => value.split(/\n{2,}/).map((part) => `<p>${esc(part).replace(/\n/g, '<br>')}</p>`).join('');

export function letterTemplate(id: LetterTemplateId): LetterTemplate {
  return LETTER_TEMPLATES.find((item) => item.id === id) ?? LETTER_TEMPLATES[0];
}

export function defaultLetter(template: LetterTemplateId = 'resmi'): LetterDraft {
  const info = letterTemplate(template);
  const today = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
  return {
    v: 1,
    id: `surat-${Date.now().toString(36)}`,
    template,
    tone: 'formal',
    namaInstansi: 'Nama Instansi / Organisasi',
    alamatInstansi: 'Alamat instansi',
    kontakInstansi: 'Telepon · Surel · Website',
    kopAktif: true,
    kopGaris: 'ganda',
    kopLogo: '',
    ttdLogo: '',
    nomor: `001/INST/${new Date().getFullYear()}`,
    lampiran: '-',
    perihal: info.perihal,
    tanggal: today,
    penerima: 'Nama Penerima',
    jabatanPenerima: 'Jabatan / Instansi',
    alamatPenerima: 'Alamat penerima',
    pembuka: info.pembuka,
    isi: info.isi,
    penutup: info.penutup,
    namaPengirim: 'Nama Pengirim',
    jabatanPengirim: 'Jabatan Pengirim',
    updatedAt: Date.now(),
  };
}

const LOGO_MAX = 60_000;
const cleanLogo = (value: unknown): string => {
  if (typeof value !== 'string') return '';
  const logo = value.trim();
  if (logo.length > LOGO_MAX || !/^data:image\/(?:png|jpe?g);base64,[A-Za-z0-9+/=]+$/.test(logo)) return '';
  return logo;
};

export function cleanLetter(raw: unknown): { draft: LetterDraft | null; problems: string[] } {
  if (!raw || typeof raw !== 'object') return { draft: null, problems: ['Draf surat tidak valid.'] };
  const value = raw as Partial<LetterDraft>;
  const template = LETTER_TEMPLATES.some((item) => item.id === value.template) ? value.template as LetterTemplateId : 'resmi';
  const tone: LetterTone = value.tone === 'santai' || value.tone === 'tegas' ? value.tone : 'formal';
  const base = defaultLetter(template);
  const kopAktifRaw = (value as { kopAktif?: unknown }).kopAktif;
  return {
    draft: {
      ...base,
      id: text(value.id, 80, base.id),
      template,
      tone,
      namaInstansi: text(value.namaInstansi, 160, base.namaInstansi),
      alamatInstansi: text(value.alamatInstansi, 300, base.alamatInstansi),
      kontakInstansi: text(value.kontakInstansi, 220, ''),
      kopAktif: !(kopAktifRaw === false || kopAktifRaw === '0' || kopAktifRaw === 'false'),
      kopGaris: value.kopGaris === 'tunggal' || value.kopGaris === 'none' ? value.kopGaris : 'ganda',
      kopLogo: cleanLogo(value.kopLogo || (value as any).logo),
      ttdLogo: cleanLogo((value as any).ttdLogo || (value as any).signature || (value as any).tandaTangan || (value as any).ttd),
      nomor: text(value.nomor, 80, base.nomor),
      lampiran: text(value.lampiran, 80, base.lampiran),
      perihal: text(value.perihal, 180, base.perihal),
      tanggal: text(value.tanggal, 80, base.tanggal),
      penerima: text(value.penerima, 160, base.penerima),
      jabatanPenerima: text(value.jabatanPenerima, 160, base.jabatanPenerima),
      alamatPenerima: text(value.alamatPenerima, 300, base.alamatPenerima),
      pembuka: text(value.pembuka, 300, base.pembuka),
      isi: text(value.isi, 8000, base.isi),
      penutup: text(value.penutup, 3000, base.penutup),
      namaPengirim: text(value.namaPengirim, 160, base.namaPengirim),
      jabatanPengirim: text(value.jabatanPengirim, 160, base.jabatanPengirim),
      updatedAt: Number(value.updatedAt) || Date.now(),
    },
    problems: [],
  };
}

export function applyLetterTone(draft: LetterDraft, tone: LetterTone): LetterDraft {
  const base = letterTemplate(draft.template);
  const pembuka = tone === 'santai' ? 'Halo,' : tone === 'tegas' ? 'Kepada Yth. Bapak/Ibu,' : base.pembuka;
  const penutup = tone === 'santai'
    ? 'Terima kasih atas waktu dan perhatiannya. Semoga informasi ini bermanfaat.'
    : tone === 'tegas'
      ? 'Mohon tindak lanjut dan konfirmasi sesuai jadwal yang telah disepakati.'
      : base.penutup;
  return { ...draft, tone, pembuka, penutup, updatedAt: Date.now() };
}

const initialInstansi = (nama: string) => nama.split(/\s+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 4).toUpperCase();

function kopSuratHtml(draft: LetterDraft): string {
  if (!draft.kopAktif) return '';
  const logo = draft.kopLogo && /^data:image\//.test(draft.kopLogo);
  const mark = logo
    ? `<img class="logo" src="${esc(draft.kopLogo)}" alt="Logo ${esc(draft.namaInstansi)}">`
    : `<div class="mark">${esc(initialInstansi(draft.namaInstansi))}</div>`;
  const kontak = draft.kontakInstansi.trim() ? `<div class="alamat">${esc(draft.kontakInstansi)}</div>` : '';
  return `<header class="kop kop-${draft.kopGaris}">${mark}<div><h1>${esc(draft.namaInstansi)}</h1><div class="alamat">${esc(draft.alamatInstansi)}</div>${kontak}</div></header>`;
}

export function letterToHtml(draft: LetterDraft): string {
  const sig = draft.ttdLogo && /^data:image\/(?:png|jpe?g);base64,/.test(draft.ttdLogo)
    ? `<img class="ttd-img" src="${esc(draft.ttdLogo)}" alt="Tanda tangan ${esc(draft.namaPengirim)}">`
    : '<div class="spasi"></div>';
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(draft.perihal)}</title><style>*{box-sizing:border-box}body{margin:0;background:#e8edf3;color:#172033;font:14px/1.65 Georgia,serif}.page{width:210mm;min-height:297mm;margin:24px auto;padding:22mm 24mm;background:#fff;box-shadow:0 10px 40px #24344d22}.kop{display:flex;align-items:center;gap:18px;padding-bottom:14px}.kop-ganda{border-bottom:3px double #172033}.kop-tunggal{border-bottom:1px solid #172033}.kop-none{border-bottom:0}.logo{width:72px;height:72px;flex-shrink:0;object-fit:contain}.mark{display:flex;width:64px;height:64px;align-items:center;justify-content:center;border:2px solid #172033;border-radius:50%;font:700 11px/1.2 system-ui;text-align:center}.kop h1{font:700 20px/1.2 system-ui;margin:0;text-transform:uppercase;letter-spacing:.04em}.alamat{font:12px/1.5 system-ui;color:#4b5563}.meta{margin:22px 0 18px;font:13px/1.7 system-ui}.meta p{margin:0}.perihal{text-align:center;font:700 15px/1.4 system-ui;text-decoration:underline;margin:18px 0}.tujuan{margin:18px 0}.isi p{margin:0 0 12px;text-align:justify}.ttd{margin-top:34px;display:flex;justify-content:flex-end}.ttd>div{min-width:230px;text-align:left}.ttd .spasi{height:70px}.ttd .ttd-img{height:70px;max-width:200px;object-fit:contain;margin:6px 0}.ttd .nama{font-weight:bold;text-decoration:underline}.lampiran{font:12px/1.5 system-ui;color:#4b5563;margin-top:20px}@media(max-width:800px){body{background:#fff}.page{width:100%;min-height:0;margin:0;padding:24px 18px;box-shadow:none}}@media print{body{background:#fff}.page{margin:0;box-shadow:none;width:auto;min-height:0}}</style></head><body><main><article class="page" role="document" aria-label="Pratinjau surat">${kopSuratHtml(draft)}<section class="meta"><p>Nomor: ${esc(draft.nomor)}</p><p>Lampiran: ${esc(draft.lampiran)}</p><p>Perihal: ${esc(draft.perihal)}</p></section><section class="tujuan">Kepada Yth.<br><strong>${esc(draft.penerima)}</strong><br>${esc(draft.jabatanPenerima)}<br>${esc(draft.alamatPenerima).replace(/\n/g,'<br>')}</section><h2 class="perihal">${esc(draft.perihal)}</h2><section class="isi"><p>${esc(draft.pembuka)}</p>${paragraphs(draft.isi)}<p>${esc(draft.penutup)}</p></section><section class="ttd"><div><div>${esc(draft.tanggal)}</div><div>Pengirim,</div>${sig}<div class="nama">${esc(draft.namaPengirim)}</div><div>${esc(draft.jabatanPengirim)}</div></div></section><footer class="lampiran">Dibuat dengan SuperAI Studio · dapat disunting sebelum dicetak</footer></article></main></body></html>`;
}

export function letterToMarkdown(draft: LetterDraft): string {
  const kop = draft.kopAktif
    ? `# ${draft.namaInstansi}\n\n${draft.alamatInstansi}${draft.kontakInstansi ? `  \n${draft.kontakInstansi}` : ''}\n\n---\n\n`
    : '';
  return `${kop}Nomor: ${draft.nomor}  \nLampiran: ${draft.lampiran}  \nPerihal: ${draft.perihal}\n\nKepada Yth. **${draft.penerima}**  \n${draft.jabatanPenerima}  \n${draft.alamatPenerima}\n\n## ${draft.perihal}\n\n${draft.pembuka}\n\n${draft.isi}\n\n${draft.penutup}\n\n${draft.tanggal}\n\nPengirim,\n\n**${draft.namaPengirim}**  \n${draft.jabatanPengirim}\n`;
}

export function letterToDocxText(draft: LetterDraft): string {
  return letterToMarkdown(draft).replace(/^#+\s*/gm, '').replace(/\*\*/g, '').replace(/ {2}\n/g, '\n');
}

const localStore = (): Storage | null => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
};

export function loadLetter(): LetterDraft | null {
  const store = localStore();
  if (!store) return null;
  try {
    const raw = store.getItem(workspaceKey(STORAGE_KEY));
    return raw ? cleanLetter(JSON.parse(raw)).draft : null;
  } catch {
    return null;
  }
}

export interface LetterVersion {
  id: string;
  at: number;
  draft: LetterDraft;
}

const VERSIONS_KEY = 'superai.surat.versions.v1';
/** Batas jumlah versi yang disimpan; versi tertua dibuang lebih dulu. */
export const MAX_LETTER_VERSIONS = 30;
// Versi baru dibuat paling banyak sekali per interval; autosave 500 ms tetap menulis draf.
export const LETTER_VERSION_INTERVAL_MS = 2 * 60_000;
/** Batas ukuran total riwayat versi sebelum versi tertua dibuang. */
export const MAX_LETTER_VERSION_BYTES = 1_000_000;

export function listLetterVersions(): LetterVersion[] {
  const store = localStore();
  if (!store) return [];
  try {
    const raw = store.getItem(workspaceKey(VERSIONS_KEY));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    return parsed
      .filter((v) => v && typeof v.id === 'string' && !seen.has(v.id) && seen.add(v.id) && v.draft)
      .map((v) => ({ id: v.id, at: Number(v.at) || Date.now(), draft: cleanLetter(v.draft).draft }))
      .filter((v): v is LetterVersion => !!v.draft)
      .sort((a, b) => b.at - a.at)
      .slice(0, MAX_LETTER_VERSIONS);
  } catch {
    return [];
  }
}

const versionContent = (draft: LetterDraft) => JSON.stringify({ ...draft, updatedAt: 0 });

/**
 * Tulis daftar versi dengan aman: batasi jumlah dan ukuran total, lalu buang versi
 * tertua bila penyimpanan menolak (mis. kuota penuh). Tidak pernah melempar galat.
 * Mode `exact` tidak mengorbankan versi lama maupun isi gambar: bila tidak muat, batal tulis.
 */
function persistVersions(store: Storage, versions: LetterVersion[], opts?: { exact?: boolean }): LetterVersion[] {
  let list = versions.slice(0, MAX_LETTER_VERSIONS);
  const key = workspaceKey(VERSIONS_KEY);
  while (list.length > 0) {
    if (list.length > 1 && JSON.stringify(list).length > MAX_LETTER_VERSION_BYTES) {
      list = list.slice(0, -1);
      continue;
    }
    try {
      store.setItem(key, JSON.stringify(list));
      return list;
    } catch {
      if (list.length > 1) {
        list = list.slice(0, -1);
        continue;
      }
      if (opts?.exact) return [];
      // Satu versi pun tidak muat: simpan tanpa gambar agar riwayat tetap ada.
      const only = list[0];
      if (only.draft.kopLogo || only.draft.ttdLogo) {
        const lean: LetterVersion = { ...only, draft: { ...only.draft, kopLogo: '', ttdLogo: '' } };
        try {
          store.setItem(key, JSON.stringify([lean]));
          return [lean];
        } catch { /* lanjut */ }
      }
      return [];
    }
  }
  return [];
}

/**
 * Aturan kapan draf menjadi versi:
 * - Isi draf (tanpa updatedAt) harus berbeda dari semua versi yang ada; isi sama tidak diduplikasi.
 * - Versi otomatis dibuat paling cepat sekali per LETTER_VERSION_INTERVAL_MS (2 menit).
 * - `force` (tombol Simpan manual, cadangan sebelum pulihkan) melewati interval.
 * - Jumlah versi dibatasi MAX_LETTER_VERSIONS; versi tertua dibuang lebih dulu.
 * - `exact` membatalkan penyimpanan bila versi tidak muat utuh (tanpa membuang gambar/versi lama).
 */
export function saveLetterVersion(draft: LetterDraft, opts?: { force?: boolean; exact?: boolean }): LetterVersion | null {
  const store = localStore();
  if (!store) return null;
  try {
    const versions = listLetterVersions();
    const now = Date.now();
    const content = versionContent(draft);
    // Dedupe: isi yang sama dengan versi mana pun tidak perlu disimpan ulang.
    const same = versions.find((v) => versionContent(v.draft) === content);
    if (same) return same;
    const clean = cleanLetter({ ...draft, updatedAt: now }).draft ?? { ...draft, updatedAt: now };
    if (opts?.exact && versionContent(clean) !== content) return null;
    const last = versions[0];
    if (!opts?.force && last && now - last.at < LETTER_VERSION_INTERVAL_MS) {
      // Interval snapshot: dalam jendela waktu, jangan buat versi baru.
      // Draf terkini tetap disimpan di kunci draf oleh saveLetter.
      return last;
    }
    const entry: LetterVersion = {
      id: `v-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      at: now,
      draft: clean,
    };
    const saved = persistVersions(store, [entry, ...versions], { exact: opts?.exact });
    return saved.find((v) => v.id === entry.id) ?? null;
  } catch {
    return null;
  }
}

export function restoreLetterVersion(id: string): LetterDraft | null {
  const v = listLetterVersions().find((item) => item.id === id);
  return v ? { ...v.draft } : null;
}

/**
 * Pulihkan versi lama tanpa menimpa draf aktif secara permanen: draf aktif dicadangkan
 * utuh sebagai versi lebih dulu. Bila cadangan gagal (mis. penyimpanan penuh), pemulihan
 * dibatalkan dan draf aktif tidak diubah.
 */
export function restoreLetterVersionSafely(id: string, currentDraft: LetterDraft): { draft: LetterDraft | null; error?: string } {
  const restored = restoreLetterVersion(id);
  if (!restored) return { draft: null, error: 'Versi yang dipilih tidak ditemukan.' };
  const content = versionContent(currentDraft);
  const alreadySaved = listLetterVersions().some((v) => versionContent(v.draft) === content);
  if (!alreadySaved) {
    const backup = saveLetterVersion(currentDraft, { force: true, exact: true });
    if (!backup || versionContent(backup.draft) !== content) {
      return { draft: null, error: 'Draf aktif gagal dicadangkan utuh; pemulihan dibatalkan agar draf aktif tidak hilang.' };
    }
  }
  return { draft: { ...restored, updatedAt: Date.now() } };
}

/**
 * Pulihkan versi dengan aman: ambil salinan versi lebih dulu, simpan draf saat ini
 * sebagai versi, lalu kembalikan salinan versi untuk mengganti seluruh draf.
 */
export function applyLetterVersion(id: string, currentDraft?: LetterDraft): LetterDraft | null {
  if (currentDraft) return restoreLetterVersionSafely(id, currentDraft).draft;
  return restoreLetterVersion(id);
}

export function removeLetterVersion(id: string): LetterVersion[] {
  const store = localStore();
  if (!store) return [];
  try {
    return persistVersions(store, listLetterVersions().filter((item) => item.id !== id));
  } catch {
    return listLetterVersions();
  }
}

export function clearLetterVersions(): void {
  const store = localStore();
  if (!store) return;
  try { store.removeItem(workspaceKey(VERSIONS_KEY)); } catch { /* noop */ }
}

// Nama alternatif untuk API versi surat.
export const getLetterVersions = listLetterVersions;
export const addLetterVersion = saveLetterVersion;
export const loadLetterVersion = restoreLetterVersion;
export const deleteLetterVersion = removeLetterVersion;

export function saveLetter(draft: LetterDraft, opts?: { force?: boolean }): void {
  const store = localStore();
  if (!store) return;
  store.setItem(workspaceKey(STORAGE_KEY), JSON.stringify({ ...draft, updatedAt: Date.now() }));
  // Autosave dibatasi interval versi; opts.force dipakai tombol Simpan manual.
  try { saveLetterVersion(draft, opts); } catch { /* noop */ }
}
