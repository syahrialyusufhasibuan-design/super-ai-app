'use client';

import { useEffect, useState } from 'react';
import {
  Archive,
  Blocks,
  Bot,
  BrainCircuit,
  CheckSquare,
  Download,
  FileText,
  Gamepad2,
  Image as ImageIcon,
  Loader2,
  Music2,
  PenTool,
  RefreshCw,
  ShieldCheck,
  Square,
  Trash2,
} from 'lucide-react';
import { download } from '@/lib/store';
import { loadApps, type AppProject } from '@/lib/apps';
import { loadGallery, type GalleryItem } from '@/lib/gallery';
import { clearReports, loadReports, removeReport, type SavedReport } from '@/lib/reports-store';
import { loadSongs, removeSong } from '@/lib/songs-store';
import { loadPlans, removePlan } from '@/lib/reason-store';
import { loadDesigns, removeDesign } from '@/lib/design-store';
import { loadTranscripts, removeTranscript } from '@/lib/transcripts';
import { mergePdfReports, exportPdfLibReport } from '@/lib/doc-export';
import { packArtifacts } from '@/lib/artifacts-pack';
import { getSharedArtifacts, onArtifact, type SharedArtifact } from '@/lib/shared-bus';
import { buildZip } from '@/lib/file-zip';
import { text as zipText, type ZipEntry } from '@/lib/artifact-zip';
import { checkApp, checkCoder, checkDesign, checkGame, checkPlan, checkReport, checkSong, type CheckVerdict } from '@/lib/artifact-check';
import { loadCoders } from '@/lib/workfs';
import { loadGames, removeGame } from '@/lib/game-store';
import { gameHtml, specSummary } from '@/lib/game';
import { midiBlob } from '@/lib/music-midi';
import { musicXmlBlob } from '@/lib/music-xml';
import { planHtml } from '@/lib/reason';
import FileForge from './FileForge';
import { WorkspaceAttachmentDock } from './WorkspaceAttachments';

type Kind = 'app' | 'coder' | 'image' | 'report' | 'music' | 'reason' | 'design' | 'game' | 'transcript' | 'all';

const slugFile = (s: string) => (String(s || 'game').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'game').slice(0, 40);

function Badge({ v }: { v?: CheckVerdict }) {  if (!v) return null;
  const title = [...v.checks.map((c) => `Diperiksa: ${c}`), ...v.problems.map((p) => `Masalah: ${p}`)].join('\n');
  return (
    <span
      title={title}
      className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium ${
        v.ok ? 'bg-emerald-500/15 text-emerald-300' : 'bg-amber-500/15 text-amber-300'
      }`}
    >
      {v.ok ? 'lulus' : `${v.problems.length} masalah`}
    </span>
  );
}

export default function ArtifactsPanel() {
  const [tick, setTick] = useState(0);
  const [filter, setFilter] = useState<Kind>('all');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [merging, setMerging] = useState(false);
  const [packing, setPacking] = useState(false);
  const [checking, setChecking] = useState(false);
  const [verdicts, setVerdicts] = useState<Record<string, CheckVerdict>>({});
  const [msg, setMsg] = useState('');
  const [sharedArtifacts, setSharedArtifacts] = useState<SharedArtifact[]>([]);
  const [packingBus, setPackingBus] = useState(false);
  const [busMsg, setBusMsg] = useState('');

  const refreshShared = async () => {
    try {
      const list = await getSharedArtifacts();
      setSharedArtifacts(list);
    } catch {
      setSharedArtifacts([]);
    }
  };

  useEffect(() => {
    void refreshShared();
    const off = onArtifact(() => { void refreshShared(); });
    return () => off();
  }, []);

  const reports = loadReports();
  const apps = (() => {
    try {
      return loadApps();
    } catch {
      return [] as AppProject[];
    }
  })();
  const coders = loadCoders();
  const songs = loadSongs();
  const transcripts = loadTranscripts();
  const plans = loadPlans();
  const designs = loadDesigns();
  const games = loadGames();
  const gallery = (() => {
    try {
      return loadGallery();
    } catch {
      return [] as GalleryItem[];
    }
  })();

  // Hanya kosongkan pilihan saat daftar datanya dimuat ulang. Kalau ikut reset tiap ganti
  // filter, "Pilih semua laporan" (yang juga menyaring ke Laporan) tidak pernah punya pilihan.
  useEffect(() => {
    setSelected(new Set());
    setVerdicts({});
  }, [tick]);

  const toggle = (id: string) => {
    setSelected((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  };

  const selectAllReports = () => {
    setSelected(new Set(reports.map((r) => r.id)));
    setFilter('report');
  };

  const mergeSelected = async () => {
    const list = reports.filter((r) => selected.has(r.id));
    if (list.length < 2) {
      setMsg('Pilih minimal 2 laporan untuk digabung.');
      return;
    }
    setMerging(true);
    setMsg('');
    try {
      await mergePdfReports(
        list.map((r) => ({ title: r.title, sections: r.sections })),
        `superai-merged-${list.length}laporan.pdf`,
      );
      setMsg(`Berhasil menggabungkan ${list.length} laporan.`);
    } catch (e) {
      setMsg((e as Error).message || 'Merge gagal — pastikan pdf-lib terpasang.');
    } finally {
      setMerging(false);
    }
  };

  const packAll = async () => {
    setPacking(true);
    setMsg('');
    try {
      const pack = await packArtifacts();
      if (pack.counts.files <= 1) {
        setMsg('Tidak ada artefak untuk dikemas — buat laporan, aplikasi, atau proyek coder lebih dulu.');
        return;
      }
      download(pack.filename, new Blob([pack.bytes as unknown as BlobPart], { type: 'application/zip' }), 'application/zip');
      setMsg(
        `ZIP berisi ${pack.counts.files} berkas: ${pack.counts.reports} laporan · ${pack.counts.apps} aplikasi · ${pack.counts.coders} coder · ${pack.counts.songs} lagu · ${pack.counts.transcripts} transkrip · ${pack.counts.plans} rencana · ${pack.counts.designs} cetak biru · ${pack.counts.games} game · ${pack.counts.media} galeri` +
          (pack.warnings.length ? ` (${pack.warnings.length} peringatan, lihat MANIFEST.txt)` : ''),
      );
    } catch (e) {
      setMsg((e as Error).message || 'Pengemasan gagal');
    } finally {
      setPacking(false);
    }
  };

  const runChecks = async () => {
    setChecking(true);
    setMsg('');
    const out: Record<string, CheckVerdict> = {};
    try {
      for (const r of reports) out[r.id] = await checkReport(r);
      for (const a of apps) out[a.id] = checkApp(a);
      for (const c of coders) out[c.id] = checkCoder(c);
      for (const s of songs) out[s.id] = checkSong(s);
      for (const p of plans) out[p.id] = await checkPlan(p);
      for (const d of designs) out[d.id] = checkDesign(d);
      for (const g of games) out[g.id] = checkGame(g);
      setVerdicts(out);
      const list = Object.values(out);
      const bad = list.filter((v) => !v.ok);
      setMsg(
        list.length
          ? `${list.length - bad.length}/${list.length} artefak lulus pemeriksaan${bad.length ? ` — ${bad.length} perlu perbaikan, arahkan kursor ke lencana untuk rinciannya` : ''}`
          : 'Tidak ada artefak untuk diperiksa.',
      );
    } catch (e) {
      setMsg((e as Error).message || 'Pemeriksaan gagal');
    } finally {
      setChecking(false);
    }
  };

  const exportOneReport = async (r: SavedReport) => {
    try {
      await exportPdfLibReport({ title: r.title, sections: r.sections }, `${r.title.slice(0, 40)}.pdf`);
    } catch (e) {
      setMsg((e as Error).message || 'Export gagal');
    }
  };

  const downloadAttachment = (a: SharedArtifact, att: SharedArtifact['attachments'][number]) => {
    try {
      if (att.dataUrl) {
        const anchor = document.createElement('a');
        anchor.href = att.dataUrl;
        anchor.download = att.name;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        return;
      }
      const blob = new Blob([att.text || ''], { type: att.mime || 'text/plain' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = att.name;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setBusMsg((e as Error).message || 'Unduh gagal');
    }
  };

  const packBus = async () => {
    setPackingBus(true);
    setBusMsg('');
    try {
      const entries: ZipEntry[] = [];
      for (const a of sharedArtifacts) {
        const dir = `${a.from || 'bus'}/${a.id}`;
        entries.push({ path: `${dir}/artefak.json`, data: zipText(JSON.stringify(a, null, 2)) });
        for (const att of a.attachments) {
          if (att.dataUrl) {
            const m = att.dataUrl.match(/^data:([^;]+);base64,(.+)$/);
            if (m) {
              const bin = atob(m[2]);
              const bytes = new Uint8Array(bin.length);
              for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
              entries.push({ path: `${dir}/${att.name}`, data: bytes });
            }
          } else if (att.text) {
            entries.push({ path: `${dir}/${att.name}`, data: zipText(att.text) });
          }
        }
      }
      if (entries.length === 0) {
        setBusMsg('Belum ada file hasil di bus bersama.');
        return;
      }
      const bytes = await buildZip(entries);
      const blob = new Blob([bytes as unknown as BlobPart], { type: 'application/zip' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `ruang-kerja-proyek-${new Date().toISOString().slice(0, 10)}.zip`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setBusMsg(`ZIP berisi ${entries.length} berkas dari ${sharedArtifacts.length} artefak.`);
    } catch (e) {
      setBusMsg((e as Error).message || 'Pengemasan gagal');
    } finally {
      setPackingBus(false);
    }
  };

  return (
    <section className="flex h-full min-h-0 flex-col bg-[#090B10]">
      <WorkspaceAttachmentDock inline title="Lampiran File Forge" />
      <header className="flex flex-wrap items-center gap-2 border-b border-white/5 px-4 py-3">
        <Archive className="h-5 w-5 text-cyan-400" />
        <div>
          <h2 className="text-sm font-semibold tracking-tight">Artefak Proyek</h2>
          <p className="text-[11px] text-zinc-500">Aplikasi · coder · laporan PDF · lagu MIDI/MusicXML · transkrip · penalaran terverifikasi · cetak biru · game 3D</p>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          {(['all', 'app', 'coder', 'report', 'music', 'transcript', 'reason', 'design', 'game', 'image'] as const).map((k) => (
            <button
              key={k}
              onClick={() => setFilter(k)}
              className={`rounded-full px-2.5 py-1 text-[11px] ${
                filter === k ? 'bg-cyan-600/30 text-cyan-200 ring-1 ring-cyan-500/40' : 'bg-white/5 text-zinc-400 hover:bg-white/10'
              }`}
            >
              {k === 'all' ? 'Semua' : k === 'report' ? 'Laporan' : k === 'app' ? 'App' : k === 'coder' ? 'Coder' : k === 'music' ? 'Musik' : k === 'transcript' ? 'Transkrip' : k === 'reason' ? 'Penalaran' : k === 'design' ? 'Desain' : k === 'game' ? 'Game' : 'Media'}
            </button>
          ))}
          <button onClick={() => setTick((t) => t + 1)} className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10" title="Muat ulang">
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* Merge toolbar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-white/5 bg-[#0B0E17] px-4 py-2">
        <FileText className="h-4 w-4 text-sky-400" />
        <span className="text-[12px] text-zinc-400">
          Laporan tersimpan: <strong className="text-slate-200">{reports.length}</strong>
        </span>
        <button onClick={selectAllReports} className="rounded-lg bg-white/5 px-2 py-1 text-[11px] text-zinc-300 hover:bg-white/10">
          Pilih semua laporan
        </button>
        <button
          onClick={mergeSelected}
          disabled={merging || selected.size < 2}
          className="flex items-center gap-1.5 rounded-lg bg-emerald-600/90 px-3 py-1.5 text-[12px] font-medium text-white hover:bg-emerald-500 disabled:opacity-40"
        >
          {merging ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
          Merge PDF ({selected.size})
        </button>
        <button
          onClick={packAll}
          disabled={packing}
          className="flex items-center gap-1.5 rounded-lg bg-sky-600/80 px-3 py-1.5 text-[12px] font-medium text-white hover:bg-sky-500 disabled:opacity-40"
          title="Semua laporan, aplikasi, proyek coder, dan daftar galeri dalam satu arsip"
        >
          {packing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Archive className="h-3.5 w-3.5" />}
          Ekspor semua (ZIP)
        </button>
        <button
          onClick={runChecks}
          disabled={checking}
          className="flex items-center gap-1.5 rounded-lg bg-white/5 px-3 py-1.5 text-[12px] text-zinc-200 hover:bg-white/10 disabled:opacity-40"
          title="Jalankan pemeriksa yang sama dipakai agen: lint HTML, ruang kerja berkas, dan pembangunan PDF sungguhan"
        >
          {checking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="h-3.5 w-3.5" />}
          Periksa mutu
        </button>
        {msg && <span className="text-[11px] text-cyan-300/90">{msg}</span>}
        <button
          onClick={() => {
            if (confirm('Hapus semua laporan tersimpan?')) {
              clearReports();
              setTick((t) => t + 1);
            }
          }}
          className="ml-auto rounded-lg p-1.5 text-zinc-500 hover:bg-red-500/20 hover:text-red-300"
          title="Hapus semua laporan"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Ruang kerja proyek: file hasil dari bus bersama (kode, dokumen, gambar) */}
      <div className="border-b border-white/5 bg-[#0B0E17] px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <Archive className="h-4 w-4 text-cyan-400" />
          <span className="text-[12px] font-medium text-slate-200">Ruang Kerja Proyek (bus bersama)</span>
          <span className="text-[11px] text-zinc-500">{sharedArtifacts.length} artefak · {sharedArtifacts.reduce((n, a) => n + a.attachments.length, 0)} lampiran</span>
          <button
            onClick={packBus}
            disabled={packingBus || sharedArtifacts.length === 0}
            className="ml-auto flex items-center gap-1.5 rounded-lg bg-sky-600/80 px-3 py-1.5 text-[12px] font-medium text-white hover:bg-sky-500 disabled:opacity-40"
          >
            {packingBus ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Archive className="h-3.5 w-3.5" />}
            Ekspor ZIP
          </button>
          <button onClick={() => void refreshShared()} className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10" title="Muat ulang">
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>
        {busMsg && <p className="mt-1 text-[11px] text-cyan-300/90">{busMsg}</p>}
        {sharedArtifacts.length === 0 ? (
          <p className="mt-2 text-[11px] text-zinc-500">Belum ada file hasil di bus bersama. Buat gambar/slide/website dari chat agar muncul di sini.</p>
        ) : (
          <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto">
            {sharedArtifacts.map((a) => (
              <li key={a.id} className="rounded-lg border border-white/5 bg-[#0F141E] px-3 py-2">
                <div className="flex items-center gap-2 text-[11px]">
                  <span className="font-medium text-slate-200">{a.from}</span>
                  <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] uppercase text-zinc-500">{a.kind}</span>
                  <span className="ml-auto text-zinc-500">{new Date(a.timestamp).toLocaleString('id-ID')}</span>
                </div>
                {a.data && a.data.length < 200 && (
                  <p className="mt-1 line-clamp-2 text-[10px] text-zinc-400">{a.data}</p>
                )}
                {a.attachments.length > 0 && (
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {a.attachments.map((att, i) => (
                      <button
                        key={i}
                        onClick={() => downloadAttachment(a, att)}
                        className="flex items-center gap-1 rounded bg-white/5 px-2 py-0.5 text-[10px] text-zinc-300 hover:bg-white/10"
                        title={`Unduh ${att.name}`}
                      >
                        <Download className="h-3 w-3" /> {att.name}
                      </button>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <div className="mx-auto max-w-4xl">
          <FileForge />
        </div>
        <ul className="mx-auto mt-4 grid max-w-4xl gap-2">
          {/* Reports */}
          {(filter === 'all' || filter === 'report') &&
            reports.map((r) => {
              const on = selected.has(r.id);
              return (
                <li
                  key={r.id}
                  className={`flex items-start gap-3 rounded-xl border px-3 py-2.5 ${
                    on ? 'border-emerald-500/40 bg-emerald-500/5' : 'border-white/5 bg-[#0F141E]'
                  }`}
                >
                  <button onClick={() => toggle(r.id)} className="mt-1 text-emerald-400">
                    {on ? <CheckSquare className="h-4 w-4" /> : <Square className="h-4 w-4 text-zinc-500" />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <FileText className="h-3.5 w-3.5 text-sky-400" />
                      <span className="truncate text-sm font-medium text-slate-100">{r.title}</span>
                      <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] uppercase text-zinc-500">PDF</span>
                      <Badge v={verdicts[r.id]} />
                    </div>
                    <p className="text-[11px] text-zinc-500">
                      {r.sections?.length || 0} bagian · {new Date(r.savedAt).toLocaleString('id-ID')}
                    </p>
                  </div>
                  <button
                    onClick={() => exportOneReport(r)}
                    className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
                    title="Unduh PDF"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => {
                      removeReport(r.id);
                      setTick((t) => t + 1);
                    }}
                    className="rounded-lg p-1.5 text-zinc-500 hover:bg-red-500/20 hover:text-red-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              );
            })}

          {(filter === 'all' || filter === 'app') &&
            apps.map((a) => (
              <li key={a.id} className="flex items-start gap-3 rounded-xl border border-white/5 bg-[#0F141E] px-3 py-2.5">
                <Blocks className="mt-1 h-4 w-4 text-teal-400" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium">{a.name || 'Aplikasi'}</span>
                    <Badge v={verdicts[a.id]} />
                  </div>
                  <p className="truncate text-[11px] text-zinc-500">{(a.prompt || '').slice(0, 80)}</p>
                </div>
                <button
                  onClick={() => download(`app-${a.id}.json`, JSON.stringify(a, null, 2), 'application/json')}
                  className="rounded-lg p-1.5 text-zinc-500 hover:bg-white/10"
                  title="Unduh proyek JSON"
                >
                  <Download className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => download(`${(a.name || 'aplikasi').replace(/[^\w-]+/g, '-').slice(0, 48)}.html`, a.html, 'text/html')}
                  className="rounded-lg p-1.5 text-zinc-500 hover:bg-white/10 hover:text-teal-300"
                  title="Unduh HTML mandiri"
                >
                  <Download className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}

          {(filter === 'all' || filter === 'coder') &&
            coders.map((c) => (
              <li key={c.id} className="flex items-start gap-3 rounded-xl border border-white/5 bg-[#0F141E] px-3 py-2.5">
                <Bot className="mt-1 h-4 w-4 text-lime-400" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium">{c.name || 'Proyek Coder'}</span>
                    <Badge v={verdicts[c.id]} />
                  </div>
                  <p className="truncate text-[11px] text-zinc-500">
                    {c.files?.length || 0} berkas · {(c.prompt || '').slice(0, 60)}
                  </p>
                </div>
              </li>
            ))}

          {(filter === 'all' || filter === 'transcript') &&
            transcripts.map((t) => (
              <li key={t.id} className="flex items-start gap-3 rounded-xl border border-white/5 bg-[#0F141E] px-3 py-2.5">
                <FileText className="mt-1 h-4 w-4 text-cyan-400" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium text-slate-100">{t.title}</span>
                    <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] uppercase text-zinc-500">TXT</span>
                  </div>
                  <p className="truncate text-[11px] text-zinc-500">{t.source} · {new Date(t.savedAt).toLocaleString('id-ID')}</p>
                  <p className="mt-1 line-clamp-2 whitespace-pre-line text-[11px] text-zinc-400">{t.text}</p>
                </div>
                <button
                  onClick={() => download(`${slugFile(t.title)}-${t.id}.txt`, t.text, 'text/plain')}
                  className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
                  title="Unduh transkrip teks"
                >
                  <Download className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => {
                    removeTranscript(t.id);
                    setTick((tick) => tick + 1);
                  }}
                  className="rounded-lg p-1.5 text-zinc-500 hover:bg-red-500/20 hover:text-red-300"
                  title="Hapus transkrip"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}

          {(filter === 'all' || filter === 'music') &&
            songs.map((s) => (
              <li key={s.id} className="flex items-start gap-3 rounded-xl border border-white/5 bg-[#0F141E] px-3 py-2.5">
                <Music2 className="mt-1 h-4 w-4 text-pink-400" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium">{s.spec.title || 'Lagu'}</span>
                    <Badge v={verdicts[s.id]} />
                  </div>
                  <p className="truncate text-[11px] text-zinc-500">
                    {s.spec.bpm} BPM · {s.spec.key} {s.spec.scale} · {s.spec.sections.length} bagian ·{' '}
                    {new Date(s.savedAt).toLocaleString('id-ID')}
                  </p>
                </div>
                <button
                  onClick={() => download(`${slugFile(s.spec.title)}.musicxml`, musicXmlBlob(s.spec), 'application/vnd.recordare.musicxml+xml')}
                  className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
                  title="Unduh MusicXML"
                >
                  <FileText className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => download(`${s.spec.title || 'lagu'}.mid`, midiBlob(s.spec), 'audio/midi')}
                  className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
                  title="Unduh MIDI"
                >
                  <Download className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => {
                    removeSong(s.id);
                    setTick((t) => t + 1);
                  }}
                  className="rounded-lg p-1.5 text-zinc-500 hover:bg-red-500/20 hover:text-red-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}

          {/* Rencana penalaran: verifier-nya dijalankan lagi, bukan dibaca dari catatan lama */}
          {(filter === 'all' || filter === 'reason') &&
            plans.map((p) => (
              <li key={p.id} className="flex items-start gap-3 rounded-xl border border-white/5 bg-[#0F141E] px-3 py-2.5">
                <BrainCircuit className="mt-1 h-4 w-4 text-yellow-400" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium">{p.task.title}</span>
                    <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] uppercase text-zinc-500">Penalaran</span>
                    <Badge v={verdicts[p.id]} />
                  </div>
                  <p className="truncate text-[11px] text-zinc-500">
                    {p.task.cases.length} kasus uji · {(p.report?.results || []).filter((r) => r.pass).length} lulus saat disimpan ·{' '}
                    {new Date(p.savedAt).toLocaleString('id-ID')}
                  </p>
                </div>
                <button
                  onClick={() => download(`${p.task.title.slice(0, 40) || 'rencana'}.html`, planHtml(p.task), 'text/html')}
                  className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
                  title="Unduh halaman verifikasi mandiri (dihitung ulang di browser)"
                >
                  <Download className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => {
                    removePlan(p.id);
                    setTick((t) => t + 1);
                  }}
                  className="rounded-lg p-1.5 text-zinc-500 hover:bg-red-500/20 hover:text-red-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}

          {(filter === 'all' || filter === 'design') &&
            designs.map((d) => (
              <li key={d.id} className="flex items-start gap-3 rounded-xl border border-white/5 bg-[#0F141E] px-3 py-2.5">
                <PenTool className="mt-1 h-4 w-4 text-fuchsia-400" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium">{d.bp.title}</span>
                    <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] uppercase text-zinc-500">Desain</span>
                    <Badge v={verdicts[d.id]} />
                  </div>
                  <p className="truncate text-[11px] text-zinc-500">
                    {d.bp.screens.length} layar · {d.bp.components.length} komponen · {d.bp.flows.length} alur ·{' '}
                    {new Date(d.savedAt).toLocaleString('id-ID')}
                  </p>
                </div>
                <button
                  onClick={() => {
                    removeDesign(d.id);
                    setTick((t) => t + 1);
                  }}
                  className="rounded-lg p-1.5 text-zinc-500 hover:bg-red-500/20 hover:text-red-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}

          {/* Game: berkas main dibangun ulang dari spesifikasi, jadi tidak ada salinan mesin basi */}
          {(filter === 'all' || filter === 'game') &&
            games.map((g) => (
              <li key={g.id} className="flex items-start gap-3 rounded-xl border border-white/5 bg-[#0F141E] px-3 py-2.5">
                <Gamepad2 className="mt-1 h-4 w-4 text-orange-400" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium">{g.spec.title}</span>
                    <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] uppercase text-zinc-500">Game 3D</span>
                    <Badge v={verdicts[g.id]} />
                  </div>
                  <p className="truncate text-[11px] text-zinc-500">
                    {specSummary(g.spec)} · rekor {g.best} · {new Date(g.savedAt).toLocaleString('id-ID')}
                  </p>
                </div>
                <button
                  onClick={() => download(`${slugFile(g.spec.title)}.html`, gameHtml(g.spec), 'text/html')}
                  className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
                  title="Unduh berkas main (satu HTML, dibuka tanpa server dan tanpa internet)"
                >
                  <Download className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => {
                    removeGame(g.id);
                    setTick((t) => t + 1);
                  }}
                  className="rounded-lg p-1.5 text-zinc-500 hover:bg-red-500/20 hover:text-red-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}

          {(filter === 'all' || filter === 'image') &&
            gallery.map((g) => (
              <li key={g.id} className="flex items-start gap-3 rounded-xl border border-white/5 bg-[#0F141E] px-3 py-2.5">
                <ImageIcon className="mt-1 h-4 w-4 text-fuchsia-400" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm">{(g.prompt || 'Gambar').slice(0, 60)}</div>
                  <p className="text-[10px] text-zinc-600">{g.ts ? new Date(g.ts).toLocaleString('id-ID') : ''}</p>
                </div>
              </li>
            ))}

          {filter === 'transcript' && transcripts.length === 0 && (
            <p className="py-12 text-center text-sm text-zinc-500">Belum ada transkrip. Rekam/unggah audio di Studio Suara atau tekan “Simpan ke Artefak”.</p>
          )}
          {filter === 'music' && songs.length === 0 && (
            <p className="py-12 text-center text-sm text-zinc-500">Belum ada lagu. Buat di Music Lab lalu tekan “Simpan ke Artefak”.</p>
          )}
          {filter === 'reason' && plans.length === 0 && (
            <p className="py-12 text-center text-sm text-zinc-500">Belum ada rencana penalaran. Susun soal di Reason Lab, lalu simpan setelah verifier lulus.</p>
          )}
          {filter === 'design' && designs.length === 0 && (
            <p className="py-12 text-center text-sm text-zinc-500">Belum ada cetak biru. Rancang di Studio Desain lalu tekan “Simpan ke Artefak”.</p>
          )}
          {filter === 'game' && games.length === 0 && (
            <p className="py-12 text-center text-sm text-zinc-500">
              Belum ada game tersimpan. Buat di Studio Game — berkas mainnya satu HTML, bisa dibuka tanpa server.
            </p>
          )}
          {filter === 'report' && reports.length === 0 && (
            <p className="py-12 text-center text-sm text-zinc-500">
              Belum ada laporan. Generate di DocForge lalu export PDF — laporan otomatis tersimpan di sini.
            </p>
          )}
          {filter === 'all' && !reports.length && !apps.length && !coders.length && !gallery.length && !songs.length && !transcripts.length && !plans.length && !designs.length && !games.length && (
            <p className="py-12 text-center text-sm text-zinc-500">Belum ada artefak.</p>
          )}
        </ul>
      </div>
    </section>
  );
}
