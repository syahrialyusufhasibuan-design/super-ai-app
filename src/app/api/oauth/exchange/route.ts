import { CONNECTION_BY_ID, type ConnectionId } from '@/lib/connections';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface ExchangeBody {
  service?: string;
  code?: string;
  clientId?: string;
  clientSecret?: string;
  redirectUri?: string;
}

async function readJson(res: Response): Promise<Record<string, any>> {
  const text = await res.text().catch(() => '');
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return { raw: text.slice(0, 300) };
  }
}

async function fetchAccount(service: ConnectionId, token: string): Promise<string> {
  try {
    if (service === 'github') {
      const res = await fetch('https://api.github.com/user', {
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'SuperAI-Studio' },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) return '';
      const data = await readJson(res);
      return String(data.login ?? data.name ?? '');
    }
    if (service === 'google-drive' || service === 'google-workspace') {
      const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) return '';
      const data = await readJson(res);
      return String(data.email ?? data.name ?? '');
    }
  } catch {
    /* nama akun hanya pelengkap; token tetap disimpan */
  }
  return '';
}

export async function POST(req: Request) {
  let body: ExchangeBody;
  try {
    body = (await req.json()) as ExchangeBody;
  } catch {
    return Response.json({ error: 'Permintaan OAuth tidak valid.' }, { status: 400 });
  }
  const service = String(body.service ?? '') as ConnectionId;
  const def = CONNECTION_BY_ID[service];
  const code = String(body.code ?? '').trim();
  const clientId = String(body.clientId ?? '').trim();
  const clientSecret = String(body.clientSecret ?? '').trim();
  const redirectUri = String(body.redirectUri ?? '').trim();
  if (!def?.oauth) return Response.json({ error: 'Layanan tidak mendukung OAuth.' }, { status: 400 });
  if (!code || !clientId || !clientSecret || !redirectUri)
    return Response.json({ error: 'Parameter OAuth tidak lengkap (code, client ID, client secret, redirect URI).' }, { status: 400 });

  try {
    let res: Response;
    if (service === 'github') {
      res = await fetch(def.oauth.tokenUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ client_id: clientId, client_secret: clientSecret, code, redirect_uri: redirectUri }),
        signal: AbortSignal.timeout(15_000),
      });
    } else if (service === 'notion') {
      res = await fetch(def.oauth.tokenUrl, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ grant_type: 'authorization_code', code, redirect_uri: redirectUri }),
        signal: AbortSignal.timeout(15_000),
      });
    } else {
      const form = new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      });
      res = await fetch(def.oauth.tokenUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: form.toString(),
        signal: AbortSignal.timeout(15_000),
      });
    }

    const data = await readJson(res);
    const accessToken = String(data.access_token ?? data.accessToken ?? '');
    const oauthError = data.error ? String(data.error_description ?? data.error) : data.ok === false ? String(data.error ?? 'OAuth gagal') : '';
    if (!res.ok || !accessToken || oauthError) {
      return Response.json(
        { error: oauthError || `OAuth ${def.name} gagal (HTTP ${res.status}). ${String(data.raw ?? '').slice(0, 160)}` },
        { status: 502 },
      );
    }

    let account = '';
    if (service === 'notion') account = String(data.workspace_name ?? data.owner?.user?.name ?? '');
    else if (service === 'slack') account = String(data.team?.name ?? data.authed_user?.id ?? '');
    if (!account) account = await fetchAccount(service, accessToken);

    return Response.json({
      ok: true,
      accessToken,
      refreshToken: String(data.refresh_token ?? ''),
      expiresIn: Number(data.expires_in) || undefined,
      scope: String(data.scope ?? ''),
      account,
    });
  } catch (e) {
    return Response.json(
      { error: `Gagal menukar kode OAuth ${def.name}: ${e instanceof Error ? e.message : 'kesalahan jaringan'}` },
      { status: 502 },
    );
  }
}
