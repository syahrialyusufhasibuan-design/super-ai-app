import { createHash } from 'node:crypto';
import { cacheGet, cacheSet, retryAfterMs, QuotaError } from './gate';
import { splitSpec, visionModel } from './models';
import type { ModelProvider } from './models';
import { readPage, readableLink, webSearch } from './search';
import { DEFAULT_SETTINGS } from './types';
import { normalizeAnthropicModel } from './anthropic-models';
import { KILO_BASE, DEFAULT_KILO_MODEL, normalizeKiloModel } from './kilo';
import type { Settings, Source } from './types';
import { pakaiKuotaAi, pesanKuotaHabis } from './plan';
import { mergePrivacyFindings, redactPrivacy, type PrivacyFinding } from './privacy-guard';
import { isStrictOffline, STRICT_OFFLINE_MESSAGE } from './offline-strict';

export { KILO_BASE, DEFAULT_KILO_MODEL };

/**
 * Kunci dari .env dipakai bila pengguna belum mengisi sendiri, sehingga satu deployment
 * bisa melayani model tambahan tanpa menyuruh setiap pengguna menempel kunci.
 */
function envOverlay(s: Settings): Settings {
  const e = process.env;
  if (
    !e.OPENROUTER_API_KEY &&
    !e.GEMINI_API_KEY &&
    !e.GROQ_API_KEY &&
    !e.CUSTOM_API_KEY &&
    !e.ANTHROPIC_API_KEY
  )
    return s;
  return {
    ...s,
    openrouterKey: s.openrouterKey || e.OPENROUTER_API_KEY || '',
    geminiKey: s.geminiKey || e.GEMINI_API_KEY || e.GOOGLE_API_KEY || '',
    groqKey: s.groqKey || e.GROQ_API_KEY || '',
    customBase: s.customBase || e.CUSTOM_BASE_URL || '',
    customKey: s.customKey || e.CUSTOM_API_KEY || '',
    customModel: s.customModel || e.CUSTOM_MODEL || '',
    anthropicKey: s.anthropicKey || e.ANTHROPIC_API_KEY || '',
  };
}

/** Permintaan bisa datang tanpa blok pengaturan — selalu lengkapi dengan bawaan. */
export function withDefaults(s?: Partial<Settings> | null): Settings {
  const merged = { ...DEFAULT_SETTINGS, ...(s ?? {}) };
  return envOverlay({
    ...merged,
    anthropicModel: normalizeAnthropicModel(merged.anthropicModel),
    kiloModel: normalizeKiloModel(merged.kiloModel),
  });
}

export type Role = 'system' | 'user' | 'assistant';
export interface Part {
  type: 'text';
  text: string;
}
export interface ImagePart {
  type: 'image_url';
  image_url: { url: string };
}
export interface Msg {
  role: Role;
  content: string | (Part | ImagePart)[];
}
export interface Cfg {
  temperature: number;
  maxTokens: number;
  /** Jawaban pendek & pasti (loop agen): penalaran model gratis ditekan agar tidak kehabisan anggaran jawaban. */
  lean?: boolean;
}

/** Samarkan data sensitif di semua pesan sebelum dikirim ke penyedia AI. */
export function redactMessagesForAi(messages: Msg[]): { messages: Msg[]; findings: PrivacyFinding[] } {
  const findings: PrivacyFinding[] = [];
  const out = messages.map((m) => {
    if (typeof m.content === 'string') {
      const result = redactPrivacy(m.content);
      if (!result.findings.length) return m;
      findings.push(...result.findings);
      return { ...m, content: result.text };
    }
    let changed = false;
    const content = m.content.map((p) => {
      if (p.type !== 'text') return p;
      const result = redactPrivacy(p.text);
      if (!result.findings.length) return p;
      changed = true;
      findings.push(...result.findings);
      return { ...p, text: result.text };
    });
    return changed ? { ...m, content } : m;
  });
  return { messages: out, findings: mergePrivacyFindings(findings) };
}
export type Gen = (messages: Msg[], cfg: Cfg, signal?: AbortSignal) => AsyncGenerator<string>;

export interface ProviderRun {
  id: string;
  label: string;
  model?: string;
  vision: boolean;
  gen: Gen;
}

export interface ProviderSkip {
  providerId: string;
  provider: string;
  model?: string;
  reason: 'circuit_open';
  retryAfterMs: number;
}

export class CircuitOpenError extends Error {
  readonly providerId: string;
  readonly retryAfterMs: number;
  constructor(providerId: string, retryAfterMs: number) {
    super(
      `Penyedia ${providerId} sedang dilewati sementara; coba lagi ${Math.ceil(Math.max(0, retryAfterMs) / 1000)} detik.`,
    );
    this.name = 'CircuitOpenError';
    this.providerId = providerId;
    this.retryAfterMs = Math.max(0, retryAfterMs);
  }
}

const CIRCUIT_THRESHOLD = 3;
const CIRCUIT_COOLDOWN_MS = 45_000;
const CIRCUIT_PROBE_RETRY_MS = 1_000;

type CircuitStatus = 'closed' | 'open' | 'half-open';
interface CircuitState {
  status: CircuitStatus;
  failures: number;
  openedAt: number;
  probe: boolean;
  touchedAt: number;
}
interface CircuitPermit {
  key: string;
  state: CircuitState;
  halfOpen: boolean;
  settled: boolean;
}
const circuits = new Map<string, CircuitState>();

function circuitIdentity(s: Settings, providerId: string): string {
  let endpoint = '';
  let credential = '';
  switch (providerId) {
    case 'ollama':
      endpoint = s.ollamaBase;
      break;
    case 'local':
      endpoint = s.localBase;
      break;
    case 'groq':
      endpoint = 'https://api.groq.com/openai/v1';
      credential = s.groqKey;
      break;
    case 'openrouter':
      endpoint = 'https://openrouter.ai/api/v1';
      credential = s.openrouterKey;
      break;
    case 'gemini':
      endpoint = 'https://generativelanguage.googleapis.com/v1beta';
      credential = s.geminiKey;
      break;
    case 'anthropic':
      endpoint = 'https://api.anthropic.com/v1';
      credential = s.anthropicKey;
      break;
    case 'custom':
      endpoint = s.customBase;
      credential = s.customKey;
      break;
    case 'ovh':
      endpoint = OVH_BASE;
      break;
    case 'llm7':
      endpoint = LLM7_BASE;
      break;
    case 'kilo':
      endpoint = KILO_BASE;
      break;
    case 'pollinations':
      endpoint = POLLINATIONS_TEXT;
      break;
  }
  const digest = createHash('sha256').update(
    JSON.stringify([endpoint.trim().replace(/\/+$/, ''), credential]),
  ).digest('hex');
  return `${providerId}:${digest}`;
}

function acquireCircuit(key: string, providerId: string): CircuitPermit {
  let state = circuits.get(key);
  if (!state) {
    if (circuits.size >= 256) {
      const oldest = Array.from(circuits.entries()).sort(
        (a, b) => a[1].touchedAt - b[1].touchedAt,
      )[0];
      if (oldest) circuits.delete(oldest[0]);
    }
    state = { status: 'closed', failures: 0, openedAt: 0, probe: false, touchedAt: Date.now() };
    circuits.set(key, state);
  }
  state.touchedAt = Date.now();
  if (state.status === 'open') {
    const remaining = CIRCUIT_COOLDOWN_MS - (Date.now() - state.openedAt);
    if (remaining > 0) throw new CircuitOpenError(providerId, remaining);
    state.status = 'half-open';
    state.openedAt = 0;
  }
  if (state.status === 'half-open') {
    if (state.probe) throw new CircuitOpenError(providerId, CIRCUIT_PROBE_RETRY_MS);
    state.probe = true;
    return { key, state, halfOpen: true, settled: false };
  }
  return { key, state, halfOpen: false, settled: false };
}

function settleCircuit(permit: CircuitPermit, outcome: 'success' | 'failure' | 'neutral'): void {
  if (permit.settled) return;
  permit.settled = true;
  const { key, state } = permit;
  if (circuits.get(key) !== state) return;
  if (permit.halfOpen) {
    if (state.status !== 'half-open' || !state.probe) return;
    state.probe = false;
    if (outcome === 'success') {
      state.status = 'closed';
      state.failures = 0;
    } else if (outcome === 'failure') {
      state.status = 'open';
      state.failures = CIRCUIT_THRESHOLD;
      state.openedAt = Date.now();
    }
    return;
  }
  if (state.status !== 'closed') return;
  if (outcome === 'success') state.failures = 0;
  else if (outcome === 'failure') {
    state.failures += 1;
    if (state.failures >= CIRCUIT_THRESHOLD) {
      state.status = 'open';
      state.openedAt = Date.now();
    }
  }
}

function isUserAbort(signal?: AbortSignal): boolean {
  if (!signal?.aborted) return false;
  return (signal.reason as { name?: string } | undefined)?.name !== 'TimeoutError';
}

function isCircuitFailure(error: unknown, signal?: AbortSignal): boolean {
  if (error instanceof QuotaError || isUserAbort(signal)) return false;
  if (error instanceof ProviderHttpError) return error.status >= 500 && error.status <= 599;
  if (error instanceof CircuitOpenError) return false;
  const name = error instanceof Error ? error.name : '';
  if (/^(CanceledError|CancelledError)$/.test(name)) return false;
  const message = error instanceof Error ? error.message : String(error);
  const status = /^HTTP (\d{3})\b/.exec(message)?.[1];
  if (status) return Number(status) >= 500 && Number(status) <= 599;
  if (
    /jawaban kosong|balasan kosong|respons kosong|empty response|no content|hanya sempat bernalar/i.test(message)
  )
    return false;
  if (
    /invalid api key|api key|unauthorized|forbidden|credit|payment|content policy|safety|moderation|menolak topik|model.*(?:not found|does not exist|not supported|unknown|invalid)|unknown model|invalid model|konfigurasi|configuration|not configured|missing.*(?:key|model|endpoint)/i.test(message)
  )
    return false;
  return (
    name === 'TimeoutError' ||
    name === 'AbortError' ||
    (error instanceof TypeError && /fetch|network|load failed/i.test(message)) ||
    /fetch failed|network|socket|terminated|ECONN|ENOTFOUND|EAI_AGAIN|UND_ERR|waktu permintaan penyedia habis/i.test(
      message,
    )
  );
}

function withCircuit(gen: Gen, key: string, providerId: string): Gen {
  return async function* (messages, cfg, signal) {
    const permit = acquireCircuit(key, providerId);
    let textStarted = false;
    try {
      for await (const chunk of gen(messages, cfg, signal)) {
        if (!textStarted && chunk.trim()) {
          textStarted = true;
          settleCircuit(permit, 'success');
        }
        yield chunk;
      }
    } catch (e) {
      settleCircuit(permit, isCircuitFailure(e, signal) ? 'failure' : 'neutral');
      throw e;
    } finally {
      settleCircuit(permit, 'neutral');
    }
  };
}

const POLLINATIONS_TEXT = 'https://text.pollinations.ai/openai';
const POLLINATIONS_MODELS = 'https://text.pollinations.ai/models';
export const DEFAULT_MODEL = 'openai-fast';
/** API publik yang menerima permintaan tanpa kunci (diperbarui Des 2026). */
export const OVH_BASE = 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1';
export const LLM7_BASE = 'https://api.llm7.io/v1';
// Model default diperbarui mengikuti ketersediaan nyata (Des 2026): gpt-oss-120b kena 429 massal
// di OVH dan DeepSeek-V4-Flash-0731 sudah tidak ada di LLM7.
export const DEFAULT_OVH_MODEL = 'DeepSeek-V4.1-Flash-1017';
export const DEFAULT_LLM7_MODEL = 'gpt-oss:20b';
/** Nilai lama yang tersimpan di perangkat pengguna dan sudah tidak bisa dipakai. */
const OVH_MODEL_LAMA = new Set(['gpt-oss-120b']);
const LLM7_MODEL_LAMA = new Set(['DeepSeek-V4-Flash-0731']);
function ovhModelEfektif(s: Settings): string {
  const m = (s.ovhModel || '').trim();
  return m && !OVH_MODEL_LAMA.has(m) ? m : DEFAULT_OVH_MODEL;
}
function llm7ModelEfektif(s: Settings): string {
  const m = (s.llm7Model || '').trim();
  return m && !LLM7_MODEL_LAMA.has(m) ? m : DEFAULT_LLM7_MODEL;
}
/** Model OVH yang menerima gambar — dipakai untuk analisis gambar tanpa kunci. */
export const OVH_VISION_MODEL = 'Qwen2.5-VL-72B-Instruct';

function timeoutSignal(signal: AbortSignal | undefined, ms: number) {
  const ctrl = new AbortController();
  const onAbort = () => ctrl.abort(signal?.reason);
  const timer = setTimeout(
    () => ctrl.abort(new DOMException('Waktu permintaan penyedia habis.', 'TimeoutError')),
    ms,
  );
  if (signal?.aborted) onAbort();
  else signal?.addEventListener('abort', onAbort, { once: true });
  return {
    sig: ctrl.signal,
    release: () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    },
  };
}

async function readErr(res: Response): Promise<string> {
  let body = '';
  try {
    body = (await res.text()).slice(0, 300);
  } catch {
    /* noop */
  }
  return `HTTP ${res.status} ${res.statusText}${body ? ` — ${body}` : ''}`;
}

class ProviderHttpError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'ProviderHttpError';
    this.status = status;
  }
}

/**
 * Penyedia gratis menolak 429/402 saat jatah per IP habis. Antrean lokal dimundurkan
 * sesuai hitungan mereka supaya klik berikutnya menunggu, bukan membuang panggilan baru.
 * `kind` diisi untuk penyedia tanpa kunci saja — kuota milik pengguna sendiri tidak boleh menahan antrean global.
 */
/** Baris `data:` gaya OpenAI / Gemini (alt=sse) → potongan teks. */
async function* sseText(res: Response): AsyncGenerator<string> {
  const reader = res.body?.getReader();
  if (!reader) return;
  const dec = new TextDecoder();
  let buf = '';
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let nl: number;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === '[DONE]') {
        if (payload === '[DONE]') return;
        continue;
      }
      let json: any;
      try {
        json = JSON.parse(payload);
      } catch {
        continue;
      }
      const openai =
        json.choices?.[0]?.delta?.content ?? json.choices?.[0]?.message?.content ?? '';
      const geminiParts: any[] = json.candidates?.[0]?.content?.parts ?? [];
      const gemini = geminiParts.map((p) => p.text ?? '').join('');
      const text = typeof openai === 'string' && openai ? openai : gemini;
      if (text) yield text;
    }
  }
}

/** Generator Anthropic Claude (messages format `role`-nya kita map ke `user`/`assistant`, system jadi header). */
const anthropicGen =
  (key: string, model: string): Gen =>
  async function* (messages, cfg, signal) {
    const { sig, release } = timeoutSignal(signal, 120_000);
    try {
      const system = messages
        .filter((m) => m.role === 'system')
        .map((m) => (typeof m.content === 'string' ? m.content : ''))
        .join('\n');
      const body = JSON.stringify({
        model,
        messages: messages
          .filter((m) => m.role !== 'system')
          .map((m) => ({
            role: m.role === 'assistant' ? 'assistant' : 'user',
            content:
              typeof m.content === 'string'
                ? [{ type: 'text', text: m.content }]
                : m.content.map((p) => {
                    if (p.type === 'text') return { type: 'text', text: (p as Part).text };
                    const url = String((p as ImagePart).image_url?.url || '');
                    const mime = /^data:([^;]+);/.exec(url)?.[1] || 'image/png';
                    const data = url.includes(',') ? url.split(',')[1] : '';
                    return data
                      ? { type: 'image', source: { type: 'base64', media_type: mime, data } }
                      : { type: 'text', text: '[gambar tidak terbaca]' };
                  }),
          })),
        stream: true,
        max_tokens: cfg.maxTokens,
        ...(system ? { system } : {}),
      });
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': key,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        signal: sig,
        body,
      });
      if (!res.ok) throw new ProviderHttpError(res.status, await readErr(res));
      const reader = res.body?.getReader();
      if (!reader) throw new Error('Aliran jawaban tidak tersedia.');
      const dec = new TextDecoder();
      let buf = '';
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (!payload) continue;
          try {
            const block = JSON.parse(payload);
            const text = (block.type === 'content_block_delta'
              ? block.delta?.text
              : block.delta?.text) ?? '';
            if (text) yield text;
          } catch {
            /* baris stream yang bukan data JSON dilewati */
          }
        }
      }
    } finally {
      release();
    }
  };

const openaiCompat =
  (
    baseURL: string,
    headers: Record<string, string>,
    model: string,
    ms = 120_000,
  ): Gen =>
  async function* (messages, cfg, signal) {
    const { sig, release } = timeoutSignal(signal, ms);
    try {
      const res = await fetch(`${baseURL}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        signal: sig,
        body: JSON.stringify({
          model,
          messages,
          stream: true,
          temperature: cfg.temperature,
          max_tokens: cfg.maxTokens,
        }),
      });
      if (!res.ok) throw new ProviderHttpError(res.status, await readErr(res));
      yield* sseText(res);
    } finally {
      release();
    }
  };

const pollinationsGen =
  (settings: Settings, model = DEFAULT_MODEL): Gen =>
  async function* (messages, cfg, signal) {
    const { sig, release } = timeoutSignal(signal, 120_000);
    try {
      const res = await fetch(POLLINATIONS_TEXT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: sig,
        body: JSON.stringify({
          model,
          messages,
          stream: false,
          temperature: cfg.temperature,
          max_tokens: cfg.maxTokens,
          ...(cfg.lean ? { reasoning_effort: 'low' } : {}),
          referrer: settings.referrer || 'super-ai-app',
        }),
      });
      if (!res.ok) throw new ProviderHttpError(res.status, await readErr(res));
      const raw = await res.text();
      let data: { choices?: { message?: { content?: string; reasoning?: string } }[]; error?: unknown; message?: string } | null =
        null;
      try {
        data = JSON.parse(raw);
      } catch {
        /* penyedia kadang membalas teks biasa */
      }
      const msg = data?.choices?.[0]?.message;
      const text = typeof msg?.content === 'string' ? msg.content : '';
      if (text) {
        yield text;
        return;
      }
      const inner = String(
        (data as { error?: { message?: string } })?.error?.message ??
        (data as { error?: string })?.error ??
        (data as { message?: string })?.message ??
        raw,
      ).slice(0, 200);
      const reasoned = typeof msg?.reasoning === 'string' ? msg.reasoning.length : 0;
      throw new Error(
        reasoned
          ? `Penyedia gratis hanya sempat bernalar (${reasoned} karakter) tanpa mengirim jawaban — minta bagian yang lebih pendek`
          : `Penyedia gratis mengirim jawaban kosong: ${inner}`,
      );
    } finally {
      release();
    }
  };

const ollamaGen =
  (base: string, model: string): Gen =>
  async function* (messages, cfg, signal) {
    const { sig, release } = timeoutSignal(signal, 300_000);
    try {
      const payload = messages.map((m) => {
        if (typeof m.content === 'string') return { role: m.role, content: m.content };
        const text = m.content.filter((p) => p.type === 'text').map((p) => (p as Part).text).join('\n');
        const images = m.content
          .filter((p) => p.type === 'image_url')
          .map((p) => String((p as ImagePart).image_url.url).split(',')[1])
          .filter(Boolean);
        return images.length ? { role: m.role, content: text, images } : { role: m.role, content: text };
      });
      const res = await fetch(`${base.replace(/\/$/, '')}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: sig,
        body: JSON.stringify({
          model,
          messages: payload,
          stream: true,
          options: { temperature: cfg.temperature, num_predict: cfg.maxTokens },
        }),
      });
      if (!res.ok) throw new ProviderHttpError(res.status, await readErr(res));
      const reader = res.body?.getReader();
      if (!reader) return;
      const dec = new TextDecoder();
      let buf = '';
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          // Baris NDJSON terpotong di tengah jaringan jangan sampai menggugurkan balasan lokal yang sudah mengalir.
          let json: any;
          try {
            json = JSON.parse(line);
          } catch {
            continue;
          }
          if (json.error) throw new Error(String(json.error));
          const text = json.message?.content ?? json.response ?? '';
          if (text) yield text;
        }
      }
    } finally {
      release();
    }
  };

const geminiGen =
  (key: string, model: string): Gen =>
  async function* (messages, cfg, signal) {
    const { sig, release } = timeoutSignal(signal, 120_000);
    try {
      const system = messages
        .filter((m) => m.role === 'system')
        .map((m) => (typeof m.content === 'string' ? m.content : ''))
        .join('\n');
      const contents = messages
        .filter((m) => m.role !== 'system')
        .map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts:
            typeof m.content === 'string'
              ? [{ text: m.content }]
              : m.content.map(
                (p) =>
                  p.type === 'text'
                    ? { text: p.text }
                    : {
                        inline_data: {
                          mime_type:
                            String(p.image_url.url).slice(5).split(';')[0] || 'image/png',
                          data: String(p.image_url.url).split(',')[1],
                        },
                      },
                ),
        }));
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse&key=${encodeURIComponent(key)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: sig,
        body: JSON.stringify({
          contents,
          ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
          generationConfig: { temperature: cfg.temperature, maxOutputTokens: cfg.maxTokens },
        }),
      });
      if (!res.ok) throw new ProviderHttpError(res.status, await readErr(res));
      yield* sseText(res);
    } finally {
      release();
    }
  };

function stripImages(messages: Msg[]): Msg[] {
  return messages.map(
    (m) =>
      typeof m.content === 'string'
        ? m
        : { role: m.role, content: m.content.filter((p) => p.type === 'text') as Part[] },
  );
}

function buildRun(s: Settings, provider: ModelProvider, model: string): ProviderRun | undefined {
  switch (provider) {
    case 'ollama':
      return s.ollamaBase && model
        ? {
            id: 'ollama',
            label: `Ollama lokal · ${model}`,
            model,
            vision: true,
            gen: ollamaGen(s.ollamaBase, model),
          }
        : undefined;
    case 'local':
      return s.localBase && model
        ? { id: 'local', label: `Server lokal · ${model}`, model, vision: true, gen: openaiCompat(s.localBase, {}, model) }
        : undefined;
    case 'anthropic':
      return s.anthropicKey
        ? {
            id: 'anthropic',
            label: `Anthropic Claude · ${model}`,
            model,
            vision: visionModel('anthropic', model),
            gen: anthropicGen(s.anthropicKey, model),
          }
        : undefined;
    case 'custom':
      return s.customBase && s.customKey && s.customModel
        ? {
            id: 'custom',
            label: `Endpoint kustom · ${s.customModel}`,
            model: s.customModel,
            vision: true,
            gen: openaiCompat(s.customBase, { Authorization: `Bearer ${s.customKey}` }, s.customModel),
          }
        : undefined;
    case 'ovh':
    case 'llm7':
    case 'kilo': {
      const keyless = {
        ovh: { base: OVH_BASE, label: 'OVH publik' },
        llm7: { base: LLM7_BASE, label: 'LLM7 publik' },
        kilo: { base: KILO_BASE, label: 'Kilo Gateway' },
      }[provider];
      return {
        id: provider,
        label: `${keyless.label} · ${model} (tanpa kunci)`,
        model,
        vision: visionModel(provider, model),
        gen: openaiCompat(keyless.base, {}, model, 120_000),
      };
    }
    case 'groq':
      return s.groqKey
        ? {
            id: 'groq',
            label: `Groq · ${model}`,
            model,
            vision: true,
            gen: openaiCompat('https://api.groq.com/openai/v1', { Authorization: `Bearer ${s.groqKey}` }, model),
          }
        : undefined;
    case 'openrouter':
      return s.openrouterKey
        ? {
            id: 'openrouter',
            label: `OpenRouter · ${model}`,
            model,
            vision: true,
            gen: openaiCompat(
              'https://openrouter.ai/api/v1',
              {
                Authorization: `Bearer ${s.openrouterKey}`,
                'HTTP-Referer': 'http://localhost:3000',
                'X-Title': 'SuperAI Studio',
              },
              model,
            ),
          }
        : undefined;
    case 'gemini':
      return s.geminiKey
        ? {
            id: 'gemini',
            label: `Google Gemini · ${model}`,
            model,
            vision: true,
            gen: geminiGen(s.geminiKey, model),
          }
        : undefined;
    case 'pollinations':
      return {
        id: 'pollinations',
        label: `Pollinations · ${model} (tanpa kunci)`,
        model,
        vision: false,
        gen: pollinationsGen(s, model),
      };
  }
}

/**
 * Rantai penyedia. `spec` ('provider:model') diletakkan paling depan sebagai pilihan pengguna,
 * sisanya tetap ikut sebagai penahan — pengguna tidak boleh mentok hanya karena satu penyedia mogok.
 */
export function listProviders(s: Settings, spec?: string): ProviderRun[] {
  const want = (id: Settings['provider']) => s.provider === 'auto' || s.provider === id;
  const runs: ProviderRun[] = [];
  const push = (r?: ProviderRun) => {
    if (r && !runs.some((x) => x.id === r.id && x.model === r.model)) {
      runs.push({ ...r, gen: withCircuit(r.gen, circuitIdentity(s, r.id), r.id) });
    }
  };

  const pinned = spec ? splitSpec(spec) : undefined;
  if (pinned) push(buildRun(s, pinned.provider, pinned.id));

  if (want('ollama') && s.ollamaModel) push(buildRun(s, 'ollama', s.ollamaModel));
  if (want('local') && s.localModel) push(buildRun(s, 'local', s.localModel));
  if (want('groq')) push(buildRun(s, 'groq', s.groqModel));
  if (want('openrouter')) push(buildRun(s, 'openrouter', s.openrouterModel));
  if (want('gemini')) push(buildRun(s, 'gemini', s.geminiModel));
  if (want('anthropic')) push(buildRun(s, 'anthropic', s.anthropicModel));
  if (want('custom')) push(buildRun(s, 'custom', s.customModel));
  // Kilo Gateway: 200 permintaan/jam per IP tanpa kunci (terverifikasi Des 2026) — mesin gratis utama.
  if (want('kilo')) push(buildRun(s, 'kilo', normalizeKiloModel(pinned?.provider === 'kilo' ? pinned.id : s.kiloModel)));
  if (want('ovh')) {
    push(buildRun(s, 'ovh', pinned?.provider === 'ovh' ? pinned.id : ovhModelEfektif(s)));
    // Model vision publik: hanya ikut bila lampiran gambar memang butuh.
    push(buildRun(s, 'ovh', OVH_VISION_MODEL));
  }
  if (want('llm7'))
    push(buildRun(s, 'llm7', pinned?.provider === 'llm7' ? pinned.id : llm7ModelEfektif(s)));
  if (want('pollinations'))
    push(buildRun(s, 'pollinations', pinned?.provider === 'pollinations' ? pinned.id : DEFAULT_MODEL));

  return runs;
}

export interface PreparedChat {
  candidates: ProviderRun[];
  messages: Msg[];
  cfg: Cfg;
  sources: Source[];
  /** Data sensitif yang disamarkan dari pesan sebelum dikirim ke penyedia. */
  privacy: PrivacyFinding[];
}

/**
 * Mesin lokal adalah satu-satunya yang benar-benar tanpa batas. Bila Ollama atau LM Studio sedang
 * berjalan tapi penggunanya belum memilih model, model pertama yang terdaftar dipakai otomatis —
 * dicek ulang paling sering 2 menit sekali per basis supaya tidak menembak port yang mati tiap pesan.
 */
const jedaLokal = new Map<string, { at: number; model?: string }>();

async function daftarLokal(url: string): Promise<string[]> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(3000), cache: 'no-store' });
    if (!res.ok) return [];
    const data = await res.json();
    const rows: any[] = data?.models ?? data?.data ?? [];
    return rows.map((m) => String(m?.name ?? m?.id ?? '')).filter(Boolean);
  } catch {
    return [];
  }
}

async function modelLokalPertama(base: string, path: string): Promise<string> {
  const cache = jedaLokal.get(base);
  if (cache && Date.now() - cache.at < 120_000) return cache.model ?? '';
  const model =
    (await daftarLokal(`${base.replace(/\/$/, '')}${path}`))[0] ?? '';
  jedaLokal.set(base, { at: Date.now(), model });
  return model;
}

async function mesinLokalOtomatis(s: Settings): Promise<Settings> {
  const out = { ...s };
  if (!out.ollamaModel && out.ollamaBase)
    out.ollamaModel = await modelLokalPertama(out.ollamaBase, '/api/tags');
  if (!out.localModel && out.localBase)
    out.localModel = await modelLokalPertama(out.localBase, '/models');
  return out;
}

export async function prepareChat(opts: {
  messages: Msg[];
  settings?: Partial<Settings>;
  vision?: boolean;
  enableSearch?: boolean;
  lean?: boolean;
  /** 'provider:model' yang dipilih untuk mode ini; kosong = rantai bawaan. */
  spec?: string;
}): Promise<PreparedChat> {
  const settings = await mesinLokalOtomatis(withDefaults(opts.settings));
  // Penjaga privasi: samarkan kunci API, kata sandi, dan data pribadi sebelum pencarian web
  // maupun pengiriman ke penyedia AI.
  const redacted = redactMessagesForAi(opts.messages);
  let messages = redacted.messages;
  let sources: Source[] = [];

  const last = [...messages].reverse().find((m) => m.role === 'user');
  const q =
    typeof last?.content === 'string'
      ? last.content
      : ((last?.content as (Part | ImagePart)[] | undefined) ?? [])
          .map((p) => (p.type === 'text' ? p.text : ''))
          .join(' ');

  if (opts.enableSearch && q.trim()) {
    const found = await webSearch(q.slice(0, 160), 6);
    sources = found.sources;
    if (sources.length) {
      // Cuplikan mesin pencari sering dangkal: isi 2 halaman teratas diambil penuh agar fakta benar-benar terkutip.
      const readable = sources.filter((s) => readableLink(s.url)).slice(0, 2);
      const deep = await Promise.all(
        readable.map(async (s) => ({ url: s.url, text: await readPage(s.url, 1200) })),
      );
      const bodies = deep
        .filter((d) => d.text.length > 120)
        .map((d) => `--- isi ${d.url} ---\n${d.text}`)
        .join('\n\n');
      const context = sources
        .map((s, i) => `[${i + 1}] ${s.title} — ${s.url}\n${s.snippet}`)
        .join('\n\n');
      messages = [
        {
          role: 'system',
          content: `Kamu punya hasil pencarian web real-time (sumber: ${found.provider}) untuk "${q.slice(0, 160)}":\n\n${context}${bodies ? `\n\n${bodies}` : ''}\n\nPrioritaskan fakta dari hasil pencarian, kutip dengan nomor seperti [1], dan nyatakan bila sumber saling bertentangan.`,
        },
        ...messages,
      ];
    }
  }

  const runs = candidatesOf(settings, Boolean(opts.vision), opts.spec);
  return {
    candidates: runs,
    messages: runs[0].vision ? messages : stripImages(messages),
    cfg: { temperature: settings.temperature, maxTokens: settings.maxTokens, lean: opts.lean },
    sources,
    privacy: redacted.findings,
  };
}

function candidatesOf(settings: Settings, vision: boolean, spec?: string): ProviderRun[] {
  let runs = listProviders(settings, spec);
  if (vision) runs = runs.filter((r) => r.vision);
  if (!runs.length)
    throw new Error(
      vision
        ? 'Analisis gambar butuh model vision. Nyalakan Ollama lokal (llava / qwen2.5-vl), LM Studio, atau isi kunci Gemini / Groq / OpenRouter di Pengaturan — ketiganya punya tier gratis.'
        : 'Belum ada penyedia aktif. Buka Pengaturan dan aktifkan minimal satu penyedia.',
    );
  return runs;
}

/** Untuk tugas internal (skrip video, perbaikan prompt). Cache + fallback antar penyedia. */
export async function quickText(
  prompt: string,
  settingsIn?: Partial<Settings>,
  system?: string,
  signal?: AbortSignal,
  timeoutMs = 90_000,
): Promise<string> {
  if (signal?.aborted) throw new Error('Permintaan AI dibatalkan.');
  if (isStrictOffline()) throw new Error(STRICT_OFFLINE_MESSAGE);
  const settings = withDefaults(settingsIn);
  // Penjaga privasi untuk semua studio yang memakai quickText langsung dari peramban.
  const safePrompt = redactPrivacy(prompt).text;
  const safeSystem = system ? redactPrivacy(system).text : undefined;
  const messages: Msg[] = [
    ...(safeSystem ? [{ role: 'system' as Role, content: safeSystem }] : []),
    { role: 'user' as Role, content: safePrompt },
  ];
  const key = { prompt: safePrompt, system: safeSystem };
  const hit = cacheGet('quick', key);
  if (hit) return hit;

  // Di peramban, panggilan quickText ikut memakai jatah kuota AI paket aktif. Di server tidak dihitung.
  const plan = settings.plan === 'pro' ? 'pro' : 'free';
  if (!pakaiKuotaAi(plan).ok) throw new Error(pesanKuotaHabis(plan));

  const runs = listProviders(settings);
  // Panggilan internal boleh minta jawaban panjang (storyboard video); batas lama 1200 memotong adegan.
  const cfg: Cfg = { temperature: settings.temperature, maxTokens: Math.min(settings.maxTokens, 8000) };
  const ctrl = new AbortController();
  const onAbort = () => ctrl.abort();
  if (signal) {
    if (signal.aborted) ctrl.abort();
    else signal.addEventListener('abort', onAbort, { once: true });
  }
  const timer = setTimeout(() => {
    if (!ctrl.signal.aborted) ctrl.abort(new DOMException('Waktu permintaan AI habis.', 'TimeoutError'));
  }, timeoutMs);
  let lastError = '';
  try {
    for (const run of runs) {
      if (ctrl.signal.aborted) break;
      try {
        let out = '';
        for await (const chunk of run.gen(stripImages(messages), cfg, ctrl.signal)) out += chunk;
        if (out.trim()) {
          cacheSet('quick', key, out);
          return out;
        }
        lastError = 'Balasan kosong';
      } catch (e) {
        if (signal?.aborted) throw new Error('Permintaan AI dibatalkan.');
        if (ctrl.signal.aborted) throw new Error('Waktu permintaan AI habis. Coba lagi.');
        lastError = e instanceof Error ? e.message : String(e);
      }
    }
    if (signal?.aborted) throw new Error('Permintaan AI dibatalkan.');
    if (ctrl.signal.aborted) throw new Error('Waktu permintaan AI habis. Coba lagi.');
    throw new Error(lastError || 'Semua penyedia gagal');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

export async function freeModels() {
  try {
    const { sig, release } = timeoutSignal(undefined, 8000);
    const res = await fetch(POLLINATIONS_MODELS, { signal: sig, cache: 'no-store' });
    release();
    if (!res.ok) return { online: false, models: [DEFAULT_MODEL] };
    const data = await res.json();
    const models = Array.isArray(data)
      ? data.map((d: any) => ({
          name: d.name,
          vision: !!d.vision,
          audio: !!d.audio,
          description: d.description,
        }))
      : [];
    return {
      online: true,
      models: models.length
        ? models
        : [{ name: DEFAULT_MODEL, vision: false, audio: false }],
    };
  } catch {
    return { online: false, models: [{ name: DEFAULT_MODEL, vision: false, audio: false }] };
  }
}

export async function ollamaModels(base: string): Promise<string[]> {
  try {
    const { sig, release } = timeoutSignal(undefined, 4000);
    const res = await fetch(`${base.replace(/\/$/, '')}/api/tags`, { signal: sig });
    release();
    if (!res.ok) return [];
    const data = await res.json();
    return (data.models ?? []).map((m: any) => m.name);
  } catch {
    return [];
  }
}

export { POLLINATIONS_TEXT, retryAfterMs };
