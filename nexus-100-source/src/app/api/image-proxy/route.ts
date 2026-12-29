import { NextRequest } from 'next/server';
import { describeError } from '@/lib/server-utils';
import { cachedImage, fetchImage, isAllowedHost } from '@/lib/image-store';
import { rateLimit, tooMany } from '@/lib/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Melayani gambar dari cache server, atau mengambilnya langsung tanpa antrean. */
export async function GET(req: NextRequest) {
  const target = req.nextUrl.searchParams.get('u') ?? '';
  if (!isAllowedHost(target))
    return Response.json({ error: 'Hanya penghasil gambar resmi yang boleh diambil.' }, { status: 400 });

  const quick = cachedImage(target);
  if (quick)
    return new Response(quick.bytes, {
      headers: { 'Content-Type': quick.type, 'Cache-Control': 'public, max-age=3600, immutable', 'X-Cache': 'HIT', 'X-Engine': quick.engine },
    });

  // Hanya pengambilan baru ke penyedia yang dibatasi; gambar yang sudah di cache bebas diambil.
  const rl = rateLimit(req, 'image-proxy', 600);
  if (!rl.ok) return tooMany(rl.retryAfterSec);

  try {
    const shot = await fetchImage(target);
    return new Response(shot.bytes, {
      headers: {
        'Content-Type': shot.type,
        'Cache-Control': 'public, max-age=3600, immutable',
        'X-Cache': shot.lapisan === 'disk' ? 'DISK' : 'MISS',
        'X-Waited-Ms': String(shot.waitedMs),
        'X-Engine': shot.engine,
      },
    });
  } catch (e) {
    return Response.json({ error: describeError(e) }, { status: 502 });
  }
}
