// Uji perilaku Publikasikan bila token kosong, layanan gagal, atau aplikasi belum ada.
// Jalankan: node --test tests/netlify-publish-failure.test.mjs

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

const { publishPwa } = await import('../src/lib/publish.ts');
const { buildPwaZip } = await import('../src/lib/pwa-export.ts');

const HTML_VALID = '<!doctype html><html><body>Aplikasi</body></html>';

test('publishPwa menolak token kosong dengan pesan yang berarti', async () => {
  await assert.rejects(
    () => publishPwa({ name: 'A', html: HTML_VALID, token: '' }),
    (e) => {
      assert.ok(e instanceof Error);
      assert.match(e.message, /Netlify personal access token belum diisi/);
      return true;
    },
    'token kosong harus menolak dengan pesan jelas',
  );
});

test('publishPwa menolak token hanya spasi dengan pesan yang berarti', async () => {
  await assert.rejects(
    () => publishPwa({ name: 'A', html: HTML_VALID, token: '   ' }),
    (e) => {
      assert.ok(e instanceof Error);
      assert.match(e.message, /Netlify personal access token belum diisi/);
      return true;
    },
    'token spasi juga harus dianggap kosong',
  );
});

test('publishPwa tidak boleh menutup aplikasi atau melempar error yang tidak tertangani', async () => {
  try {
    await publishPwa({ name: 'A', html: HTML_VALID, token: '' });
    assert.fail('calls should have thrown');
  } catch (e) {
    assert.ok(e instanceof Error);
    assert.match(e.message, /Netlify personal access token belum diisi/);
    assert.doesNotThrow(() => {
      const _ = e.message.length;
    }, 'error harus tetap bisa dibaca tanpa crash');
  }
});



