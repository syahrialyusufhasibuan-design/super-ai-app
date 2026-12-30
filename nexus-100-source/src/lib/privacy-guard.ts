/**
 * Penjaga privasi sebelum panggilan AI.
 *
 * Memeriksa teks (prompt, riwayat, isi lampiran) dan menyamarkan kunci API, token OAuth,
 * private key PEM, connection string database, kata sandi, nomor rekening, serta data pribadi
 * (email, nomor telepon, NIK, nomor kartu) sebelum dikirim ke penyedia AI.
 * Modul ini murni TypeScript agar aman dipakai di peramban dan di server.
 */

export type PrivacyKind =
  | 'private_key'
  | 'db_url'
  | 'oauth'
  | 'api_key'
  | 'password'
  | 'email'
  | 'phone'
  | 'bank_account'
  | 'card'
  | 'nik';

export interface PrivacyFinding {
  kind: PrivacyKind;
  label: string;
  count: number;
}

/** Penanda pengganti yang dikirim ke AI. Sengaja huruf besar agar mudah dikenali. */
export const PRIVACY_PLACEHOLDER: Record<PrivacyKind, string> = {
  private_key: '[PRIVATE_KEY_SENSITIF]',
  db_url: '[CONNECTION_STRING_SENSITIF]',
  oauth: '[TOKEN_OAUTH_SENSITIF]',
  api_key: '[KUNCI_API_SENSITIF]',
  password: '[KATA_SANDI_SENSITIF]',
  email: '[EMAIL_SENSITIF]',
  phone: '[TELEPON_SENSITIF]',
  bank_account: '[REK_BANK_SENSITIF]',
  card: '[KARTU_SENSITIF]',
  nik: '[NIK_SENSITIF]',
};

export const PRIVACY_LABEL: Record<PrivacyKind, string> = {
  private_key: 'private key',
  db_url: 'connection string database',
  oauth: 'token OAuth',
  api_key: 'kunci API',
  password: 'kata sandi',
  email: 'email',
  phone: 'nomor telepon',
  bank_account: 'nomor rekening',
  card: 'nomor kartu',
  nik: 'NIK',
};

const ORDER: PrivacyKind[] = [
  'private_key',
  'db_url',
  'oauth',
  'api_key',
  'password',
  'email',
  'phone',
  'bank_account',
  'card',
  'nik',
];

interface Rule {
  kind: PrivacyKind;
  re: RegExp;
  /** Mengembalikan teks pengganti, atau teks asli bila temuan ternyata bukan data sensitif. */
  replace?: (match: RegExpExecArray) => string;
}

/** Algoritma Luhn untuk membedakan nomor kartu dari deretan angka biasa. */
function luhn(digits: string): boolean {
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let value = digits.charCodeAt(i) - 48;
    if (double) {
      value *= 2;
      if (value > 9) value -= 9;
    }
    sum += value;
    double = !double;
  }
  return sum % 10 === 0;
}

const PLACEHOLDER_BRACKET = String.raw`\[[A-Z_]+\]`;

const RULES: Rule[] = [
  // Private key PEM (RSA, EC, OPENSSH, PKCS#8, PGP BLOCK).
  {
    kind: 'private_key',
    re: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY(?: BLOCK)?-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY(?: BLOCK)?-----/g,
  },
  // Connection string database berbentuk URL: postgres://..., mysql://..., mongodb+srv://..., redis://...
  {
    kind: 'db_url',
    re: /\b(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|redis|rediss|mssql|sqlserver|amqp|amqps|oracle|sqlite|libsql|clickhouse|jdbc:[a-z0-9]+):\/\/[^\s'"<>`]+/gi,
  },
  // Connection string gaya ADO.NET: Server=...;Database=...;User Id=...;Password=...;
  {
    kind: 'db_url',
    re: /\b(?:Server|Data Source|Host)=[^;\r\n]+(?:;[^;\r\n]+)+/gi,
    replace: (m) =>
      /(?:password|pwd)\s*=/i.test(m[0]) ? PRIVACY_PLACEHOLDER.db_url : m[0],
  },
  // Token OAuth dengan awalan yang dikenali: Google (ya29., 1//), Yandex (y0_).
  { kind: 'oauth', re: /\bya29\.[A-Za-z0-9_-]{20,}/g },
  { kind: 'oauth', re: /\b1\/\/[A-Za-z0-9_-]{20,}/g },
  { kind: 'oauth', re: /\by0_[A-Za-z0-9_-]{20,}/g },
  // Token OAuth dalam pasangan kunci: access_token=..., "refresh_token": "...", oauth_token=...
  {
    kind: 'oauth',
    re: new RegExp(
      String.raw`\b((?:access|refresh|id|oauth)[_-]?token)\b("?\s*[:=]\s*)(['"]?)(?!${PLACEHOLDER_BRACKET})([A-Za-z0-9._~+/=-]{8,})\3`,
      'gi',
    ),
    replace: (m) => `${m[1]}${m[2]}${m[3]}${PRIVACY_PLACEHOLDER.oauth}`,
  },
  // Kunci API dengan awalan yang dikenali.
  { kind: 'api_key', re: /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{16,}\b/g },
  { kind: 'api_key', re: /\bAIza[0-9A-Za-z_-]{20,}\b/g },
  { kind: 'api_key', re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g },
  { kind: 'api_key', re: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g },
  { kind: 'api_key', re: /\bAKIA[0-9A-Z]{16}\b/g },
  { kind: 'api_key', re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g },
  { kind: 'api_key', re: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}\b/g },
  {
    kind: 'api_key',
    re: /\bBearer\s+[A-Za-z0-9._~+/=-]{12,}/gi,
    replace: () => `Bearer ${PRIVACY_PLACEHOLDER.api_key}`,
  },
  // Gaya berkas .env: OPENAI_API_KEY=..., ACCESS_TOKEN=..., SECRET=...
  {
    kind: 'api_key',
    re: new RegExp(
      String.raw`(^|[\s;(])((?:[A-Z][A-Z0-9_]*)?(?:API_KEY|APIKEY|ACCESS_TOKEN|TOKEN|SECRET_KEY|CLIENT_SECRET|SECRET)\s*=\s*)(['"]?)(?!${PLACEHOLDER_BRACKET})([^\s'",;\r\n]{8,})\3`,
      'gm',
    ),
    replace: (m) => `${m[1]}${m[2]}${PRIVACY_PLACEHOLDER.api_key}`,
  },
  // Penulisan umum: "api key: ...", "kunci API saya adalah ...", "token=...".
  {
    kind: 'api_key',
    re: new RegExp(
      String.raw`\b((?:kunci\s+api|api[\s_-]?key|apikey|access[_-]?token|token|secret(?:[_-]?key)?|client[_-]?secret))\b(\s*(?:saya\s*)?(?:[:=]|adalah)\s*)(['"]?)(?!${PLACEHOLDER_BRACKET})([^\s'",;]{8,})\3`,
      'gi',
    ),
    replace: (m) => `${m[1]}${m[2]}${m[3]}${PRIVACY_PLACEHOLDER.api_key}`,
  },
  // Kata sandi: "password: ...", "kata sandi saya adalah ...", "PIN: 1234".
  {
    kind: 'password',
    re: new RegExp(
      String.raw`\b(password|passwd|pwd|passcode|kata\s+sandi|sandi|pin)\b(\s*(?:saya\s*)?(?:[:=]|adalah)\s*)(['"]?)(?!${PLACEHOLDER_BRACKET})([^\s'",;]{4,})\3`,
      'gi',
    ),
    replace: (m) => `${m[1]}${m[2]}${m[3]}${PRIVACY_PLACEHOLDER.password}`,
  },
  // Gaya berkas .env untuk kata sandi: DB_PASSWORD=..., PASS=...
  {
    kind: 'password',
    re: new RegExp(
      String.raw`(^|[\s;(])([A-Z][A-Z0-9_]*(?:PASSWORD|PASSWD|PASS|PWD)\s*=\s*)(['"]?)(?!${PLACEHOLDER_BRACKET})([^\s'",;\r\n]{4,})\3`,
      'gm',
    ),
    replace: (m) => `${m[1]}${m[2]}${PRIVACY_PLACEHOLDER.password}`,
  },
  // Email.
  { kind: 'email', re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+\b/g },
  // Nomor telepon seluler Indonesia: 08xx, 628xx, +628xx.
  { kind: 'phone', re: /(?<![\w+])(?:\+62[\s-]?|62[\s-]?|0)8[1-9](?:[\s-]?\d){6,10}\b/g },
  // Nomor rekening: diikuti kata "rekening/norek/no rek/akun bank/account number".
  {
    kind: 'bank_account',
    re: /\b(rek(?:ening)?|norek|no\.?\s*rek(?:ening)?|akun(?:\s+bank)?|account(?:\s+(?:number|no\.?))?)\b([^\d\n]{0,30}?)(\d(?:[ -]?\d){7,15})(?!\d)/gi,
    replace: (m) => `${m[1]}${m[2]}${PRIVACY_PLACEHOLDER.bank_account}`,
  },
  // Nomor kartu (13–19 digit, lolos Luhn).
  {
    kind: 'card',
    re: /\b(?:\d[ -]?){12,18}\d\b/g,
    replace: (m) => {
      const digits = m[0].replace(/\D/g, '');
      if (digits.length < 13 || digits.length > 19) return m[0];
      return luhn(digits) ? PRIVACY_PLACEHOLDER.card : m[0];
    },
  },
  // NIK: 16 digit.
  { kind: 'nik', re: /(?<!\d)[1-9]\d{15}(?!\d)/g },
];

function applyRule(
  text: string,
  kind: PrivacyKind,
  re: RegExp,
  replace?: (match: RegExpExecArray) => string,
): { text: string; count: number } {
  re.lastIndex = 0;
  let out = '';
  let last = 0;
  let count = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (!m[0].length) {
      re.lastIndex += 1;
      continue;
    }
    const next = replace ? replace(m) : PRIVACY_PLACEHOLDER[kind];
    if (next === m[0]) continue;
    count += 1;
    out += text.slice(last, m.index) + next;
    last = m.index + m[0].length;
  }
  if (!count) return { text, count: 0 };
  out += text.slice(last);
  return { text: out, count };
}

/** Samarkan semua data sensitif dan laporkan apa saja yang ditemukan. */
export function redactPrivacy(input: string): { text: string; findings: PrivacyFinding[] } {
  if (!input) return { text: input, findings: [] };
  const counts = new Map<PrivacyKind, number>();
  let text = input;
  for (const rule of RULES) {
    const result = applyRule(text, rule.kind, rule.re, rule.replace);
    if (!result.count) continue;
    text = result.text;
    counts.set(rule.kind, (counts.get(rule.kind) ?? 0) + result.count);
  }
  const findings = ORDER.filter((kind) => counts.get(kind)).map((kind) => ({
    kind,
    label: PRIVACY_LABEL[kind],
    count: counts.get(kind) ?? 0,
  }));
  return { text, findings };
}

/** Periksa teks tanpa perlu hasil samaran; `maxChars` membatasi pemindaian di UI agar tetap responsif. */
export function scanPrivacy(input: string, maxChars = 200_000): PrivacyFinding[] {
  if (!input) return [];
  const slice = input.length > maxChars ? input.slice(0, maxChars) : input;
  return redactPrivacy(slice).findings;
}

/** Gabungkan beberapa daftar temuan (mis. draf + lampiran + laporan server). */
export function mergePrivacyFindings(...lists: PrivacyFinding[][]): PrivacyFinding[] {
  const counts = new Map<PrivacyKind, number>();
  for (const list of lists) {
    for (const item of list ?? []) {
      if (!item || !item.count) continue;
      counts.set(item.kind, (counts.get(item.kind) ?? 0) + item.count);
    }
  }
  return ORDER.filter((kind) => counts.get(kind)).map((kind) => ({
    kind,
    label: PRIVACY_LABEL[kind],
    count: counts.get(kind) ?? 0,
  }));
}

/** Skor risiko privasi 0-100 berdasarkan jumlah dan jenis temuan. */
export function privacyRiskScore(findings: PrivacyFinding[]): number {
  if (!findings.length) return 0;
  const weight: Record<PrivacyKind, number> = {
    private_key: 30, db_url: 25, oauth: 20, api_key: 20, password: 15,
    email: 5, phone: 5, bank_account: 15, card: 20, nik: 10,
  };
  const total = findings.reduce((s, f) => s + (weight[f.kind] ?? 5) * Math.min(f.count, 3), 0);
  return Math.min(100, total);
}

export function describePrivacy(findings: PrivacyFinding[]): string {
  return findings.map((f) => `${f.label} (${f.count})`).join(', ');
}
