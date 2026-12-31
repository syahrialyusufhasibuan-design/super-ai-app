import type { Attachment, ChatRequest, ModeId, PanelShot, Settings, Source, UIMessage } from './types';
import type { PrivacyFinding } from './privacy-guard';
import type { ModelInfo } from './models';
import { KODE_KUOTA_HABIS, pakaiKuotaAi, pesanKuotaHabis } from './plan';
import { isStrictOffline, STRICT_OFFLINE_MESSAGE } from './offline-strict';

export type { PanelShot };

export interface ProviderSkipped {
  providerId: string;
  provider: string;
  model?: string;
  reason: 'circuit_open';
  retryAfterMs: number;
}

export interface StreamDone {
  chars?: number;
  cached?: boolean;
  provider?: string;
  providerId?: string;
  model?: string;
}

export interface StreamHandlers {
  onMeta?: (meta: { provider: string; providerId: string; sources: Source[]; mode: ModeId; panel?: PanelShot[]; privacy?: PrivacyFinding[] }) => void;
  /** Panel Super Mode: satu acara per model yang selesai. */
  onPanel?: (shot: PanelShot) => void;
  /** Keterangan sementara (status progres) sebelum jawaban tiba. */
  onNote?: (text: string) => void;
  onProviderSkipped?: (event: ProviderSkipped) => void;
  onDelta: (text: string) => void;
  onDone?: (info?: StreamDone) => void;
  onError: (message: string, retryAfterMs?: number) => void;
}

async function fetchServer(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  if (isStrictOffline()) throw new Error(STRICT_OFFLINE_MESSAGE);
  try {
    return await fetch(input, init);
  } catch (error) {
    if (init?.signal?.aborted || (error as Error).name === 'AbortError') throw error;
    throw new Error('Server SuperAI tidak dapat dihubungi. Jalankan jalan.bat lalu buka alamat yang ditampilkan di jendela server.');
  }
}

export async function streamChat(body: ChatRequest, h: StreamHandlers, signal: AbortSignal): Promise<void> {
  if (isStrictOffline()) {
    h.onError(STRICT_OFFLINE_MESSAGE);
    return;
  }
  const plan = body.settings?.plan === 'pro' ? 'pro' : 'free';
  if (!pakaiKuotaAi(plan).ok) {
    h.onError(pesanKuotaHabis(plan));
    return;
  }
  const res = await fetchServer('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });

  if (!res.ok) {
    const data = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    h.onError(data.error ?? `HTTP ${res.status}`, data.retryAfterMs);
    return;
  }
  const reader = res.body?.getReader();
  if (!reader) return h.onError('Aliran jawaban tidak tersedia di browser ini.');

  const dec = new TextDecoder();
  let buf = '';
  let settled = false;
  // Pengaman macet: bila penyedia berhenti mengirim data tanpa menutup koneksi, aliran diakhiri
  // dengan pesan yang jelas alih-alih tombol kirim terkunci selamanya.
  const DIAM_MS = 150_000;
  let diamTimer: ReturnType<typeof setTimeout> | undefined;
  const finish = (info?: StreamDone) => {
    if (settled) return;
    settled = true;
    if (diamTimer) clearTimeout(diamTimer);
    h.onDone?.(info);
  };
  const fail = (msg: string, retryAfterMs?: number) => {
    if (settled) return;
    settled = true;
    if (diamTimer) clearTimeout(diamTimer);
    h.onError(msg, retryAfterMs);
  };
  const pasangDiam = () => {
    if (diamTimer) clearTimeout(diamTimer);
    diamTimer = setTimeout(() => {
      if (settled) return;
      fail('Penyedia AI tidak mengirim jawaban selama 150 detik. Coba lagi atau pilih model lain.');
      void reader.cancel().catch(() => undefined);
    }, DIAM_MS);
  };
  pasangDiam();
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    pasangDiam();
    buf += dec.decode(value, { stream: true });
    let sep: number;
    while ((sep = buf.indexOf('\n\n')) >= 0) {
      const raw = buf.slice(0, sep);
      buf = buf.slice(sep + 2);
      let event = 'message';
      const dataLines: string[] = [];
      for (const line of raw.split('\n')) {
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
      }
      if (!dataLines.length) continue;
      let payload: any;
      try {
        payload = JSON.parse(dataLines.join('\n'));
      } catch {
        continue;
      }
      if (event === 'meta') h.onMeta?.(payload);
      else if (event === 'panel') h.onPanel?.(payload);
      else if (event === 'note' && typeof payload.text === 'string') h.onNote?.(payload.text);
      else if (event === 'provider_skipped') h.onProviderSkipped?.(payload);
      else if (event === 'delta' && typeof payload.text === 'string') h.onDelta(payload.text);
      else if (event === 'done') finish(payload);
      else if (event === 'error') fail(payload.message ?? 'Terjadi kesalahan', payload.retryAfterMs);
    }
  }
  finish();
}

const JALUR_BERKUOTA_AI = ['/api/chat', '/api/image', '/api/video', '/api/pixazo', '/api/enhance', '/api/audio', '/api/translate', '/api/letter', '/api/slide', '/api/animation', '/api/film', '/api/tiens-ai'];

/** Setiap panggilan AI dari peramban memakai satu jatah kuota harian paket aktif. */
function cekKuotaJalur(url: string, body: unknown): void {
  if (!JALUR_BERKUOTA_AI.some((j) => url === j || url.startsWith(`${j}?`))) return;
  const data = body as { settings?: { plan?: string }; plan?: string } | null;
  const plan = data?.settings?.plan ?? data?.plan;
  if (plan !== 'free' && plan !== 'pro') return;
  if (!pakaiKuotaAi(plan).ok) {
    const err = new Error(pesanKuotaHabis(plan)) as Error & { code?: string };
    err.code = KODE_KUOTA_HABIS;
    throw err;
  }
}

export async function postJson<T>(url: string, body: unknown, signal?: AbortSignal, timeoutMs = 60_000, extraHeaders?: Record<string, string>): Promise<T> {
  if (isStrictOffline()) throw new Error(STRICT_OFFLINE_MESSAGE);
  cekKuotaJalur(url, body);
  const ctrl = new AbortController();
  let habis = false;
  const timer = setTimeout(() => {
    habis = true;
    ctrl.abort();
  }, timeoutMs);
  const teruskan = () => ctrl.abort();
  if (signal) {
    if (signal.aborted) ctrl.abort();
    else signal.addEventListener('abort', teruskan, { once: true });
  }
  let res: Response;
  try {
    res = await fetchServer(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...extraHeaders }, body: JSON.stringify(body), signal: ctrl.signal });
  } catch (e) {
    clearTimeout(timer);
    if (habis) throw new Error(`Permintaan ke server tidak selesai dalam ${Math.round(timeoutMs / 1000)} detik. Coba lagi.`);
    throw e;
  } finally {
    signal?.removeEventListener('abort', teruskan);
  }
  clearTimeout(timer);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err: Error & { retryAfterMs?: number; browserFallback?: boolean; data?: Record<string, unknown>; status?: number } = new Error(data.error ?? `HTTP ${res.status}`);
    err.retryAfterMs = data.retryAfterMs;
    err.browserFallback = data.browserFallback;
    err.data = data;
    err.status = res.status;
    throw err;
  }
  return data as T;
}

export const genImageOne = (
  p: { prompt: string; style: string; ratio: string; seed?: number; enhance?: boolean },
  settings: Settings,
  signal?: AbortSignal,
) =>
  postJson<{
    url: string;
    seed: number;
    waitedMs: number;
    fromCache: boolean;
    bytes: number;
    engine?: 'pollinations' | 'ovh-sdxl';
    rasioNyata?: string;
    catatan?: string;
  }>('/api/image', { ...p, referrer: settings.referrer }, signal, 120_000);

/** Transkripsi server-side (whisper publik) — bekerja di browser tanpa Web Speech. */
export async function transcribeAudio(blob: Blob, filename: string, model = 'whisper-large-v3-turbo'): Promise<{ text: string; language?: string; duration?: number; waitedMs: number; model: string }> {
  const form = new FormData();
  form.append('file', blob, filename);
  form.append('model', model);
  const res = await fetchServer('/api/transcribe', { method: 'POST', body: form });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err: Error & { retryAfterMs?: number } = new Error(data.error ?? `HTTP ${res.status}`);
    err.retryAfterMs = data.retryAfterMs;
    throw err;
  }
  return data;
}

export const genStoryboard = (p: { prompt: string; ratio: string; scenes: number; secondsPerScene: number; penyusun?: 'ai' | 'lokal' }, settings: Settings) =>
  postJson<{
    title: string;
    ratio: { width: number; height: number };
    scenes: { index: number; prompt: string; narration: string; seconds: number; url: string }[];
    totalSeconds: number;
    penyusun?: 'ai' | 'lokal';
    catatan?: string;
  }>('/api/video', { ...p, settings });

export const genPixazoVideo = (p: { image: string; prompt?: string; duration?: number }, settings: Settings, signal?: AbortSignal) =>
  postJson<{ url: string; requestId?: string }>('/api/pixazo', { ...p, settings }, signal, 300_000);

export const searchWeb = (query: string, expand = false) =>
  postJson<{ query: string; provider: string; sources: (Source & { excerpt?: string })[] }>('/api/search', { query, limit: 8, expand });

export const enhancePrompt = (text: string, kind: 'image' | 'video' | 'chat', settings: Settings) =>
  postJson<{ text: string }>('/api/enhance', { text, kind, settings });

export const cloudTts = (text: string, voice: string, settings: Settings, lang = 'id') =>
  postJson<{ audio: string; bytes: number; ext: string; provider: string }>('/api/audio', { text, voice, lang, settings });

export const translateText = (
  p: { text: string; from: string; to: string; tone: 'manusiawi' | 'formal' | 'santai' },
  settings: Settings,
  signal?: AbortSignal,
) => postJson<{ text: string; from: string; to: string; tone: string }>('/api/translate', { ...p, settings }, signal, 90_000);

/** `paksa` melewatkan singgasana katalog 45 detik — dipakai tombol muat ulang di Pengaturan. */
export const fetchStatus = (settings: Settings, signal?: AbortSignal, paksa = false) => postJson<StatusResult>('/api/status', { settings, refresh: paksa }, signal, 15_000);

/** Uji koneksi nyata ke Anthropic: satu permintaan kecil ke /v1/messages. */
export const testAnthropic = (settings: Settings) =>
  postJson<{ ok: true; model: string; reply: string; ms: number; usage?: { input_tokens?: number; output_tokens?: number } }>(
    '/api/anthropic-test',
    { settings },
    undefined,
    30_000,
  );

export interface StatusResult {
  gate: { windowMs: number; text: number; image: number; audio: number; cached: number };
  freeTextModels: { name: string; vision?: boolean; description?: string }[];
  freeTextOnline: boolean;
  catalog?: { models: ModelInfo[]; sources: Record<string, boolean> };
  image: {
    ready: boolean;
    note: string;
    mesin?: { id: string; label: string; hidup: boolean; antreMs: number }[];
    cache?: {
      items: number;
      cooldownMs: number;
      cadanganCooldownMs: number;
      disk?: { items: number; panenSesi: number };
      menjemput?: number;
    };
  };
  search: { ready: boolean; note: string };
  laju?: { teks: number; gambar: number; note: string };
  capabilities: Record<string, boolean>;
  nexus?: {
    alignedWith: string;
    protocol: string;
    product: string;
    runtime: string;
    capabilities: string[];
    delivery: { durable: string[]; ephemeral: string[]; transient: string[] };
    memory: { owner: string; key: string; index: string; topics: string; injectedInto: string[]; maxChars: number };
    notAdopted: string[];
  };
  providers: Record<string, { active: boolean; label: string; models?: string[]; cooldownMs?: number }>;
}

export function attachmentsOf(files: { file: File; dataUrl?: string; text?: string }[]): Attachment[] {
  return files
    .filter((f) => Boolean(f.dataUrl || f.text))
    .map((f) => ({ name: f.file.name, mime: f.file.type, dataUrl: f.dataUrl ?? '', text: f.text }));
}

export function buildApiMessages(messages: UIMessage[]) {
  return messages.map((m) => ({ role: m.role, content: m.content }));
}
