import type { HasilPeriksa } from './health';
import { workspaceKey } from './profiles';

const KEY = 'superai.health-report.v1';

export interface HealthReport {
  v: 1;
  at: number;
  results: HasilPeriksa[];
}

export function loadHealthReport(): HealthReport | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(workspaceKey(KEY));
    if (!raw) return null;
    const value = JSON.parse(raw) as HealthReport;
    return value?.v === 1 && Array.isArray(value.results) ? value : null;
  } catch {
    return null;
  }
}

export function saveHealthReport(results: HasilPeriksa[]): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(workspaceKey(KEY), JSON.stringify({ v: 1, at: Date.now(), results } satisfies HealthReport));
}

export function healthReportJson(results: HasilPeriksa[]): string {
  return JSON.stringify({ v: 1, at: Date.now(), results }, null, 2);
}

function esc(value: unknown): string {
  return String(value ?? '').replace(/[&<>\"']/g, (char) => {
    if (char === '&') return '&amp;';
    if (char === '<') return '&lt;';
    if (char === '>') return '&gt;';
    if (char === '\"') return '&quot;';
    return '&#39;';
  });
}

export function healthReportHtml(results: HasilPeriksa[]): string {
  const ok = results.filter((item) => item.status === 'ok').length;
  const gagal = results.filter((item) => item.status === 'gagal').length;
  const lewati = results.filter((item) => item.status === 'lewati').length;
  const rows = results.map((item) => `<article class=\"item ${item.status}\"><h3>${esc(item.status.toUpperCase())} · ${esc(item.label)}</h3><p>${esc(item.detail)}</p>${item.petunjuk ? `<p class=\"hint\">Saran: ${esc(item.petunjuk)}</p>` : ''}${item.berkas?.length ? `<p class=\"files\">Berkas: ${esc(item.berkas.join(', '))}</p>` : ''}<small>${Math.round(item.ms)} ms</small></article>`).join('');
  return `<!doctype html><html lang=\"id\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>Laporan Kesehatan SuperAI Studio</title><style>*{box-sizing:border-box}body{margin:0;background:#080b12;color:#e2e8f0;font:14px/1.6 system-ui}main{max-width:980px;margin:auto;padding:28px 18px 60px}h1{margin:0 0 6px}.muted{color:#94a3b8}.stats{display:flex;gap:10px;margin:20px 0}.stat{flex:1;padding:14px;border:1px solid #ffffff18;border-radius:12px;background:#101622}.stat b{display:block;font-size:24px}.ok h3{color:#6ee7b7}.gagal h3{color:#fda4af}.lewati h3{color:#fcd34d}.item{margin:10px 0;padding:14px;border:1px solid #ffffff12;border-radius:12px;background:#101622}.item h3{margin:0;font-size:14px}.item p{margin:6px 0;white-space:pre-wrap}.hint{color:#67e8f9}.files,small{color:#64748b;font-size:11px}@media print{body{background:#fff;color:#111}.item,.stat{border-color:#ccc;background:#fff}}</style></head><body><main><h1>Laporan Kesehatan SuperAI Studio</h1><p class=\"muted\">Dibuat ${esc(new Date().toLocaleString('id-ID'))} · pemeriksaan berjalan di perangkat</p><div class=\"stats\"><div class=\"stat ok\"><b>${ok}</b>lulus</div><div class=\"stat gagal\"><b>${gagal}</b>gagal</div><div class=\"stat lewati\"><b>${lewati}</b>dilewati</div></div>${rows}</main></body></html>`;
}
