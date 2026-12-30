'use client';

import { useMemo, useState } from 'react';
import { Database, Download, FileText, Loader2, Upload, Wand2 } from 'lucide-react';
import { WorkspaceAttachmentDock, useWorkspaceAttachments } from '@/components/WorkspaceAttachments';
import { useStudioSendResult } from '@/components/SendToServiceBar';
import { attachmentName } from '@/lib/attachments';
import { download } from '@/lib/store';
import { formatBytes } from '@/lib/storage-meter';
import {
  detectKind,
  forge,
  matrixToCsv,
  parseCsv,
  teksKeMatriks,
  unpackFile,
  type ForgeKind,
  type ForgeResult,
} from '@/lib/file-forge';
import { barisKeXlsx, kantorKeBaris } from '@/lib/office-doc';
import { matchesFileTypeStudio, studioExtension, type FileTypeStudioDef } from '@/lib/file-type-studios';
import type { PromptSeed } from '@/lib/types';
import { useStudioUndo } from '@/lib/studio-undo';
import { usePromptSeed } from '@/lib/hooks';

interface Hasil extends ForgeResult {
  id: string;
  source: string;
  image?: string;
}

const namaUnik = (raw: string, used: Set<string>) => {
  const base = raw.replace(/[^A-Za-z0-9_]+/g, '_').replace(/^(\d)/, 'K$1') || 'Kolom';
  let name = base;
  let n = 2;
  while (used.has(name.toLowerCase())) name = `${base}_${n++}`;
  used.add(name.toLowerCase());
  return name;
};

/** Susun skrip SQL yang bisa dijalankan di Microsoft Access / penyedia SQL lain. */
export function buatSqlAccess(namaTabel: string, rows: string[][]): string {
  if (!rows.length) return '';
  const table = (namaTabel.trim() || 'Tabel1').replace(/[^A-Za-z0-9_]+/g, '_').replace(/^(\d)/, 'T$1') || 'Tabel1';
  const used = new Set<string>();
  const cols = rows[0].map((c, i) => namaUnik(c.trim() || `Kolom${i + 1}`, used));
  const nilai = (v: string) => {
    const s = String(v ?? '');
    if (/^-?\d+(\.\d+)?$/.test(s.trim())) return s.trim();
    return `'${s.replace(/'/g, "''")}'`;
  };
  const lines = [`CREATE TABLE [${table}] (`];
  lines.push(cols.map((c) => `  [${c}] TEXT(255)`).join(',\n'));
  lines.push(');');
  const body = rows.slice(1).filter((r) => r.some((v) => String(v).trim() !== ''));
  if (body.length) {
    lines.push('');
    for (const r of body) {
      const vals = cols.map((_, i) => nilai(r[i] ?? '')).join(', ');
      lines.push(`INSERT INTO [${table}] (${cols.map((c) => `[${c}]`).join(', ')}) VALUES (${vals});`);
    }
  }
  return lines.join('\n');
}

function AccessStudio({
  def,
  seed,
  onSeedApplied,
}: {
  def: FileTypeStudioDef;
  seed?: PromptSeed | null;
  onSeedApplied?: () => void;
}) {
  const { attachments } = useWorkspaceAttachments();
  const [permintaan, setPermintaan] = useState('');
  usePromptSeed(seed, setPermintaan, onSeedApplied);
  const matches = useMemo(() => attachments.filter((item) => matchesFileTypeStudio(def, item.file)), [attachments, def]);
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const { pushUndo } = useStudioUndo();
  const kosongkanPilihan = () => {
    const previous = picked;
    setPicked({});
    pushUndo('Pilihan dikosongkan', () => setPicked(previous));
  };
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState<string[]>([]);
  const [rows, setRows] = useState<string[][]>([]);
  const [tableName, setTableName] = useState('Tabel1');
  const [sql, setSql] = useState('');
  const [pesan, setPesan] = useState('');
  const [tempel, setTempel] = useState('');

  useStudioSendResult({
    studio: def.id,
    title: def.label,
    brief: pesan.slice(0, 4000),
    fileName: `${def.id}-access.sql`,
    mime: 'text/plain',
    content: sql,
  });

  const selected = matches.filter((item) => picked[item.path]);

  const pakaiBaris = (data: string[][], source: string) => {
    if (data.length < 2) {
      setPesan('Tabel perlu minimal satu baris judul kolom dan satu baris data.');
      return;
    }
    const nama = source.replace(/\.[^.]+$/, '').replace(/[^A-Za-z0-9_]+/g, '_') || 'Tabel1';
    setRows(data);
    setTableName(nama);
    setSql(buatSqlAccess(nama, data));
    setPesan(`Tabel «${source}» siap: ${data.length - 1} baris data, ${data[0].length} kolom.`);
  };

  const bacaBerkas = async () => {
    const items = selected.length ? selected : matches;
    if (!items.length) return setPesan('Unggah berkas Access atau tabel lewat Lampiran lebih dulu.');
    setBusy(true);
    setPesan('');
    const catatan: string[] = [];
    let first: string[][] | null = null;
    let firstSource = '';
    try {
      for (const item of items) {
        const ext = studioExtension(item.file.name);
        if (['accdb', 'mdb', 'accde', 'mde'].includes(ext)) {
          const buf = new Uint8Array(await item.file.arrayBuffer());
          const head = new TextDecoder('latin1').decode(buf.slice(0, 64)).replace(/[^\x20-\x7e]+/g, ' ');
          const jenis = /Standard ACE DB/i.test(head) ? 'ACE (ACCDB)' : /Standard Jet DB/i.test(head) ? 'Jet (MDB)' : 'tidak dikenali';
          catatan.push(`«${attachmentName(item)}»: tanda tangan berkas ${jenis}. Isi tabel Access tidak dapat dibaca langsung di peramban; ekspor tabel dari Microsoft Access ke CSV/Excel lalu unggah di sini.`);
          continue;
        }
        if (first) {
          catatan.push(`«${attachmentName(item)}» dilewati: hanya berkas tabel pertama yang diproses.`);
          continue;
        }
        try {
          if (ext === 'csv' || ext === 'tsv' || ext === 'txt') {
            first = parseCsv(await item.file.text());
          } else if (ext === 'json') {
            first = teksKeMatriks(await item.file.text(), 'json');
          } else {
            const sheets = await kantorKeBaris(new Uint8Array(await item.file.arrayBuffer()), item.file.name);
            first = sheets[0]?.rows ?? null;
          }
          firstSource = item.file.name;
        } catch (e) {
          catatan.push(`«${attachmentName(item)}» gagal dibaca: ${(e as Error).message}`);
        }
      }
      setInfo(catatan);
      if (first) pakaiBaris(first, firstSource);
      else if (!catatan.length) setPesan('Tidak ada berkas yang bisa diproses.');
    } finally {
      setBusy(false);
    }
  };

  const olahTempel = () => {
    if (!tempel.trim()) return setPesan('Tempel data CSV atau tab-separated dulu.');
    try {
      pakaiBaris(parseCsv(tempel), 'Tabel_Tempel');
    } catch (e) {
      setPesan((e as Error).message || 'Teks tidak bisa dibaca sebagai tabel.');
    }
  };

  const unduhXlsx = async () => {
    if (!rows.length) return;
    const hasil = await barisKeXlsx(rows, tableName || 'Tabel1');
    download(`${tableName || 'Tabel1'}.xlsx`, new Blob([hasil.bytes as unknown as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  };

  return (
    <section className="flex h-full min-h-0 flex-col bg-[#090B10]">
      <header className="shrink-0 border-b border-white/5 px-4 py-3">
        <h2 className="flex items-center gap-2 text-xl font-bold text-white"><Database className="h-5 w-5 text-cyan-300" /> {def.label}</h2>
        <p className="mt-1 text-xs text-zinc-400">Berkas ACCDB/MDB diperiksa; tabel CSV/Excel/JSON diubah menjadi skrip SQL Access, CSV, atau XLSX. Semua diproses di perangkat.</p>
        {permintaan.trim() && (
          <p data-testid="filetype-request" className="mt-2 rounded-xl border border-cyan-500/20 bg-cyan-500/5 p-2.5 text-xs text-cyan-100">
            <span className="text-cyan-300">Permintaan dari Satu Studio:</span> <span className="whitespace-pre-wrap">{permintaan}</span>. Unggah atau tempel tabel di bawah, lalu olah.
          </p>
        )}
      </header>
      <WorkspaceAttachmentDock inline title={`Lampiran ${def.label}`} />
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="glass rounded-2xl p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-white">Berkas Access & tabel ({matches.length})</h3>
              <div className="flex gap-1.5">
                <button onClick={() => setPicked(Object.fromEntries(matches.map((it) => [it.path, true])))} className="btn btn-ghost !py-1 text-[11px]">Pilih semua</button>
                <button onClick={kosongkanPilihan} className="btn btn-ghost !py-1 text-[11px]">Kosongkan</button>
              </div>
            </div>
            {matches.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-white/15 bg-black/20 p-6 text-center">
                <Upload className="mx-auto h-6 w-6 text-zinc-500" />
                <p className="mt-2 text-sm text-zinc-300">Belum ada berkas Access Studio.</p>
                <p className="mt-1 text-xs text-zinc-500">Klik “Lampiran” di atas. Format: {def.accept}</p>
              </div>
            ) : (
              <div className="mt-3 max-h-60 space-y-1.5 overflow-y-auto">
                {matches.map((item) => (
                  <label key={`${item.path}-${item.file.size}`} className="flex cursor-pointer items-center gap-2 rounded-xl bg-black/25 px-2.5 py-2">
                    <input type="checkbox" checked={Boolean(picked[item.path])} onChange={(e) => setPicked((now) => ({ ...now, [item.path]: e.target.checked }))} className="accent-cyan-500" />
                    <span className="min-w-0 flex-1 truncate text-xs text-zinc-200" title={attachmentName(item)}>{attachmentName(item)}</span>
                    <span className="text-[10px] text-zinc-500">{formatBytes(item.file.size)}</span>
                  </label>
                ))}
              </div>
            )}
            <button onClick={bacaBerkas} disabled={busy || !matches.length} className="btn btn-primary mt-3 disabled:opacity-40">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />} Periksa / ubah jadi SQL Access
            </button>
            <div className="mt-4 border-t border-white/5 pt-3">
              <label className="text-[11px] text-zinc-400">Atau tempel tabel (CSV / tab-separated)
                <textarea value={tempel} onChange={(e) => setTempel(e.target.value)} rows={4} placeholder={'Nama,Usia,Kota\nRina,30,Nias Selatan'} className="input mt-1 resize-none text-xs" />
              </label>
              <button onClick={olahTempel} className="btn btn-ghost mt-2 text-xs">Olah teks tempel</button>
            </div>
            {info.length > 0 && (
              <ul className="mt-3 space-y-1.5 rounded-xl border border-cyan-500/20 bg-cyan-500/5 p-3 text-[11px] leading-relaxed text-cyan-100">
                {info.map((line, i) => <li key={i}>{line}</li>)}
              </ul>
            )}
            {pesan && <p className="mt-3 whitespace-pre-line rounded-xl border border-white/10 bg-black/25 p-3 text-[11px] text-zinc-300">{pesan}</p>}
          </div>

          <div className="glass rounded-2xl p-4">
            <h3 className="text-sm font-semibold text-white">Hasil SQL Access</h3>
            <label className="mt-3 block text-[11px] text-zinc-400">Nama tabel
              <input value={tableName} onChange={(e) => { setTableName(e.target.value); setSql(buatSqlAccess(e.target.value, rows)); }} className="input mt-1 text-xs" />
            </label>
            {sql ? (
              <>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button onClick={() => download(`${tableName || 'Tabel1'}.sql`, sql, 'text/plain')} className="btn btn-primary text-xs"><Download className="h-3.5 w-3.5" /> Unduh SQL</button>
                  <button onClick={() => download(`${tableName || 'Tabel1'}.csv`, `\ufeff${matrixToCsv(rows)}`, 'text/csv')} className="btn btn-ghost text-xs"><Download className="h-3.5 w-3.5" /> CSV</button>
                  <button onClick={unduhXlsx} className="btn btn-ghost text-xs"><Download className="h-3.5 w-3.5" /> XLSX</button>
                </div>
                <pre className="mt-3 max-h-48 overflow-auto rounded-xl bg-black/35 p-3 text-[10px] leading-relaxed text-cyan-100">{sql}</pre>
                <div className="mt-3 overflow-auto rounded-xl border border-white/10">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-white/5 text-zinc-300">
                      <tr>{rows[0]?.map((h, i) => <th key={i} className="px-2 py-1.5 font-semibold">{h || `Kolom${i + 1}`}</th>)}</tr>
                    </thead>
                    <tbody>
                      {rows.slice(1, 21).map((r, i) => (
                        <tr key={i} className="border-t border-white/5 text-zinc-300">
                          {rows[0].map((_, j) => <td key={j} className="px-2 py-1.5">{r[j] ?? ''}</td>)}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {rows.length > 21 && <p className="mt-1 text-[10px] text-zinc-500">Pratinjau 20 baris pertama dari {rows.length - 1} baris data.</p>}
              </>
            ) : (
              <p className="mt-4 text-xs leading-relaxed text-zinc-500">Belum ada tabel. Unggah CSV/XLSX/ODS/JSON lewat Lampiran lalu klik “Periksa / ubah jadi SQL Access”, atau tempel data tabel di kiri.</p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

export default function FileTypeStudio({
  studio,
  seed,
  onSeedApplied,
}: {
  studio: FileTypeStudioDef;
  seed?: PromptSeed | null;
  onSeedApplied?: () => void;
}) {
  if (studio.special === 'access') return <AccessStudio def={studio} seed={seed} onSeedApplied={onSeedApplied} />;
  return <GeneralStudio def={studio} seed={seed} onSeedApplied={onSeedApplied} />;
}

function GeneralStudio({
  def,
  seed,
  onSeedApplied,
}: {
  def: FileTypeStudioDef;
  seed?: PromptSeed | null;
  onSeedApplied?: () => void;
}) {
  const { attachments } = useWorkspaceAttachments();
  const [permintaan, setPermintaan] = useState('');
  usePromptSeed(seed, setPermintaan, onSeedApplied);
  const matches = useMemo(() => attachments.filter((item) => matchesFileTypeStudio(def, item.file)), [attachments, def]);
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const { pushUndo } = useStudioUndo();
  const kosongkanPilihan = () => {
    const previous = picked;
    setPicked({});
    pushUndo('Pilihan dikosongkan', () => setPicked(previous));
  };
  const [targetId, setTargetId] = useState<string>(def.targets[0]?.id ?? '');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [results, setResults] = useState<Hasil[]>([]);
  const [quality, setQuality] = useState(0.86);
  const [maxWidth, setMaxWidth] = useState(1600);
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(30);

  useStudioSendResult({
    studio: def.id,
    title: def.label,
    brief: message.slice(0, 4000),
    fileName: `${def.id}-hasil.md`,
    mime: 'text/markdown',
    content: results.length
      ? results.map((r) => `${r.name} — ${r.note || 'selesai'} (${formatBytes(r.blob.size)})`).join('\n')
      : '',
  });

  const isImage = def.kinds.includes('image');
  const isAudio = def.kinds.includes('audio');
  const selected = matches.filter((item) => picked[item.path]);
  const target = def.targets.find((item) => item.id === targetId) ?? def.targets[0];

  const jalankan = async () => {
    const items = selected.length ? selected : matches;
    if (!items.length) return setMessage('Belum ada berkas yang cocok. Klik “Lampiran” di atas untuk mengunggah.');
    if (!target) return;
    setBusy(true);
    setMessage('');
    const gagal: string[] = [];
    const dibuat: Hasil[] = [];
    try {
      for (const item of items) {
        try {
          let outputs: ForgeResult[];
          if (target.id === 'extract') {
            const unpacked = await unpackFile(item.file);
            outputs = unpacked.hasil;
          } else {
            outputs = [await forge(item.file, target, { quality, maxWidth, start, end })];
          }
          for (const out of outputs) {
            dibuat.push({
              ...out,
              id: `${out.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              source: attachmentName(item),
              image: out.blob.type.startsWith('image/') ? URL.createObjectURL(out.blob) : undefined,
            });
          }
        } catch (e) {
          gagal.push(`«${attachmentName(item)}» ${(e as Error).message || 'gagal diproses'}`);
        }
      }
      setResults((now) => [...dibuat, ...now].slice(0, 40));
      setMessage(
        `${dibuat.length} hasil selesai dari ${items.length} berkas.` + (gagal.length ? `\n${gagal.join('\n')}` : ''),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="flex h-full min-h-0 flex-col bg-[#090B10]">
      <header className="shrink-0 border-b border-white/5 px-4 py-3">
        <h2 className="flex items-center gap-2 text-xl font-bold text-white"><FileText className="h-5 w-5 text-cyan-300" /> {def.label}</h2>
        <p className="mt-1 text-xs text-zinc-400">{def.hint}. Semua diproses di perangkat, tanpa mengunggah berkas ke server.</p>
        {permintaan.trim() && (
          <p data-testid="filetype-request" className="mt-2 rounded-xl border border-cyan-500/20 bg-cyan-500/5 p-2.5 text-xs text-cyan-100">
            <span className="text-cyan-300">Permintaan dari Satu Studio:</span> <span className="whitespace-pre-wrap">{permintaan}</span>. Unggah berkas lewat Lampiran, pilih target, lalu proses.
          </p>
        )}
      </header>
      <WorkspaceAttachmentDock inline title={`Lampiran ${def.label}`} />
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="glass rounded-2xl p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-white">Berkas {def.label} ({matches.length})</h3>
              <div className="flex gap-1.5">
                <button onClick={() => setPicked(Object.fromEntries(matches.map((item) => [item.path, true])))} className="btn btn-ghost !py-1 text-[11px]">Pilih semua</button>
                <button onClick={kosongkanPilihan} className="btn btn-ghost !py-1 text-[11px]">Kosongkan</button>
              </div>
            </div>
            {matches.length === 0 ? (
              <div className="mt-4 rounded-xl border border-dashed border-white/15 bg-black/20 p-6 text-center">
                <Upload className="mx-auto h-6 w-6 text-zinc-500" />
                <p className="mt-2 text-sm text-zinc-300">Belum ada berkas {def.label}.</p>
                <p className="mt-1 text-xs text-zinc-500">Klik “Lampiran” di atas, lalu pilih file atau folder. Format: {def.accept}</p>
              </div>
            ) : (
              <div className="mt-3 max-h-72 space-y-1.5 overflow-y-auto">
                {matches.map((item) => (
                  <label key={`${item.path}-${item.file.size}`} className="flex cursor-pointer items-center gap-2 rounded-xl bg-black/25 px-2.5 py-2">
                    <input type="checkbox" checked={Boolean(picked[item.path])} onChange={(e) => setPicked((now) => ({ ...now, [item.path]: e.target.checked }))} className="accent-cyan-500" />
                    <span className="min-w-0 flex-1 truncate text-xs text-zinc-200" title={attachmentName(item)}>{attachmentName(item)}</span>
                    <span className="text-[10px] text-zinc-500">{formatBytes(item.file.size)}</span>
                    {item.dataUrl?.startsWith('data:image/') && <img src={item.dataUrl} alt="" className="h-8 w-8 rounded object-cover" />}
                  </label>
                ))}
              </div>
            )}

            <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto]">
              <label className="text-[11px] text-zinc-400">Target konversi
                <select value={target?.id ?? ''} onChange={(e) => setTargetId(e.target.value)} className="input mt-1 text-xs">
                  {def.targets.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                </select>
              </label>
              <button onClick={jalankan} disabled={busy || !matches.length} className="btn btn-primary self-end disabled:opacity-40">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />} Proses {selected.length || matches.length} berkas
              </button>
            </div>

            {isImage && (
              <div className="mt-3 grid grid-cols-2 gap-3">
                <label className="text-[11px] text-zinc-400">Lebar maksimum: {maxWidth}px<input type="range" min={320} max={3000} step={80} value={maxWidth} onChange={(e) => setMaxWidth(Number(e.target.value))} className="mt-2 w-full accent-cyan-400" /></label>
                <label className="text-[11px] text-zinc-400">Kualitas: {Math.round(quality * 100)}%<input type="range" min={0.4} max={1} step={0.02} value={quality} onChange={(e) => setQuality(Number(e.target.value))} className="mt-2 w-full accent-cyan-400" /></label>
              </div>
            )}
            {isAudio && (
              <div className="mt-3 grid grid-cols-2 gap-2">
                <label className="text-[11px] text-zinc-400">Mulai (detik)<input type="number" min={0} step={0.1} value={start} onChange={(e) => setStart(Math.max(0, Number(e.target.value) || 0))} className="input mt-1 text-xs" /></label>
                <label className="text-[11px] text-zinc-400">Akhir (detik)<input type="number" min={0.1} step={0.1} value={end} onChange={(e) => setEnd(Math.max(0.1, Number(e.target.value) || 0.1))} className="input mt-1 text-xs" /></label>
              </div>
            )}
            {message && <p className="mt-3 whitespace-pre-line rounded-xl border border-cyan-500/20 bg-cyan-500/5 p-3 text-[11px] leading-relaxed text-cyan-100">{message}</p>}
          </div>

          <div className="glass rounded-2xl p-4">
            <h3 className="text-sm font-semibold text-white">Hasil ({results.length})</h3>
            {results.length === 0 ? (
              <p className="mt-3 text-xs leading-relaxed text-zinc-500">Hasil konversi akan muncul di sini dan bisa diunduh satu per satu.</p>
            ) : (
              <div className="mt-3 max-h-[28rem] space-y-2 overflow-y-auto">
                {results.map((r) => (
                  <div key={r.id} className="flex items-center gap-2 rounded-xl bg-black/25 p-2.5">
                    {r.image ? <img src={r.image} alt="" className="h-10 w-10 shrink-0 rounded-lg object-cover" /> : <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/5"><FileText className="h-4 w-4 text-cyan-300" /></span>}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium text-zinc-100" title={r.name}>{r.name}</p>
                      <p className="truncate text-[10px] text-zinc-500">{r.note} · dari {r.source}</p>
                    </div>
                    <button onClick={() => download(r.name, r.blob)} className="btn btn-ghost !px-2 !py-1 text-[11px]" aria-label={`Unduh ${r.name}`}><Download className="h-3.5 w-3.5" /> Unduh</button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
