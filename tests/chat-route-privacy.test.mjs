// Uji rute /api/chat: prompt dan lampiran teks harus sudah disamarkan sebelum dikirim ke penyedia AI.
// Jalankan: node --test tests/chat-route-privacy.test.mjs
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

const { POST } = await import('../src/app/api/chat/route.ts');

const SETTINGS = {
  provider: 'custom',
  customBase: 'https://mock.local/v1',
  customKey: 'kunci-uji',
  customModel: 'model-uji',
  ollamaBase: '',
  localBase: '',
  temperature: 0.7,
  maxTokens: 100,
};

const KUNCI = 'sk-proj-AbCdEfGhIjKlMnOpQrStUvWx1234';
const EMAIL = 'budi@contoh.com';
const SANDI = 'S3cr3tBanget';
const OAUTH = 'ya29.a0AfH6SMBabcdefghijklmnopqrstuvwxyz123456';
const DB_URL = 'postgres://admin:rahasia123@db.contoh.com:5432/toko';
const REKENING = '8800112233445566';
const PEM = [
  '-----BEGIN RSA PRIVATE KEY-----',
  'MIIEowIBAAKCAQEA1234567890abcdefghijklmnopqrstuv',
  'qwertyuiopasdfghjklzxcvbnm0987654321',
  '-----END RSA PRIVATE KEY-----',
].join('\n');

const SSE_JAWABAN = 'data: {"choices":[{"delta":{"content":"Jawaban tiruan."}}]}\n\ndata: [DONE]\n\n';

function mockProvider() {
  const calls = [];
  const prev = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    calls.push({ url, method: init.method || 'GET', body: String(init.body ?? '') });
    return new Response(SSE_JAWABAN, {
      status: 200,
      headers: { 'Content-Type': 'text/event-stream; charset=utf-8' },
    });
  };
  return {
    calls,
    restore() {
      globalThis.fetch = prev;
    },
  };
}

let ipCounter = 0;
async function callChat(body) {
  ipCounter += 1;
  const ip = `10.9.${Math.floor(ipCounter / 250)}.${(ipCounter % 250) + 1}`;
  const req = new Request('http://localhost/api/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
    body: JSON.stringify(body),
  });
  const res = await POST(req);
  const raw = await res.text();
  const events = [];
  for (const blok of raw.split('\n\n')) {
    const baris = blok.split('\n');
    const ev = baris.find((b) => b.startsWith('event: '))?.slice(7);
    const data = baris.find((b) => b.startsWith('data: '))?.slice(6);
    if (ev && data) events.push({ event: ev, data: JSON.parse(data) });
  }
  return { status: res.status, events };
}

function sentPrompt(call) {
  const payload = JSON.parse(call.body);
  return payload.messages.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n');
}

test('/api/chat: prompt dan lampiran teks disamarkan sebelum dikirim ke penyedia', async (t) => {
  const m = mockProvider();
  t.after(() => m.restore());

  const prompt = `Tolong ringkas. Kunci API saya ${KUNCI}, email ${EMAIL}, password: ${SANDI}.`;
  const lampiran = `Kontak: siti@contoh.com\npassword: ${SANDI}\nKunci: ${KUNCI}`;

  const { status, events } = await callChat({
    mode: 'chat',
    messages: [{ role: 'user', content: prompt }],
    attachments: [{ name: 'catatan.txt', text: lampiran }],
    settings: SETTINGS,
  });

  assert.equal(status, 200);
  assert.equal(m.calls.length, 1, 'rute harus memanggil penyedia satu kali');
  assert.equal(m.calls[0].url, 'https://mock.local/v1/chat/completions');

  // Yang benar-benar dikirim ke penyedia tidak memuat data asli.
  const body = m.calls[0].body;
  for (const rahasia of [KUNCI, EMAIL, SANDI, 'siti@contoh.com']) {
    assert.equal(body.includes(rahasia), false, `body ke penyedia tidak boleh memuat ${rahasia}`);
  }
  const promptTerkirim = sentPrompt(m.calls[0]);
  // Prompt dan isi lampiran sama-sama tersamar, tetapi konteksnya tetap ada.
  assert.equal(promptTerkirim.includes('Tolong ringkas.'), true);
  assert.equal(promptTerkirim.includes('--- Berkas: catatan.txt ---'), true);
  assert.equal(promptTerkirim.includes('Kontak: [EMAIL_SENSITIF]'), true);
  assert.equal(promptTerkirim.split('[KUNCI_API_SENSITIF]').length - 1, 2);
  assert.equal(promptTerkirim.split('[KATA_SANDI_SENSITIF]').length - 1, 2);
  assert.equal(promptTerkirim.split('[EMAIL_SENSITIF]').length - 1, 2);

  // Event meta melaporkan temuan dari prompt dan lampiran.
  const meta = events.find((e) => e.event === 'meta');
  assert.ok(meta, 'event meta harus ada');
  const kinds = meta.data.privacy.map((f) => f.kind);
  assert.deepEqual(kinds, ['api_key', 'password', 'email']);
  assert.equal(meta.data.privacy.find((f) => f.kind === 'api_key').count, 2);
  assert.equal(meta.data.privacy.find((f) => f.kind === 'password').count, 2);
  assert.equal(meta.data.privacy.find((f) => f.kind === 'email').count, 2);
});

test('/api/chat: token OAuth, private key PEM, connection string, dan nomor rekening disamarkan', async (t) => {
  const m = mockProvider();
  t.after(() => m.restore());

  const prompt = `Database: ${DB_URL}\nToken OAuth: ${OAUTH}\nRekening saya ${REKENING}`;
  const lampiran = `Private key:\n${PEM}`;

  const { status, events } = await callChat({
    mode: 'chat',
    messages: [{ role: 'user', content: prompt }],
    attachments: [{ name: 'server.txt', text: lampiran }],
    settings: SETTINGS,
  });

  assert.equal(status, 200);
  assert.equal(m.calls.length, 1);
  const body = m.calls[0].body;
  for (const rahasia of [DB_URL, 'rahasia123', OAUTH, REKENING, 'MIIEowIBAAKCAQEA', 'BEGIN RSA PRIVATE KEY']) {
    assert.equal(body.includes(rahasia), false, `body ke penyedia tidak boleh memuat ${rahasia}`);
  }
  const promptTerkirim = sentPrompt(m.calls[0]);
  assert.equal(promptTerkirim.includes('[CONNECTION_STRING_SENSITIF]'), true);
  assert.equal(promptTerkirim.includes('[TOKEN_OAUTH_SENSITIF]'), true);
  assert.equal(promptTerkirim.includes('[REK_BANK_SENSITIF]'), true);
  assert.equal(promptTerkirim.includes('[PRIVATE_KEY_SENSITIF]'), true);
  assert.equal(promptTerkirim.includes('--- Berkas: server.txt ---'), true);

  const meta = events.find((e) => e.event === 'meta');
  assert.ok(meta);
  assert.deepEqual(meta.data.privacy.map((f) => f.kind), [
    'private_key',
    'db_url',
    'oauth',
    'bank_account',
  ]);
});
