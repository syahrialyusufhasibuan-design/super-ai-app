/** Karyawan AI buatan pengguna — disimpan di localStorage per profil. */

export const CUSTOM_ROLES_STORE_KEY = 'superai.karyawan.custom.v1';

/** Prefiks ID peran buatan pengguna. */
export const CUSTOM_ROLE_PREFIX = 'custom-';

const K_PROFILES = 'superai.profiles.v1';
const K_ACTIVE = 'superai.active-profile.v1';
const DEFAULT_PROFILE_ID = 'utama';
const CADENCES = ['harian', 'mingguan', 'manual'];
const CATEGORIES = ['umum', 'bisnis', 'teknis', 'kreatif', 'profesional', 'hayati'];

function penyimpanan() {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function activeProfileId() {
  const store = penyimpanan();
  if (!store) return DEFAULT_PROFILE_ID;
  try {
    const id = store.getItem(K_ACTIVE) || DEFAULT_PROFILE_ID;
    const raw = store.getItem(K_PROFILES);
    const list = raw ? JSON.parse(raw) : null;
    if (Array.isArray(list) && !list.some((p) => p && p.id === id)) return DEFAULT_PROFILE_ID;
    return id;
  } catch {
    return DEFAULT_PROFILE_ID;
  }
}

function workspaceKey(base, profileId = activeProfileId()) {
  return profileId === DEFAULT_PROFILE_ID ? base : `${base}@${profileId}`;
}

const teksBersih = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

function daftarTeks(value, maxItem = 20) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const out = [];
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const teks = item.trim().slice(0, 300);
    if (!teks || seen.has(teks.toLowerCase())) continue;
    seen.add(teks.toLowerCase());
    out.push(teks);
    if (out.length >= maxItem) break;
  }
  return out;
}

/** Ratakan definisi rutinitas dari input pengguna (baris teks atau dokumen) jadi EmployeeRoutine yang valid. */
export function normalizeRoutines(input) {
  const list = Array.isArray(input) ? input : typeof input === 'string' ? input.split('\n') : [];
  const out = [];
  const seen = new Set();
  for (const item of list) {
    let doc = null;
    if (typeof item === 'string') {
      const teks = item.trim();
      if (!teks) continue;
      doc = { title: teks.slice(0, 60) };
    } else if (item && typeof item === 'object') {
      doc = item;
    }
    if (!doc) continue;
    let id = typeof doc.id === 'string' && doc.id.trim() ? doc.id.trim() : `rutin-${out.length}-${Date.now()}`;
    if (!id.startsWith(CUSTOM_ROLE_PREFIX)) id = CUSTOM_ROLE_PREFIX + id;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(normalizeOneRoutine(id, doc));
  }
  return out;
}

/** Ratakan satu entry rutinitas mentah menjadi bentuk EmployeeRoutine. */
function normalizeOneRoutine(id, doc) {
  const title = teksBersih(doc.title ?? doc.label, 60) || 'Rutinitas';
  const description = teksBersih(doc.description, 200) || `Rutinitas "${title}" untuk peran ini.`;
  const cadence = CADENCES.includes(String(doc.cadence || '').toLowerCase()) ? String(doc.cadence).toLowerCase() : 'harian';
  const steps = Array.isArray(doc.steps) ? doc.steps.map((s) => normalizeStep(s)).filter(Boolean) : [];
  const langkahTeks = steps.length ? `\nLangkah studio: ${steps.map((s) => s.label).join(' → ')}.` : '';
  const prompt =
    teksBersih(doc.prompt, 2000) ||
    `Lanjutkan rutinitas "${title}" sesuai deskripsi:\n${description}${langkahTeks}\nTampilkan hasil dan tunggu konfirmasi pengguna sebelum lanjut ke langkah berikutnya.`;
  return { id, title, description, cadence, prompt, steps };
}

/** Normalisasi satu langkah studio dalam rutinitas. */
function normalizeStep(step) {
  if (!step || typeof step !== 'object') return null;
  const tab = typeof step.tab === 'string' && /^[a-z0-9]+$/i.test(step.tab.trim()) ? step.tab.trim() : 'karyawan';
  const label = teksBersih(step.label, 60) || tab;
  return { tab, label };
}

/** Muat semua peran buatan pengguna dari localStorage. */
export function loadCustomRoles(profileId) {
  const store = penyimpanan();
  if (!store) return [];
  try {
    const raw = store.getItem(workspaceKey(CUSTOM_ROLES_STORE_KEY, profileId));
    if (!raw) return [];
    const data = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    const result = [];
    const seen = new Set();
    for (let i = 0; i < data.length; i++) {
      const r = data[i];
      if (!r || typeof r !== 'object') continue;
      const name = teksBersih(r.name, 100);
      const title = teksBersih(r.title, 100);
      if (!name || !title || typeof r.job !== 'string') continue;
      let id = typeof r.id === 'string' && r.id.startsWith(CUSTOM_ROLE_PREFIX) ? r.id : `${CUSTOM_ROLE_PREFIX}${Date.now()}-${i}`;
      while (seen.has(id)) id += `-${i}`;
      seen.add(id);
      const category = CATEGORIES.includes(String(r.category)) ? String(r.category) : 'umum';
      const studios = Array.isArray(r.studios)
        ? r.studios
            .filter((s) => s && typeof s === 'object' && typeof s.tab === 'string' && s.tab.trim())
            .map((s) => ({ tab: s.tab.trim(), label: teksBersih(s.label, 60) || s.tab.trim() }))
        : [];
      const memoryFields = [];
      const seenFields = new Set();
      if (Array.isArray(r.memoryFields)) {
        for (const f of r.memoryFields) {
          if (!f || typeof f !== 'object') continue;
          const key = teksBersih(f.key, 40).toLowerCase().replace(/[^a-z0-9_]+/g, '_') || 'field';
          if (seenFields.has(key)) continue;
          seenFields.add(key);
          memoryFields.push({ key, label: teksBersih(f.label, 80) || key, example: teksBersih(f.example, 120) });
        }
      }
      result.push({
        id,
        name,
        title,
        category,
        job: teksBersih(r.job, 500),
        keywords: daftarTeks(r.keywords, 30),
        deliverables: daftarTeks(r.deliverables, 20),
        askWhen: daftarTeks(r.askWhen, 20),
        dont: daftarTeks(r.dont, 20),
        studios,
        services: Array.isArray(r.services) ? r.services.filter((x) => typeof x === 'string') : [],
        memoryFields,
        starterTasks: daftarTeks(r.starterTasks, 20),
        routines: normalizeRoutines(r.routines),
      });
    }
    return result;
  } catch {
    return [];
  }
}

/** Simpan daftar peran buatan pengguna ke localStorage. */
export function saveCustomRoles(roles, profileId) {
  const store = penyimpanan();
  if (!store) return false;
  try {
    store.setItem(workspaceKey(CUSTOM_ROLES_STORE_KEY, profileId), JSON.stringify(Array.isArray(roles) ? roles : []));
    return true;
  } catch {
    return false;
  }
}

/** Tambah satu peran buatan pengguna. */
export function addCustomRole(role, profileId) {
  const existing = loadCustomRoles(profileId);
  let id = `${CUSTOM_ROLE_PREFIX}${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  while (existing.some((r) => r.id === id)) id += Math.random().toString(36).slice(2, 3);
  const job = teksBersih(role?.job, 500);
  const deliverables = daftarTeks(role?.deliverables, 20);
  const askWhen = daftarTeks(role?.askWhen, 20);
  const dont = daftarTeks(role?.dont, 20);
  const newRole = {
    id,
    name: teksBersih(role?.name, 100),
    title: teksBersih(role?.title, 100),
    category: CATEGORIES.includes(String(role?.category)) ? String(role.category) : 'umum',
    job,
    keywords: daftarTeks(role?.keywords, 30),
    deliverables: deliverables.length ? deliverables : job ? [job] : [],
    askWhen: askWhen.length ? askWhen : ['Tujuan atau data bisnis belum jelas.', 'Tindakan berisiko atau mengirim keluar perlu persetujuan.'],
    dont: dont.length ? dont : ['Jangan mengarang data atau angka.', 'Jangan mengirim, menghapus, atau mempublikasikan tanpa persetujuan.'],
    studios: Array.isArray(role?.studios)
      ? role.studios
          .filter((s) => s && typeof s === 'object' && typeof s.tab === 'string' && s.tab.trim())
          .map((s) => ({ tab: s.tab.trim(), label: teksBersih(s.label, 60) || s.tab.trim() }))
      : [],
    services: Array.isArray(role?.services) ? role.services.filter((x) => typeof x === 'string') : [],
    memoryFields: Array.isArray(role?.memoryFields)
      ? role.memoryFields
          .filter((f) => f && typeof f === 'object')
          .map((f) => {
            const label = teksBersih(f.label, 80) || 'Field';
            const key = teksBersih(f.key, 40).toLowerCase().replace(/[^a-z0-9_]+/g, '_') || 'field';
            return { key, label, example: teksBersih(f.example, 120) };
          })
      : [],
    starterTasks: daftarTeks(role?.starterTasks, 20),
    routines: normalizeRoutines(role?.routines),
  };
  existing.push(newRole);
  saveCustomRoles(existing, profileId);
  return newRole;
}

/** Perbarui rutinitas sebuah peran buatan pengguna tanpa menulis ulang semua peran. */
export function upsertCustomRoleRoutines(id, newRoutines, profileId) {
  if (!id || !id.startsWith(CUSTOM_ROLE_PREFIX)) return false;
  const existing = loadCustomRoles(profileId);
  const role = existing.find((r) => r.id === id);
  if (!role) return false;
  role.routines = normalizeRoutines(newRoutines);
  saveCustomRoles(existing, profileId);
  return true;
}

export function isCustomRoleId(value) {
  if (typeof value !== 'string') return false;
  return value.startsWith(CUSTOM_ROLE_PREFIX);
}

export function isNotCustom(value) {
  if (typeof value !== 'string') return true;
  return !value.startsWith(CUSTOM_ROLE_PREFIX);
}

export function isOnlyCustom(value) {
  if (typeof value !== 'string') return false;
  return value.startsWith(CUSTOM_ROLE_PREFIX);
}

/** Perbarui sebagian atau seluruh field peran buatan pengguna. */
export function updateCustomRole(id, patch, profileId) {
  if (!id || !id.startsWith(CUSTOM_ROLE_PREFIX)) return false;
  const existing = loadCustomRoles(profileId);
  const role = existing.find((r) => r.id === id);
  if (!role) return false;
  const p = patch && typeof patch === 'object' ? patch : {};
  if (p.name !== undefined) {
    const v = teksBersih(p.name, 100);
    if (v) role.name = v;
  }
  if (p.title !== undefined) {
    const v = teksBersih(p.title, 100);
    if (v) role.title = v;
  }
  if (p.category !== undefined && CATEGORIES.includes(String(p.category))) role.category = String(p.category);
  if (p.job !== undefined) role.job = teksBersih(p.job, 500);
  if (p.keywords !== undefined) {
    const arr = Array.isArray(p.keywords) ? p.keywords : (typeof p.keywords === 'string' ? p.keywords.split(',') : []);
    role.keywords = daftarTeks(arr, 30);
  }
  if (p.deliverables !== undefined) {
    const arr = Array.isArray(p.deliverables) ? p.deliverables : (typeof p.deliverables === 'string' ? p.deliverables.split('\n') : []);
    const out = daftarTeks(arr, 20);
    role.deliverables = out.length ? out : (role.job ? [role.job] : role.deliverables);
  }
  if (p.askWhen !== undefined) {
    const arr = Array.isArray(p.askWhen) ? p.askWhen : (typeof p.askWhen === 'string' ? p.askWhen.split('\n') : []);
    const out = daftarTeks(arr, 20);
    if (out.length) role.askWhen = out;
  }
  if (p.dont !== undefined) {
    const arr = Array.isArray(p.dont) ? p.dont : (typeof p.dont === 'string' ? p.dont.split('\n') : []);
    const out = daftarTeks(arr, 20);
    if (out.length) role.dont = out;
  }
  if (p.studios !== undefined && Array.isArray(p.studios)) {
    role.studios = p.studios
      .filter((s) => s && typeof s === 'object' && typeof s.tab === 'string' && s.tab.trim())
      .map((s) => ({ tab: s.tab.trim(), label: teksBersih(s.label, 60) || s.tab.trim() }));
  }
  if (p.services !== undefined && Array.isArray(p.services)) {
    role.services = p.services.filter((x) => typeof x === 'string');
  }
  if (p.memoryFields !== undefined) {
    if (Array.isArray(p.memoryFields)) {
      const out = [];
      const seen = new Set();
      for (const f of p.memoryFields) {
        if (!f || typeof f !== 'object') continue;
        const key = teksBersih(f.key, 40).toLowerCase().replace(/[^a-z0-9_]+/g, '_') || 'field';
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ key, label: teksBersih(f.label, 80) || key, example: teksBersih(f.example, 120) });
      }
      role.memoryFields = out;
    } else if (typeof p.memoryFields === 'string') {
      const out = [];
      const seen = new Set();
      for (const line of p.memoryFields.split('\n').map((l) => l.trim()).filter(Boolean)) {
        const parts = line.split(':');
        const label = parts[0]?.trim() || 'Field';
        const key = label.toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]+/g, '_') || 'field';
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ key, label, example: parts.slice(1).join(':').trim() });
      }
      role.memoryFields = out;
    }
  }
  if (p.starterTasks !== undefined) {
    const arr = Array.isArray(p.starterTasks) ? p.starterTasks : (typeof p.starterTasks === 'string' ? p.starterTasks.split('\n') : []);
    role.starterTasks = daftarTeks(arr, 20);
  }
  if (p.routines !== undefined) {
    role.routines = normalizeRoutines(p.routines);
  }
  saveCustomRoles(existing, profileId);
  return role;
}

/**
 * Hapus satu peran buatan pengguna dari penyimpanan.
 * Hanya permintaan yang memiliki id dengan prefiks custom- yang bisa diproses.
 */
export function removeCustomRole(id, profileId) {
  if (!id || !id.startsWith(CUSTOM_ROLE_PREFIX)) return false;
  const existing = loadCustomRoles(profileId);
  const index = existing.findIndex((r) => r.id === id);
  if (index < 0) return false;
  existing.splice(index, 1);
  saveCustomRoles(existing, profileId);
  return true;
}
