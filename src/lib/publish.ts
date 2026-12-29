/**
 * Publikasi satu klik dari Studio Aplikasi / Qoder Agent:
 * bangun paket PWA yang sama dengan tombol Unduh PWA, lalu kirim ke /api/publish
 * yang meneruskannya ke Netlify dan mengembalikan alamat HTTPS.
 */
import { buildPwaZip } from './pwa-export';
import { postJson } from './client';
import type { PublishInfo } from './types';

export interface PublishResult {
  url: string;
  siteId: string;
  siteName?: string;
  adminUrl?: string;
  deployId?: string;
  state?: string;
  warnings: string[];
}

function toBase64(bytes: Uint8Array): string {
  let out = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    out += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(out);
}

export async function publishPwa(input: { name: string; html: string; token: string; siteId?: string }): Promise<PublishResult> {
  const token = input.token.trim();
  if (!token) {
    throw new Error('Netlify personal access token belum diisi. Buka Pengaturan → Publikasi PWA dulu, lalu tekan Publikasikan lagi.');
  }
  const { bytes, warnings } = await buildPwaZip({ name: input.name, html: input.html });
  const res = await postJson<Omit<PublishResult, 'warnings'>>(
    '/api/publish',
    { token, name: input.name, siteId: input.siteId, zip: toBase64(bytes) },
    undefined,
    120_000,
  );
  return { ...res, warnings };
}

export function publishInfoOf(result: PublishResult): PublishInfo {
  return { siteId: result.siteId, url: result.url, at: Date.now() };
}
