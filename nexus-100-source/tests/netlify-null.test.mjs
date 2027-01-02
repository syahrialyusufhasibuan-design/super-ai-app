// Uji bahwa publishAppFromChat mengembalikan null tanpa error bila settings.netlifyToken kosong.
// Jalankan: node --test tests/netlify-null.test.mjs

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
      const file = resolveTs(path.join(ROOT, 'tests', 'next-server-mock.ts'));
      if (file) return { url: pathToFileURL(file).href, shortCircuit: true };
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

const { executeStudioTools } = await import('../src/lib/studio-tools.ts');

test('publish tanpa netlifyToken mengembalikan null tanpa error', async () => {
  const results = await executeStudioTools(
    [{ tool: 'website', args: { brief: 'Halaman profil kecil' }, raw: '@@tool website' }],
    {
      settings: {
        plan: 'free',
        referrer: 'super-ai-app',
        humanMode: true,
        temperature: 0.7,
        maxTokens: 1000,
        models: {},
        netlifyToken: '',
      },
      onQuota: (ms) => {},
    },
  );

  assert.equal(results.length, 1);
  const r = results[0];
  assert.equal(r.tool, 'website');
  assert.equal(r.error, undefined, 'alat website tidak boleh gagal sekadar karena token kosong');
  assert.equal(r.appId, undefined, 'tanpa token, appId tidak diisi (null dari publishAppFromChat)');
  assert.equal(r.previewUrl, undefined, 'tanpa token, previewUrl tidak diisi (null dari publishAppFromChat)');
});

test('publish dengan settings null pun tidak menimbulkan error', async () => {
  const results = await executeStudioTools(
    [{ tool: 'website', args: { brief: 'Halaman profil kecil' }, raw: '@@tool website' }],
    {
      settings: {
        plan: 'free',
        referrer: 'super-ai-app',
        humanMode: true,
        temperature: 0.7,
        maxTokens: 1000,
        models: {},
        netlifyToken: null,
      },
      onQuota: (ms) => {},
    },
  );

  assert.equal(results.length, 1);
  const r = results[0];
  assert.equal(r.tool, 'website');
  assert.equal(r.error, undefined, 'alat website tidak boleh gagal dengan settings null');
  assert.equal(r.appId, undefined, 'tanpa token, appId tidak diisi (null dari publishAppFromChat)');
  assert.equal(r.previewUrl, undefined, 'tanpa token, previewUrl tidak diisi (null dari publishAppFromChat)');
});
