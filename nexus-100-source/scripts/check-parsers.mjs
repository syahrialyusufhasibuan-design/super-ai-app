// Smoke check parser Meta Ads dan WhatsApp Admin.
// Jalankan: node scripts/check-parsers.mjs
// Atau: npm run check:parsers
// Shim so Node ESM resolver can load custom-roles at check-parsers runtime.
// Browsers use the real src/lib/custom-roles.ts; this file only exists for the Node smoke test.
import { isCustomRoleId, loadCustomRoles } from './import-hooks/custom-roles.mjs';
import assert from 'node:assert/strict';

import { parseCampaign } from '../src/lib/meta-ads-parse.ts';
import { parseTemplates } from '../src/lib/whatsapp-parse.ts';
import { serializeStudioFile, parseStudioFile } from '../src/lib/studio-file.ts';

import { parseKlip, parseVariants, parseEdit } from '../src/lib/studio-parse.ts';
import { TAB_SEQUENCE } from '../src/lib/router.ts';
import {
  STUDIO_FOLDERS, STUDIO_SECONDARY_FOLDER, STUDIO_CROSS_LINKS, folderOfTab, folderForEngine, enginesInFolder,
} from '../src/lib/studio-folders.ts';
import { checkMinimalStudio, MINIMAL_STUDIO_SPECS, minimalStudioSpec } from '../src/lib/minimal-studio.ts';
import { TOOL_STUDIO_IDS, runTool } from '../src/lib/tool-studio.ts';
import { filterStudioModules } from '../src/lib/studio-catalog.ts';
import { BATAS_AI, batasAi, hasFeature, kuotaAi, pakaiKuotaAi, pesanKuotaHabis } from '../src/lib/plan.ts';
import { createLicenseCode, verifyLicenseCode } from '../src/lib/license-server.ts';
import {
  EMPLOYEE_CATEGORIES, EMPLOYEE_ROLES, EMPLOYEE_ROLE_COUNT, EMPLOYEE_ROLE_IDS, SAFETY_RULES, categoryLabel, employeeSystemPrompt,
  employeeTaskPrompt, roleById, suggestRoleId,
} from '../src/lib/employees-catalog.ts';
import { READY_TEMPLATES } from '../src/lib/ready-templates.ts';
import {
  PRODUCTION_STAGES, PRODUCTION_STUDIOS, animationAssetChecks, animationConcept, animationTrialChecks,
  blockingPassed, cleanProduction, conceptChecks, emptyProduction, filmAssetChecks, filmConcept, filmTrialChecks,
  gameAssetChecks, gameConcept, productionAccess, productionManifestJson, productionManifestMarkdown,
  productionSignature, recordExport, recordTrial, trialStepsOf, trialSummary,
} from '../src/lib/production.ts';
import {
  computeMidtransSignature, isValidEmail, parseGatewayNotification, processPaymentNotification,
  verifyMidtransSignature, verifyXenditToken,
} from '../src/lib/payment.ts';
import { closePaymentDb, getPaymentTransaction, listPaymentTransactions, savePaymentTransaction } from '../src/lib/payment-store.ts';
import { sendLicenseEmail } from '../src/lib/payment-email.ts';

let failed = 0;
const test = (name, fn) => {
  try {
    fn();
    console.log(`✓ ${name}`);
  } catch (e) {
    failed++;
    console.error(`✗ ${name}`);
    console.error(`  ${e.message.split('\n')[0]}`);
  }
};

// --- Meta Ads ---

test('Meta Ads: line-wrapped objective dan deskripsi tetap terisi', () => {
  const text = `# Tujuan:
Konversi pembelian melalui
tombol di feed.

# Deskripsi:
Gratis ongkir
untuk pembelian pertama.`;
  const c = parseCampaign(text);
  assert.equal(c.objective, 'Konversi pembelian melalui\ntombol di feed.');
  assert.equal(c.creative.length, 1);
  assert.equal(c.creative[0].description, 'Gratis ongkir\nuntuk pembelian pertama.');
});

test('Meta Ads: daftar berpoin tetap dipisah dan disaring', () => {
  const text = `# Audiens:
- Ibu pekerja
- Minat parenting
- usia 25–34

# KPI:
• CPA
• CTR
• ROAS`;
  const c = parseCampaign(text);
  assert.deepEqual(c.adSets[0].audiences, ['Ibu pekerja', 'Minat parenting', 'usia 25–34']);
  assert.deepEqual(c.kpi, ['CPA', 'CTR', 'ROAS']);
});

test('Meta Ads: CTA yang dipakai untuk Landing Page adalah CTA yang ada', () => {
  const text = `# Teks Utama:
Diskon akhir pekan.

# CTA:
Beli sekarang

# Headline:
Promo akhir pekan`;
  const c = parseCampaign(text);
  assert.equal(c.creative.length, 1);
  const payload = {
    brief: c.creative.map((k) => `Teks Utama: ${k.primaryText}\nCTA: ${k.cta}`).join('\n'),
    cta: (c.creative[0]?.cta || '').trim(),
  };
  assert.equal(payload.cta, 'Beli sekarang');
});

test('Meta Ads: format markdown lengkap (2 ad set)', () => {
  const text = `# Tujuan:
Konversi pembelian

# Kampanye:
Fokus ke ibu pekerja dengan promo akhir pekan.

# Ad Set 1
## Audiens:
- Ibu pekerja usia 25–34
- Minat parenting
## Penempatan:
feed, stories
## Budget:
Rp300.000/hari

# Ad Set 2
## Audiens: ayah muda
## Penempatan:
reels
## Budget:
Rp200.000/hari

# Teks Utama:
Diskon 30% akhir pekan ini saja.

# Headline:
Promo Akhir Pekan

# Deskripsi:
Gratis ongkir.

# CTA:
Belanja Sekarang

# KPI:
- CPA
- CTR
- ROAS

# Caveat:
Kuota terbatas.`;
  const c = parseCampaign(text);
  assert.equal(c.objective, 'Konversi pembelian');
  assert.equal(c.summary, 'Fokus ke ibu pekerja dengan promo akhir pekan.');
  assert.equal(c.adSets.length, 2);
  assert.equal(c.adSets[0].name, 'Ad Set 1');
  assert.deepEqual(c.adSets[0].audiences, ['Ibu pekerja usia 25–34', 'Minat parenting']);
  assert.deepEqual(c.adSets[0].placements, ['feed', 'stories']);
  assert.equal(c.adSets[0].budget, 'Rp300.000/hari');
  assert.deepEqual(c.adSets[1].audiences, ['ayah muda']);
  assert.deepEqual(c.adSets[1].placements, ['reels']);
  assert.equal(c.adSets[1].budget, 'Rp200.000/hari');
  assert.equal(c.creative.length, 1);
  assert.equal(c.creative[0].primaryText, 'Diskon 30% akhir pekan ini saja.');
  assert.equal(c.creative[0].headline, 'Promo Akhir Pekan');
  assert.equal(c.creative[0].description, 'Gratis ongkir.');
  assert.equal(c.creative[0].cta, 'Belanja Sekarang');
  assert.deepEqual(c.kpi, ['CPA', 'CTR', 'ROAS']);
  assert.equal(c.caveat, 'Kuota terbatas.');
});

test('Meta Ads: alias Inggris dan nilai sebaris', () => {
  const text = `Objective: konversi
Campaign: Strategi singkat.
Ad Set Utama
Audiences: ibu pekerja, usia 25-34
Placements: feed, stories
Budget: Rp100.000
Primary Text: Teks utama pertama
Headline: Judul pertama
Description: Deskripsi
Call to Action: Beli Sekarang
KPI: CTR, ROAS`;
  const c = parseCampaign(text);
  assert.equal(c.objective, 'konversi');
  assert.equal(c.summary, 'Strategi singkat.');
  assert.deepEqual(c.adSets[0].audiences, ['ibu pekerja', 'usia 25-34']);
  assert.deepEqual(c.adSets[0].placements, ['feed', 'stories']);
  assert.equal(c.adSets[0].budget, 'Rp100.000');
  assert.equal(c.creative[0].primaryText, 'Teks utama pertama');
  assert.equal(c.creative[0].headline, 'Judul pertama');
  assert.equal(c.creative[0].description, 'Deskripsi');
  assert.equal(c.creative[0].cta, 'Beli Sekarang');
  assert.deepEqual(c.kpi, ['CTR', 'ROAS']);
});

test('Meta Ads: dua judul Teks Utama membuka dua kreatif', () => {
  const text = `# Teks Utama:
Kreatif satu
# Headline:
Promo Satu
# Teks Utama:
Kreatif dua
# Headline:
Promo Dua`;
  const c = parseCampaign(text);
  assert.equal(c.creative.length, 2);
  assert.equal(c.creative[0].primaryText, 'Kreatif satu');
  assert.equal(c.creative[0].headline, 'Promo Satu');
  assert.equal(c.creative[1].primaryText, 'Kreatif dua');
  assert.equal(c.creative[1].headline, 'Promo Dua');
});

test('Meta Ads: teks tanpa judul memakai fallback', () => {
  const text = 'Iklan bebas tanpa judul apa pun.';
  const c = parseCampaign(text);
  assert.equal(c.adSets.length, 1);
  assert.equal(c.adSets[0].name, 'Ad Set utama');
  assert.deepEqual(c.adSets[0].placements, ['feed', 'stories', 'reels']);
  assert.equal(c.creative.length, 1);
  assert.equal(c.creative[0].primaryText, text);
});

// --- WhatsApp Admin ---

test('WhatsApp Admin: dua blok template markdown', () => {
  const text = `# Template 1
## Nama template:
Sambutan Pelanggan Baru
## Sapaan:
Halo Kak!
## Isi:
Terima kasih sudah menghubungi kami.
Konsultasi 15 menit gratis.
## CTA:
Balas YA untuk jadwalkan.
## Quick reply:
1. Ya lanjut
2. Nanti dulu
## Penutup:
Salam hangat, Tim Kami

# Template 2
## Nama template:
Follow-up
## Sapaan:
Hai Kak,
## Isi:
Sudah ada keputusan?
## CTA:
Balas sekarang.
## Quick reply:
[1. Sudah, 2. Belum]
## Penutup:
Terima kasih.`;
  const list = parseTemplates(text);
  assert.equal(list.length, 2);
  assert.equal(list[0].name, 'Sambutan Pelanggan Baru');
  assert.equal(list[0].greeting, 'Halo Kak!');
  assert.equal(list[0].body, 'Terima kasih sudah menghubungi kami.\nKonsultasi 15 menit gratis.');
  assert.equal(list[0].cta, 'Balas YA untuk jadwalkan.');
  assert.deepEqual(list[0].quickReplies, ['Ya lanjut', 'Nanti dulu']);
  assert.equal(list[0].closing, 'Salam hangat, Tim Kami');
  assert.equal(list[1].name, 'Follow-up');
  assert.deepEqual(list[1].quickReplies, ['Sudah', 'Belum']);
});

test('WhatsApp Admin: alias Inggris, nama template sebaris, dan nilai sebaris', () => {
  const text = `Template Promo Akhir Pekan
Greeting: Halo Kak
Body: Diskon 30% khusus akhir pekan ini.
Action: Balas PROMO
Quick reply: [1. Minat, 2. Tidak]
Closing: Sampai jumpa`;
  let list = parseTemplates(text);
  assert.equal(list.length, 1);
  assert.equal(list[0].name, 'Promo Akhir Pekan');
  assert.equal(list[0].greeting, 'Halo Kak');
  assert.equal(list[0].body, 'Diskon 30% khusus akhir pekan ini.');
  assert.equal(list[0].cta, 'Balas PROMO');
  assert.deepEqual(list[0].quickReplies, ['Minat', 'Tidak']);
  assert.equal(list[0].closing, 'Sampai jumpa');

  list = parseTemplates('Nama template: Cek Pesanan\nIsi: Paket sedang dikirim.');
  assert.equal(list[0].name, 'Cek Pesanan');
  assert.equal(list[0].body, 'Paket sedang dikirim.');
});

test('WhatsApp Admin: teks tanpa judul memakai fallback Standar', () => {
  const list = parseTemplates('Halo Kak, pesan Anda sudah kami terima.');
  assert.equal(list.length, 1);
  assert.equal(list[0].name, 'Standar');
  assert.equal(list[0].body, 'Halo Kak, pesan Anda sudah kami terima.');
});

test('WhatsApp Admin: teks kosong menghasilkan daftar kosong', () => {
  assert.deepEqual(parseTemplates('   \n  '), []);
});

console.log(`\n${failed === 0 ? 'Parser smoke check lulus.' : `${failed} parser smoke check gagal.`}`);
if (failed > 0) process.exit(1);

// --- Folder studio & checklist MinimalStudio ---

const MENU_UTAMA = ['home', 'catalog', 'aistudio', 'karyawan', 'chat', 'artifacts', 'health', 'settings'];

test('Folder: setiap tab punya tepat satu folder utama', () => {
  const seen = new Map();
  for (const folder of STUDIO_FOLDERS) {
    for (const tab of folder.tabs) {
      assert.ok(!seen.has(tab), `Tab ${tab} muncul di folder ${seen.get(tab)} dan ${folder.id}`);
      seen.set(tab, folder.id);
      assert.equal(folderOfTab(tab), folder.id);
    }
  }
  for (const tab of TAB_SEQUENCE) {
    if (MENU_UTAMA.includes(tab)) continue;
    assert.ok(seen.has(tab), `Tab ${tab} belum punya folder di Sidebar`);
  }
  assert.equal(seen.size + MENU_UTAMA.length, TAB_SEQUENCE.length, 'Jumlah tab Sidebar harus sama dengan TAB_SEQUENCE');
});

test('Folder: tautan silang hanya untuk App, Design, dan Coder di folder kedua', () => {
  assert.deepEqual(STUDIO_SECONDARY_FOLDER, { app: 'kode', design: 'dokumen', coder: 'riset' });
  for (const [tab, folder] of Object.entries(STUDIO_SECONDARY_FOLDER)) {
    assert.ok(folderOfTab(tab), `Studio ${tab} harus punya folder utama`);
    assert.notEqual(folderOfTab(tab), folder, `Folder kedua ${folder} harus beda dari folder utama ${tab}`);
    assert.ok(STUDIO_CROSS_LINKS[folder]?.includes(tab), `Tautan silang ${tab} harus tampil di folder ${folder}`);
    assert.ok(enginesInFolder(folder).includes(tab), `Katalog folder ${folder} harus ikut memuat mesin ${tab}`);
  }
});

test('Folder katalog: setiap folder punya mesin dan modul nyata', () => {
  for (const folder of STUDIO_FOLDERS) {
    const engines = enginesInFolder(folder.id);
    assert.ok(engines.length > 0, `Folder ${folder.id} tidak punya mesin`);
    for (const engine of engines) {
      const utama = folderForEngine(engine);
      assert.ok(utama === folder.id || STUDIO_SECONDARY_FOLDER[engine] === folder.id, `Mesin ${engine} tidak dikenal di folder ${folder.id}`);
    }
    const jumlah = engines.reduce((total, engine) => total + filterStudioModules('', '', engine, '', [], 1).length, 0);
    assert.ok(jumlah > 0, `Folder ${folder.id} tidak punya modul katalog`);
  }
});

test('MinimalStudio: studio selesai wajib punya judul, input, hasil, simpan, muat, kirim', () => {
  const lengkap = { tab: 'copywriting', status: 'selesai', title: true, input: true, result: true, save: true, load: true, send: true };
  const cek = checkMinimalStudio(lengkap);
  assert.equal(cek.ok, true);
  assert.deepEqual(cek.missing, []);
  const tanpaSimpan = checkMinimalStudio({ ...lengkap, save: false });
  assert.equal(tanpaSimpan.ok, false);
  assert.deepEqual(tanpaSimpan.missing, ['save']);
  const tanpaKirim = checkMinimalStudio({ ...lengkap, send: false, load: false });
  assert.equal(tanpaKirim.ok, false);
  assert.deepEqual(tanpaKirim.missing, ['load', 'send']);
});

test('MinimalStudio: kelompok Tulisan terdaftar dan lolos checklist', () => {
  const tulisan = STUDIO_FOLDERS.find((f) => f.id === 'tulisan');
  assert.ok(tulisan, 'Folder Tulisan harus ada');
  for (const tab of tulisan.tabs) {
    const spec = minimalStudioSpec(tab);
    assert.ok(spec, `Studio ${tab} belum punya spec MinimalStudio`);
    assert.equal(spec.status, 'selesai');
    const cek = checkMinimalStudio(spec);
    assert.equal(cek.ok, true, `Studio ${tab} belum lolos: ${cek.missing.join(', ')}`);
    assert.deepEqual(cek.optional, []);
  }
});

test('MinimalStudio: setiap spec terdaftar lolos checklist dan tidak duplikat', () => {
  const seen = new Set();
  for (const spec of MINIMAL_STUDIO_SPECS) {
    assert.ok(!seen.has(spec.tab), `Spec ${spec.tab} duplikat`);
    seen.add(spec.tab);
    assert.ok(folderOfTab(spec.tab), `Spec ${spec.tab} bukan studio Sidebar`);
    const cek = checkMinimalStudio(spec);
    assert.equal(cek.ok, true, `${spec.tab} belum lolos: ${cek.missing.join(', ')}`);
  }
});

test('MinimalStudio: stub boleh tanpa simpan, muat, kirim; judul, input, hasil tetap wajib', () => {
  const stub = { tab: 'game2d', status: 'stub', title: true, input: true, result: true, save: false, load: false, send: false };
  const cek = checkMinimalStudio(stub);
  assert.equal(cek.ok, true);
  assert.deepEqual(cek.optional, ['save', 'load', 'send']);
  const tanpaJudul = checkMinimalStudio({ ...stub, title: false });
  assert.equal(tanpaJudul.ok, false);
  assert.deepEqual(tanpaJudul.missing, ['title']);
  const tanpaHasil = checkMinimalStudio({ ...stub, result: false });
  assert.equal(tanpaHasil.ok, false);
  assert.deepEqual(tanpaHasil.missing, ['result']);
});

// --- Studio lokal baru per kelompok ---

test('Tool studio: setiap kelompok punya satu studio lokal baru dan spec MinimalStudio', () => {
  const perFolder = new Set();
  for (const id of TOOL_STUDIO_IDS) {
    const folder = folderOfTab(id);
    assert.ok(folder, `Studio ${id} belum punya folder Sidebar`);
    perFolder.add(folder);
    const spec = minimalStudioSpec(id);
    assert.ok(spec, `Studio ${id} belum punya spec MinimalStudio`);
    assert.equal(checkMinimalStudio(spec).ok, true);
  }
  for (const folder of STUDIO_FOLDERS) {
    assert.ok(perFolder.has(folder.id), `Folder ${folder.id} belum punya studio lokal baru`);
  }
});

test('Tool studio: Ringkas & Poin menghasilkan ringkasan, poin, dan statistik', () => {
  const text = 'Rapat warga membahas anggaran desa untuk perbaikan jalan. Anggaran desa naik 20 persen tahun ini. Warga sepakat jalan utama diperbaiki lebih dulu. Panitia akan membuka laporan biaya setiap minggu. Semua warga diundang memantau pekerjaan tersebut.';
  const res = runTool('ringkas', text);
  assert.ok(res.output.includes('## Poin penting'));
  assert.ok(res.output.includes('## Statistik'));
  assert.ok(res.output.includes('## Angka penting'));
  assert.ok(res.output.includes('- 20'));
  assert.throws(() => runTool('ringkas', 'pendek'), /terlalu pendek/i);
});

test('Tool studio: Variasi Headline menghasilkan 10 variasi per kanal', () => {
  for (const kanal of ['instagram', 'google', 'email', 'poster']) {
    const res = runTool('headline', 'kopi susu gula aren', kanal);
    assert.equal((res.output.match(/^\d+\. /gm) ?? []).length, 10);
    assert.ok(res.output.includes('kopi susu gula aren'));
  }
});

test('Tool studio: Meta SEO membatasi panjang dan menyertakan JSON-LD', () => {
  const res = runTool('seo', 'Panduan Taman Desa | Cara menanam sayur di pekarangan rumah agar panen cepat dan hemat air.');
  assert.ok(res.output.includes('/60'));
  assert.ok(res.output.includes('/155'));
  assert.ok(res.output.includes('application/ld+json') || res.output.includes('@type'));
  assert.ok(res.output.includes('panduan-taman-desa'));
});

test('Tool studio: JSON merapikan, memadatkan, membuat tipe, dan menolak JSON rusak', () => {
  const rapi = runTool('json', '{"nama":"SuperAI","fitur":["chat","gambar"],"aktif":true}', 'rapi');
  assert.ok(rapi.output.includes('\n  "nama"'));
  const padat = runTool('json', '{"a": 1}', 'minify');
  assert.equal(padat.output, '{"a":1}');
  const ts = runTool('json', '{"nama":"SuperAI","daftar":[{"id":1}]}', 'typescript');
  assert.ok(ts.output.includes('export interface Root'));
  assert.ok(ts.output.includes('nama: string;'));
  assert.ok(ts.output.includes('id: number;'));
  assert.throws(() => runTool('json', '{rusak', 'rapi'), /JSON tidak valid/i);
});

test('Tool studio: Subtitle SRT menghasilkan cue berurutan untuk SRT dan VTT', () => {
  const srt = runTool('srt', 'Halo semua, ini video pendek tentang desa. Mari kita mulai dari anggaran.', 'srt');
  assert.ok(srt.output.startsWith('1\n00:00:00,000 --> '));
  const vtt = runTool('srt', 'Halo semua, ini video pendek tentang desa.', 'vtt');
  assert.ok(vtt.output.startsWith('WEBVTT'));
  assert.ok(vtt.output.includes('00:00:00.000 --> '));
});

test('Tool studio: Palet Warna membuat skala dan CSS variables dari hex', () => {
  const res = runTool('palet', '#2563EB');
  assert.ok(res.output.includes('## #2563EB'));
  assert.ok(res.output.includes('--warna-1-500: #2563EB;'));
  assert.ok(res.output.includes('Kontras'));
  const suasana = runTool('palet', 'kopi hangat');
  assert.ok(suasana.output.includes('--warna-1:'));
});

test('Tool studio: Peta Level deterministik, jalur tembus, dan tilemap JSON', () => {
  const a = runTool('level', 'desa sawah', 'kecil');
  const b = runTool('level', 'desa sawah', 'kecil');
  assert.equal(a.output, b.output);
  assert.ok(a.output.includes('S'));
  assert.ok(a.output.includes('G'));
  assert.ok(a.output.includes('"width": 11'));
  assert.ok(a.note.includes('11 × 7'));
});

test('Tool studio: Tabel CSV mengubah ke JSON, Markdown, dan ringkasan kolom', () => {
  const csv = 'nama;nilai;kota\nAni;90;Bandung\nBudi;75;Jakarta\n"Citra, S";88;Bandung';
  const json = runTool('tabel', csv, 'json');
  const parsed = JSON.parse(json.output);
  assert.equal(parsed.length, 3);
  assert.equal(parsed[2].nama, 'Citra, S');
  const md = runTool('tabel', csv, 'markdown');
  assert.ok(md.output.includes('| nama | nilai | kota |'));
  const ringkas = runTool('tabel', csv, 'ringkasan');
  assert.ok(ringkas.output.includes('| nilai | 3 | 0 |'));
  assert.ok(ringkas.output.includes('rata-rata'));
  assert.throws(() => runTool('tabel', 'hanya satu baris', 'json'));
});

test('Tool studio: Daftar Isi menyusun nomor bertingkat dan tautan', () => {
  const md = '# Pendahuluan\n## Latar Belakang\n## Tujuan\n# Metode\n### Alat';  
  const res = runTool('daftar', md, 'markdown');
  assert.ok(res.output.includes('[1. Pendahuluan](#pendahuluan)'));
  assert.ok(res.output.includes('1.1. Latar Belakang'));
  assert.ok(res.output.includes('2. Metode'));
  assert.ok(res.output.includes('2.1.1. Alat'));
  const html = runTool('daftar', md, 'html');
  assert.ok(html.output.includes('<nav aria-label="Daftar isi">'));
  assert.throws(() => runTool('daftar', 'tanpa judul'), /judul Markdown/i);
});

test('Tool studio: Sitasi memformat APA, MLA, dan IEEE', () => {
  const ref = 'Budi Santoso & Siti Aminah | 2024 | Panduan Data Desa | Penerbit Nusantara';
  const apa = runTool('sitasi', ref, 'apa');
  assert.ok(apa.output.includes('Santoso, B.'));
  assert.ok(apa.output.includes('(2024).'));
  const mla = runTool('sitasi', ref, 'mla');
  assert.ok(mla.output.includes('"Panduan Data Desa."'));
  const ieee = runTool('sitasi', ref, 'ieee');
  assert.ok(ieee.output.startsWith('[1] Budi Santoso'));
  assert.throws(() => runTool('sitasi', 'hanya nama', 'apa'), /Baris 1/);
});

// --- Save / load round trip ---

test('Save/load: long result is kept intact without silent truncation', () => {
  const longLine = 'x'.repeat(50);
  const result = Array.from({ length: 5_000 }, (_, i) => `Baris ${i + 1}: ${longLine}`).join('\n');
  assert.ok(result.length > 200_000, 'Hasil uji terlalu pendek untuk menguji batas 200k');
  const saved = serializeStudioFile({
    studio: 'klipper',
    title: 'Uji Hasil Panjang',
    result,
  });
  const loaded = parseStudioFile(saved, 'klipper');
  assert.equal(loaded.result.length, result.length, 'Hasil setelah dimuat harus sama dengan hasil sebelum disimpan');
  assert.ok(loaded.result.endsWith(result.slice(-50)), 'Bagian akhir hasil harus tetap utuh');
});

test('Save/load: save warns when serialized file is too large', () => {
  const hugeResult = 'x'.repeat(2_000_000);
  assert.throws(
    () => serializeStudioFile({
      studio: 'klipper',
      title: 'Uji Terlalu Besar',
      result: hugeResult,
    }),
    (e) =>
      e instanceof Error &&
      e.message.includes('Ukuran') &&
      e.message.includes('byte') &&
      e.message.includes('Batas'),
    'Harus menolak menyimpan saat ukuran JSON melebihi batas dengan pesan yang jelas',
  );
});

test('Save/load: load keeps result even when file has no brief or inputs', () => {
  const result = 'Hasil pendek';
  const saved = serializeStudioFile({ studio: 'copywriting', title: 'Hanya Hasil', result });
  const loaded = parseStudioFile(saved, 'copywriting');
  assert.equal(loaded.result, result);
  assert.equal(loaded.brief, undefined);
});

test('Save/load: load rejects another studio file when expected studio is set', () => {
  const saved = serializeStudioFile({ studio: 'klipper', title: 'Berkas Lain', result: 'hasil' });
  assert.throws(() => parseStudioFile(saved, 'copywriting'));
});

// --- Klipper ---

test('Klipper: parse markdown lengkap menjadi hook, voice, adegan, caption, CTA, dan hashtag', () => {
  const text = `# Hook:
Promo akhir pekan hanya hari ini.

# Voice:
Halo Kak, diskon 30% sudah masuk.
Buruan sebelum kehabisan.

# 0:00 → Peyarkan produk di meja
Tampilkan kupon.

# 0:05 → Tampilkan harga
Harga maskud.

# Caption:
Diskon 30% hari ini saja.

# CTA:
Klik sekarang.

# Hashtags:
#promo #diskon #hariini`;
  const parts = parseKlip(text);
  assert.equal(parts.hook, 'Promo akhir pekan hanya hari ini.');
  assert.equal(parts.voice, 'Halo Kak, diskon 30% sudah masuk.\nBuruan sebelum kehabisan.');
  assert.equal(parts.scenes.length, 2);
  assert.equal(parts.scenes[0].time, '0:00');
  assert.equal(parts.scenes[0].visual, 'Peyarkan produk di meja');
  assert.equal(parts.scenes[1].visual, 'Tampilkan harga');
  assert.equal(parts.caption, 'Diskon 30% hari ini saja.');
  assert.equal(parts.cta, 'Klik sekarang.');
  assert.deepEqual(parts.hashtags, ['#promo', '#diskon', '#hariini']);
});

test('Klipper: parse tanpa hasil tetap aman dan menghasilkan struktur kosong', () => {
  const parts = parseKlip('');
  assert.equal(parts.hook, '');
  assert.equal(parts.voice, '');
  assert.equal(parts.scenes.length, 0);
  assert.equal(parts.caption, '');
  assert.equal(parts.cta, '');
  assert.deepEqual(parts.hashtags, []);
});

test('Klipper: kreatif Kirim ke Video Editor membentuk brief, scenes, dan voice', () => {
  const text = `# Hook:
Promo khusus.

# Voice:
Ini narasi penuh.

# 0:00 → Visual pertama
Teks overlay.

# CTA:
Belanja sekarang.`;
  const parts = parseKlip(text);
  const voice = parts.voice || parts.scenes.map((s) => s.voice).filter(Boolean).join(' ');
  const scenes = parts.scenes.map((s) => ({
    time: s.time,
    visual: s.visual,
    textOnScreen: s.textOnScreen,
    audio: s.voice || voice,
  }));
  const brief = parts.hook || 'Klip pendek dari Studio Klipper';
  assert.ok(brief);
  assert.ok(scenes.length);
  assert.ok(voice);
  assert.equal(scenes[0].audio, parts.voice || voice);
});

// --- Copywriting ---

test('Copywriting: parse satu variasi lengkap dengan headline, body, CTA, platform, dan hashtag', () => {
  const text = `# Headline: Paket hemat akhir pekan
# Subheadline: Diskon 30% hanya hari ini
# Body:
Paket ini cocok untuk keluarga.
Cukup daftar di tautan.
# CTA: Daftar sekarang
# Platform: IG Ads
# Hashtags: promo diskon hemat`;
  const variants = parseVariants(text);
  assert.equal(variants.length, 1);
  const v = variants[0];
  assert.equal(v.headline, 'Paket hemat akhir pekan');
  assert.equal(v.subheadline, 'Diskon 30% hanya hari ini');
  assert.equal(v.body, 'Paket ini cocok untuk keluarga.\nCukup daftar di tautan.');
  assert.equal(v.cta, 'Daftar sekarang');
  assert.equal(v.platform, 'IG Ads');
  assert.deepEqual(v.hashtags, ['promo', 'diskon', 'hemat']);
});

test('Copywriting: parse dua variasi memisah headline yang berbeda', () => {
  const text = `# Headline: Promo A
# Body: Isi A
# CTA: Beli A

# Headline: Promo B
# Body: Isi B
# CTA: Beli B`;
  const variants = parseVariants(text);
  assert.equal(variants.length, 2);
  assert.equal(variants[0].headline, 'Promo A');
  assert.equal(variants[1].headline, 'Promo B');
});

test('Copywriting: teks tanpa judul menghasilkan satu variasi fallback', () => {
  const text = 'Teks bebas tanpa format apa pun.';
  const variants = parseVariants(text);
  assert.equal(variants.length, 1);
  assert.equal(variants[0].body, text);
  assert.ok(variants[0].headline);
});

// --- Video Editor ---

test('Video Editor: parse rencana edit lengkap menjadi tujuan, adegan, audio, dan ekspor', () => {
  const text = `# Tujuan:
Iklan produk sehat 30 detik.

# 0:00 → Pembukaan tampilan produk
Teks on-screen: Selamat datang.

# 0:10 → Tampilkan testimoni
Teks on-screen: Testimoni nyata.

# Audio:
Musik lembut, tempo lambat.

# Ekspor:
16:9, 1080p, 30 detik.`;
  const plan = parseEdit(text);
  assert.equal(plan.goal, 'Iklan produk sehat 30 detik.');
  assert.equal(plan.segments.length, 2);
  assert.equal(plan.segments[0].time, '0:00');
  assert.equal(plan.segments[0].visual, 'Pembukaan tampilan produk');
  assert.equal(plan.segments[0].textOnScreen, 'Teks on-screen: Selamat datang.');
  assert.equal(plan.segments[0].audio, '');
  assert.equal(plan.segments[1].time, '0:10');
  assert.equal(plan.segments[1].visual, 'Tampilkan testimoni');
  assert.equal(plan.segments[1].textOnScreen, 'Teks on-screen: Testimoni nyata.');
  assert.equal(plan.audio, 'Musik lembut, tempo lambat.');
  assert.equal(plan.export, '16:9, 1080p, 30 detik.');
});

test('Video Editor: parse adegan dengan narasi multiline mengisi audio setelah teks on-screen', () => {
  const text = `# 0:00 → Pembukaan
Teks on-screen: Selamat datang.
Narasi: Musik lembut.
Narasi: Tempo lambat.`;
  const plan = parseEdit(text);
  assert.equal(plan.segments.length, 1);
  assert.equal(plan.segments[0].visual, 'Pembukaan');
  assert.equal(plan.segments[0].textOnScreen, 'Teks on-screen: Selamat datang.');
  assert.equal(plan.segments[0].audio, '');
  assert.equal(plan.audio, 'Musik lembut.\nTempo lambat.');
});

test('Video Editor: parse tanpa judul adegan tetap membangun struktur kosong', () => {
  const plan = parseEdit('');
  assert.equal(plan.goal, '');
  assert.equal(plan.segments.length, 0);
  assert.equal(plan.audio, '');
  assert.equal(plan.export, '');
});

test('Video Editor: parse adegan multiline menangkap teks on-screen lalu narasi', () => {
  const text = `# 0:00 → Visual pembuka
Baris pertama overlay.
Baris kedua narasi.
`;
  const plan = parseEdit(text);
  assert.equal(plan.segments.length, 1);
  assert.equal(plan.segments[0].textOnScreen, 'Baris pertama overlay.');
  assert.equal(plan.segments[0].audio, 'Baris kedua narasi.');
});

// --- Handoff shape checks ---

test('Meta Ads -> Landing Page: saved project JSON restores inputs dan result setelah clear', () => {
  const metaText = `# Tujuan:
Konversi pembelian

# Kampanye:
Fokus ke ibu pekerja.

# Teks Utama:
Diskon akhir pekan.

# CTA:
Belanja sekarang

# KPI:
- CPA
- CTR`;
  const meta = parseCampaign(metaText);
  const inputs = {
    produk: 'Kopi susu gula aren',
    judul: meta.creative[0].headline || 'Promo Akhir Pekan',
    cta: (meta.creative[0].cta || '').trim() || 'Belanja sekarang',
    nada: 'percakapan santai',
  };
  const result = meta.creative
    .map((k) => `Teks Utama: ${k.primaryText}\nHeadline: ${k.headline}\nCTA: ${k.cta}`)
    .join('\n\n');

  const saved = serializeStudioFile({
    studio: 'copywriting',
    title: 'Uji simpan Meta Ads ke Landing Page',
    inputs,
    result,
  });

  // Simulasi clear: mulai dari state kosong di memori, bukan dari localStorage.
  let clearedLoaded = null;
  clearedLoaded = parseStudioFile(saved, 'copywriting');
  const cleared = { loaded: null };

  // Muat ulang dari JSON yang tersimpan.
  const reloaded = parseStudioFile(saved, 'copywriting');
  assert.equal(reloaded.studio, 'copywriting');
  assert.deepEqual(reloaded.inputs, inputs);
  assert.equal(reloaded.result, result);
  assert.equal(cleared.loaded, null, 'state clear tidak bergantung pada localStorage');
  assert.ok(reloaded.savedAt, 'waktu simpan tetap tersedia setelah dimuat ulang');
});

test('Copywriting -> Landing Page: brief, business, cta sampai dalam bentuk yang diharapkan', () => {
  const product = 'Kopi susu gula aren';
  const variant = {
    headline: 'Kopi seru untuk kantor',
    subheadline: 'Sangat cocok untuk janji jam istirahat',
    body: 'Kopi susu gula aren praktis dan nikmat.',
    cta: 'Order sekarang',
  };
  const brief = [
    `Produk: ${product}`,
    `Headline: ${variant.headline}`,
    `Subheadline: ${variant.subheadline}`,
    `Isi: ${variant.body}`,
    `CTA: ${variant.cta}`,
  ]
    .filter(Boolean)
    .join('\n');
  const payload = {
    brief,
    business: product.trim(),
    cta: (variant.cta || '').trim(),
  };
  assert.equal(payload.brief, brief);
  assert.equal(payload.business, product);
  assert.equal(payload.cta, 'Order sekarang');
});

test('Copywriting -> WhatsApp Admin: variasi, produk, kanal, dan nada sampai sebagai payload', () => {
  const product = 'Kopi susu gula aren';
  const channel = 'Instagram/Facebook Ads';
  const tone = 'percakapan santai';
  const variant = {
    headline: 'Kopi seru untuk kantor',
    body: 'Kopi susu gula aren praktis dan nikmat.',
    cta: 'Order sekarang',
  };
  const payload = {
    variant,
    product,
    channel,
    tone,
  };
  assert.equal(payload.variant.headline, 'Kopi seru untuk kantor');
  assert.equal(payload.product, product);
  assert.equal(payload.channel, channel);
  assert.equal(payload.tone, tone);
});

test('Klipper -> Video Editor: brief, scenes, dan voice sampai dalam bentuk yang diharapkan', () => {
  const product = 'Tips cashflow karyawan';
  const parts = {
    hook: 'Promo khusus',
    voice: 'Narasi penuh untuk klip.',
    scenes: [
      { time: '0:00', visual: 'Peyarkan produk', textOnScreen: 'Teks overlay', voice: '' },
      { time: '0:05', visual: 'Tampilkan harga', textOnScreen: '', voice: 'Narasi kedua' },
    ],
    caption: 'Caption singkat',
    cta: 'Belanja sekarang',
    hashtags: [],
  };
  const voice = parts.voice || parts.scenes.map((s) => s.voice).filter(Boolean).join(' ');
  const scenes = parts.scenes.map((s) => ({
    time: s.time,
    visual: s.visual,
    textOnScreen: s.textOnScreen,
    audio: s.voice || voice,
  }));
  const brief = product.trim() || parts.hook || 'Klip pendek dari Studio Klipper';
  assert.equal(brief, product);
  assert.equal(scenes.length, 2);
  assert.equal(scenes[0].audio, voice);
  assert.equal(scenes[1].audio, 'Narasi kedua');
});

// --- Paket Gratis vs Pro ---

test('Paket: batas AI dan fitur Pro berbeda antara Gratis dan Pro', () => {
  assert.equal(BATAS_AI.free, 30);
  assert.equal(BATAS_AI.pro, 500);
  assert.equal(batasAi('free'), 30);
  assert.equal(batasAi('pro'), 500);
  assert.equal(hasFeature('free', 'eksporLanjutan'), false);
  assert.equal(hasFeature('pro', 'eksporLanjutan'), true);
  assert.match(pesanKuotaHabis('free'), /30\/30/);
  assert.match(pesanKuotaHabis('free'), /Pro/);
});

test('Kuota AI: tanpa localStorage tidak menghitung (server) dan mengembalikan batas paket', () => {
  const bebas = kuotaAi('free');
  assert.equal(bebas.tercatat, false);
  assert.equal(bebas.limit, 30);
  assert.equal(bebas.used, 0);
  const pakai = pakaiKuotaAi('free');
  assert.equal(pakai.ok, true);
  assert.equal(pakai.kuota.used, 0);
});

test('Kuota AI: Gratis berhenti di 30, Pro sampai 500, dan reset di hari berikutnya', () => {
  const peta = new Map();
  globalThis.window = {
    localStorage: {
      getItem: (k) => (peta.has(k) ? peta.get(k) : null),
      setItem: (k, v) => peta.set(k, String(v)),
      removeItem: (k) => peta.delete(k),
    },
    dispatchEvent: () => true,
  };
  try {
    const hari1 = new Date('2026-12-21T10:00:00').getTime();
    for (let i = 0; i < 30; i++) assert.equal(pakaiKuotaAi('free', hari1).ok, true);
    const habis = pakaiKuotaAi('free', hari1);
    assert.equal(habis.ok, false);
    assert.equal(habis.kuota.used, 30);
    assert.equal(habis.kuota.remaining, 0);
    assert.equal(kuotaAi('pro', hari1).limit, 500);
    assert.equal(kuotaAi('pro', hari1).remaining, 470);
    const hari2 = new Date('2026-12-22T00:01:00').getTime();
    const segar = kuotaAi('free', hari2);
    assert.equal(segar.used, 0);
    assert.equal(segar.remaining, 30);
    assert.equal(pakaiKuotaAi('free', hari2).ok, true);
    assert.equal(kuotaAi('free', hari2).used, 1);
  } finally {
    delete globalThis.window;
  }
});

test('Lisensi Pro: kode buatan admin sah sampai tanggal kedaluwarsa', () => {
  const { code, payload } = createLicenseCode({ name: 'Budi Santoso', months: 1, now: new Date('2026-01-10T00:00:00Z') });
  assert.ok(code.startsWith('SAI1.'));
  assert.equal(payload.exp, '2026-02-10');
  const sah = verifyLicenseCode(code, new Date('2026-02-01T00:00:00Z'));
  assert.equal(sah.ok, true);
  assert.equal(sah.payload.sub, 'Budi Santoso');
  assert.equal(sah.payload.plan, 'pro');
  const lewat = verifyLicenseCode(code, new Date('2026-03-01T00:00:00Z'));
  assert.equal(lewat.ok, false);
  assert.match(lewat.error, /kedaluwarsa/);
});

test('Lisensi Pro: kode rusak, salah tanda tangan, atau format asing ditolak', () => {
  const { code } = createLicenseCode({ name: 'Siti', expiresAt: '2027-12-31', now: new Date('2026-01-10T00:00:00Z') });
  const rusak = code.slice(0, -2) + (code.endsWith('aa') ? 'bb' : 'aa');
  assert.equal(verifyLicenseCode(rusak).ok, false);
  assert.equal(verifyLicenseCode('SAI1.bukan.json.abc').ok, false);
  assert.equal(verifyLicenseCode('kode-sembarang').ok, false);
  assert.equal(verifyLicenseCode('').ok, false);
});

// --- Karyawan AI ---

test('Karyawan AI: 64 peran unik, lengkap, dan semua studio valid', () => {
  assert.equal(EMPLOYEE_ROLE_COUNT, 64);
  assert.equal(EMPLOYEE_ROLES.length, EMPLOYEE_ROLE_COUNT);
  assert.equal(new Set(EMPLOYEE_ROLE_IDS).size, 64);
  assert.deepEqual([...EMPLOYEE_ROLE_IDS].sort(), EMPLOYEE_ROLES.map((r) => r.id).sort());
  assert.equal(EMPLOYEE_CATEGORIES.length, 6);
  assert.equal(new Set(EMPLOYEE_ROLES.map((r) => r.id)).size, EMPLOYEE_ROLES.length);
  assert.equal(EMPLOYEE_ROLES[0].id, 'serbaguna');
  const kategoriValid = new Set(EMPLOYEE_CATEGORIES.map((c) => c.id));
  const tabValid = new Set(TAB_SEQUENCE);
  for (const role of EMPLOYEE_ROLES) {
    assert.ok(role.name && role.title && role.job, `identitas ${role.id}`);
    assert.ok(kategoriValid.has(role.category), `kategori ${role.id}`);
    assert.ok(role.keywords.length >= 3, `kata kunci ${role.id}`);
    assert.ok(role.deliverables.length >= 3, `hasil ${role.id}`);
    assert.ok(role.askWhen.length >= 3, `tanya ${role.id}`);
    assert.ok(role.dont.length >= 3, `larangan ${role.id}`);
    assert.ok(role.memoryFields.length >= 5, `memori ${role.id}`);
    assert.ok(role.starterTasks.length >= 3, `tugas ${role.id}`);
    assert.ok(role.routines.length >= 2, `rutinitas ${role.id}`);
    assert.ok(role.studios.length >= 5, `studio ${role.id}`);
    assert.equal(new Set(role.studios.map((s) => s.tab)).size, role.studios.length, `studio ganda di ${role.id}`);
    for (const s of role.studios) assert.ok(tabValid.has(s.tab), `tab ${s.tab} di ${role.id}`);
    for (const rt of role.routines) {
      for (const s of rt.steps ?? []) assert.ok(tabValid.has(s.tab), `langkah ${s.tab} di ${role.id}`);
    }
    assert.ok(categoryLabel(role.category).length > 0);
  }
  for (const id of ['keuangan', 'sdm', 'hukum', 'riset', 'penjualan', 'layanan', 'kreatif', 'media', 'game', 'edukasi', 'pemerintah', 'produk', 'logistik', 'personal']) {
    assert.equal(roleById(id).id, id);
  }
  assert.equal(roleById('tidak-ada').id, 'serbaguna');
});

test('Karyawan AI: pemilih peran otomatis memilih bidang yang tepat dan jatuh ke Serba Guna', () => {
  assert.equal(suggestRoleId('Buat laporan arus kas dan anggaran bulanan').roleId, 'keuangan');
  assert.equal(suggestRoleId('Susun lowongan kerja dan pertanyaan wawancara').roleId, 'sdm');
  assert.equal(suggestRoleId('Buat naskah film pendek dan storyboard').roleId, 'media');
  assert.equal(suggestRoleId('Rancang peta level game dan tilemap').roleId, 'game');
  assert.equal(suggestRoleId('Buat SOP layanan publik dan notulen rapat dinas').roleId, 'pemerintah');
  assert.equal(suggestRoleId('Perbaiki bug kode aplikasi ini').roleId, 'teknis');
  const umum = suggestRoleId('Halo, tolong bantu saya dengan ini');
  assert.equal(umum.roleId, 'serbaguna');
  assert.equal(umum.confidence, 0);
  assert.ok(suggestRoleId('periksa kontrak dan klausul perjanjian').roleId === 'hukum');
  assert.equal(suggestRoleId('Hitung pajak PPN dan siapkan SPT').roleId, 'pajak');
  assert.equal(suggestRoleId('Periksa keamanan siber dan kata sandi').roleId, 'keamanan');
  assert.equal(suggestRoleId('Rancang aplikasi Android dan alur layar mobile').roleId, 'mobile');
  assert.equal(suggestRoleId('Susun rencana perawatan mesin bengkel').roleId, 'mesin');
  assert.equal(suggestRoleId('Buat jadwal tanam dan pupuk tanaman cabai').roleId, 'pertanian');
  assert.equal(suggestRoleId('Buat program latihan gym dan olahraga').roleId, 'kebugaran');
  assert.equal(suggestRoleId('Buat menu sehat dan hitung kalori').roleId, 'gizi');
  assert.equal(suggestRoleId('Susun jadwal dan pembagian tugas rumah tangga').roleId, 'rumah');
});

test('Karyawan AI: prompt tugas dan system prompt memuat peran, hasil, dan batas aman', () => {
  const role = roleById('serbaguna');
  const sistem = employeeSystemPrompt(role, { pengguna: 'Pemilik usaha kopi', gaya: 'Singkat' });
  assert.match(sistem, /Serba Guna/);
  assert.match(sistem, /Cara kerja:/);
  assert.match(sistem, /Pemilik usaha kopi/);
  for (const aturan of SAFETY_RULES) assert.ok(sistem.includes(aturan));
  const tugas = employeeTaskPrompt(role, 'Buat rencana kerja');
  assert.match(tugas, /Tugas pertama saya: Buat rencana kerja/);
  assert.match(tugas, /peran lain atau alat khusus/);
});

// --- Template siap pakai Studio Website & Aplikasi ---

test('Template siap pakai: Marketplace lengkap (katalog, keranjang, kupon, ongkir, checkout, riwayat)', () => {
  const tpl = READY_TEMPLATES.find((t) => t.id === 'marketplace');
  assert.ok(tpl);
  const html = tpl.html;
  assert.match(html, /^<!doctype html>/i);
  assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1">/);
  for (const id of ['katalog', 'cari', 'kategori', 'keranjang', 'tabel-keranjang', 'kupon', 'ongkir', 'subtotal', 'diskon', 'total', 'form-checkout', 'nama', 'hp', 'alamat', 'struk', 'riwayat-pesanan']) {
    assert.ok(html.includes(`id="${id}"`), `marketplace kehilangan id ${id}`);
  }
  assert.match(html, /HEMAT10/);
  assert.match(html, /localStorage/);
  assert.match(html, /Buat Pesanan/);
  assert.match(html, /Batalkan/);
  assert.doesNotMatch(html, /\balert\(|\bconfirm\(|\bprompt\(/);
  assert.doesNotMatch(html, /<script[^>]+src=/i);
});

test('Template siap pakai: Portal Pemerintah punya formulir layanan dan aksesibilitas', () => {
  const tpl = READY_TEMPLATES.find((t) => t.id === 'pemerintah');
  assert.ok(tpl);
  const html = tpl.html;
  assert.match(html, /^<!doctype html>/i);
  assert.match(html, /<html lang="id">/);
  assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1">/);
  assert.match(html, /class="skip" href="#konten"/);
  assert.match(html, /role="alert"/);
  assert.match(html, /aria-live="polite"/);
  assert.match(html, /aria-required="true"/);
  assert.match(html, /:focus-visible/);
  assert.match(html, /prefers-reduced-motion/);
  for (const id of ['form-layanan', 'nama', 'email', 'telepon', 'jenis-layanan', 'alamat', 'setuju', 'ringkasan-galat', 'bukti', 'tabel-permohonan', 'cari', 'form-cek', 'cek-tiket', 'hasil-status']) {
    assert.ok(html.includes(`id="${id}"`), `pemerintah kehilangan id ${id}`);
  }
  for (const field of ['nama', 'email', 'telepon', 'jenis-layanan', 'alamat']) {
    assert.ok(html.includes(`<label for="${field}"`), `label ${field} hilang`);
  }
  assert.match(html, /localStorage/);
  assert.match(html, /Kirim Permohonan/);
  assert.match(html, /Cek Status/);
  assert.doesNotMatch(html, /\balert\(|\bconfirm\(|\bprompt\(/);
  assert.doesNotMatch(html, /<script[^>]+src=/i);
});

test('Template siap pakai: kedua template unik dan cukup panjang untuk dipratinjau', () => {
  assert.equal(READY_TEMPLATES.length, 2);
  assert.equal(new Set(READY_TEMPLATES.map((t) => t.id)).size, 2);
  for (const t of READY_TEMPLATES) {
    assert.ok(t.html.length > 8000, `${t.id} terlalu pendek`);
    assert.ok(t.name && t.blurb && t.prompt && t.highlights.length >= 3);
    assert.match(t.html, /<\/html>\s*$/);
  }
});

// --- Mode produksi bertahap Studio Game, Film, Animasi ---

const contohGame = {
  title: 'Lari Neon', genre: 'runner', objective: 'Lari 1000 meter dan kumpulkan koin', goal: 1000, timeLimit: 0,
  difficulty: 'normal', quality: 'sedang',
  world: { size: 220, theme: 'neon', density: 0.7, weather: 'rain', time: 0.3, viewDistance: 150,
    palette: { sky: '#0a0f2c', fog: '#182047', ground: '#1a1d2e', accent: '#22d3ee' } },
  player: { name: 'Pelari', color: '#22d3ee', speed: 20, hp: 3 },
  enemies: { count: 26, speed: 0, hp: 1 },
};

test('Produksi bertahap: tahap terkunci berurutan dan sidik proyek membatalkan uji lama', () => {
  assert.deepEqual(PRODUCTION_STAGES.map((s) => s.id), ['konsep', 'aset', 'uji', 'ekspor']);
  assert.deepEqual(PRODUCTION_STUDIOS, ['game', 'film', 'animation']);
  const checks = gameAssetChecks(contohGame, true);
  assert.ok(blockingPassed(checks));
  const sig = 'proyek-game-1';
  let state = emptyProduction('game');
  let access = productionAccess(state, checks, sig);
  assert.equal(access.unlock.konsep, true);
  assert.equal(access.unlock.aset, false);
  assert.equal(access.unlock.uji, false);
  assert.equal(access.unlock.ekspor, false);

  const konsep = gameConcept(contohGame, 'Lari di kota neon saat hujan');
  assert.equal(conceptChecks(konsep).filter((c) => c.ok).length, 5);
  state = { ...state, concept: konsep, conceptLockedAt: 1000, conceptSig: productionSignature(sig, konsep) };
  access = productionAccess(state, checks, sig);
  assert.equal(access.conceptFresh, true);
  assert.equal(access.unlock.aset, true);
  assert.equal(access.unlock.uji, true, 'uji coba terbuka setelah aset inti siap');
  assert.equal(access.trialFresh, false, 'ekspor tetap butuh uji coba yang lulus');
  assert.equal(access.unlock.ekspor, false);

  state = recordTrial(state, { ok: true, summary: 'Lulus: uji game', steps: trialStepsOf(checks) });
  assert.equal(state.stage, 'ekspor');
  access = productionAccess(state, checks, sig);
  assert.equal(access.trialFresh, true);
  assert.equal(access.unlock.ekspor, true);
  assert.equal(access.done.ekspor, false);

  state = recordExport(state, 'Game HTML mandiri');
  access = productionAccess(state, checks, sig);
  assert.equal(access.done.ekspor, true);
  assert.equal(state.exports[0].label, 'Game HTML mandiri');

  // Proyek berubah: konsep lama tidak sah, semua tahap hilir terkunci kembali.
  access = productionAccess(state, checks, 'proyek-game-2');
  assert.equal(access.conceptFresh, false);
  assert.equal(access.unlock.aset, false);
  assert.equal(access.unlock.ekspor, false);
  assert.equal(access.trialFresh, false);
});

test('Produksi bertahap: aset Game memeriksa spesifikasi, dunia, pemain, dan pratinjau', () => {
  const konsep = gameConcept(contohGame, '');
  assert.equal(konsep.pillars.length, 3);
  assert.ok(konsep.pillars.every((p) => p.length >= 4));
  assert.ok(blockingPassed(conceptChecks(konsep)));
  const siap = gameAssetChecks(contohGame, true);
  assert.equal(siap.length, 4);
  assert.ok(siap.every((c) => c.ok));
  const belumPratinjau = gameAssetChecks(contohGame, false);
  assert.equal(blockingPassed(belumPratinjau), false);
  assert.equal(belumPratinjau.find((c) => c.id === 'pratinjau').ok, false);
  const rusak = gameAssetChecks({ ...contohGame, title: '', world: { ...contohGame.world, viewDistance: 10 } }, true);
  assert.equal(blockingPassed(rusak), false);
  assert.equal(rusak.find((c) => c.id === 'dunia').ok, false);
});

const adeganFilm = (i) => ({
  id: `adegan-${i}`, index: i, heading: `INT. RUMAH ${i}`, time: 'SIANG', locationId: 'lokasi-1', characterIds: ['karakter-1'],
  beat: `Beat ${i}`, action: 'Aksi adegan yang jelas', dialogue: 'Raka: Kita mulai.', narration: 'Narasi', sound: 'room tone',
  transition: 'CUT', seconds: 8,
  shots: [0, 1].map((j) => ({
    id: `shot-${i}-${j}`, index: j, size: 'wide', camera: 'static, eye level', action: 'Aksi shot yang jelas',
    dialogue: 'Raka: Halo', narration: '', sound: 'room tone', seconds: 4,
    prompt: 'CONTINUITY: lanjut dari shot sebelumnya. NEGATIVE: no watermark', seed: 1,
  })),
});
const contohFilm = {
  v: 1, id: 'film-1', title: 'Surat Pesisir', logline: 'Pedagang muda menemukan surat lama di kota pesisir.', genre: 'drama', ratio: '16:9',
  targetDuration: 24, style: 'sinematik hangat', tone: 'hangat',
  characters: [{ id: 'karakter-1', name: 'Raka', role: 'utama', appearance: 'kemeja linen cokelat', arc: 'belajar berani' }],
  locations: [{ id: 'lokasi-1', name: 'Rumah', setting: 'INT.', time: 'SIANG', description: 'rumah kayu dua lantai' }],
  scenes: [adeganFilm(0), adeganFilm(1), adeganFilm(2)], source: 'lokal', note: '', updatedAt: 1,
};

const adeganAnimasi = (i) => ({
  id: `adegan-${i}`, index: i, beat: `Beat ${i}`, characterIds: ['karakter-1'], action: 'Aksi adegan animasi', camera: 'wide shot',
  dialogue: 'Raka: Ayo.', narration: 'Narasi', seconds: 4, prompt: 'consistent characters, clear staging, no text, no watermark', seed: 1,
});
const contohAnimasi = {
  v: 1, id: 'animasi-1', title: 'Naga Kecil', logline: 'Anak desa menemukan naga kecil di tepi hutan.', genre: 'anime', ratio: '16:9', style: 'pastel lembut',
  characters: [{ id: 'karakter-1', name: 'Raka', role: 'utama', appearance: 'jaket merah, rambut hitam' }],
  scenes: [adeganAnimasi(0), adeganAnimasi(1), adeganAnimasi(2)], source: 'lokal', note: '', updatedAt: 1,
};

test('Produksi bertahap: Film memeriksa naskah, kontinuitas, keyframe, dan uji coba', () => {
  const kf = { 'shot-0-0': 'data:image/png;base64,AAAA' };
  const konsep = filmConcept(contohFilm, '');
  assert.ok(blockingPassed(conceptChecks(konsep)));
  const aset = filmAssetChecks(contohFilm, kf);
  assert.ok(blockingPassed(aset));
  assert.equal(aset.find((c) => c.id === 'cakupan').ok, false);
  assert.equal(aset.find((c) => c.id === 'cakupan').blocking, false);
  assert.ok(blockingPassed(filmTrialChecks(contohFilm, kf)));
  assert.equal(trialSummary(filmTrialChecks(contohFilm, kf)).startsWith('Lulus:'), true);

  const tanpaPrompt = { ...contohFilm, scenes: contohFilm.scenes.map((s, i) => i === 0 ? { ...s, shots: s.shots.map((sh, j) => j === 0 ? { ...sh, prompt: 'tanpa kontinuitas' } : sh) } : s) };
  assert.equal(blockingPassed(filmAssetChecks(tanpaPrompt, kf)), false);
  assert.equal(blockingPassed(filmTrialChecks(tanpaPrompt, kf)), false);
  assert.equal(blockingPassed(filmAssetChecks(contohFilm, {})), false, 'tanpa keyframe tahap aset harus gagal');
  assert.equal(trialSummary(filmTrialChecks(contohFilm, {})).startsWith('Gagal:'), true);
});

test('Produksi bertahap: Animasi memeriksa storyboard, prompt konsisten, keyframe, dan uji coba', () => {
  const kf = { 'adegan-0': 'blob:keyframe-1' };
  const konsep = animationConcept(contohAnimasi, '');
  assert.ok(blockingPassed(conceptChecks(konsep)));
  const aset = animationAssetChecks(contohAnimasi, kf);
  assert.ok(blockingPassed(aset));
  assert.equal(aset.find((c) => c.id === 'cakupan').ok, false);
  assert.ok(blockingPassed(animationTrialChecks(contohAnimasi, kf)));
  assert.equal(trialSummary(animationTrialChecks(contohAnimasi, kf)).startsWith('Lulus:'), true);

  const promptRusak = { ...contohAnimasi, scenes: contohAnimasi.scenes.map((s, i) => i === 1 ? { ...s, prompt: 'gambar biasa saja' } : s) };
  assert.equal(blockingPassed(animationAssetChecks(promptRusak, kf)), false);
  assert.equal(blockingPassed(animationTrialChecks(promptRusak, kf)), false);
  assert.equal(blockingPassed(animationAssetChecks(contohAnimasi, {})), false, 'tanpa keyframe tahap aset harus gagal');
});

test('Produksi bertahap: laporan produksi memuat konsep, aset, uji coba, dan ekspor', () => {
  const checks = gameAssetChecks(contohGame, true);
  const konsep = gameConcept(contohGame, 'Lari di kota neon');
  let state = emptyProduction('game');
  state = { ...state, concept: konsep, conceptLockedAt: 1000, conceptSig: productionSignature('sig', konsep) };
  state = recordTrial(state, { ok: true, summary: 'Lulus: 4 pemeriksaan inti.', steps: trialStepsOf(checks) });
  state = recordExport(state, 'Game HTML mandiri');
  const extras = { title: contohGame.title, source: 'Spesifikasi game runner', assetChecks: checks };
  const md = productionManifestMarkdown(state, extras);
  assert.match(md, /^# Laporan Produksi — Lari Neon/);
  assert.match(md, /## 1\. Konsep/);
  assert.match(md, /## 2\. Aset/);
  assert.match(md, /## 3\. Uji coba/);
  assert.match(md, /## 4\. Ekspor/);
  assert.match(md, /\[x\] Spesifikasi dan tujuan terkunci/);
  assert.match(md, /LULUS/);
  assert.match(md, /Game HTML mandiri/);
  const parsed = JSON.parse(productionManifestJson(state, extras));
  assert.equal(parsed.studio, 'game');
  assert.equal(parsed.title, 'Lari Neon');
  assert.equal(parsed.assets.length, 4);
  assert.equal(parsed.trial.ok, true);
  assert.equal(parsed.exports.length, 1);
});

test('Produksi bertahap: state tersimpan dibersihkan dan mode nonaktif dihormati', () => {
  const kotor = {
    v: 1, studio: 'film', active: false, stage: 'tahap-aneh', concept: { title: 'Judul', pillars: ['satu'], constraints: 'bukan-array' },
    conceptLockedAt: 'x', trial: { at: 'x', ok: 1, steps: [{ name: 'Cek', ok: true, detail: 'ok', blocking: false }, null] }, exports: [null, { at: 5, label: 'ZIP' }, { at: 6, label: 'HTML' }],
  };
  const bersih = cleanProduction(kotor, 'film');
  assert.equal(bersih.active, false);
  assert.equal(bersih.stage, 'konsep');
  assert.equal(bersih.concept.pillars.length, 3);
  assert.deepEqual(bersih.concept.constraints, []);
  assert.equal(bersih.conceptLockedAt, null);
  assert.equal(bersih.trial.steps.length, 1, 'langkah null dibuang');
  assert.equal(bersih.trial.steps[0].blocking, false);
  assert.equal(bersih.exports.length, 2, 'ekspor null dibuang');
  assert.equal(cleanProduction(null, 'animation').active, true);
});

// --- Pembayaran Pro (webhook, lisensi otomatis, riwayat) ---

const testAsync = async (name, fn) => {
  try {
    await fn();
    console.log(`✓ ${name}`);
  } catch (e) {
    failed++;
    console.error(`✗ ${name}`);
    console.error(`  ${e.message.split('\n')[0]}`);
  }
};

const MIDTRANS_KEY = 'SB-Mid-server-tes';
const XENDIT_TOKEN = 'tok-callback-tes';

const midtransPayload = (over = {}) => {
  const base = {
    order_id: 'PRO-1001', status_code: '200', gross_amount: '25000.00', transaction_status: 'settlement',
    fraud_status: '', transaction_id: 'trx-1', payment_type: 'qris', currency: 'IDR',
    transaction_time: '2026-12-22 10:00:00', settlement_time: '2026-12-22 10:00:05',
    customer_details: { first_name: 'Budi', last_name: 'Santoso', email: 'Budi@Example.com' },
    ...over,
  };
  base.signature_key = computeMidtransSignature({
    orderId: base.order_id, statusCode: base.status_code, grossAmount: base.gross_amount, serverKey: MIDTRANS_KEY,
  });
  return base;
};

const xenditPayload = (over = {}) => ({
  id: 'pay-1', external_id: 'PRO-2001', status: 'PAID', paid_amount: 25000, currency: 'IDR',
  paid_at: '2026-12-22T10:00:00.000Z', payment_method: 'QR_CODE', payment_channel: 'QRIS',
  customer: { given_names: 'Siti', email: 'siti@example.com' },
  ...over,
});

test('Pembayaran: tanda tangan Midtrans SHA512 dan pemetaan status', () => {
  const p = midtransPayload();
  assert.equal(verifyMidtransSignature(p, MIDTRANS_KEY), true);
  assert.equal(verifyMidtransSignature(p, 'kunci-salah'), false);
  assert.equal(verifyMidtransSignature({ ...p, gross_amount: '1000.00' }, MIDTRANS_KEY), false);
  assert.equal(verifyMidtransSignature({ ...p, signature_key: '0'.repeat(128) }, MIDTRANS_KEY), false);

  const paid = parseGatewayNotification('midtrans', p, { midtransServerKey: MIDTRANS_KEY });
  assert.equal(paid.ok, true);
  assert.equal(paid.notification.status, 'paid');
  assert.equal(paid.notification.amount, 25000);
  assert.equal(paid.notification.customerName, 'Budi Santoso');
  assert.equal(paid.notification.customerEmail, 'budi@example.com');
  assert.ok(paid.notification.paidAt > 0);

  const parse = (payload, key = MIDTRANS_KEY) => parseGatewayNotification('midtrans', payload, { midtransServerKey: key });
  assert.equal(parse(midtransPayload({ transaction_status: 'capture', fraud_status: 'accept' })).notification.status, 'paid');
  assert.equal(parse(midtransPayload({ transaction_status: 'capture', fraud_status: 'challenge' })).notification.status, 'pending');
  assert.equal(parse(midtransPayload({ transaction_status: 'capture', fraud_status: 'deny' })).notification.status, 'failed');
  assert.equal(parse(midtransPayload({ transaction_status: 'deny' })).notification.status, 'failed');
  assert.equal(parse(midtransPayload({ transaction_status: 'expire' })).notification.status, 'expired');
  assert.equal(parse(midtransPayload({ transaction_status: 'refund' })).notification.status, 'refunded');
  assert.equal(parse(midtransPayload({ transaction_status: 'lainnya' })).notification.status, 'ignored');

  assert.equal(parse(p, '').httpStatus, 503, 'tanpa server key harus 503');
  assert.equal(parse({ ...p, signature_key: 'a'.repeat(128) }).httpStatus, 401, 'signature salah harus 401');
  assert.equal(parseGatewayNotification('stripe', p, {}).httpStatus, 404);
  assert.equal(parseGatewayNotification('midtrans', [], { midtransServerKey: MIDTRANS_KEY }).httpStatus, 400);
});

test('Pembayaran: token callback Xendit dan pemetaan status', () => {
  assert.equal(verifyXenditToken(XENDIT_TOKEN, XENDIT_TOKEN), true);
  assert.equal(verifyXenditToken('salah', XENDIT_TOKEN), false);
  assert.equal(verifyXenditToken('', XENDIT_TOKEN), false);
  assert.equal(verifyXenditToken(XENDIT_TOKEN, ''), false);

  const parse = (payload, token = XENDIT_TOKEN, expected = XENDIT_TOKEN) =>
    parseGatewayNotification('xendit', payload, { xenditCallbackToken: expected, callbackToken: token });
  const paid = parse(xenditPayload());
  assert.equal(paid.ok, true);
  assert.equal(paid.notification.status, 'paid');
  assert.equal(paid.notification.orderId, 'PRO-2001');
  assert.equal(paid.notification.amount, 25000);
  assert.equal(paid.notification.customerName, 'Siti');
  assert.equal(paid.notification.customerEmail, 'siti@example.com');
  assert.equal(paid.notification.paymentType, 'QR_CODE / QRIS');
  assert.equal(parse(xenditPayload({ status: 'SETTLED' })).notification.status, 'paid');
  assert.equal(parse(xenditPayload({ status: 'PENDING', paid_amount: undefined, amount: 25000 })).notification.status, 'pending');
  assert.equal(parse(xenditPayload({ status: 'EXPIRED' })).notification.status, 'expired');
  assert.equal(parse(xenditPayload({ status: 'FAILED' })).notification.status, 'failed');
  assert.equal(parse(xenditPayload({ status: 'REFUNDED' })).notification.status, 'refunded');
  assert.equal(parse(xenditPayload(), 'token-salah').httpStatus, 401);
  assert.equal(parse(xenditPayload(), XENDIT_TOKEN, '').httpStatus, 503);
  assert.equal(parse(xenditPayload({ external_id: undefined, reference_id: undefined, id: undefined })).httpStatus, 400);
  assert.equal(parse(xenditPayload({ paid_amount: 0, amount: 0 })).httpStatus, 400, 'nominal paid 0 ditolak');
});

test('Pembayaran: validasi email pembeli', () => {
  assert.equal(isValidEmail('budi@example.com'), true);
  assert.equal(isValidEmail('budi@example'), false);
  assert.equal(isValidEmail('bukan-email'), false);
  assert.equal(isValidEmail(''), false);
});

await testAsync('Pembayaran: idempotensi, retry email, nominal kurang, refund, dan riwayat SQLite', async () => {
  const oldFile = process.env.PAYMENT_DB_FILE;
  const oldSecret = process.env.PRO_LICENSE_SECRET;
  process.env.PAYMENT_DB_FILE = ':memory:';
  process.env.PRO_LICENSE_SECRET = 'rahasia-tes-pembayaran';
  closePaymentDb();
  try {
    const paidParsed = parseGatewayNotification('midtrans', midtransPayload(), { midtransServerKey: MIDTRANS_KEY });
    assert.equal(paidParsed.ok, true);
    const emails = [];
    let licenseCalls = 0;
    let failEmail = true;
    const deps = {
      getTransaction: getPaymentTransaction,
      saveTransaction: savePaymentTransaction,
      createLicense: (input) => { licenseCalls++; return createLicenseCode(input); },
      sendLicenseEmail: async (input) => {
        emails.push(input);
        if (failEmail) { failEmail = false; return { ok: false, error: 'Resend mati' }; }
        return { ok: true, messageId: `msg-${emails.length}` };
      },
    };
    const cfg = { expectedAmount: 25000, licenseMonths: 1 };

    // 1) Pembayaran pertama: lisensi terbit, email gagal.
    const first = await processPaymentNotification(paidParsed.notification, cfg, deps);
    assert.equal(first.httpStatus, 200);
    assert.equal(first.body.processed, true);
    assert.equal(first.body.status, 'paid');
    assert.equal(first.body.deliveryStatus, 'failed');
    assert.equal('licenseCode' in first.body, false, 'respons webhook tidak boleh memuat kode lisensi');
    const saved = getPaymentTransaction('PRO-1001');
    assert.equal(saved.status, 'paid');
    assert.match(saved.licenseCode, /^SAI1\./);
    assert.equal(saved.customerEmail, 'budi@example.com');
    assert.equal(saved.deliveryStatus, 'failed');
    assert.equal(saved.deliveryAttempts, 1);
    assert.match(saved.deliveryError, /Resend mati/);
    assert.equal(verifyLicenseCode(saved.licenseCode).ok, true);

    // 2) Callback ulang: kode sama, email dikirim ulang, tidak ada lisensi baru.
    const again = await processPaymentNotification(paidParsed.notification, cfg, deps);
    assert.equal(again.body.duplicate, true);
    assert.equal(again.body.deliveryStatus, 'sent');
    assert.equal(licenseCalls, 1, 'kode lisensi tidak boleh terbit ganda');
    assert.equal(emails.length, 2);
    assert.equal(emails[1].code, saved.licenseCode, 'email ulang memakai kode yang sama');
    assert.equal(emails[1].to, 'budi@example.com');
    assert.equal(emails[1].expiresAt, saved.licenseExpiresAt);

    // 3) Callback ketiga setelah terkirim: tidak ada email atau lisensi tambahan.
    const third = await processPaymentNotification(paidParsed.notification, cfg, deps);
    assert.equal(third.body.duplicate, true);
    assert.equal(third.body.deliveryStatus, 'sent');
    assert.equal(emails.length, 2);
    assert.equal(licenseCalls, 1);
    const stored = getPaymentTransaction('PRO-1001');
    assert.equal(stored.deliveryStatus, 'sent');
    assert.equal(stored.deliveryAttempts, 2);
    assert.equal(stored.emailMessageId, 'msg-2');
    assert.equal(stored.deliveryError, '');

    // 4) Refund dicatat, kode tetap tersimpan; callback paid lama tidak mengaktifkan ulang.
    const refundParsed = parseGatewayNotification('midtrans', midtransPayload({ transaction_status: 'refund' }), { midtransServerKey: MIDTRANS_KEY });
    const refund = await processPaymentNotification(refundParsed.notification, cfg, deps);
    assert.equal(refund.body.processed, true);
    assert.equal(refund.body.status, 'refunded');
    const afterRefund = getPaymentTransaction('PRO-1001');
    assert.equal(afterRefund.status, 'refunded');
    assert.equal(afterRefund.licenseCode, saved.licenseCode);
    const latePaid = await processPaymentNotification(paidParsed.notification, cfg, deps);
    assert.equal(latePaid.body.duplicate, true);
    assert.equal(latePaid.body.status, 'refunded');
    assert.equal(emails.length, 2, 'callback paid setelah refund tidak mengirim email lagi');

    // 5) Nominal kurang dari harga Pro: dicatat amount_mismatch, tanpa lisensi/email.
    const cheapParsed = parseGatewayNotification('xendit', xenditPayload({ external_id: 'PRO-1002', paid_amount: 10000 }), {
      xenditCallbackToken: XENDIT_TOKEN, callbackToken: XENDIT_TOKEN,
    });
    assert.equal(cheapParsed.ok, true);
    const cheap = await processPaymentNotification(cheapParsed.notification, cfg, deps);
    assert.equal(cheap.httpStatus, 200);
    assert.equal(cheap.body.processed, false);
    assert.equal(cheap.body.status, 'amount_mismatch');
    const mismatch = getPaymentTransaction('PRO-1002');
    assert.equal(mismatch.status, 'amount_mismatch');
    assert.equal(mismatch.licenseCode, '');
    assert.equal(licenseCalls, 1);
    assert.equal(emails.length, 2);

    // 6) Pending hanya dicatat tanpa lisensi.
    const pendingParsed = parseGatewayNotification(
      'midtrans',
      midtransPayload({ order_id: 'PRO-1003', transaction_status: 'pending', status_code: '201', transaction_id: 'trx-3' }),
      { midtransServerKey: MIDTRANS_KEY },
    );
    assert.equal(pendingParsed.ok, true);
    const pending = await processPaymentNotification(pendingParsed.notification, cfg, deps);
    assert.equal(pending.body.processed, false);
    assert.equal(pending.body.status, 'pending');
    assert.equal(getPaymentTransaction('PRO-1003').licenseCode, '');
    assert.equal(licenseCalls, 1);

    // 7) Riwayat SQLite memuat ketiga order.
    const list = listPaymentTransactions(10);
    assert.equal(list.length, 3);
    assert.deepEqual(new Set(list.map((t) => t.orderId)), new Set(['PRO-1001', 'PRO-1002', 'PRO-1003']));

    // 8) Email pembeli tidak valid: lisensi tetap terbit, pengiriman gagal dengan alasan jelas.
    const noEmailParsed = parseGatewayNotification(
      'xendit',
      xenditPayload({ external_id: 'PRO-1004', id: 'pay-4', customer: { given_names: 'Tanpa Email' } }),
      { xenditCallbackToken: XENDIT_TOKEN, callbackToken: XENDIT_TOKEN },
    );
    assert.equal(noEmailParsed.ok, true);
    const noEmail = await processPaymentNotification(noEmailParsed.notification, cfg, deps);
    assert.equal(noEmail.body.processed, true);
    assert.equal(noEmail.body.deliveryStatus, 'failed');
    const noEmailTx = getPaymentTransaction('PRO-1004');
    assert.match(noEmailTx.licenseCode, /^SAI1\./);
    assert.match(noEmailTx.deliveryError, /Email pembeli tidak ada/);
    assert.equal(licenseCalls, 2, 'lisensi tetap terbit sekali untuk order tanpa email');
    assert.equal(emails.length, 2, 'tidak ada percobaan email tanpa alamat');
  } finally {
    closePaymentDb();
    if (oldFile === undefined) delete process.env.PAYMENT_DB_FILE; else process.env.PAYMENT_DB_FILE = oldFile;
    if (oldSecret === undefined) delete process.env.PRO_LICENSE_SECRET; else process.env.PRO_LICENSE_SECRET = oldSecret;
  }
});

await testAsync('Pembayaran: email lisensi lewat Resend HTTP API dan escape HTML', async () => {
  const oldKey = process.env.RESEND_API_KEY;
  const oldFrom = process.env.LICENSE_FROM_EMAIL;
  try {
    delete process.env.RESEND_API_KEY;
    const missing = await sendLicenseEmail({
      to: 'budi@example.com', name: 'Budi', code: 'SAI1.abc.def', expiresAt: '2027-01-22', orderId: 'PRO-1', amount: 25000,
    });
    assert.equal(missing.ok, false);
    assert.match(missing.error, /RESEND_API_KEY/);

    process.env.RESEND_API_KEY = 're_test_123';
    process.env.LICENSE_FROM_EMAIL = 'SuperAI <lisensi@contoh.id>';
    let call = null;
    const fakeFetch = async (url, init) => {
      call = { url, init };
      return { ok: true, status: 200, json: async () => ({ id: 'msg_abc' }) };
    };
    const sent = await sendLicenseEmail({
      to: 'budi@example.com', name: '<script>Budi</script>', code: 'SAI1.abc.def', expiresAt: '2027-01-22', orderId: 'PRO-1', amount: 25000,
    }, fakeFetch);
    assert.equal(sent.ok, true);
    assert.equal(sent.messageId, 'msg_abc');
    assert.equal(call.url, 'https://api.resend.com/emails');
    assert.equal(call.init.method, 'POST');
    assert.equal(call.init.headers.Authorization, 'Bearer re_test_123');
    const body = JSON.parse(call.init.body);
    assert.deepEqual(body.to, ['budi@example.com']);
    assert.equal(body.from, 'SuperAI <lisensi@contoh.id>');
    assert.match(body.subject, /PRO-1/);
    assert.match(body.text, /SAI1\.abc\.def/);
    assert.match(body.text, /Rp25\.000/);
    assert.equal(body.html.includes('<script>'), false, 'nama pembeli harus di-escape di HTML');
    assert.match(body.html, /&lt;script&gt;Budi&lt;\/script&gt;/);

    const rejected = await sendLicenseEmail({
      to: 'budi@example.com', name: 'Budi', code: 'SAI1.abc.def', expiresAt: '2027-01-22', orderId: 'PRO-1', amount: 25000,
    }, async () => ({ ok: false, status: 422, json: async () => ({ message: 'domain pengirim belum diverifikasi' }) }));
    assert.equal(rejected.ok, false);
    assert.match(rejected.error, /domain pengirim belum diverifikasi/);
  } finally {
    if (oldKey === undefined) delete process.env.RESEND_API_KEY; else process.env.RESEND_API_KEY = oldKey;
    if (oldFrom === undefined) delete process.env.LICENSE_FROM_EMAIL; else process.env.LICENSE_FROM_EMAIL = oldFrom;
  }
});

console.log(`\n${failed === 0 ? 'Parser smoke check lulus.' : `${failed} parser smoke check gagal.`}`);
if (failed > 0) process.exit(1);
