// Uji penjaga wiring studio: Sidebar, router, folder, dan halaman harus sepakat, Dramina AI
// aktif kembali dengan wiring lengkap, dan tiap studio memasang panel Lampiran, tombol
// Pakai lampiran, serta bilah preset sesuai harapan.
// Jalankan: node --test tests/studio-wiring.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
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

const { TAB_SEQUENCE, TAB_LABEL } = await import('../src/lib/router.ts');
const {
  STUDIO_FOLDERS,
  STUDIO_CROSS_LINKS,
  STUDIO_SECONDARY_FOLDER,
  ENGINES_BY_FOLDER,
  folderOfTab,
  folderForEngine,
} = await import('../src/lib/studio-folders.ts');
const { FILE_TYPE_STUDIOS } = await import('../src/lib/file-type-studios.ts');
const {
  STUDIO_CATEGORIES,
  STUDIO_MODULES,
  filterStudioModules,
  STUDIO_TOTAL,
  STUDIO_VARIANT_COUNT,
  queryStudioModules,
  studioModule,
  validateStudioCatalog,
} = await import('../src/lib/studio-catalog.ts');

const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');

const pageSrc = read('src/app/page.tsx');
const sidebarSrc = read('src/components/Sidebar.tsx');
const historySrc = read('src/lib/use-tab-history.ts');

const FILE_TYPE_IDS = FILE_TYPE_STUDIOS.map((studio) => studio.id);

const toolBlock = read('src/components/ToolStudio.tsx').match(/export const TOOL_STUDIOS[\s\S]*?\n\];/);
assert.ok(toolBlock, 'Daftar TOOL_STUDIOS harus ditemukan di ToolStudio.tsx');
const TOOL_IDS = [...toolBlock[0].matchAll(/^\s*id:\s*'([a-z0-9]+)'/gm)].map((m) => m[1]);

/** Id tab di NAV Sidebar (bukan di folder lain). */
const navBlock = sidebarSrc.match(/const NAV:[\s\S]*?\n\];/);
assert.ok(navBlock, 'Daftar NAV harus ditemukan di Sidebar.tsx');
const SIDEBAR_IDS = [...navBlock[0].matchAll(/\{\s*id:\s*'([a-z0-9]+)',\s*label:/g)].map((m) => m[1]);

/** Peta tab → komponen di page.tsx, termasuk studio berbasis daftar ToolStudio dan FileTypeStudio. */
function petaHalaman() {
  const map = new Map();
  const re = /\{tab === '([a-z0-9]+)'/g;
  let m;
  while ((m = re.exec(pageSrc))) {
    const tab = m[1];
    const jendela = pageSrc.slice(m.index, m.index + 160);
    const komponen = jendela.match(/<([A-Z][A-Za-z0-9_]*)/);
    assert.ok(komponen, `Cabang tab '${tab}' di page.tsx harus merender komponen`);
    assert.ok(!map.has(tab), `Cabang tab '${tab}' muncul lebih dari sekali di page.tsx`);
    map.set(tab, komponen[1]);
  }
  assert.match(
    pageSrc,
    /FILE_TYPE_STUDIOS\.map\(\(studio\) => tab === studio\.id && <FileTypeStudio\b/,
    'page.tsx harus merender FILE_TYPE_STUDIOS lewat FileTypeStudio',
  );
  assert.match(
    pageSrc,
    /TOOL_STUDIOS\.map\(\(meta\) => tab === meta\.id && <ToolStudio\b/,
    'page.tsx harus merender TOOL_STUDIOS lewat ToolStudio',
  );
  for (const id of [...FILE_TYPE_IDS, ...TOOL_IDS]) {
    assert.ok(!map.has(id), `Tab '${id}' tidak boleh punya dua cabang render di page.tsx`);
  }
  for (const id of FILE_TYPE_IDS) map.set(id, 'FileTypeStudio');
  for (const id of TOOL_IDS) map.set(id, 'ToolStudio');
  return map;
}

function sumberKomponen(nama) {
  return read(`src/components/${nama}.tsx`);
}

function semuaFileSumber(dir) {
  const out = [];
  for (const entri of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entri.name);
    if (entri.isDirectory()) out.push(...semuaFileSumber(p));
    else if (/\.(ts|tsx)$/.test(entri.name)) out.push(p);
  }
  return out;
}

/** Studio yang wajib memasang panel Lampiran (WorkspaceAttachmentDock). */
const DOCK_LANGSUNG = [
  'ads',
  'image',
  'photo',
  'app',
  'website',
  'coder',
  'reason',
  'design',
  'klipper',
  'copywriting',
  'videoeditor',
  'metaads',
  'landingpage',
  'whatsappadmin',
  'game',
  'video',
  'film',
  'dramina',
  'animation',
  'promptvideo',
  'data',
  'files',
  'voice',
  'music',
  'doc',
  'dakwah',
  'appsscript',
  'videotrimmer',
  'surat',
  'slide',
  'pdf',
  'artifacts',
  'health',
  'search',
  'translate',
  'notes',
];

/** Studio yang wajib punya tombol "Pakai lampiran" (AttachmentUseButton atau tombol sendiri). */
const PAKAI_LANGSUNG = [
  'klipper',
  'copywriting',
  'videoeditor',
  'metaads',
  'landingpage',
  'whatsappadmin',
  'dakwah',
  'dramina',
  'appsscript',
  'videotrimmer',
  'pdf',
  'translate',
  'notes',
];

/** Studio yang wajib memasang bilah preset bersama. */
const HARAP_PRESET = ['dakwah', 'dramina', 'appsscript', 'videotrimmer'];

test('Sidebar, router, folder, dan page memakai daftar tab yang sama', () => {
  assert.equal(new Set(TAB_SEQUENCE).size, TAB_SEQUENCE.length, 'TAB_SEQUENCE di router tidak boleh duplikat');
  assert.equal(new Set(SIDEBAR_IDS).size, SIDEBAR_IDS.length, 'NAV Sidebar tidak boleh duplikat');
  assert.deepEqual(
    [...SIDEBAR_IDS].sort(),
    [...TAB_SEQUENCE].sort(),
    'NAV Sidebar harus berisi persis tab yang sama dengan TAB_SEQUENCE di router',
  );
  assert.deepEqual(
    Object.keys(TAB_LABEL).sort(),
    [...TAB_SEQUENCE].sort(),
    'TAB_LABEL harus berisi persis tab yang sama dengan TAB_SEQUENCE',
  );

  const topNav = sidebarSrc.match(/const TOP_NAV_IDS[^=]*=\s*\[([^\]]*)\]/);
  assert.ok(topNav, 'TOP_NAV_IDS harus ditemukan di Sidebar.tsx');
  for (const id of [...topNav[1].matchAll(/'([a-z0-9]+)'/g)].map((m) => m[1])) {
    assert.ok(SIDEBAR_IDS.includes(id), `TOP_NAV_IDS memuat tab '${id}' yang tidak ada di NAV`);
  }

  const folderTabs = STUDIO_FOLDERS.flatMap((folder) => folder.tabs);
  for (const tab of [...folderTabs, ...Object.values(STUDIO_CROSS_LINKS).flat()]) {
    assert.ok(SIDEBAR_IDS.includes(tab), `Tab '${tab}' di daftar folder tidak ada di NAV Sidebar`);
  }

  const peta = petaHalaman();
  assert.deepEqual(
    [...peta.keys()].sort(),
    [...TAB_SEQUENCE].sort(),
    'page.tsx harus merender persis semua tab di router (tidak kurang, tidak lebih)',
  );

  const refs = new Set(
    [...pageSrc.matchAll(/(?:import\('@\/components\/|from '@\/components\/)([A-Za-z0-9_]+)'/g)].map((m) => m[1]),
  );
  for (const ref of refs) {
    assert.ok(
      existsSync(path.join(ROOT, 'src', 'components', `${ref}.tsx`)) ||
        existsSync(path.join(ROOT, 'src', 'components', `${ref}.ts`)) ||
        existsSync(path.join(ROOT, 'src', 'components', ref, 'index.tsx')),
      `Komponen '${ref}' yang diimpor page.tsx tidak ditemukan`,
    );
  }
  for (const [tab, komponen] of peta) {
    assert.ok(refs.has(komponen), `Tab '${tab}' merender <${komponen}>, tetapi komponen itu tidak diimpor page.tsx`);
  }

  assert.match(pageSrc, /<AttachmentScopeProvider scope=\{tab\}>/, 'page.tsx harus membungkus tab dengan AttachmentScopeProvider');
  assert.match(pageSrc, /<WorkspaceAttachmentProvider>/, 'page.tsx harus memasang WorkspaceAttachmentProvider');
});

test('Folder studio konsisten: satu folder utama per studio dan tautan silang cocok', () => {
  const folderIds = STUDIO_FOLDERS.map((folder) => folder.id);
  assert.equal(new Set(folderIds).size, folderIds.length, 'Id folder tidak boleh duplikat');

  const pemilik = new Map();
  for (const folder of STUDIO_FOLDERS) {
    assert.ok(folder.tabs.length > 0, `Folder '${folder.id}' tidak boleh kosong`);
    for (const tab of folder.tabs) {
      assert.ok(TAB_SEQUENCE.includes(tab), `Tab '${tab}' di folder '${folder.id}' tidak ada di TAB_SEQUENCE`);
      assert.ok(!pemilik.has(tab), `Tab '${tab}' muncul di dua folder utama (${pemilik.get(tab)} dan ${folder.id})`);
      pemilik.set(tab, folder.id);
      assert.equal(folderOfTab(tab), folder.id, `folderOfTab('${tab}') harus mengembalikan '${folder.id}'`);
      assert.ok(
        (ENGINES_BY_FOLDER[folder.id] ?? []).includes(tab),
        `ENGINES_BY_FOLDER['${folder.id}'] harus memuat tab '${tab}'`,
      );
    }
  }

  for (const [tab, folderId] of Object.entries(STUDIO_SECONDARY_FOLDER)) {
    assert.ok(folderIds.includes(folderId), `Folder kedua '${folderId}' untuk tab '${tab}' tidak dikenal`);
    assert.ok(pemilik.has(tab), `Tab '${tab}' di STUDIO_SECONDARY_FOLDER tidak punya folder utama`);
    assert.notEqual(pemilik.get(tab), folderId, `Folder kedua tab '${tab}' tidak boleh sama dengan folder utamanya`);
    assert.ok(
      (STUDIO_CROSS_LINKS[folderId] ?? []).includes(tab),
      `STUDIO_CROSS_LINKS['${folderId}'] harus memuat '${tab}'`,
    );
  }

  for (const [folderId, tabs] of Object.entries(STUDIO_CROSS_LINKS)) {
    assert.ok(folderIds.includes(folderId), `Folder tautan silang '${folderId}' tidak dikenal`);
    for (const tab of tabs) {
      assert.equal(
        STUDIO_SECONDARY_FOLDER[tab],
        folderId,
        `Tautan silang '${tab}' di folder '${folderId}' harus tercatat di STUDIO_SECONDARY_FOLDER`,
      );
      assert.ok(
        (ENGINES_BY_FOLDER[folderId] ?? []).includes(tab),
        `ENGINES_BY_FOLDER['${folderId}'] harus memuat tautan silang '${tab}'`,
      );
    }
  }

  for (const tab of TAB_SEQUENCE) {
    assert.ok(folderIds.includes(folderForEngine(tab)), `folderForEngine('${tab}') harus mengembalikan folder yang dikenal`);
  }

  assert.match(sidebarSrc, /STUDIO_FOLDERS\.map\(/, 'Sidebar harus merender folder dari STUDIO_FOLDERS');
  assert.match(sidebarSrc, /NAV_BY_ID\.get\(/, 'Sidebar harus mencari item folder di NAV_BY_ID');
});

test('Katalog berisi 1.100.000 studio: 100 bidang × 100 jenis karya × 110 macam', () => {
  assert.equal(STUDIO_TOTAL, 1_100_000, 'Total modul katalog harus 1.100.000');
  assert.equal(STUDIO_MODULES.length, 1_100_000, 'Panjang STUDIO_MODULES harus 1.100.000 tanpa merakit semua objek');
  assert.equal(STUDIO_VARIANT_COUNT, 110, 'Jumlah macam harus 110');
  assert.equal(STUDIO_CATEGORIES.length, 10, 'Jumlah kategori harus 10');
  assert.equal(
    STUDIO_CATEGORIES.reduce((sum, item) => sum + item.count, 0),
    1_100_000,
    'Jumlah modul per kategori harus berjumlah 1.100.000',
  );
  assert.deepEqual(validateStudioCatalog(), [], 'Validasi katalog harus bersih');

  const halaman = queryStudioModules({ offset: 0, limit: 24 });
  assert.equal(halaman.total, 1_100_000, 'Pencarian kosong harus menemukan 1.100.000 modul');
  assert.equal(halaman.items.length, 24, 'Halaman pertama harus berisi 24 modul');
  assert.equal(halaman.items[0].number, 1, 'Modul pertama harus bernomor 1');
  assert.equal(halaman.items[0].id, STUDIO_MODULES[0].id, 'Indeks malas harus sama dengan halaman pertama');

  const terakhir = queryStudioModules({ offset: 1_099_999, limit: 1 });
  assert.equal(terakhir.items.length, 1, 'Modul terakhir harus bisa diambil');
  assert.equal(terakhir.items[0].number, 1_100_000, 'Modul terakhir harus bernomor 1.100.000');
  assert.equal(studioModule(terakhir.items[0].id)?.number, 1_100_000, 'ID modul terakhir harus bisa dibaca ulang');

  const cari = queryStudioModules({ query: 'surat desa', categoryId: 'pemerintahan', engine: 'surat', offset: 0, limit: 10 });
  assert.ok(cari.total > 0, 'Pencarian "surat desa" harus menemukan modul');
  assert.ok(cari.items.every((item) => item.engine === 'surat' && item.categoryId === 'pemerintahan'), 'Hasil pencarian harus cocok filter');

  const vibe = queryStudioModules({ query: 'vibecoding', offset: 0, limit: 3 });
  assert.ok(vibe.total > 0, 'Pencarian "vibecoding" tanpa spasi harus menemukan modul Vibe Coding');
  assert.equal(vibe.total, queryStudioModules({ query: 'vibe coding', offset: 0, limit: 3 }).total, 'Pencarian "vibe coding" dan "vibecoding" harus memberi jumlah yang sama');

  const idPertama = halaman.items[0].id;
  const idLama = idPertama.split('-').slice(0, 3).join('-');
  const lama = studioModule(idLama);
  assert.ok(lama, 'ID lama tanpa akhiran macam harus tetap bisa dibuka');
  assert.equal(lama.number, 1, 'ID lama harus menunjuk modul pertama');
  assert.notEqual(halaman.items[1].id, idPertama, 'Setiap modul harus punya ID unik');
  assert.notEqual(halaman.items[1].title, halaman.items[0].title, 'Setiap modul harus punya judul unik');
});

test('Array malas katalog: indeks, slice, dan batas pembuatan objek', () => {
  assert.equal(STUDIO_MODULES.length, 1_100_000);
  assert.equal(STUDIO_MODULES[0]?.number, 1, 'Indeks 0 harus modul pertama');
  assert.equal(STUDIO_MODULES[1_099_999]?.number, 1_100_000, 'Indeks terakhir harus modul ke-1.100.000');
  assert.equal(STUDIO_MODULES[1_100_000], undefined, 'Indeks di luar rentang harus kosong');
  assert.equal(STUDIO_MODULES[-1], undefined, 'Indeks negatif harus kosong');
  assert.equal(STUDIO_MODULES['3']?.id, STUDIO_MODULES[3]?.id, 'Indeks bertipe string harus sama dengan indeks angka');

  const tiga = STUDIO_MODULES.slice(0, 3);
  assert.equal(tiga.length, 3, "slice harus mengembalikan jumlah yang diminta");
  assert.deepEqual(tiga.map((item) => item.number), [1, 2, 3], 'Isi slice harus berurutan dari indeks 0');
  assert.equal(STUDIO_MODULES.slice(-1)[0]?.number, 1_100_000, 'slice dari belakang harus mengambil modul terakhir');
  assert.equal(STUDIO_MODULES.slice(3, 1).length, 0, 'slice dengan akhir di awal harus kosong');
  assert.equal(STUDIO_MODULES.slice(0, 0).length, 0, 'slice kosong harus kosong');

  assert.equal(STUDIO_MODULES.map((item) => item.id).length, 1000, 'map harus dibatasi agar tidak merakit 1.100.000 objek');
  assert.equal(STUDIO_MODULES.map((item) => item.id, 24).length, 24, 'map harus bisa dibatasi');
  assert.equal(STUDIO_MODULES.filter((item) => item.domainId === 'desa').length, 1000, 'filter harus dibatasi ke 1000');
  assert.equal(STUDIO_MODULES.filter((item) => item.domainId === 'desa', 100000).length, 11000, 'filter harus bisa diperbesar bila diperlukan');
  assert.equal(STUDIO_MODULES.filter((item) => item.domainId === 'desa', 100000)[0].number, 1, 'hasil filter harus berurutan dari modul pertama');
  assert.equal(STUDIO_MODULES.filter((item) => item.domainId === 'desa', 100000).at(-1)?.number, 11000, 'hasil filter harus berakhir di modul ke-11000');
  assert.equal(STUDIO_MODULES.slice(0, 24).length, 24, 'slice harus mengembalikan 24 modul');
  assert.equal(STUDIO_MODULES.slice(0, 24)[0].number, 1, 'slice harus mulai dari modul pertama');
  assert.equal(STUDIO_MODULES.slice(1_099_976).length, 24, 'slice dari indeks hampir akhir harus benar');
});

test('filterStudioModules hasilnya sama dengan queryStudioModules dan bisa dibatasi', () => {
  const semua = filterStudioModules('surat desa');
  const halaman = queryStudioModules({ query: 'surat desa', offset: 0, limit: 24 });
  assert.deepEqual(semua.slice(0, 24).map((item) => item.id), halaman.items.map((item) => item.id), 'filterStudioModules harus memakai urutan yang sama');
  assert.ok(semua.length > 0, 'Pencarian harus menemukan modul');

  const dibatasi = filterStudioModules('surat desa', '', '', '', [], 24);
  assert.equal(dibatasi.length, 24, 'batas harus mengurangi jumlah hasil');
  assert.deepEqual(dibatasi.map((item) => item.id), semua.slice(0, 24).map((item) => item.id), 'Hasil yang dibatasi harus sama dengan awal daftar');
  assert.equal(filterStudioModules('kata-tidak-ada-12345').length, 0, 'Pencarian yang tidak ada harus kosong');
});

test('Dramina AI aktif kembali dan wiring-nya konsisten', () => {
  assert.ok(
    existsSync(path.join(ROOT, 'src', 'components', 'DraminaStudio.tsx')),
    'Komponen DraminaStudio harus ada kembali',
  );
  assert.ok(TAB_SEQUENCE.includes('dramina'), "Tab 'dramina' harus ada di TAB_SEQUENCE");
  assert.equal(TAB_LABEL.dramina, 'Studio Dramina AI', 'Label tab dramina harus Studio Dramina AI');
  assert.ok(SIDEBAR_IDS.includes('dramina'), "Tab 'dramina' harus ada di NAV Sidebar");
  assert.equal(folderOfTab('dramina'), 'video', "Tab 'dramina' harus ada di folder Video");
  assert.equal(petaHalaman().get('dramina'), 'DraminaStudio', "Tab 'dramina' harus merender DraminaStudio");
  assert.match(pageSrc, /<DraminaStudio\b/, 'page.tsx harus merender <DraminaStudio>');
  assert.ok(!/dramina/i.test(historySrc), 'use-tab-history tidak boleh mengalihkan tab dramina lagi');
  assert.doesNotMatch(read('src/components/FilmStudio.tsx'), /Dramina sudah digabung/i, 'Catatan penggabungan Dramina di Studio Film harus dihapus');
  assert.doesNotMatch(read('src/components/VoiceStudio.tsx'), /Dramina sudah digabung/i, 'Catatan penggabungan Dramina di Studio Suara harus dihapus');
});

test('Setiap studio memasang panel Lampiran, Pakai lampiran, dan bilah preset sesuai harapan', () => {
  const peta = petaHalaman();

  for (const tab of STUDIO_FOLDERS.flatMap((folder) => folder.tabs)) {
    assert.ok(peta.has(tab), `Tab studio '${tab}' tidak dipetakan ke komponen mana pun di page.tsx`);
  }

  for (const tab of DOCK_LANGSUNG) {
    assert.ok(TAB_SEQUENCE.includes(tab), `Ekspektasi panel Lampiran memuat tab tak dikenal '${tab}'`);
    const komponen = peta.get(tab);
    assert.ok(komponen, `Tab '${tab}' tidak punya komponen di page.tsx`);
    assert.match(
      sumberKomponen(komponen),
      /<WorkspaceAttachmentDock\b/,
      `Tab '${tab}' (${komponen}) wajib memasang <WorkspaceAttachmentDock>`,
    );
  }
  for (const tab of [...TOOL_IDS, ...FILE_TYPE_IDS]) {
    const komponen = peta.get(tab);
    assert.match(
      sumberKomponen(komponen),
      /<WorkspaceAttachmentDock\b/,
      `Tab '${tab}' (${komponen}) wajib memasang <WorkspaceAttachmentDock>`,
    );
  }

  for (const tab of [...PAKAI_LANGSUNG, ...TOOL_IDS]) {
    assert.ok(TAB_SEQUENCE.includes(tab), `Ekspektasi tombol Pakai lampiran memuat tab tak dikenal '${tab}'`);
    const komponen = peta.get(tab);
    assert.ok(komponen, `Tab '${tab}' tidak punya komponen di page.tsx`);
    assert.match(
      sumberKomponen(komponen),
      /<AttachmentUseButton\b|Pakai lampiran/,
      `Tab '${tab}' (${komponen}) wajib punya tombol Pakai lampiran`,
    );
  }

  const terpasangPreset = [];
  for (const [tab, komponen] of peta) {
    const src = sumberKomponen(komponen);
    const adaDock = /<WorkspaceAttachmentDock\b/.test(src);
    const adaPakai = /<AttachmentUseButton\b|Pakai lampiran/.test(src);
    const adaPreset = /<StudioPresetBar\b/.test(src);
    if (adaPakai) {
      assert.ok(adaDock, `Tab '${tab}' (${komponen}) memakai lampiran tanpa memasang <WorkspaceAttachmentDock>`);
    }
    if (adaPreset) {
      assert.ok(adaDock && adaPakai, `Tab '${tab}' (${komponen}) memasang <StudioPresetBar> tanpa panel Lampiran dan tombol Pakai lampiran`);
      terpasangPreset.push(tab);
      const cocok = src.match(/<StudioPresetBar\b[\s\S]{0,240}?studio="([a-z0-9]+)"/);
      assert.ok(cocok, `Tab '${tab}' (${komponen}) harus menulis studio="..." pada <StudioPresetBar>`);
      assert.equal(cocok[1], tab, `StudioPresetBar di ${komponen} harus memakai studio="${tab}", bukan "${cocok[1]}"`);
    }
  }
  assert.deepEqual(
    terpasangPreset.sort(),
    [...HARAP_PRESET].sort(),
    `Bilah preset harus terpasang persis di tab: ${HARAP_PRESET.join(', ')}`,
  );

  assert.match(read('src/components/AttachmentUseButton.tsx'), /export function isiLampiran/, 'Helper isiLampiran harus tersedia');
  assert.match(read('src/components/StudioPresetBar.tsx'), /export default function StudioPresetBar/, 'Komponen StudioPresetBar harus tersedia');
  assert.match(
    read('src/components/WorkspaceAttachments.tsx'),
    /export function WorkspaceAttachmentDock/,
    'Komponen WorkspaceAttachmentDock harus tersedia',
  );
});

/** Komponen berpanel Lampiran yang tidak mengisi kolom teks dari lampiran (studio berkas, gambar, audio, video). */
const DOCK_TANPA_ISI_TEKS = [
  'AdsStudio',
  'AppStudio',
  'ArtifactsPanel',
  'CoderAgent',
  'DataStudio',
  'DesignStudio',
  'DocForge',
  'FileStudio',
  'FileTypeStudio',
  'FilmStudio',
  'HealthStudio',
  'ImageStudio',
  'LetterStudio',
  'MusicLab',
  'PdfStudio',
  'PhotoStudio',
  'PromptVideoStudio',
  'ReasonLab',
  'SearchPanel',
  'SlideStudio',
  'VideoStudio',
  'VoiceStudio',
];

function isiPakaiLampiran(src) {
  return src.match(/const pakaiLampiran = \(\) => \{([\s\S]*?)\n  \};/)?.[1];
}

test('Setiap studio berpanel Lampiran memakai tombol Pakai lampiran bersama', () => {
  const dock = readdirSync(path.join(ROOT, 'src', 'components'))
    .filter((f) => f.endsWith('.tsx') && f !== 'WorkspaceAttachments.tsx')
    .map((f) => ({ nama: f.replace(/\.tsx$/, ''), src: read(`src/components/${f}`) }))
    .filter(({ src }) => /<WorkspaceAttachmentDock\b/.test(src));
  const namaDock = new Set(dock.map((k) => k.nama));

  for (const nama of DOCK_TANPA_ISI_TEKS) {
    assert.ok(namaDock.has(nama), `Daftar pengecualian memuat komponen tanpa panel Lampiran: ${nama}`);
  }
  for (const { nama, src } of dock) {
    if (DOCK_TANPA_ISI_TEKS.includes(nama)) continue;
    const tombol = src.match(/<AttachmentUseButton\b[\s\S]*?\/>/);
    assert.ok(tombol, `${nama} punya panel Lampiran tetapi tidak memakai <AttachmentUseButton> (tambahkan tombol atau daftarkan pengecualian)`);
    // Wajib memakai tombol bersama dan menghubungkan onUse ke penangan lampiran.
    assert.match(
      tombol[0],
      /onUse=\{[^}]+\}/,
      `${nama} harus meneruskan onUse ke <AttachmentUseButton>`,
    );
  }
});

test('NoteStudio menambahkan teks lampiran ke catatan dengan <AttachmentUseButton>', () => {
  const src = read('src/components/NoteStudio.tsx');
  assert.match(src, /<AttachmentUseButton\b[\s\S]*?\/>/, 'NoteStudio harus memakai <AttachmentUseButton> bersama');
  const isi = isiPakaiLampiran(src);
  assert.ok(isi, 'Fungsi pakaiLampiran harus ditemukan di NoteStudio');
  assert.match(isi, /ubah\(\{ content: `\$\{aktif\.content\}\$\{teks\}` \}\)/, 'Teks lampiran harus disambatkan ke isi catatan');
});
