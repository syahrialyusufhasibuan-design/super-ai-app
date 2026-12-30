/**
 * Pencarian global: cari teks di nama studio dan semua hasil tersimpan di perangkat
 * (hasil studio, Chat AI, catatan, laporan, aplikasi, surat, slide, dan lainnya).
 * Hanya membaca localStorage milik profil aktif; tidak mengirim data ke server.
 */
import { TAB_LABEL, type WorkspaceTab } from './router';
import { STUDIO_FOLDERS } from './studio-folders';
import { workspaceKey } from './profiles';

export interface HasilPencarianGlobal {
  id: string;
  jenis: 'studio' | 'hasil';
  judul: string;
  sumber: string;
  cuplikan: string;
  tab: WorkspaceTab;
}

interface StoreDef {
  label: string;
  tab: WorkspaceTab;
  /** true = setiap elemen array adalah satu hasil; false = seluruh isi kunci satu hasil. */
  perItem: boolean;
}

const STORE_DEFS: Record<string, StoreDef> = {
  'superai.studio-results.v1': { label: 'Hasil Studio', tab: 'artifacts', perItem: true },
  'superai.studio-inputs.v1': { label: 'Input Studio', tab: 'artifacts', perItem: true },
  'superai.chatai.convs.v1': { label: 'Chat AI', tab: 'chatai', perItem: true },
  'superai.conversations.v1': { label: 'Chat & Agen', tab: 'chat', perItem: true },
  'superai.apps.v1': { label: 'Studio Aplikasi', tab: 'app', perItem: true },
  'superai.gallery.v1': { label: 'Studio Gambar', tab: 'image', perItem: true },
  'superai.reports.v1': { label: 'DocForge (laporan)', tab: 'doc', perItem: true },
  'superai.songs.v1': { label: 'Music Lab', tab: 'music', perItem: true },
  'superai.reason.v1': { label: 'Reason Lab', tab: 'reason', perItem: true },
  'superai.designs.v1': { label: 'Studio Desain', tab: 'design', perItem: true },
  'superai.transcripts.v1': { label: 'Studio Suara (transkrip)', tab: 'voice', perItem: true },
  'superai.games.v1': { label: 'Studio Game', tab: 'game', perItem: true },
  'superai.coder.v1': { label: 'Qoder Agent', tab: 'coder', perItem: true },
  'superai.notes.v1': { label: 'Studio Catatan', tab: 'notes', perItem: true },
  'superai.surat.v1': { label: 'Studio Surat', tab: 'surat', perItem: false },
  'superai.surat.versions.v1': { label: 'Studio Surat (versi)', tab: 'surat', perItem: true },
  'superai.slide.v1': { label: 'Studio Slide', tab: 'slide', perItem: false },
  'superai.aicode.v1': { label: 'Studio Kode AI', tab: 'aicode', perItem: false },
  'superai.animation.v1': { label: 'Studio Animasi', tab: 'animation', perItem: false },
  'superai.film.v1': { label: 'Studio Film', tab: 'film', perItem: false },
  'superai.video-prompt.v1': { label: 'Studio Prompt Video', tab: 'promptvideo', perItem: false },
  'superai.karyawan.v1': { label: 'Karyawan AI', tab: 'karyawan', perItem: true },
  'superai.karyawan.custom.v1': { label: 'Karyawan AI (kustom)', tab: 'karyawan', perItem: true },
  'superai.sidechat.v1': { label: 'Side Chat', tab: 'chat', perItem: false },
  'superai.health-report.v1': { label: 'Periksa & Perbaiki', tab: 'health', perItem: false },
};

const SKIP_FIELD = /^(?:id|url|seed|logo|kopLogo|ttdLogo|src|base64|dataUrl|mime|providerId|mode|role)$/i;

function kumpulkanTeks(value: unknown, out: string[], depth = 0): void {
  if (depth > 6 || out.length > 400) return;
  if (typeof value === 'string') {
    if (!value || value.startsWith('data:') || value.length > 80_000) return;
    out.push(value);
    return;
  }
  if (typeof value !== 'object' || value === null) return;
  if (Array.isArray(value)) {
    for (const item of value) kumpulkanTeks(item, out, depth + 1);
    return;
  }
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (!SKIP_FIELD.test(key)) kumpulkanTeks(val, out, depth + 1);
  }
}

function judulItem(item: unknown, fallback: string): string {
  if (item && typeof item === 'object' && !Array.isArray(item)) {
    const obj = item as Record<string, unknown>;
    for (const key of ['title', 'judul', 'name', 'perihal', 'prompt']) {
      const v = obj[key];
      if (typeof v === 'string' && v.trim()) return v.trim().replace(/\s+/g, ' ').slice(0, 80);
    }
  }
  return fallback;
}

/** Buang tag HTML dan ringkas spasi supaya cuplikan mudah dibaca. */
function rapikan(teks: string): string {
  return teks.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function cuplikan(teks: string, q: string): string {
  const bersih = rapikan(teks);
  const pos = bersih.toLowerCase().indexOf(q);
  if (pos < 0) return bersih.slice(0, 140);
  const start = Math.max(0, pos - 50);
  const end = Math.min(bersih.length, pos + q.length + 100);
  return `${start > 0 ? '…' : ''}${bersih.slice(start, end)}${end < bersih.length ? '…' : ''}`;
}

/** Cari nama studio (label dan folder) yang cocok dengan kata kunci. */
export function cariStudioGlobal(q: string): HasilPencarianGlobal[] {
  const kata = q.trim().toLowerCase();
  if (!kata) return [];
  const folderOf = new Map<string, string>();
  for (const folder of STUDIO_FOLDERS) {
    for (const tab of folder.tabs) folderOf.set(tab, folder.label);
  }
  const out: HasilPencarianGlobal[] = [];
  for (const [id, label] of Object.entries(TAB_LABEL) as [WorkspaceTab, string][]) {
    const folder = folderOf.get(id) ?? 'Menu utama';
    const teks = `${label} ${folder}`.toLowerCase();
    if (!teks.includes(kata)) continue;
    out.push({
      id: `studio-${id}`,
      jenis: 'studio',
      judul: label,
      sumber: folder,
      cuplikan: `Buka ${label}`,
      tab: id,
    });
  }
  return out.slice(0, 20);
}

/** Cari teks di semua hasil studio yang tersimpan di perangkat untuk profil aktif. */
export function cariHasilGlobal(q: string): HasilPencarianGlobal[] {
  const kata = q.trim().toLowerCase();
  if (kata.length < 2 || typeof localStorage === 'undefined') return [];
  const out: HasilPencarianGlobal[] = [];

  for (const [baseKey, def] of Object.entries(STORE_DEFS)) {
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(workspaceKey(baseKey));
    } catch {
      continue;
    }
    if (!raw) continue;
    let data: unknown;
    try {
      data = JSON.parse(raw);
    } catch {
      data = raw;
    }
    const items = def.perItem && Array.isArray(data) ? data : [data];
    for (let i = 0; i < items.length; i++) {
      const item = items[i] as unknown;
      const teks: string[] = [];
      kumpulkanTeks(item, teks);
      let judul = judulItem(item, def.label);
      let tab = def.tab;
      if (baseKey === 'superai.studio-results.v1' || baseKey === 'superai.studio-inputs.v1') {
        const studio = item && typeof item === 'object' ? (item as { studio?: unknown }).studio : undefined;
        if (typeof studio === 'string') {
          const label = TAB_LABEL[studio as WorkspaceTab];
          if (label) {
            judul = `Hasil ${label}`;
            tab = studio as WorkspaceTab;
          } else {
            judul = `Hasil studio «${studio}»`;
          }
        }
      }
      const gabung = teks.join('\n');
      if (!gabung.toLowerCase().includes(kata)) continue;
      out.push({
        id: `hasil-${baseKey}-${i}`,
        jenis: 'hasil',
        judul,
        sumber: def.label,
        cuplikan: cuplikan(gabung, kata),
        tab,
      });
      if (out.length >= 40) return out;
    }
  }
  return out;
}

export interface PencarianGlobal {
  studio: HasilPencarianGlobal[];
  hasil: HasilPencarianGlobal[];
}

export function cariGlobal(q: string): PencarianGlobal {
  return { studio: cariStudioGlobal(q), hasil: cariHasilGlobal(q) };
}
