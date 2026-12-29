/**
 * Cadangan lengkap perangkat — satu berkas JSON berversi berisi SEMUA data milik pengguna:
 * daftar profil, seluruh isi localStorage per profil (chat, pengaturan, kunci API, proyek
 * Studio Aplikasi, Qoder Agent, artefak, galeri, memori agen, dan pos karya lain), serta
 * workspace File & Folder di IndexedDB (entri teks dan biner/Blob dalam base64).
 *
 * Format berkas:
 *   { app: 'superai-studio', kind: 'full-backup', v: 1, exportedAt, source, profiles,
 *     activeProfileId, keys: Record<string,string>, workspaces: Record<profileId, BackupWorkspace> }
 *
 * Impor punya dua mode:
 * - merge   : membuat profil BARU untuk tiap profil di cadangan; data di perangkat ini tidak disentuh.
 * - replace : mengganti seluruh data `superai.*` di perangkat ini dengan isi cadangan (setelah konfirmasi);
 *             bila penulisan gagal, data lama dikembalikan.
 */
import { loadProfiles, type WorkspaceProfile } from './profiles';
import { loadAllFileWorkspaces, replaceFileWorkspaces, saveFileWorkspace, type StoredWorkspace } from './file-workspace-store';
import { sanitizeWorkspace, type FileWorkspace, type WorkspaceEntry } from './file-workspace';

export const FULL_BACKUP_KIND = 'full-backup';
export const FULL_BACKUP_VERSION = 1;

const PROFILES_KEY = 'superai.profiles.v1';
const ACTIVE_KEY = 'superai.active-profile.v1';
const GLOBAL_KEYS = new Set([PROFILES_KEY, ACTIVE_KEY]);

export interface BackupBlob {
  base64: string;
  type: string;
}

export interface BackupEntry {
  path: string;
  name: string;
  kind: 'file' | 'folder';
  mime: string;
  size: number;
  modifiedAt: number;
  content?: string;
  blob?: BackupBlob;
}

export interface BackupWorkspace {
  v: 1;
  name: string;
  entries: BackupEntry[];
  updatedAt: number;
}

export interface FullBackup {
  app: 'superai-studio';
  kind: typeof FULL_BACKUP_KIND;
  v: typeof FULL_BACKUP_VERSION;
  exportedAt: number;
  source: { profiles: number; keys: number; workspaces: number };
  profiles: WorkspaceProfile[];
  activeProfileId: string;
  keys: Record<string, string>;
  workspaces: Record<string, BackupWorkspace>;
}

export interface BackupImportSummary {
  mode: 'merge' | 'replace';
  profiles: WorkspaceProfile[];
  activeProfileId: string;
  keys: number;
  workspaces: number;
  firstProfileId?: string;
}

function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) out += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(out);
}

function base64ToBytes(b64: string): Uint8Array {
  const raw = atob(b64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function blobToBackup(blob: Blob): Promise<BackupBlob> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return { base64: bytesToBase64(bytes), type: blob.type || 'application/octet-stream' };
}

function blobFromBackup(blob: BackupBlob, fallbackType: string): Blob {
  return new Blob([base64ToBytes(blob.base64) as unknown as BlobPart], { type: blob.type || fallbackType || 'application/octet-stream' });
}

function allBackupStorageKeys(): string[] {
  const keys: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key && key.startsWith('superai.') && !GLOBAL_KEYS.has(key)) keys.push(key);
  }
  return keys.sort();
}

function rebuildWorkspace(raw: unknown): FileWorkspace | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Partial<BackupWorkspace>;
  if (!Array.isArray(data.entries)) return null;
  const entries: unknown[] = [];
  for (const item of data.entries) {
    if (!item || typeof item !== 'object') continue;
    const e = item as Partial<BackupEntry>;
    if (typeof e.path !== 'string' || (e.kind !== 'file' && e.kind !== 'folder')) continue;
    const base: Partial<WorkspaceEntry> = {
      path: e.path,
      kind: e.kind,
      mime: typeof e.mime === 'string' ? e.mime : '',
      size: Number(e.size) || 0,
      modifiedAt: Number(e.modifiedAt) || Date.now(),
    };
    if (e.kind === 'file') {
      if (typeof e.content === 'string') base.content = e.content;
      if (e.blob && typeof e.blob === 'object' && typeof e.blob.base64 === 'string') {
        try {
          base.blob = blobFromBackup({ base64: e.blob.base64, type: typeof e.blob.type === 'string' ? e.blob.type : '' }, base.mime || '');
        } catch {
          /* blob rusak dilewati; entri lain tetap dipulihkan */
        }
      }
    }
    entries.push(base);
  }
  return sanitizeWorkspace({ v: 1, name: data.name, entries, updatedAt: data.updatedAt });
}

/** Ambil seluruh data perangkat menjadi satu objek cadangan berversi. */
export async function exportFullBackup(): Promise<FullBackup> {
  if (typeof window === 'undefined') throw new Error('Ekspor hanya bisa dijalankan di browser.');
  const profiles = loadProfiles();
  const activeRaw = localStorage.getItem(ACTIVE_KEY) || profiles[0]?.id || 'utama';
  const activeProfileId = profiles.some((p) => p.id === activeRaw) ? activeRaw : profiles[0]?.id || 'utama';

  const keys: Record<string, string> = {};
  for (const key of allBackupStorageKeys()) {
    const value = localStorage.getItem(key);
    if (value != null) keys[key] = value;
  }

  let stored: StoredWorkspace[] = [];
  try {
    stored = await loadAllFileWorkspaces();
  } catch {
    /* IndexedDB tidak tersedia — cadangan tetap berisi localStorage */
  }
  const workspaces: Record<string, BackupWorkspace> = {};
  for (const { profileId, workspace } of stored) {
    const clean = sanitizeWorkspace(workspace);
    if (!clean) continue;
    const entries: BackupEntry[] = [];
    for (const e of clean.entries) {
      const out: BackupEntry = { path: e.path, name: e.name, kind: e.kind, mime: e.mime, size: e.size, modifiedAt: e.modifiedAt };
      if (typeof e.content === 'string') out.content = e.content;
      if (e.blob instanceof Blob) out.blob = await blobToBackup(e.blob);
      entries.push(out);
    }
    workspaces[profileId] = { v: 1, name: clean.name, entries, updatedAt: clean.updatedAt };
  }

  return {
    app: 'superai-studio',
    kind: FULL_BACKUP_KIND,
    v: FULL_BACKUP_VERSION,
    exportedAt: Date.now(),
    source: { profiles: profiles.length, keys: Object.keys(keys).length, workspaces: Object.keys(workspaces).length },
    profiles,
    activeProfileId,
    keys,
    workspaces,
  };
}

/** Baca dan validasi berkas cadangan lengkap. Melempar pesan yang jelas untuk berkas/versi salah. */
export function parseFullBackup(text: string): FullBackup {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Berkas bukan JSON yang valid.');
  }
  const obj = data && typeof data === 'object' && !Array.isArray(data) ? (data as Record<string, unknown>) : null;
  if (!obj) throw new Error('Berkas bukan cadangan lengkap SuperAI Studio.');
  if (obj.app !== 'superai-studio') throw new Error('Berkas bukan cadangan SuperAI Studio.');
  if (obj.kind === 'profile-export') {
    throw new Error('Ini cadangan satu profil. Pakai tombol "Impor profil" di bagian Cadangan profil, bukan cadangan lengkap.');
  }
  if (obj.kind !== FULL_BACKUP_KIND) throw new Error('Berkas bukan cadangan lengkap SuperAI Studio.');
  const version = obj.v;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) throw new Error('Versi cadangan tidak dikenali.');
  if (version > FULL_BACKUP_VERSION) {
    throw new Error(`Cadangan versi ${version} dibuat oleh aplikasi yang lebih baru. Versi ini hanya mendukung cadangan versi ${FULL_BACKUP_VERSION}; perbarui aplikasi dulu.`);
  }
  if (version !== 1) throw new Error(`Versi cadangan ${version} tidak didukung.`);

  const rawProfiles = Array.isArray(obj.profiles) ? obj.profiles : [];
  const ids = new Set<string>();
  const profiles: WorkspaceProfile[] = [];
  for (const item of rawProfiles) {
    if (!item || typeof item !== 'object') continue;
    const p = item as Record<string, unknown>;
    const id = typeof p.id === 'string' ? p.id.replace(/[^a-zA-Z0-9-]/g, '').slice(0, 40) : '';
    if (!id || ids.has(id)) continue;
    ids.add(id);
    profiles.push({
      id,
      name: typeof p.name === 'string' && p.name.trim() ? p.name.trim().slice(0, 40) : 'Profil',
      createdAt: Number(p.createdAt) || Date.now(),
      updatedAt: Number(p.updatedAt) || Date.now(),
    });
  }
  if (!profiles.length) throw new Error('Cadangan tidak berisi profil.');

  const rawActive = typeof obj.activeProfileId === 'string' ? obj.activeProfileId : '';
  const activeProfileId = ids.has(rawActive) ? rawActive : profiles[0].id;

  const rawKeys = obj.keys && typeof obj.keys === 'object' && !Array.isArray(obj.keys) ? (obj.keys as Record<string, unknown>) : {};
  const keys: Record<string, string> = {};
  let skippedKeys = 0;
  for (const [key, value] of Object.entries(rawKeys)) {
    if (typeof value !== 'string' || !key.startsWith('superai.') || GLOBAL_KEYS.has(key) || key.length > 200) {
      skippedKeys++;
      continue;
    }
    const at = key.lastIndexOf('@');
    if (at >= 0 && !ids.has(key.slice(at + 1))) {
      skippedKeys++;
      continue;
    }
    keys[key] = value;
  }

  const rawWorkspaces = obj.workspaces && typeof obj.workspaces === 'object' && !Array.isArray(obj.workspaces) ? (obj.workspaces as Record<string, unknown>) : {};
  const workspaces: Record<string, BackupWorkspace> = {};
  for (const [profileId, rawWs] of Object.entries(rawWorkspaces)) {
    if (!ids.has(profileId)) continue;
    if (!rawWs || typeof rawWs !== 'object' || Array.isArray(rawWs)) continue;
    const raw = rawWs as Partial<BackupWorkspace>;
    if (!Array.isArray(raw.entries)) continue;
    const entries: BackupEntry[] = [];
    for (const item of raw.entries) {
      if (!item || typeof item !== 'object') continue;
      const e = item as Partial<BackupEntry>;
      if (typeof e.path !== 'string' || (e.kind !== 'file' && e.kind !== 'folder')) continue;
      const out: BackupEntry = {
        path: e.path,
        name: typeof e.name === 'string' && e.name.trim() ? e.name.trim() : e.path.split('/').pop() || e.path,
        kind: e.kind,
        mime: typeof e.mime === 'string' ? e.mime : '',
        size: Number(e.size) || 0,
        modifiedAt: Number(e.modifiedAt) || Date.now(),
      };
      if (e.kind === 'file' && typeof e.content === 'string') out.content = e.content;
      if (e.kind === 'file' && e.blob && typeof e.blob === 'object' && typeof e.blob.base64 === 'string') {
        out.blob = { base64: e.blob.base64, type: typeof e.blob.type === 'string' ? e.blob.type : out.mime || 'application/octet-stream' };
      }
      entries.push(out);
    }
    workspaces[profileId] = {
      v: 1,
      name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 80) : 'Workspace Saya',
      updatedAt: Number(raw.updatedAt) || Date.now(),
      entries,
    };
  }

  return {
    app: 'superai-studio',
    kind: FULL_BACKUP_KIND,
    v: 1,
    exportedAt: Number(obj.exportedAt) || Date.now(),
    source: {
      profiles: profiles.length,
      keys: Object.keys(keys).length,
      workspaces: Object.keys(workspaces).length,
    },
    profiles,
    activeProfileId,
    keys,
    workspaces,
  };
}

function backupFromWorkspaces(workspaces: Record<string, BackupWorkspace>): StoredWorkspace[] {
  return Object.entries(workspaces).map(([profileId, raw]) => ({
    profileId,
    workspace: rebuildWorkspace(raw) ?? { v: 1, name: raw.name || 'Workspace Saya', entries: [], updatedAt: raw.updatedAt || Date.now() },
  }));
}

export function fullBackupFileName(now = new Date()): string {
  const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return `superai-cadangan-penuh-${stamp}.json`;
}

function newProfileId(taken: Set<string>): string {
  let id = '';
  do {
    id = `p-${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`;
  } while (taken.has(id));
  return id;
}

/**
 * Pulihkan cadangan lengkap.
 * - `merge`   : tambah profil baru (ID baru, nama bentrok diberi akhiran " (impor)"); data lama utuh.
 * - `replace` : ganti seluruh data `superai.*` + IndexedDB dengan isi cadangan; gagal tulis → data lama dikembalikan.
 */
export async function importFullBackup(data: FullBackup, mode: 'merge' | 'replace'): Promise<BackupImportSummary> {
  if (typeof window === 'undefined') throw new Error('Impor hanya bisa dijalankan di browser.');

  if (mode === 'replace') {
    const snapshotKeys: Record<string, string> = {};
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith('superai.')) {
        const value = localStorage.getItem(key);
        if (value != null) snapshotKeys[key] = value;
      }
    }
    let snapshotWs: StoredWorkspace[] = [];
    try {
      snapshotWs = await loadAllFileWorkspaces();
    } catch {
      /* tanpa IndexedDB: hanya localStorage yang bisa dipulihkan */
    }
    try {
      for (const key of Object.keys(snapshotKeys)) localStorage.removeItem(key);
      localStorage.setItem(PROFILES_KEY, JSON.stringify(data.profiles));
      localStorage.setItem(ACTIVE_KEY, data.activeProfileId);
      for (const [key, value] of Object.entries(data.keys)) localStorage.setItem(key, value);
    } catch (e) {
      try {
        for (const key of Object.keys(data.keys)) localStorage.removeItem(key);
        for (const [key, value] of Object.entries(snapshotKeys)) localStorage.setItem(key, value);
      } catch {
        /* pemulihan sebisanya */
      }
      const sebab = e instanceof Error ? e.name : 'penyimpanan penuh';
      throw new Error(`Gagal memulihkan cadangan (${sebab}); data lama diusahakan tetap utuh.`);
    }
    try {
      const items: StoredWorkspace[] = Object.entries(data.workspaces).map(([profileId, raw]) => ({
        profileId,
        workspace: rebuildWorkspace(raw) ?? { v: 1, name: raw.name || 'Workspace Saya', entries: [], updatedAt: raw.updatedAt || Date.now() },
      }));
      await replaceFileWorkspaces(items, true);
    } catch (e) {
      try {
        await replaceFileWorkspaces(snapshotWs, true);
      } catch {
        /* pemulihan sebisanya */
      }
      throw new Error(`Gagal memulihkan workspace berkas: ${e instanceof Error ? e.message : 'IndexedDB error'}. Data localStorage sudah diganti; muat ulang lalu impor ulang bila perlu.`);
    }
    return {
      mode: 'replace',
      profiles: data.profiles,
      activeProfileId: data.activeProfileId,
      keys: Object.keys(data.keys).length,
      workspaces: Object.keys(data.workspaces).length,
    };
  }

  // Mode gabung: buat profil baru, jangan sentuh data yang sudah ada.
  const existing = loadProfiles();
  const takenIds = new Set(existing.map((p) => p.id));
  const takenNames = new Set(existing.map((p) => p.name.toLowerCase()));
  const idMap = new Map<string, string>();
  const added: WorkspaceProfile[] = [];
  const now = Date.now();
  for (const p of data.profiles) {
    const id = newProfileId(takenIds);
    takenIds.add(id);
    idMap.set(p.id, id);
    let name = p.name || 'Profil';
    if (takenNames.has(name.toLowerCase())) {
      const suffix = ' (impor)';
      name = `${name.slice(0, 40 - suffix.length).trimEnd()}${suffix}`;
    }
    takenNames.add(name.toLowerCase());
    added.push({ id, name, createdAt: Number(p.createdAt) || now, updatedAt: now });
  }

  const writtenKeys: string[] = [];
  try {
    for (const [key, value] of Object.entries(data.keys)) {
      const at = key.lastIndexOf('@');
      const oldOwner = at >= 0 ? key.slice(at + 1) : 'utama';
      const base = at >= 0 ? key.slice(0, at) : key;
      const newId = idMap.get(oldOwner);
      if (!newId) continue;
      const target = `${base}@${newId}`;
      localStorage.setItem(target, value);
      writtenKeys.push(target);
    }
    localStorage.setItem(PROFILES_KEY, JSON.stringify([...existing, ...added]));
  } catch (e) {
    for (const key of writtenKeys) {
      try {
        localStorage.removeItem(key);
      } catch {
        /* abaikan */
      }
    }
    const sebab = e instanceof Error ? e.name : 'penyimpanan penuh';
    throw new Error(`Gagal menyimpan cadangan (${sebab}). Tidak ada profil baru yang tertinggal.`);
  }

  let wsCount = 0;
  const restoredWs: StoredWorkspace[] = backupFromWorkspaces(data.workspaces).map((item) => ({
    profileId: idMap.get(item.profileId) || item.profileId,
    workspace: item.workspace,
  }));
  for (const item of restoredWs) {
    if (!added.some((p) => p.id === item.profileId)) continue;
    try {
      await saveFileWorkspace(item.profileId, item.workspace);
      wsCount++;
    } catch {
      /* satu workspace gagal tidak membatalkan profil lain */
    }
  }

  return {
    mode: 'merge',
    profiles: added,
    activeProfileId: added[0]?.id || existing[0]?.id || 'utama',
    keys: writtenKeys.length,
    workspaces: wsCount,
    firstProfileId: added[0]?.id,
  };
}
