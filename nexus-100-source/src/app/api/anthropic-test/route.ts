import { NextRequest } from 'next/server';
import { withDefaults } from '@/lib/providers';
import { bodyJson } from '@/lib/server-utils';
import { rateLimit, tooMany } from '@/lib/rateLimit';
import type { Settings } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const TIMEOUT_MS = 20_000;

interface AnthropicReply {
  content?: { type?: string; text?: string }[];
  model?: string;
  usage?: { input_tokens?: number; output_tokens?: number };
  error?: { message?: string; type?: string };
}

/** Uji koneksi nyata ke Anthropic: satu permintaan kecil ke /v1/messages (tanpa streaming). */
export async function POST(req: NextRequest) {
  const rl = rateLimit(req, 'anthropic-test', 30);
  if (!rl.ok) return tooMany(rl.retryAfterSec);
  const parsed = await bodyJson<{ settings?: Partial<Settings> }>(req);
  if (!parsed.ok) return Response.json({ error: parsed.message }, { status: 400 });

  // withDefaults sudah memilih model bawaan dan mengganti ID model yang pensiun.
  const s = withDefaults(parsed.data.settings);
  const key = s.anthropicKey?.trim();
  if (!key) {
    return Response.json({ error: 'Kunci Claude belum diisi. Tempel kunci API Anthropic lalu uji lagi.' }, { status: 400 });
  }
  const model = s.anthropicModel;
  const started = Date.now();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);

  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': key,
        'anthropic-version': '2023-06-01',
      },
      signal: ctrl.signal,
      body: JSON.stringify({
        model,
        max_tokens: 16,
        system: 'You are a connection test. Answer briefly.',
        messages: [{ role: 'user', content: 'Reply with exactly: OK' }],
      }),
    });
    const ms = Date.now() - started;
    const data = (await res.json().catch(() => null)) as AnthropicReply | null;

    if (!res.ok) {
      const detail = data?.error?.message?.trim() || `HTTP ${res.status} dari Anthropic`;
      const type = data?.error?.type ? ` [${data.error.type}]` : '';
      return Response.json(
        { error: `Anthropic menolak permintaan (HTTP ${res.status}${type}): ${detail}`, ms, model },
        { status: res.status === 429 ? 429 : 502 },
      );
    }

    const reply = (data?.content ?? [])
      .filter((b) => b?.type === 'text' && typeof b.text === 'string')
      .map((b) => b.text)
      .join(' ')
      .trim();
    return Response.json({ ok: true, model: data?.model || model, reply, ms, usage: data?.usage });
  } catch (e) {
    const ms = Date.now() - started;
    const err = e instanceof Error ? e : new Error(String(e));
    const message =
      err.name === 'AbortError' || err.name === 'TimeoutError'
        ? `Anthropic tidak menjawab dalam ${TIMEOUT_MS / 1000} detik.`
        : err.message;
    return Response.json({ error: `Gagal menghubungi Anthropic: ${message}`, ms, model }, { status: 502 });
  } finally {
    clearTimeout(timer);
  }
}
