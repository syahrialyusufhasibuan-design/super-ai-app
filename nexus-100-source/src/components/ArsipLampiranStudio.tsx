'use client';

import { useEffect, useMemo, useState } from 'react';
import { Archive, Eye, Folder, FolderOpen, FolderTree, Gamepad2, Loader2, RefreshCw, RotateCw, Search, X } from 'lucide-react';
import AttachmentUseButton from '@/components/AttachmentUseButton';
import { WorkspaceAttachmentDock } from '@/components/WorkspaceAttachments';
import {
  EKSTENSI_GAMBAR,
  PratinjauBerkas,
  ekstensiBerkas,
  ikonJenis,
  jenisPratinjau,
  targetPratinjau,
  type TargetPratinjau,
} from '@/components/PratinjauBerkas';

interface BerkasArsip {
  path: string;
  size: number;
}

interface HasilArsip {
  id: string;
  label: string;
  folder: string;
  ada: boolean;
  totalBerkas: number;
  totalByte: number;
  berkas: BerkasArsip[];
}

type Kategori = 'semua' | 'teks' | 'kode' | 'gambar' | 'dokumen' | 'lainnya';

const KATEGORI: { id: Kategori; label: string }[] = [
  { id: 'semua', label: 'Semua' },
  { id: 'teks', label: 'Teks' },
  { id: 'kode', label: 'Kode' },
  { id: 'gambar', label: 'Gambar' },
  { id: 'dokumen', label: 'Dokumen' },
  { id: 'lainnya', label: 'Lainnya' },
];

const EKSTENSI_KODE = new Set([
  'js', 'mjs', 'cjs', 'jsx', 'ts', 'tsx', 'py', 'c', 'h', 'cpp', 'hpp', 'java', 'go', 'rs', 'rb', 'php', 'sql',
  'sh', 'bat', 'ps1', 's', 'asm',
]);
const EKSTENSI_DOKUMEN = new Set(['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'odt', 'ods', 'odp', 'rtf']);
const EKSTENSI_TEKS_MURNI = new Set([
  'txt', 'md', 'markdown', 'csv', 'log', 'json', 'xml', 'yml', 'yaml', 'toml', 'ini', 'cfg', 'conf', 'html', 'htm', 'css', 'scss',
]);

interface SimpulFolder {
  path: string;
  nama: string;
  kedalaman: number;
  jumlah: number;
}

function kategoriBerkas(p: string): Exclude<Kategori, 'semua'> {
  const ext = ekstensiBerkas(p);
  if (EKSTENSI_GAMBAR.has(ext)) return 'gambar';
  if (EKSTENSI_DOKUMEN.has(ext)) return 'dokumen';
  if (EKSTENSI_KODE.has(ext)) return 'kode';
  if (EKSTENSI_TEKS_MURNI.has(ext)) return 'teks';
  return 'lainnya';
}

/** Susun pohon folder dari daftar path berkas; jumlah = total berkas di dalam folder beserta subfoldernya. */
function buatPohonFolder(berkas: BerkasArsip[]): SimpulFolder[] {
  const jumlah = new Map<string, number>();
  for (const f of berkas) {
    const bagian = f.path.split('/');
    for (let i = 1; i < bagian.length; i++) {
      const dir = bagian.slice(0, i).join('/');
      jumlah.set(dir, (jumlah.get(dir) ?? 0) + 1);
    }
  }
  return [...jumlah.keys()]
    .sort((a, b) => a.localeCompare(b))
    .map((dir) => ({
      path: dir,
      nama: dir.slice(dir.lastIndexOf('/') + 1),
      kedalaman: dir.split('/').length - 1,
      jumlah: jumlah.get(dir) ?? 0,
    }));
}

/** Halaman game yang bisa dimainkan di bingkai pasir untuk folder arsip tertentu. */
const GAME_ENTRY: Record<string, string> = {
  Gameku_Retro_SNES: 'index.html',
  'tekken-3-recompiled-2-1': 'universal-fighter/index.html',
};

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

/** Studio satu folder arsip: daftar isi, pencarian, dan pratinjau teks/gambar. */
export default function ArsipLampiranStudio({ arsipId }: { arsipId: string }) {
  const [arsip, setArsip] = useState<HasilArsip | null>(null);
  const [query, setQuery] = useState('');
  const [cariIsi, setCariIsi] = useState('');
  const [hasilCariIsi, setHasilCariIsi] = useState<{ path: string; baris: number; cuplikan: string; folder: string }[]>([]);
  const [memuatCariIsi, setMemuatCariIsi] = useState(false);
  const [memuat, setMemuat] = useState(true);
  const [galat, setGalat] = useState('');
  const [pratinjau, setPratinjau] = useState<TargetPratinjau | null>(null);
  const [mainTerbuka, setMainTerbuka] = useState(false);
  const [mainKunci, setMainKunci] = useState(0);
  const [folderAktif, setFolderAktif] = useState('');
  const [kategoriAktif, setKategoriAktif] = useState<Kategori>('semua');
  const gamePath = GAME_ENTRY[arsipId];
  const urlGame = gamePath ? `/api/arsip-game/${encodeURIComponent(arsipId)}/${gamePath.split('/').map(encodeURIComponent).join('/')}` : null;

  const muat = async () => {
    setMemuat(true);
    setGalat('');
    try {
      const res = await fetch(`/api/arsip-lampiran?id=${encodeURIComponent(arsipId)}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { arsip?: HasilArsip[] };
      setArsip(Array.isArray(data.arsip) ? (data.arsip[0] ?? null) : null);
    } catch (e) {
      setGalat((e as Error).message || 'Gagal memuat daftar arsip.');
    } finally {
      setMemuat(false);
    }
  };

  useEffect(() => {
    setFolderAktif('');
    setKategoriAktif('semua');
    void muat();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arsipId]);

  const bukaPratinjau = (folder: string, berkasPath: string) => setPratinjau(targetPratinjau(folder, berkasPath));

  useEffect(() => {
    const kata = cariIsi.trim();
    if (!kata || !arsip?.folder) {
      setHasilCariIsi([]);
      setMemuatCariIsi(false);
      return;
    }
    let batal = false;
    setMemuatCariIsi(true);
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/arsip-lampiran/cari?folder=${encodeURIComponent(arsip.folder)}&q=${encodeURIComponent(kata)}`,
          { cache: 'no-store' },
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as { hasil?: { path: string; baris: number; cuplikan: string; folder?: string }[] };
        if (batal) return;
        setHasilCariIsi(
          Array.isArray(data.hasil)
            ? data.hasil.map((h) => ({ ...h, folder: h.folder || arsip?.folder || arsipId }))
            : [],
        );
      } catch {
        if (!batal) setHasilCariIsi([]);
      } finally {
        if (!batal) setMemuatCariIsi(false);
      }
    }, 350);
    return () => {
      batal = true;
      clearTimeout(timer);
    };
  }, [cariIsi, arsip?.folder, arsipId]);

  useEffect(() => {
    if (!mainTerbuka) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMainTerbuka(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mainTerbuka]);

  const kata = query.trim().toLowerCase();
  const semuaBerkas = useMemo(() => arsip?.berkas ?? [], [arsip]);
  const pohon = useMemo(() => buatPohonFolder(semuaBerkas), [semuaBerkas]);

  // Filter folder dan pencarian lebih dulu, supaya angka tiap jenis mengikuti keduanya.
  const berkasDiFolder = useMemo(() => {
    const diFolder = folderAktif ? semuaBerkas.filter((f) => f.path.startsWith(`${folderAktif}/`)) : semuaBerkas;
    return kata ? diFolder.filter((f) => f.path.toLowerCase().includes(kata)) : diFolder;
  }, [semuaBerkas, folderAktif, kata]);

  const jumlahKategori = useMemo(() => {
    const n: Record<Kategori, number> = { semua: berkasDiFolder.length, teks: 0, kode: 0, gambar: 0, dokumen: 0, lainnya: 0 };
    for (const f of berkasDiFolder) n[kategoriBerkas(f.path)] += 1;
    return n;
  }, [berkasDiFolder]);

  const berkasTampil = useMemo(
    () => (kategoriAktif === 'semua' ? berkasDiFolder : berkasDiFolder.filter((f) => kategoriBerkas(f.path) === kategoriAktif)),
    [berkasDiFolder, kategoriAktif],
  );
  const totalTampil = berkasTampil.length;
  const judul = arsip ? `Studio ${arsip.label}` : `Studio ${arsipId}`;

  return (
    <section className="flex h-full min-h-0 flex-col bg-[#090B10]">
      <WorkspaceAttachmentDock inline title={`Lampiran ${judul}`} />
      <header className="flex flex-wrap items-center gap-2 border-b border-white/5 px-4 py-3">
        <Archive className="h-5 w-5 text-amber-300" />
        <div className="min-w-0">
          <h2 className="text-sm font-semibold tracking-tight">{judul}</h2>
          <p className="text-[11px] text-zinc-500">
            Daftar isi folder hasil ekstrak zip lampiran {arsipId}. Klik berkas teks, gambar, PDF, Word, atau Excel untuk melihat pratinjaunya.{gamePath ? ` Halaman game ${gamePath} dapat dimainkan di dalam studio.` : ''}
          </p>
        </div>
        <button onClick={() => void muat()} disabled={memuat} className="btn btn-ghost ml-auto flex items-center gap-1.5 text-xs disabled:opacity-40">
          {memuat ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />} Muat ulang
        </button>
      </header>

      <div className="flex flex-wrap items-center gap-2 border-b border-white/5 px-4 py-2.5">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari nama berkas…"
            aria-label={`Cari berkas ${judul}`}
            className="input w-full pl-8 text-xs"
          />
        </div>
        <AttachmentUseButton onlyText onUse={(text) => setQuery(text.split('\n')[0].slice(0, 80))} />
        <span className="text-[11px] text-zinc-500">{totalTampil} berkas tampil</span>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-white/5 px-4 py-2.5">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
          <input
            value={cariIsi}
            onChange={(e) => setCariIsi(e.target.value)}
            placeholder="Cari isi berkas…"
            aria-label={`Cari isi berkas ${judul}`}
            className="input w-full pl-8 text-xs"
          />
        </div>
        {memuatCariIsi && <Loader2 className="h-3.5 w-3.5 animate-spin text-zinc-500" />}
        {cariIsi.trim() && !memuatCariIsi && (
          <span className="text-[11px] text-zinc-500">{hasilCariIsi.length} berkas cocok</span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5 border-b border-white/5 px-4 py-2" role="group" aria-label={`Filter jenis berkas ${judul}`}>
        {KATEGORI.map((k) => {
          const aktif = kategoriAktif === k.id;
          return (
            <button
              key={k.id}
              type="button"
              data-jenis={k.id}
              aria-pressed={aktif}
              onClick={() => setKategoriAktif(k.id)}
              className={`rounded-full border px-2.5 py-1 text-[11px] transition-colors ${
                aktif
                  ? 'border-amber-300/60 bg-amber-300/15 text-amber-100'
                  : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:bg-white/10'
              }`}
            >
              {k.label} <span className="text-zinc-500">{jumlahKategori[k.id]}</span>
            </button>
          );
        })}
        {folderAktif && (
          <span className="ml-1 flex min-w-0 items-center gap-1 text-[11px] text-zinc-500">
            Folder: <span className="truncate font-mono text-zinc-300" title={folderAktif}>{folderAktif}/</span>
            <button
              type="button"
              onClick={() => setFolderAktif('')}
              className="ml-1 text-zinc-400 underline decoration-dotted hover:text-white"
            >
              hapus
            </button>
          </span>
        )}
      </div>

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        {arsip && arsip.ada && pohon.length > 0 && (
          <aside className="max-h-56 w-full shrink-0 overflow-y-auto border-b border-white/5 p-3 md:max-h-none md:w-60 md:border-b-0 md:border-r" aria-label={`Pohon folder ${judul}`}>
            <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
              <FolderTree className="h-3.5 w-3.5" /> Folder
            </div>
            <ul className="space-y-0.5 text-[11px]">
              <li>
                <button
                  type="button"
                  data-folder=""
                  aria-pressed={folderAktif === ''}
                  onClick={() => setFolderAktif('')}
                  className={`flex w-full items-center gap-1.5 rounded px-2 py-1 text-left ${
                    folderAktif === '' ? 'bg-white/10 text-white' : 'text-zinc-400 hover:bg-white/5'
                  }`}
                >
                  <FolderOpen className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                  <span className="min-w-0 flex-1 truncate">Semua berkas</span>
                  <span className="shrink-0 text-zinc-500">{semuaBerkas.length}</span>
                </button>
              </li>
              {pohon.map((s) => {
                const aktif = folderAktif === s.path;
                return (
                  <li key={s.path}>
                    <button
                      type="button"
                      data-folder={s.path}
                      aria-pressed={aktif}
                      onClick={() => setFolderAktif(s.path)}
                      title={s.path}
                      className={`flex w-full items-center gap-1.5 rounded py-1 pr-2 text-left ${
                        aktif ? 'bg-white/10 text-white' : 'text-zinc-400 hover:bg-white/5'
                      }`}
                      style={{ paddingLeft: `${8 + s.kedalaman * 12}px` }}
                    >
                      {aktif ? (
                        <FolderOpen className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                      ) : (
                        <Folder className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                      )}
                      <span className="min-w-0 flex-1 truncate">{s.nama}</span>
                      <span className="shrink-0 text-zinc-500">{s.jumlah}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </aside>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {galat && <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">{galat}</p>}
        {memuat && !arsip && !galat && (
          <p className="flex items-center gap-2 text-xs text-zinc-400">
            <Loader2 className="h-4 w-4 animate-spin" /> Memuat daftar isi arsip…
          </p>
        )}
        {urlGame && gamePath && (
          <article className="glass mb-3 flex flex-wrap items-center gap-3 rounded-2xl p-4">
            <Gamepad2 className="h-5 w-5 text-amber-300" />
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-semibold">Pratinjau game</h3>
              <p className="text-[11px] text-zinc-500">
                Mainkan <span className="font-mono">{gamePath}</span> di bingkai pasir (sandbox) di dalam studio ini.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setMainKunci((n) => n + 1);
                setMainTerbuka(true);
              }}
              className="btn btn-primary flex items-center gap-1.5 text-xs"
            >
              <Gamepad2 className="h-3.5 w-3.5" /> Mainkan game
            </button>
          </article>
        )}
        {!memuat && !galat && arsip && (
          <article className="glass rounded-2xl p-4">
            <div className="flex items-center gap-2">
              <FolderOpen className="h-4 w-4 text-amber-300" />
              <h3 className="text-sm font-semibold">{arsip.folder}/</h3>
              <span className="ml-auto rounded-full bg-white/5 px-2 py-0.5 text-[10px] text-zinc-400">
                {arsip.berkas.length} berkas · {formatBytes(arsip.totalByte)}
              </span>
            </div>
            {!arsip.ada ? (
              <p className="mt-3 text-xs text-zinc-500">Folder belum ada di akar proyek. Ekstrak zip {arsip.label} lebih dulu.</p>
            ) : arsip.berkas.length === 0 ? (
              <p className="mt-3 text-xs text-zinc-500">{kata ? 'Tidak ada berkas yang cocok.' : 'Folder kosong.'}</p>
            ) : cariIsi.trim() ? (
              hasilCariIsi.length === 0 ? (
                <p className="mt-3 text-xs text-zinc-500">{memuatCariIsi ? 'Mencari…' : 'Tidak ada berkas yang cocok.'}</p>
              ) : (
                <ul className="mt-3 max-h-[55vh] space-y-1 overflow-y-auto font-mono text-[11px] text-zinc-300">
                  {hasilCariIsi.map((h, idx) => {
                    const jenis = jenisPratinjau(h.path);
                    const isi = (
                      <>
                        <span className="flex items-center gap-2">
                          {ikonJenis(jenis, 'h-3 w-3 shrink-0')}
                          <span className="min-w-0 flex-1 truncate">{h.path}</span>
                          <span className="shrink-0 text-zinc-500">baris {h.baris}</span>
                        </span>
                        <span className="line-clamp-2 text-[10px] text-zinc-500">{h.cuplikan}</span>
                      </>
                    );
                    return (
                      <li key={`${h.folder}-${h.path}-${idx}`} title={h.path}>
                        {jenis ? (
                          <button
                            type="button"
                            onClick={() => bukaPratinjau(h.folder, h.path)}
                            className="group flex w-full flex-col gap-0.5 rounded px-1.5 py-1 text-left hover:bg-white/10"
                            aria-label={`Pratinjau ${h.path}`}
                          >
                            {isi}
                          </button>
                        ) : (
                          <div className="flex flex-col gap-0.5 rounded px-1.5 py-1">{isi}</div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )
            ) : berkasTampil.length === 0 ? (
              <p className="mt-3 text-xs text-zinc-500">Tidak ada berkas yang cocok.</p>
            ) : (
              <ul className="mt-3 max-h-[55vh] space-y-1 overflow-y-auto font-mono text-[11px] text-zinc-300">
                {berkasTampil.map((f) => {
                  const jenis = jenisPratinjau(f.path);
                  const isi = (
                    <>
                      {ikonJenis(jenis, 'h-3 w-3 shrink-0')}
                      <span className="min-w-0 flex-1 truncate">
                        {folderAktif && f.path.startsWith(`${folderAktif}/`) ? f.path.slice(folderAktif.length + 1) : f.path}
                      </span>
                      {jenis && <Eye className="h-3 w-3 shrink-0 text-zinc-500 opacity-0 group-hover:opacity-100" />}
                      <span className="shrink-0 text-zinc-500">{formatBytes(f.size)}</span>
                    </>
                  );
                  return (
                    <li key={f.path} title={f.path}>
                      {jenis ? (
                        <button
                          type="button"
                          onClick={() => bukaPratinjau(arsip.folder, f.path)}
                          className="group flex w-full items-center gap-2 rounded px-1.5 py-0.5 text-left hover:bg-white/10"
                          aria-label={`Pratinjau ${f.path}`}
                        >
                          {isi}
                        </button>
                      ) : (
                        <div className="flex items-center gap-2 rounded px-1.5 py-0.5">{isi}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </article>
        )}
      </div>
      </div>

      {urlGame && gamePath && mainTerbuka && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Pratinjau game ${gamePath}`}
        >
          <div className="glass flex h-full max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl">
            <div className="flex items-center gap-2 border-b border-white/10 px-4 py-3">
              <Gamepad2 className="h-4 w-4 shrink-0 text-amber-300" />
              <h3 className="min-w-0 flex-1 truncate font-mono text-xs text-zinc-200" title={`${arsipId}/${gamePath}`}>
                {arsipId}/{gamePath}
              </h3>
              <button
                type="button"
                onClick={() => setMainKunci((n) => n + 1)}
                className="btn btn-ghost flex items-center gap-1 text-xs"
                aria-label="Muat ulang game"
              >
                <RotateCw className="h-3.5 w-3.5" /> Muat ulang
              </button>
              <button
                type="button"
                onClick={() => setMainTerbuka(false)}
                className="btn btn-ghost flex items-center gap-1 text-xs"
                aria-label="Tutup pratinjau game"
              >
                <X className="h-3.5 w-3.5" /> Tutup
              </button>
            </div>
            <div className="min-h-0 flex-1 bg-black">
              <iframe
                key={mainKunci}
                data-testid="game-frame"
                title={`Pratinjau game ${gamePath}`}
                src={`${urlGame}?v=${mainKunci}`}
                sandbox="allow-scripts allow-pointer-lock allow-modals"
                allow="autoplay; fullscreen; gamepad"
                referrerPolicy="no-referrer"
                className="h-full w-full border-0"
              />
            </div>
          </div>
        </div>
      )}

      <PratinjauBerkas target={pratinjau} onClose={() => setPratinjau(null)} />
    </section>
  );
}
