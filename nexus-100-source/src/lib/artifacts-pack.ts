/**
 * Mengemas seluruh artefak perangkat jadi satu ZIP: laporan PDF, proyek Studio Aplikasi
 * (lengkap dengan riwayat dan datanya), proyek Coder Agent (berkas aslinya + pratinjau
 * satu berkas siap-buka), kontrak lagu MIDI/MusicXML, rencana penalaran yang bisa dibuktikan ulang,
 * cetak biru desain, dan daftar galeri.
 */
import { text, type ZipEntry } from './artifact-zip';
import { buildZip } from './file-zip';
import { exportPdfLibBytes } from './doc-export';
import { loadAppData, loadApps, type AppProject } from './apps';
import { composeDoc, loadCoders, type CoderProject } from './workfs';
import { loadGallery } from './gallery';
import { loadReports } from './reports-store';
import { loadSongs } from './songs-store';
import { songToMidi } from './music-midi';
import { songToMusicXml } from './music-xml';
import { describeSong } from './music';
import { loadPlans } from './reason-store';
import { planHtml } from './reason';
import { loadDesigns } from './design-store';
import { blueprintHtml, tokensCss } from './design';
import { gameHtml, specSummary } from './game';
import { gameVerdict } from './artifact-check';
import { loadGames } from './game-store';
import { loadTranscripts } from './transcripts';

export interface PackResult {
  bytes: Uint8Array;
  filename: string;
  counts: { reports: number; apps: number; coders: number; media: number; songs: number; transcripts: number; plans: number; designs: number; games: number; files: number };
  warnings: string[];
}

const slug = (s: string, fallback: string) => {
  const clean = String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
  return clean || fallback;
};

const stamp = (ts: number) => new Date(ts).toISOString().slice(0, 19).replace(/[:T]/g, '-');

export async function packArtifacts(): Promise<PackResult> {
  const reports = loadReports();
  const apps = loadApps();
  const coders = loadCoders();
  const gallery = loadGallery();
  const entries: ZipEntry[] = [];
  const warnings: string[] = [];
  const index: string[] = [];

  await Promise.all(
    reports.map(async (r, i) => {
      const path = `laporan/${i + 1}-${slug(r.title, 'laporan')}.pdf`;
      try {
        const bytes = await exportPdfLibBytes({ title: r.title, sections: r.sections });
        entries.push({ path, data: new Uint8Array(bytes) });
        index.push(`${path} · ${r.sections?.length || 0} bagian`);
      } catch (e) {
        warnings.push(`Laporan "${r.title}" tidak ikut dikemas: ${(e as Error).message}`);
      }
    }),
  );

  for (const a of apps) packApp(a, entries, index, warnings);
  for (const c of coders) packCoder(c, entries, index);

  const songs = loadSongs();
  songs.forEach((s, i) => {
    const base = `musik/${i + 1}-${slug(s.spec.title, s.id)}`;
    try {
      entries.push({ path: `${base}.mid`, data: songToMidi(s.spec) });
      entries.push({ path: `${base}.musicxml`, data: text(songToMusicXml(s.spec)) });
      entries.push({ path: `${base}.json`, data: text(JSON.stringify(s.spec, null, 2)) });
      index.push(`${base}.mid + .musicxml + .json · ${describeSong(s.spec)}`);
    } catch (e) {
      warnings.push(`Lagu "${s.spec.title}" tidak ikut dikemas: ${(e as Error).message}`);
    }
  });

  const transcripts = loadTranscripts();
  transcripts.forEach((t, i) => {
    const path = `transkrip/${i + 1}-${slug(t.title, t.id)}.txt`;
    entries.push({ path, data: text(t.text) });
    index.push(`${path} · ${t.source} · ${t.text.length} karakter`);
  });

  const plans = loadPlans();
  plans.forEach((p, i) => {
    const base = `penalaran/${i + 1}-${slug(p.task.title, p.id)}`;
    try {
      entries.push({ path: `${base}.json`, data: text(JSON.stringify(p.task, null, 2)) });
      entries.push({ path: `${base}.html`, data: text(planHtml(p.task)) });
      index.push(`${base}.html + .json · ${p.task.cases.length} kasus uji, HTML-nya menghitung ulang di browser`);
    } catch (e) {
      warnings.push(`Rencana "${p.task.title}" tidak ikut dikemas: ${(e as Error).message}`);
    }
  });

  const designs = loadDesigns();
  designs.forEach((d, i) => {
    const base = `desain/${i + 1}-${slug(d.bp.title, d.id)}`;
    try {
      entries.push({ path: `${base}.html`, data: text(blueprintHtml(d.bp)) });
      entries.push({ path: `${base}.css`, data: text(tokensCss(d.bp.tokens)) });
      entries.push({ path: `${base}.json`, data: text(JSON.stringify(d.bp, null, 2)) });
      index.push(`${base}.html + .css + .json · ${d.bp.screens.length} layar, ${d.bp.components.length} komponen`);
    } catch (e) {
      warnings.push(`Cetak biru "${d.bp.title}" tidak ikut dikemas: ${(e as Error).message}`);
    }
  });

  // Game tidak disimpan sebagai HTML: berkas mainnya selalu dibangun ulang dari spesifikasi,
  // jadi mustahil ada arsip berisi mesin yang lebih tua dari mesin aplikasi.
  const games = loadGames();
  games.forEach((g, i) => {
    const base = `game/${i + 1}-${slug(g.spec.title, g.id)}`;
    try {
      const html = gameHtml(g.spec);
      const v = gameVerdict(g.spec);
      entries.push({ path: `${base}.html`, data: text(html) });
      entries.push({ path: `${base}.json`, data: text(JSON.stringify(g.spec, null, 2)) });
      index.push(`${base}.html + .json · ${specSummary(g.spec)} · pemeriksaan: ${v.ok ? 'lulus' : `${v.problems.length} masalah`}`);
      for (const p of v.problems) warnings.push(`Game "${g.spec.title}": ${p}`);
    } catch (e) {
      warnings.push(`Game "${g.spec.title}" tidak ikut dikemas: ${(e as Error).message}`);
    }
  });

  const mediaRows = gallery.map((g) => `${stamp(g.ts)}\t${g.ratio}\tseed ${g.seed}\t${g.prompt}\t${g.url}`);
  entries.push({
    path: 'galeri/gambar.tsv',
    data: text(`dibuat\trasio\tseed\tprompt\turl\n${mediaRows.join('\n')}\n`),
  });
  index.push(`galeri/gambar.tsv · ${gallery.length} entri (URL, bukan byte gambar)`);

  entries.push({
    path: 'MANIFEST.txt',
    data: text(
      [
        'SuperAI Studio — berkas artefak',
        `Dikemas: ${new Date().toLocaleString('id-ID')}`,
        '',
        `Laporan PDF : ${reports.length}`,
        `Proyek aplikasi : ${apps.length}`,
        `Proyek Coder Agent : ${coders.length}`,
        `Galeri gambar : ${gallery.length}`,
        `Lagu Music Lab : ${songs.length}`,
        `Transkrip Studio Suara : ${transcripts.length}`,
        `Rencana Reason Lab : ${plans.length}`,
        `Cetak biru Studio Desain : ${designs.length}`,
        `Game Studio Game : ${games.length}`,
        '',
        'Cara memakai:',
        '- aplikasi/…/index.html dan coder/…/pratinjau.html dibuka langsung di browser,',
        '  tanpa server dan tanpa instalasi;',
        '- laporan/… siap cetak; gabungkan lagi di panel Artefak bila perlu;',
        '- musik/… siap dipakai; .json adalah kontrak lagunya (bisa dibuka lagi di Music Lab),',
        '  .mid adalah berkas MIDI format 1 dan .musicxml adalah notasi MusicXML 3.1',
        '  yang keduanya dibangun dari nota yang sama untuk DAW, player, atau pengolah notasi;',
        '- transkrip/… berisi teks mentah hasil Whisper/dikte tanpa ringkasan AI;',
        '- penalaran/… .html membuka verifier-nya sendiri: fungsi solve dihitung ulang di browser',
        '  dan hasilnya dibandingkan nilai harapan, jadi klaim angkanya tidak perlu dipercaya;',
        '  .json adalah kontrak rencananya;',
        '- desain/… .html adalah panduan gaya siap-buka (termasuk tabel kontras terukur),',
        '  .css berisi token-nya dan .json cetak birunya;',
        '- galeri hanya memuat URL + prompt. Byte gambar tidak ikut dikemas karena',
        '  penghasil gambar gratis membatasi ±45 detik per unduhan — ambil ulang dari',
        '  Studio Gambar bila gambarnya masih dibutuhkan.',
        '',
        'Isi arsip:',
        ...index,
        '',
        ...(warnings.length ? ['Peringatan:', ...warnings] : ['Peringatan: tidak ada.']),
      ].join('\n'),
    ),
  });

  const bytes = await buildZip(entries);
  return {
    bytes,
    filename: `superai-artefak-${new Date().toISOString().slice(0, 10)}.zip`,
    counts: { reports: reports.length, apps: apps.length, coders: coders.length, media: gallery.length, songs: songs.length, transcripts: transcripts.length, plans: plans.length, designs: designs.length, games: games.length, files: entries.length },
    warnings,
  };
}

function packApp(a: AppProject, entries: ZipEntry[], index: string[], warnings: string[]) {
  const dir = `aplikasi/${slug(a.name || a.prompt, `app-${a.id}`)}`;
  if (!a.html) {
    warnings.push(`Proyek aplikasi "${a.name || a.id}" belum punya kode, jadi hanya metadata yang dikemas.`);
  } else {
    entries.push({ path: `${dir}/index.html`, data: text(a.html) });
    index.push(`${dir}/index.html · ${a.html.length} byte`);
  }
  (a.history || []).slice(-5).forEach((h, i) => {
    entries.push({ path: `${dir}/riwayat/${i + 1}-${stamp(h.ts)}.html`, data: text(h.html) });
  });
  entries.push({
    path: `${dir}/proyek.json`,
    data: text(JSON.stringify({ id: a.id, name: a.name, prompt: a.prompt, updatedAt: a.updatedAt, riwayat: (a.history || []).length, percakapan: a.messages }, null, 2)),
  });
  const data = loadAppData(a.id);
  if (Object.keys(data.ls).length || Object.keys(data.ss).length) {
    entries.push({ path: `${dir}/data.json`, data: text(JSON.stringify(data, null, 2)) });
    index.push(`${dir}/data.json · data yang tersimpan aplikasi ini`);
  }
  index.push(`${dir}/proyek.json${(a.history || []).length ? ` + ${Math.min((a.history || []).length, 5)} riwayat` : ''}`);
}

function packCoder(c: CoderProject, entries: ZipEntry[], index: string[]) {
  const dir = `coder/${slug(c.name || c.prompt, `proyek-${c.id}`)}`;
  for (const f of c.files) entries.push({ path: `${dir}/${f.path}`, data: text(f.content) });
  const composed = composeDoc(c.files);
  if (composed.doc) entries.push({ path: `${dir}/pratinjau.html`, data: text(composed.doc) });
  entries.push({
    path: `${dir}/proyek.json`,
    data: text(JSON.stringify({ id: c.id, name: c.name, prompt: c.prompt, updatedAt: c.updatedAt, berkas: c.files.map((f) => f.path), langkah: c.steps }, null, 2)),
  });
  index.push(`${dir}/ · ${c.files.length} berkas + pratinjau.html (berkas yang dirujuk tapi hilang: ${composed.missing.length || 'tidak ada'})`);
}
