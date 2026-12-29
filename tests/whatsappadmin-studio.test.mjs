// Uji Studio WhatsApp Admin: petunjuk teks-saja dan tombol Buka Studio Video.
// Jalankan: node --test tests/whatsappadmin-studio.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');

test('WhatsappAdminStudio menampilkan petunjuk teks-saja dan tombol Buka Studio Video', () => {
  const src = read('src/components/WhatsappAdminStudio.tsx');
  assert.match(src, /Studio ini hanya membuat teks \(template pesan\)\./, 'Petunjuk teks-saja harus ada');
  assert.match(src, /Hasil video tidak dibuat di sini; gunakan Studio Video untuk video\./, 'Petunjuk arah ke Studio Video harus ada');
  assert.match(src, /Buka Studio Video/, 'Tombol Buka Studio Video harus ada');
  assert.match(src, /openVideoStudio/, 'Helper openVideoStudio harus ada');
  assert.match(src, /onOpenVideo\??:?\s*\(\)\s*=>\s*void/, 'Prop onOpenVideo harus dideklarasikan');
  assert.match(src, /window\.location\.assign\('\/\?tab=video'\)/, 'Fallback ke tab video harus ada');
});

test('page.tsx menghubungkan onOpenVideo ke tab video untuk WhatsappAdminStudio', () => {
  const pageSrc = read('src/app/page.tsx');
  assert.match(
    pageSrc,
    /tab === 'whatsappadmin' && <WhatsappAdminStudio[^>]*onOpenVideo=\{\(\) => setTab\('video'\)\}/,
    'Wiring onOpenVideo harus mengarah ke setTab(video)',
  );
});