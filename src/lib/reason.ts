/**
 * Penalaran ber-verifier: model menyusun rencana + satu fungsi JavaScript, lalu fungsi itu
 * dijalankan sungguhan dan hasilnya dibandingkan dengan jawaban yang model hitung sendiri.
 *
 * Yang bikin modul ini bukan sekadar "minta AI berpikir keras": klaim numerik diuji dengan
 * komputasi nyata di Web Worker (lihat reason-run.ts). Kalau kodenya salah, yang ketahuan
 * adalah kodenya, bukan percakapannya.
 */

export interface ReasonCase {
  name: string;
  input: unknown;
  expect?: unknown;
}

export interface ReasonTask {
  title: string;
  goal: string;
  steps: string[];
  code: string;
  cases: ReasonCase[];
}

export interface CaseResult {
  name: string;
  pass: boolean;
  expect?: string;
  got?: string;
  ms: number;
  error?: string;
}

export interface RunReport {
  results: CaseResult[];
  logs: string[];
  ok: boolean;
  timedOut: boolean;
  error?: string;
}

const MAX_CODE = 6_000;
const MAX_CASES = 8;

/** Ambil satu `function solve(...) { ... }` dari jawaban model, termasuk bila dilingkupi payung kode. */
export function extractSolve(code: string): { fn: string; problem?: string } {
  let src = String(code || '').trim();
  src = src.replace(/^```[a-z]*\s*/i, '').replace(/\s*```$/i, '').trim();
  const start = src.search(/function\s+solve\s*\(/i);
  if (start < 0) {
    // Model kadang memberi fungsi panah atau `const solve = ...`; masih bisa dipakai asal namanya solve.
    const arrow = /^(?:export\s+)?(?:const|let|var)\s+solve\s*=\s*(?:async\s*)?\([^)]*\)\s*=>/i.exec(src);
    if (!arrow) return { fn: '', problem: 'Kode tidak memuat `function solve(input)`. Tulis ulang fungsi utuh.' };
    return { fn: src };
  }
  let i = src.indexOf('{', start);
  if (i < 0) return { fn: '', problem: 'Kurung buka fungsi tidak ditemukan.' };
  let depth = 0;
  let inStr: string | null = null;
  let esc = false;
  for (let k = i; k < src.length; k++) {
    const ch = src[k];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === inStr) inStr = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      inStr = ch;
      continue;
    }
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return { fn: src.slice(start, k + 1) };
    }
  }
  return { fn: '', problem: 'Fungsi solve belum ditutup dengan kurung kurawal; penulisannya terpotong.' };
}

/** Sanitasi kontrak: dipaksa cukup kecil untuk dijalankan dan kasusujinya benar-benar JSON. */
export function cleanTask(raw: unknown): { task: ReasonTask | null; problems: string[] } {
  const problems: string[] = [];
  const o = raw as Partial<ReasonTask> | null;
  if (!o || typeof o !== 'object' || Array.isArray(o)) return { task: null, problems: ['Balasan model bukan objek kontrak penalaran.'] };

  const { fn, problem } = extractSolve(String(o.code || ''));
  if (problem) problems.push(problem);
  if (fn.length > MAX_CODE) problems.push(`Kode fungsi ${fn.length} karakter, melewati batas ${MAX_CODE}. Perpendek logikanya.`);

  const steps = (Array.isArray(o.steps) ? o.steps : []).slice(0, 12).map((s) => String(s ?? '').trim().slice(0, 300)).filter(Boolean);
  if (!steps.length) problems.push('Tidak ada langkah penalaran yang ditulis.');

  const cases: ReasonCase[] = (Array.isArray(o.cases) ? o.cases : []).slice(0, MAX_CASES).map((c, i) => {
    const name = String(c?.name || `Kasus ${i + 1}`).slice(0, 90);
    let input: unknown = c?.input;
    if (typeof input === 'string') {
      const t = input.trim();
      // Model sering menuliskan input sebagai teks JSON. Diperbaiki di sini supaya tidak perlu satu jatah kuota lagi.
      if (/^[[{"]/.test(t) || /^(?:true|false|null|-?\d+(?:\.\d+)?)$/.test(t)) {
        try {
          input = JSON.parse(t);
        } catch {
          /* biarkan sebagai string biasa */
        }
      }
    }
    if (!hasJsonShape(input)) problems.push(`Input "${name}" tidak bisa diubah jadi JSON; kasus ini dilewati.`);
    return { name, input, expect: c?.expect };
  });

  if (!cases.length) problems.push('Tidak ada kasus uji. Penalaran tanpa angka yang bisa diperiksa tidak bisa disebut terbukti.');
  const unchecked = cases.filter((c) => c.expect === undefined).length;
  if (unchecked) problems.push(`${unchecked} dari ${cases.length} kasus tidak punya nilai harapan; hasilnya hanya ditampilkan, tidak dibuktikan.`);

  if (problems.length && !fn) return { task: null, problems };

  return {
    task: {
      title: String(o.title || 'Soal tanpa judul').slice(0, 80),
      goal: String(o.goal || '').slice(0, 400),
      steps,
      code: fn,
      cases: cases.filter((c) => hasJsonShape(c.input)),
    },
    problems,
  };
}

/** Nilai yang aman dikirim ke worker lewat structured clone dan bisa dibandingkan. */
export function hasJsonShape(v: unknown): boolean {
  if (v === null || ['string', 'number', 'boolean'].includes(typeof v)) return Number.isFinite(v as number) || typeof v !== 'number';
  if (Array.isArray(v)) return v.every(hasJsonShape);
  if (typeof v === 'object') {
    try {
      JSON.stringify(v);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Persamaan longgar: angka boleh meleset 1e-6 relatif, kunci objek tidak peka urutan,
 * string dibandingkan setelah dipangkas. Ini supaya "0.333333" vs 1/3 tidak dinyatakan gagal.
 */
export function looseEqual(a: unknown, b: unknown, tol = 1e-6): boolean {
  if (typeof a === 'number' && typeof b === 'number') {
    if (!Number.isFinite(a) || !Number.isFinite(b)) return a === b;
    return Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b));
  }
  if (typeof a === 'string' || typeof b === 'string') return String(a ?? '').trim() === String(b ?? '').trim();
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => looseEqual(x, b[i], tol));
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const ka = Object.keys(a as object);
    const kb = Object.keys(b as object);
    if (ka.length !== kb.length) return false;
    return ka.every((k) => looseEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], tol));
  }
  return a === b;
}

export const fmtVal = (v: unknown): string => {
  if (typeof v === 'string') return v.length > 120 ? `${v.slice(0, 117)}…` : v;
  try {
    const s = JSON.stringify(v);
    return s === undefined ? String(v) : s.length > 160 ? `${s.slice(0, 157)}…` : s;
  } catch {
    return String(v);
  }
};

/** Ringkasan untuk prompt perbaikan: laporan kegagalan yang dibaca model, bukan untuk pengguna. */
export function describeFailures(task: ReasonTask, report: RunReport): string {
  const lines: string[] = [];
  if (report.timedOut) lines.push('Eksekusi dihentikan karena melebihi batas waktu (kemungkinan perulangan tanpa akhir).');
  if (report.error) lines.push(`Fungsi gagal dimuat: ${report.error}`);
  for (const r of report.results.filter((x) => !x.pass)) {
    if (r.error) lines.push(`${r.name}: GALAT ${r.error}`);
    else lines.push(`${r.name}: dapat ${r.got}, seharusnya ${r.expect}`);
  }
  for (const l of report.logs.slice(-6)) lines.push(`log: ${l}`);
  return (
    `\n\nLAPORAN VERIFIKASI untuk «${task.title}»:\n${lines.join('\n')}\n\n` +
    'PERBAIKI AKAR MASALAHNYA lalu kirim JSON kontrak yang sama strukturnya dengan kode fungsi utuh. ' +
    'Jangan hanya menjelaskan; jangan memotong kode.'
  );
}

/** Preset soal yang langsung berguna, tanpa menunggu model. */
export const PRESETS: { label: string; prompt: string }[] = [
  { label: 'Selisih hari kerja', prompt: 'Hitung banyaknya hari kerja (Senin-Jumat, tanpa akhir pekan) antara dua tanggal, dan bulatkan anggaran yang tersebar merata per hari kerja.' },
  { label: 'Rata-rata & median', prompt: 'Dari daftar nilai warga, hitung rata-rata, median, dan selisih terbesar terhadap rata-rata.' },
  { label: 'Pembagian bantuan', prompt: 'Bagikan sejumlah paket bantuan ke beberapa desa secara proporsional dengan penduduk, sisa paket diberikan ke desa terbesar.' },
  { label: 'Angsuran', prompt: 'Hitung angsuran tetap bulanan dari pokok, suku bunga per tahun, dan jumlah bulan (metode anuitas).' },
  { label: 'Validasi NIK & telepon', prompt: 'Periksa format nomor telepon Indonesia dan panjang NIK, kembalikan daftar kesalahan per baris data.' },
];

/** `</script>` di dalam kode atau data JSON akan menutup tag lebih dulu; diinikan dengan escape. */
const inlineSafe = (s: string) => s.replace(/<\/(script|style)/gi, '<\\/$1');

/**
 * Halaman mandiri: kontrak penalaran + verifikasinya bisa dijalankan ulang di browser mana pun
 * tanpa aplikasi ini. Angka dihitung ulang, tidak menampilkan hasil lama yang sudah disimpan.
 */
export function planHtml(task: ReasonTask): string {
  const steps = task.steps.map((s) => `<li>${escapeHtml(s)}</li>`).join('');
  const cases = inlineSafe(JSON.stringify(task.cases));
  return `<!DOCTYPE html>
<html lang="id"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Penalaran: ${escapeHtml(task.title)}</title>
<style>
body{margin:0;padding:24px;background:#090B10;color:#E2E8F0;font:14px/1.6 system-ui,sans-serif}
main{max-width:820px;margin:0 auto}h1{font-size:19px;margin:0 0 4px}h2{font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#71717A;margin:24px 0 8px}
p.goal{color:#CBD5E1;font-size:13px;margin:0}ol{margin:0;padding-left:20px;font-size:13px;color:#D4D4D8}
table{width:100%;border-collapse:collapse;font-size:12px}th,td{text-align:left;padding:7px 8px;border-bottom:1px solid rgba(255,255,255,.07);vertical-align:top}
th{color:#71717A;font-weight:500}td.n{white-space:nowrap}
.pass{color:#6EE7B7}.fail{color:#FDA4AF}.warn{color:#FCD34D}
pre{background:rgba(0,0,0,.4);padding:10px;border-radius:10px;overflow:auto;font-size:11px;color:#D4D4D8}
#ring{padding:8px 12px;border-radius:10px;font-size:13px}
.b{background:rgba(16,185,129,.12);color:#6EE7B7}.r{background:rgba(244,63,94,.12);color:#FDA4AF}
</style></head><body><main>
<h1>${escapeHtml(task.title)}</h1>
<p class="goal">${escapeHtml(task.goal)}</p>
<h2>Rencana</h2><ol>${steps}</ol>
<h2>Verifikasi ulang di perangkat ini</h2>
<div id="ring">Menjalankan…</div>
<table><thead><tr><th>Kasus</th><th>Masukan</th><th>Harapan</th><th>Didapat</th><th>Hasil</th></tr></thead><tbody id="isi"></tbody></table>
<h2>Fungsi solve</h2><pre>${escapeHtml(task.code)}</pre>
<p style="color:#71717A;font-size:11px">Dibuat SuperAI Studio — Reason Lab. Hasil di atas dihitung saat halaman ini dibuka, bukan disalin dari log lama.</p>
</main>
<script>
var CASES = ${cases};
${inlineSafe(task.code)}
function lepas(s){try{return JSON.parse(s)}catch(e){return s}}
function sama(a,b,tol){tol=1e-6;
 if(typeof a==='number'&&typeof b==='number'){if(!isFinite(a)||!isFinite(b))return a===b;return Math.abs(a-b)<=tol*Math.max(1,Math.abs(a),Math.abs(b));}
 if(typeof a==='string'||typeof b==='string')return String(a==null?'':a).trim()===String(b==null?'':b).trim();
 if(Array.isArray(a)&&Array.isArray(b))return a.length===b.length&&a.every(function(x,i){return sama(x,b[i],tol);});
 if(a&&b&&typeof a==='object'&&typeof b==='object'){var ka=Object.keys(a),kb=Object.keys(b);
  if(ka.length!==kb.length)return false;return ka.every(function(k){return sama(a[k],b[k],tol);});}
 return a===b;}
function tampil(v){if(typeof v==='string')return v;try{var s=JSON.stringify(v);return s===undefined?String(v):s;}catch(e){return String(v);}}
var isi=document.getElementById('isi'),ring=document.getElementById('ring'),lulus=0,cek=0;
if(typeof solve!=='function'){ring.className='r';ring.textContent='Berkas ini tidak mendefinisikan function solve(input).';}
else CASES.forEach(function(c){
 var got,galat='',mulai=performance.now();
 try{got=solve(leaps(c.input));}catch(e){galat=String(e&&e.message||e);}
 var ada=c.expect!==undefined,ok=!galat&&ada&&sama(got,c.expect);
 if(galat)ok=false;
 if(ada){cek++;if(ok)lulus++;}
 var tr=document.createElement('tr');
 tr.innerHTML='<td class="n"></td><td></td><td></td><td></td><td class="'+(galat?'fail':!ada?'warn':ok?'pass':'fail')+'"></td>';
 var td=tr.getElementsByTagName('td');
 td[0].textContent=c.name;td[1].textContent=tampil(c.input).slice(0,160);
 td[2].textContent=ada?tampil(c.expect).slice(0,160):'-';
 td[3].textContent=galat?('GALAT: '+galat):tampil(got).slice(0,160);
 td[4].textContent=galat?'galat':!ada?'tanpa harapan':ok?'lulus':'gagal';
 td[3].title='('+Math.round(performance.now()-mulai)+' ms)';
 isi.appendChild(tr);});
if(typeof solve==='function'){ring.className=lulus===cek&&cek?'b':'r';
 ring.textContent=cek?lulus+'/'+cek+' kasus terbukti'+(lulus===cek?'':' — ada angka yang tidak cocok'):'Tidak ada nilai harapan; hasil hanya ditampilkan, tidak dibuktikan.';}
</script></body></html>`;
}

const escapeHtml = (s: string) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
