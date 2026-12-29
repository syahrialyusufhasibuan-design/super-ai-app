// Uji Karyawan AI: peran kustom per profil, rutinitas, memori, peran aktif, dan saran peran.
// Jalankan: node --test tests/karyawan.test.mjs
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

class StorageMock {
  constructor() {
    this.map = new Map();
  }
  get length() {
    return this.map.size;
  }
  key(i) {
    return [...this.map.keys()][i] ?? null;
  }
  getItem(k) {
    return this.map.has(k) ? this.map.get(k) : null;
  }
  setItem(k, v) {
    this.map.set(String(k), String(v));
  }
  removeItem(k) {
    this.map.delete(k);
  }
  clear() {
    this.map.clear();
  }
}

globalThis.window = globalThis;
globalThis.localStorage = new StorageMock();

const customRoles = await import('../src/lib/custom-roles.mjs');
const employees = await import('../src/lib/employees.ts');

function resetStorage() {
  globalThis.localStorage.clear();
  globalThis.localStorage.setItem('superai.active-profile.v1', 'utama');
  globalThis.localStorage.setItem(
    'superai.profiles.v1',
    JSON.stringify([
      { id: 'utama', name: 'Utama', createdAt: 1, updatedAt: 1 },
      { id: 'p2', name: 'Profil Dua', createdAt: 1, updatedAt: 1 },
    ]),
  );
}

test.beforeEach(resetStorage);

test('peran kustom tersimpan per profil dan rutinitas dari baris teks menjadi rutinitas harian', () => {
  const role = customRoles.addCustomRole(
    {
      name: 'Asisten Pajak',
      title: 'Pajak & Laporan',
      category: 'bisnis',
      job: 'Menyiapkan laporan pajak bulanan.',
      keywords: ['pajak', 'laporan pajak'],
      deliverables: ['Laporan pajak bulanan'],
      studios: [{ tab: 'doc', label: 'DocForge' }],
      memoryFields: [{ key: 'npwp', label: 'NPWP', example: '00.000.000.0-000.000' }],
      starterTasks: ['Siapkan laporan pajak bulan ini'],
      routines: ['Rekap pajak harian', 'Laporan pajak mingguan'],
    },
    'utama',
  );

  assert.match(role.id, /^custom-/);
  assert.equal(role.routines.length, 2);
  assert.equal(role.routines[0].title, 'Rekap pajak harian');
  assert.equal(role.routines[0].cadence, 'harian');
  assert.ok(role.askWhen.length > 0 && role.dont.length > 0, 'aturan aman bawaan terisi');

  const utama = customRoles.loadCustomRoles('utama');
  assert.equal(utama.length, 1);
  assert.equal(utama[0].title, 'Pajak & Laporan');
  assert.equal(utama[0].routines[0].title, 'Rekap pajak harian');

  // Profil lain tidak melihat peran ini.
  assert.equal(customRoles.loadCustomRoles('p2').length, 0);
  // Tanpa profileId: pakai profil aktif (utama).
  assert.equal(customRoles.loadCustomRoles().length, 1);
  assert.ok(globalThis.localStorage.getItem('superai.karyawan.custom.v1'));

  const role2 = customRoles.addCustomRole(
    { name: 'Admin Dua', title: 'Admin Dua', job: 'Tugas dua.' },
    'p2',
  );
  assert.equal(customRoles.loadCustomRoles('p2').length, 1);
  assert.equal(customRoles.loadCustomRoles('p2')[0].id, role2.id);
  assert.ok(globalThis.localStorage.getItem(`superai.karyawan.custom.v1@p2`));
});

test('rutinitas berbentuk dokumen dinormalkan dengan cadence dan langkah studio yang benar', () => {
  const list = customRoles.normalizeRoutines([
    {
      id: 'cek-harian',
      title: 'Cek stok',
      description: 'Periksa stok gudang.',
      cadence: 'mingguan',
      steps: [{ tab: 'doc', label: 'Laporan stok' }, { tab: 'data', label: 'Tabel data' }],
    },
    { title: 'Rutin tanpa cadence', cadence: 'tidak-dikenal' },
    '',
    'Baris teks rutin',
  ]);
  assert.equal(list.length, 3);
  assert.equal(list[0].id, 'custom-cek-harian');
  assert.equal(list[0].cadence, 'mingguan');
  assert.deepEqual(list[0].steps, [
    { tab: 'doc', label: 'Laporan stok' },
    { tab: 'data', label: 'Tabel data' },
  ]);
  assert.equal(list[1].cadence, 'harian');
  assert.equal(list[2].title, 'Baris teks rutin');
  assert.equal(list[2].cadence, 'harian');
});

test('peran kustom aktif, memori, dan prompt karyawan bertahan setelah dimuat ulang', () => {
  const role = customRoles.addCustomRole(
    {
      name: 'Asisten Pajak',
      title: 'Pajak & Laporan',
      category: 'bisnis',
      job: 'Menyiapkan laporan pajak bulanan.',
      keywords: ['pajak'],
      memoryFields: [
        { key: 'npwp', label: 'NPWP', example: '00.000' },
        { key: 'periode', label: 'Periode', example: 'Januari 2026' },
      ],
    },
    'utama',
  );

  employees.saveEmployeeState(
    {
      version: 1,
      activeId: role.id,
      memory: { [role.id]: { npwp: '12.345.678.9-000.000', periode: 'Desember 2026' } },
      routines: {},
      taskLog: [],
    },
    'utama',
  );

  const state = employees.loadEmployeeState('utama');
  assert.equal(state.activeId, role.id, 'peran kustom tetap aktif setelah muat ulang');
  assert.deepEqual(state.memory[role.id], {
    npwp: '12.345.678.9-000.000',
    periode: 'Desember 2026',
  });

  const prompt = employees.activeEmployeePrompt('utama');
  assert.ok(prompt.includes('Pajak & Laporan'), 'prompt memakai peran kustom, bukan peran cadangan');
  assert.ok(prompt.includes('12.345.678.9-000.000'), 'prompt memuat memori peran kustom');

  // Memori peran yang sudah dihapus dari daftar kustom tidak ikut terbaca.
  globalThis.localStorage.removeItem(`superai.karyawan.custom.v1`);
  const tanpaPeran = employees.loadEmployeeState('utama');
  assert.equal(tanpaPeran.activeId, undefined);
});

test('saran peran kustom memakai kata kunci tugas dan tidak menang untuk tugas lain', () => {
  const role = customRoles.addCustomRole(
    {
      name: 'Asisten Pajak',
      title: 'Pajak & Laporan',
      job: 'Menyiapkan laporan pajak.',
      keywords: ['xyz', 'laporan xyz'],
    },
    'utama',
  );

  const cocok = employees.suggestRoleId('Tolong siapkan laporan xyz bulanan untuk kantor', 'utama');
  assert.equal(cocok.roleId, role.id);
  assert.ok(cocok.matched.includes('xyz'));

  const tidakCocok = employees.suggestRoleId('Buat naskah video pendek tentang kopi', 'utama');
  assert.notEqual(tidakCocok.roleId, role.id, 'peran kustom tidak boleh dipilih tanpa kata kunci yang cocok');
});

test('hapus peran kustom mengembalikan daftar bawaan dan fallback peran aman', () => {
  const role = customRoles.addCustomRole(
    { name: 'Sementara', title: 'Sementara', job: 'Tugas sementara.', keywords: ['sementara'] },
    'utama',
  );
  assert.equal(customRoles.removeCustomRole(role.id, 'utama'), true);
  assert.equal(customRoles.loadCustomRoles('utama').length, 0);
  assert.notEqual(employees.roleById(role.id, 'utama').id, role.id);
  assert.equal(customRoles.removeCustomRole('bukan-custom', 'utama'), false);
});

test('edit peran kustom memperbarui nama, judul, tugas, studio, memori, dan rutinitas', () => {
  const role = customRoles.addCustomRole(
    {
      name: 'Asisten Pajak',
      title: 'Pajak & Laporan',
      category: 'bisnis',
      job: 'Menyiapkan laporan pajak bulanan.',
      keywords: ['pajak'],
      studios: [{ tab: 'doc', label: 'DocForge' }],
      memoryFields: [{ key: 'npwp', label: 'NPWP', example: '00.000' }],
      routines: ['Rekap pajak harian'],
    },
    'utama',
  );

  const updated = customRoles.updateCustomRole(
    role.id,
    {
      name: 'Asisten Pajak V2',
      title: 'Pajak & Anggaran',
      job: 'Mengelola anggaran dan laporan pajak.',
      studios: [{ tab: 'data', label: 'DataStudio' }],
      memoryFields: [{ key: 'periode', label: 'Periode', example: 'Jan 2026' }],
      routines: ['Rekap anggaran mingguan'],
    },
    'utama',
  );

  assert.ok(updated, 'peran kustom berhasil diperbarui');
  assert.equal(updated.name, 'Asisten Pajak V2');
  assert.equal(updated.title, 'Pajak & Anggaran');
  assert.equal(updated.job, 'Mengelola anggaran dan laporan pajak.');
  assert.deepEqual(updated.studios, [{ tab: 'data', label: 'DataStudio' }]);
  assert.equal(updated.memoryFields.length, 1);
  assert.equal(updated.memoryFields[0].key, 'periode');
  assert.equal(updated.routines.length, 1);
  assert.equal(updated.routines[0].title, 'Rekap anggaran mingguan');

  // Perubahan tersimpan dan terbaca ulang.
  const reloaded = customRoles.loadCustomRoles('utama');
  assert.equal(reloaded.length, 1);
  assert.equal(reloaded[0].name, 'Asisten Pajak V2');
  assert.equal(reloaded[0].title, 'Pajak & Anggaran');
  assert.equal(reloaded[0].routines[0].title, 'Rekap anggaran mingguan');

  // Id bukan custom tidak bisa diedit.
  assert.equal(customRoles.updateCustomRole('admin', { name: 'X' }, 'utama'), false);
});
