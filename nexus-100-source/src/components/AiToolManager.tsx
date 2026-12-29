'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  AppWindow,
  Bot,
  Eye,
  LayoutGrid,
  Play,
  Search,
  Sparkles,
  Star,
  Wrench,
  X,
} from 'lucide-react';
import { NAV, type Tab } from './Sidebar';
import { AI_STUDIOS } from '@/lib/ai-studios';
import { appTitle, loadAppData, loadApps, type AppProject } from '@/lib/apps';
import { makePreviewDoc } from '@/lib/app-bridge';
import { loadStudioInputs, loadStudioResult } from '@/lib/studio-save';
import { folderLabel } from '@/lib/studio-folders';
import { folderForEngine } from '@/lib/studio-folders';
import {
  artefakHtml,
  deteksiRender,
  LABEL_JENIS,
  type AlatItem,
  type HasilRender,
  type JenisAlat,
} from '@/lib/tool-manager';
import { papanKonsepHtml } from '@/lib/creative-studio';
import type { PromptSeed } from '@/lib/types';

const FAV_KEY = 'superai.tool-manager.favorites.v1';
type Filter = 'semua' | JenisAlat | 'favorit';

interface RenderAktif {
  judul: string;
  hasil: HasilRender;
}

const KOSONG: HasilRender = { jenis: 'kosong' };

function bacaFavorit(): string[] {
  try {
    const raw = localStorage.getItem(FAV_KEY);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function simpanFavorit(list: string[]): void {
  try {
    localStorage.setItem(FAV_KEY, JSON.stringify(list));
  } catch {
    /* penyimpanan peramban diblokir — favorit tetap berlaku di layar */
  }
}

function renderAplikasi(app: AppProject): RenderAktif {
  const judul = app.name || appTitle(app.prompt);
  return { judul, hasil: { jenis: 'html', isi: makePreviewDoc(app.html, loadAppData(app.id)) } };
}

/** Studio AI Tool Manager: mengatur semua studio, AI, dan aplikasi dalam satu tempat, plus render apa saja. */
export default function AiToolManager({
  onOpenTab,
}: {
  onOpenTab: (tab: Tab, seed?: PromptSeed) => void;
}) {
  const [cari, setCari] = useState('');
  const [filter, setFilter] = useState<Filter>('semua');
  const [apps, setApps] = useState<AppProject[]>([]);
  const [favorit, setFavorit] = useState<string[]>([]);
  const [renderManual, setRenderManual] = useState('');
  const [render, setRender] = useState<RenderAktif>({
    judul: 'Belum ada yang dirender',
    hasil: KOSONG,
  });

  useEffect(() => {
    setFavorit(bacaFavorit());
    const tersimpan = loadApps();
    setApps(tersimpan);
    if (tersimpan.length) setRender(renderAplikasi(tersimpan[0]));
  }, []);

  const daftar = useMemo<AlatItem[]>(() => {
    const studio: AlatItem[] = NAV.filter((n) => n.id !== 'home' && n.id !== 'manager').map((n) => ({
      key: `studio:${n.id}`,
      jenis: 'studio',
      nama: n.label,
      keterangan: n.hint,
      grup: `Folder ${folderLabel(folderForEngine(n.id))}`,
      tab: n.id,
    }));
    const ai: AlatItem[] = AI_STUDIOS.map((s) => ({
      key: `ai:${s.id}`,
      jenis: 'ai',
      nama: s.name,
      keterangan: `${s.tagline} · ${s.kind}`,
      grup: s.group,
      tab: 'aistudio',
      ai: s,
    }));
    const aplikasi: AlatItem[] = apps.map((a) => ({
      key: `app:${a.id}`,
      jenis: 'aplikasi',
      nama: a.name || appTitle(a.prompt),
      keterangan: `Aplikasi tersimpan · ${new Date(a.updatedAt).toLocaleDateString('id-ID')}`,
      grup: 'Aplikasi Tersimpan',
      tab: 'app',
      app: a,
    }));
    return [...studio, ...ai, ...aplikasi];
  }, [apps]);

  const jumlah = useMemo(
    () => ({
      studio: daftar.filter((d) => d.jenis === 'studio').length,
      ai: daftar.filter((d) => d.jenis === 'ai').length,
      aplikasi: daftar.filter((d) => d.jenis === 'aplikasi').length,
    }),
    [daftar],
  );

  const tersaring = useMemo(() => {
    const kata = cari.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return daftar.filter((item) => {
      if (filter === 'favorit') {
        if (!favorit.includes(item.key)) return false;
      } else if (filter !== 'semua' && item.jenis !== filter) {
        return false;
      }
      if (!kata.length) return true;
      const teks = `${item.nama} ${item.keterangan} ${item.grup} ${LABEL_JENIS[item.jenis]}`.toLowerCase();
      return kata.every((k) => teks.includes(k));
    });
  }, [daftar, cari, filter, favorit]);

  const hasilManual = useMemo(() => deteksiRender(renderManual), [renderManual]);
  const tampil: RenderAktif =
    hasilManual.jenis !== 'kosong' ? { judul: 'Render dari masukan', hasil: hasilManual } : render;

  const toggleFavorit = (key: string) => {
    setFavorit((prev) => {
      const next = prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key];
      simpanFavorit(next);
      return next;
    });
  };

  const renderAlat = (item: AlatItem) => {
    if (item.app) {
      setRender(renderAplikasi(item.app));
      return;
    }
    if (item.ai) {
      const out = loadStudioResult(`aistudio-${item.ai.id}`);
      if (!out) {
        setRender({
          judul: item.ai.name,
          hasil: {
            jenis: 'teks',
            isi: `Belum ada hasil tersimpan untuk ${item.ai.name}.\n\nBuka studio ini, tulis brief, lalu AI menjawab. Hasil yang berisi HTML atau kode bisa dirender dan diunduh di sini.`,
          },
        });
        return;
      }
      const html = artefakHtml(out);
      setRender({
        judul: item.ai.name,
        hasil: html
          ? { jenis: 'html', isi: makePreviewDoc(html, { ls: {}, ss: {} }) }
          : { jenis: 'teks', isi: out },
      });
      return;
    }
    if (item.tab === 'creative') {
      const out = loadStudioResult('creative');
      if (!out || !out.trim()) {
        setRender({
          judul: item.nama,
          hasil: {
            jenis: 'teks',
            isi: `Belum ada hasil tersimpan untuk ${item.nama}.\n\nBuka studio ini, tulis brief, lalu tekan Buat ide kreatif. Hasil terakhir akan tampil sebagai papan konsep di sini.`,
          },
        });
        return;
      }
      const judulPapan = out.split('\n')[0].replace(/^#\s+/, '').trim() || 'Papan Konsep Kreatif';
      setRender({
        judul: item.nama,
        hasil: { jenis: 'html', isi: papanKonsepHtml(judulPapan, out) },
      });
      return;
    }
    setRender({
      judul: item.nama,
      hasil: {
        jenis: 'teks',
        isi: `${item.nama}\n\n${item.keterangan}\n${item.grup}\n\nTekan "Buka studio" untuk memakai studio ini.`,
      },
    });
  };

  const bukaAlat = (item: AlatItem) => {
    if (item.ai) {
      const brief = loadStudioInputs(`aistudio-${item.ai.id}`).brief || item.ai.placeholder;
      onOpenTab('aistudio', {
        text: brief,
        at: Date.now(),
        moduleId: `aistudio-${item.ai.id}`,
        title: item.ai.name,
      });
      return;
    }
    onOpenTab(item.tab as Tab);
  };

  const FILTERS: { id: Filter; label: string; jumlah: number }[] = [
    { id: 'semua', label: 'Semua', jumlah: daftar.length },
    { id: 'studio', label: 'Studio', jumlah: jumlah.studio },
    { id: 'ai', label: 'AI & Agen', jumlah: jumlah.ai },
    { id: 'aplikasi', label: 'Aplikasi', jumlah: jumlah.aplikasi },
    { id: 'favorit', label: 'Favorit', jumlah: favorit.length },
  ];

  return (
    <section className="flex h-full min-h-0 flex-col overflow-y-auto bg-[#090B10]">
      <header className="border-b border-white/5 px-5 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <Wrench className="h-5 w-5 text-violet-400" />
          <h2 className="text-base font-semibold text-slate-100">Studio AI Tool Manager</h2>
          <span className="rounded-full bg-violet-500/15 px-2 py-0.5 text-[10px] text-violet-200 ring-1 ring-violet-500/30">
            {daftar.length} alat
          </span>
        </div>
        <p className="mt-1 max-w-4xl text-[11px] leading-relaxed text-zinc-500">
          Satu panel untuk mengatur semua studio, AI &amp; agen, dan aplikasi tersimpan: cari, tandai favorit,
          buka langsung, atau render hasilnya. Tempel HTML, SVG, teks, atau URL gambar di kotak render untuk
          melihatnya seketika.
        </p>
        <div className="mt-3 flex flex-wrap gap-2 text-[11px]">
          <span className="rounded-lg bg-cyan-500/10 px-2 py-1 text-cyan-300">{jumlah.studio} studio</span>
          <span className="rounded-lg bg-violet-500/10 px-2 py-1 text-violet-200">{jumlah.ai} AI &amp; agen</span>
          <span className="rounded-lg bg-emerald-500/10 px-2 py-1 text-emerald-300">{jumlah.aplikasi} aplikasi</span>
          <span className="rounded-lg bg-white/5 px-2 py-1 text-zinc-400">{favorit.length} favorit</span>
        </div>
      </header>

      <div className="grid gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_430px]">
        <div className="min-w-0 space-y-4">
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
            <div className="flex items-center gap-2">
              <Play className="h-4 w-4 text-emerald-300" />
              <h3 className="text-sm font-semibold text-slate-100">Render apa saja</h3>
            </div>
            <p className="mt-1 text-[11px] text-zinc-500">
              HTML, SVG, blok kode berpagar, teks, atau URL gambar langsung dirender di panel kanan.
            </p>
            <label className="mt-2 block">
              <span className="sr-only">Masukan render apa saja</span>
              <textarea
                value={renderManual}
                onChange={(e) => setRenderManual(e.target.value)}
                rows={4}
                placeholder="Tempel HTML, SVG, teks, atau URL gambar di sini…"
                aria-label="Masukan render apa saja"
                className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 font-mono text-[11px] text-slate-100 outline-none placeholder:text-zinc-600 focus:border-violet-500/50"
              />
            </label>
            {renderManual && (
              <button
                type="button"
                onClick={() => setRenderManual('')}
                className="mt-2 inline-flex items-center gap-1 rounded-lg bg-white/5 px-2.5 py-1.5 text-[11px] text-zinc-300 hover:bg-white/10"
              >
                <X className="h-3.5 w-3.5" /> Bersihkan masukan
              </button>
            )}
          </div>

          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
            <div className="flex flex-col gap-3 md:flex-row md:items-center">
              <label className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  value={cari}
                  onChange={(e) => setCari(e.target.value)}
                  placeholder="Cari studio, AI, atau aplikasi…"
                  aria-label="Cari alat"
                  className="w-full rounded-xl border border-white/10 bg-black/30 py-2.5 pl-9 pr-3 text-[12px] text-slate-100 outline-none placeholder:text-zinc-600 focus:border-violet-500/50"
                />
              </label>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              {FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  aria-pressed={filter === f.id}
                  className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] ${
                    filter === f.id
                      ? 'bg-violet-500/20 text-violet-200 ring-1 ring-violet-500/30'
                      : 'bg-white/5 text-zinc-400 hover:bg-white/10'
                  }`}
                >
                  {f.id === 'favorit' && <Star className="h-3 w-3" />}
                  {f.label} <span className="text-zinc-500">{f.jumlah}</span>
                </button>
              ))}
            </div>
          </div>

          <p className="text-[11px] text-zinc-500">{tersaring.length} alat ditemukan</p>

          {tersaring.length ? (
            <div className="grid gap-3 md:grid-cols-2">
              {tersaring.map((item) => {
                const Icon = item.jenis === 'ai' ? Bot : item.jenis === 'aplikasi' ? AppWindow : LayoutGrid;
                const fav = favorit.includes(item.key);
                return (
                  <article
                    key={item.key}
                    data-key={item.key}
                    data-jenis={item.jenis}
                    className="flex flex-col rounded-2xl border border-white/5 bg-white/[0.02] p-3 transition hover:border-violet-500/25"
                  >
                    <div className="flex items-start gap-2">
                      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-violet-300" />
                      <div className="min-w-0 flex-1">
                        <h4 className="truncate text-[12.5px] font-semibold text-slate-100">{item.nama}</h4>
                        <p className="text-[10px] text-zinc-500">
                          {LABEL_JENIS[item.jenis]} · {item.grup}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleFavorit(item.key)}
                        aria-label={fav ? `Hapus ${item.nama} dari favorit` : `Tambah ${item.nama} ke favorit`}
                        aria-pressed={fav}
                        className={`rounded-lg p-1.5 ${fav ? 'bg-amber-500/15 text-amber-300' : 'text-zinc-600 hover:bg-white/5 hover:text-amber-300'}`}
                      >
                        <Star className={`h-3.5 w-3.5 ${fav ? 'fill-current' : ''}`} />
                      </button>
                    </div>
                    <p className="mt-2 line-clamp-2 text-[11px] leading-relaxed text-zinc-400">{item.keterangan}</p>
                    <div className="mt-auto flex items-center gap-2 pt-3">
                      <button
                        type="button"
                        onClick={() => renderAlat(item)}
                        className="flex items-center gap-1 rounded-lg bg-white/5 px-2.5 py-1.5 text-[11px] text-zinc-300 hover:bg-white/10"
                      >
                        <Eye className="h-3.5 w-3.5" /> Render
                      </button>
                      <button
                        type="button"
                        onClick={() => bukaAlat(item)}
                        className="ml-auto flex items-center gap-1 rounded-lg bg-violet-500/20 px-2.5 py-1.5 text-[11px] font-medium text-violet-200 hover:bg-violet-500/30"
                      >
                        {item.jenis === 'studio' ? 'Buka studio' : item.jenis === 'ai' ? 'Buka AI' : 'Buka aplikasi'}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-white/10 px-4 py-10 text-center">
              <Sparkles className="mx-auto h-5 w-5 text-zinc-600" />
              <p className="mt-2 text-[12px] text-zinc-400">Tidak ada alat yang cocok dengan filter ini.</p>
              <button
                type="button"
                onClick={() => {
                  setCari('');
                  setFilter('semua');
                }}
                className="mt-3 rounded-lg bg-white/5 px-3 py-1.5 text-[11px] text-zinc-300 hover:bg-white/10"
              >
                Tampilkan semua alat
              </button>
            </div>
          )}
        </div>

        <aside className="min-w-0 lg:sticky lg:top-4 lg:self-start">
          <div className="rounded-2xl border border-white/10 bg-[#0f1420] p-4">
            <div className="flex items-center gap-2">
              <Eye className="h-4 w-4 text-cyan-300" />
              <h3 className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-100">Pratinjau render</h3>
            </div>
            <p className="mt-1 truncate text-[11px] text-zinc-500">{tampil.judul}</p>

            <div className="mt-3">
              {tampil.hasil.jenis === 'html' ? (
                <iframe
                  data-testid="manager-render-frame"
                  title="Render Studio AI Tool Manager"
                  sandbox="allow-scripts allow-forms allow-modals"
                  srcDoc={tampil.hasil.isi}
                  className="h-[460px] w-full rounded-xl border border-white/10 bg-white"
                />
              ) : tampil.hasil.jenis === 'image' ? (
                <img
                  data-testid="manager-render-gambar"
                  src={tampil.hasil.isi}
                  alt={tampil.judul}
                  className="max-h-[460px] w-full rounded-xl border border-white/10 bg-black/30 object-contain"
                />
              ) : tampil.hasil.jenis === 'teks' ? (
                <pre
                  data-testid="manager-render-teks"
                  className="max-h-[460px] overflow-auto whitespace-pre-wrap break-words rounded-xl border border-white/10 bg-black/30 p-3 font-mono text-[11px] leading-relaxed text-zinc-200"
                >
                  {tampil.hasil.isi}
                </pre>
              ) : (
                <div className="flex h-56 flex-col items-center justify-center rounded-xl border border-dashed border-white/10 text-center">
                  <Eye className="h-5 w-5 text-zinc-600" />
                  <p className="mt-2 max-w-[260px] text-[11px] leading-relaxed text-zinc-500">
                    Pilih Render pada salah satu alat, atau tempel HTML, SVG, teks, atau URL gambar di kotak
                    Render apa saja.
                  </p>
                </div>
              )}
            </div>
          </div>
        </aside>
      </div>
    </section>
  );
}
