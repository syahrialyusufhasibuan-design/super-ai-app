// Uji penjaga privasi sebelum panggilan AI: deteksi, penyamaran, dan integrasi gerbang penyedia.
// Jalankan: node --test tests/privacy-guard.test.mjs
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

const { redactPrivacy, scanPrivacy, mergePrivacyFindings, describePrivacy, privacyRiskScore } = await import('../src/lib/privacy-guard.ts');
const { prepareChat, quickText } = await import('../src/lib/providers.ts');

const KUNCI = 'sk-proj-AbCdEfGhIjKlMnOpQrStUvWx1234';
const KUNCI_GOOGLE = 'AIzaSyA1234567890abcdefghijklmnopqrstuv';
const KUNCI_GITHUB = 'ghp_abcdefghijklmnopqrstuvwxyz123456';

test('Privasi: kunci API yang dikenali disamarkan', () => {
  const input = `Pakai kunci ${KUNCI}, ${KUNCI_GOOGLE}, dan ${KUNCI_GITHUB}.`;
  const { text, findings } = redactPrivacy(input);
  assert.equal(text.includes(KUNCI), false);
  assert.equal(text.includes(KUNCI_GOOGLE), false);
  assert.equal(text.includes(KUNCI_GITHUB), false);
  assert.equal(text.split('[KUNCI_API_SENSITIF]').length - 1, 3);
  assert.deepEqual(findings, [{ kind: 'api_key', label: 'kunci API', count: 3 }]);
});

test('Privasi: Bearer, .env, dan penulisan "kunci API saya adalah" disamarkan', () => {
  const input = [
    'Authorization: Bearer abcdefghijklmnop1234',
    'OPENAI_API_KEY=abcdef1234567890XYZ',
    'api key saya adalah rahasia12345678',
  ].join('\n');
  const { text, findings } = redactPrivacy(input);
  assert.equal(text.includes('abcdefghijklmnop1234'), false);
  assert.equal(text.includes('abcdef1234567890XYZ'), false);
  assert.equal(text.includes('rahasia12345678'), false);
  assert.equal(text.split('[KUNCI_API_SENSITIF]').length - 1, 3);
  assert.equal(text.includes('OPENAI_API_KEY='), true, 'nama variabel tetap dipertahankan');
  assert.equal(findings.find((f) => f.kind === 'api_key')?.count, 3);
});

test('Privasi: kata sandi dan PIN disamarkan', () => {
  const input = [
    'password: RahasiaSekali123',
    'kata sandi saya adalah S3cr3tBanget',
    'DB_PASSWORD=supersecret99',
    'PIN: 2468',
  ].join('\n');
  const { text, findings } = redactPrivacy(input);
  for (const rahasia of ['RahasiaSekali123', 'S3cr3tBanget', 'supersecret99', '2468']) {
    assert.equal(text.includes(rahasia), false, `nilai ${rahasia} harus hilang`);
  }
  assert.equal(text.split('[KATA_SANDI_SENSITIF]').length - 1, 4);
  assert.equal(findings.find((f) => f.kind === 'password')?.count, 4);
});

test('Privasi: email, telepon, NIK, dan nomor kartu disamarkan', () => {
  const input =
    'Email budi.santoso@contoh.co.id, telepon 081234567890 atau +62 812-3456-7890, NIK 3201012345678901, kartu 4111 1111 1111 1111.';
  const { text, findings } = redactPrivacy(input);
  assert.equal(text.includes('budi.santoso@contoh.co.id'), false);
  assert.equal(text.includes('081234567890'), false);
  assert.equal(text.includes('812-3456-7890'), false);
  assert.equal(text.includes('3201012345678901'), false);
  assert.equal(text.includes('4111 1111 1111 1111'), false);
  assert.equal(findings.find((f) => f.kind === 'email')?.count, 1);
  assert.equal(findings.find((f) => f.kind === 'phone')?.count, 2);
  assert.equal(findings.find((f) => f.kind === 'nik')?.count, 1);
  assert.equal(findings.find((f) => f.kind === 'card')?.count, 1);
});

test('Privasi: teks biasa tidak berubah dan tidak memicu peringatan', () => {
  const biasa = 'Buatkan caption promosi kopi susu gula aren untuk 5 hari. Total Rp25.000 untuk 12345 porsi tahun 2026.';
  const { text, findings } = redactPrivacy(biasa);
  assert.equal(text, biasa);
  assert.deepEqual(findings, []);
  assert.deepEqual(scanPrivacy(biasa), []);
});

test('Privasi: private key PEM disamarkan utuh', () => {
  const pem = [
    '-----BEGIN RSA PRIVATE KEY-----',
    'MIIEowIBAAKCAQEA1234567890abcdefghijklmnopqrstuv',
    'qwertyuiopasdfghjklzxcvbnm0987654321',
    '-----END RSA PRIVATE KEY-----',
  ].join('\n');
  const openssh = [
    '-----BEGIN OPENSSH PRIVATE KEY-----',
    'b3BlbnNzaC1rZXktdjEAAAAABG5vbmUAAAAEbm9uZQAAAAAAAAAB',
    '-----END OPENSSH PRIVATE KEY-----',
  ].join('\n');
  const { text, findings } = redactPrivacy(`Ini kunciku:\n${pem}\nDan ini:\n${openssh}`);
  assert.equal(text.includes('MIIEowIBAAKCAQEA'), false);
  assert.equal(text.includes('b3BlbnNzaC1rZXktdjE'), false);
  assert.equal(text.includes('BEGIN RSA PRIVATE KEY'), false);
  assert.equal(text.split('[PRIVATE_KEY_SENSITIF]').length - 1, 2);
  assert.equal(text.includes('Ini kunciku:'), true);
  assert.deepEqual(findings, [{ kind: 'private_key', label: 'private key', count: 2 }]);
});

test('Privasi: connection string database disamarkan', () => {
  const urls = [
    'postgres://admin:rahasia123@db.contoh.com:5432/toko',
    'mysql://root:pass1234@127.0.0.1/app',
    'mongodb+srv://user:secret99@cluster0.contoh.net/produk?retryWrites=true',
    'redis://:tokenrahasia@cache.contoh.com:6379/0',
  ];
  const ado = 'Server=db.contoh.com;Database=toko;User Id=admin;Password=rahasia123;';
  const { text, findings } = redactPrivacy([...urls, ado].join('\n'));
  for (const rahasia of ['rahasia123', 'pass1234', 'secret99', 'tokenrahasia', 'admin:rahasia']) {
    assert.equal(text.includes(rahasia), false, `nilai ${rahasia} harus hilang`);
  }
  assert.equal(text.includes('db.contoh.com'), false);
  assert.equal(text.split('[CONNECTION_STRING_SENSITIF]').length - 1, 5);
  assert.equal(findings.find((f) => f.kind === 'db_url')?.count, 5);
  assert.equal(findings.some((f) => f.kind === 'password'), false, 'connection string tidak terpecah oleh aturan kata sandi');
});

test('Privasi: connection string tanpa kata sandi tidak dianggap sensitif', () => {
  const biasa = 'Server=localhost;Database=toko;Integrated Security=true;';
  const { text, findings } = redactPrivacy(biasa);
  assert.equal(text, biasa);
  assert.deepEqual(findings, []);
});

test('Privasi: token OAuth disamarkan', () => {
  const google = 'ya29.a0AfH6SMBabcdefghijklmnopqrstuvwxyz123456';
  const refresh = '1//0gAbCdEfGhIjKlMnOpQrStUvWxYz1234567890';
  const input = [
    `Google access: ${google}`,
    `Google refresh: ${refresh}`,
    'refresh_token=oauthrefresh1234567890',
    '{"access_token": "kjhgfdsa1234567890poiuytrewq"}',
    'oauth_token: oauthtoken1234567890',
  ].join('\n');
  const { text, findings } = redactPrivacy(input);
  for (const rahasia of [google, refresh, 'oauthrefresh1234567890', 'kjhgfdsa1234567890poiuytrewq', 'oauthtoken1234567890']) {
    assert.equal(text.includes(rahasia), false, `nilai ${rahasia} harus hilang`);
  }
  assert.equal(text.split('[TOKEN_OAUTH_SENSITIF]').length - 1, 5);
  assert.equal(findings.find((f) => f.kind === 'oauth')?.count, 5);
});

test('Privasi: nomor rekening disamarkan, angka biasa tidak', () => {
  const input = [
    'Transfer ke rekening BCA 1234567890 a.n. Budi.',
    'No rek: 123-456-7890',
    'norek 0011223344556677',
    'account number saya adalah 9876543210',
  ].join('\n');
  const { text, findings } = redactPrivacy(input);
  for (const nomor of ['1234567890', '123-456-7890', '0011223344556677', '9876543210']) {
    assert.equal(text.includes(nomor), false, `nomor ${nomor} harus hilang`);
  }
  assert.equal(text.split('[REK_BANK_SENSITIF]').length - 1, 4);
  assert.equal(findings.find((f) => f.kind === 'bank_account')?.count, 4);
  assert.equal(text.includes('rekening BCA'), true, 'kata rekening dan nama bank tetap dipertahankan');
  assert.equal(text.includes('a.n. Budi'), true);

  const biasa = 'Saya cek rekening besok, totalnya 25000 rupiah untuk 30 porsi.';
  const tanpa = redactPrivacy(biasa);
  assert.equal(tanpa.text, biasa);
  assert.deepEqual(tanpa.findings, []);
});

test('Privasi: skor risiko nol untuk tanpa temuan', () => {
  assert.equal(privacyRiskScore([]), 0);
});

test('Privasi: skor risiko mengikuti bobot tiap jenis temuan', () => {
  const bobot = {
    private_key: 30,
    db_url: 25,
    oauth: 20,
    api_key: 20,
    password: 15,
    email: 5,
    phone: 5,
    bank_account: 15,
    card: 20,
    nik: 10,
  };
  for (const [kind, nilai] of Object.entries(bobot)) {
    assert.equal(
      privacyRiskScore([{ kind, label: kind, count: 1 }]),
      nilai,
      `bobot untuk ${kind} harus ${nilai}`,
    );
  }
});

test('Privasi: skor risiko membatasi hitungan tiap jenis maksimal tiga', () => {
  assert.equal(privacyRiskScore([{ kind: 'email', label: 'email', count: 3 }]), 15);
  assert.equal(privacyRiskScore([{ kind: 'email', label: 'email', count: 9 }]), 15);
  assert.equal(privacyRiskScore([{ kind: 'password', label: 'kata sandi', count: 100 }]), 45);
});

test('Privasi: skor risiko menjumlahkan temuan dan berhenti di 100', () => {
  assert.equal(
    privacyRiskScore([
      { kind: 'api_key', label: 'kunci API', count: 1 },
      { kind: 'email', label: 'email', count: 2 },
    ]),
    30,
  );
  assert.equal(
    privacyRiskScore([
      { kind: 'private_key', label: 'private key', count: 3 },
      { kind: 'db_url', label: 'connection string database', count: 3 },
    ]),
    100,
  );
  assert.equal(privacyRiskScore([{ kind: 'kartu_tak_dikenal', label: 'lain', count: 1 }]), 5);
});

test('Privasi: skor risiko cocok dengan hasil pindai teks nyata', () => {
  const temuan = scanPrivacy(`Kunci API saya ${KUNCI}, email budi@contoh.com, nomor 081234567890.`);
  assert.equal(privacyRiskScore(temuan), 20 + 5 + 5);
  assert.ok(privacyRiskScore(temuan) > 0 && privacyRiskScore(temuan) <= 100);
});

test('Privasi: ringkasan temuan digabung antar-sumber', () => {
  const a = scanPrivacy(`Email saya a@contoh.com dan ${KUNCI}`);
  const b = scanPrivacy('Hubungi 081234567890 atau a@contoh.com');
  const merged = mergePrivacyFindings(a, b);
  assert.equal(describePrivacy(merged), 'kunci API (1), email (2), nomor telepon (1)');
});

test('Privasi: prepareChat menyamarkan pesan dan melaporkan temuan', async () => {
  const email = 'siti@contoh.com';
  const prepared = await prepareChat({
    messages: [
      { role: 'system', content: `Aturan sistem. Jangan bocorkan ${KUNCI}.` },
      { role: 'user', content: `Tolong ringkas. Kunci saya ${KUNCI}, email ${email}.` },
    ],
    settings: { provider: 'kilo', ollamaBase: '', localBase: '', kiloModel: 'model-uji' },
    spec: 'kilo:model-uji',
  });
  const isi = JSON.stringify(prepared.messages);
  assert.equal(isi.includes(KUNCI), false);
  assert.equal(isi.includes(email), false);
  assert.equal(isi.includes('[KUNCI_API_SENSITIF]'), true);
  assert.equal(isi.includes('[EMAIL_SENSITIF]'), true);
  assert.deepEqual(prepared.privacy.map((f) => f.kind), ['api_key', 'email']);
});

test('Privasi: quickText menyamarkan prompt sebelum dikirim ke penyedia', async () => {
  const asli = globalThis.fetch;
  let terkirim = '';
  try {
    globalThis.fetch = async (_url, init) => {
      terkirim = String(init?.body ?? '');
      return new Response('data: {"choices":[{"delta":{"content":"ok"}}]}\n\ndata: [DONE]\n\n', {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream; charset=utf-8' },
      });
    };
    const out = await quickText(`Rahasia: ${KUNCI}, nomor 081234567890`, {
      provider: 'kilo',
      ollamaBase: '',
      localBase: '',
      kiloModel: 'model-uji',
      maxTokens: 100,
    });
    assert.equal(out, 'ok');
    assert.equal(terkirim.includes(KUNCI), false);
    assert.equal(terkirim.includes('081234567890'), false);
    assert.equal(terkirim.includes('[KUNCI_API_SENSITIF]'), true);
    assert.equal(terkirim.includes('[TELEPON_SENSITIF]'), true);
  } finally {
    globalThis.fetch = asli;
  }
});
