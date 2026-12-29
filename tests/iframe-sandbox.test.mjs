// Uji pengaman iframe pratinjau HTML: tidak boleh ada sandbox dengan allow-same-origin,
// dan setiap iframe srcDoc (HTML buatan AI/pengguna) wajib punya atribut sandbox.
// Jalankan: node --test tests/iframe-sandbox.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'src');

function daftarBerkas(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) out.push(...daftarBerkas(full));
    else if (/\.(tsx|jsx|ts|js)$/.test(name)) out.push(full);
  }
  return out;
}

/** Ambil semua tag <iframe ...> dari teks sumber; aman untuk tag multi-baris dan atribut berisi '>'. */
function tagIframe(text) {
  const tags = [];
  let i = 0;
  while ((i = text.indexOf('<iframe', i)) >= 0) {
    let j = i + '<iframe'.length;
    let depth = 0;
    let quote = '';
    while (j < text.length) {
      const ch = text[j];
      if (quote) {
        if (ch === quote) quote = '';
      } else if (ch === '"' || ch === "'" || ch === '`') quote = ch;
      else if (ch === '{') depth++;
      else if (ch === '}') depth = Math.max(0, depth - 1);
      else if (depth === 0) {
        if (ch === '>') { j++; break; }
        if (ch === '/' && text[j + 1] === '>') { j += 2; break; }
      }
      j++;
    }
    tags.push(text.slice(i, j));
    i = j;
  }
  return tags;
}

/** Nilai atribut sandbox: string isinya, '(ekspresi)' bila dinamis, null bila tidak ada. */
function nilaiSandbox(tag) {
  const m = tag.match(/\bsandbox\s*=\s*(?:"([^"]*)"|'([^']*)')/);
  if (m) return m[1] ?? m[2];
  if (/\bsandbox\s*=/.test(tag)) return '(ekspresi)';
  if (/\bsandbox(?=\s|\/?>)/.test(tag)) return '';
  return null;
}

function semuaIframe() {
  const found = [];
  for (const file of daftarBerkas(SRC)) {
    const text = readFileSync(file, 'utf8');
    for (const tag of tagIframe(text)) {
      const line = text.slice(0, text.indexOf(tag)).split('\n').length;
      found.push({ file: path.relative(ROOT, file), line, tag, sandbox: nilaiSandbox(tag) });
    }
  }
  return found;
}

test('pendeteksi menangkap sandbox allow-same-origin pada tag iframe', () => {
  const contoh = `
    <iframe title="a" srcDoc={html} sandbox="allow-scripts allow-same-origin" />
    <iframe
      title="b"
      srcDoc={html}
      sandbox="allow-same-origin allow-scripts"
    />
    <iframe title="c" srcDoc={html} sandbox="allow-scripts" />
    <iframe title="d" srcDoc={html} />
  `;
  const iframes = tagIframe(contoh).map(nilaiSandbox);
  assert.deepEqual(iframes, ['allow-scripts allow-same-origin', 'allow-same-origin allow-scripts', 'allow-scripts', null]);
});

test('tidak ada iframe di src dengan sandbox allow-same-origin', () => {
  const iframes = semuaIframe();
  assert.ok(iframes.length >= 10, `seharusnya ada banyak iframe pratinjau, ditemukan ${iframes.length}`);
  const pelanggaran = iframes
    .filter((f) => f.sandbox !== null && /allow-same-origin/.test(f.sandbox))
    .map((f) => `${f.file}:${f.line} sandbox="${f.sandbox}"`);
  assert.deepEqual(pelanggaran, [], `iframe berikut memakai allow-same-origin:\n${pelanggaran.join('\n')}`);
});

test('setiap iframe pratinjau srcDoc punya atribut sandbox tanpa allow-same-origin', () => {
  const preview = semuaIframe().filter((f) => /\bsrcDoc\s*=/.test(f.tag));
  assert.ok(preview.length >= 5, `seharusnya ada beberapa iframe srcDoc, ditemukan ${preview.length}`);
  const tanpaSandbox = preview
    .filter((f) => f.sandbox === null)
    .map((f) => `${f.file}:${f.line} tanpa atribut sandbox`);
  assert.deepEqual(tanpaSandbox, [], `iframe srcDoc berikut belum disandbox:\n${tanpaSandbox.join('\n')}`);
  const pelanggaran = preview
    .filter((f) => f.sandbox !== null && /allow-same-origin/.test(f.sandbox))
    .map((f) => `${f.file}:${f.line} sandbox="${f.sandbox}"`);
  assert.deepEqual(pelanggaran, []);
});

test('if salah satu file memakai allow-same-origin, uji gagal', () => {
  // Bukti bahwa aturan di atas benar-benar menolak pola berbahaya.
  const buruk = tagIframe('<iframe srcDoc={x} sandbox="allow-scripts allow-same-origin" />').map(nilaiSandbox);
  assert.equal(buruk.some((v) => v && /allow-same-origin/.test(v)), true);
});
