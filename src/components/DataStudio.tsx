'use client';

import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Database,
  Download,
  FileJson,
  FileSpreadsheet,
  Loader2,
  Search,
  Sparkles,
  Table2,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import { WorkspaceAttachmentDock, useWorkspaceAttachments } from '@/components/WorkspaceAttachments';
import { useStudioSendResult } from '@/components/SendToServiceBar';
import { usePromptSeed } from '@/lib/hooks';
import { useStudioUndo } from '@/lib/studio-undo';
import type { PromptSeed } from '@/lib/types';
import { attachmentName } from '@/lib/attachments';
import { download } from '@/lib/store';
import { formatBytes } from '@/lib/storage-meter';
import { kantorKeBaris, type Sheet } from '@/lib/office-doc';
import {
  cleanData,
  dataToHtml,
  parseDataText,
  profileData,
  tableFromMatrix,
  tableToCsv,
  tableToJson,
  type CleanOptions,
  type DataTable,
} from '@/lib/data-studio';
import type { PickedAttachment } from '@/lib/attachments';

const SAMPLE = `Nama,NIK,Usia,Kota,Jenis Bantuan\nRina,000123,30,Nias Selatan,Sembako\nBudi,000124,25,Kabupaten Nias,Biaya Pendidikan\nSari,000125,41,Nias Utara,Sembako\nRina,000123,30,Nias Selatan,Sembako\n,,28,Nias Selatan,\nDewi,000127,35,Nias Barat,Biaya Kesehatan`;

const DEFAULT_CLEAN: CleanOptions = {
  trim: true,
  removeEmptyRows: true,
  removeDuplicates: true,
  dropEmptyColumns: false,
  fillMissing: false,
  fillValue: '-',
};

const fileSafe = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'data';
const extOf = (name: string) => (name.split('.').pop() || '').toLowerCase();
const supported = (item: PickedAttachment) => ['csv', 'tsv', 'json', 'txt', 'xlsx', 'ods'].includes(extOf(item.path || item.file.name));
const fmt = (value?: number) => value === undefined ? '—' : Number.isInteger(value) ? String(value) : value.toLocaleString('id-ID', { maximumFractionDigits: 2 });

export default function DataStudio({ seed, onSeedApplied }: { seed?: PromptSeed | null; onSeedApplied?: () => void } = {}) {
  const { pushUndo } = useStudioUndo();
  const [panduan, setPanduan] = useState('');
  usePromptSeed(seed, setPanduan, onSeedApplied);
  const { attachments } = useWorkspaceAttachments();
  const [table, setTable] = useState<DataTable | null>(null);
  const [original, setOriginal] = useState<DataTable | null>(null);
  const [sourceName, setSourceName] = useState('data-lokal');
  const [paste, setPaste] = useState('');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [clean, setClean] = useState<CleanOptions>(DEFAULT_CLEAN);
  const [chartColumn, setChartColumn] = useState('');
  const [sheets, setSheets] = useState<Sheet[]>([]);
  const [sheetIndex, setSheetIndex] = useState(0);

  const profile = useMemo(() => table ? profileData(table) : null, [table]);
  const chart = profile?.columns.find((column) => column.name === chartColumn) ?? profile?.columns[0];
  const filteredRows = useMemo(() => {
    if (!table) return [];
    const q = query.trim().toLowerCase();
    if (!q) return table.rows.slice(0, 100);
    return table.rows.filter((row) => table.columns.some((column) => row[column].toLowerCase().includes(q))).slice(0, 100);
  }, [table, query]);
  const dataAttachments = attachments.filter(supported);

  useStudioSendResult({
    studio: 'data',
    title: `Data ${sourceName}`,
    brief: panduan.slice(0, 4000) || sourceName,
    fileName: `${fileSafe(sourceName)}.json`,
    mime: 'application/json',
    content: table
      ? JSON.stringify({ source: sourceName, columns: table.columns, rows: filteredRows, total: table.rows.length }, null, 2)
      : '',
  });

  const terapkanTabel = (next: DataTable, name: string, problems: string[] = [], sheetList: Sheet[] = [], activeSheet = 0) => {
    if (!next.columns.length) {
      setError(problems.join(' ') || 'Tidak ada kolom yang bisa dibaca.');
      return;
    }
    setTable(next);
    setOriginal(next);
    setSourceName(name);
    setChartColumn(next.columns[0]);
    setSheets(sheetList);
    setSheetIndex(activeSheet);
    setQuery('');
    setError('');
    setNote(problems.length ? problems.join(' ') : `${next.rows.length.toLocaleString('id-ID')} baris dan ${next.columns.length} kolom siap dianalisis.`);
  };

  const muatLampiran = async (item: PickedAttachment) => {
    const ext = extOf(item.path || item.file.name);
    setBusy(item.path);
    setError('');
    setNote('');
    try {
      if (ext === 'xlsx' || ext === 'ods') {
        const list = await kantorKeBaris(new Uint8Array(await item.file.arrayBuffer()), item.file.name);
        const first = list[0];
        if (!first) throw new Error('Lembar kerja tidak memuat data.');
        const parsed = tableFromMatrix(first.rows);
        terapkanTabel(parsed.table, item.path, [
          ...parsed.problems,
          list.length > 1 ? `${list.length} lembar ditemukan: ${list.map((sheet) => sheet.nama).join(', ')}. Pilih lembar lain di bawah.` : '',
        ].filter(Boolean), list);
      } else {
        const parsed = parseDataText(await item.file.text(), item.file.name);
        terapkanTabel(parsed.table, item.path, parsed.problems);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  };

  const pilihLembar = (index: number) => {
    const sheet = sheets[index];
    if (!sheet) return;
    const parsed = tableFromMatrix(sheet.rows);
    terapkanTabel(parsed.table, `${sourceName.split(' · ')[0]} · ${sheet.nama}`, parsed.problems, sheets, index);
  };

  const muatTempelan = () => {
    const parsed = parseDataText(paste, /^[\[{]/.test(paste.trim()) ? 'tempelan.json' : 'tempelan.csv');
    terapkanTabel(parsed.table, 'tempelan-langsung', parsed.problems);
  };

  const muatContoh = () => terapkanTabel(parseDataText(SAMPLE, 'contoh-bantuan.csv').table, 'contoh-bantuan.csv');

  const bersihkan = () => {
    if (!table) return;
    const previousTable = table;
    const previousChart = chartColumn;
    const result = cleanData(table, clean);
    setTable(result.table);
    if (!result.table.columns.includes(chartColumn)) setChartColumn(result.table.columns[0] || '');
    setNote([
      `${result.removedRows} baris dibuang`,
      `${result.removedColumns} kolom dibuang`,
      `${result.filledCells} sel kosong diisi`,
    ].join(' · '));
    setError('');
    pushUndo('Pembersihan data dibatalkan', () => {
      setTable(previousTable);
      setChartColumn(previousChart);
    });
  };

  const reset = () => {
    if (!original) return;
    const previousTable = table;
    const previousChart = chartColumn;
    setTable(original);
    setChartColumn(original.columns[0] || '');
    setNote('Data dikembalikan ke versi sebelum pembersihan.');
    pushUndo('Pengembalian data dibatalkan', () => {
      if (previousTable) setTable(previousTable);
      setChartColumn(previousChart);
    });
  };

  const unduh = (kind: 'csv' | 'json' | 'html') => {
    if (!table) return;
    const name = fileSafe(sourceName);
    if (kind === 'csv') download(`${name}-bersih.csv`, tableToCsv(table), 'text/csv');
    else if (kind === 'json') download(`${name}-bersih.json`, tableToJson(table), 'application/json');
    else download(`${name}-laporan.html`, dataToHtml(table, sourceName), 'text/html');
  };

  return (
    <section className="flex h-full min-h-0 flex-col bg-[#090B10]">
      <WorkspaceAttachmentDock inline title="Unggah data Studio Data" />
      <div className="min-h-0 flex-1 overflow-y-auto p-4 md:p-5">
        <div className="mx-auto max-w-7xl">
          <header className="mb-4">
            <h2 className="flex items-center gap-2 text-xl font-bold text-white"><Database className="h-5 w-5 text-emerald-300" /> Studio Data Lokal</h2>
            <p className="mt-1 max-w-3xl text-sm text-zinc-400">Upload CSV, JSON, XLSX, atau ODS; profil kolom, bersihkan duplikat/sel kosong, lihat statistik dan grafik, lalu ekspor data bersih atau laporan HTML. Semua diproses di perangkat.</p>
          </header>

          {panduan && (
            <div className="mb-4 flex items-start gap-2 rounded-2xl border border-emerald-500/25 bg-emerald-500/10 p-3 text-[11px] leading-relaxed text-emerald-100">
              <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <div className="min-w-0 flex-1 whitespace-pre-line"><span className="font-semibold">Permintaan modul katalog:</span>{'\n'}{panduan}</div>
              <button onClick={() => setPanduan('')} className="shrink-0 rounded px-1.5 py-0.5 text-[10px] hover:bg-white/10">Tutup</button>
            </div>
          )}

          <div className="glass rounded-2xl p-4">
            <div className="grid gap-3 lg:grid-cols-[1.2fr_0.8fr]">
              <div>
                <label className="text-xs text-zinc-400">Tempel CSV / JSON<textarea value={paste} onChange={(e) => setPaste(e.target.value)} rows={5} className="input mt-1 resize-y font-mono text-[11px]" placeholder="Nama,Usia,Kota&#10;Rina,30,Nias Selatan" /></label>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button onClick={muatTempelan} disabled={!paste.trim()} className="btn btn-primary !py-1.5 text-xs disabled:opacity-40"><Wand2 className="h-3.5 w-3.5" /> Analisis tempelan</button>
                  <button onClick={muatContoh} className="btn btn-ghost !py-1.5 text-xs"><Sparkles className="h-3.5 w-3.5" /> Pakai contoh data</button>
                </div>
              </div>
              <div>
                <div className="flex items-center justify-between"><h3 className="text-xs font-semibold text-zinc-200">Lampiran data</h3><span className="chip">{dataAttachments.length} berkas</span></div>
                {dataAttachments.length === 0 ? (
                  <p className="mt-2 rounded-xl border border-dashed border-white/15 bg-black/20 p-4 text-[11px] leading-relaxed text-zinc-500">Klik “Lampiran” di atas untuk memilih file atau folder. Format yang didukung: CSV, TSV, JSON, TXT, XLSX, dan ODS.</p>
                ) : (
                  <div className="mt-2 max-h-40 space-y-1.5 overflow-y-auto">
                    {dataAttachments.map((item) => (
                      <div key={`${item.path}-${item.file.size}`} className="flex items-center gap-2 rounded-xl bg-black/25 px-2.5 py-2">
                        <FileSpreadsheet className="h-4 w-4 shrink-0 text-emerald-300" />
                        <div className="min-w-0 flex-1"><p className="truncate text-xs text-zinc-200">{attachmentName(item)}</p><p className="text-[10px] text-zinc-500">{formatBytes(item.file.size)}</p></div>
                        <button onClick={() => muatLampiran(item)} disabled={Boolean(busy)} className="btn btn-ghost !px-2 !py-1 text-[10px] disabled:opacity-40">{busy === item.path ? <Loader2 className="h-3 w-3 animate-spin" /> : <Upload className="h-3 w-3" />} Muat</button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            {sheets.length > 1 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {sheets.map((sheet, index) => <button key={`${sheet.nama}-${index}`} onClick={() => pilihLembar(index)} className={`rounded-full px-2.5 py-1 text-[10px] ${sheetIndex === index ? 'bg-emerald-600/30 text-emerald-200 ring-1 ring-emerald-400/30' : 'bg-white/5 text-zinc-400'}`}>{sheet.nama} · {sheet.rows.length} baris</button>)}
              </div>
            )}
            {busy && <p className="mt-3 flex items-center gap-2 text-xs text-emerald-200"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Membaca {busy}…</p>}
            {note && <p className="mt-3 whitespace-pre-line rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3 text-[11px] leading-relaxed text-emerald-100">{note}</p>}
            {error && <p className="mt-3 flex items-start gap-2 rounded-xl border border-rose-500/25 bg-rose-500/10 p-3 text-xs text-rose-200"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{error}</p>}
          </div>

          {table && profile && (
            <>
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                {[
                  { label: 'Baris', value: profile.rows },
                  { label: 'Kolom', value: profile.columnCount },
                  { label: 'Sel kosong', value: profile.missingCells },
                  { label: 'Duplikat', value: profile.duplicateRows },
                  { label: 'Kolom angka', value: profile.numericColumns },
                ].map((item) => <div key={item.label} className="rounded-2xl border border-white/5 bg-[#0F141E] p-3"><div className="text-2xl font-bold text-emerald-300">{item.value.toLocaleString('id-ID')}</div><div className="text-[10px] uppercase tracking-wider text-zinc-500">{item.label}</div></div>)}
              </div>

              <div className="mt-4 grid gap-4 xl:grid-cols-[0.85fr_1.15fr]">
                <div className="glass rounded-2xl p-4">
                  <h3 className="flex items-center gap-2 text-sm font-semibold text-white"><Wand2 className="h-4 w-4 text-emerald-300" /> Pembersihan data</h3>
                  <div className="mt-3 space-y-2">
                    {([
                      ['trim', 'Rapikan spasi di awal/akhir sel'],
                      ['removeEmptyRows', 'Buang baris yang seluruh sel kosong'],
                      ['removeDuplicates', 'Buang baris duplikat'],
                      ['dropEmptyColumns', 'Buang kolom yang seluruh sel kosong'],
                      ['fillMissing', 'Isi sel kosong dengan nilai di bawah'],
                    ] as [keyof CleanOptions, string][]).map(([key, label]) => (
                      <label key={key} className="flex items-center gap-2 text-[11px] text-zinc-300"><input type="checkbox" checked={Boolean(clean[key])} onChange={(e) => setClean((now) => ({ ...now, [key]: e.target.checked }))} className="accent-emerald-500" />{label}</label>
                    ))}
                    <label className="block text-[10px] text-zinc-500">Nilai pengisi<input value={clean.fillValue} onChange={(e) => setClean((now) => ({ ...now, fillValue: e.target.value }))} className="input mt-1 !py-1.5 text-[11px]" placeholder="mis. - atau 0" /></label>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button onClick={bersihkan} className="btn btn-primary !py-1.5 text-xs"><CheckCircle2 className="h-3.5 w-3.5" /> Terapkan pembersihan</button>
                    <button onClick={reset} className="btn btn-ghost !py-1.5 text-xs"><Trash2 className="h-3.5 w-3.5" /> Reset</button>
                  </div>
                  <p className="mt-2 text-[10px] leading-relaxed text-zinc-500">Pembersihan hanya mengubah salinan di memori. Data asal di lampiran tidak ditimpa sampai kamu mengekspor hasilnya.</p>
                </div>

                <div className="glass rounded-2xl p-4">
                  <div className="flex flex-wrap items-center gap-2"><h3 className="flex items-center gap-2 text-sm font-semibold text-white"><BarChart3 className="h-4 w-4 text-emerald-300" /> Grafik kategori</h3><select value={chart?.name || ''} onChange={(e) => setChartColumn(e.target.value)} className="input ml-auto !w-auto !py-1 text-[11px]">{profile.columns.map((column) => <option key={column.name} value={column.name}>{column.name}</option>)}</select></div>
                  {chart?.top.length ? (
                    <div className="mt-4 space-y-2">
                      {chart.top.map((item) => {
                        const width = Math.max(4, Math.round((item.count / Math.max(1, chart.top[0].count)) * 100));
                        return <div key={item.value} className="grid grid-cols-[minmax(90px,180px)_1fr_40px] items-center gap-2 text-[11px]"><span className="truncate text-zinc-300" title={item.value}>{item.value || '(kosong)'}</span><div className="h-2.5 overflow-hidden rounded-full bg-white/5"><div className="h-full rounded-full bg-emerald-400" style={{ width: `${width}%` }} /></div><b className="text-right text-zinc-500">{item.count}</b></div>;
                      })}
                    </div>
                  ) : <p className="mt-4 text-xs text-zinc-500">Belum ada nilai kategori yang bisa digambar.</p>}
                  <p className="mt-3 text-[10px] leading-relaxed text-zinc-500">Grafik menampilkan nilai yang paling sering muncul, bukan tren waktu. Untuk kolom angka, statistik min/max/rata-rata tersedia di profil kolom.</p>
                </div>
              </div>

              <div className="mt-4 glass rounded-2xl p-4">
                <div className="flex flex-wrap items-center gap-2"><h3 className="flex items-center gap-2 text-sm font-semibold text-white"><Table2 className="h-4 w-4 text-emerald-300" /> Pratinjau tabel</h3><label className="relative ml-auto"><Search className="absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" /><input value={query} onChange={(e) => setQuery(e.target.value)} className="input !w-56 !py-1.5 pl-7 text-[11px]" placeholder="Cari di semua kolom…" /></label></div>
                <div className="mt-3 max-h-[420px] overflow-auto rounded-xl border border-white/10">
                  <table className="w-full border-collapse text-[11px]">
                    <thead><tr>{table.columns.map((column) => <th key={column} className="sticky top-0 bg-[#1e293b] px-2.5 py-2 text-left font-medium text-zinc-300">{column}</th>)}</tr></thead>
                    <tbody>{filteredRows.map((row, i) => <tr key={i} className="odd:bg-white/[0.02]">{table.columns.map((column) => <td key={column} className="border-b border-white/5 px-2.5 py-1.5 text-zinc-400">{row[column] || <span className="text-zinc-700">—</span>}</td>)}</tr>)}</tbody>
                  </table>
                </div>
                <p className="mt-2 text-[10px] text-zinc-500">Menampilkan {filteredRows.length} dari {table.rows.length} baris. Ekspor CSV/JSON selalu memakai seluruh data, bukan hanya pratinjau.</p>
              </div>

              <div className="mt-4 glass rounded-2xl p-4">
                <h3 className="text-sm font-semibold text-white">Profil kolom</h3>
                <div className="mt-3 max-h-80 overflow-auto rounded-xl border border-white/10">
                  <table className="w-full border-collapse text-[11px]">
                    <thead><tr>{['Kolom', 'Terisi', 'Kosong', 'Unik', 'Tipe', 'Min', 'Max', 'Rata-rata'].map((label) => <th key={label} className="bg-[#1e293b] px-2.5 py-2 text-left font-medium text-zinc-300">{label}</th>)}</tr></thead>
                    <tbody>{profile.columns.map((column) => <tr key={column.name} className="odd:bg-white/[0.02]"><td className="px-2.5 py-1.5 font-medium text-zinc-200">{column.name}</td><td className="px-2.5 py-1.5 text-zinc-400">{column.filled}</td><td className="px-2.5 py-1.5 text-zinc-400">{column.missing}</td><td className="px-2.5 py-1.5 text-zinc-400">{column.unique}</td><td className="px-2.5 py-1.5 text-zinc-400">{column.numeric ? 'angka' : 'kategori'}</td><td className="px-2.5 py-1.5 text-zinc-400">{fmt(column.min)}</td><td className="px-2.5 py-1.5 text-zinc-400">{fmt(column.max)}</td><td className="px-2.5 py-1.5 text-zinc-400">{fmt(column.average)}</td></tr>)}</tbody>
                  </table>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                <button onClick={() => unduh('csv')} className="btn btn-primary !py-1.5 text-xs"><Download className="h-3.5 w-3.5" /> Unduh CSV bersih</button>
                <button onClick={() => unduh('json')} className="btn btn-ghost !py-1.5 text-xs"><FileJson className="h-3.5 w-3.5" /> Unduh JSON</button>
                <button onClick={() => unduh('html')} className="btn btn-ghost !py-1.5 text-xs"><FileSpreadsheet className="h-3.5 w-3.5" /> Laporan HTML</button>
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
