/**
 * Publikasi paket PWA ke Netlify lewat REST API.
 *
 * Alurnya: (opsional) buat situs → unggah ZIP ke `/sites/{id}/deploys` →
 * tunggu deploy berstatus `ready`. Netlify yang menyediakan alamat HTTPS,
 * jadi tombol Pasang dan pemberitahuan Pembaruan tersedia langsung bekerja.
 *
 * Token Netlify hanya lewat server lokal ini; tidak pernah ditulis ke berkas proyek.
 */
const API = 'https://api.netlify.com/api/v1';

export interface NetlifyPublishResult {
  url: string;
  siteId: string;
  siteName?: string;
  adminUrl?: string;
  deployId?: string;
  state?: string;
}

interface NetlifySite {
  id?: string;
  site_id?: string;
  name?: string;
  ssl_url?: string;
  url?: string;
  admin_url?: string;
}

interface NetlifyDeploy {
  id?: string;
  state?: string;
}

export interface NetlifyPublishInput {
  token: string;
  name: string;
  zip: Uint8Array;
  siteId?: string;
  fetchImpl?: typeof fetch;
  pollMs?: number;
  maxPolls?: number;
  sleep?: (ms: number) => Promise<void>;
}

/** Subdomain Netlify: huruf kecil, angka, tanda hubung; tambah akhiran acak agar tidak bentrok. */
export function netlifySiteName(name: string): string {
  const slug = name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'aplikasi';
  const suffix = Math.random().toString(36).slice(2, 8).replace(/[^a-z0-9]/g, '') || 'a1b2c3';
  return `${slug.replace(/-+$/g, '')}-${suffix}`.slice(0, 63);
}

export function siteUrlOf(site: NetlifySite): string {
  const raw = (site.ssl_url || site.url || (site.name ? `https://${site.name}.netlify.app` : '')).trim();
  if (!raw) return '';
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  return `${withScheme.replace(/\/+$/, '')}/`;
}

async function errorFrom(res: Response): Promise<Error> {
  let detail = '';
  try {
    const text = await res.text();
    try {
      const data = JSON.parse(text) as { message?: unknown; error?: unknown; code?: unknown };
      detail = String(data.message ?? data.error ?? data.code ?? '').slice(0, 300);
    } catch {
      detail = text.slice(0, 300);
    }
  } catch {
    /* abaikan */
  }
  if (res.status === 401 || res.status === 403) {
    return new Error('Token Netlify ditolak (tidak valid atau tidak punya izin). Periksa token di Pengaturan → Publikasi PWA.');
  }
  if (res.status === 429) return new Error('Netlify sedang membatasi permintaan (429). Tunggu sebentar lalu Publikasikan lagi.');
  const suffix = detail ? ` — ${detail}` : '';
  return new Error(`Netlify membalas HTTP ${res.status}${suffix}`);
}

export async function publishToNetlify(input: NetlifyPublishInput): Promise<NetlifyPublishResult> {
  const token = input.token.trim();
  if (!token) throw new Error('Netlify personal access token belum diisi.');
  const doFetch = input.fetchImpl ?? fetch;
  const auth = { Authorization: `Bearer ${token}` };
  const slug = netlifySiteName(input.name);

  let site: NetlifySite | null = null;
  if (input.siteId) {
    const res = await doFetch(`${API}/sites/${encodeURIComponent(input.siteId)}`, { headers: auth });
    if (res.ok) site = (await res.json()) as NetlifySite;
    else if (res.status !== 404) throw await errorFrom(res);
  }
  if (!site) {
    let res = await doFetch(`${API}/sites`, {
      method: 'POST',
      headers: { ...auth, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: slug, created_via: 'superai-studio' }),
    });
    // Nama subdomain bisa sudah dipakai pengguna lain: minta Netlify membuat nama acak.
    if (res.status === 422) {
      res = await doFetch(`${API}/sites`, {
        method: 'POST',
        headers: { ...auth, 'Content-Type': 'application/json' },
        body: JSON.stringify({ created_via: 'superai-studio' }),
      });
    }
    if (!res.ok) throw await errorFrom(res);
    site = (await res.json()) as NetlifySite;
  }

  const siteId = site.id || site.site_id;
  if (!siteId) throw new Error('Netlify tidak mengembalikan ID situs.');
  const siteName = site.name;

  const title = encodeURIComponent(`SuperAI Studio · ${input.name}`.slice(0, 100));
  const deployRes = await doFetch(`${API}/sites/${encodeURIComponent(siteId)}/deploys?title=${title}`, {
    method: 'POST',
    headers: { ...auth, 'Content-Type': 'application/zip' },
    body: input.zip as unknown as BodyInit,
  });
  if (!deployRes.ok) throw await errorFrom(deployRes);
  let deploy = (await deployRes.json()) as NetlifyDeploy;

  const pollMs = input.pollMs ?? 1500;
  const maxPolls = input.maxPolls ?? 25;
  const sleep = input.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  for (let i = 0; i < maxPolls && deploy.id && deploy.state && deploy.state !== 'ready'; i++) {
    if (deploy.state === 'error') throw new Error('Netlify gagal memproses unggahan (state error). Coba Publikasikan lagi.');
    await sleep(pollMs);
    const res = await doFetch(`${API}/sites/${encodeURIComponent(siteId)}/deploys/${encodeURIComponent(deploy.id)}`, { headers: auth });
    if (!res.ok) break;
    deploy = (await res.json()) as NetlifyDeploy;
  }
  if (deploy.state === 'error') throw new Error('Netlify gagal memproses unggahan (state error). Coba Publikasikan lagi.');

  // Beberapa respons situs memakai ssl_url yang baru terisi setelah deploy; lengkapi dari nama situs.
  const url = siteUrlOf(site) || (siteName ? `https://${siteName}.netlify.app/` : '');
  if (!url) throw new Error('Netlify tidak mengembalikan alamat situs.');
  return {
    url,
    siteId,
    siteName,
    adminUrl: site.admin_url,
    deployId: deploy.id,
    state: deploy.state ?? 'unknown',
  };
}
