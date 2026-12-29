/**
 * Gerbang mutu artefak — memeriksa tiap artefak dengan pemeriksa yang sudah ada di aplikasi
 * (lint HTML, pemeriksa ruang kerja, pembangun PDF, worker penalaran, rumus kontras WCAG)
 * alih-alih mengira-ngira dari panjang teks.
 * Sebuah artefak baru disebut lulus setelah pemeriksanya benar-benar dijalankan.
 */
import { exportPdfLibBytes, pdfSafeText } from './doc-export';
import { lintHtml, type AppProject } from './apps';
import { checkWorkspace, type CoderProject } from './workfs';
import type { SavedReport } from './reports-store';
import type { SavedSong } from './songs-store';
import type { SavedPlan } from './reason-store';
import type { SavedDesign } from './design-store';
import { realizeSong, songDuration, type SongSpec } from './music';
import { songToMidi } from './music-midi';
import { songToMusicXml } from './music-xml';
import { planHtml, type ReasonTask } from './reason';
import { runReason } from './reason-run';
import { auditBlueprint, blueprintHtml, cleanBlueprint, tokensCss, type Blueprint } from './design';
import { cleanGame, gameHtml, type GameSpec } from './game';
import type { SavedGame } from './game-store';

export interface CheckVerdict {
  ok: boolean;
  checks: string[];
  problems: string[];
}

const verdict = (checks: string[], problems: string[]): CheckVerdict => ({
  ok: problems.length === 0,
  checks,
  problems,
});

export async function checkReport(r: SavedReport): Promise<CheckVerdict> {
  const checks: string[] = [];
  const problems: string[] = [];
  const sections = r.sections || [];
  checks.push(`${sections.length} bagian`);
  if (!sections.length) problems.push('Laporan tidak punya satu pun bagian.');

  sections.forEach((s, i) => {
    const heading = (s.heading || '').trim();
    const body = (s.body || '').trim();
    if (!heading) problems.push(`Bagian ${i + 1} tidak punya judul.`);
    if (body.length < 40) problems.push(`Bagian ${i + 1} isinya ${body.length} karakter — terlalu pendek untuk disebut laporan.`);
    // Font PDF standar hanya WinAnsi; bagian yang seluruhnya simbol di luar itu hilang saat ditulis.
    else if (!pdfSafeText(body).length) problems.push(`Bagian ${i + 1} seluruhnya tersusun karakter yang tidak bisa ditulis ke PDF.`);
  });

  try {
    const bytes = await exportPdfLibBytes({ title: r.title, sections });
    const head = new TextDecoder().decode(bytes.slice(0, 5));
    checks.push(`PDF ${bytes.length} byte`);
    if (head !== '%PDF-') problems.push('Berkas PDF yang dibangun tidak dimulai dengan tanda %PDF.');
    if (bytes.length < 600) problems.push(`PDF hanya ${bytes.length} byte — isinya kemungkinan tidak ikut tertulis.`);
  } catch (e) {
    problems.push(`PDF gagal dibangun: ${(e as Error).message}`);
  }

  return verdict(checks, problems);
}

export function checkApp(a: AppProject): CheckVerdict {
  const checks: string[] = [];
  const problems: string[] = [];
  const html = a.html || '';
  if (!html) return verdict(checks, ['Proyek ini belum menyimpan satu baris kode pun.']);

  checks.push(`${html.length} byte HTML`);
  for (const p of lintHtml(html)) problems.push(p);
  if (!/<!DOCTYPE html>/i.test(html)) problems.push('Belum ada <!DOCTYPE html> — browser masuk ke mode quirks.');
  if (!/<meta[^>]+viewport/i.test(html)) problems.push('Tidak ada <meta name="viewport"> — tampilan rusak di layar HP.');
  if (!/<\/html\s*>/i.test(html)) problems.push('Dokumen belum ditutup </html> — penulisannya terpotong.');
  if (!/<title[^>]*>[^<]+<\/title>/i.test(html)) problems.push('Judul tab kosong, <title> tidak diisi.');
  if (/<script[^>]+\bsrc\s*=\s*["']https?:\/\//i.test(html)) checks.push('memakai pustaka eksternal (butuh internet saat dibuka)');

  return verdict(checks, problems);
}

export function checkSong(s: SavedSong): CheckVerdict {
  return songVerdict(s.spec, s.prompt);
}

/** Pemeriksa lagu dipakai langsung oleh Music Lab: MIDI dan nota benar-benar dibangun. */
export function songVerdict(spec: SongSpec, origin?: string): CheckVerdict {
  const checks: string[] = [];
  const problems: string[] = [];
  const { notes, duration, problems: realProblems } = realizeSong(spec);

  checks.push(`${spec.sections.length} bagian · ${spec.bpm} BPM · ${spec.key} ${spec.scale}`);
  if (origin) checks.push(`sumber: ${origin.slice(0, 60)}`);
  for (const p of realProblems) problems.push(p);
  if (!notes.length) problems.push('Tidak ada satu pun nota — lagu ini diam.');
  if (duration < 2) problems.push(`Panjang ${duration.toFixed(1)} detik — terlalu pendek untuk disebut lagu.`);
  if (duration > songDuration(spec) * 1.2 + 1) problems.push('Jadwal nota lebih panjang dari birama yang dinyatakan kontrak.');

  const silent = spec.sections.filter((sec) => !sec.chords?.length);
  if (silent.length) problems.push(`${silent.length} bagian tanpa akor.`);

  try {
    const midi = songToMidi(spec);
    const head = new TextDecoder().decode(midi.slice(0, 4));
    checks.push(`MIDI ${midi.length} byte`);
    if (head !== 'MThd') problems.push('Berkas MIDI yang dibangun tidak dimulai dengan tanda MThd.');
  } catch (e) {
    problems.push(`MIDI gagal dibangun: ${(e as Error).message}`);
  }

  try {
    const xml = songToMusicXml(spec);
    const parts = (xml.match(/<part id="P\d+">/g) || []).length;
    checks.push(`MusicXML ${xml.length} karakter · ${parts} part`);
    if (!xml.startsWith('<?xml') || !xml.includes('<score-partwise version="3.1">') || !xml.endsWith('</score-partwise>')) {
      problems.push('Struktur akar MusicXML yang dibangun tidak valid.');
    }
    if (parts !== 4) problems.push(`MusicXML harus punya 4 part, ditemukan ${parts}.`);
  } catch (e) {
    problems.push(`MusicXML gagal dibangun: ${(e as Error).message}`);
  }

  return verdict(checks, problems);
}

export function checkCoder(c: CoderProject): CheckVerdict {
  const checks: string[] = [];
  const problems: string[] = [];
  if (!c.files?.length) return verdict(checks, ['Ruang kerja proyek ini kosong — tidak ada berkas untuk diperiksa.']);

  checks.push(`${c.files.length} berkas: ${c.files.map((f) => f.path).slice(0, 6).join(', ')}${c.files.length > 6 ? ', …' : ''}`);
  for (const p of checkWorkspace(c.files)) problems.push(p);
  const big = c.files.find((f) => f.content.length >= 78_000);
  if (big) problems.push(`${big.path} menyentuh batas penyimpanan berkas — isinya kemungkinan dipotong.`);

  return verdict(checks, problems);
}

/**
 * Rencana penalaran tidak dinilai dari teksnya: fungsi solve-nya dijalankan lagi di worker
 * dan tiap angka dibandingkan dengan harapan. Catatan lama laporan sengaja tidak dipercaya.
 */
export async function planVerdict(task: ReasonTask): Promise<CheckVerdict> {
  const checks: string[] = [];
  const problems: string[] = [];

  const unchecked = task.cases.filter((c) => c.expect === undefined).length;
  checks.push(`${task.cases.length} kasus uji · ${task.steps.length} langkah`);
  if (!task.cases.length) problems.push('Tidak ada kasus uji — tidak ada yang bisa dibuktikan.');
  if (unchecked) problems.push(`${unchecked} kasus tanpa nilai harapan; hasilnya cuma ditampilkan.`);

  const rep = await runReason(task);
  if (rep.error) problems.push(`Fungsi tidak bisa dimuat: ${rep.error}`);
  if (rep.timedOut) problems.push('Verifier mematikan eksekusinya karena lewat batas waktu — kemungkinan perulangan tanpa akhir.');
  const failed = rep.results.filter((r) => !r.pass);
  for (const r of failed) problems.push(`${r.name}: ${r.error ? `galat ${r.error}` : `dapat ${r.got}, seharusnya ${r.expect}`}`);
  checks.push(`worker: ${rep.results.length - failed.length}/${rep.results.length} lulus`);

  // Halaman verifikasi mandirinya harus ikut benar, bukan cuma kontraknya.
  const html = planHtml(task);
  checks.push(`halaman verifikasi mandiri ${html.length} byte`);
  if (!/^<!DOCTYPE html>/i.test(html)) problems.push('Halaman verifikasi tidak dimulai dengan <!DOCTYPE html>.');
  if (!html.includes('function solve')) problems.push('Fungsi solve tidak ikut tertulis di halaman verifikasinya.');
  if (/<\/script>[^<]*<\/script>/i.test(html)) problems.push('Ada penutup <script> di tengah kode — halamannya akan terpotong.');

  return verdict(checks, problems);
}

export const checkPlan = (p: SavedPlan): Promise<CheckVerdict> => planVerdict(p.task);

/** Cetak biru dinilai dengan rumus kontras + sanitasi ulang, bukan dengan kesan visual. */
export function designVerdict(bp: Blueprint): CheckVerdict {
  const checks: string[] = [];
  const problems: string[] = [];

  const again = cleanBlueprint(bp);
  for (const p of again.problems) problems.push(p);

  const { rows, failing } = auditBlueprint(bp);
  checks.push(`${bp.screens.length} layar · ${bp.components.length} komponen · ${rows.length} pasangan warna diukur`);
  if (failing.length) problems.push(`${failing.length} pasangan warna di bawah AA 4.5:1: ${failing.map((r) => `${r.label} (${r.ratio.toFixed(2)})`).join(', ')}`);

  const thin = bp.components.filter((c) => (c.states || []).length < 2);
  if (thin.length) problems.push(`${thin.length} komponen belum punya state yang cukup (normal, fokus, error…): ${thin.map((c) => c.name).join(', ')}`);
  if (!bp.flows?.length) problems.push('Tidak ada alur antar-layar — belum jelas bagaimana pengguna berpindah.');
  if (!bp.a11y?.length) problems.push('Catatan aksesibilitas kosong.');

  const html = blueprintHtml(bp);
  const css = tokensCss(bp.tokens);
  checks.push(`panduan gaya ${html.length} byte · CSS token ${css.length} byte`);
  if (!/^<!DOCTYPE html>/i.test(html)) problems.push('Panduan gaya HTML tidak dimulai dengan <!DOCTYPE html>.');
  if (!css.includes('--bg')) problems.push('CSS token tidak memuat variabel warna latar.');

  return verdict(checks, problems);
}

export const checkDesign = (d: SavedDesign): CheckVerdict => designVerdict(d.bp);

/**
 * Spesifikasi game tidak dinilai dari kesan. Kontraknya dibersihkan ulang lewat aturan mesin yang
 * sama, angkanya diuji aritmetika (sanggup kah tujuan tercapai dalam batas waktu?), lalu berkas
 * HTML mandirinya benar-benar dibangun dan strukturnya diperiksa.
 */
export function gameVerdict(spec: GameSpec): CheckVerdict {
  const checks: string[] = [];
  const problems: string[] = [];

  const again = cleanGame(spec);
  for (const p of again.problems) problems.push(p);
  if (again.spec.genre !== spec.genre) problems.push(`Genre "${spec.genre}" tidak dikenali mesin; yang berjalan jadi "${again.spec.genre}".`);
  if (again.spec.goal !== spec.goal) problems.push(`Target ${spec.goal} dipaksa mesin menjadi ${again.spec.goal} — di luar rentang genre ${spec.genre}.`);
  if (again.spec.enemies.count !== spec.enemies.count) {
    problems.push(`${spec.enemies.count} musuh tidak akan muncul di genre ${spec.genre}; mesin menjalankan ${again.spec.enemies.count}.`);
  }
  const said = (spec.objective.match(/\d+/) || [])[0];
  checks.push(`tujuan: ${spec.objective.slice(0, 46)}`);
  if (said && Number(said) !== spec.goal) problems.push(`Tujuan menulis ${said} tetapi target mesin ${spec.goal} — pemain dijanjikan angka yang salah.`);

  const speed = Math.max(1, spec.player.speed);
  const radius = spec.world.size / 2;
  let need = 0;
  let how = '';
  if (spec.genre === 'runner') {
    need = spec.goal / speed;
    how = `${spec.goal} m ÷ ${speed} m/dtk`;
  } else if (spec.genre === 'race') {
    const lap = 2 * Math.PI * (radius * 0.62);
    need = (spec.goal * lap) / (speed * 0.8);
    how = `${spec.goal} putaran × ±${Math.round(lap)} m ÷ ±${Math.round(speed * 0.8)} m/dtk`;
  } else if (spec.genre === 'explore') {
    need = (spec.goal * radius * 0.62) / (speed * 0.7);
    how = `${spec.goal} kristal × ±${Math.round(radius * 0.62)} m ÷ ±${Math.round(speed * 0.7)} m/dtk`;
  } else {
    const per = spec.difficulty === 'gahar' ? 26 : spec.difficulty === 'santai' ? 14 : 18;
    need = spec.goal * per;
    how = `${spec.goal} gelombang × ±${per} dtk`;
  }
  checks.push(`${spec.genre} · target ${spec.goal} · ${spec.difficulty} · ${spec.world.theme} · ±${Math.round(need)} dtk (${how})`);
  if (spec.timeLimit > 0) {
    if (need > spec.timeLimit * 1.2) problems.push(`Menurut aritmetika dunianya, target ${spec.goal} butuh ±${Math.round(need)} dtk sedangkan batasnya ${spec.timeLimit} dtk — tujuan hampir pasti tidak tercapai.`);
    else checks.push(`batas waktu ${spec.timeLimit} dtk · sisa ±${Math.round(spec.timeLimit - need)} dtk`);
  } else if ((spec.genre === 'race' || spec.genre === 'explore') && /sebelum waktu habis/.test(spec.objective)) {
    problems.push('Tujuan menyebut "sebelum waktu habis" padahal timeLimit 0 — tidak ada waktu yang habis.');
  }

  const html = gameHtml(spec);
  checks.push(`berkas main mandiri ${Math.round(html.length / 1024)} KB`);
  if (!/^<!doctype html>/i.test(html)) problems.push('Berkas ekspor tidak dimulai dengan <!doctype html> — browser masuk mode quirks.');
  if (!/<title[^>]*>[^<]+<\/title>/i.test(html)) problems.push('Judul berkas ekspor kosong.');
  if (!/<meta[^>]+viewport/i.test(html)) problems.push('Berkas ekspor tidak punya viewport — rusak di layar HP.');
  if (!/var createGame = function/.test(html)) problems.push('Mesin game tidak ikut tertanam di berkas ekspor — HTML-nya tidak bisa dimainkan.');
  else if (html.length < 30_000) problems.push(`Berkas ekspor hanya ${html.length} byte — mesinnya terpotong.`);
  if (/<script[^>]+\bsrc\s*=/i.test(html)) problems.push('Berkas ekspor masih memanggil skrip luar — tidak bisa dibuka tanpa internet.');
  const closes = (html.match(/<\/script>/gi) || []).length;
  if (closes !== 1) problems.push(`${closes} penutup <script> ditemukan — kode mesin terpotong di tengahnya.`);
  const specLine = html.split('\n').find((l) => l.trim().startsWith('var SPEC ='));
  if (!specLine) problems.push('Kontrak game tidak tertulis di berkas ekspor.');
  else {
    try {
      const round = JSON.parse(specLine.trim().slice('var SPEC ='.length).replace(/;$/, '')) as GameSpec;
      if (round.genre !== spec.genre || round.goal !== spec.goal) problems.push('Kontrak di berkas ekspor berbeda dari spesifikasi yang diperiksa.');
      else checks.push('kontrak SPEC terbaca ulang dari berkas');
    } catch {
      problems.push('Blok SPEC di berkas ekspor bukan JSON yang sah.');
    }
  }

  return verdict(checks, problems);
}

export const checkGame = (g: SavedGame): CheckVerdict => gameVerdict(g.spec);
