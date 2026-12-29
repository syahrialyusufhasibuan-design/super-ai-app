import { NextRequest } from 'next/server';
import { readableLink, readPage, webSearch } from '@/lib/search';
import { bodyJson, describeError } from '@/lib/server-utils';
import { rateLimit, tooMany } from '@/lib/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const rl = rateLimit(req, 'search', 120);
  if (!rl.ok) return tooMany(rl.retryAfterSec);
  const parsed = await bodyJson<{ query: string; limit?: number; expand?: boolean }>(req);
  if (!parsed.ok) return Response.json({ error: parsed.message }, { status: 400 });
  const { query, limit = 6, expand = false } = parsed.data;
  if (!query?.trim()) return Response.json({ error: 'Kata kunci pencarian wajib diisi.' }, { status: 400 });

  try {
    const found = await webSearch(query.trim(), Math.max(1, Math.min(10, Number(limit))));
    if (expand && found.sources.length) {
      // Isi halaman hanya diambil dari sumber yang benar-benar bisa dibaca server (maksimal 3).
      const deep = new Set(found.sources.filter((s) => readableLink(s.url)).slice(0, 3).map((s) => s.url));
      found.sources = await Promise.all(
        found.sources.map(async (s) => (deep.has(s.url) ? { ...s, excerpt: await readPage(s.url, 2200) } : s)),
      );
    }
    return Response.json(found);
  } catch (e) {
    return Response.json({ error: `Pencarian gagal: ${describeError(e)}` }, { status: 502 });
  }
}