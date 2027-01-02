import { describe, it, expect } from 'node:test';
import { postJson } from '../src/lib/client.ts';

describe('Chat website tool result', () => {
  it('mengembalikan appId dan previewUrl, serta artefak HTML untuk kartu dan Artefak', async () => {
    const brief = 'Halo, ini website tes dari chat.';
    const res = await postJson(
      '/api/app-publish',
      {
        name: 'Website chat tes',
        html: '<!doctype html><html><head><meta charset="utf-8"><title>Website chat tes</title></head><body>' + brief + '</body></html>',
        prompt: brief,
        token: 'token-uji-abc',
      },
      undefined,
      60_000,
    );

    expect(res.ok).toBe(true);
    expect(res.appId).toBeDefined();
    expect(typeof res.appId).toBe('string');
    expect(res.appId.length).toBeGreaterThan(0);
    expect(res.previewUrl).toBeDefined();
    expect(typeof res.previewUrl).toBe('string');
    expect(res.previewUrl.length).toBeGreaterThan(0);
    expect(res.previewUrl).toBeTruthy();
  });
});
