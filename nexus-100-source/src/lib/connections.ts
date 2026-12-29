/**
 * Koneksi layanan eksternal untuk Studio AI & Agen.
 * Mendukung empat cara: OAuth resmi, token/API key lokal, webhook/HTTP API, dan tautan layanan.
 * Semua kredensial disimpan di localStorage per profil pengguna; tidak ada yang dikirim ke pihak lain
 * selain langsung ke layanan tujuan lewat rute server lokal aplikasi ini.
 */
import { activeProfileId, workspaceKey } from './profiles';

export type ConnectionId = 'github' | 'notion' | 'slack' | 'google-drive' | 'google-workspace' | 'webhook';

export interface OAuthDef {
  authUrl: string;
  tokenUrl: string;
  scopes: string[];
  scopeSeparator: string;
  extraParams?: Record<string, string>;
}

export interface ConnectionDef {
  id: ConnectionId;
  name: string;
  description: string;
  /** Token/API key manual; default true. */
  tokenLabel?: string;
  tokenPlaceholder?: string;
  supportsToken?: boolean;
  tokenUrl?: string;
  oauth?: OAuthDef;
  supportsWebhook?: boolean;
  webhookPlaceholder?: string;
}

export const CONNECTION_DEFS: ConnectionDef[] = [
  {
    id: 'github',
    name: 'GitHub',
    description: 'Baca profil dan simpan berkas hasil studio ke repositori GitHub.',
    tokenLabel: 'Personal access token (scope repo)',
    tokenPlaceholder: 'ghp_... atau github_pat_...',
    tokenUrl: 'https://github.com/settings/tokens',
    oauth: {
      authUrl: 'https://github.com/login/oauth/authorize',
      tokenUrl: 'https://github.com/login/oauth/access_token',
      scopes: ['repo', 'read:user'],
      scopeSeparator: ' ',
    },
    supportsWebhook: true,
    webhookPlaceholder: 'https://api.github.com/repos/.../hooks (opsional)',
  },
  {
    id: 'notion',
    name: 'Notion',
    description: 'Simpan hasil studio sebagai halaman baru di Notion.',
    tokenLabel: 'Integration token',
    tokenPlaceholder: 'ntn_... atau secret_...',
    tokenUrl: 'https://www.notion.so/my-integrations',
    oauth: {
      authUrl: 'https://api.notion.com/v1/oauth/authorize',
      tokenUrl: 'https://api.notion.com/v1/oauth/token',
      scopes: [],
      scopeSeparator: ' ',
      extraParams: { owner: 'user', response_type: 'code' },
    },
  },
  {
    id: 'slack',
    name: 'Slack',
    description: 'Kirim hasil atau ringkasan ke kanal Slack lewat bot token atau incoming webhook.',
    tokenLabel: 'Bot token (xoxb-...)',
    tokenPlaceholder: 'xoxb-...',
    tokenUrl: 'https://api.slack.com/apps',
    oauth: {
      authUrl: 'https://slack.com/oauth/v2/authorize',
      tokenUrl: 'https://slack.com/api/oauth.v2.access',
      scopes: ['channels:read', 'chat:write', 'users:read', 'files:write'],
      scopeSeparator: ',',
    },
    supportsWebhook: true,
    webhookPlaceholder: 'https://hooks.slack.com/services/...',
  },
  {
    id: 'google-drive',
    name: 'Google Drive, Docs & Sheets',
    description: 'Unggah berkas hasil studio ke Google Drive, atau jadikan dasar Google Docs/Sheets.',
    tokenLabel: 'Access token Google (ya29....)',
    tokenPlaceholder: 'ya29....',
    tokenUrl: 'https://console.cloud.google.com/apis/credentials',
    oauth: {
      authUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
      tokenUrl: 'https://oauth2.googleapis.com/token',
      scopes: [
        'openid',
        'email',
        'https://www.googleapis.com/auth/drive.file',
        'https://www.googleapis.com/auth/documents',
        'https://www.googleapis.com/auth/spreadsheets',
      ],
      scopeSeparator: ' ',
      extraParams: { access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true' },
    },
  },
  {
    id: 'google-workspace',
    name: 'Gmail & Google Calendar',
    description: 'Buat draf Gmail dan jadwalkan acara Google Calendar dari hasil studio.',
    tokenLabel: 'Access token Google (ya29....)',
    tokenPlaceholder: 'ya29....',
    tokenUrl: 'https://console.cloud.google.com/apis/credentials',
    oauth: {
      authUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
      tokenUrl: 'https://oauth2.googleapis.com/token',
      scopes: [
        'openid',
        'email',
        'https://www.googleapis.com/auth/gmail.readonly',
        'https://www.googleapis.com/auth/gmail.compose',
        'https://www.googleapis.com/auth/calendar.readonly',
        'https://www.googleapis.com/auth/calendar.events',
      ],
      scopeSeparator: ' ',
      extraParams: { access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true' },
    },
  },
  {
    id: 'webhook',
    name: 'Webhook / HTTP API',
    description: 'Kirim hasil studio sebagai JSON ke URL webhook milik Anda.',
    supportsToken: false,
    supportsWebhook: true,
    webhookPlaceholder: 'https://contoh.id/webhook',
  },
];

export const CONNECTION_BY_ID: Record<ConnectionId, ConnectionDef> = Object.fromEntries(
  CONNECTION_DEFS.map((d) => [d.id, d]),
) as Record<ConnectionId, ConnectionDef>;

export type ConnectionMethod = 'oauth' | 'token' | 'webhook' | 'link';

export interface ConnectionRecord {
  token?: string;
  refreshToken?: string;
  clientId?: string;
  clientSecret?: string;
  webhookUrl?: string;
  link?: string;
  label?: string;
  account?: string;
  method?: ConnectionMethod;
  connectedAt?: number;
  expiresAt?: number;
}

export type ConnectionsMap = Partial<Record<ConnectionId, ConnectionRecord>>;

const STORE_KEY = 'superai.connections.v1';
const PENDING_KEY = 'superai.oauth.pending.v1';

function isConnectionId(value: unknown): value is ConnectionId {
  return typeof value === 'string' && value in CONNECTION_BY_ID;
}

export function loadConnections(profileId?: string): ConnectionsMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(workspaceKey(STORE_KEY, profileId));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, ConnectionRecord>;
    if (!parsed || typeof parsed !== 'object') return {};
    const out: ConnectionsMap = {};
    for (const [id, rec] of Object.entries(parsed)) {
      if (!isConnectionId(id) || !rec || typeof rec !== 'object') continue;
      out[id] = rec;
    }
    return out;
  } catch {
    return {};
  }
}

export function saveConnections(map: ConnectionsMap, profileId?: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const clean: ConnectionsMap = {};
    for (const [id, rec] of Object.entries(map)) {
      if (!isConnectionId(id) || !rec) continue;
      clean[id] = rec;
    }
    localStorage.setItem(workspaceKey(STORE_KEY, profileId), JSON.stringify(clean));
    return true;
  } catch {
    return false;
  }
}

/** Menyimpan perubahan satu koneksi. Hasil false berarti penyimpanan peramban gagal. */
export function patchConnection(
  id: ConnectionId,
  patch: Partial<ConnectionRecord>,
  profileId?: string,
): boolean {
  const map = loadConnections(profileId);
  const next: ConnectionsMap = { ...map, [id]: { ...(map[id] ?? {}), ...patch } };
  return saveConnections(next, profileId);
}

/** Menghapus satu koneksi. Hasil false berarti penyimpanan peramban gagal. */
export function clearConnection(id: ConnectionId, profileId?: string): boolean {
  const map = loadConnections(profileId);
  delete map[id];
  return saveConnections(map, profileId);
}

export function isConnectionReady(rec?: ConnectionRecord): boolean {
  return Boolean(rec && (rec.token?.trim() || rec.webhookUrl?.trim()));
}

/** Nama tampilan koneksi: label manual, atau akun dari OAuth. */
export function connectionLabel(rec?: ConnectionRecord): string {
  return rec?.label?.trim() || rec?.account?.trim() || '';
}

export function connectionSummary(rec?: ConnectionRecord): string {
  if (!rec) return 'Belum terhubung';
  const label = connectionLabel(rec);
  const suffix = label ? ` · ${label}` : '';
  if (rec.token?.trim()) return rec.method === 'oauth' ? `Terhubung via OAuth${suffix}` : `Token tersimpan${suffix}`;
  if (rec.webhookUrl?.trim()) return `Webhook tersimpan${suffix}`;
  if (rec.link?.trim()) return `Tautan tersimpan${suffix}`;
  return 'Belum terhubung';
}

export function connectedConnections(profileId?: string): { def: ConnectionDef; rec: ConnectionRecord }[] {
  const map = loadConnections(profileId);
  return CONNECTION_DEFS.flatMap((def) => {
    const rec = map[def.id];
    return isConnectionReady(rec) && rec ? [{ def, rec }] : [];
  });
}

/* ── OAuth ─────────────────────────────────────────────────────────────── */

export function oauthRedirectUri(): string {
  if (typeof window === 'undefined') return '';
  return `${window.location.origin}/oauth-callback`;
}

interface PendingOAuth {
  state: string;
  service: ConnectionId;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  profileId: string;
  at: number;
}

function pendingStore(): Record<string, PendingOAuth> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(PENDING_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, PendingOAuth>) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function savePendingStore(store: Record<string, PendingOAuth>): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(PENDING_KEY, JSON.stringify(store));
  } catch {
    /* abaikan */
  }
}

export function readPendingOAuth(state: string): PendingOAuth | undefined {
  const pending = pendingStore()[state];
  if (!pending) return undefined;
  if (Date.now() - pending.at > 15 * 60_000) {
    clearPendingOAuth(state);
    return undefined;
  }
  return pending;
}

export function clearPendingOAuth(state: string): void {
  const store = pendingStore();
  delete store[state];
  savePendingStore(store);
}

export function beginOAuth(service: ConnectionId, clientId: string, clientSecret: string, profileId?: string): string {
  const def = CONNECTION_BY_ID[service];
  if (!def?.oauth) throw new Error('Layanan ini tidak mendukung OAuth.');
  const id = clientId.trim();
  const secret = clientSecret.trim();
  if (!id || !secret) throw new Error('Isi Client ID dan Client Secret OAuth lebih dulu.');
  const redirectUri = oauthRedirectUri();
  const state = `${Math.random().toString(36).slice(2)}${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
  const pending: PendingOAuth = {
    state,
    service,
    clientId: id,
    clientSecret: secret,
    redirectUri,
    profileId: profileId || activeProfileId(),
    at: Date.now(),
  };
  const store = pendingStore();
  store[state] = pending;
  // Simpan hanya antrean OAuth terakhir dan yang masih segar (15 menit).
  const now = Date.now();
  for (const [k, v] of Object.entries(store)) if (now - v.at > 15 * 60_000) delete store[k];
  savePendingStore(store);

  const params = new URLSearchParams({
    client_id: id,
    redirect_uri: redirectUri,
    state,
    response_type: 'code',
  });
  const oauth = def.oauth;
  if (oauth.scopes.length) params.set('scope', oauth.scopes.join(oauth.scopeSeparator));
  for (const [k, v] of Object.entries(oauth.extraParams ?? {})) params.set(k, v);
  return `${oauth.authUrl}?${params.toString()}`;
}
