// Uji konteks studio untuk side chat: draf surat, isian studio, batas panjang, dan tab tanpa konteks.
// Jalankan: node --test tests/side-chat.test.mjs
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

const sideChat = await import('../src/lib/side-chat.ts');
const contextLive = await import('../src/lib/studio-context.ts');
const letter = await import('../src/lib/letter-studio.ts');
const save = await import('../src/lib/studio-save.ts');
const noteLib = await import('../src/lib/note-studio.ts');
const slideLib = await import('../src/lib/slide-studio.ts');
const profiles = await import('../src/lib/profiles.ts');

function pakaiLocalStorage() {
  const store = new Map();
  const prev = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
  };
  return { pulihkan: () => { globalThis.localStorage = prev; } };
}

const PREFIX = 'Konteks studio aktif pengguna';
const BATAS_TOTAL = sideChat.BATAS_KONTEKS_SERVER;

test('studioContext kosong untuk tab tanpa konteks', () => {
  const ls = pakaiLocalStorage();
  try {
    for (const tab of ['', 'home', 'catalog', 'settings', 'health', 'artifacts']) {
      assert.equal(sideChat.studioContext(tab), '', `tab ${tab || '(kosong)'} harus tanpa konteks`);
    }
  } finally {
    ls.pulihkan();
  }
});

test('studioContext membaca draf surat yang sedang dikerjakan', () => {
  const ls = pakaiLocalStorage();
  try {
    const draft = {
      ...letter.defaultLetter(),
      namaInstansi: 'Dinas Uji',
      nomor: '007/UJI/2026',
      perihal: 'Uji Konteks',
      isi: 'Isi surat uji konteks.',
      kopAktif: true,
    };
    letter.saveLetter(draft);

    const ctx = sideChat.studioContext('surat');
    assert.ok(ctx.startsWith(PREFIX));
    assert.match(ctx, /Studio aktif: Studio Surat Menyurat/);
    assert.match(ctx, /Draf surat saat ini:/);
    assert.match(ctx, /Nama instansi: Dinas Uji/);
    assert.match(ctx, /Nomor surat: 007\/UJI\/2026/);
    assert.match(ctx, /Perihal: Uji Konteks/);
    assert.match(ctx, /Isi surat: Isi surat uji konteks\./);
    assert.match(ctx, /Kop surat: tampil/);
    assert.doesNotMatch(ctx, /Isian studio saat ini:/);
  } finally {
    ls.pulihkan();
  }
});

test('studioContext membaca isian dan hasil terakhir studio', () => {
  const ls = pakaiLocalStorage();
  try {
    save.saveStudioInputs('dakwah', { input: 'Topik uji', audience: 'remaja', duration: '' });
    save.saveStudioResult('dakwah', 'Naskah hasil uji.');

    const ctx = sideChat.studioContext('dakwah');
    assert.ok(ctx.startsWith(PREFIX));
    assert.match(ctx, /Studio aktif: Studio Naskah Dakwah/);
    assert.match(ctx, /Isian studio saat ini:/);
    assert.match(ctx, /input: Topik uji/);
    assert.match(ctx, /audience: remaja/);
    assert.doesNotMatch(ctx, /duration:/);
    assert.match(ctx, /Hasil terakhir di studio ini:\nNaskah hasil uji\./);
    assert.doesNotMatch(ctx, /Draf surat saat ini:/);
  } finally {
    ls.pulihkan();
  }
});

test('studioContext memakai draf langsung dari studio lebih dulu', () => {
  const ls = pakaiLocalStorage();
  try {
    letter.saveLetter({ ...letter.defaultLetter(), namaInstansi: 'Instansi Tersimpan', isi: 'Isi tersimpan.' });
    const draft = { ...letter.defaultLetter(), namaInstansi: 'Instansi Langsung', isi: 'Isi langsung dari editor.' };

    const ctx = sideChat.studioContext('surat', { draft });
    assert.match(ctx, /Nama instansi: Instansi Langsung/);
    assert.match(ctx, /Isi surat: Isi langsung dari editor\./);
    assert.doesNotMatch(ctx, /Instansi Tersimpan/);

    // Tanpa draf langsung, simpanan di perangkat tetap dipakai.
    assert.match(sideChat.studioContext('surat'), /Nama instansi: Instansi Tersimpan/);
  } finally {
    ls.pulihkan();
  }
});

test('studioContext membaca draf catatan yang sedang dikerjakan', () => {
  const ls = pakaiLocalStorage();
  try {
    noteLib.saveNotes([
      { id: 'n1', title: 'Catatan Lama', content: 'Isi lama.', updatedAt: 1 },
      { id: 'n2', title: 'Notulen Rapat', content: '## Keputusan\nRapat menyetujui anggaran.', updatedAt: 2 },
    ]);

    // Tanpa draf langsung, catatan terbaru tersimpan yang dipakai.
    const tersimpan = sideChat.studioContext('notes');
    assert.match(tersimpan, /Studio aktif: Studio Catatan/);
    assert.match(tersimpan, /Draf catatan saat ini:/);
    assert.match(tersimpan, /Judul catatan: Notulen Rapat/);
    assert.match(tersimpan, /Isi catatan:\n## Keputusan\nRapat menyetujui anggaran\./);
    assert.doesNotMatch(tersimpan, /Catatan Lama/);

    // Draf langsung dari komponen lebih diutamakan.
    const langsung = sideChat.studioContext('notes', { note: { title: 'Catatan Langsung', content: 'Isi langsung dari editor.' } });
    assert.match(langsung, /Judul catatan: Catatan Langsung/);
    assert.match(langsung, /Isi langsung dari editor\./);
    assert.doesNotMatch(langsung, /Notulen Rapat/);
  } finally {
    ls.pulihkan();
  }
});

test('studioContext membaca draf presentasi slide yang sedang dikerjakan', () => {
  const ls = pakaiLocalStorage();
  try {
    const project = slideLib.defaultSlideProject();
    project.title = 'Rencana Tahunan';
    project.subtitle = 'Tim Program';
    project.slides = [
      { title: 'Pembukaan', layout: 'bullets', bullets: ['Latar belakang', 'Tujuan'], notes: 'Sapa audiens.' },
      { title: 'Angka', layout: 'kpi', kpis: [{ label: 'Peserta', value: '120' }] },
      { title: 'Grafik', layout: 'chart', chart: { type: 'bar', title: 'Grafik', series: [{ name: 'Nilai', labels: ['A', 'B'], values: [1, 2] }] } },
    ];
    slideLib.saveSlides(project);

    // Tanpa draf langsung, proyek tersimpan yang dipakai.
    const tersimpan = sideChat.studioContext('slide');
    assert.match(tersimpan, /Studio aktif: Studio Slide/);
    assert.match(tersimpan, /Draf presentasi saat ini:/);
    assert.match(tersimpan, /Judul presentasi: Rencana Tahunan/);
    assert.match(tersimpan, /Subjudul: Tim Program/);
    assert.match(tersimpan, /Jumlah slide: 3/);
    assert.match(tersimpan, /Slide 1 \(Poin Utama\): Pembukaan/);
    assert.match(tersimpan, /Poin: Latar belakang; Tujuan/);
    assert.match(tersimpan, /Catatan penyaji: Sapa audiens\./);
    assert.match(tersimpan, /Slide 2 \(Kartu Angka\): Angka/);
    assert.match(tersimpan, /Angka: Peserta: 120/);
    assert.match(tersimpan, /Grafik: Nilai: 1, 2/);

    // Draf langsung dari komponen lebih diutamakan.
    const langsung = slideLib.defaultSlideProject();
    langsung.title = 'Presentasi Langsung';
    langsung.slides = [{ title: 'Slide Langsung', layout: 'bullets', bullets: ['Poin langsung'] }];
    const ctxLangsung = sideChat.studioContext('slide', { slides: langsung });
    assert.match(ctxLangsung, /Judul presentasi: Presentasi Langsung/);
    assert.match(ctxLangsung, /Slide Langsung/);
    assert.doesNotMatch(ctxLangsung, /Rencana Tahunan/);
  } finally {
    ls.pulihkan();
  }
});

test('preferensi konteks dan buka side chat tersimpan dengan bawaan yang benar', () => {
  const ls = pakaiLocalStorage();
  try {
    // Tanpa simpanan: konteks menyala, panel tertutup.
    assert.equal(sideChat.loadSideChatContextPref(), true);
    assert.equal(sideChat.loadSideChatOpenPref(), false);

    sideChat.saveSideChatContextPref(false);
    assert.equal(sideChat.loadSideChatContextPref(), false);
    assert.equal(globalThis.localStorage.getItem('superai.sidechat-context'), '0');
    sideChat.saveSideChatContextPref(true);
    assert.equal(sideChat.loadSideChatContextPref(), true);

    sideChat.saveSideChatOpenPref(true);
    assert.equal(sideChat.loadSideChatOpenPref(), true);
    assert.equal(globalThis.localStorage.getItem('superai.sidechat-open'), '1');
    sideChat.saveSideChatOpenPref(false);
    assert.equal(sideChat.loadSideChatOpenPref(), false);

    // Nilai asing selain '0' dianggap menyala.
    globalThis.localStorage.setItem('superai.sidechat-context', 'lain');
    assert.equal(sideChat.loadSideChatContextPref(), true);

    // Penyimpanan yang menolak akses tidak membuat galat; bawaan dipakai.
    globalThis.localStorage = {
      getItem: () => { throw new Error('diblokir'); },
      setItem: () => { throw new Error('diblokir'); },
      removeItem: () => { throw new Error('diblokir'); },
      clear: () => {},
    };
    assert.equal(sideChat.loadSideChatContextPref(), true);
    assert.equal(sideChat.loadSideChatOpenPref(), false);
    sideChat.saveSideChatContextPref(false);
    sideChat.saveSideChatOpenPref(true);
  } finally {
    ls.pulihkan();
  }
});

test('studioContext tidak menulis judul kosong untuk catatan kosong', () => {
  const ls = pakaiLocalStorage();
  try {
    const ctx = sideChat.studioContext('notes', { note: { title: '  ', content: '  ' } });
    assert.match(ctx, /Studio aktif: Studio Catatan/);
    assert.doesNotMatch(ctx, /Draf catatan saat ini:/);
  } finally {
    ls.pulihkan();
  }
});

test('studioContext memakai isian dan hasil langsung dari studio lebih dulu', () => {
  const ls = pakaiLocalStorage();
  try {
    save.saveStudioInputs('dakwah', { input: 'Topik Tersimpan', audience: 'remaja', duration: '' });
    save.saveStudioResult('dakwah', 'Naskah tersimpan.');

    const ctx = sideChat.studioContext('dakwah', {
      inputs: { input: 'Topik Langsung', audience: '', duration: '7 menit' },
      result: 'Naskah langsung dari editor.',
    });
    assert.match(ctx, /input: Topik Langsung/);
    assert.match(ctx, /duration: 7 menit/);
    assert.doesNotMatch(ctx, /audience:/);
    assert.match(ctx, /Hasil terakhir di studio ini:\nNaskah langsung dari editor\./);
    assert.doesNotMatch(ctx, /Naskah tersimpan\./);

    // Hasil langsung kosong menimpa simpanan agar hasil lama tidak ikut terkirim.
    const kosong = sideChat.studioContext('dakwah', { inputs: { input: 'Topik Langsung' }, result: '' });
    assert.match(kosong, /input: Topik Langsung/);
    assert.doesNotMatch(kosong, /Hasil terakhir di studio ini:/);

    // Tanpa opsi langsung, simpanan di perangkat tetap dipakai.
    assert.match(sideChat.studioContext('dakwah'), /input: Topik Tersimpan/);
  } finally {
    ls.pulihkan();
  }
});

test('studioContext memotong total tepat di batas server dan studioContextRaw menyimpan teks lengkap', () => {
  const ls = pakaiLocalStorage();
  try {
    save.saveStudioInputs('dakwah', {
      input: 'X'.repeat(1200),
      audience: 'A'.repeat(1200),
      duration: 'B'.repeat(1200),
      tone: 'C'.repeat(1200),
      extra: 'D'.repeat(1200),
    });
    save.saveStudioResult('dakwah', 'Y'.repeat(2000));
    const raw = sideChat.studioContextRaw('dakwah');
    assert.ok(raw.includes('X'.repeat(1200)));
    assert.ok(raw.includes('Y'.repeat(2000)));
    assert.ok(raw.length > sideChat.BATAS_KONTEKS_SERVER);

    const sent = sideChat.studioContext('dakwah');
    assert.ok(sent.length <= sideChat.BATAS_KONTEKS_SERVER);
    assert.equal(sent.length, sideChat.BATAS_KONTEKS_SERVER);
    assert.ok(sent.endsWith('…'));
    assert.ok(sent.length < raw.length);
  } finally {
    ls.pulihkan();
  }
});

test('riwayat side chat menyimpan nama lampiran tanpa isi berkas', () => {
  const ls = pakaiLocalStorage();
  try {
    sideChat.saveSideChat([
      {
        id: 'm1',
        role: 'user',
        content: 'Lihat lampiran ini.',
        mode: 'chat',
        ts: 1,
        attachments: [
          { name: 'lap/a.txt', mime: 'text/plain', dataUrl: '', text: 'isi rahasia lampiran' },
          { name: 'foto.png', mime: 'image/png', dataUrl: 'data:image/png;base64,RAHASIA' },
          { name: '  ', mime: 'text/plain', dataUrl: '' },
        ],
      },
      { id: 'm2', role: 'assistant', content: 'Baik.', mode: 'chat', ts: 2 },
    ]);

    const raw = globalThis.localStorage.getItem(profiles.workspaceKey('superai.sidechat.v1')) || '';
    assert.ok(raw.includes('lap/a.txt'));
    assert.ok(raw.includes('foto.png'));
    assert.ok(!raw.includes('isi rahasia lampiran'));
    assert.ok(!raw.includes('data:image'));
    assert.ok(!raw.includes('RAHASIA'));

    const loaded = sideChat.loadSideChat();
    assert.equal(loaded.length, 2);
    assert.equal(loaded[0].content, 'Lihat lampiran ini.');
    assert.deepEqual(loaded[0].attachments, [
      { name: 'lap/a.txt', mime: 'text/plain', dataUrl: '' },
      { name: 'foto.png', mime: 'image/png', dataUrl: '' },
    ]);
    assert.equal(loaded[1].attachments, undefined);
  } finally {
    ls.pulihkan();
  }
});

test('ringkasKonteks membuang baris pembungkus, menggabung baris, dan memotong panjang', () => {
  assert.equal(sideChat.ringkasKonteks(''), '');
  assert.equal(sideChat.ringkasKonteks('Judul pembungkus'), 'Judul pembungkus');
  assert.equal(
    sideChat.ringkasKonteks('Konteks studio aktif pengguna:\nStudio aktif: Studio Catatan\nJudul catatan: Uji'),
    'Studio aktif: Studio Catatan · Judul catatan: Uji',
  );
  const panjang = sideChat.ringkasKonteks(`Judul\n${'e'.repeat(500)}`);
  assert.equal(panjang, `${'e'.repeat(200)}…`);
});

test('studioContextUntukTab memakai penyedia langsung lebih dulu lalu cadangan simpanan', () => {
  const ls = pakaiLocalStorage();
  try {
    const lepas = contextLive.registerStudioContext('uji-tab', () => 'Pembungkus\nLangsung dari studio.');
    assert.equal(sideChat.ringkasKonteks(sideChat.studioContextUntukTab('uji-tab')), 'Langsung dari studio.');
    lepas();
    save.saveStudioInputs('dakwah', { input: 'Topik cadangan' });
    const cadangan = sideChat.studioContextUntukTab('dakwah');
    assert.match(cadangan, /Studio aktif: Studio Naskah Dakwah/);
    assert.match(cadangan, /input: Topik cadangan/);
  } finally {
    ls.pulihkan();
  }
});

test('konteksTerkirim memotong payload dan menandai terpotong dari teks mentah yang sama', () => {
  const ls = pakaiLocalStorage();
  try {
    const pendek = sideChat.konteksTerkirim('dakwah');
    assert.ok(pendek.teks.length < sideChat.BATAS_KONTEKS_SERVER);
    assert.equal(pendek.terpotong, false);

    // Penyedia langsung mengembalikan teks mentah panjang (mis. draf belum tersimpan).
    const lepas = contextLive.registerStudioContext('uji-panjang', () => `Pembungkus\n${'z'.repeat(7000)}`);
    try {
      const panjang = sideChat.konteksTerkirim('uji-panjang');
      assert.equal(panjang.teks.length, sideChat.BATAS_KONTEKS_SERVER);
      assert.ok(panjang.teks.endsWith('…'));
      assert.equal(panjang.terpotong, true);
      // Payload yang dikirim sama persis dengan yang dihitung indikator.
      assert.equal(sideChat.studioContextUntukTab('uji-panjang'), panjang.teks);
    } finally {
      lepas();
    }

    // Tepat di batas (tidak lebih panjang) belum dianggap terpotong.
    const pas = contextLive.registerStudioContext('uji-pas', () => 'p'.repeat(sideChat.BATAS_KONTEKS_SERVER));
    try {
      const hasil = sideChat.konteksTerkirim('uji-pas');
      assert.equal(hasil.teks.length, sideChat.BATAS_KONTEKS_SERVER);
      assert.equal(hasil.terpotong, false);
    } finally {
      pas();
    }

    // Simpanan di perangkat panjang, tetapi draf langsung pendek: peringatan harus ikut draf langsung.
    save.saveStudioInputs('dakwah', {
      a: 'A'.repeat(1800),
      b: 'B'.repeat(1800),
      c: 'C'.repeat(1800),
      d: 'D'.repeat(1800),
      e: 'E'.repeat(1800),
      f: 'F'.repeat(1800),
    });
    assert.ok(sideChat.studioContextRaw('dakwah').length > sideChat.BATAS_KONTEKS_SERVER);
    const lepasPendek = contextLive.registerStudioContext('dakwah', () => 'Pembungkus\nDraf langsung pendek.');
    try {
      const langsungPendek = sideChat.konteksTerkirim('dakwah');
      assert.match(langsungPendek.teks, /Draf langsung pendek\./);
      assert.ok(langsungPendek.teks.length < sideChat.BATAS_KONTEKS_SERVER);
      assert.equal(langsungPendek.terpotong, false);
      assert.equal(sideChat.studioContextUntukTab('dakwah'), langsungPendek.teks);
    } finally {
      lepasPendek();
    }
    // Tanpa draf langsung, simpanan panjang yang sama memang terpotong.
    const dariSimpanan = sideChat.konteksTerkirim('dakwah');
    assert.equal(dariSimpanan.teks.length, sideChat.BATAS_KONTEKS_SERVER);
    assert.equal(dariSimpanan.terpotong, true);
  } finally {
    ls.pulihkan();
  }
});

test('penyedia konteks langsung bisa didaftarkan dan dilepas', () => {
  assert.equal(contextLive.liveStudioContext('uji'), '');
  const lepas = contextLive.registerStudioContext('uji', () => 'Konteks langsung dari studio uji.');
  assert.equal(contextLive.liveStudioContext('uji'), 'Konteks langsung dari studio uji.');
  lepas();
  assert.equal(contextLive.liveStudioContext('uji'), '');
});

test('studioContext membatasi panjang isian, hasil, dan total konteks', () => {
  const ls = pakaiLocalStorage();
  try {
    // Draf surat: isi dipotong di 3000 karakter.
    letter.saveLetter({ ...letter.defaultLetter(), isi: 'a'.repeat(5000) });
    const ctxSurat = sideChat.studioContext('surat');
    assert.ok(ctxSurat.includes(`Isi surat: ${'a'.repeat(3000)}…`));
    assert.ok(!ctxSurat.includes('a'.repeat(3001)));
    assert.ok(ctxSurat.length <= BATAS_TOTAL);

    // Isian dipotong di 1200 karakter, hasil di 2000 karakter.
    save.saveStudioInputs('dakwah', { input: 'b'.repeat(2000) });
    save.saveStudioResult('dakwah', 'c'.repeat(3000));
    const ctxDakwah = sideChat.studioContext('dakwah');
    assert.ok(ctxDakwah.includes(`input: ${'b'.repeat(1200)}…`));
    assert.ok(!ctxDakwah.includes('b'.repeat(1201)));
    assert.ok(ctxDakwah.includes(`Hasil terakhir di studio ini:\n${'c'.repeat(2000)}…`));
    assert.ok(!ctxDakwah.includes('c'.repeat(2001)));
    assert.ok(ctxDakwah.length <= BATAS_TOTAL);

    // Banyak isian panjang: total konteks tetap dibatasi dan diakhiri elipsis.
    const banyak = {};
    for (let i = 0; i < 8; i++) banyak[`kolom${i}`] = 'd'.repeat(1000);
    save.saveStudioInputs('data', banyak);
    const ctxData = sideChat.studioContext('data');
    assert.ok(ctxData.length <= BATAS_TOTAL);
    assert.ok(ctxData.endsWith('…'));
    assert.ok(!ctxData.includes('d'.repeat(1001)));
  } finally {
    ls.pulihkan();
  }
});
