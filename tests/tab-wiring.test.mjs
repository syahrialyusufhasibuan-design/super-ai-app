// Uji penjaga wiring tab untuk aplikasi utama (src/): NAV Sidebar, TAB_SEQUENCE,
// TAB_LABEL, folder studio, dan cabang render di page.tsx harus tetap sinkron.
// Jalankan: node --test tests/tab-wiring.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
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

const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');
const pageSrc = read('src/app/page.tsx');
const sidebarSrc = read('src/components/Sidebar.tsx');

/** Id dan label dari NAV Sidebar. */
const navBlock = sidebarSrc.match(/const NAV:[\s\S]*?\n\];/);
assert.ok(navBlock, 'Daftar NAV harus ditemukan di Sidebar.tsx');
const NAV_ITEMS = [...navBlock[0].matchAll(/\{\s*id:\s*'([a-z0-9]+)',\s*label:\s*'([^']+)'/g)].map((m) => ({
  id: m[1],
  label: m[2],
}));
const SIDEBAR_IDS = NAV_ITEMS.map((item) => item.id);

const FILE_TYPE_IDS = FILE_TYPE_STUDIOS.map((studio) => studio.id);
const toolBlock = read('src/components/ToolStudio.tsx').match(/export const TOOL_STUDIOS[\s\S]*?\n\];/);
assert.ok(toolBlock, 'Daftar TOOL_STUDIOS harus ditemukan di ToolStudio.tsx');
const TOOL_IDS = [...toolBlock[0].matchAll(/^\s*id:\s*'([a-z0-9]+)'/gm)].map((m) => m[1]);

/** Peta tab → komponen di page.tsx, termasuk studio berbasis daftar FileTypeStudio dan ToolStudio. */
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

const komponenDiimpor = new Set(
  [...pageSrc.matchAll(/(?:import\('@\/components\/|from '@\/components\/)([A-Za-z0-9_]+)'/g)].map((m) => m[1]),
);

test('NAV Sidebar, TAB_SEQUENCE, dan TAB_LABEL memakai daftar tab yang sama', () => {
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

  for (const { id, label } of NAV_ITEMS) {
    assert.ok(label.trim().length > 0, `Label NAV untuk tab '${id}' tidak boleh kosong`);
    assert.ok(TAB_LABEL[id]?.trim().length > 0, `TAB_LABEL['${id}'] harus berisi label`);
  }

  const topNav = sidebarSrc.match(/const TOP_NAV_IDS[^=]*=\s*\[([^\]]*)\]/);
  assert.ok(topNav, 'TOP_NAV_IDS harus ditemukan di Sidebar.tsx');
  for (const id of [...topNav[1].matchAll(/'([a-z0-9]+)'/g)].map((m) => m[1])) {
    assert.ok(SIDEBAR_IDS.includes(id), `TOP_NAV_IDS memuat tab '${id}' yang tidak ada di NAV`);
  }
});

test('Folder studio konsisten: satu folder utama per studio, tautan silang, dan isi ENGINES_BY_FOLDER', () => {
  const folderIds = STUDIO_FOLDERS.map((folder) => folder.id);
  assert.equal(new Set(folderIds).size, folderIds.length, 'Id folder tidak boleh duplikat');

  const pemilik = new Map();
  for (const folder of STUDIO_FOLDERS) {
    assert.ok(folder.tabs.length > 0, `Folder '${folder.id}' tidak boleh kosong`);
    for (const tab of folder.tabs) {
      assert.ok(TAB_SEQUENCE.includes(tab), `Tab '${tab}' di folder '${folder.id}' tidak ada di TAB_SEQUENCE`);
      assert.ok(SIDEBAR_IDS.includes(tab), `Tab '${tab}' di folder '${folder.id}' tidak ada di NAV Sidebar`);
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
    assert.ok(TAB_SEQUENCE.includes(tab), `Tab '${tab}' di STUDIO_SECONDARY_FOLDER tidak ada di TAB_SEQUENCE`);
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

test('page.tsx merender persis semua tab di router dengan komponen yang diimpor', () => {
  const peta = petaHalaman();
  assert.deepEqual(
    [...peta.keys()].sort(),
    [...TAB_SEQUENCE].sort(),
    'page.tsx harus merender persis semua tab di router (tidak kurang, tidak lebih)',
  );

  for (const ref of komponenDiimpor) {
    assert.ok(
      existsSync(path.join(ROOT, 'src', 'components', `${ref}.tsx`)) ||
        existsSync(path.join(ROOT, 'src', 'components', `${ref}.ts`)) ||
        existsSync(path.join(ROOT, 'src', 'components', ref, 'index.tsx')),
      `Komponen '${ref}' yang diimpor page.tsx tidak ditemukan`,
    );
  }
  for (const [tab, komponen] of peta) {
    assert.ok(komponenDiimpor.has(komponen), `Tab '${tab}' merender <${komponen}>, tetapi komponen itu tidak diimpor page.tsx`);
  }
});

test('Tab utama aplikasi terpasang di NAV, router, label, folder, dan cabang render page.tsx', () => {
  const peta = petaHalaman();
  const harapan = [
    { tab: 'manager', label: 'Studio AI Tool Manager', folder: null, komponen: 'AiToolManager' },
    { tab: 'creative', label: 'Studio Creative', folder: 'tulisan', komponen: 'CreativeStudio' },
    { tab: 'bangunapp', label: 'Bangun Aplikasi', folder: 'website', komponen: 'BangunAplikasiStudio' },
    { tab: 'chatai', label: 'Chat AI', folder: 'tulisan', komponen: 'ChatAiStudio' },
    { tab: 'admin', label: 'Panel Admin', folder: 'website', komponen: 'AdminPanel' },
    { tab: 'arsipcdocx', label: 'Studio cdocx', folder: 'dokumen', komponen: 'ArsipLampiranStudio' },
    { tab: 'arsipqoder', label: 'Studio Qoder', folder: 'dokumen', komponen: 'ArsipLampiranStudio' },
    { tab: 'arsipgameku', label: 'Studio Gameku Retro SNES', folder: 'dokumen', komponen: 'ArsipLampiranStudio' },
    { tab: 'arsiptekken', label: 'Studio Tekken 3 Recompiled', folder: 'dokumen', komponen: 'ArsipLampiranStudio' },
  ];

  for (const { tab, label, folder, komponen } of harapan) {
    assert.ok(TAB_SEQUENCE.includes(tab), `Tab '${tab}' harus ada di TAB_SEQUENCE`);
    assert.ok(SIDEBAR_IDS.includes(tab), `Tab '${tab}' harus ada di NAV Sidebar`);
    assert.equal(TAB_LABEL[tab], label, `TAB_LABEL['${tab}'] harus '${label}'`);
    if (folder) {
      assert.equal(folderOfTab(tab), folder, `Tab '${tab}' harus ada di folder '${folder}'`);
    }
    assert.equal(peta.get(tab), komponen, `Tab '${tab}' harus merender <${komponen}> di page.tsx`);
  }

  // Label NAV harus cocok dengan nama heading yang dipakai di UI untuk tab baru.
  const navLabel = (id) => NAV_ITEMS.find((item) => item.id === id)?.label;
  assert.equal(navLabel('creative'), 'Studio Creative');
  assert.equal(navLabel('bangunapp'), 'Bangun Aplikasi');
  assert.equal(navLabel('chatai'), 'Chat AI');
  assert.equal(navLabel('admin'), 'Panel Admin');
});
