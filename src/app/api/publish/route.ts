import { NextRequest } from 'next/server';
import { bodyJson } from '@/lib/server-utils';
import { rateLimit, tooMany } from '@/lib/rateLimit';
import { publishToNetlify } from '@/lib/publish-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_BODY = 8 * 1024 * 1024;
const MAX_ZIP = 5 * 1024 * 1024;

/** Terbitkan paket ZIP PWA (base64) ke Netlify. Token diambil dari Pengaturan atau env NETLIFY_TOKEN. */
export async function POST(req: NextRequest) {
  const rl = rateLimit(req, 'publish', 20);
  if (!rl.ok) return tooMany(rl.retryAfterSec);

  const parsed = await bodyJson<{ token?: unknown; name?: unknown; siteId?: unknown; zip?: unknown }>(req, MAX_BODY);
  if (!parsed.ok) return Response.json({ error: parsed.message }, { status: parsed.status ?? 400 });
  const raw = parsed.data ?? {};

  // Mode uji E2E: kembalikan tautan HTTPS tetap; token dan paket ZIP tetap divalidasi.
  if (process.env.SUPERAI_E2E_MOCK === '1') {
    const tokenUji = (typeof raw.token === 'string' ? raw.token.trim() : '') || (process.env.NETLIFY_TOKEN || '').trim();
    if (!tokenUji) return Response.json({ error: 'Netlify personal access token belum diisi.' }, { status: 400 });
    const namaUji = typeof raw.name === 'string' ? raw.name.trim() : '';
    if (!namaUji) return Response.json({ error: 'Nama aplikasi wajib diisi.' }, { status: 400 });
    const zipUji = typeof raw.zip === 'string' ? raw.zip.replace(/^data:[^,]+,/, '').replace(/\s+/g, '') : '';
    if (!zipUji) return Response.json({ error: 'Paket ZIP PWA belum dikirim.' }, { status: 400 });
    return Response.json({
      url: 'https://contoh-situs-kafe.netlify.app',
      siteId: 'contoh-situs-kafe',
      siteName: 'Contoh Situs Kafe',
      adminUrl: 'https://app.netlify.com/sites/contoh-situs-kafe/deploys',
      deployId: 'deploy-uji',
      state: 'published',
      warnings: [],
    });
  }

  const tokenFromBody = typeof raw.token === 'string' ? raw.token.trim() : '';
  const token = tokenFromBody || (process.env.NETLIFY_TOKEN || '').trim();
  if (!token) {
    return Response.json(
      { error: 'Netlify personal access token belum diisi. Buka Pengaturan → Publikasi PWA, tempel token dari app.netlify.com/user/applications, lalu coba lagi.' },
      { status: 400 },
    );
  }

  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 80) : '';
  if (!name) return Response.json({ error: 'Nama aplikasi wajib diisi.' }, { status: 400 });

  const b64 = typeof raw.zip === 'string' ? raw.zip.replace(/^data:[^,]+,/, '').replace(/\s+/g, '') : '';
  if (!b64) return Response.json({ error: 'Paket ZIP PWA belum dikirim.' }, { status: 400 });
  if (b64.length > Math.ceil((MAX_ZIP * 4) / 3) + 16) {
    return Response.json({ error: 'Paket ZIP terlalu besar (maks 5 MB).' }, { status: 413 });
  }

  const zip = Buffer.from(b64, 'base64');
  if (zip.length < 4 || zip[0] !== 0x50 || zip[1] !== 0x4b) {
    return Response.json({ error: 'Paket yang dikirim bukan berkas ZIP yang sah.' }, { status: 400 });
  }

  const siteId = typeof raw.siteId === 'string' && /^[a-zA-Z0-9-]{6,64}$/.test(raw.siteId) ? raw.siteId : undefined;

  try {
    const result = await publishToNetlify({ token, name, zip: new Uint8Array(zip), siteId });
    return Response.json(result);
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : 'Gagal menerbitkan ke Netlify.' }, { status: 502 });
  }
}
