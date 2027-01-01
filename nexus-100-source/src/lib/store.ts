import { DEFAULT_SETTINGS } from './types';
import type { Conversation, Settings, UIMessage } from './types';
import { workspaceKey } from './profiles';
import {
  getCachedSecrets,
  isSecretSettingKey,
  stripSecretFields,
  updateVaultSecrets,
  vaultStatus,
  type SecretMap,
} from './secret-vault';
import { vaultSave, vaultRead } from './vault-integration';

export { DEFAULT_SETTINGS };

const K_SETTINGS = 'superai.settings.v1';
const K_CONVOS = 'superai.conversations.v1';
const K_SETTINGS_REV = 'superai.settings.revision.v1';
const K_DELETED = 'superai.conversations.deleted.v1';

export interface SettingsBundle {
  settings: Settings;
  revision: Record<string, number>;
}

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

/**
 * Penulis localStorage sebelumnya menelan QuotaExceededError diam-diam, sehingga riwayat
 * terlihat tersimpan padahal tidak. Kegagalan terakhir diumumkan ke antarmuka lewat langganan ini.
 */
let kegagalanTerakhir = '';
const penoton = new Set<(pesan: string) => void>();

export function onGagalMenyimpan(panggil: (pesan: string) => void): () => void {
  penoton.add(panggil);
  return () => {
    penoton.delete(panggil);
  };
}

export const peringatanGagalMenyimpan = () => kegagalanTerakhir;

function laporkanGagal(nama: string, e: unknown): false {
  const sebab = e instanceof Error ? e.name : 'kesalahan tidak dikenal';
  const penuh = /quota|security|blocked|invalidstate/i.test(sebab) || /quota|penuh|diblokir/i.test(e instanceof Error ? e.message : '');
  // Cek apakah error berhubungan dengan brankas terkunci
  const terkunci = /brankas terkunci/i.test(sebab) || /brankas terkunci/i.test(e instanceof Error ? e.message : '');
  kegagalanTerakhir = penuh && !terkunci
    ? `${nama} gagal disimpan karena penyimpanan peramban penuh atau diblokir — isinya tetap ada sampai tab ini ditutup. Hapus hasil lama atau ekspor data, lalu coba lagi.`
    : terkunci
      ? `${nama} gagal disimpan karena brankas terkunci — buka brankas dulu untuk menyimpan pengaturan.`
      : penuh
        ? `${nama} gagal disimpan karena penyimpanan peramban penuh atau diblokir — isinya tetap ada sampai tab ini ditutup. Hapus hasil lama atau ekspor data, lalu coba lagi.`
        : `${nama} gagal disimpan di perangkat (${sebab}) — isinya tetap ada sampai tab ini ditutup.`;
  penoton.forEach((p) => p(kegagalanTerakhir));
  return false;
}

/** Dipakai modul penyimpanan lain agar kegagalan simpan ikut tampil di peringatan halaman. */
export function laporkanGagalSimpan(nama: string, e: unknown): false {
  return laporkanGagal(nama, e);
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function loadSettingsBundle(): SettingsBundle {
  if (typeof window === 'undefined') return { settings: DEFAULT_SETTINGS, revision: {} };
  const raw = readJson<Partial<Settings>>(workspaceKey(K_SETTINGS), {});
  const revision = readJson<Record<string, number>>(workspaceKey(K_SETTINGS_REV), {});
  const settings: Settings = { ...DEFAULT_SETTINGS, ...raw };
  const vault = vaultStatus();
  if (vault === 'unlocked') {
    // Kunci rahasia hanya ada di brankas terenkripsi; gabungkan ke pengaturan selama sesi terbuka.
    Object.assign(settings, getCachedSecrets());
  } else if (vault === 'locked') {
    // Brankas terkunci: jangan pernah pakai sisa kunci plaintext lama.
    for (const field of Object.keys(settings) as (keyof Settings)[]) {
      if (isSecretSettingKey(field)) (settings as unknown as Record<string, unknown>)[field] = '';
    }
  }
  return { settings, revision };
}

export function loadSettings(): Settings {
  return loadSettingsBundle().settings;
}

/** Muat pengaturan dari salinan terenkripsi vault-integration; null bila tidak ada atau brankas terkunci. */
export async function loadSettingsBundleFromVault(): Promise<SettingsBundle | null> {
  if (typeof window === 'undefined') return null;
  try {
    const stored = await vaultRead<Partial<Settings>>(workspaceKey(K_SETTINGS));
    if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return null;
    const revision = readJson<Record<string, number>>(workspaceKey(K_SETTINGS_REV), {});
    const settings: Settings = { ...DEFAULT_SETTINGS, ...stored };
    if (vaultStatus() === 'unlocked') Object.assign(settings, getCachedSecrets());
    return { settings, revision };
  } catch {
    return null;
  }
}

export function saveSettings(s: Settings, changedKeys: (keyof Settings)[] = Object.keys(s) as (keyof Settings)[], expected?: Record<string, number>): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const key = workspaceKey(K_SETTINGS);
    const revKey = workspaceKey(K_SETTINGS_REV);
    const latest = readJson<Partial<Settings>>(key, {});
    const revision = readJson<Record<string, number>>(revKey, {});
    if (expected && changedKeys.some((field) => (revision[field] ?? 0) > (expected[field] ?? 0))) return false;
    const now = Date.now();
    const vault = vaultStatus();
    const secretChanged = changedKeys.filter(isSecretSettingKey);
    if (vault === 'locked' && secretChanged.some((field) => String((s as unknown as Record<string, unknown>)[field] ?? '').trim() !== '')) {
      laporkanGagal('Kunci API', new Error('brankas terkunci — buka brankas dulu untuk mengubah kunci'));
      return false;
    }
    for (const field of changedKeys) revision[field] = now;
    const next: Settings = { ...latest, ...s };
    if (vault !== 'none') {
      // Saat brankas ada, kunci rahasia tidak boleh pernah ditulis plaintext ke pengaturan.
      if (vault === 'unlocked' && secretChanged.length) {
        const patch: SecretMap = {};
        for (const field of secretChanged) patch[field] = String((s as unknown as Record<string, unknown>)[field] ?? '');
        void updateVaultSecrets(patch).catch(() => undefined);
      }
      localStorage.setItem(key, JSON.stringify(stripSecretFields(next as unknown as Record<string, unknown>)));
    } else {
      localStorage.setItem(key, JSON.stringify(next));
    }
    localStorage.setItem(revKey, JSON.stringify(revision));
    // Saat brankas terbuka, simpan salinan terenkripsi pengaturan lewat vault-integration.
    if (vault === 'unlocked') {
      void vaultSave(workspaceKey(K_SETTINGS), stripSecretFields(next as unknown as Record<string, unknown>)).catch(() => undefined);
    }
    return true;
  } catch (e) {
    return laporkanGagal('Pengaturan', e);
  }
}

function deletedConversations(): Record<string, number> {
  return readJson<Record<string, number>>(workspaceKey(K_DELETED), {});
}

export function markConversationsRemoved(ids: string[]): void {
  if (typeof window === 'undefined' || !ids.length) return;
  const deleted = deletedConversations();
  const now = Date.now();
  for (const id of ids) deleted[id] = now;
  try {
    localStorage.setItem(workspaceKey(K_DELETED), JSON.stringify(deleted));
  } catch {
    /* riwayat utama tetap diperbarui walau daftar nisan gagal ditulis */
  }
}

export async function loadConversations(): Promise<Conversation[]> {
  if (typeof window === 'undefined') return [];
  try {
    const deleted = deletedConversations();

    // Baca lewat vault-integration (terdekripsi bila vault terbuka)
    let list = await vaultRead<Conversation[]>('conversations');

    // Fallback ke key lama untuk data plaintext sebelum migrasi
    if (!list) {
      list = readJson<Conversation[] | null>(workspaceKey(K_CONVOS), null);
    }

    return Array.isArray(list)
      ? list.filter((c) => c && Array.isArray(c.messages) && !deleted[c.id])
      : [];
  } catch {
    return [];
  }
}

function mergeConversations(current: Conversation[], incoming: Conversation[]): Conversation[] {
  const merged = new Map(current.map((c) => [c.id, c]));
  for (const c of incoming) {
    const old = merged.get(c.id);
    if (!old || (c.updatedAt ?? 0) > (old.updatedAt ?? 0) || ((c.updatedAt ?? 0) === (old.updatedAt ?? 0) && c.messages.length > old.messages.length)) merged.set(c.id, c);
  }
  return Array.from(merged.values()).sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
}

export async function saveConversations(list: Conversation[]): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  try {
    const deleted = deletedConversations();
    const clean = list.filter((c) => !deleted[c.id]);
    const existing = (await vaultRead<Conversation[]>('conversations')) ?? readJson<Conversation[]>(workspaceKey(K_CONVOS), []);
    const merged = mergeConversations(existing, clean)
      .map((c) => ({ ...c, messages: c.messages.slice(-120) }))
      .slice(0, 80);
    // Simpan riwayat via vault (terenkripsi bila vault terbuka)
    const saved = await vaultSave('conversations', merged);
    if (saved) {
      // Hapus salinan plaintext lama agar riwayat tidak bocor di localStorage
      try {
        localStorage.removeItem(workspaceKey(K_CONVOS));
      } catch {
        /* abaikan */
      }
      return true;
    }
    // Fallback ke localStorage biasa bila vault gagal
    localStorage.setItem(workspaceKey(K_CONVOS), JSON.stringify(merged));
    return true;
  } catch (e) {
    return laporkanGagal('Riwayat percakapan', e);
  }
}

export function newConversation(mode: Conversation['mode']): Conversation {
  const now = Date.now();
  return { id: uid(), title: 'Percakapan baru', mode, createdAt: now, updatedAt: now, messages: [] };
}

export function titleFrom(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  return clean.slice(0, 46) + (clean.length > 46 ? '…' : '');
}

export function toApiMessages(messages: UIMessage[]) {
  return messages.map((m) => ({ role: m.role, content: m.content }));
}

export function download(filename: string, content: string | Blob, mime = 'text/plain') {
  const blob = typeof content === 'string' ? new Blob([content], { type: mime }) : content;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  // Safari dan beberapa WebView mengabaikan klik pada elemen yang tidak menempel di dokumen.
  a.style.display = 'none';
  document.body.appendChild(a);
  try {
    a.click();
  } finally {
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
}

export function toMarkdown(messages: UIMessage[], title: string): string {
  const head = `# ${title}\n\n_Dieksport dari SuperAI Studio_\n\n`;
  return (
    head +
    messages
      .map((m) => `## ${m.role === 'user' ? 'Anda' : 'SuperAI'}${m.mode ? ` · ${m.mode}` : ''}\n\n${m.content}\n${m.sources?.length ? `\nSumber: ${m.sources.map((s) => `[${s.title}](${s.url})`).join(' · ')}\n` : ''}`)
      .join('\n---\n\n')
  );
}
