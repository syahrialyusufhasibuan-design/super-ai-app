import { randomBytes, timingSafeEqual } from 'node:crypto';
import { DEFAULT_SETTINGS, type ProviderId, type Settings } from './types';
import { normalizeKiloModel } from './kilo';

const PROVIDERS = new Set<ProviderId>(['auto', 'pollinations', 'ovh', 'llm7', 'kilo', 'ollama', 'local', 'openrouter', 'gemini', 'groq', 'custom', 'anthropic']);
const globalRepair = globalThis as typeof globalThis & { __superaiRepairToken?: string };

function tokenRepair(): string {
  if (!globalRepair.__superaiRepairToken) globalRepair.__superaiRepairToken = randomBytes(32).toString('hex');
  return globalRepair.__superaiRepairToken;
}

function hostLokal(host: string): boolean {
  const nilai = host.trim().toLowerCase();
  if (nilai.startsWith('[')) {
    const akhir = nilai.indexOf(']');
    return akhir > 0 && nilai.slice(1, akhir) === '::1';
  }
  const hostname = nilai.split(':')[0];
  return hostname === 'localhost' || hostname === '127.0.0.1';
}

export function aksesRepairDitolak(req: Request): Response | null {
  const host = req.headers.get('host') ?? '';
  const origin = req.headers.get('origin');
  const site = req.headers.get('sec-fetch-site');
  if (!hostLokal(host) || site === 'cross-site') {
    return Response.json({ error: 'Perbaikan sumber hanya tersedia dari aplikasi localhost di perangkat ini.' }, { status: 403 });
  }
  if (origin) {
    try {
      const url = new URL(origin);
      if ((url.protocol !== 'http:' && url.protocol !== 'https:') || url.host.toLowerCase() !== host.toLowerCase()) {
        return Response.json({ error: 'Asal permintaan tidak cocok dengan aplikasi lokal.' }, { status: 403 });
      }
    } catch {
      return Response.json({ error: 'Asal permintaan tidak valid.' }, { status: 403 });
    }
  } else if (site !== 'same-origin') {
    return Response.json({ error: 'Permintaan perbaikan harus berasal dari halaman aplikasi yang sama.' }, { status: 403 });
  }
  return null;
}

export function tokenRepairSah(req: Request): boolean {
  const diberi = req.headers.get('x-superai-repair-token') ?? '';
  if (!diberi || diberi.length !== tokenRepair().length) return false;
  return timingSafeEqual(Buffer.from(diberi), Buffer.from(tokenRepair()));
}

export function responsTokenRepair(req: Request): Response {
  const ditolak = aksesRepairDitolak(req);
  if (ditolak) return ditolak;
  return Response.json(
    { token: tokenRepair(), tulisDiizinkan: process.env.NODE_ENV !== 'production' || process.env.SUPERAI_REPAIR_WRITE === '1' },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

function teks(raw: Record<string, unknown>, key: string, fallback: string, maks: number): string {
  const nilai = raw[key];
  if (nilai === undefined) return fallback;
  if (typeof nilai !== 'string') throw new Error(`Pengaturan ${key} harus berupa teks.`);
  return nilai.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, maks);
}

function basisLokal(raw: Record<string, unknown>, key: string, fallback: string): string {
  const nilai = teks(raw, key, fallback, 500).trim();
  if (!nilai) return '';
  let url: URL;
  try {
    url = new URL(nilai);
  } catch {
    throw new Error(`Pengaturan ${key} bukan URL yang valid.`);
  }
  const hostname = url.hostname.toLowerCase();
  const lokal = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]' || hostname === '::1';
  if ((url.protocol !== 'http:' && url.protocol !== 'https:') || !lokal || url.username || url.password) {
    throw new Error(`Pengaturan ${key} hanya boleh menunjuk server lokal di perangkat ini.`);
  }
  return url.toString().replace(/\/+$/, '');
}

function modelKhusus(raw: Record<string, unknown>): Record<string, string> {
  if (raw.models === undefined) return {};
  if (!raw.models || typeof raw.models !== 'object' || Array.isArray(raw.models)) throw new Error('Pengaturan models harus berupa objek.');
  const hasil: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw.models as Record<string, unknown>).slice(0, 30)) {
    if (typeof value !== 'string') throw new Error(`Pengaturan models.${key} harus berupa teks.`);
    hasil[key.slice(0, 40)] = value.slice(0, 160);
  }
  return hasil;
}

export function settingsRepairAman(raw: unknown): { ok: true; value: Settings } | { ok: false; sebab: string } {
  try {
    if (raw === undefined) return { ok: true, value: { ...DEFAULT_SETTINGS, models: {} } };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, sebab: 'Pengaturan harus berupa objek.' };
    const data = raw as Record<string, unknown>;
    const provider = teks(data, 'provider', DEFAULT_SETTINGS.provider, 30) as ProviderId;
    if (!PROVIDERS.has(provider)) return { ok: false, sebab: 'Penyedia pada pengaturan tidak dikenal.' };
    const temperature = data.temperature === undefined ? DEFAULT_SETTINGS.temperature : Number(data.temperature);
    const maxTokens = data.maxTokens === undefined ? DEFAULT_SETTINGS.maxTokens : Number(data.maxTokens);
    if (!Number.isFinite(temperature) || temperature < 0 || temperature > 2) return { ok: false, sebab: 'temperature harus berada antara 0 dan 2.' };
    if (!Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > 8000) return { ok: false, sebab: 'maxTokens harus berupa bilangan bulat 1–8000.' };
    const humanMode = data.humanMode === undefined ? DEFAULT_SETTINGS.humanMode : data.humanMode;
    if (typeof humanMode !== 'boolean') return { ok: false, sebab: 'humanMode harus berupa true atau false.' };
    return {
      ok: true,
      value: {
        ...DEFAULT_SETTINGS,
        provider,
        humanMode,
        referrer: teks(data, 'referrer', DEFAULT_SETTINGS.referrer, 120),
        temperature,
        maxTokens,
        ollamaBase: basisLokal(data, 'ollamaBase', DEFAULT_SETTINGS.ollamaBase),
        ollamaModel: teks(data, 'ollamaModel', DEFAULT_SETTINGS.ollamaModel, 200),
        localBase: basisLokal(data, 'localBase', DEFAULT_SETTINGS.localBase),
        localModel: teks(data, 'localModel', DEFAULT_SETTINGS.localModel, 200),
        ovhModel: teks(data, 'ovhModel', DEFAULT_SETTINGS.ovhModel, 200),
        llm7Model: teks(data, 'llm7Model', DEFAULT_SETTINGS.llm7Model, 200),
        kiloModel: normalizeKiloModel(teks(data, 'kiloModel', DEFAULT_SETTINGS.kiloModel, 200)),
        openrouterKey: teks(data, 'openrouterKey', '', 1000),
        openrouterModel: teks(data, 'openrouterModel', DEFAULT_SETTINGS.openrouterModel, 200),
        geminiKey: teks(data, 'geminiKey', '', 1000),
        geminiModel: teks(data, 'geminiModel', DEFAULT_SETTINGS.geminiModel, 200),
        groqKey: teks(data, 'groqKey', '', 1000),
        groqModel: teks(data, 'groqModel', DEFAULT_SETTINGS.groqModel, 200),
        models: modelKhusus(data),
      },
    };
  } catch (e) {
    return { ok: false, sebab: e instanceof Error ? e.message : 'Pengaturan perbaikan tidak valid.' };
  }
}
