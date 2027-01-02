import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/**
 * Tes verifikasi publishPwa dengan mock globalThis.fetch.
 * Tidak bergantung pada browser atau server nyata.
 * Hanya memverifikasi bahwa publishPwa mengembalikan PublishResult dengan url HTTPS.
 */

// Node tidak mengenal import tanpa ekstensi ala bundler (mis. './pwa-export'); pasang resolver .ts.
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

let originalFetch = globalThis.fetch;

function makeFetchMock(responseBody, status = 200) {
  return async (input, init) => {
    const url = typeof input === 'string' ? input : (input.url ?? '');
    if (typeof input === 'string' && input.startsWith('/api/')) {
      return new Response(JSON.stringify(responseBody), {
        status,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(JSON.stringify(responseBody), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  };
}

describe('publishPwa mock', () => {
  beforeEach(() => {
    globalThis.fetch = makeFetchMock({
      url: 'https://contoh-situs-kafe.netlify.app',
      siteId: 'contoh-situs-kafe',
      siteName: 'Contoh Situs Kafe',
      adminUrl: 'https://app.netlify.com/sites/contoh-situs-kafe/deploys',
      deployId: 'deploy-uji',
      state: 'published',
    });
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('mengembalikan PublishResult dengan url HTTPS saat token valid', async () => {
    const html = '<!doctype html><html><body><h1>Kafe Uji</h1></body></html>';
    const result = await publishPwa({
      name: 'Kafe Uji',
      html,
      token: 'token-uji-abc',
      siteId: 'contoh-situs-kafe',
    });

    assert.ok(result, 'result harus terdefinisi');
    assert.ok(result.url && result.url.match(/^https:\/\//), 'url harus HTTPS');
    assert.strictEqual(result.siteId, 'contoh-situs-kafe');
    assert.ok(Array.isArray(result.warnings), 'warnings harus array');
  });

  it('melemparkan error saat token kosong', async () => {
    await assert.rejects(
      () => publishPwa({
        name: 'Kafe Uji',
        html: '<html></html>',
        token: '',
      }),
      /Netlify personal access token belum diisi/,
    );
  });

  it('menolak url yang bukan HTTPS', async () => {
    globalThis.fetch = makeFetchMock({
      url: 'http://contoh-situs-kafe.netlify.app',
      siteId: 'contoh-situs-kafe',
    });
    await assert.rejects(
      () => publishPwa({
        name: 'Kafe Uji',
        html: '<!doctype html><html><body><h1>Kafe Uji</h1></body></html>',
        token: 'token-uji-abc',
      }),
      /alamat HTTPS yang sah/,
    );
  });
});
