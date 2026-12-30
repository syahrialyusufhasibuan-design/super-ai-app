'use client';

import { useState } from 'react';
import { Database, Table, Play, Plus, Trash2, Edit3, RefreshCw, ChevronRight, Key, Eye, EyeOff } from 'lucide-react';
import { useStudioSendResult } from './SendToServiceBar';
import { WorkspaceAttachmentDock } from '@/components/WorkspaceAttachments';
import AttachmentUseButton from '@/components/AttachmentUseButton';
import { useStudioUndo } from '@/lib/studio-undo';
import { usePromptSeed } from '@/lib/hooks';
import type { PromptSeed } from '@/lib/types';

type DbEngine = 'mysql' | 'sqlite';

interface DbConfig {
  engine: DbEngine;
  host: string;
  port: string;
  user: string;
  password: string;
  database: string;
  file: string;
}

interface Column {
  Field: string;
  Type: string;
  Null: string;
  Key: string;
  Default: string | null;
  Extra: string;
}

interface QueryResult {
  rows?: Record<string, unknown>[];
  fields?: string[];
}

const PAGE_SIZE = 50;

export default function DatabaseStudio({
  seed,
  onSeedApplied,
}: {
  seed?: PromptSeed | null;
  onSeedApplied?: () => void;
}) {
  const [config, setConfig] = useState<DbConfig>({ engine: 'mysql', host: 'localhost', port: '3306', user: 'root', password: '', database: '', file: '' });
  const [connected, setConnected] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [tables, setTables] = useState<string[]>([]);
  const [selectedTable, setSelectedTable] = useState<string | null>(null);
  const [columns, setColumns] = useState<Column[]>([]);
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [sql, setSql] = useState('');
  const [queryResult, setQueryResult] = useState<QueryResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [editingRow, setEditingRow] = useState<Record<string, unknown> | null>(null);
  const [newRow, setNewRow] = useState<Record<string, string> | null>(null);
  const [showSql, setShowSql] = useState(false);
  const [databases, setDatabases] = useState<string[]>([]);
  const { pushUndo } = useStudioUndo();

  // Permintaan dari Satu Studio / dasbor dimuat ke kotak SQL dan konsol dibuka.
  usePromptSeed(
    seed,
    (text) => {
      setSql(text);
      setShowSql(true);
      setError('');
      setNote('Permintaan dari Satu Studio dimuat ke kotak SQL. Hubungkan database dulu, lalu tekan Jalankan.');
    },
    onSeedApplied,
  );

  useStudioSendResult({
    studio: 'database',
    title: `Database ${config.database || selectedTable || ''}`.trim(),
    brief: (sql || config.database || selectedTable || '').slice(0, 4000),
    fileName: 'database-export.json',
    mime: 'application/json',
    content: queryResult
      ? JSON.stringify(queryResult, null, 2)
      : rows.length
        ? JSON.stringify({ table: selectedTable, columns, rows, total }, null, 2)
        : '',
  });

  const apiCall = async (mode: string, extra: Record<string, unknown> = {}, cfg: DbConfig = config) => {
    const res = await fetch('/api/db', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode, config: { ...cfg, port: Number(cfg.port) }, ...extra }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
  };

  const setField = (key: keyof DbConfig, value: string) => setConfig((prev) => ({ ...prev, [key]: value }));
  const pkField = columns.find((c) => c.Key === 'PRI')?.Field;

  const resetView = () => {
    setTables([]);
    setSelectedTable(null);
    setColumns([]);
    setRows([]);
    setTotal(0);
    setQueryResult(null);
    setEditingRow(null);
    setNewRow(null);
  };

  const connect = async () => {
    setBusy(true);
    setError('');
    setNote('');
    try {
      const data = await apiCall('test');
      setConnected(true);
      resetView();
      if (config.engine === 'sqlite') {
        setDatabases([]);
        setNote(`Terhubung ke ${config.file.split(/[\\/]/).pop() || config.file} (SQLite ${data.version || ''})`);
        setTables((await apiCall('tables')).tables || []);
      } else if (config.database) {
        setDatabases([]);
        setNote(`Terhubung ke ${config.database} (MySQL ${data.version || ''})`);
        setTables((await apiCall('tables')).tables || []);
      } else {
        setNote(`Terhubung ke server (MySQL ${data.version || ''}). Pilih database dari daftar untuk memuat tabel.`);
        setDatabases((await apiCall('databases')).databases || []);
      }
    } catch (e) {
      setError((e as Error).message);
      setConnected(false);
    } finally {
      setBusy(false);
    }
  };

  const selectDatabase = async (name: string) => {
    const nextConfig = { ...config, database: name };
    setConfig(nextConfig);
    resetView();
    if (!name) return;
    setBusy(true);
    setError('');
    try {
      const t = await apiCall('tables', {}, nextConfig);
      setTables(t.tables || []);
      setNote(`Database ${name} dipilih. ${t.tables?.length || 0} tabel ditemukan.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const loadTables = async () => {
    setBusy(true);
    setError('');
    try {
      const t = await apiCall('tables');
      setTables(t.tables || []);
      setNote(`${t.tables?.length || 0} tabel ditemukan.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const selectTable = async (tableName: string, pageOffset = 0) => {
    setSelectedTable(tableName);
    setOffset(pageOffset);
    setEditingRow(null);
    setNewRow(null);
    setBusy(true);
    setError('');
    try {
      const data = await apiCall('table-data', { table: tableName, limit: PAGE_SIZE, offset: pageOffset });
      setColumns(data.columns || []);
      setRows(data.rows || []);
      setTotal(data.total || 0);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const runQuery = async () => {
    const q = sql.trim();
    if (!q) return;
    setBusy(true);
    setError('');
    setQueryResult(null);
    try {
      setQueryResult(await apiCall('query', { sql: q }));
      setNote('Query berhasil dijalankan.');
      if (/^(create|drop|alter)\b/i.test(q)) setTables((await apiCall('tables')).tables || []);
      if (selectedTable && q.toLowerCase().includes(selectedTable.toLowerCase())) {
        const data = await apiCall('table-data', { table: selectedTable, limit: PAGE_SIZE, offset });
        setColumns(data.columns || []);
        setRows(data.rows || []);
        setTotal(data.total || 0);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const bersihkanSql = () => {
    const previous = sql;
    setSql('');
    pushUndo('Kotak SQL dikosongkan', () => setSql(previous));
  };

  const deleteRow = async (row: Record<string, unknown>) => {
    if (!selectedTable || !columns.length) return;
    const where = pkField
      ? { [pkField]: row[pkField] }
      : Object.fromEntries(columns.map((c) => [c.Field, row[c.Field]]));
    if (!confirm('Hapus baris ini?')) return;
    const tableName = selectedTable;
    const pageOffset = offset;
    const snapshot = { ...row };
    setBusy(true);
    setError('');
    try {
      await apiCall('delete', { table: tableName, where });
      setNote('Baris dihapus.');
      await selectTable(tableName, pageOffset);
      pushUndo('Baris database dihapus', () => {
        void (async () => {
          setBusy(true);
          setError('');
          try {
            await apiCall('insert', { table: tableName, data: snapshot });
            setNote('Baris dikembalikan.');
            await selectTable(tableName, pageOffset);
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        })();
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const saveEdit = async () => {
    if (!selectedTable || !editingRow) return;
    if (!pkField) {
      setError('Tabel tidak memiliki primary key. Edit tidak didukung tanpa PK.');
      return;
    }
    const where = { [pkField]: editingRow[pkField] };
    const data = Object.fromEntries(columns.filter((c) => c.Field !== pkField).map((c) => [c.Field, editingRow[c.Field]]));
    setBusy(true);
    setError('');
    try {
      await apiCall('update', { table: selectedTable, data, where });
      setNote('Baris diperbarui.');
      setEditingRow(null);
      await selectTable(selectedTable, offset);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const insertRow = async () => {
    if (!selectedTable || !newRow) return;
    const data = Object.fromEntries(columns.filter((c) => newRow[c.Field]).map((c) => [c.Field, newRow[c.Field]]));
    setBusy(true);
    setError('');
    try {
      await apiCall('insert', { table: selectedTable, data });
      setNote('Baris ditambahkan.');
      setNewRow(null);
      await selectTable(selectedTable, offset);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const startNewRow = () => {
    const blank: Record<string, string> = {};
    columns.forEach((c) => { blank[c.Field] = ''; });
    setNewRow(blank);
    setEditingRow(null);
  };

  const disconnect = () => {
    setConnected(false);
    setDatabases([]);
    resetView();
    setError('');
    setNote('');
  };

  return (
    <section className="flex h-full min-h-0 flex-col bg-[#090B10]">
      <WorkspaceAttachmentDock inline title="Lampiran Studio Database" />
      <div className="min-h-0 flex-1 overflow-y-auto p-4 md:p-5">
        <div className="mx-auto max-w-7xl">
          <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="flex items-center gap-2 text-xl font-bold text-white">
                <Database className="h-5 w-5 text-sky-300" /> Studio Database
              </h1>
              <p className="mt-1 max-w-3xl text-sm text-zinc-400">
                Hubungkan ke MySQL atau buka berkas SQLite lokal (.db/.sqlite), jelajahi tabel, edit data, dan jalankan query SQL. Kredensial tidak disimpan di server.
              </p>
            </div>
          </header>

          {error && <p className="mb-3 rounded-xl bg-rose-500/10 p-2 text-xs text-rose-200">{error}</p>}
          {note && <p className="mb-3 rounded-xl bg-emerald-500/10 p-2 text-xs text-emerald-200">{note}</p>}
          {!connected && sql.trim() && (
            <div data-testid="database-request" className="mb-3 rounded-xl border border-sky-500/20 bg-sky-500/5 p-3 text-xs text-sky-100">
              <span className="text-sky-300">Permintaan dari Satu Studio:</span> <span className="whitespace-pre-wrap">{sql}</span>
            </div>
          )}

          {/* Connection form */}
          {!connected ? (
            <div className="glass rounded-2xl p-5 max-w-xl">
              <h2 className="text-sm font-semibold text-white mb-3">Koneksi database</h2>
              <div className="grid gap-3">
                <div className="text-[11px] text-zinc-400">
                  Jenis database
                  <div className="mt-1 flex gap-1.5">
                    {(['mysql', 'sqlite'] as const).map((engine) => (
                      <button
                        key={engine}
                        type="button"
                        onClick={() => setField('engine', engine)}
                        className={`rounded-full border px-3 py-1 text-[11px] transition ${
                          config.engine === engine ? 'border-sky-400/60 bg-sky-500/15 text-sky-200' : 'border-white/10 bg-white/[0.02] text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {engine === 'mysql' ? 'MySQL (server)' : 'SQLite (berkas lokal)'}
                      </button>
                    ))}
                  </div>
                </div>
                {config.engine === 'sqlite' ? (
                  <>
                    <label className="text-[11px] text-zinc-400">
                      Path berkas SQLite (.db / .sqlite)
                      <input className="input mt-1 !py-1.5 font-mono text-xs" value={config.file} onChange={(e) => setField('file', e.target.value)} placeholder="C:/data/produk.db" spellCheck={false} />
                    </label>
                    <p className="text-[10.5px] leading-relaxed text-zinc-500">
                      Berkas dibuka langsung dari PC ini lewat server lokal aplikasi. Tidak perlu server database. Perubahan langsung tersimpan ke berkas.
                    </p>
                  </>
                ) : (
                  <>
                    <label className="text-[11px] text-zinc-400">Host<input className="input mt-1 !py-1.5 text-xs" value={config.host} onChange={(e) => setField('host', e.target.value)} placeholder="localhost" /></label>
                    <label className="text-[11px] text-zinc-400">Port<input className="input mt-1 !py-1.5 text-xs" value={config.port} onChange={(e) => setField('port', e.target.value)} placeholder="3306" /></label>
                    <label className="text-[11px] text-zinc-400">User<input className="input mt-1 !py-1.5 text-xs" value={config.user} onChange={(e) => setField('user', e.target.value)} placeholder="root" /></label>
                    <label className="text-[11px] text-zinc-400">Password
                      <div className="relative mt-1">
                        <input type={showPassword ? 'text' : 'password'} className="input !py-1.5 text-xs pr-8" value={config.password} onChange={(e) => setField('password', e.target.value)} placeholder="••••••" />
                        <button onClick={() => setShowPassword(!showPassword)} className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300">
                          {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                    </label>
                    <label className="text-[11px] text-zinc-400">Database (opsional)<input className="input mt-1 !py-1.5 text-xs" value={config.database} onChange={(e) => setField('database', e.target.value)} placeholder="nama_database" /></label>
                  </>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <button onClick={connect} disabled={busy || (config.engine === 'sqlite' && !config.file.trim())} className="btn btn-primary !py-1.5 text-xs disabled:opacity-40">
                    {busy ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Key className="h-3.5 w-3.5" />} Hubungkan
                </button>
                <AttachmentUseButton
                  label='Isi SQL dari lampiran'
                  onUse={(text) => {
                    setSql(text);
                    setNote(
                      text
                        ? "Isi lampiran dimuat ke kotak SQL. Hubungkan dulu, lalu jalankan."
                        : "Kotak SQL diisi dari lampiran. Hubungkan dulu, lalu jalankan.",
                    );
                  }}
                  onUsed={(count) =>
                    setNote(
                      count
                        ? `Isi ${count} lampiran dimuat ke kotak SQL. Hubungkan dulu, lalu jalankan.`
                        : "Kotak SQL diisi dari lampiran. Hubungkan dulu, lalu jalankan.",
                    )
                  }
                />
              </div>
          </div>
          </div>
          ) : (
            <div className="grid gap-4 lg:grid-cols-[240px_minmax(0,1fr)]">
              {/* Sidebar: tables */}
              <aside className="space-y-3">
                <div className="glass rounded-2xl p-3">
                  <div className="flex items-center justify-between mb-2">
                    <h2 className="text-sm font-semibold text-white">Tabel</h2>
                    <button onClick={loadTables} disabled={busy || (config.engine === 'mysql' && !config.database)} className="rounded-lg p-1 text-zinc-400 hover:bg-white/10 disabled:opacity-30" title="Muat ulang"><RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} /></button>
                  </div>
                  {databases.length > 0 && (
                    <label className="mb-2 block text-[11px] text-zinc-400">
                      Database
                      <select
                        value={config.database}
                        onChange={(e) => void selectDatabase(e.target.value)}
                        disabled={busy}
                        className="input mt-1 !py-1.5 text-xs"
                      >
                        <option value="">Pilih database…</option>
                        {databases.map((name) => (
                          <option key={name} value={name}>
                            {name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <div className="space-y-1 max-h-[40vh] overflow-y-auto">
                    {tables.map((t) => (
                      <button key={t} onClick={() => selectTable(t)} className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs ${selectedTable === t ? 'bg-sky-500/20 text-sky-200' : 'text-zinc-400 hover:bg-white/5'}`}>
                        <Table className="h-3.5 w-3.5" /> {t}
                      </button>
                    ))}
                    {tables.length === 0 && <p className="text-[11px] text-zinc-600">Tidak ada tabel. Pilih database atau buat tabel via SQL.</p>}
                  </div>
                </div>
                <button onClick={disconnect} className="btn btn-ghost w-full !py-1.5 text-xs text-rose-300">Putuskan koneksi</button>
              </aside>

              {/* Main content */}
              <main className="space-y-4">
                {/* SQL Console toggle */}
                <div className="glass rounded-2xl p-3">
                  <button onClick={() => setShowSql(!showSql)} className="flex items-center gap-2 text-sm font-semibold text-white">
                    <Play className="h-4 w-4 text-sky-300" /> Konsol SQL {showSql ? '▲' : '▼'}
                  </button>
                  {showSql && (
                    <div className="mt-3">
                      <textarea value={sql} onChange={(e) => setSql(e.target.value)} rows={4} className="input resize-none font-mono text-xs" placeholder="SELECT * FROM users LIMIT 10;" />
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button onClick={runQuery} disabled={busy || !sql.trim()} className="btn btn-primary !py-1.5 text-xs disabled:opacity-40">
                          {busy ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />} Jalankan
                        </button>
                        <button onClick={bersihkanSql} className="btn btn-ghost !py-1.5 text-xs">Bersihkan</button>
                        <AttachmentUseButton
                          onlyText
                          onUse={(text) => setSql(text)}
                          onUsed={(count) => setNote(`Isi ${count} lampiran dimuat ke SQL.`)}
                        />
                      </div>
                      {queryResult && (
                        <div className="mt-3">
                          <p className="text-[11px] text-zinc-500 mb-1">Hasil: {queryResult.rows?.length ?? 0} baris</p>
                          <div className="overflow-x-auto rounded-xl border border-white/10">
                            <table className="min-w-full text-xs">
                              <thead className="bg-white/5">
                                <tr>
                                  {(queryResult.fields ?? []).map((f) => (
                                    <th key={f} className="px-3 py-2 text-left font-medium text-zinc-300">{f}</th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {(queryResult.rows ?? []).slice(0, 100).map((row, i) => (
                                  <tr key={i} className="border-t border-white/5">
                                    {Object.values(row).map((v, j) => (
                                      <td key={j} className="px-3 py-2 text-zinc-400 max-w-[200px] truncate">{v === null ? 'NULL' : String(v)}</td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Table data view */}
                {selectedTable && (
                  <div className="glass rounded-2xl p-3">
                    <div className="flex items-center justify-between mb-3">
                      <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                        <Table className="h-4 w-4 text-sky-300" /> {selectedTable}
                        <span className="text-[11px] font-normal text-zinc-500">({total} baris)</span>
                      </h2>
                      <div className="flex gap-2">
                        <button onClick={startNewRow} className="btn btn-ghost !py-1.5 text-xs"><Plus className="h-3.5 w-3.5" /> Tambah baris</button>
                        <button onClick={() => selectTable(selectedTable)} disabled={busy} className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10" title="Muat ulang"><RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} /></button>
                      </div>
                    </div>

                    {/* New row form */}
                    {newRow && (
                      <div className="mb-3 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3">
                        <p className="text-[11px] font-medium text-emerald-300 mb-2">Baris baru</p>
                        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                          {columns.map((col) => (
                            <label key={col.Field} className="text-[11px] text-zinc-400">
                              {col.Field} <span className="text-zinc-600">({col.Type})</span>
                              <input className="input mt-1 !py-1.5 text-xs" value={newRow[col.Field] || ''} onChange={(e) => setNewRow({ ...newRow, [col.Field]: e.target.value })} placeholder={col.Null === 'YES' ? 'boleh kosong' : 'wajib'} />
                            </label>
                          ))}
                        </div>
                        <div className="mt-2 flex gap-2">
                          <button onClick={insertRow} disabled={busy} className="btn btn-primary !py-1.5 text-xs">Simpan</button>
                          <button onClick={() => setNewRow(null)} className="btn btn-ghost !py-1.5 text-xs">Batal</button>
                        </div>
                      </div>
                    )}

                    {/* Edit row form */}
                    {editingRow && (
                      <div className="mb-3 rounded-xl border border-amber-500/20 bg-amber-500/5 p-3">
                        <p className="text-[11px] font-medium text-amber-300 mb-2">Edit baris</p>
                        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                          {columns.map((col) => (
                            <label key={col.Field} className="text-[11px] text-zinc-400">
                              {col.Field} <span className="text-zinc-600">({col.Type})</span>
                              <input className="input mt-1 !py-1.5 text-xs" value={String(editingRow[col.Field] ?? '')} onChange={(e) => setEditingRow({ ...editingRow, [col.Field]: e.target.value })} disabled={col.Key === 'PRI'} />
                            </label>
                          ))}
                        </div>
                        <div className="mt-2 flex gap-2">
                          <button onClick={saveEdit} disabled={busy} className="btn btn-primary !py-1.5 text-xs">Simpan perubahan</button>
                          <button onClick={() => setEditingRow(null)} className="btn btn-ghost !py-1.5 text-xs">Batal</button>
                        </div>
                      </div>
                    )}

                    {/* Data table */}
                    <div className="overflow-x-auto rounded-xl border border-white/10">
                      <table className="min-w-full text-xs">
                        <thead className="bg-white/5">
                          <tr>
                            <th className="px-3 py-2 text-left font-medium text-zinc-300 w-20">Aksi</th>
                            {columns.map((col) => (
                              <th key={col.Field} className="px-3 py-2 text-left font-medium text-zinc-300">
                                {col.Field} {col.Key === 'PRI' && <Key className="inline h-3 w-3 text-amber-400" />}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {rows.map((row, i) => (
                            <tr key={i} className="border-t border-white/5 hover:bg-white/[0.02]">
                              <td className="px-3 py-2">
                                <div className="flex gap-1">
                                  <button onClick={() => setEditingRow({ ...row })} className="rounded p-1 text-zinc-400 hover:bg-white/10 hover:text-amber-300" title="Edit"><Edit3 className="h-3.5 w-3.5" /></button>
                                  <button onClick={() => deleteRow(row)} className="rounded p-1 text-zinc-400 hover:bg-white/10 hover:text-rose-300" title="Hapus"><Trash2 className="h-3.5 w-3.5" /></button>
                                </div>
                              </td>
                              {columns.map((col) => (
                                <td key={col.Field} className="px-3 py-2 text-zinc-400 max-w-[200px] truncate">
                                  {row[col.Field] === null ? <span className="text-zinc-600 italic">NULL</span> : String(row[col.Field])}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Pagination */}
                    {total > PAGE_SIZE && (
                      <div className="mt-3 flex items-center justify-between text-xs text-zinc-500">
                        <span>{offset + 1}–{Math.min(offset + PAGE_SIZE, total)} dari {total}</span>
                        <div className="flex gap-2">
                          <button onClick={() => void selectTable(selectedTable, Math.max(0, offset - PAGE_SIZE))} disabled={offset === 0} className="btn btn-ghost !py-1 text-xs disabled:opacity-30">Sebelumnya</button>
                          <button onClick={() => void selectTable(selectedTable, offset + PAGE_SIZE)} disabled={offset + PAGE_SIZE >= total} className="btn btn-ghost !py-1 text-xs disabled:opacity-30">Berikutnya</button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </main>
            </div>
        )
      }
        </div>
      </div>
    </section>
  );
}
