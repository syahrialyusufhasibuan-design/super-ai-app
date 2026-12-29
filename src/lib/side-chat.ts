import { workspaceKey } from './profiles';
import { TAB_LABEL, type WorkspaceTab } from './router';
import { loadStudioInputs, loadStudioResult } from './studio-save';
import { loadLetter, type LetterDraft } from './letter-studio';
import { loadNotes, type Note } from './note-studio';
import { liveStudioContext } from './studio-context';
import { SLIDE_LAYOUTS, loadSlides, type SlideProject } from './slide-studio';
import type { Attachment, UIMessage } from './types';

const KEY = 'superai.sidechat.v1';
const OPEN_PREF = 'superai.sidechat-open';
const CONTEXT_PREF = 'superai.sidechat-context';
const MAX_MESSAGES = 60;

/**
 * Lampiran di riwayat cukup nama dan tipenya untuk menampilkan chip. Isi berkas
 * (teks atau dataUrl gambar) tidak disimpan agar localStorage tidak cepat penuh.
 */
function ringkasLampiran(list: unknown): Attachment[] | undefined {
  if (!Array.isArray(list)) return undefined;
  const out: Attachment[] = [];
  for (const item of list) {
    if (!item || typeof item.name !== 'string' || !item.name.trim()) continue;
    out.push({
      name: item.name.slice(0, 300),
      mime: typeof item.mime === 'string' ? item.mime : '',
      dataUrl: '',
    });
  }
  return out.length ? out : undefined;
}

/** Side chat disimpan terpisah dari riwayat chat utama agar tidak tercampur. */
export function loadSideChat(): UIMessage[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(workspaceKey(KEY));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((m) => m && typeof m.content === 'string' && (m.role === 'user' || m.role === 'assistant'))
      .map((m) => ({
        id: String(m.id ?? Math.random().toString(36).slice(2)),
        role: m.role,
        content: m.content,
        mode: 'chat' as const,
        ts: Number(m.ts) || Date.now(),
        provider: typeof m.provider === 'string' ? m.provider : undefined,
        attachments: ringkasLampiran(m.attachments),
      }))
      .slice(-MAX_MESSAGES);
  } catch {
    return [];
  }
}

export function saveSideChat(messages: UIMessage[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    // Isi lampiran bisa besar; riwayat tersimpan hanya metadata lampiran agar chip tetap tampil.
    const ringan = messages.slice(-MAX_MESSAGES).map((m) => ({
      id: m.id,
      role: m.role,
      content: m.content,
      mode: m.mode,
      ts: m.ts,
      provider: m.provider,
      attachments: ringkasLampiran(m.attachments),
    }));
    localStorage.setItem(workspaceKey(KEY), JSON.stringify(ringan));
  } catch {
    /* Side chat tetap hidup di memori bila penyimpanan diblokir. */
  }
}

export function clearSideChat(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(workspaceKey(KEY));
  } catch {
    /* abaikan */
  }
}

/** Panel side chat terbuka atau tertutup di perangkat ini; bawaan tertutup. */
export function loadSideChatOpenPref(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(OPEN_PREF) === '1';
  } catch {
    return false;
  }
}
export function saveSideChatOpenPref(open: boolean): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(OPEN_PREF, open ? '1' : '0');
  } catch {
    /* abaikan */
  }
}

/** Konteks studio dilampirkan ke side chat; bawaan menyala. */
export function loadSideChatContextPref(): boolean {
  try {
    return typeof localStorage === 'undefined' || localStorage.getItem(CONTEXT_PREF) !== '0';
  } catch {
    return true;
  }
}
export function saveSideChatContextPref(on: boolean): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(CONTEXT_PREF, on ? '1' : '0');
  } catch {
    /* abaikan */
  }
}

/** Tab yang tidak punya draf kerja, jadi tidak perlu konteks studio. */
const TAB_TANPA_KONTEKS = new Set(['home', 'catalog', 'settings', 'health', 'artifacts']);

/** Batas server untuk konteks studio yang dikirim ke side chat. */
export const BATAS_KONTEKS_SERVER = 6000;

const potong = (value: unknown, max: number) => {
  const text = String(value ?? '').trim();
  return text.length > max ? `${text.slice(0, max)}…` : text;
};

/** Ringkasan satu baris isi konteks studio untuk pratinjau di panel side chat. */
export function ringkasKonteks(teks: string, max = 200): string {
  const baris = String(teks ?? '').split('\n').map((line) => line.trim()).filter(Boolean);
  // Baris pertama hanya pembungkus; isi konteks dimulai dari baris berikutnya.
  const isi = baris.length > 1 ? baris.slice(1).join(' · ') : baris[0] ?? '';
  return potong(isi, max);
}

export interface KonteksTerkirim {
  /** Payload persis yang dikirim ke model; panjangnya tidak pernah melebihi batas server. */
  teks: string;
  /** Benar hanya bila teks mentah lebih panjang sehingga payload dipotong ke batas. */
  terpotong: boolean;
}

/**
 * Konteks untuk tab aktif beserta penanda terpotong: draf langsung dari studio terdaftar,
 * atau simpanan di perangkat. Satu sumber untuk pratinjau, indikator anggaran, dan pengiriman.
 */
export function konteksTerkirim(tab: string): KonteksTerkirim {
  const mentah = liveStudioContext(tab) || studioContextRaw(tab);
  return {
    teks: mentah ? potongTotal(mentah, BATAS_KONTEKS_SERVER) : '',
    terpotong: mentah.length > BATAS_KONTEKS_SERVER,
  };
}

/** Konteks untuk tab aktif: draf langsung dari studio terdaftar, atau simpanan di perangkat. */
export function studioContextUntukTab(tab: string): string {
  return konteksTerkirim(tab).teks;
}

export interface StudioContextOptions {
  draft?: LetterDraft;
  note?: Pick<Note, 'title' | 'content'>;
  slides?: SlideProject;
  /** Isian langsung dari komponen studio; menggantikan simpanan di perangkat. */
  inputs?: Record<string, string>;
  /** Hasil langsung dari komponen studio; menggantikan simpanan di perangkat. */
  result?: string;
}

/**
 * Konteks studio lengkap tanpa potongan total batas server. Dipakai penyedia konteks
 * langsung (useStudioContext) agar SideChat membaca draf aktif, dan menjadi sumber
 * konteksTerkirim untuk pratinjau, indikator, peringatan terpotong, serta payload yang dikirim.
 * Tidak pernah melempar galat.
 */
export function studioContextRaw(tab: string, opts?: StudioContextOptions): string {
  try {
    if (!tab || TAB_TANPA_KONTEKS.has(tab)) return '';
    const label = TAB_LABEL[tab as WorkspaceTab] ?? tab;
    const lines: string[] = [`Studio aktif: ${label}`];

    if (tab === 'surat') {
      // Draf langsung dari komponen dipakai lebih dulu; simpanan hanya cadangan.
      const draft = opts?.draft ?? loadLetter();
      if (draft) {
        lines.push('Draf surat saat ini:');
        const fields: [string, string, number][] = [
          ['Nama instansi', draft.namaInstansi, 1500],
          ['Alamat instansi', draft.alamatInstansi, 1500],
          ['Kontak', draft.kontakInstansi, 1500],
          ['Nomor surat', draft.nomor, 1500],
          ['Lampiran', draft.lampiran, 1500],
          ['Perihal', draft.perihal, 1500],
          ['Tanggal', draft.tanggal, 1500],
          ['Penerima', draft.penerima, 1500],
          ['Jabatan penerima', draft.jabatanPenerima, 1500],
          ['Alamat penerima', draft.alamatPenerima, 1500],
          ['Pembuka', draft.pembuka, 1500],
          ['Isi surat', draft.isi, 3000],
          ['Penutup', draft.penutup, 1200],
          ['Nama pengirim', draft.namaPengirim, 1500],
          ['Jabatan pengirim', draft.jabatanPengirim, 1500],
        ];
        for (const [name, value, max] of fields) {
          if (value && value.trim()) lines.push(`${name}: ${potong(value, max)}`);
        }
        lines.push(`Kop surat: ${draft.kopAktif ? 'tampil' : 'tidak tampil'}`);
      }
    }

    if (tab === 'notes') {
      // Draf catatan aktif dari komponen dipakai lebih dulu; simpanan hanya cadangan.
      const note = opts?.note ?? loadNotes()[0];
      const judul = potong(note?.title, 200);
      const isi = potong(note?.content, 2500);
      if (judul || isi) {
        lines.push('Draf catatan saat ini:');
        if (judul) lines.push(`Judul catatan: ${judul}`);
        if (isi) lines.push('Isi catatan:', isi);
      }
    }

    if (tab === 'slide') {
      // Draf presentasi dari komponen dipakai lebih dulu; simpanan hanya cadangan.
      const project = opts?.slides ?? loadSlides();
      if (project) {
        lines.push('Draf presentasi saat ini:');
        if (project.title?.trim()) lines.push(`Judul presentasi: ${potong(project.title, 200)}`);
        if (project.subtitle?.trim()) lines.push(`Subjudul: ${potong(project.subtitle, 300)}`);
        lines.push(`Jumlah slide: ${project.slides.length}`);
        project.slides.forEach((slide, index) => {
          const layout = SLIDE_LAYOUTS.find((item) => item.id === slide.layout)?.title ?? slide.layout;
          lines.push(`Slide ${index + 1} (${layout}): ${potong(slide.title, 160)}`);
          if (slide.bullets?.length) lines.push(`  Poin: ${potong(slide.bullets.join('; '), 400)}`);
          if (slide.bulletsRight?.length) lines.push(`  Kolom kanan: ${potong(slide.bulletsRight.join('; '), 400)}`);
          if (slide.kpis?.length) lines.push(`  Angka: ${potong(slide.kpis.map((item) => `${item.label}: ${item.value}`).join('; '), 300)}`);
          if (slide.chart?.series?.length) lines.push(`  Grafik: ${potong(slide.chart.series.map((series) => `${series.name}: ${series.values.join(', ')}`).join('; '), 300)}`);
          if (slide.notes?.trim()) lines.push(`  Catatan penyaji: ${potong(slide.notes, 300)}`);
        });
      }
    }

    const inputs = opts?.inputs ?? loadStudioInputs(tab);
    const entries = Object.entries(inputs).filter(([, value]) => typeof value === 'string' && value.trim());
    if (entries.length) {
      lines.push('Isian studio saat ini:');
      for (const [name, value] of entries) lines.push(`${name}: ${potong(value, 1200)}`);
    }

    const result = opts?.result ?? loadStudioResult(tab);
    if (result && result.trim()) {
      lines.push('Hasil terakhir di studio ini:');
      lines.push(potong(result, 2000));
    }

    if (lines.length === 1) {
      lines.push('Belum ada draf atau isian tersimpan di studio ini.');
    }
    return `Konteks studio aktif pengguna (pakai bila relevan dengan pertanyaan; jangan mengubah data):\n${lines.join('\n')}`;
  } catch {
    return '';
  }
}

const potongTotal = (text: string, max: number) => (text.length > max ? `${text.slice(0, Math.max(0, max - 1))}…` : text);

/**
 * Konteks studio yang dikirim ke side chat. Panjang total hasilnya tidak pernah melebihi
 * BATAS_KONTEKS_SERVER; bila teks mentah lebih panjang, dipotong tepat pada batas dengan elipsis.
 * Tidak pernah melempar galat.
 */
export function studioContext(tab: string, opts?: StudioContextOptions): string {
  const raw = studioContextRaw(tab, opts);
  return raw ? potongTotal(raw, BATAS_KONTEKS_SERVER) : '';
}
