/**
 * Penyimpanan ringan Studio Kode AI: satu ruang kerja berkas + riwayat chat asisten.
 * Berkas disimpan di localStorage per profil, sama seperti studio lain.
 */
import { workspaceKey } from './profiles';
import { streamChat } from './client';
import type { Settings } from './types';

export interface AiCodeFile {
  path: string;
  content: string;
}

export interface AiCodeMessage {
  role: 'user' | 'assistant';
  content: string;
  at: number;
}

export interface AiCodeWorkspace {
  files: AiCodeFile[];
  activePath: string;
  chat: AiCodeMessage[];
  updatedAt: number;
}

const KEY = 'superai.aicode.v1';
const MAX_FILES = 20;
const MAX_FILE_CHARS = 60_000;
const MAX_CHAT = 60;
const EXT = /\.(html?|css|js|mjs|json|md|txt|csv|svg|tsx?|jsx|py)$/i;

export const AI_CODE_STARTER: AiCodeFile[] = [
  {
    path: 'index.html',
    content:
      '<!doctype html>\n<html lang="id">\n<head>\n  <meta charset="utf-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1">\n  <title>Halaman pertama</title>\n  <style>\n    body { font-family: system-ui, sans-serif; margin: 2rem; background: #0b1020; color: #e6ecff; }\n    button { padding: 0.5rem 1rem; border-radius: 0.5rem; border: 0; background: #6366f1; color: #fff; cursor: pointer; }\n  </style>\n</head>\n<body>\n  <h1>Halo dari Studio Kode AI</h1>\n  <p>Minta asisten di kanan untuk mengubah berkas ini.</p>\n  <button id="tombol">Klik saya</button>\n  <p id="hasil"></p>\n  <script>\n    document.getElementById("tombol").addEventListener("click", () => {\n      document.getElementById("hasil").textContent = "Tombol diklik pada " + new Date().toLocaleTimeString("id-ID");\n    });\n  </script>\n</body>\n</html>\n',
  },
  { path: 'styles.css', content: '/* Gaya tambahan untuk halaman. */\n' },
];

export function emptyWorkspace(): AiCodeWorkspace {
  return { files: AI_CODE_STARTER.map((f) => ({ ...f })), activePath: 'index.html', chat: [], updatedAt: Date.now() };
}

export function loadAiCode(): AiCodeWorkspace {
  if (typeof window === 'undefined') return emptyWorkspace();
  try {
    const raw = localStorage.getItem(workspaceKey(KEY));
    if (!raw) return emptyWorkspace();
    const data = JSON.parse(raw) as Partial<AiCodeWorkspace>;
    const files = Array.isArray(data.files)
      ? data.files
          .filter((f): f is AiCodeFile => Boolean(f) && typeof f.path === 'string' && typeof f.content === 'string')
          .slice(0, MAX_FILES)
          .map((f) => ({ path: f.path, content: f.content.slice(0, MAX_FILE_CHARS) }))
      : [];
    if (!files.length) return emptyWorkspace();
    const chat = Array.isArray(data.chat)
      ? data.chat
          .filter((m): m is AiCodeMessage => Boolean(m) && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
          .slice(-MAX_CHAT)
      : [];
    const activePath = files.some((f) => f.path === data.activePath) ? (data.activePath as string) : files[0].path;
    return { files, activePath, chat, updatedAt: Number(data.updatedAt) || Date.now() };
  } catch {
    return emptyWorkspace();
  }
}

export function saveAiCode(ws: AiCodeWorkspace): boolean {
  if (typeof window === 'undefined') return false;
  try {
    localStorage.setItem(
      workspaceKey(KEY),
      JSON.stringify({
        files: ws.files.slice(0, MAX_FILES).map((f) => ({ path: f.path, content: f.content.slice(0, MAX_FILE_CHARS) })),
        activePath: ws.activePath,
        chat: ws.chat.slice(-MAX_CHAT),
        updatedAt: Date.now(),
      }),
    );
    return true;
  } catch {
    return false;
  }
}

/** Nama berkas relatif yang aman; ekstensi kode/teks yang didukung saja. */
export function safeAiCodePath(raw: string): string {
  const p = String(raw || '').trim().replace(/\\/g, '/').replace(/\/+/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
  if (!p || p.includes('..') || p.length > 80) return '';
  if (!EXT.test(p)) return '';
  if (!/^[A-Za-z0-9._\- /]+$/.test(p)) return '';
  return p;
}

export interface AiCodeDiffLine {
  kind: 'same' | 'add' | 'del';
  text: string;
  oldLine?: number;
  newLine?: number;
}

function splitAiCodeLines(src: string): string[] {
  const lines = src.replace(/\r\n/g, '\n').split('\n');
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

/** Bandingkan isi lama dan baru per baris: same, add, atau del. */
export function diffAiCode(before: string, after: string): AiCodeDiffLine[] {
  const a = splitAiCodeLines(before);
  const b = splitAiCodeLines(after);
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const out: AiCodeDiffLine[] = [];
  for (let i = 0; i < start; i++) out.push({ kind: 'same', text: a[i], oldLine: i + 1, newLine: i + 1 });
  const midA = a.slice(start, endA);
  const midB = b.slice(start, endB);
  const n = midA.length;
  const m = midB.length;
  if (n && m && n * m <= 4_000_000) {
    const w = m + 1;
    const dp = new Uint16Array((n + 1) * w);
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        dp[i * w + j] =
          midA[i] === midB[j]
            ? dp[(i + 1) * w + j + 1] + 1
            : Math.max(dp[(i + 1) * w + j], dp[i * w + j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (midA[i] === midB[j]) {
        out.push({ kind: 'same', text: midA[i], oldLine: start + i + 1, newLine: start + j + 1 });
        i++;
        j++;
      } else if (dp[(i + 1) * w + j] >= dp[i * w + j + 1]) {
        out.push({ kind: 'del', text: midA[i], oldLine: start + i + 1 });
        i++;
      } else {
        out.push({ kind: 'add', text: midB[j], newLine: start + j + 1 });
        j++;
      }
    }
    while (i < n) out.push({ kind: 'del', text: midA[i], oldLine: start + i + 1 }), i++;
    while (j < m) out.push({ kind: 'add', text: midB[j], newLine: start + j + 1 }), j++;
  } else {
    midA.forEach((text, i) => out.push({ kind: 'del', text, oldLine: start + i + 1 }));
    midB.forEach((text, j) => out.push({ kind: 'add', text, newLine: start + j + 1 }));
  }
  for (let i = 0; endA + i < a.length; i++) {
    out.push({ kind: 'same', text: a[endA + i], oldLine: endA + i + 1, newLine: endB + i + 1 });
  }
  return out;
}

export interface AiCodeExtract {
  code: string;
  /** false = pagar kode atau </html> belum ditutup, jadi jawaban kemungkinan terpotong. */
  closed: boolean;
}

/** Ambil isi blok kode pertama; blok yang belum ditutup tetap diambil sebagai usulan terpotong. */
export function extractAiCodeDetailed(raw: string): AiCodeExtract {
  const t = String(raw || '');
  const open = /```[A-Za-z0-9_+-]*[ \t]*\r?\n/.exec(t);
  if (open) {
    const start = open.index + open[0].length;
    const close = t.indexOf('```', start);
    if (close >= 0) return { code: t.slice(start, close).replace(/\s+$/, '') + '\n', closed: true };
    const partial = t.slice(start).replace(/\s+$/, '');
    return { code: partial ? partial + '\n' : '', closed: false };
  }
  const trimmed = t.trim();
  if (/^<(!doctype|html)/i.test(trimmed)) return { code: trimmed + '\n', closed: /<\/html\s*>/i.test(trimmed) };
  return { code: '', closed: false };
}

/** Ambil isi blok kode pertama dari jawaban AI; kosong bila tidak ada kode. */
export function extractAiCode(raw: string): string {
  return extractAiCodeDetailed(raw).code;
}

/** Potongan lanjutan dari jawaban AI: buang pagar kode di awal/akhir. */
export function extractAiCodeFragment(raw: string): string {
  const t = String(raw || '');
  const open = /```[A-Za-z0-9_+-]*[ \t]*\r?\n/.exec(t);
  const body = open ? t.slice(open.index + open[0].length) : t.replace(/^```[A-Za-z0-9_+-]*[ \t]*\r?\n?/, '');
  return body.replace(/```\s*$/, '').replace(/\s+$/, '');
}

function balanced(code: string): boolean {
  const count = (ch: string) => code.split(ch).length - 1;
  return count('{') === count('}') && count('(') === count(')') && count('[') === count(']');
}

function codeClosed(path: string, code: string, fencedClosed: boolean): boolean {
  if (/\.html?$/i.test(path)) return /<\/html\s*>/i.test(code);
  return fencedClosed || balanced(code);
}

export interface AiCodeGenOpts {
  path: string;
  prompt: string;
  settings: Settings;
  signal?: AbortSignal;
  onQuota?: (retryAfterMs: number) => void;
  onDelta?: (text: string) => void;
  onNote?: (text: string) => void;
}

/**
 * Minta AI menulis isi lengkap satu berkas. Model gratis sering memotong jawaban panjang,
 * jadi bila pagar kode belum ditutup, permintaan lanjutan dikirim otomatis sampai selesai.
 */
export async function generateAiCode(o: AiCodeGenOpts): Promise<{ code: string; closed: boolean; raw: string }> {
  const tuned: Settings = { ...o.settings, maxTokens: Math.max(o.settings.maxTokens || 0, 8000) };
  const ask = (content: string): Promise<string> =>
    new Promise<string>((resolve, reject) => {
      let acc = '';
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        resolve(acc);
      };
      const fail = (msg: string, retryAfterMs?: number) => {
        if (settled) return;
        settled = true;
        if (retryAfterMs) o.onQuota?.(retryAfterMs);
        reject(new Error(msg));
      };
      streamChat(
        { messages: [{ role: 'user', content }], mode: 'coding', settings: tuned },
        {
          onDelta: (t) => {
            acc += t;
            o.onDelta?.(acc);
          },
          onDone: done,
          onError: fail,
        },
        o.signal ?? new AbortController().signal,
      )
        .then(done)
        .catch((e) => {
          if (settled) return;
          settled = true;
          reject(e);
        });
    });

  const raw = await ask(o.prompt);
  let ex = extractAiCodeDetailed(raw);
  let code = ex.code;
  let closed = code ? codeClosed(o.path, code, ex.closed) : false;
  if (!code && !/\.html?$/i.test(o.path)) {
    // Model kadang membalas kode telanjang tanpa pagar — tetap dijadikan usulan, bukan dibuang.
    const bare = raw.trim();
    if (
      bare.length >= 20 &&
      !/^(maaf|saya tidak|tidak bisa|sorry|i (?:can't|cannot))\b/i.test(bare) &&
      /[{};=()\[\]:]/.test(bare)
    ) {
      code = `${bare}\n`;
      closed = balanced(code);
    }
  }
  let rounds = 0;
  while (code && !closed && rounds < 3 && !o.signal?.aborted && code.length < 140_000) {
    rounds++;
    o.onNote?.(`Bagian ${rounds} selesai (${code.length.toLocaleString('id-ID')} karakter) — AI melanjutkan berkasnya…`);
    const tail = code.slice(-700);
    const more = await ask(
      `Lanjutkan TEPAT setelah karakter terakhir isi berkas ${o.path} ini, tanpa mengulang bagian yang sudah ada, tanpa prosa, sampai berkas selesai.\n---\n${tail}\n---`,
    );
    const piece = extractAiCodeFragment(more).trim();
    if (!piece) break;
    if (code.replace(/\s+$/, '').endsWith(piece.slice(-60).trim())) break;
    const clean = code.replace(/\s+$/, '');
    // Model kadang mengulang seluruh berkas meski diminta melanjutkan — pakai versi barunya.
    const rewrite = piece.length >= clean.length * 0.8 && (/\.html?$/i.test(o.path) ? /<html[\s>]|<!doctype/i.test(piece) : piece.length > 400);
    code = `${rewrite ? piece : `${clean}\n${piece}`}\n`;
    ex = { code, closed: /```\s*$/.test(more.trim()) };
    closed = codeClosed(o.path, code, ex.closed);
  }
  return { code, closed, raw };
}
