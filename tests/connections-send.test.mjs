// Uji rute /api/connections/send untuk semua layanan dengan fetch tiruan.
// Jalankan: node --test tests/connections-send.test.mjs
// Atau: npm run test:connections
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function resolveTs(base) {
  if (existsSync(base) && path.extname(base)) return base;
  if (existsSync(`${base}.ts`)) return `${base}.ts`;
  if (existsSync(path.join(base, 'index.ts'))) return path.join(base, 'index.ts');
  return null;
}

// Node membaca berkas .ts langsung, tetapi tidak mengenal alias @/ atau impor tanpa ekstensi.
// Hook ini memetakan alias ke src/, menambahkan .ts, dan mengganti next/server dengan stub.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'next/server') {
      return { url: 'data:text/javascript,export class NextRequest {}', shortCircuit: true };
    }
    if (specifier.startsWith('@/')) {
      const file = resolveTs(path.join(ROOT, 'src', specifier.slice(2)));
      if (file) return { url: pathToFileURL(file).href, shortCircuit: true };
    }
    if ((specifier.startsWith('./') || specifier.startsWith('../')) && context.parentURL?.startsWith('file:')) {
      const base = path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier);
      if (!path.extname(base)) {
        const file = resolveTs(base);
        if (file) return { url: pathToFileURL(file).href, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
});

const { POST } = await import('../src/app/api/connections/send/route.ts');

const CONTENT = '# Laporan\nBaris satu\nBaris dua';
const BASE = {
  studio: 'notes',
  title: 'Catatan Rapat',
  brief: 'Ringkas rapat warga',
  fileName: 'catatan rapat.md',
  mime: 'text/markdown',
  content: CONTENT,
};

let ipCounter = 0;
async function callSend(body) {
  ipCounter += 1;
  const ip = `10.0.${Math.floor(ipCounter / 250)}.${(ipCounter % 250) + 1}`;
  const req = new Request('http://localhost/api/connections/send', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
    body: JSON.stringify(body),
  });
  const res = await POST(req);
  return { status: res.status, data: await res.json() };
}

function mockFetch(handler) {
  const calls = [];
  const prev = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const call = { url, method: init.method || 'GET', headers: init.headers || {}, body: init.body };
    calls.push(call);
    return handler(call, calls.length - 1);
  };
  return {
    calls,
    restore() {
      globalThis.fetch = prev;
    },
  };
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function text(body, status = 200) {
  return new Response(body, { status, headers: { 'content-type': 'text/plain' } });
}

function header(call, name) {
  const wanted = name.toLowerCase();
  for (const key of Object.keys(call.headers)) {
    if (key.toLowerCase() === wanted) return call.headers[key];
  }
  return undefined;
}

function decodeBase64Url(value) {
  return Buffer.from(value.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
}

/* ── GitHub ──────────────────────────────────────────────────────────── */

test('GitHub: unggah berkas baru ke repositori', async (t) => {
  const m = mockFetch((call) => {
    if (call.method === 'GET') return json({ message: 'Not Found' }, 404);
    return json({ content: { html_url: 'https://github.com/akun/repo/blob/main/catatan-rapat.md' } }, 201);
  });
  t.after(() => m.restore());

  const { status, data } = await callSend({
    ...BASE,
    service: 'github',
    connection: { token: 'ghp_test', link: 'https://github.com/akun/repo' },
  });

  assert.equal(status, 200);
  assert.equal(data.ok, true);
  assert.equal(data.message, 'Berkas tersimpan di GitHub akun/repo.');
  assert.equal(data.url, 'https://github.com/akun/repo/blob/main/catatan-rapat.md');
  assert.equal(m.calls.length, 2);

  const apiBase = 'https://api.github.com/repos/akun/repo/contents/catatan-rapat.md';
  assert.equal(m.calls[0].url, `${apiBase}?ref=main`);
  assert.equal(m.calls[0].method, 'GET');
  assert.equal(header(m.calls[0], 'Authorization'), 'Bearer ghp_test');
  assert.equal(header(m.calls[0], 'Accept'), 'application/vnd.github+json');
  assert.equal(header(m.calls[0], 'User-Agent'), 'SuperAI-Studio');

  assert.equal(m.calls[1].url, apiBase);
  assert.equal(m.calls[1].method, 'PUT');
  assert.equal(header(m.calls[1], 'Authorization'), 'Bearer ghp_test');
  const payload = JSON.parse(m.calls[1].body);
  assert.equal(payload.message, 'Tambah catatan-rapat.md dari Catatan Rapat');
  assert.equal(Buffer.from(payload.content, 'base64').toString('utf8'), CONTENT);
  assert.equal('sha' in payload, false);
});

test('GitHub: berkas yang sudah ada menyertakan sha', async (t) => {
  const m = mockFetch((call) => {
    if (call.method === 'GET') return json({ sha: 'sha-lama' });
    return json({ content: { html_url: 'https://github.com/akun/repo/blob/main/catatan-rapat.md' } });
  });
  t.after(() => m.restore());

  const { status, data } = await callSend({
    ...BASE,
    service: 'github',
    connection: { token: 'ghp_test', link: 'akun/repo.git' },
  });

  assert.equal(status, 200);
  assert.equal(data.ok, true);
  assert.equal(m.calls[0].url, 'https://api.github.com/repos/akun/repo/contents/catatan-rapat.md?ref=main');
  const payload = JSON.parse(m.calls[1].body);
  assert.equal(payload.sha, 'sha-lama');
});

test('GitHub: token, tautan, dan penolakan API menghasilkan pesan galat', async (t) => {
  let missingToken = await callSend({
    ...BASE,
    service: 'github',
    connection: { link: 'https://github.com/akun/repo' },
  });
  assert.equal(missingToken.status, 502);
  assert.match(missingToken.data.error, /^Token GitHub belum tersimpan\./);

  const missingLink = await callSend({
    ...BASE,
    service: 'github',
    connection: { token: 'ghp_test' },
  });
  assert.equal(missingLink.status, 502);
  assert.match(missingLink.data.error, /^URL repositori GitHub belum diisi\./);

  const m = mockFetch((call) => {
    if (call.method === 'GET') return json({ message: 'Not Found' }, 404);
    return json({ message: 'Reference does not exist' }, 422);
  });
  t.after(() => m.restore());
  const rejected = await callSend({
    ...BASE,
    service: 'github',
    connection: { token: 'ghp_test', link: 'https://github.com/akun/repo' },
  });
  assert.equal(rejected.status, 502);
  assert.equal(rejected.data.error, 'GitHub menolak unggahan (HTTP 422): Reference does not exist');
});

/* ── Notion ──────────────────────────────────────────────────────────── */

test('Notion: membuat halaman di bawah ID halaman dari tautan', async (t) => {
  const m = mockFetch(() => json({ url: 'https://www.notion.so/halaman-baru' }));
  t.after(() => m.restore());

  const pageId = '0123456789abcdef0123456789abcdef';
  const { status, data } = await callSend({
    ...BASE,
    service: 'notion',
    connection: { token: 'ntn_test', link: `https://www.notion.so/Catatan-${pageId}` },
  });

  assert.equal(status, 200);
  assert.equal(data.ok, true);
  assert.equal(data.message, 'Halaman baru tersimpan di Notion.');
  assert.equal(data.url, 'https://www.notion.so/halaman-baru');
  assert.equal(m.calls.length, 1);
  assert.equal(m.calls[0].url, 'https://api.notion.com/v1/pages');
  assert.equal(m.calls[0].method, 'POST');
  assert.equal(header(m.calls[0], 'Authorization'), 'Bearer ntn_test');
  assert.equal(header(m.calls[0], 'Notion-Version'), '2022-06-28');
  const payload = JSON.parse(m.calls[0].body);
  assert.equal(payload.parent.page_id, pageId);
  assert.equal(payload.properties.title[0].text.content, 'Catatan Rapat');
  assert.deepEqual(
    payload.children.map((block) => block.paragraph.rich_text[0].text.content),
    ['# Laporan', 'Baris satu', 'Baris dua'],
  );
});

test('Notion: mencari halaman lebih dulu bila tautan tanpa ID', async (t) => {
  const m = mockFetch((call, i) => {
    if (i === 0) return json({ results: [{ id: 'page-abc' }] });
    return json({ url: 'https://www.notion.so/page-abc' }, 201);
  });
  t.after(() => m.restore());

  const { status, data } = await callSend({
    ...BASE,
    service: 'notion',
    connection: { token: 'ntn_test', link: 'https://www.notion.so/ruang-kerja' },
  });

  assert.equal(status, 200);
  assert.equal(data.ok, true);
  assert.equal(m.calls.length, 2);
  assert.equal(m.calls[0].url, 'https://api.notion.com/v1/search');
  assert.deepEqual(JSON.parse(m.calls[0].body), { filter: { property: 'object', value: 'page' }, page_size: 1 });
  assert.equal(m.calls[1].url, 'https://api.notion.com/v1/pages');
  assert.equal(JSON.parse(m.calls[1].body).parent.page_id, 'page-abc');
});

test('Notion: token, pencarian gagal, halaman kosong, dan penolakan API', async (t) => {
  const missingToken = await callSend({ ...BASE, service: 'notion', connection: {} });
  assert.equal(missingToken.status, 502);
  assert.match(missingToken.data.error, /^Token Notion belum tersimpan\./);

  const searchFail = mockFetch(() => json({ message: 'internal error' }, 500));
  t.after(() => searchFail.restore());
  const failed = await callSend({
    ...BASE,
    service: 'notion',
    connection: { token: 'ntn_test', link: 'https://www.notion.so/ruang-kerja' },
  });
  assert.equal(failed.status, 502);
  assert.equal(failed.data.error, 'Notion menolak pencarian halaman (HTTP 500): internal error');
  searchFail.restore();

  const emptySearch = mockFetch(() => json({ results: [] }));
  t.after(() => emptySearch.restore());
  const empty = await callSend({
    ...BASE,
    service: 'notion',
    connection: { token: 'ntn_test', link: 'https://www.notion.so/ruang-kerja' },
  });
  assert.equal(empty.status, 502);
  assert.match(empty.data.error, /^Belum ada halaman Notion yang dibagikan ke integrasi\./);
  emptySearch.restore();

  const pageFail = mockFetch(() => json({ error: { message: 'validation_error' } }, 400));
  t.after(() => pageFail.restore());
  const rejected = await callSend({
    ...BASE,
    service: 'notion',
    connection: { token: 'ntn_test', link: 'https://www.notion.so/Catatan-0123456789abcdef0123456789abcdef' },
  });
  assert.equal(rejected.status, 502);
  assert.equal(rejected.data.error, 'Notion menolak pembuatan halaman (HTTP 400): validation_error');
});

/* ── Slack ───────────────────────────────────────────────────────────── */

test('Slack: webhook masuk mengirim teks berjudul', async (t) => {
  const m = mockFetch(() => text('ok'));
  t.after(() => m.restore());

  const { status, data } = await callSend({
    ...BASE,
    service: 'slack',
    connection: { webhookUrl: 'https://hooks.slack.com/services/T/B/X' },
  });

  assert.equal(status, 200);
  assert.equal(data.message, 'Hasil dikirim ke webhook Slack.');
  assert.equal(m.calls.length, 1);
  assert.equal(m.calls[0].url, 'https://hooks.slack.com/services/T/B/X');
  assert.equal(m.calls[0].method, 'POST');
  assert.equal(header(m.calls[0], 'Content-Type'), 'application/json');
  assert.equal(header(m.calls[0], 'Authorization'), undefined);
  assert.deepEqual(JSON.parse(m.calls[0].body), { text: `*Catatan Rapat*\n${CONTENT}` });
});

test('Slack: bot mengirim ke kanal dari tautan', async (t) => {
  const m = mockFetch(() => json({ ok: true }));
  t.after(() => m.restore());

  const { status, data } = await callSend({
    ...BASE,
    service: 'slack',
    connection: { token: 'xoxb-test', link: '#umum' },
  });

  assert.equal(status, 200);
  assert.equal(data.message, 'Hasil dikirim ke kanal Slack.');
  assert.equal(m.calls.length, 1);
  assert.equal(m.calls[0].url, 'https://slack.com/api/chat.postMessage');
  assert.equal(header(m.calls[0], 'Authorization'), 'Bearer xoxb-test');
  assert.equal(header(m.calls[0], 'Content-Type'), 'application/json; charset=utf-8');
  const payload = JSON.parse(m.calls[0].body);
  assert.equal(payload.channel, '#umum');
  assert.equal(payload.text, `*Catatan Rapat*\n${CONTENT}`);
});

test('Slack: bot memilih kanal pertama dari daftar', async (t) => {
  const m = mockFetch((call, i) => {
    if (i === 0) return json({ ok: true, channels: [{ id: 'C123', name: 'umum' }] });
    return json({ ok: true });
  });
  t.after(() => m.restore());

  const { status, data } = await callSend({
    ...BASE,
    service: 'slack',
    connection: { token: 'xoxb-test', link: 'https://slack.com/apps' },
  });

  assert.equal(status, 200);
  assert.equal(data.ok, true);
  assert.equal(m.calls.length, 2);
  assert.equal(
    m.calls[0].url,
    'https://slack.com/api/conversations.list?types=public_channel,private_channel&exclude_archived=true&limit=20',
  );
  assert.equal(header(m.calls[0], 'Authorization'), 'Bearer xoxb-test');
  assert.equal(JSON.parse(m.calls[1].body).channel, 'C123');
});

test('Slack: webhook, daftar kanal, dan pengiriman gagal memberi pesan galat', async (t) => {
  const missingToken = await callSend({
    ...BASE,
    service: 'slack',
    connection: { link: '#umum' },
  });
  assert.equal(missingToken.status, 502);
  assert.match(missingToken.data.error, /^Token Slack belum tersimpan\./);

  const webhookFail = mockFetch(() => text('webhook_down', 500));
  t.after(() => webhookFail.restore());
  const badWebhook = await callSend({
    ...BASE,
    service: 'slack',
    connection: { webhookUrl: 'https://hooks.slack.com/services/T/B/X' },
  });
  assert.equal(badWebhook.status, 502);
  assert.equal(badWebhook.data.error, 'Webhook Slack menolak pesan (HTTP 500): webhook_down');
  webhookFail.restore();

  const listFail = mockFetch(() => json({ ok: false, error: 'invalid_auth' }));
  t.after(() => listFail.restore());
  const badList = await callSend({ ...BASE, service: 'slack', connection: { token: 'xoxb-test' } });
  assert.equal(badList.status, 502);
  assert.equal(
    badList.data.error,
    'Slack menolak daftar kanal: invalid_auth. Isi ID kanal di Pengaturan → Koneksi layanan → Slack → Tautan layanan.',
  );
  listFail.restore();

  const emptyList = mockFetch(() => json({ ok: true, channels: [] }));
  t.after(() => emptyList.restore());
  const noChannel = await callSend({ ...BASE, service: 'slack', connection: { token: 'xoxb-test' } });
  assert.equal(noChannel.status, 502);
  assert.match(noChannel.data.error, /^Bot Slack belum ada di kanal mana pun\./);
  emptyList.restore();

  const postFail = mockFetch(() => json({ ok: false, error: 'channel_not_found' }));
  t.after(() => postFail.restore());
  const rejected = await callSend({
    ...BASE,
    service: 'slack',
    connection: { token: 'xoxb-test', link: '#umum' },
  });
  assert.equal(rejected.status, 502);
  assert.equal(rejected.data.error, 'Slack menolak pesan: channel_not_found.');
});

/* ── Google Drive ────────────────────────────────────────────────────── */

test('Google Drive: unggah multipart berisi metadata dan isi berkas', async (t) => {
  const m = mockFetch(() =>
    json({ name: 'catatan-rapat.md', webViewLink: 'https://drive.google.com/file/d/abc/view' }),
  );
  t.after(() => m.restore());

  const { status, data } = await callSend({
    ...BASE,
    service: 'google-drive',
    connection: { token: 'ya29.test' },
  });

  assert.equal(status, 200);
  assert.equal(data.message, 'Berkas catatan-rapat.md tersimpan di Google Drive.');
  assert.equal(data.url, 'https://drive.google.com/file/d/abc/view');
  assert.equal(m.calls.length, 1);
  const call = m.calls[0];
  assert.equal(
    call.url,
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink',
  );
  assert.equal(call.method, 'POST');
  assert.equal(header(call, 'Authorization'), 'Bearer ya29.test');
  const contentType = header(call, 'Content-Type');
  const boundary = /^multipart\/related; boundary=(.+)$/.exec(contentType)?.[1];
  assert.ok(boundary, 'Content-Type harus memuat boundary');
  const body = Buffer.from(call.body).toString('utf8');
  assert.match(body, new RegExp(`^--${boundary}\\r\\n`));
  assert.ok(body.includes('{"name":"catatan-rapat.md","mimeType":"text/markdown"}'));
  assert.ok(body.includes(CONTENT));
  assert.ok(body.endsWith(`\r\n--${boundary}--\r\n`));
});

test('Google Drive: token dan penolakan API memberi pesan galat', async (t) => {
  const missingToken = await callSend({ ...BASE, service: 'google-drive', connection: {} });
  assert.equal(missingToken.status, 502);
  assert.match(missingToken.data.error, /^Token Google Drive belum tersimpan\./);

  const m = mockFetch(() =>
    json({ error: { message: 'The user does not have sufficient permissions for this file.' } }, 403),
  );
  t.after(() => m.restore());
  const rejected = await callSend({
    ...BASE,
    service: 'google-drive',
    connection: { token: 'ya29.test' },
  });
  assert.equal(rejected.status, 502);
  assert.equal(
    rejected.data.error,
    'Google Drive menolak unggahan (HTTP 403): The user does not have sufficient permissions for this file.',
  );
});

/* ── Gmail (google-workspace) ────────────────────────────────────────── */

test('Gmail: membuat draf dengan alamat tujuan dan isi teks', async (t) => {
  const m = mockFetch(() => json({ message: { id: 'draft-1' } }));
  t.after(() => m.restore());

  const { status, data } = await callSend({
    ...BASE,
    service: 'google-workspace',
    connection: { token: 'ya29.test', label: 'tujuan@example.com' },
  });

  assert.equal(status, 200);
  assert.equal(data.message, 'Draf email dibuat di Gmail.');
  assert.equal(data.url, 'https://mail.google.com/mail/u/0/#drafts?compose=draft-1');
  assert.equal(m.calls.length, 1);
  assert.equal(m.calls[0].url, 'https://gmail.googleapis.com/gmail/v1/users/me/drafts');
  assert.equal(m.calls[0].method, 'POST');
  assert.equal(header(m.calls[0], 'Authorization'), 'Bearer ya29.test');
  const raw = decodeBase64Url(JSON.parse(m.calls[0].body).message.raw);
  assert.equal(
    raw,
    `To: tujuan@example.com\r\nSubject: Catatan Rapat\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n${CONTENT}`,
  );
});

test('Gmail: subjek dibersihkan dan HTML diubah menjadi teks', async (t) => {
  const m = mockFetch(() => json({ message: { id: 'draft-2' } }));
  t.after(() => m.restore());

  const { status, data } = await callSend({
    ...BASE,
    service: 'google-workspace',
    title: 'Halo\r\nDunia',
    mime: 'text/html',
    content: '<style>.x{color:red}</style><script>alert(1)</script><h1>Judul</h1><p>Isi <b>tebal</b></p>',
    connection: { token: 'ya29.test', label: 'bukan-email' },
  });

  assert.equal(status, 200);
  assert.equal(data.ok, true);
  const raw = decodeBase64Url(JSON.parse(m.calls[0].body).message.raw);
  const [head, body] = raw.split('\r\n\r\n');
  assert.ok(!head.includes('To:'));
  assert.ok(head.includes('Subject: Halo Dunia'));
  assert.equal(body, 'Judul Isi tebal');
  assert.ok(!body.includes('alert'));
});

test('Gmail: token dan penolakan API memberi pesan galat', async (t) => {
  const missingToken = await callSend({ ...BASE, service: 'google-workspace', connection: {} });
  assert.equal(missingToken.status, 502);
  assert.match(missingToken.data.error, /^Token Gmail belum tersimpan\./);

  const m = mockFetch(() =>
    json({ error: { message: 'Request had invalid authentication credentials.' } }, 401),
  );
  t.after(() => m.restore());
  const rejected = await callSend({
    ...BASE,
    service: 'google-workspace',
    connection: { token: 'ya29.test' },
  });
  assert.equal(rejected.status, 502);
  assert.equal(
    rejected.data.error,
    'Gmail menolak draf (HTTP 401): Request had invalid authentication credentials.',
  );
});

/* ── Webhook ─────────────────────────────────────────────────────────── */

test('Webhook: mengirim payload JSON lengkap', async (t) => {
  const m = mockFetch(() => json({ ok: true }));
  t.after(() => m.restore());

  const { status, data } = await callSend({
    ...BASE,
    service: 'webhook',
    connection: { webhookUrl: 'https://contoh.id/webhook' },
  });

  assert.equal(status, 200);
  assert.equal(data.message, 'Hasil dikirim ke webhook.');
  assert.equal(m.calls.length, 1);
  assert.equal(m.calls[0].url, 'https://contoh.id/webhook');
  assert.equal(m.calls[0].method, 'POST');
  assert.equal(header(m.calls[0], 'Content-Type'), 'application/json');
  const payload = JSON.parse(m.calls[0].body);
  assert.equal(payload.studio, 'notes');
  assert.equal(payload.title, 'Catatan Rapat');
  assert.equal(payload.brief, 'Ringkas rapat warga');
  assert.equal(payload.fileName, 'catatan-rapat.md');
  assert.equal(payload.mime, 'text/markdown');
  assert.equal(payload.content, CONTENT);
  assert.ok(!Number.isNaN(Date.parse(payload.sentAt)), 'sentAt harus berupa waktu ISO yang sah');
});

test('Webhook: nilai bawaan dipakai bila judul dan nama berkas kosong', async (t) => {
  const m = mockFetch(() => text('ok'));
  t.after(() => m.restore());

  const { status, data } = await callSend({
    service: 'webhook',
    content: 'Isi saja',
    connection: { webhookUrl: 'https://contoh.id/hook' },
  });

  assert.equal(status, 200);
  assert.equal(data.ok, true);
  assert.equal(m.calls[0].url, 'https://contoh.id/hook');
  const payload = JSON.parse(m.calls[0].body);
  assert.equal(payload.studio, 'studio');
  assert.equal(payload.title, 'Hasil studio');
  assert.equal(payload.fileName, 'Hasil-studio.md');
  assert.equal(payload.brief, '');
  assert.equal(payload.mime, 'text/markdown');
});

test('Webhook: URL salah, penolakan HTTP, dan gangguan jaringan memberi pesan galat', async (t) => {
  const badUrl = await callSend({
    ...BASE,
    service: 'webhook',
    connection: { webhookUrl: 'ftp://contoh.id/webhook' },
  });
  assert.equal(badUrl.status, 502);
  assert.equal(
    badUrl.data.error,
    'URL webhook belum diisi dengan benar di Pengaturan → Koneksi layanan → Webhook.',
  );

  const m = mockFetch(() => json({ error: 'Nope' }, 500));
  t.after(() => m.restore());
  const rejected = await callSend({
    ...BASE,
    service: 'webhook',
    connection: { webhookUrl: 'https://contoh.id/webhook' },
  });
  assert.equal(rejected.status, 502);
  assert.equal(rejected.data.error, 'Webhook menolak data (HTTP 500): Nope');
  m.restore();

  const network = mockFetch(() => {
    throw new TypeError('network down');
  });
  t.after(() => network.restore());
  const broken = await callSend({
    ...BASE,
    service: 'webhook',
    connection: { webhookUrl: 'https://contoh.id/webhook' },
  });
  assert.equal(broken.status, 502);
  assert.equal(broken.data.error, 'network down');
  network.restore();

  const timeout = mockFetch(() => {
    const err = new Error('The operation was aborted due to timeout');
    err.name = 'TimeoutError';
    throw err;
  });
  t.after(() => timeout.restore());
  const slow = await callSend({
    ...BASE,
    service: 'webhook',
    connection: { webhookUrl: 'https://contoh.id/webhook' },
  });
  assert.equal(slow.status, 502);
  assert.equal(slow.data.error, 'Waktu permintaan ke layanan eksternal habis. Coba lagi.');
});

/* ── Validasi umum ───────────────────────────────────────────────────── */

test('Rute menolak layanan tak dikenal dan hasil kosong', async () => {
  const unknown = await callSend({ ...BASE, service: 'layanan-lain', connection: {} });
  assert.equal(unknown.status, 400);
  assert.equal(unknown.data.error, 'Layanan eksternal tidak dikenal.');

  const empty = await callSend({
    ...BASE,
    service: 'webhook',
    content: '   \n  ',
    connection: { webhookUrl: 'https://contoh.id/webhook' },
  });
  assert.equal(empty.status, 400);
  assert.equal(empty.data.error, 'Belum ada hasil untuk dikirim.');
});
