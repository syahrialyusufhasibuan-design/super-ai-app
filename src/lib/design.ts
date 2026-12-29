/**
 * Cetak biru desain: kontrak JSON dari model, diubah jadi panduan gaya yang bisa dilihat dan
 * diukur. Kontras warna dihitung dengan rumus WCAG sungguhan, jadi klaim "ramah pembaca"
 * diverifikasi, bukan dipercaya.
 */

export interface DesignTokens {
  bg: string;
  surface: string;
  primary: string;
  accent: string;
  text: string;
  muted: string;
  radius: number;
  space: number;
  font: string;
  scale: number;
}

export interface DesignScreen {
  name: string;
  purpose: string;
  sections: string[];
  components: string[];
}

export interface DesignComponentSpec {
  name: string;
  purpose: string;
  states: string[];
}

export interface DesignFlow {
  from: string;
  to: string;
  trigger: string;
}

export interface Blueprint {
  title: string;
  summary: string;
  audience: string;
  tokens: DesignTokens;
  screens: DesignScreen[];
  components: DesignComponentSpec[];
  flows: DesignFlow[];
  a11y: string[];
}

export interface ContrastRow {
  label: string;
  fg: string;
  bg: string;
  ratio: number;
  aa: boolean;
  aaLarge: boolean;
}

const HEX = /^#([0-9a-f]{6})$/i;

export const DEFAULT_TOKENS: DesignTokens = {
  bg: '#0B1020',
  surface: '#151B2E',
  primary: '#2563EB',
  accent: '#22D3EE',
  text: '#F1F5F9',
  muted: '#94A3B8',
  radius: 14,
  space: 8,
  font: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
  scale: 1.2,
};

const clamp = (v: unknown, lo: number, hi: number, dflt: number) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return dflt;
  return Math.min(hi, Math.max(lo, n));
};

const color = (v: unknown, dflt: string, label: string, problems: string[]) => {
  const s = String(v ?? '').trim();
  if (HEX.test(s)) return s.toLowerCase();
  if (/^#([0-9a-f]{3})$/i.test(s)) {
    const h = s.slice(1);
    return `#${h.split('').map((c) => c + c).join('').toLowerCase()}`;
  }
  if (s) problems.push(`Warna ${label} "${s}" bukan hex #RRGGBB; dipakai ${dflt}.`);
  return dflt;
};

export function cleanBlueprint(raw: unknown): { bp: Blueprint | null; problems: string[] } {
  const problems: string[] = [];
  const o = raw as Partial<Blueprint> | null;
  if (!o || typeof o !== 'object' || Array.isArray(o)) return { bp: null, problems: ['Balasan model bukan objek cetak biru.'] };
  const t = (o.tokens || {}) as Partial<DesignTokens>;

  const tokens: DesignTokens = {
    bg: color(t.bg, DEFAULT_TOKENS.bg, 'latar', problems),
    surface: color(t.surface, DEFAULT_TOKENS.surface, 'permukaan', problems),
    primary: color(t.primary, DEFAULT_TOKENS.primary, 'utama', problems),
    accent: color(t.accent, DEFAULT_TOKENS.accent, 'aksen', problems),
    text: color(t.text, DEFAULT_TOKENS.text, 'teks', problems),
    muted: color(t.muted, DEFAULT_TOKENS.muted, 'teks lembut', problems),
    radius: Math.round(clamp(t.radius, 0, 32, DEFAULT_TOKENS.radius)),
    space: Math.round(clamp(t.space, 2, 24, DEFAULT_TOKENS.space)),
    font: String(t.font || DEFAULT_TOKENS.font).slice(0, 120),
    scale: clamp(t.scale, 1.05, 1.4, DEFAULT_TOKENS.scale),
  };

  const screens = (Array.isArray(o.screens) ? o.screens : []).slice(0, 8).map((s, i) => ({
    name: String(s?.name || `Layar ${i + 1}`).slice(0, 40),
    purpose: String(s?.purpose || '').slice(0, 160),
    sections: (Array.isArray(s?.sections) ? s.sections : []).slice(0, 10).map((x) => String(x).slice(0, 60)),
    components: (Array.isArray(s?.components) ? s.components : []).slice(0, 12).map((x) => String(x).slice(0, 40)),
  }));
  if (!screens.length) problems.push('Tidak ada satu pun layar. Cetak biru tanpa layar tidak bisa dioper ke Studio Aplikasi.');

  const components = (Array.isArray(o.components) ? o.components : []).slice(0, 14).map((c, i) => ({
    name: String(c?.name || `Komponen ${i + 1}`).slice(0, 40),
    purpose: String(c?.purpose || '').slice(0, 140),
    states: (Array.isArray(c?.states) ? c.states : []).slice(0, 6).map((x) => String(x).slice(0, 24)),
  }));
  const thin = components.filter((c) => c.states.length < 2);
  if (thin.length) problems.push(`${thin.length} komponen punya kurang dari 2 state (mis. belum ada kondisi error/kosong).`);

  return {
    bp: screens.length
      ? {
          title: String(o.title || 'Cetak biru tanpa judul').slice(0, 70),
          summary: String(o.summary || '').slice(0, 320),
          audience: String(o.audience || '').slice(0, 160),
          tokens,
          screens,
          components,
          flows: (Array.isArray(o.flows) ? o.flows : []).slice(0, 10).map((f) => ({
            from: String(f?.from || '').slice(0, 40),
            to: String(f?.to || '').slice(0, 40),
            trigger: String(f?.trigger || '').slice(0, 60),
          })),
          a11y: (Array.isArray(o.a11y) ? o.a11y : []).slice(0, 10).map((x) => String(x).slice(0, 200)),
        }
      : null,
    problems,
  };
}

/** Rumus WCAG 2.x: luminansi relatif lalu rasio kontras. Angka ini yang menentukan lulus/gagal. */
export function contrast(fg: string, bg: string): number {
  const lum = (hex: string) => {
    const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
    return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  };
  const a = lum(fg);
  const b = lum(bg);
  const [hi, lo] = a > b ? [a, b] : [b, a];
  return (hi + 0.05) / (lo + 0.05);
}

/** Pasangan kontras yang benar-benar dipakai antarmuka. */
export function contrastPairs(t: DesignTokens): ContrastRow[] {
  const rows: [string, string, string][] = [
    ['Teks di atas latar', t.text, t.bg],
    ['Teks di atas kartu', t.text, t.surface],
    ['Teks lembut di atas latar', t.muted, t.bg],
    ['Teks lembut di atas kartu', t.muted, t.surface],
    ['Teks putih di atas tombol utama', '#FFFFFF', t.primary],
    ['Teks gelap di atas tombol utama', '#0B1020', t.primary],
    ['Aksen di atas kartu', t.accent, t.surface],
  ];
  return rows.map(([label, fg, bg]) => {
    const ratio = contrast(fg, bg);
    return { label, fg, bg, ratio: Math.round(ratio * 100) / 100, aa: ratio >= 4.5, aaLarge: ratio >= 3 };
  });
}

export function auditBlueprint(bp: Blueprint): { rows: ContrastRow[]; failing: ContrastRow[] } {
  const rows = contrastPairs(bp.tokens);
  return { rows, failing: rows.filter((r) => !r.aa) };
}

/** Token sebagai CSS variables + reset kecil; blok ini yang dioper ke Studio Aplikasi. */
export function tokensCss(t: DesignTokens): string {
  const step = (n: number) => `${Math.round(t.space * n) * 10}px`;
  return [
    ':root{',
    `--bg:${t.bg};--surface:${t.surface};--primary:${t.primary};--accent:${t.accent};--text:${t.text};--muted:${t.muted};`,
    `--radius:${t.radius}px;--space:${t.space}px;--font:${t.font};--scale:${t.scale};`,
    `--s1:${step(0.5)};--s2:${step(1)};--s3:${step(2)};--s4:${step(3)};`,
    `--fs-sm:${(13 / t.scale).toFixed(1)}px;--fs-body:13px;--fs-lg:${(13 * t.scale).toFixed(1)}px;--fs-xl:${(13 * t.scale * t.scale).toFixed(1)}px;--fs-2xl:${(13 * t.scale * t.scale * t.scale).toFixed(1)}px;`,
    '}',
    `body{margin:0;background:var(--bg);color:var(--text);font:400 var(--fs-body)/1.55 var(--font)}`,
    `.card{background:var(--surface);border-radius:var(--radius);padding:var(--s3)}`,
    `.btn{background:var(--primary);color:#fff;border:0;border-radius:calc(var(--radius) - 4px);padding:var(--s2) var(--s3);font:600 var(--fs-body) var(--font);min-height:44px}`,
  ].join('\n');
}

const esc = (s: unknown) =>
  String(s ?? '')
    .replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);

/** Panduan gaya berdiri sendiri: swatch, skala huruf, pengukur ruang, wireframe per layar, state komponen, hasil audit kontras. */
export function blueprintHtml(bp: Blueprint): string {
  const t = bp.tokens;
  const audit = auditBlueprint(bp);
  const swatches = (['bg', 'surface', 'primary', 'accent', 'text', 'muted'] as const)
    .map((k) => `<div class="sw"><i style="background:${t[k]}"></i><b>${k}</b><span>${t[k]}</span></div>`)
    .join('');
  const type = [
    ['2xl', `var(--fs-2xl)`],
    ['xl', 'var(--fs-xl)'],
    ['lg', 'var(--fs-lg)'],
    ['body', 'var(--fs-body)'],
    ['sm', 'var(--fs-sm)'],
  ]
    .map(([n, v]) => `<p style="font-size:${v};margin:6px 0"><b style="color:var(--muted);font-size:11px">huruf ${n}</b><br>Teks contoh untuk layar pelayanan</p>`)
    .join('');
  const spacing = [1, 2, 3, 4]
    .map((n) => `<span style="display:inline-block;width:${Math.round(t.space * n) * 10}px;height:18px;background:var(--accent);opacity:.65;border-radius:3px;margin-right:8px"></span>`)
    .join('');
  const screens = bp.screens
    .map(
      (s) => `<div class="scr"><h4>${esc(s.name)}</h4><p class="pu">${esc(s.purpose)}</p><div class="wire">
${s.sections.map((x) => `<em>${esc(x)}</em>`).join('') || '<em>(tanpa bagian)</em>'}
</div><p class="ch">${s.components.map((c) => `<i>${esc(c)}</i>`).join('') || '<i>belum ada komponen</i>'}</p></div>`,
    )
    .join('');
  const comps = bp.components
    .map(
      (c) => `<div class="cmp"><b>${esc(c.name)}</b><p>${esc(c.purpose)}</p><div>${(c.states.length ? c.states : ['default'])
        .map((st) => `<u class="${/error|danger|disabled|kosong/i.test(st) ? 'warn' : ''}">${esc(st)}</u>`)
        .join('')}</div></div>`,
    )
    .join('');
  const flows = bp.flows.map((f) => `<li><b>${esc(f.from)}</b> → <b>${esc(f.to)}</b> <span>${esc(f.trigger)}</span></li>`).join('');
  const rows = audit.rows
    .map(
      (r) =>
        `<tr><td>${esc(r.label)}</td><td><i class="dot" style="background:${r.fg}"></i>${r.fg}<i class="dot" style="background:${r.bg}"></i>${r.bg}</td><td>${r.ratio.toFixed(2)}</td><td>${
          r.aa ? 'lulus AA' : r.aaLarge ? 'hanya huruf besar' : 'gagal'
        }</td></tr>`,
    )
    .join('');

  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(bp.title)}</title><style>
${tokensCss(t)}
*{box-sizing:border-box}
main{max-width:980px;margin:0 auto;padding:var(--s3)}
h1{font-size:var(--fs-2xl);margin:0 0 4px}
h2{font-size:var(--fs-lg);margin:var(--s3) 0 var(--s2);color:var(--muted);text-transform:uppercase;letter-spacing:.06em;font-weight:600}
h3{font-size:var(--fs-xl);margin:0 0 6px}
.grid{display:grid;gap:var(--s2)}
.g3{grid-template-columns:repeat(auto-fill,minmax(150px,1fr))}
.g2{grid-template-columns:repeat(auto-fill,minmax(280px,1fr))}
.sw{background:var(--surface);border-radius:var(--radius);padding:10px;display:flex;flex-direction:column;gap:6px}
.sw i{height:44px;border-radius:8px;border:1px solid rgba(127,127,127,.3)}
.sw span{color:var(--muted);font-size:11px}
.wire{background:var(--surface);border:1px dashed rgba(127,127,127,.35);border-radius:var(--radius);padding:8px;display:flex;flex-direction:column;gap:6px;min-height:120px}
.wire em{background:rgba(127,127,127,.16);border-radius:6px;padding:6px 8px;font-style:normal;font-size:12px}
.scr{background:var(--surface);border-radius:var(--radius);padding:var(--s2)}
.scr .pu{color:var(--muted);font-size:12px;margin:0 0 8px}
.ch{display:flex;flex-wrap:wrap;gap:4px;margin:8px 0 0;padding:0}
.ch i{background:rgba(127,127,127,.18);border-radius:999px;padding:2px 8px;font-style:normal;font-size:11px}
.cmp{background:var(--surface);border-radius:var(--radius);padding:var(--s2)}
.cmp p{color:var(--muted);font-size:12px}
.cmp div{display:flex;flex-wrap:wrap;gap:4px}
.cmp u{text-decoration:none;font-size:11px;border-radius:999px;padding:3px 8px;background:var(--primary);color:#fff}
.cmp u.warn{background:transparent;color:var(--accent);border:1px solid var(--accent)}
table{width:100%;border-collapse:collapse;background:var(--surface);border-radius:var(--radius);overflow:hidden}
th,td{text-align:left;padding:8px;font-size:12px;border-bottom:1px solid rgba(127,127,127,.18)}
.dot{display:inline-block;width:12px;height:12px;border-radius:3px;border:1px solid rgba(127,127,127,.4);margin:0 4px 0 0;vertical-align:middle}
ul{margin:0;padding-left:18px}
li{font-size:12px;margin:4px 0}
li span{color:var(--muted)}
.note{font-size:12px;color:var(--muted)}
</style></head><body><main>
<h1>${esc(bp.title)}</h1>
<p class="note">${esc(bp.summary)}${bp.audience ? `<br>Untuk: ${esc(bp.audience)}` : ''}</p>
<h2>Palet</h2><div class="grid g3">${swatches}</div>
<h2>Skala huruf (rasio ${t.scale})</h2><div class="card">${type}</div>
<h2>Irisan ruang (basis ${t.space}px, kelipatan 10)</h2><div class="card">${spacing}</div>
<h2>Sudut membulat ${t.radius}px</h2><div class="card"><i style="display:inline-block;width:74px;height:74px;background:var(--primary);border-radius:${t.radius}px"></i></div>
<h2>Layar</h2><div class="grid g2">${screens}</div>
<h2>Komponen & state</h2><div class="grid g2">${comps || '<p class="note">Model belum mengirim komponen.</p>'}</div>
<h2>Alur</h2><ul>${flows || '<li class="note">Belum ada alur.</li>'}</ul>
<h2>Audit kontras WCAG</h2>
<table><thead><tr><th>Pasangan</th><th>Warna</th><th>Rasio</th><th>Putusan</th></tr></thead><tbody>${rows}</tbody></table>
<p class="note">${audit.failing.length ? `${audit.failing.length} pasangan di bawah 4.5:1. Gelapkan atau terangkan warnanya sebelum kodenya ditulis.` : 'Semua pasangan lolos AA 4.5:1.'}</p>
<h2>Catatan aksesibilitas</h2><ul>${bp.a11y.map((a) => `<li>${esc(a)}</li>`).join('') || '<li class="note">Belum ada catatan.</li>'}</ul>
</main></body></html>`;
}

/** Teks siap-tempel untuk Studio Aplikasi: blueprint + kontrak CSS dijadikan satu instruksi. */
export function handoffPrompt(bp: Blueprint): string {
  return [
    `Bangun aplikasi web bahasa Indonesia berjudul "${bp.title}".`,
    bp.audience ? `Pengguna sasaran: ${bp.audience}.` : '',
    bp.summary ? `Ringkasan: ${bp.summary}` : '',
    '',
    'Pakai token desain ini apa adanya (jangan ganti warna atau sudut):',
    tokensCss(bp.tokens),
    '',
    'Layar yang wajib ada:',
    ...bp.screens.flatMap((s) => [
      `- ${s.name}: ${s.purpose} | bagian: ${s.sections.join(', ') || '-'}`,
      `  komponen: ${s.components.join(', ') || '-'}`,
    ]),
    '',
    'Komponen dan state yang harus berfungsi:',
    ...bp.components.map((c) => `- ${c.name}: ${c.purpose} (state: ${c.states.join(', ') || 'default'})`),
    '',
    bp.flows.length ? `Alur: ${bp.flows.map((f) => `${f.from} -> ${f.to} (${f.trigger})`).join('; ')}` : '',
    '',
    `Aksesibilitas: ${bp.a11y.join('; ') || 'jaga kontras dan target sentuh minimal 44px'}.`,
    'Data harus bertahan lewat localStorage, ada validasi input, dan ada keadaan kosong serta error yang terlihat.',
  ]
    .filter(Boolean)
    .join('\n');
}
