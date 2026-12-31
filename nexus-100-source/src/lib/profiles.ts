export interface WorkspaceProfile {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
}

const K_PROFILES = 'superai.profiles.v1';
const K_ACTIVE = 'superai.active-profile.v1';
export const DEFAULT_PROFILE_ID = 'utama';
const GLOBAL_KEYS = new Set([K_PROFILES, K_ACTIVE]);

const defaultProfile = (): WorkspaceProfile => ({
  id: DEFAULT_PROFILE_ID,
  name: 'Utama',
  createdAt: Date.now(),
  updatedAt: Date.now(),
});

export function loadProfiles(): WorkspaceProfile[] {
  if (typeof window === 'undefined') return [defaultProfile()];
  try {
    const raw = localStorage.getItem(K_PROFILES);
    const list = raw ? JSON.parse(raw) : null;
    if (!Array.isArray(list)) {
      const first = defaultProfile();
      localStorage.setItem(K_PROFILES, JSON.stringify([first]));
      return [first];
    }
    const clean = list
      .filter((p) => p && typeof p.id === 'string' && typeof p.name === 'string')
      .map((p) => ({
        id: p.id === DEFAULT_PROFILE_ID ? DEFAULT_PROFILE_ID : p.id.replace(/[^a-z0-9-]/g, '').slice(0, 32),
        name: p.name.trim().slice(0, 40) || 'Profil',
        createdAt: Number(p.createdAt) || Date.now(),
        updatedAt: Number(p.updatedAt) || Date.now(),
      }))
      .filter((p) => p.id);
    if (!clean.some((p) => p.id === DEFAULT_PROFILE_ID)) clean.unshift(defaultProfile());
    return clean;
  } catch {
    return [defaultProfile()];
  }
}

export function saveProfiles(list: WorkspaceProfile[]): boolean {
  if (typeof window === 'undefined') return false;
  try {
    localStorage.setItem(K_PROFILES, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

export function activeProfileId(): string {
  if (typeof window === 'undefined') return DEFAULT_PROFILE_ID;
  const id = localStorage.getItem(K_ACTIVE) || DEFAULT_PROFILE_ID;
  return loadProfiles().some((p) => p.id === id) ? id : DEFAULT_PROFILE_ID;
}

export function setActiveProfile(id: string): WorkspaceProfile {
  const profiles = loadProfiles();
  const profile = profiles.find((p) => p.id === id) ?? profiles[0];
  localStorage.setItem(K_ACTIVE, profile.id);
  window.dispatchEvent(new Event('superai:profile'));
  return profile;
}

export function createProfile(name: string, copySettingsFrom?: unknown): WorkspaceProfile {
  const profiles = loadProfiles();
  const now = Date.now();
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 20) || 'profil';
  let id = `p-${slug}-${Math.random().toString(36).slice(2, 6)}`;
  while (profiles.some((p) => p.id === id)) id += Math.random().toString(36).slice(2, 3);
  const profile: WorkspaceProfile = { id, name: name.trim().slice(0, 40) || 'Profil baru', createdAt: now, updatedAt: now };
  saveProfiles([...profiles, profile]);
  if (copySettingsFrom) {
    try {
      // Salinan profil tidak boleh membawa kunci API plaintext; brankas terenkripsi per profil.
      const copy: Record<string, unknown> = { ...(copySettingsFrom as Record<string, unknown>) };
      for (const key of ['openrouterKey', 'geminiKey', 'groqKey', 'customKey', 'anthropicKey', 'pixazoApiKey', 'netlifyToken']) copy[key] = '';
      localStorage.setItem(workspaceKey('superai.settings.v1', profile.id), JSON.stringify(copy));
    } catch {
      /* profil tetap dibuat walau salinan pengaturan tidak muat */
    }
  }
  return profile;
}

export function renameProfile(id: string, name: string): WorkspaceProfile[] {
  const list = loadProfiles().map((p) => (p.id === id ? { ...p, name: name.trim().slice(0, 40) || p.name, updatedAt: Date.now() } : p));
  saveProfiles(list);
  return list;
}

export function workspaceKey(base: string, profileId = activeProfileId()): string {
  return profileId === DEFAULT_PROFILE_ID ? base : `${base}@${profileId}`;
}

export function ownsWorkspaceKey(key: string, profileId = activeProfileId()): boolean {
  if (!key.startsWith('superai.') || GLOBAL_KEYS.has(key)) return false;
  const at = key.lastIndexOf('@');
  if (at < 0) return profileId === DEFAULT_PROFILE_ID;
  return key.slice(at + 1) === profileId;
}

export function workspaceStorageKeys(profileId = activeProfileId()): string[] {
  if (typeof window === 'undefined') return [];
  const keys: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key && ownsWorkspaceKey(key, profileId)) keys.push(key);
  }
  return keys;
}

export interface ProfileExport {
  app: 'superai-studio';
  kind: 'profile-export';
  v: 1;
  exportedAt: number;
  profile: { name: string };
  /** Kunci dasar tanpa akhiran @id, berisi seluruh data milik profil (termasuk pengaturan & kunci). */
  keys: Record<string, string>;
}

/** Nama kunci milik profil tanpa akhiran @id supaya bisa dipulihkan ke profil mana pun. */
function baseKeyOf(key: string, profileId: string): string {
  const suffix = profileId === DEFAULT_PROFILE_ID ? '' : `@${profileId}`;
  if (suffix && key.endsWith(suffix)) return key.slice(0, -suffix.length);
  if (key.includes('@')) return key.slice(0, key.lastIndexOf('@'));
  return key;
}

export function exportProfileData(profileId = activeProfileId()): ProfileExport {
  const profile = loadProfiles().find((p) => p.id === profileId) ?? defaultProfile();
  const keys: Record<string, string> = {};
  for (const key of workspaceStorageKeys(profileId)) {
    const value = localStorage.getItem(key);
    if (value == null) continue;
    const base = baseKeyOf(key, profileId);
    if (!base.startsWith('superai.') || GLOBAL_KEYS.has(base)) continue;
    keys[base] = value;
  }
  return {
    app: 'superai-studio',
    kind: 'profile-export',
    v: 1,
    exportedAt: Date.now(),
    profile: { name: profile.name },
    keys,
  };
}

export function parseProfileExport(text: string): ProfileExport {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Berkas bukan JSON yang valid.');
  }
  const obj = data && typeof data === 'object' ? (data as Record<string, unknown>) : null;
  if (!obj || obj.app !== 'superai-studio' || obj.kind !== 'profile-export' || obj.v !== 1) {
    throw new Error('Berkas bukan cadangan profil SuperAI Studio versi 1.');
  }
  const rawKeys = obj.keys;
  if (!rawKeys || typeof rawKeys !== 'object' || Array.isArray(rawKeys)) throw new Error('Cadangan tidak berisi data pos.');
  const keys: Record<string, string> = {};
  for (const [key, value] of Object.entries(rawKeys as Record<string, unknown>)) {
    if (typeof value !== 'string') throw new Error(`Isi pos «${key}» bukan teks.`);
    if (!key.startsWith('superai.') || key.includes('@') || GLOBAL_KEYS.has(key)) continue;
    keys[key] = value;
  }
  if (!Object.keys(keys).length) throw new Error('Cadangan tidak berisi data profil.');
  const name = obj.profile && typeof obj.profile === 'object' && typeof (obj.profile as { name?: unknown }).name === 'string'
    ? (obj.profile as { name: string }).name.trim().slice(0, 40)
    : 'Profil impor';
  return {
    app: 'superai-studio',
    kind: 'profile-export',
    v: 1,
    exportedAt: Number(obj.exportedAt) || Date.now(),
    profile: { name: name || 'Profil impor' },
    keys,
  };
}

/** Impor cadangan ke profil BARU — profil yang sudah ada tidak pernah ditimpa. */
export function importProfileData(text: string, name?: string): { profile: WorkspaceProfile; count: number } {
  if (typeof window === 'undefined') throw new Error('Impor hanya bisa dijalankan di browser.');
  const data = parseProfileExport(text);
  const wanted = (name?.trim() || `${data.profile.name} (impor)`).slice(0, 40);
  const profile = createProfile(wanted);
  const written: string[] = [];
  try {
    for (const [base, value] of Object.entries(data.keys)) {
      const target = workspaceKey(base, profile.id);
      localStorage.setItem(target, value);
      written.push(target);
    }
  } catch (e) {
    for (const key of written) {
      try {
        localStorage.removeItem(key);
      } catch {
        /* pemulihan sebisanya */
      }
    }
    saveProfiles(loadProfiles().filter((p) => p.id !== profile.id));
    const sebab = e instanceof Error ? e.name : 'kesalahan tidak dikenal';
    throw new Error(`Impor gagal disimpan (${sebab}). Penyimpanan mungkin penuh; tidak ada profil yang dibuat.`);
  }
  return { profile, count: written.length };
}
