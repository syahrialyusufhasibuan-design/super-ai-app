import type { WorkspaceTab } from './router';

/** Sepuluh folder tempat semua studio dikelompokkan di Sidebar dan katalog. */
export type StudioFolderId =
  | 'tulisan'
  | 'iklan'
  | 'website'
  | 'kode'
  | 'video'
  | 'gambar'
  | 'game'
  | 'data'
  | 'dokumen'
  | 'riset';

export interface StudioFolder {
  id: StudioFolderId;
  label: string;
  hint: string;
  /** Entri Sidebar utama; satu studio hanya punya satu folder utama. */
  tabs: WorkspaceTab[];
}

export const STUDIO_FOLDERS: StudioFolder[] = [
  { id: 'tulisan', label: 'Tulisan', hint: 'Teks, surat, catatan, terjemahan', tabs: ['translate', 'notes', 'copywriting', 'creative', 'surat', 'ringkas', 'chatai'] },
  { id: 'iklan', label: 'Iklan', hint: 'Kampanye, naskah iklan, pesan pelanggan', tabs: ['ads', 'metaads', 'whatsappadmin', 'headline'] },
  { id: 'website', label: 'Website', hint: 'Situs, aplikasi web, landing page', tabs: ['website', 'tiens', 'admin', 'app', 'apppro', 'bangunapp', 'landingpage', 'seo'] },
  { id: 'kode', label: 'Kode', hint: 'Agen kode dan editor kode', tabs: ['coder', 'aicode', 'json', 'vibecoding'] },
  {
    id: 'video',
    label: 'Video',
    hint: 'Video, film, animasi, audio',
    tabs: ['video', 'film', 'dramina', 'animation', 'animation3d', 'animation4d', 'promptvideo', 'klipper', 'videoeditor', 'voice', 'music', 'audiostudio', 'srt', 'dakwah', 'appsscript', 'videotrimmer'],
  },
  { id: 'gambar', label: 'Gambar', hint: 'Gambar, foto, desain', tabs: ['image', 'photo', 'jpgstudio', 'design', 'palet'] },
  { id: 'game', label: 'Game', hint: 'Game 3D, 2D, 4D', tabs: ['game', 'game2d', 'game4d', 'level'] },
  { id: 'data', label: 'Data', hint: 'Data lokal, database, spreadsheet', tabs: ['data', 'database', 'excelstudio', 'accessstudio', 'tabel'] },
  {
    id: 'dokumen',
    label: 'Dokumen',
    hint: 'Dokumen, slide, PDF, berkas',
    tabs: ['doc', 'slide', 'pdf', 'wordstudio', 'pptstudio', 'textstudio', 'files', 'fileeditor', 'arsipcdocx', 'arsipqoder', 'arsipgameku', 'arsiptekken', 'archivestudio', 'daftar'],
  },
  { id: 'riset', label: 'Riset', hint: 'Riset web dan penalaran', tabs: ['search', 'reason', 'sitasi'] },
];

/** Studio yang juga cocok di folder kedua. Sidebar tetap memakai satu entri utama. */
export const STUDIO_SECONDARY_FOLDER: Partial<Record<WorkspaceTab, StudioFolderId>> = {
  app: 'kode',
  design: 'dokumen',
  coder: 'riset',
};

/** Tautan silang yang tampil di folder kedua. */
export const STUDIO_CROSS_LINKS: Partial<Record<StudioFolderId, WorkspaceTab[]>> = {
  kode: ['app'],
  dokumen: ['design'],
  riset: ['coder'],
};

const FOLDER_BY_TAB = new Map<WorkspaceTab, StudioFolderId>();
for (const folder of STUDIO_FOLDERS) {
  for (const tab of folder.tabs) FOLDER_BY_TAB.set(tab, folder.id);
}

export function folderOfTab(tab: WorkspaceTab): StudioFolderId | null {
  return FOLDER_BY_TAB.get(tab) ?? null;
}

export function folderLabel(id: StudioFolderId): string {
  return STUDIO_FOLDERS.find((folder) => folder.id === id)?.label ?? id;
}

/** Mesin katalog memakai tab studionya; chat umum masuk folder Tulisan. */
const ENGINE_FOLDER = new Map<WorkspaceTab, StudioFolderId>();
for (const folder of STUDIO_FOLDERS) {
  for (const tab of folder.tabs) ENGINE_FOLDER.set(tab, folder.id);
}
ENGINE_FOLDER.set('chat', 'tulisan');

export function folderForEngine(engine: WorkspaceTab): StudioFolderId {
  return ENGINE_FOLDER.get(engine) ?? 'tulisan';
}

/** Mesin yang tampil saat folder katalog dipilih, termasuk tautan silang. */
export const ENGINES_BY_FOLDER: Record<StudioFolderId, WorkspaceTab[]> = (() => {
  const record = {} as Record<StudioFolderId, WorkspaceTab[]>;
  for (const folder of STUDIO_FOLDERS) record[folder.id] = [];
  for (const [engine, folder] of ENGINE_FOLDER) record[folder].push(engine);
  for (const [tab, folder] of Object.entries(STUDIO_SECONDARY_FOLDER) as [WorkspaceTab, StudioFolderId][]) {
    if (!record[folder].includes(tab)) record[folder].push(tab);
  }
  return record;
})();

export function enginesInFolder(id: StudioFolderId): WorkspaceTab[] {
  return ENGINES_BY_FOLDER[id] ?? [];
}
