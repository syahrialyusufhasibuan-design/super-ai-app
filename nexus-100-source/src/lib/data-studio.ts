import { matrixToCsv, parseCsv } from './file-forge';

export interface DataTable {
  columns: string[];
  rows: Record<string, string>[];
}

export interface ColumnProfile {
  name: string;
  filled: number;
  missing: number;
  unique: number;
  numeric: boolean;
  min?: number;
  max?: number;
  average?: number;
  sum?: number;
  top: { value: string; count: number }[];
}

export interface DataProfile {
  rows: number;
  columnCount: number;
  missingCells: number;
  duplicateRows: number;
  numericColumns: number;
  columns: ColumnProfile[];
}

export interface CleanOptions {
  trim: boolean;
  removeEmptyRows: boolean;
  removeDuplicates: boolean;
  dropEmptyColumns: boolean;
  fillMissing: boolean;
  fillValue: string;
}

export interface CleanResult {
  table: DataTable;
  removedRows: number;
  removedColumns: number;
  filledCells: number;
}

const MAX_ROWS = 5000;
const MAX_COLUMNS = 100;
const control = (value: string) => value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim();

function stringValue(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') return control(JSON.stringify(value));
  return control(String(value));
}

function uniqueHeaders(raw: unknown[]): { columns: string[]; renamed: number } {
  const used = new Map<string, number>();
  let renamed = 0;
  const columns = raw.slice(0, MAX_COLUMNS).map((value, index) => {
    const base = control(stringValue(value)) || `Kolom ${index + 1}`;
    const count = (used.get(base.toLowerCase()) ?? 0) + 1;
    used.set(base.toLowerCase(), count);
    if (count > 1) renamed += 1;
    return count === 1 ? base : `${base}_${count}`;
  });
  return { columns, renamed };
}

export function tableFromMatrix(matrix: string[][]): { table: DataTable; problems: string[] } {
  const problems: string[] = [];
  const cleaned = matrix.map((row) => row.map(stringValue)).filter((row) => row.some(Boolean));
  if (!cleaned.length) return { table: { columns: [], rows: [] }, problems: ['Data tidak memiliki baris yang bisa dibaca.'] };
  const { columns, renamed } = uniqueHeaders(cleaned[0]);
  if (renamed) problems.push(`${renamed} nama kolom duplikat diberi akhiran angka.`);
  if (cleaned.length - 1 > MAX_ROWS) problems.push(`Data dipotong menjadi ${MAX_ROWS.toLocaleString('id-ID')} baris pertama.`);
  if (cleaned[0].length > MAX_COLUMNS) problems.push(`Data dipotong menjadi ${MAX_COLUMNS} kolom pertama.`);
  const rows = cleaned.slice(1, MAX_ROWS + 1).map((row) =>
    Object.fromEntries(columns.map((column, index) => [column, row[index] ?? ''])),
  );
  return { table: { columns, rows }, problems };
}

export function tableFromJson(value: unknown): { table: DataTable; problems: string[] } {
  const source = Array.isArray(value)
    ? value
    : value && typeof value === 'object' && Array.isArray((value as { rows?: unknown[] }).rows)
      ? (value as { rows: unknown[] }).rows
      : value && typeof value === 'object'
        ? [value]
        : [];
  if (!source.length) return { table: { columns: [], rows: [] }, problems: ['JSON tidak memuat array objek data.'] };
  const objects = source.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object' && !Array.isArray(item));
  if (!objects.length) return { table: { columns: [], rows: [] }, problems: ['Setiap baris JSON harus berupa objek.'] };
  const keys = Array.from(new Set(objects.flatMap((item) => Object.keys(item))));
  return tableFromMatrix([keys, ...objects.map((item) => keys.map((key) => stringValue(item[key])))]);
}

export function parseDataText(source: string, filename = 'data.csv'): { table: DataTable; problems: string[] } {
  const text = source.replace(/^\uFEFF/, '').trim();
  if (!text) return { table: { columns: [], rows: [] }, problems: ['Berkas atau tempelan data kosong.'] };
  if (/\.json$/i.test(filename) || /^[\[{]/.test(text)) {
    try {
      return tableFromJson(JSON.parse(text));
    } catch (e) {
      return { table: { columns: [], rows: [] }, problems: [`JSON tidak valid: ${(e as Error).message}`] };
    }
  }
  return tableFromMatrix(parseCsv(text));
}

function numericValue(value: string): number | null {
  const text = value.trim();
  if (/^[+-]?0\d/.test(text)) return null;
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(text)) return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}

export function profileData(table: DataTable): DataProfile {
  const duplicateKeys = table.rows.map((row) => JSON.stringify(table.columns.map((column) => row[column] ?? '')));
  const duplicates = duplicateKeys.length - new Set(duplicateKeys).size;
  const profiles: ColumnProfile[] = table.columns.map((name) => {
    const values = table.rows.map((row) => row[name] ?? '');
    const filledValues = values.filter(Boolean);
    const missing = values.length - filledValues.length;
    const counts = new Map<string, number>();
    for (const value of filledValues) counts.set(value, (counts.get(value) ?? 0) + 1);
    const top = Array.from(counts, ([value, count]) => ({ value, count }))
      .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value, 'id-ID'))
      .slice(0, 8);
    const numbers = filledValues.map(numericValue).filter((value): value is number => value !== null);
    const numeric = filledValues.length > 0 && numbers.length >= Math.max(1, Math.ceil(filledValues.length * 0.8));
    return {
      name,
      filled: filledValues.length,
      missing,
      unique: counts.size,
      numeric,
      ...(numeric
        ? {
            min: Math.min(...numbers),
            max: Math.max(...numbers),
            average: numbers.reduce((sum, value) => sum + value, 0) / numbers.length,
            sum: numbers.reduce((sum, value) => sum + value, 0),
          }
        : {}),
      top,
    };
  });
  return {
    rows: table.rows.length,
    columnCount: table.columns.length,
    missingCells: profiles.reduce((sum, column) => sum + column.missing, 0),
    duplicateRows: duplicates,
    numericColumns: profiles.filter((column) => column.numeric).length,
    columns: profiles,
  };
}

export function cleanData(table: DataTable, options: CleanOptions): CleanResult {
  let rows = table.rows.map((row) =>
    Object.fromEntries(table.columns.map((column) => [column, options.trim ? control(row[column] ?? '') : row[column] ?? ''])),
  );
  let removedRows = 0;
  if (options.removeEmptyRows) {
    const before = rows.length;
    rows = rows.filter((row) => table.columns.some((column) => row[column] !== ''));
    removedRows += before - rows.length;
  }

  let columns = table.columns;
  let removedColumns = 0;
  if (options.dropEmptyColumns) {
    columns = columns.filter((column) => rows.some((row) => row[column] !== ''));
    removedColumns = table.columns.length - columns.length;
  }

  if (options.removeDuplicates) {
    const seen = new Set<string>();
    const before = rows.length;
    rows = rows.filter((row) => {
      const key = JSON.stringify(columns.map((column) => row[column] ?? ''));
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    removedRows += before - rows.length;
  }

  let filledCells = 0;
  if (options.fillMissing && options.fillValue) {
    rows = rows.map((row) =>
      Object.fromEntries(columns.map((column) => {
        if (row[column] !== '') return [column, row[column]];
        filledCells += 1;
        return [column, control(options.fillValue)];
      })),
    );
  }

  return { table: { columns, rows }, removedRows, removedColumns, filledCells };
}

export function tableToCsv(table: DataTable): string {
  return matrixToCsv([table.columns, ...table.rows.map((row) => table.columns.map((column) => row[column] ?? ''))]);
}

export function tableToJson(table: DataTable): string {
  return JSON.stringify(table.rows, null, 2);
}

const esc = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const fmt = (value: number) => Number.isInteger(value) ? String(value) : value.toLocaleString('id-ID', { maximumFractionDigits: 2 });

export function dataToHtml(table: DataTable, title = 'Laporan Data Lokal'): string {
  const profile = profileData(table);
  const chartColumn = profile.columns.find((column) => column.top.length > 1 && column.top[0].count > 1)
    ?? profile.columns.find((column) => column.top.length > 1)
    ?? profile.columns[0];
  const chart = chartColumn?.top.length
    ? `<section><h2>Nilai terbanyak: ${esc(chartColumn.name)}</h2><div class="bars">${chartColumn.top.map((item) => {
        const width = Math.max(4, Math.round((item.count / Math.max(1, chartColumn.top[0].count)) * 100));
        return `<div class="bar-row"><span>${esc(item.value || '(kosong)')}</span><i style="width:${width}%"></i><b>${item.count}</b></div>`;
      }).join('')}</div></section>`
    : '';
  const rows = table.rows.slice(0, 500).map((row) => `<tr>${table.columns.map((column) => `<td>${esc(row[column] ?? '')}</td>`).join('')}</tr>`).join('');
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>*{box-sizing:border-box}body{margin:0;background:#080b12;color:#e2e8f0;font:14px/1.6 system-ui}main{max-width:1200px;margin:auto;padding:28px 18px 70px}h1{margin:0 0 6px}h2{font-size:16px;margin-top:26px}.muted{color:#94a3b8}.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;margin:20px 0}.stat{padding:14px;border:1px solid #ffffff18;border-radius:12px;background:#101622}.stat b{display:block;font-size:22px;color:#67e8f9}.table-wrap{overflow:auto;border:1px solid #ffffff18;border-radius:12px}table{border-collapse:collapse;width:100%;font-size:12px}th,td{padding:8px 10px;border-bottom:1px solid #ffffff12;text-align:left;white-space:nowrap}th{background:#1e293b;position:sticky;top:0}.bars{display:grid;gap:7px}.bar-row{display:grid;grid-template-columns:minmax(90px,180px) 1fr 40px;gap:10px;align-items:center}.bar-row span{overflow:hidden;text-overflow:ellipsis}.bar-row i{display:block;height:10px;background:#22d3ee;border-radius:99px}.bar-row b{text-align:right;color:#94a3b8}@media(max-width:600px){.bar-row{grid-template-columns:90px 1fr 32px}}</style></head><body><main><h1>${esc(title)}</h1><p class="muted">Dibuat sepenuhnya di perangkat oleh SuperAI Studio.</p><div class="stats"><div class="stat"><b>${profile.rows}</b>baris</div><div class="stat"><b>${profile.columnCount}</b>kolom</div><div class="stat"><b>${profile.missingCells}</b>sel kosong</div><div class="stat"><b>${profile.duplicateRows}</b>baris duplikat</div><div class="stat"><b>${profile.numericColumns}</b>kolom angka</div></div>${chart}<h2>Pratinjau data${table.rows.length > 500 ? ' (500 baris pertama)' : ''}</h2><div class="table-wrap"><table><thead><tr>${table.columns.map((column) => `<th>${esc(column)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div></main></body></html>`;
}
