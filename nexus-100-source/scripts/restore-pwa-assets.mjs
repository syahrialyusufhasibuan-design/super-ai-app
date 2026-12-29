// Restore the workspace PWA assets (manifest + icons) from the same builder the app uses.
import { buildPwaZip } from '../src/lib/pwa-export.ts';
import JSZip from 'jszip';
import { writeFileSync, mkdirSync } from 'node:fs';

const root = process.cwd();
const publicDir = `${root}/public`;
mkdirSync(publicDir, { recursive: true });

const html = '<!doctype html><html><head><meta charset="utf-8"><title>SuperAI Studio</title></head><body></body></html>';
const { bytes, warnings } = await buildPwaZip({ name: 'SuperAI Studio', html });
const zip = await JSZip.loadAsync(bytes);

const names = Object.keys(zip.files).sort();
for (const name of names) {
  if (name.endsWith('.txt')) continue;
  const data = await zip.file(name).async('nodebuffer');
  writeFileSync(`${publicDir}/${name}`, data);
  console.log('wrote', name, data.length, 'bytes');
}
if (warnings.length) {
  console.warn('warnings', warnings.join('; '));
}
console.log('PWA assets restored.');
