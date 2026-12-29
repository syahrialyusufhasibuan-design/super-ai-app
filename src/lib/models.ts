import { cacheGet, cacheSet } from './gate';
import { ANTHROPIC_MODELS } from './anthropic-models';
import { DEFAULT_KILO_MODEL, KILO_MODELS_URL } from './kilo';
import { slotOfMode } from './modes';
import type { ModeId, Settings } from './types';

export type ModelTier = 'keyless' | 'local' | 'byok';
export type ModelProvider = 'pollinations' | 'ovh' | 'llm7' | 'kilo' | 'openrouter' | 'groq' | 'gemini' | 'ollama' | 'local' | 'custom' | 'anthropic';

export interface ModelInfo {
  spec: string;
  label: string;
  provider: ModelProvider;
  tier: ModelTier;
  vision?: boolean;
  reasoning?: boolean;
  code?: boolean;
  ctx?: number;
  note?: string;
  kind?: 'text' | 'image';
}

const ENDPOINTS = {
  pollinationsText: 'https://text.pollinations.ai/models',
  pollinationsImage: 'https://image.pollinations.ai/models',
  openrouter: 'https://openrouter.ai/api/v1/models',
  ovh: 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/models',
  llm7: 'https://api.llm7.io/v1/models',
} as const;

const PROVIDER_LABEL: Record<ModelProvider, string> = {
  pollinations: 'Pollinations (tanpa kunci)',
  ovh: 'OVH publik (tanpa kunci)',
  llm7: 'LLM7 publik (tanpa kunci)',
  kilo: 'Kilo Gateway (tanpa kunci)',
  openrouter: 'OpenRouter',
  groq: 'Groq',
  gemini: 'Google Gemini',
  ollama: 'Ollama lokal',
  local: 'Server lokal',
  custom: 'Endpoint kustom (OpenAI-kompatibel)',
  anthropic: 'Anthropic Claude',
};

export function visionModel(provider: ModelProvider, model: string): boolean {
  if (provider === 'pollinations') return false;
  if (provider === 'custom') return true;
  if (provider === 'anthropic') return /claude/i.test(model);
  if (provider === 'ovh' || provider === 'llm7' || provider === 'kilo' || provider === 'openrouter') {
    return /vl|vision|omni|4o|image|maverick|gemini|gemma-4/i.test(model);
  }
  return true;
}

export function providerLabel(p: ModelProvider): string {
  return PROVIDER_LABEL[p];
}

export function splitSpec(spec: string): { provider: ModelProvider; id: string } | undefined {
  const m = /^([a-z]+):(.+)$/i.exec(String(spec || '').trim());
  if (!m) return undefined;
  const provider = m[1].toLowerCase() as ModelProvider;
  return PROVIDER_LABEL[provider] ? { provider, id: m[2] } : undefined;
}

export const SEED_MODELS: ModelInfo[] = [
  {
    spec: `kilo:${DEFAULT_KILO_MODEL}`,
    label: 'Kilo Auto Free · Kilo Gateway (default tanpa kunci)',
    provider: 'kilo',
    tier: 'keyless',
    reasoning: true,
    note: 'Mesin gratis utama (Des 2026): 200 permintaan/jam per IP, tanpa kunci. Rute otomatis ke model gratis yang tersedia.',
  },
  {
    spec: 'pollinations:openai-fast',
    label: 'Pollinations anonim (sedang gangguan)',
    provider: 'pollinations',
    tier: 'keyless',
    reasoning: true,
    note: 'API klasik Pollinations dimatikan penyedia sejak 15 Des 2026; hanya cadangan terakhir.',
  },
  {
    spec: 'pollinations:sana',
    label: 'Sana (gambar)',
    provider: 'pollinations',
    tier: 'keyless',
    kind: 'image',
    note: 'Terdaftar sebagai model gambar anonim; satu IP hanya ±1 gambar per 45 detik untuk semua model Pollinations.',
  },
  {
    spec: 'pollinations:flux',
    label: 'Flux (gambar · default)',
    provider: 'pollinations',
    tier: 'keyless',
    kind: 'image',
    note: 'Dipakai Studio Gambar secara bawaan; menjawab tanpa kunci walau tidak muncul di daftar anonim (terverifikasi 2026-11-18).',
  },
  {
    spec: 'ovh:stable-diffusion-xl-base-v10',
    label: 'Stable Diffusion XL · OVH publik',
    provider: 'ovh',
    tier: 'keyless',
    kind: 'image',
    note: 'Mesin gambar cadangan tanpa kunci. Hanya 1024×1024 dan seed diabaikan, jadi dipakai otomatis saat antrean Pollinations penuh.',
  },
  {
    spec: 'ovh:DeepSeek-V4.1-Flash-1017',
    label: 'DeepSeek V4.1 Flash · DeepSeek (default OVH)',
    provider: 'ovh',
    tier: 'keyless',
    reasoning: true,
    ctx: 131_072,
    note: 'Default tanpa kunci saat ini; menjawab cepat dari OVHcloud. Kuota ±2 permintaan/menit per IP.',
  },
  {
    spec: 'ovh:Qwen3.5-397B-A17B',
    label: 'Qwen3.5 397B A17B · Qwen',
    provider: 'ovh',
    tier: 'keyless',
    reasoning: true,
    ctx: 262_144,
    note: 'Model terbesar yang bisa dipakai tanpa kunci; kuota sama dengan yang lain.',
  },
  {
    spec: 'ovh:Qwen2.5-VL-72B-Instruct',
    label: 'Qwen2.5 VL 72B · Qwen',
    provider: 'ovh',
    tier: 'keyless',
    vision: true,
    ctx: 32_768,
    note: 'Analisis gambar tanpa kunci (lampiran harus data-URI base64 — sudah begitu).',
  },
  {
    spec: 'llm7:gpt-oss:20b',
    label: 'GPT-OSS 20B · LLM7 (default)',
    provider: 'llm7',
    tier: 'keyless',
    reasoning: true,
    ctx: 131_072,
    note: 'Tier turbo tanpa kunci; model default saat ini. Sebagian model turbo lain (mis. gemma4:31b) bisa kena kuota.',
  },
  {
    spec: 'openrouter:nvidia/nemotron-3-ultra-550b-a55b:free',
    label: 'Nemotron 3 Ultra 550B',
    provider: 'openrouter',
    tier: 'byok',
    reasoning: true,
    ctx: 1_000_000,
    note: 'Terbesar di tier gratis OpenRouter — butuh kunci OpenRouter gratis.',
  },
  {
    spec: 'openrouter:inclusionai/ling-3.2-flash:free',
    label: 'Ling 3.2 Flash',
    provider: 'openrouter',
    tier: 'byok',
    vision: true,
    reasoning: true,
    ctx: 1_048_576,
  },
  {
    spec: 'openrouter:particle-ai/particle-1:free',
    label: 'Particle-1',
    provider: 'openrouter',
    tier: 'byok',
    vision: true,
    reasoning: true,
    ctx: 1_048_576,
  },
  {
    spec: 'openrouter:thinkingmachines/inkling-2-small:free',
    label: 'Inkling 2 Small',
    provider: 'openrouter',
    tier: 'byok',
    vision: true,
    reasoning: true,
    ctx: 1_048_576,
  },
  {
    spec: 'openrouter:dots-studio/dots-3-note-preview:free',
    label: 'Dots3 Note Preview',
    provider: 'openrouter',
    tier: 'byok',
    vision: true,
    reasoning: true,
    ctx: 512_000,
  },
  {
    spec: 'openrouter:cohere/north-mini-code:free',
    label: 'North Mini Code',
    provider: 'openrouter',
    tier: 'byok',
    code: true,
    ctx: 256_000,
    note: 'Dirancang untuk kode; dipakai agen koder bila kunci OpenRouter aktif.',
  },
  {
    spec: 'openrouter:google/gemma-4-31b-it:free',
    label: 'Gemma 4 31B',
    provider: 'openrouter',
    tier: 'byok',
    vision: true,
    ctx: 262_144,
  },
  {
    spec: 'openrouter:baidu/ernie-5.5-flash-preview:free',
    label: 'ERNIE 5.5 Flash Preview',
    provider: 'openrouter',
    tier: 'byok',
    reasoning: true,
    ctx: 1_024_000,
  },
];

export function specFor(settings: Settings, mode: ModeId): string {
  const fromEnv = process.env[`MODEL_${slotOfMode(mode).toUpperCase()}`];
  const fromSettings = settings.models?.[slotOfMode(mode)];
  return (fromSettings && fromSettings !== 'auto' ? fromSettings : fromEnv) || 'auto';
}

async function fetchJson(url: string, ms = 9000, headers?: Record<string, string>): Promise<any | undefined> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), ms);
    const res = await fetch(url, { signal: ctrl.signal, headers, cache: 'no-store' });
    clearTimeout(timer);
    if (!res.ok) return undefined;
    return await res.json();
  } catch {
    return undefined;
  }
}

async function openRouterFree(): Promise<ModelInfo[]> {
  const hit = cacheGet('models', { src: 'openrouter' });
  if (hit) {
    try {
      return JSON.parse(hit) as ModelInfo[];
    } catch {
      /* hit rusak — ambil ulang */
    }
  }
  const data = await fetchJson(ENDPOINTS.openrouter, 15_000);
  const rows: any[] = Array.isArray(data?.data) ? data.data : [];
  const out: ModelInfo[] = rows
    .filter((m) => typeof m?.id === 'string' && m.id.endsWith(':free'))
    .map((m): ModelInfo => {
      const mods: string[] = m.architecture?.input_modalities ?? [];
      return {
        spec: `openrouter:${m.id}`,
        label: String(m.name ?? m.id).replace(/\s*\(free\)$/i, ''),
        provider: 'openrouter',
        tier: 'byok',
        vision: mods.includes('image') || mods.includes('video'),
        ctx: m.context_length,
        note: m.description ? String(m.description).slice(0, 160) : undefined,
      };
    })
    .sort((a, b) => (b.ctx ?? 0) - (a.ctx ?? 0))
    .slice(0, 60);
  if (out.length) cacheSet('models', { src: 'openrouter' }, JSON.stringify(out));
  return out;
}

async function pollinationsText(): Promise<ModelInfo[]> {
  const data = await fetchJson(ENDPOINTS.pollinationsText, 8000);
  const rows: any[] = Array.isArray(data) ? data : [];
  return rows.map((d): ModelInfo => ({
    spec: `pollinations:${d.name}`,
    label: d.description ? String(d.description).split('(')[0].trim() : String(d.name),
    provider: 'pollinations',
    tier: 'keyless',
    vision: Boolean(d.vision),
    reasoning: Boolean(d.reasoning),
    note: d.description,
  }));
}

async function pollinationsImage(): Promise<ModelInfo[]> {
  const data = await fetchJson(ENDPOINTS.pollinationsImage, 8000);
  const rows: string[] = Array.isArray(data) ? data : [];
  return rows.map((name): ModelInfo => ({
    spec: `pollinations:${name}`,
    label: `${name} (gambar)`,
    provider: 'pollinations',
    tier: 'keyless',
    kind: 'image',
    note: 'Model gambar anonim.',
  }));
}

async function ollamaList(base: string): Promise<ModelInfo[]> {
  const data = await fetchJson(`${base.replace(/\/$/, '')}/api/tags`, 5000);
  const rows: any[] = data?.models ?? [];
  return rows.map((m): ModelInfo => ({ spec: `ollama:${m.name}`, label: String(m.name), provider: 'ollama', tier: 'local' }));
}

async function customList(settings: Settings): Promise<ModelInfo[]> {
  if (!settings.customBase || !settings.customKey || !settings.customModel) return [];
  return [{ spec: `custom:${settings.customModel}`, label: `${settings.customModel} (kustom)`, provider: 'custom', tier: 'byok', vision: true, note: 'Endpoint kustom OpenAI-kompatibel.' }];
}

async function anthropicList(key: string, model: string): Promise<ModelInfo[]> {
  if (!key) return [];
  const rows: ModelInfo[] = ANTHROPIC_MODELS.map((m) => ({
    spec: `anthropic:${m.id}`,
    label: `${m.label} · ${m.id}`,
    provider: 'anthropic',
    tier: 'byok',
    vision: m.vision,
    code: m.code,
    ctx: m.ctx,
    note: m.note ? `${m.note} API asli Anthropic (bukan proxy).` : 'Anthropic Claude, API asli (bukan proxy).',
  }));
  if (model && !ANTHROPIC_MODELS.some((m) => m.id === model)) {
    rows.unshift({
      spec: `anthropic:${model}`,
      label: `${model} (Claude kustom)`,
      provider: 'anthropic',
      tier: 'byok',
      vision: /claude/i.test(model),
      note: 'Model Claude yang diisi manual; API asli Anthropic.',
    });
  }
  return rows;
}

async function localList(base: string): Promise<ModelInfo[]> {
  const data = await fetchJson(`${base.replace(/\/$/, '')}/models`, 5000);
  const rows: any[] = data?.data ?? [];
  return rows.map((m): ModelInfo => ({ spec: `local:${m.id}`, label: String(m.id), provider: 'local', tier: 'local' }));
}

async function ovhList(): Promise<ModelInfo[]> {
  const data = await fetchJson(ENDPOINTS.ovh, 9000);
  const rows: any[] = Array.isArray(data?.data) ? data.data : [];
  return rows
    .filter((m) => typeof m?.id === 'string' && !/whisper|tts|embedding|bge|guard|stable-diffusion|rerank/i.test(m.id))
    .map((m): ModelInfo => ({
      spec: `ovh:${m.id}`,
      label: m.owned_by ? `${m.id} · ${m.owned_by}` : m.id,
      provider: 'ovh',
      tier: 'keyless',
      vision: visionModel('ovh', m.id),
      ctx: m.context_length || undefined,
      note: 'Tanpa kunci, ±2 permintaan per menit per IP.',
    }));
}

async function llm7List(): Promise<ModelInfo[]> {
  const data = await fetchJson(ENDPOINTS.llm7, 9000);
  const rows: any[] = Array.isArray(data?.data) ? data.data : [];
  return rows
    .filter((m) => m?.tier === 'turbo' && (m.model_type ?? 'chat') === 'chat' && m.stream !== false && !m.usage_based_only)
    .sort((a, b) => (b.availability_last_hour_percent ?? 0) - (a.availability_last_hour_percent ?? 0))
    .map((m): ModelInfo => ({
      spec: `llm7:${m.id}`,
      label: m.id,
      provider: 'llm7',
      tier: 'keyless',
      vision: Boolean(m.capabilities?.vision),
      reasoning: Boolean(m.reasoning),
      code: /code|codestral/i.test(String(m.id)),
      ctx: m.context_window?.tokens || undefined,
      note: `Tanpa kunci (tier turbo); ketersediaan jam terakhir ${Math.round(m.availability_last_hour_percent ?? 0)}%.`,
    }));
}

async function kiloList(): Promise<ModelInfo[]> {
  const data = await fetchJson(KILO_MODELS_URL, 9000);
  const rows: any[] = Array.isArray(data?.data) ? data.data : [];
  return rows
    .filter((m) => {
      const id = String(m?.id ?? '');
      return m?.isFree === true || m?.is_free === true || id === DEFAULT_KILO_MODEL || /:free$/.test(id);
    })
    .map((m): ModelInfo => {
      const id = String(m.id);
      return {
        spec: `kilo:${id}`,
        label: id,
        provider: 'kilo',
        tier: 'keyless',
        vision: Boolean(m?.architecture?.input_modalities?.includes?.('image')),
        reasoning: (m?.supported_parameters ?? []).includes?.('reasoning'),
        ctx: m?.context_length || undefined,
        note: 'Tanpa kunci lewat Kilo Gateway; 200 permintaan/jam per IP.',
      };
    });
}

async function keyedList(kind: 'groq' | 'gemini', key: string): Promise<ModelInfo[]> {
  if (!key) return [];
  const url =
    kind === 'groq'
      ? 'https://api.groq.com/openai/v1/models'
      : 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=200';
  const headers: Record<string, string> = kind === 'groq' ? { Authorization: `Bearer ${key}` } : {};
  const suffix = kind === 'gemini' ? `&key=${encodeURIComponent(key)}` : '';
  const data = await fetchJson(url + suffix, 9000, headers);
  const rows: any[] = data?.data ?? data?.models ?? data?.names ?? [];
  return rows
    .map((r): ModelInfo | undefined => {
      const id = typeof r === 'string' ? r : String(r.id ?? r.name ?? '').replace(/^models\//, '');
      if (!id || /embedding|tts|image|aqa|live|audio|rerank|moderation|guardrail|monitor/i.test(id)) return undefined;
      return { spec: `${kind}:${id}`, label: id, provider: kind, tier: 'byok', vision: kind === 'gemini', note: r?.description ? String(r.description).slice(0, 160) : undefined };
    })
    .filter((x): x is ModelInfo => Boolean(x))
    .slice(0, 60);
}

const KATALOG_TTL_MS = 45_000;
let katalogCache: { kunci: string; at: number; nilai: { models: ModelInfo[]; sources: Record<string, boolean> } } | undefined;

export async function liveCatalog(settings: Settings, paksa = false): Promise<{ models: ModelInfo[]; sources: Record<string, boolean> }> {
  const kunci = [
    settings.ollamaBase,
    settings.localBase,
    settings.customBase,
    settings.customKey,
    settings.customModel,
    settings.anthropicModel,
    Number(Boolean(settings.openrouterKey)),
    Number(Boolean(settings.groqKey)),
    Number(Boolean(settings.geminiKey)),
    Number(Boolean(settings.anthropicKey)),
  ].join('|');
  if (!paksa && katalogCache && katalogCache.kunci === kunci && Date.now() - katalogCache.at < KATALOG_TTL_MS) return katalogCache.nilai;
  const nilai = await ambilKatalog(settings);
  katalogCache = { kunci, at: Date.now(), nilai };
  return nilai;
}

async function ambilKatalog(settings: Settings): Promise<{ models: ModelInfo[]; sources: Record<string, boolean> }> {
  const jobs = await Promise.all([
    pollinationsText().catch(() => [] as ModelInfo[]),
    pollinationsImage().catch(() => [] as ModelInfo[]),
    ovhList().catch(() => [] as ModelInfo[]),
    llm7List().catch(() => [] as ModelInfo[]),
    kiloList().catch(() => [] as ModelInfo[]),
    openRouterFree().catch(() => [] as ModelInfo[]),
    settings.ollamaBase ? ollamaList(settings.ollamaBase).catch(() => [] as ModelInfo[]) : Promise.resolve([] as ModelInfo[]),
    settings.localBase ? localList(settings.localBase).catch(() => [] as ModelInfo[]) : Promise.resolve([] as ModelInfo[]),
    keyedList('groq', settings.groqKey).catch(() => [] as ModelInfo[]),
    keyedList('gemini', settings.geminiKey).catch(() => [] as ModelInfo[]),
    customList(settings).catch(() => [] as ModelInfo[]),
    anthropicList(settings.anthropicKey, settings.anthropicModel).catch(() => [] as ModelInfo[]),
  ]);
  const [pt, pi, ov, l7, kl, or, ol, lc, gr, ge, cu, an] = jobs;
  const seen = new Map<string, ModelInfo>();
  for (const g of [pt, pi, ov, l7, kl, or, ol, lc, gr, ge, cu, an]) for (const m of g) seen.set(m.spec, m);
  for (const seed of SEED_MODELS) {
    const live = seen.get(seed.spec);
    seen.set(seed.spec, live ? { ...live, ...seed, label: seed.label || live.label, tier: live.tier, ctx: seed.ctx ?? live.ctx } : seed);
  }
  const models: ModelInfo[] = [];
  seen.forEach((m) => models.push(m));
  models.sort((a, b) => a.tier.localeCompare(b.tier) || a.provider.localeCompare(b.provider) || a.label.localeCompare(b.label));
  return {
    models,
    sources: {
      pollinations: pt.length > 0,
      ovh: ov.length > 0,
      llm7: l7.length > 0,
      kilo: kl.length > 0,
      openrouter: or.length > 0,
      ollama: ol.length > 0,
      local: lc.length > 0,
      groq: gr.length > 0,
      gemini: ge.length > 0,
      custom: cu.length > 0,
      anthropic: an.length > 0,
    },
  };
}

const PANEL_POOL = [`kilo:${DEFAULT_KILO_MODEL}`, 'ovh:DeepSeek-V4.1-Flash-1017', 'llm7:gpt-oss:20b'];

export function panelSpecs(settings: Settings, limit: number): string[] {
  const custom = String(process.env.SUPER_MODELS || settings.models?.panel || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const pool = custom.length ? custom : PANEL_POOL;
  return pool.slice(0, Math.max(2, limit));
}
