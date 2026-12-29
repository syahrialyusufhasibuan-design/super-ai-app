import type { WsFile } from './workfs';

export type SecuritySeverity = 'tinggi' | 'sedang' | 'rendah';

export interface SecurityFinding {
  id: string;
  severity: SecuritySeverity;
  category: string;
  cwe: string;
  path: string;
  line: number;
  snippet: string;
  remediation: string;
  confidence: 'tinggi' | 'sedang';
}

const JAVASCRIPT = /\.(?:[cm]?js|jsx|ts|mts|cts|tsx)$/i;
const HTML = /\.(?:html?|svg)$/i;

function normalizePath(path: string): string {
  return path.trim().replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+/g, '/').replace(/^\/+/, '');
}

function lineStarts(source: string): number[] {
  const starts = [0];
  for (let i = 0; i < source.length; i += 1) {
    if (source[i] === '\n') starts.push(i + 1);
  }
  return starts;
}

function lineAt(starts: number[], index: number): number {
  let low = 0;
  let high = starts.length - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if (starts[middle] <= index) low = middle + 1;
    else high = middle - 1;
  }
  return high + 1;
}

function lineOf(source: string, index: number): string {
  const start = source.lastIndexOf('\n', index - 1) + 1;
  const end = source.indexOf('\n', index);
  return source.slice(start, end === -1 ? source.length : end).replace(/\r$/, '');
}

function maskJavaScript(source: string, hideStrings: boolean): string {
  const output = source.split('');
  let state: 'code' | 'single' | 'double' | 'template' | 'line-comment' | 'block-comment' = 'code';
  const blank = (index: number) => {
    if (output[index] !== undefined && output[index] !== '\n' && output[index] !== '\r') output[index] = ' ';
  };
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    const next = source[i + 1];
    if (state === 'line-comment') {
      blank(i);
      if (char === '\n') state = 'code';
      continue;
    }
    if (state === 'block-comment') {
      blank(i);
      if (char === '*' && next === '/') {
        blank(i + 1);
        i += 1;
        state = 'code';
      }
      continue;
    }
    if (state !== 'code') {
      if (hideStrings) blank(i);
      if (char === '\\') {
        if (hideStrings) blank(i + 1);
        i += 1;
      } else if ((state === 'single' && char === "'") || (state === 'double' && char === '"') || (state === 'template' && char === '`')) {
        state = 'code';
      }
      continue;
    }
    if (char === "'" || char === '"' || char === '`') {
      state = char === "'" ? 'single' : char === '"' ? 'double' : 'template';
      if (hideStrings) blank(i);
    } else if (char === '/' && next === '/') {
      blank(i);
      blank(i + 1);
      i += 1;
      state = 'line-comment';
    } else if (char === '/' && next === '*') {
      blank(i);
      blank(i + 1);
      i += 1;
      state = 'block-comment';
    }
  }
  return output.join('');
}

function maskHtmlComments(source: string): string {
  return source.replace(/<!--[\s\S]*?-->/g, (comment) => comment.replace(/[^\r\n]/g, ' '));
}

function attribute(tag: string, name: string): { value: string; index: number } | null {
  const pattern = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'=<>\u0060]+))`, 'i');
  const match = pattern.exec(tag);
  if (!match) return null;
  const value = match[1] ?? match[2] ?? match[3] ?? '';
  return { value: value.trim(), index: match.index + match[0].indexOf(value, match[0].indexOf('=') + 1) };
}

function sensitiveKey(key: string): boolean {
  const parts = key
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[^a-z0-9]+/gi, '-')
    .toLowerCase()
    .split('-')
    .filter(Boolean);
  const joined = parts.join('');
  if (['apikey', 'privatekey', 'accesskey', 'secretkey'].includes(joined)) return true;
  if (parts.some((part) => ['password', 'passwd', 'pwd', 'secret', 'credential'].includes(part))) return true;
  return parts[parts.length - 1] === 'token';
}

function placeholderSecret(value: string): boolean {
  const clean = value.trim();
  const lower = clean.toLowerCase();
  if (!clean) return true;
  if (/^(?:null|none|undefined|true|false)$/i.test(clean)) return true;
  if (/^(?:your[-_ ]?|replace[-_ ]?|change[-_ ]?|example|sample|dummy|test|placeholder|redacted|masked)/i.test(clean)) return true;
  if (/^(?:x{3,}|\*{3,}|\.{3,}|<.+>|\{\{.*\}\}|\$\{.*\}|process\.env|env\.|\$[A-Za-z_])/i.test(clean)) return true;
  return lower.length < 4;
}

function redact(text: string, secrets: string[] = []): string {
  let result = text;
  for (const secret of Array.from(new Set(secrets.filter((value) => value.length >= 3))).sort((a, b) => b.length - a.length)) {
    result = result.split(secret).join('[DIRAHASIAKAN]');
  }
  result = result.replace(
    /((?:['"])?[A-Za-z_$][\w$-]*(?:['"])?\s*[:=]\s*)(['"])[^'"\r\n]*\2/g,
    (full, prefix: string, quote: string) => {
      const key = prefix.replace(/['"]/g, '').split(/[:=]/)[0].trim();
      return sensitiveKey(key) ? `${prefix}${quote}[DIRAHASIAKAN]${quote}` : full;
    },
  );
  result = result.replace(
    /((?:localStorage|sessionStorage)\s*\.\s*setItem\s*\(\s*['"][^'"]+['"]\s*,\s*)(['"])[^'"\r\n]*\2/gi,
    '$1$2[DIRAHASIAKAN]$2',
  );
  return result;
}

function snippet(source: string, index: number, secrets: string[] = []): string {
  const clean = redact(lineOf(source, index), secrets).replace(/\s+/g, ' ').trim();
  return clean.length > 180 ? `${clean.slice(0, 179)}…` : clean;
}

function stableId(path: string, line: number, category: string): string {
  const value = `${path}\u0000${line}\u0000${category}`;
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `SEC-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

function dynamicExpression(value: string): boolean {
  let quote = '';
  for (let i = 0; i < value.length; i += 1) {
    const char = value[i];
    if (quote === '`') {
      if (char === '\\') i += 1;
      else if (char === '`') quote = '';
      else if (char === '$' && value[i + 1] === '{') return true;
    } else if (quote) {
      if (char === '\\') i += 1;
      else if (char === quote) quote = '';
    } else if (char === "'" || char === '"' || char === '`') {
      quote = char;
    } else if (/[A-Za-z_$]/.test(char)) {
      const word = /^[A-Za-z_$][\w$]*/.exec(value.slice(i))?.[0] || '';
      if (!/^(?:true|false|null|undefined|NaN)$/.test(word)) return true;
      i += word.length - 1;
    }
  }
  return false;
}

function stringLiterals(source: string): { start: number; end: number; quote: string; content: string }[] {
  const literals: { start: number; end: number; quote: string; content: string }[] = [];
  let state = '';
  let start = 0;
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (!state) {
      if (char === "'" || char === '"' || char === '`') {
        state = char;
        start = i;
      }
      continue;
    }
    if (char === '\\') {
      i += 1;
      continue;
    }
    if (char === state) {
      literals.push({ start, end: i + 1, quote: state, content: source.slice(start + 1, i) });
      state = '';
    }
  }
  return literals;
}

export function scanWorkspaceSecurity(files: WsFile[]): { findings: SecurityFinding[]; scannedFiles: number; level: 'L1 statis lokal' } {
  const findings = new Map<string, SecurityFinding>();
  const add = (finding: Omit<SecurityFinding, 'id'>) => {
    const key = `${finding.path}\u0000${finding.line}\u0000${finding.category}`;
    if (!findings.has(key)) findings.set(key, { ...finding, id: stableId(finding.path, finding.line, finding.category) });
  };

  const scanJavaScript = (path: string, source: string) => {
    const starts = lineStarts(source);
    const visible = maskJavaScript(source, false);
    const code = maskJavaScript(source, true);
    let match: RegExpExecArray | null;

    const htmlSinks = /\.\s*(innerHTML|outerHTML)\s*(\+?=)/g;
    while ((match = htmlSinks.exec(code))) {
      const valueStart = match.index + match[0].length;
      const semicolon = visible.indexOf(';', valueStart);
      const newline = visible.indexOf('\n', valueStart);
      const first = visible.slice(valueStart).search(/\S/);
      let end = semicolon === -1 ? Math.min(visible.length, valueStart + 320) : semicolon;
      if (newline !== -1 && valueStart + first < newline) end = Math.min(end, newline);
      if (dynamicExpression(visible.slice(valueStart, end))) {
        const line = lineAt(starts, match.index);
        const dangerous = /sanitize|escape|dompurify/i.test(visible.slice(valueStart, end));
        add({
          severity: 'tinggi', category: 'XSS DOM', cwe: 'CWE-79', path, line,
          snippet: snippet(source, match.index),
          remediation: 'Jangan masukkan data dinamis ke innerHTML/outerHTML. Gunakan textContent atau sanitasi HTML yang teruji.',
          confidence: dangerous ? 'sedang' : 'tinggi',
        });
      }
    }

    const writes = /\bdocument\s*\.\s*write(?:ln)?\s*\(/g;
    while ((match = writes.exec(code))) {
      const line = lineAt(starts, match.index);
      add({
        severity: 'tinggi', category: 'XSS DOM', cwe: 'CWE-79', path, line,
        snippet: snippet(source, match.index),
        remediation: 'Ganti document.write dengan pembuatan elemen DOM dan textContent agar isi tidak ditafsirkan sebagai HTML.',
        confidence: 'tinggi',
      });
    }

    const execution = /\beval\s*\(|\bnew\s+Function\s*\(/g;
    while ((match = execution.exec(code))) {
      const line = lineAt(starts, match.index);
      add({
        severity: 'tinggi', category: 'Eksekusi kode dinamis', cwe: 'CWE-95', path, line,
        snippet: snippet(source, match.index),
        remediation: 'Hindari eval dan new Function. Gunakan struktur data serta fungsi yang tetap.',
        confidence: 'tinggi',
      });
    }

    const storagePatterns = [
      /\b(?:localStorage|sessionStorage)\s*\.\s*setItem\s*\(\s*(['"])([^'"\r\n]+)\1\s*,\s*/g,
      /\b(?:localStorage|sessionStorage)\s*\[\s*(['"])([^'"\r\n]+)\1\s*\]\s*=\s*/g,
      /\b(?:localStorage|sessionStorage)\s*\.\s*([A-Za-z_$][\w$]*)\s*=\s*/g,
    ];
    for (const pattern of storagePatterns) {
      while ((match = pattern.exec(visible))) {
        if (code[match.index] === ' ') continue;
        const key = match[2] || match[1];
        if (!sensitiveKey(key)) continue;
        const line = lineAt(starts, match.index);
        const tail = visible.slice(match.index + match[0].length);
        const literal = /^\s*(['"])([^'"\r\n]*)\1/.exec(tail);
        const secrets = literal && !placeholderSecret(literal[2]) ? [literal[2]] : [];
        add({
          severity: 'tinggi', category: 'Penyimpanan kredensial', cwe: 'CWE-522', path, line,
          snippet: snippet(source, match.index, secrets),
          remediation: 'Jangan simpan password, token, atau API key di localStorage/sessionStorage. Gunakan cookie HttpOnly yang dikelola server atau memori sesi.',
          confidence: 'tinggi',
        });
      }
    }

    const credentials = /(['"]?)([A-Za-z_$][\w$-]*)\1\s*(?:=|:)\s*(['"])([^'"\r\n]*)\3/g;
    while ((match = credentials.exec(visible))) {
      if (!sensitiveKey(match[2])) continue;
      const keyIndex = match.index + match[0].indexOf(match[2]);
      const quotedKey = Boolean(match[1]) && code.slice(match.index, match.index + match[0].length).includes(':');
      if (code[keyIndex] === ' ' && !quotedKey) continue;
      const value = match[4];
      if (placeholderSecret(value)) continue;
      const line = lineAt(starts, match.index);
      add({
        severity: 'tinggi', category: 'Kredensial hardcoded', cwe: 'CWE-798', path, line,
        snippet: snippet(source, match.index, [value]),
        remediation: 'Hapus nilai rahasia dari kode, rotasi kredensial yang terpapar, dan ambil nilai dari konfigurasi server atau pengelola secret.',
        confidence: value.length >= 8 ? 'tinggi' : 'sedang',
      });
    }

    for (const literal of stringLiterals(visible)) {
      if (!/^\s*(?:select|insert|update|delete|drop|alter|with)\b/i.test(literal.content)) continue;
      const after = visible.slice(literal.end, literal.end + 240);
      const before = visible.slice(Math.max(0, literal.start - 100), literal.start);
      const interpolated = literal.quote === '`' && /\$\{[^}]+\}/.test(literal.content);
      const concatenated = /^\s*\+\s*(?:[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*|\()/.test(after) || /\+\s*$/.test(before);
      if (!interpolated && !concatenated) continue;
      const line = lineAt(starts, literal.start);
      add({
        severity: 'tinggi', category: 'Injeksi SQL', cwe: 'CWE-89', path, line,
        snippet: snippet(source, literal.start),
        remediation: 'Gunakan prepared statement atau parameter binding; jangan menyusun SQL dengan concatenation atau template interpolation.',
        confidence: 'tinggi',
      });
    }

    const weakRandom = /\b([A-Za-z_$][\w$]*)\s*[:=]\s*Math\s*\.\s*random\s*\(/g;
    while ((match = weakRandom.exec(code))) {
      const securityName = /^(?:(?:secure|security|session|auth|verification|reset|csrf|request|tracking|unique)[_-]?id|uuid)$/i.test(match[1]);
      if (!sensitiveKey(match[1]) && !securityName) continue;
      const line = lineAt(starts, match.index);
      add({
        severity: 'tinggi', category: 'Entropi lemah', cwe: 'CWE-330', path, line,
        snippet: snippet(source, match.index),
        remediation: 'Gunakan crypto.getRandomValues() atau crypto.randomUUID() untuk token dan ID yang berkaitan dengan keamanan.',
        confidence: 'tinggi',
      });
    }
  };

  const scanMarkup = (path: string, source: string) => {
    const visible = maskHtmlComments(source);
    const starts = lineStarts(source);
    const tags = /<\s*(script|a|area)\b[^>]*>/gi;
    let match: RegExpExecArray | null;
    while ((match = tags.exec(visible))) {
      const tag = match[0];
      const tagIndex = match.index;
      if (match[1].toLowerCase() === 'script') {
        const src = attribute(tag, 'src');
        if (src && /^http:\/\//i.test(src.value)) {
          const line = lineAt(starts, tagIndex + src.index);
          add({
            severity: 'tinggi', category: 'Skrip HTTP', cwe: 'CWE-319', path, line,
            snippet: snippet(source, tagIndex + src.index),
            remediation: 'Muat skrip melalui HTTPS atau sajikan salinan lokal yang tepercaya.',
            confidence: 'tinggi',
          });
        }
      } else {
        const target = attribute(tag, 'target');
        const rel = attribute(tag, 'rel');
        if (target?.value.toLowerCase() === '_blank' && !/(?:^|\s)(?:noopener|noreferrer)(?:\s|$)/i.test(rel?.value || '')) {
          const line = lineAt(starts, tagIndex + (target?.index || 0));
          add({
            severity: 'sedang', category: 'Tabnabbing', cwe: 'CWE-1022', path, line,
            snippet: snippet(source, tagIndex + (target?.index || 0)),
            remediation: 'Tambahkan rel="noopener noreferrer" pada tautan dengan target="_blank".',
            confidence: 'tinggi',
          });
        }
      }
    }

    const scripts = /<\s*script\b([^>]*)>([\s\S]*?)<\s*\/\s*script\s*>/gi;
    while ((match = scripts.exec(visible))) {
      if (attribute(match[1], 'src')) continue;
      const body = match[2];
      const bodyLine = lineAt(starts, match.index + match[0].indexOf('>') + 1);
      scanJavaScript(path, `${'\n'.repeat(bodyLine - 1)}${body}`);
    }
  };

  const ordered = files
    .filter((file) => file && typeof file.path === 'string' && typeof file.content === 'string')
    .map((file) => ({ path: normalizePath(file.path) || '(tanpa nama)', content: file.content }))
    .sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);

  for (const file of ordered) {
    if (JAVASCRIPT.test(file.path)) scanJavaScript(file.path, file.content);
    else if (HTML.test(file.path)) scanMarkup(file.path, file.content);
    else if (/\.json$/i.test(file.path)) {
      const starts = lineStarts(file.content);
      const credentials = /(["'])([^"'\r\n]+)\1\s*:\s*(['"])([^"'\r\n]*)\3/g;
      let match: RegExpExecArray | null;
      while ((match = credentials.exec(file.content))) {
        if (!sensitiveKey(match[2]) || placeholderSecret(match[4])) continue;
        const line = lineAt(starts, match.index);
        add({
          severity: 'tinggi', category: 'Kredensial hardcoded', cwe: 'CWE-798', path: file.path, line,
          snippet: snippet(file.content, match.index, [match[4]]),
          remediation: 'Hapus nilai rahasia dari berkas, rotasi kredensial yang terpapar, dan simpan konfigurasi di server atau pengelola secret.',
          confidence: match[4].length >= 8 ? 'tinggi' : 'sedang',
        });
      }
    }
  }

  const rank: Record<SecuritySeverity, number> = { tinggi: 0, sedang: 1, rendah: 2 };
  return {
    findings: Array.from(findings.values()).sort((a, b) => rank[a.severity] - rank[b.severity] || (a.path < b.path ? -1 : a.path > b.path ? 1 : 0) || a.line - b.line || (a.category < b.category ? -1 : a.category > b.category ? 1 : 0)),
    scannedFiles: ordered.length,
    level: 'L1 statis lokal',
  };
}

export function securityScanSummary(result: ReturnType<typeof scanWorkspaceSecurity>): string {
  const tinggi = result.findings.filter((finding) => finding.severity === 'tinggi').length;
  const sedang = result.findings.filter((finding) => finding.severity === 'sedang').length;
  const rendah = result.findings.filter((finding) => finding.severity === 'rendah').length;
  const categories = Array.from(new Set(result.findings.map((finding) => finding.category)));
  const categoryText = categories.length ? ` Kategori: ${categories.slice(0, 5).join(', ')}${categories.length > 5 ? ', dll.' : ''}.` : '';
  return `Pemindaian keamanan ${result.level}: ${result.scannedFiles} berkas, ${result.findings.length} temuan (${tinggi} tinggi, ${sedang} sedang, ${rendah} rendah).${categoryText} Ini pemeriksaan statis terbatas, bukan audit menyeluruh; tidak mencakup pemindaian cloud atau dependency.`;
}
