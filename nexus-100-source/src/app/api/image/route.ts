import { NextRequest } from 'next/server';
import { IMAGE_STYLES, RATIOS, proxyFor, upstreamImageUrl } from '@/lib/media';
import { bodyJson, describeError } from '@/lib/server-utils';
import { fetchImage, imageCacheInfo } from '@/lib/image-store';
import { rateLimit, tooMany } from '@/lib/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Satu permintaan = satu gambar, tanpa antrean lokal. */
export async function POST(req: NextRequest) {
  // Batas ini milik kita sendiri, bukan penyedia: dengan dua mesin yang berputar, batch panjang
  // dan retry per slot bisa melewati 60 permintaan/menit tanpa menyalahi kuota siapa pun.
  const rl = rateLimit(req, 'image', 180);
  if (!rl.ok) return tooMany(rl.retryAfterSec);
  const parsed = await bodyJson<{
    prompt?: string;
    style?: string;
    ratio?: string;
    seed?: number;
    enhance?: boolean;
    referrer?: string;
  }>(req);
  if (!parsed.ok) return Response.json({ error: parsed.message }, { status: 400 });
  const { prompt, style = 'none', ratio = '1:1', seed, enhance = false, referrer } = parsed.data;

  if (!prompt?.trim()) return Response.json({ error: 'Prompt gambar wajib diisi.' }, { status: 400 });

  const dims = RATIOS.find((r) => r.id === ratio) ?? RATIOS[0];
  const useSeed = Number(seed) >= 0 ? Number(seed) : Math.floor(Math.random() * 1_000_000);

  const spec = {
    prompt: prompt.slice(0, 900),
    style: IMAGE_STYLES.some((s) => s.id === style) ? style : 'none',
    width: dims.width,
    height: dims.height,
    seed: useSeed,
    enhance: Boolean(enhance),
  };
  const ref = typeof referrer === 'string' && referrer ? referrer : 'super-ai-app';
  const upstream = upstreamImageUrl(spec, ref);

  try {
    const shot = await fetchImage(upstream);
    return Response.json({
      url: proxyFor(upstream),
      bytes: shot.bytes.byteLength,
      seed: useSeed,
      waitedMs: shot.waitedMs,
      fromCache: shot.fromCache,
      lapisan: shot.lapisan ?? 'baru',
      engine: shot.engine,
      rasioNyata: shot.engine === 'ovh-sdxl' ? '1:1' : dims.id,
      catatan:
        shot.engine === 'ovh-sdxl'
          ? 'Pollinations sedang membatasi permintaan — gambar dibuat oleh mesin cadangan OVH (1024×1024, seed tidak dipatuhi).'
          : undefined,
      ratio: dims.id,
      cache: imageCacheInfo(),
    });
  } catch (e) {
    return Response.json({ error: describeError(e) }, { status: 502 });
  }
}
