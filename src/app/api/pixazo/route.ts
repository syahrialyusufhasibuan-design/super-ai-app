import { NextRequest } from 'next/server';
import { bodyJson, describeError } from '@/lib/server-utils';
import { rateLimit, tooMany } from '@/lib/rateLimit';
import type { Settings } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ENDPOINT = 'https://gateway.pixazo.ai/vidu-q4/v1/image-to-video';
const STATUS_BASE = 'https://gateway.pixazo.ai/v2/requests/status';

export async function POST(req: NextRequest) {
  const rl = rateLimit(req, 'pixazo', 30);
  if (!rl.ok) return tooMany(rl.retryAfterSec);
  const parsed = await bodyJson<{ image?: string; prompt?: string; duration?: number; settings: Settings }>(req);
  if (!parsed.ok) return Response.json({ error: parsed.message }, { status: 400 });
  const { image, prompt, duration = 4, settings } = parsed.data;
  const key = settings?.pixazoApiKey?.trim() || process.env.PIXAZO_API_KEY?.trim() || '';
  if (!key) return Response.json({ error: 'Pixazo API key wajib diisi di Pengaturan.' }, { status: 400 });
  if (!image?.trim()) return Response.json({ error: 'Gambar keyframe wajib ada.' }, { status: 400 });

  const headers = {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-cache',
    'Ocp-Apim-Subscription-Key': key,
  };

  let requestId = '';
  try {
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        image_url: image.trim(),
        prompt: (prompt || '').trim().slice(0, 500),
        duration: Math.max(1, Math.min(10, Math.round(duration || 4))),
        resolution: '540p',
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data?.error?.message || data?.message || `HTTP ${res.status}`) as Error & { retryAfterMs?: number };
      if (res.status === 429) err.retryAfterMs = Number(data?.retryAfterMs ?? 5000);
      throw err;
    }
    requestId = String(data?.request_id || data?.requestId || data?.id || '');
    if (!requestId) {
      // Beberapa respons langsung memberikan URL.
      const direct = data?.output?.media_url?.[0] || data?.media_url?.[0] || data?.url;
      if (direct) return Response.json({ url: direct, requestId: '' });
      throw new Error('Pixazo tidak mengembalikan request_id.');
    }
  } catch (e) {
    const err = e as Error & { retryAfterMs?: number };
    return Response.json({ error: describeError(err), retryAfterMs: err.retryAfterMs }, { status: err.retryAfterMs ? 429 : 502 });
  }

  // Poll status sampai selesai atau timeout.
  const deadline = Date.now() + 280_000;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 4000));
    try {
      const res = await fetch(`${STATUS_BASE}/${encodeURIComponent(requestId)}`, { headers });
      const data = await res.json().catch(() => ({}));
      const status = String(data?.status || '').toUpperCase();
      if (status === 'COMPLETED') {
        const url = data?.output?.media_url?.[0] || data?.media_url?.[0] || data?.output?.url || data?.url;
        if (!url) throw new Error('Pixazo selesai tetapi URL video tidak ada.');
        return Response.json({ url, requestId });
      }
      if (status === 'FAILED' || status === 'ERROR') {
        throw new Error(data?.error?.message || data?.message || 'Pixazo gagal membuat video.');
      }
    } catch (e) {
      // Jika error jaringan sementara, coba lagi sampai deadline.
      if (e instanceof Error && /Pixazo selesai|gagal membuat/i.test(e.message)) {
        return Response.json({ error: e.message }, { status: 502 });
      }
    }
  }
  return Response.json({ error: 'Pixazo belum selesai dalam waktu yang ditentukan.', requestId }, { status: 504 });
}