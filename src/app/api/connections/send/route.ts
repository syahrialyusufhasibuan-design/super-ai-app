import { NextRequest } from 'next/server';
import { bodyJson } from '@/lib/server-utils';
import { rateLimit, tooMany } from '@/lib/rateLimit';
import { CONNECTION_BY_ID, connectionLabel, type ConnectionId, type ConnectionRecord } from '@/lib/connections';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_BODY = 8 * 1024 * 1024;

interface SendBody {
  service?: unknown;
  connection?: unknown;
  studio?: unknown;
  title?: unknown;
  brief?: unknown;
  fileName?: unknown;
  mime?: unknown;
  content?: unknown;
}

function asString(value: unknown, max: number): string {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

function safeName(value: string): string {
  return value.replace(/[^\w.\-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'hasil-studio';
}

function requireToken(rec: ConnectionRecord, name: string): string {
  const token = rec.token?.trim();
  if (!token) throw new Error(`Token ${name} belum tersimpan. Buka Pengaturan → Koneksi layanan untuk menghubungkan ulang.`);
  return token;
}

interface SendResult {
  message: string;
  url?: string;
}

function sendErrorMessage(e: unknown): string {
  if (e instanceof Error) {
    if (e.name === 'AbortError' || e.name === 'TimeoutError') return 'Waktu permintaan ke layanan eksternal habis. Coba lagi.';
    if (e.message) return e.message;
  }
  return 'Gagal mengirim ke layanan eksternal.';
}

async function readApiError(res: Response): Promise<string> {
  const text = await res.text().catch(() => '');
  try {
    const parsed = JSON.parse(text) as Record<string, unknown>;
    const err = parsed.error;
    if (typeof err === 'string') return err;
    if (err && typeof err === 'object' && typeof (err as { message?: unknown }).message === 'string') {
      return (err as { message: string }).message;
    }
    if (typeof parsed.message === 'string') return parsed.message;
  } catch {
    /* bukan JSON */
  }
  return text.slice(0, 200);
}

function stripHtml(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function plainText(content: string, mime: string): string {
  return mime === 'text/html' ? stripHtml(content) : content;
}

function githubTarget(link: string): { owner: string; repo: string } | null {
  const match = /github\.com\/([^/\s]+)\/([^/\s#?]+)/i.exec(link) || /^([\w.-]+)\/([\w.-]+)$/.exec(link.trim());
  if (!match) return null;
  return { owner: match[1], repo: match[2].replace(/\.git$/, '') };
}

async function sendGithub(rec: ConnectionRecord, p: Payload): Promise<SendResult> {
  const token = requireToken(rec, 'GitHub');
  const target = githubTarget(rec.link ?? '');
  if (!target) {
    throw new Error('URL repositori GitHub belum diisi. Buka Pengaturan → Koneksi layanan → GitHub → Tautan layanan, isi mis. https://github.com/akun/repo.');
  }
  const apiBase = `https://api.github.com/repos/${encodeURIComponent(target.owner)}/${encodeURIComponent(target.repo)}/contents/${encodeURIComponent(p.fileName)}`;
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'SuperAI-Studio',
    'Content-Type': 'application/json',
  };
  let sha: string | undefined;
  const existing = await fetch(`${apiBase}?ref=main`, { headers, signal: AbortSignal.timeout(10_000) }).catch(() => null);
  if (existing?.ok) {
    const data = (await existing.json().catch(() => ({}))) as { sha?: string };
    sha = data.sha;
  }
  const res = await fetch(apiBase, {
    method: 'PUT',
    headers,
    body: JSON.stringify({
      message: `Tambah ${p.fileName} dari ${p.title}`,
      content: Buffer.from(p.content, 'utf8').toString('base64'),
      ...(sha ? { sha } : {}),
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`GitHub menolak unggahan (HTTP ${res.status}): ${await readApiError(res)}`);
  const data = (await res.json().catch(() => ({}))) as { content?: { html_url?: string } };
  return {
    message: `Berkas tersimpan di GitHub ${target.owner}/${target.repo}.`,
    url: data.content?.html_url,
  };
}

function notionBlocks(text: string): unknown[] {
  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean).slice(0, 90);
  return lines.map((line) => ({
    object: 'block',
    type: 'paragraph',
    paragraph: { rich_text: [{ type: 'text', text: { content: line.slice(0, 1900) } }] },
  }));
}

function notionIdFromLink(link: string): string {
  const match = /[0-9a-f]{32}/i.exec(link.replace(/-/g, ''));
  return match ? match[0] : '';
}

async function sendNotion(rec: ConnectionRecord, p: Payload): Promise<SendResult> {
  const token = requireToken(rec, 'Notion');
  const headers = {
    Authorization: `Bearer ${token}`,
    'Notion-Version': '2022-06-28',
    'Content-Type': 'application/json',
  };
  let parentId = notionIdFromLink(rec.link ?? '');
  if (!parentId) {
    const search = await fetch('https://api.notion.com/v1/search', {
      method: 'POST',
      headers,
      body: JSON.stringify({ filter: { property: 'object', value: 'page' }, page_size: 1 }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!search.ok) throw new Error(`Notion menolak pencarian halaman (HTTP ${search.status}): ${await readApiError(search)}`);
    const found = (await search.json().catch(() => ({}))) as { results?: { id?: string }[] };
    parentId = found.results?.[0]?.id ?? '';
  }
  if (!parentId) {
    throw new Error('Belum ada halaman Notion yang dibagikan ke integrasi. Bagikan satu halaman ke integrasi, atau isi URL halaman di Pengaturan → Koneksi layanan → Notion → Tautan layanan.');
  }
  const res = await fetch('https://api.notion.com/v1/pages', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      parent: { page_id: parentId },
      properties: { title: [{ text: { content: p.title.slice(0, 180) } }] },
      children: notionBlocks(p.text),
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Notion menolak pembuatan halaman (HTTP ${res.status}): ${await readApiError(res)}`);
  const data = (await res.json().catch(() => ({}))) as { url?: string };
  return { message: 'Halaman baru tersimpan di Notion.', url: data.url };
}

async function sendSlack(rec: ConnectionRecord, p: Payload): Promise<SendResult> {
  const text = `*${p.title}*\n${p.text}`.slice(0, 30_000);
  const webhook = rec.webhookUrl?.trim();
  if (webhook) {
    const res = await fetch(webhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`Webhook Slack menolak pesan (HTTP ${res.status}): ${await readApiError(res)}`);
    return { message: 'Hasil dikirim ke webhook Slack.' };
  }
  const token = requireToken(rec, 'Slack');
  let channel = (rec.link ?? '').trim();
  if (/^https?:\/\//i.test(channel)) channel = '';
  if (!channel) {
    const listRes = await fetch('https://slack.com/api/conversations.list?types=public_channel,private_channel&exclude_archived=true&limit=20', {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(10_000),
    });
    const list = (await listRes.json().catch(() => ({}))) as { ok?: boolean; error?: string; channels?: { id: string; name?: string }[] };
    if (!list.ok) throw new Error(`Slack menolak daftar kanal: ${list.error ?? 'token tidak valid'}. Isi ID kanal di Pengaturan → Koneksi layanan → Slack → Tautan layanan.`);
    const first = list.channels?.[0];
    if (!first) throw new Error('Bot Slack belum ada di kanal mana pun. Undang bot ke satu kanal, atau isi ID kanal di Pengaturan → Koneksi layanan → Slack → Tautan layanan.');
    channel = first.id;
  }
  const res = await fetch('https://slack.com/api/chat.postMessage', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ channel, text }),
    signal: AbortSignal.timeout(15_000),
  });
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
  if (!res.ok || !data.ok) throw new Error(`Slack menolak pesan: ${data.error ?? `HTTP ${res.status}`}.`);
  return { message: 'Hasil dikirim ke kanal Slack.' };
}

async function sendGoogleDrive(rec: ConnectionRecord, p: Payload): Promise<SendResult> {
  const token = requireToken(rec, 'Google Drive');
  const boundary = `superai${Date.now().toString(36)}`;
  const meta = JSON.stringify({ name: p.fileName, mimeType: p.mime });
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n`),
    Buffer.from(`--${boundary}\r\nContent-Type: ${p.mime}\r\n\r\n`),
    Buffer.from(p.content, 'utf8'),
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  const res = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
    signal: AbortSignal.timeout(25_000),
  });
  if (!res.ok) throw new Error(`Google Drive menolak unggahan (HTTP ${res.status}): ${await readApiError(res)}`);
  const data = (await res.json().catch(() => ({}))) as { name?: string; webViewLink?: string };
  return { message: `Berkas ${data.name ?? p.fileName} tersimpan di Google Drive.`, url: data.webViewLink };
}

async function sendGmailDraft(rec: ConnectionRecord, p: Payload): Promise<SendResult> {
  const token = requireToken(rec, 'Gmail');
  const to = connectionLabel(rec);
  const headers = [
    ...(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) ? [`To: ${to}`] : []),
    `Subject: ${p.title.replace(/[\r\n]+/g, ' ').slice(0, 180)}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
  ];
  const raw = Buffer.from(`${headers.join('\r\n')}\r\n\r\n${p.text}`, 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/drafts', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: { raw } }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Gmail menolak draf (HTTP ${res.status}): ${await readApiError(res)}`);
  const data = (await res.json().catch(() => ({}))) as { message?: { id?: string } };
  return {
    message: 'Draf email dibuat di Gmail.',
    url: data.message?.id ? `https://mail.google.com/mail/u/0/#drafts?compose=${data.message.id}` : undefined,
  };
}

async function sendWebhook(rec: ConnectionRecord, p: Payload): Promise<{ message: string }> {
  const url = (rec.webhookUrl ?? '').trim();
  if (!/^https?:\/\//i.test(url)) throw new Error('URL webhook belum diisi dengan benar di Pengaturan → Koneksi layanan → Webhook.');
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      studio: p.studio,
      title: p.title,
      brief: p.brief,
      fileName: p.fileName,
      mime: p.mime,
      content: p.content,
      sentAt: new Date().toISOString(),
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Webhook menolak data (HTTP ${res.status}): ${await readApiError(res)}`);
  return { message: 'Hasil dikirim ke webhook.' };
}

interface Payload {
  studio: string;
  title: string;
  brief: string;
  fileName: string;
  mime: string;
  content: string;
  text: string;
}

type Sender = (rec: ConnectionRecord, p: Payload) => Promise<SendResult>;

const SENDERS: Record<ConnectionId, Sender> = {
  github: sendGithub,
  notion: sendNotion,
  slack: sendSlack,
  'google-drive': sendGoogleDrive,
  'google-workspace': sendGmailDraft,
  webhook: sendWebhook,
};

/** Kirim hasil studio ke layanan eksternal yang sudah terhubung. Kredensial berasal dari browser pengguna. */
export async function POST(req: NextRequest) {
  const rl = rateLimit(req, 'connections-send', 30);
  if (!rl.ok) return tooMany(rl.retryAfterSec);

  const parsed = await bodyJson<SendBody>(req, MAX_BODY);
  if (!parsed.ok) return Response.json({ error: parsed.message }, { status: parsed.status ?? 400 });
  const raw = parsed.data;

  const service = asString(raw.service, 40) as ConnectionId;
  if (!CONNECTION_BY_ID[service]) return Response.json({ error: 'Layanan eksternal tidak dikenal.' }, { status: 400 });

  const rec = (raw.connection && typeof raw.connection === 'object' ? raw.connection : {}) as ConnectionRecord;
  const content = asString(raw.content, MAX_BODY);
  if (!content.trim()) return Response.json({ error: 'Belum ada hasil untuk dikirim.' }, { status: 400 });

  const title = asString(raw.title, 200).trim() || 'Hasil studio';
  const mime = asString(raw.mime, 80).trim() || 'text/markdown';
  const p: Payload = {
    studio: asString(raw.studio, 60).trim() || 'studio',
    title,
    brief: asString(raw.brief, 4000),
    fileName: safeName(asString(raw.fileName, 120).trim() || `${title}.md`),
    mime,
    content,
    text: plainText(content, mime),
  };

  try {
    const result = await SENDERS[service](rec, p);
    return Response.json({ ok: true, ...result });
  } catch (e) {
    return Response.json({ error: sendErrorMessage(e) }, { status: 502 });
  }
}
