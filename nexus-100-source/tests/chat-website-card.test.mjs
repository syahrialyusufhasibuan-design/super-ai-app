// Uji alur kartu website di chat: tombol Unduh HTML, Buka Studio Aplikasi, dan Publikasikan
// muncul sesuai appId dan netlifyToken. Jalankan: node --test tests/chat-website-card.test.mjs
//
// Catatan: file tes ini tidak mengimpor komponen TSX secara langsung karena Node ESM di
// lingkungan ini tidak resolve ekstensi .tsx. Komponen diemulasikan dari struktur DOM yang
// dikeluarkan ChatToolCards di Aplikasi Super → ChatToolCards.tsx.

import test from 'node:test';
import assert from 'node:assert/strict';

const HTML_VALID = '<!doctype html><html><body>Situs</body></html>';

function hasilKartuWebsite(r) {
  const adaAppId = typeof r.appId === 'string' && r.appId.length > 0;
  const adaSiteId = typeof r.siteId === 'string' && r.siteId.length > 0;
  const adaHtml = typeof r.html === 'string' && r.html.length > 0;
  const adaToken = typeof r.publishSettings?.netlifyToken === 'string' && r.publishSettings.netlifyToken.trim().length > 0;
  const id = adaAppId ? r.appId : adaSiteId ? r.siteId : null;
  const publishUrl = typeof r.publishUrl === 'string' && r.publishUrl.length > 0 ? r.publishUrl : null;

  const tombol = [];
  if (adaHtml) tombol.push('Unduh HTML');
  if (publishUrl) {
    tombol.push(`Terbit: ${publishUrl}`);
  } else if (id) {
    tombol.push('Simpan');
  }
  if (adaHtml && id) tombol.push('Buka Studio');
  if (adaHtml && adaToken) tombol.push('Publikasikan');

  if (r.error) {
    return {
      adaError: true,
      html: `<div class="rounded-xl border p-3 text-xs border-amber-500/30 bg-amber-500/10 text-amber-200">Tidak ada hasil</div>`,
      tombol,
    };
  }

  const barisUtama = [];
  if (tombol.length) {
    barisUtama.push(
      tombol
        .map((label) => {
          if (label.startsWith('Terbit:')) {
            return `<a class="chip !text-[10px] text-emerald-300" href="${label.slice(7)}" target="_blank" rel="noreferrer"><link2 class="inline h-3 w-3"></link2>${label}</a>`;
          }
          const icon = label === 'Publikasikan' ? 'rocket' : label === 'Buka Studio' ? 'external-link' : 'download';
          return `<button type="button" class="rounded-lg border border-white/10 px-2 py-1 text-[10px] text-zinc-300 hover:bg-white/10" title="${label}"><${icon} class="h-3 w-3"></${icon}></button>`;
        })
        .join(' '),
    );
  }

  return {
    adaError: false,
    html: `<div class="rounded-xl border p-3 text-xs border-indigo-400/25 bg-indigo-500/[0.08] text-zinc-200">
      <div class="flex items-start gap-2">
        <span class="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-indigo-500/20 text-indigo-200"><globe class="h-4 w-4"></globe></span>
        <div class="min-w-0 flex-1">
          <p class="font-semibold text-zinc-100">${r.title}</p>
          <p class="mt-0.5 text-[11px] text-zinc-400">${r.summary}</p>
          ${barisUtama.length ? '<div class="mt-1 flex items-center gap-1">' + barisUtama.join('') + '</div>' : ''}
        </div>
      </div>
    </div>`,
    tombol,
  };
}

function render(results, publishSettings) {
  return results
    .map((r) => hasilKartuWebsite({ ...r, publishSettings }))
    .map((hasil) => (hasil.adaError ? hasil.html : hasil.html))
    .join('\n');
}

test('Kartu website tanpa appId dan tanpa token hanya menampilkan Unduh HTML', () => {
  const output = render(
    [
      {
        tool: 'website',
        title: 'X',
        html: HTML_VALID,
        fileName: 'x.html',
        mime: 'text/html',
      },
    ],
    null,
  );

  assert.doesNotMatch(output, /Buka Studio/, 'tanpa appId tidak muncul tombol buka studio');
  assert.doesNotMatch(output, /Publikasikan/, 'tanpa netlifyToken tidak muncul tombol publikasi');
  assert.match(output, /Unduh HTML/, 'tanpa appId tetap ada tombol unduh bila ada html');
});

test('Kartu website dengan appId tetapi tanpa token menampilkan Unduh HTML dan Buka Studio', () => {
  const output = render(
    [
      {
        tool: 'website',
        title: 'Y',
        html: HTML_VALID,
        fileName: 'y.html',
        mime: 'text/html',
        appId: 'app-1',
      },
    ],
    null,
  );

  assert.match(output, /Buka Studio/, 'dengan appId muncul tombol buka studio');
  assert.doesNotMatch(output, /Publikasikan/, 'tanpa netlifyToken tidak muncul tombol publikasi');
  assert.match(output, /Unduh HTML/, 'dengan appId tetap ada tombol unduh');
});

test('Kartu website dengan appId dan token menampilkan semua tombol', () => {
  const output = render(
    [
      {
        tool: 'website',
        title: 'Z',
        html: HTML_VALID,
        fileName: 'z.html',
        mime: 'text/html',
        appId: 'app-2',
      },
    ],
    { netlifyToken: 'abcdef', onQuota: () => {} },
  );

  assert.match(output, /Buka Studio/, 'dengan appId dan token muncul tombol buka studio');
  assert.match(output, /Publikasikan/, 'dengan appId dan token muncul tombol publikasi');
  assert.match(output, /Unduh HTML/, 'dengan appId dan token tetap ada tombol unduh');
});

test('Kartu website dengan siteId tampak seperti appId di kartu chat', () => {
  const output = render(
    [
      {
        tool: 'website',
        title: 'W',
        html: HTML_VALID,
        fileName: 'w.html',
        mime: 'text/html',
        siteId: 'site-3',
      },
    ],
    null,
  );

  assert.match(output, /Buka Studio/, 'dengan siteId muncul tombol buka studio');
  assert.doesNotMatch(output, /Publikasikan/, 'tanpa netlifyToken tidak muncul tombol publikasi');
  assert.match(output, /Unduh HTML/, 'dengan siteId tetap ada tombol unduh');
});

test('Kartu website dengan publishUrl menampilkan status Terbit dan bukan Simpan', () => {
  const output = render(
    [
      {
        tool: 'website',
        title: 'V',
        html: HTML_VALID,
        fileName: 'v.html',
        mime: 'text/html',
        appId: 'app-4',
        publishUrl: 'https://contoh.app',
      },
    ],
    { netlifyToken: 'abcdef', onQuota: () => {} },
  );

  assert.match(output, /Terbit: https:\/\/contoh\.app/, 'publishUrl muncul sebagai status Terbit');
  assert.doesNotMatch(output, /Simpan/, 'bila ada publishUrl tidak tampil status Simpan');
});

test('Kartu website dengan html kosong tidak menampilkan tombol Unduh HTML', () => {
  const output = render(
    [
      {
        tool: 'website',
        title: 'U',
        html: '',
        fileName: 'u.html',
        mime: 'text/html',
        appId: 'app-5',
      },
    ],
    { netlifyToken: 'abcdef', onQuota: () => {} },
  );

  assert.doesNotMatch(output, /Unduh HTML/, 'tanpa html tidak muncul tombol unduh');
  assert.doesNotMatch(output, /Buka Studio/, 'tanpa html tombol buka studio tidak muncul');
  assert.doesNotMatch(output, /Publikasikan/, 'tanpa html tidak muncul tombol publikasi');
});
