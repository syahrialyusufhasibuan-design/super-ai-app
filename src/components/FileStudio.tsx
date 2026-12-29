'use client';

import { useMemo, useState } from 'react';
import { Archive, FileAudio, FileImage, FileSpreadsheet, FileText, FolderOpen, HardDrive, Loader2, Presentation, ScrollText, Table2, Upload, Wand2 } from 'lucide-react';
import { WorkspaceAttachmentDock, useWorkspaceAttachments } from '@/components/WorkspaceAttachments';
import { useStudioSendResult } from '@/components/SendToServiceBar';
import { usePromptSeed } from '@/lib/hooks';
import type { PromptSeed } from '@/lib/types';
import { attachmentName } from '@/lib/attachments';
import { audioInfo, detectKind, forge, matrixToCsv, parseCsv, teksKeMatriks, unpackFile, type AudioInfo, type ForgeResult } from '@/lib/file-forge';
import { FILE_FAMILIES, fileFamily, type FileFamilyId } from '@/lib/file-studios';
import { barisKeXlsx, kantorKeBaris, type Sheet } from '@/lib/office-doc';
import { buildZip } from '@/lib/file-zip';
import { download } from '@/lib/store';
import { formatBytes } from '@/lib/storage-meter';
import type { PickedAttachment } from '@/lib/attachments';
import { useStudioUndo } from '@/lib/studio-undo';

const ICONS: Record<FileFamilyId, typeof FileText> = {
  word: FileText, sheet: FileSpreadsheet, slides: Presentation, image: FileImage,
  pdf: ScrollText, audio: FileAudio, text: Table2, archive: Archive,
};

type Hasil = ForgeResult & { id: string; source?: string; image?: string };

const baruHasil = (result: ForgeResult, source?: string): Hasil => ({
  ...result,
  id: `${result.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
  source,
  image: result.blob.type.startsWith('image/') ? URL.createObjectURL(result.blob) : undefined,
});

const markdownTabel = (rows: string[][]) => {
  if (!rows.length) return '';
  const width = rows.reduce((max, row) => Math.max(max, row.length), 0);
  const line = (row: string[]) => `| ${row.concat(Array(Math.max(0, width - row.length)).fill('')).map((cell) => cell.replace(/\|/g, '/')).join(' | ')} |`;
  return [line(rows[0]), line(Array(width).fill('---')), ...rows.slice(1).map(line)].join('\n');
};

export default function FileStudio({ seed, onSeedApplied }: { seed?: PromptSeed | null; onSeedApplied?: () => void } = {}) {
  const [panduan, setPanduan] = useState('');
  usePromptSeed(seed, setPanduan, onSeedApplied);
  const { attachments } = useWorkspaceAttachments();
  const [familyId, setFamilyId] = useState<FileFamilyId>('word');
  const [targetId, setTargetId] = useState('pdf');
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const { pushUndo } = useStudioUndo();
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [results, setResults] = useState<Hasil[]>([]);
  const [quality, setQuality] = useState(0.86);
  const [maxWidth, setMaxWidth] = useState(1600);
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(30);
  const [audio, setAudio] = useState<AudioInfo | null>(null);
  const [sheets, setSheets] = useState<Sheet[]>([]);
  const [sheetIndex, setSheetIndex] = useState(0);

  useStudioSendResult({
    studio: 'files',
    title: `Studio Berkas — ${familyId}`,
    brief: message.slice(0, 4000),
    fileName: 'studio-berkas.md',
    mime: 'text/markdown',
    content: results.length
      ? results.map((r) => `${r.name} — ${r.note || 'selesai'} (${formatBytes(r.blob.size)})`).join('\n')
      : '',
  });
  const [tableText, setTableText] = useState('Nama,Usia,Kota\nRina,30,Nias Selatan\nBudi,25,Kabupaten Nias');

  const family = fileFamily(familyId);
  const matches = useMemo(() => attachments.filter((item) => family.kinds.includes(detectKind(item.file))), [attachments, family]);
  const selected = matches.filter((item) => picked[item.path]);
  const target = family.targets.find((item) => item.id === targetId) ?? family.targets[0];

  const kosongkanPilihan = () => {
    const previous = picked;
    setPicked({});
    pushUndo('Pilihan dikosongkan', () => setPicked(previous));
  };

  const pilihFamily = (id: FileFamilyId) => {
    const next = fileFamily(id);
    setFamilyId(id);
    setTargetId(next.targets[0]?.id ?? '');
    setPicked({});
    setAudio(null);
    setSheets([]);
    setMessage('');
  };

  const jalankan = async (items: PickedAttachment[], targetDef = target) => {
    if (!items.length) return setMessage('Pilih minimal satu berkas dari keluarga ini.');
    const failures: string[] = [];
    const made: Hasil[] = [];
    for (const item of items) {
      setBusy(item.path);
      try {
        if (targetDef.id === 'extract') {
          const result = await unpackFile(item.file);
          made.push(...result.hasil.map((entry) => baruHasil(entry, item.path)));
          setMessage(`${item.path}: ${result.catatan}${result.masalah.length ? ` · ${result.masalah.join('; ')}` : ''}`);
        } else {
          const result = await forge(item.file, targetDef, { quality, maxWidth, start, end });
          made.push(baruHasil(result, item.path));
          setMessage(`${item.path} → ${result.name} · ${result.note}`);
        }
      } catch (e) {
        failures.push(`${item.path}: ${(e as Error).message}`);
      }
    }
    setResults((now) => [...made, ...now].slice(0, 60));
    setBusy('');
    if (failures.length) setMessage(failures.join('\n'));
  };

  const bungkusFolder = async () => {
    const items = selected.length ? selected : matches;
    if (!items.length) return setMessage('Belum ada berkas untuk dikemas.');
    setBusy('zip');
    try {
      const entries = [];
      for (const item of items) entries.push({ path: item.path || item.file.name, data: new Uint8Array(await item.file.arrayBuffer()) });
      const bytes = await buildZip(entries);
      const result = baruHasil({ name: 'folder-berkas.zip', blob: new Blob([bytes as unknown as BlobPart], { type: 'application/zip' }), note: `${entries.length} berkas, path folder dipertahankan` });
      setResults((now) => [result, ...now].slice(0, 60));
      setMessage(result.note);
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy('');
    }
  };

  const pratinjauLembar = async (item: PickedAttachment) => {
    setBusy(item.path);
    try {
      const data = await kantorKeBaris(new Uint8Array(await item.file.arrayBuffer()), item.file.name);
      setSheets(data);
      setSheetIndex(0);
      setMessage(`${data.length} lembar terbaca: ${data.map((sheet) => sheet.nama).join(', ')}`);
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy('');
    }
  };

  const infoAudio = async (item: PickedAttachment) => {
    setBusy(item.path);
    try {
      const info = await audioInfo(item.file);
      setAudio(info);
      setEnd(Math.max(0.1, Math.round(info.detik * 10) / 10));
      setMessage(`${item.path}: ${info.detik} detik · ${info.kanal} kanal · ${info.hz} Hz · puncak ${info.puncak}`);
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy('');
    }
  };

  const unduhTabel = async (format: 'xlsx' | 'csv' | 'md') => {
    let rows: string[][];
    try {
      JSON.parse(tableText);
      rows = teksKeMatriks(tableText, 'json') ?? [];
      if (!rows.length) throw new Error();
    } catch {
      rows = tableText.includes('|') ? teksKeMatriks(tableText, 'markdown') ?? [] : parseCsv(tableText);
    }
    if (rows.length < 1) return setMessage('Tempel tabel CSV, JSON array objek, atau tabel Markdown terlebih dahulu.');
    if (format === 'xlsx') {
      const result = await barisKeXlsx(rows, 'Tabel');
      download('tabel-bantu.xlsx', new Blob([result.bytes as unknown as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    } else if (format === 'csv') {
      download('tabel-bantu.csv', `\ufeff${matrixToCsv(rows)}`, 'text/csv');
    } else {
      download('tabel-bantu.md', markdownTabel(rows), 'text/markdown');
    }
    setMessage(`${rows.length} baris diekspor sebagai ${format.toUpperCase()}.`);
  };

  return (
    <section className="flex h-full min-h-0 flex-col bg-[#090B10]">
      <WorkspaceAttachmentDock inline title="Unggah file / folder Studio Berkas" />
      <div className="min-h-0 flex-1 overflow-y-auto p-4 md:p-5">
        <div className="mx-auto max-w-7xl">
          <header className="mb-4">
            <h2 className="flex items-center gap-2 text-xl font-bold text-white"><HardDrive className="h-5 w-5 text-cyan-300" /> Studio Berkas</h2>
            <p className="mt-1 max-w-3xl text-sm text-zinc-400">Delapan keluarga berkas, satu tempat upload. Semua konversi berjalan di perangkat; nama folder dan path asal dipertahankan.</p>
          </header>

          {panduan && (
            <div className="mb-4 flex items-start gap-2 rounded-2xl border border-cyan-500/25 bg-cyan-500/10 p-3 text-[11px] leading-relaxed text-cyan-100">
              <Wand2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <div className="min-w-0 flex-1 whitespace-pre-line"><span className="font-semibold">Permintaan modul katalog:</span>{'\n'}{panduan}</div>
              <button onClick={() => setPanduan('')} className="shrink-0 rounded px-1.5 py-0.5 text-[10px] hover:bg-white/10">Tutup</button>
            </div>
          )}

          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {FILE_FAMILIES.map((item) => {
              const Icon = ICONS[item.id];
              return (
                <button key={item.id} onClick={() => pilihFamily(item.id)} className={`rounded-2xl border p-3 text-left transition ${familyId === item.id ? 'border-cyan-400/60 bg-cyan-500/10 ring-1 ring-cyan-400/20' : 'border-white/10 bg-black/20 hover:border-white/20'}`}>
                  <span className="flex items-center gap-2 text-sm font-semibold text-zinc-100"><Icon className="h-4 w-4 text-cyan-300" />{item.label}</span>
                  <span className="mt-1 block text-[10px] leading-relaxed text-zinc-500">{item.short}</span>
                  <span className="mt-2 block text-[10px] text-cyan-300/80">{matchesForCount(item.id, attachments)} berkas terdeteksi</span>
                </button>
              );
            })}
          </div>

          <div className="mt-4 grid gap-4 xl:grid-cols-[1.15fr_0.85fr]">
            <div className="glass rounded-2xl p-4">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-white">{family.label}</h3>
                <span className="chip">{matches.length} berkas</span>
                <button onClick={() => setPicked(Object.fromEntries(matches.map((item) => [item.path, true])))} className="btn btn-ghost !py-1 text-[11px]">Pilih semua</button>
                <button onClick={kosongkanPilihan} className="btn btn-ghost !py-1 text-[11px]">Kosongkan pilihan</button>
              </div>

              {matches.length === 0 ? (
                <div className="mt-4 rounded-xl border border-dashed border-white/15 bg-black/20 p-6 text-center">
                  <Upload className="mx-auto h-6 w-6 text-zinc-500" />
                  <p className="mt-2 text-sm text-zinc-300">Belum ada berkas {family.label}.</p>
                  <p className="mt-1 text-xs text-zinc-500">Klik “Lampiran” di atas, lalu pilih file atau folder. Format: {family.accept}</p>
                </div>
              ) : (
                <div className="mt-3 max-h-72 space-y-1.5 overflow-y-auto">
                  {matches.map((item) => (
                    <div key={`${item.path}-${item.file.size}`} className="flex items-center gap-2 rounded-xl bg-black/25 px-2.5 py-2">
                      <input type="checkbox" checked={Boolean(picked[item.path])} onChange={(e) => setPicked((now) => ({ ...now, [item.path]: e.target.checked }))} className="accent-cyan-500" />
                      <span className="min-w-0 flex-1 truncate text-xs text-zinc-200" title={attachmentName(item)}>{attachmentName(item)}</span>
                      <span className="text-[10px] text-zinc-500">{formatBytes(item.file.size)}</span>
                      {familyId === 'sheet' && <button onClick={() => pratinjauLembar(item)} disabled={Boolean(busy)} className="btn btn-ghost !px-2 !py-1 text-[10px]">Lembar</button>}
                      {familyId === 'audio' && <button onClick={() => infoAudio(item)} disabled={Boolean(busy)} className="btn btn-ghost !px-2 !py-1 text-[10px]">Info</button>}
                      {item.dataUrl?.startsWith('data:image/') && <img src={item.dataUrl} alt="" className="h-8 w-8 rounded object-cover" />}
                    </div>
                  ))}
                </div>
              )}

              <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto]">
                <label className="text-[11px] text-zinc-400">Target konversi
                  <select value={target?.id ?? ''} onChange={(e) => setTargetId(e.target.value)} className="input mt-1 text-xs">
                    {family.targets.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                  </select>
                </label>
                <button onClick={() => jalankan(selected.length ? selected : matches)} disabled={Boolean(busy) || !matches.length} className="btn btn-primary self-end disabled:opacity-40">
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />} Proses {selected.length || matches.length} berkas
                </button>
              </div>

              {familyId === 'image' && (
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <label className="text-[11px] text-zinc-400">Lebar maksimum: {maxWidth}px<input type="range" min={320} max={3000} step={80} value={maxWidth} onChange={(e) => setMaxWidth(Number(e.target.value))} className="mt-2 w-full accent-cyan-400" /></label>
                  <label className="text-[11px] text-zinc-400">Kualitas: {Math.round(quality * 100)}%<input type="range" min={0.4} max={1} step={0.02} value={quality} onChange={(e) => setQuality(Number(e.target.value))} className="mt-2 w-full accent-cyan-400" /></label>
                </div>
              )}

              {familyId === 'audio' && (
                <div className="mt-3 rounded-xl bg-black/25 p-3">
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-[11px] text-zinc-400">Mulai (detik)<input type="number" min={0} step={0.1} value={start} onChange={(e) => setStart(Math.max(0, Number(e.target.value) || 0))} className="input mt-1 text-xs" /></label>
                    <label className="text-[11px] text-zinc-400">Akhir (detik)<input type="number" min={0.1} step={0.1} value={end} onChange={(e) => setEnd(Math.max(0.1, Number(e.target.value) || 0.1))} className="input mt-1 text-xs" /></label>
                  </div>
                  {audio && <p className="mt-2 text-[11px] text-zinc-400">{audio.detik} dtk · {audio.kanal} kanal · {audio.hz} Hz · puncak {audio.puncak} · hening awal {audio.senyapAwal} dtk</p>}
                  <p className="mt-2 text-[10px] text-zinc-500">Pilih target “Potong audio → WAV”. Sisi di luar durasi dipotong otomatis.</p>
                </div>
              )}

              {familyId === 'archive' && <button onClick={bungkusFolder} disabled={Boolean(busy) || !matches.length} className="btn btn-ghost mt-3 text-xs"><FolderOpen className="h-3.5 w-3.5" /> Bungkus folder terpilih (path dipertahankan)</button>}
              {message && <p className="mt-3 whitespace-pre-line rounded-xl border border-cyan-500/20 bg-cyan-500/5 p-3 text-[11px] leading-relaxed text-cyan-100">{message}</p>}
            </div>

            <div className="space-y-4">
              {familyId === 'sheet' && (
                <div className="glass rounded-2xl p-4">
                  <h3 className="text-sm font-semibold text-white">Pratinjau lembar</h3>
                  {sheets.length ? (
                    <>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {sheets.map((sheet, index) => <button key={`${sheet.nama}-${index}`} onClick={() => setSheetIndex(index)} className={`rounded-full px-2.5 py-1 text-[10px] ${sheetIndex === index ? 'bg-cyan-600/30 text-cyan-200 ring-1 ring-cyan-400/30' : 'bg-white/5 text-zinc-400'}`}>{sheet.nama} · {sheet.rows.length} baris</button>)}
                      </div>
                      <div className="mt-3 max-h-64 overflow-auto rounded-xl border border-white/10">
                        <table className="w-full border-collapse text-[11px]">
                          <tbody>
                          {sheets[sheetIndex]?.rows.slice(0, 40).map((row, i) => <tr key={i} className={i === 0 ? 'bg-white/10' : ''}>{row.slice(0, 16).map((cell, j) => <td key={j} className="border-b border-white/5 px-2 py-1.5 text-zinc-300">{cell}</td>)}</tr>)}
                          </tbody>
                        </table>
                      </div>
                      <p className="mt-2 text-[10px] text-zinc-500">Pratinjau maksimal 40 baris × 16 kolom. Target “Excel semua lembar” mempertahankan seluruh lembar.</p>
                    </>
                  ) : <p className="mt-2 text-xs text-zinc-500">Klik “Lembar” pada berkas XLSX/ODS untuk membaca struktur aslinya.</p>}
                </div>
              )}

              {familyId === 'sheet' && (
                <div className="glass rounded-2xl p-4">
                  <h3 className="text-sm font-semibold text-white">Helper tabel cepat</h3>
                  <p className="mt-1 text-[11px] text-zinc-500">Tempel CSV, JSON array objek, atau tabel Markdown.</p>
                  <textarea value={tableText} onChange={(e) => setTableText(e.target.value)} rows={6} className="input mt-2 resize-y font-mono text-[11px]" />
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button onClick={() => unduhTabel('xlsx')} className="btn btn-ghost !py-1.5 text-[11px]">XLSX</button>
                    <button onClick={() => unduhTabel('csv')} className="btn btn-ghost !py-1.5 text-[11px]">CSV</button>
                    <button onClick={() => unduhTabel('md')} className="btn btn-ghost !py-1.5 text-[11px]">Markdown</button>
                  </div>
                </div>
              )}

              <div className="glass rounded-2xl p-4">
                <h3 className="text-sm font-semibold text-white">Hasil siap unduh</h3>
                {results.length === 0 ? <p className="mt-2 text-xs text-zinc-500">Belum ada hasil. Proses berkas untuk membuat output nyata.</p> : (
                  <div className="mt-2 max-h-80 space-y-2 overflow-y-auto">
                    {results.map((result) => (
                      <div key={result.id} className="rounded-xl bg-black/25 p-2.5">
                        <div className="flex items-center gap-2">
                          {result.image && <img src={result.image} alt="" className="h-9 w-9 rounded object-cover" />}
                          <div className="min-w-0 flex-1"><p className="truncate text-xs text-zinc-200">{result.name}</p><p className="truncate text-[10px] text-zinc-500">{result.note}</p></div>
                          <button onClick={() => download(result.name, result.blob)} className="btn btn-ghost !px-2 !py-1 text-[10px]">Unduh</button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function matchesForCount(id: FileFamilyId, attachments: PickedAttachment[]): number {
  return attachments.filter((item) => fileFamily(id).kinds.includes(detectKind(item.file))).length;
}
