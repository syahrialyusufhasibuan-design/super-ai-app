'use client';

import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, BookOpen, ChevronLeft, ChevronRight, Clock3, Layers3, Search, Shuffle, SlidersHorizontal, Sparkles, Star, X, Tag, MousePointer2 } from 'lucide-react';
import { TAB_LABEL } from '@/lib/router';
import { queryStudioModules, studioModuleMatches, STUDIO_CATEGORIES, STUDIO_DOMAINS, STUDIO_ENGINE_COUNTS, STUDIO_INTENT_COUNT, STUDIO_TOTAL, STUDIO_VARIANT_COUNT, STUDIO_WORK_TYPE_IDS, STUDIO_WORK_TYPE_LABELS, workTypeCountInList, studioModule, STUDIO_VARIANTS, type StudioEngine, type StudioFilterOptions, type StudioModule } from '@/lib/studio-catalog';
import { loadStudioCatalogPrefs, markStudioRecent, toggleStudioFavorite, type StudioCatalogPrefs } from '@/lib/studio-catalog-store';
import { STUDIO_FOLDERS, enginesInFolder, folderForEngine, folderLabel, type StudioFolderId } from '@/lib/studio-folders';

const PER_PAGE = 24;
type View = 'all' | 'favorites' | 'recent';

function urlModul(id: string | null): void {
  const url = new URL(window.location.href);
  url.searchParams.set('tab', 'catalog');
  if (id) url.searchParams.set('module', id);
  else url.searchParams.delete('module');
  history.replaceState({ ...history.state, superaiTab: 'catalog' }, '', `${url.pathname}${url.search}${url.hash}`);
}

/** Pagination controls. Memoized so the buttons stay mounted across page changes,
   which keeps rapid clicks and double clicks from being dropped between renders. */
const PaginationControls = memo(function PaginationControls({ currentPage, totalPage, onChange, onJump }: { currentPage: number; totalPage: number; onChange: (delta: number) => void; onJump: (page: number) => void }) {
  const [draft, setDraft] = useState(String(currentPage));

  // Keep the input in sync when the page changes from prev/next or a jump elsewhere.
  useEffect(() => {
    setDraft(String(currentPage));
  }, [currentPage]);

  const submitJump = (event?: React.FormEvent) => {
    if (event) event.preventDefault();
    const value = Number.parseInt(draft, 10);
    if (!Number.isFinite(value)) return;
    onJump(Math.min(totalPage, Math.max(1, value)));
    setDraft(String(currentPage));
  };

  return (
    <div className="sticky bottom-0 z-10 mx-5 my-5 flex flex-wrap items-center justify-center gap-2 bg-[#090B10]/95 py-2 backdrop-blur">
      <span className="font-mono text-[11px] text-zinc-400">Halaman {currentPage.toLocaleString("id-ID")} dari {totalPage.toLocaleString("id-ID")}</span>
      <button type="button" onClick={() => onChange(-1)} disabled={currentPage === 1} className="flex items-center gap-1 rounded-lg bg-white/5 px-3 py-2 text-[11px] text-zinc-300 disabled:opacity-30"><ChevronLeft className="h-3.5 w-3.5" /> Sebelumnya</button>
      <form className="flex items-center gap-1.5" onSubmit={submitJump}>
        <label htmlFor="catalog-jump-input" className="text-[11px] text-zinc-500">Lompat ke</label>
        <input
          id="catalog-jump-input"
          type="text"
          inputMode="numeric"
          value={draft}
          onChange={(event) => setDraft(event.target.value.replace(/[^0-9]/g, ""))}
          className="w-20 rounded-lg border border-white/10 bg-white/5 px-2 py-1.5 text-center font-mono text-[11px] text-zinc-200 outline-none focus:border-violet-500/50"
        />
        <span className="font-mono text-[11px] text-zinc-500">dari {totalPage.toLocaleString("id-ID")}</span>
        <button type="submit" className="rounded-lg bg-white/5 px-2.5 py-1.5 text-[11px] text-zinc-300 hover:bg-white/10">Lompat</button>
      </form>
      <button type="button" onClick={() => onChange(1)} disabled={currentPage === totalPage} className="flex items-center gap-1 rounded-lg bg-white/5 px-3 py-2 text-[11px] text-zinc-300 disabled:opacity-30">Berikutnya <ChevronRight className="h-3.5 w-3.5" /></button>
    </div>
  );
});

export default function StudioCatalog({ profileId, onOpen }: { profileId: string; onOpen: (item: StudioModule) => void }) {
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [category, setCategory] = useState('');
  const [domain, setDomain] = useState('');
  const [engine, setEngine] = useState<StudioEngine | ''>('');
  const [variantId, setVariantId] = useState('');
  const [folder, setFolder] = useState<StudioFolderId | ''>('');
  const [workTypeIds, setWorkTypeIds] = useState<string[]>([]);
  const listRef = useRef<HTMLElement>(null);
  const [view, setView] = useState<View>('all');
  const [page, setPage] = useState(1);
  const pageRef = useRef(1);
  const [selected, setSelected] = useState<StudioModule | null>(null);
  const [prefs, setPrefs] = useState<StudioCatalogPrefs>({ favorites: [], recent: [] });

  useEffect(() => {
    setPrefs(loadStudioCatalogPrefs());
    setSelected(studioModule(new URLSearchParams(window.location.search).get('module')));
  }, [profileId]);

  useEffect(() => {
    const delay = setTimeout(() => {
      setDebouncedQuery(query);
    }, 120);
    return () => clearTimeout(delay);
  }, [query]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, [page]);

  const domains = useMemo(() => (category ? STUDIO_DOMAINS.filter((item) => item.categoryId === category) : STUDIO_DOMAINS), [category]);

  const engines = useMemo(() => {
    return [...STUDIO_ENGINE_COUNTS].sort((a, b) => TAB_LABEL[a.engine].localeCompare(TAB_LABEL[b.engine], 'id'));
  }, []);

  const filter = useMemo<StudioFilterOptions>(() => ({
    query: debouncedQuery,
    categoryId: category,
    domainId: domain,
    engine,
    engines: folder ? (enginesInFolder(folder).filter((item) => !engine || item === engine) as StudioEngine[]) : undefined,
    variantId,
    workTypeIds,
  }), [debouncedQuery, category, domain, engine, folder, variantId, workTypeIds]);

  const hasil = useMemo(() => {
    const offset = (Math.max(1, page) - 1) * PER_PAGE;
    if (view === 'all') {
      return queryStudioModules({ ...filter, offset, limit: PER_PAGE });
    }
    const ids = view === 'favorites' ? prefs.favorites : prefs.recent.map((item) => item.id);
    const list = ids
      .map((id) => studioModule(id))
      .filter((item): item is StudioModule => Boolean(item))
      .filter((item) => studioModuleMatches(item, filter));
    return {
      total: list.length,
      items: list.slice(offset, offset + PER_PAGE),
      workTypeCounts: workTypeCountInList(STUDIO_WORK_TYPE_IDS, list),
    };
  }, [filter, prefs, page, view]);

  const workTypeCounts = hasil.workTypeCounts;

  const activeWorkTypeIds = useMemo(() => workTypeIds.filter((wt) => workTypeCounts[wt] > 0), [workTypeIds, workTypeCounts]);

  const totalPage = Math.max(1, Math.ceil(hasil.total / PER_PAGE));
  const currentPage = Math.min(page, totalPage);
  const visible = hasil.items;

  // Reset ke halaman 1 tiap filter berubah; jangan sampai efek penjepit halaman menimpanya
  // ketika halaman lama lebih besar dari jumlah halaman hasil filter baru.
  const filterKey = `${debouncedQuery}\n${category}\n${domain}\n${engine}\n${folder}\n${variantId}\n${workTypeIds.join(',')}\n${view}`;
  const lastFilterKey = useRef(filterKey);
  useEffect(() => {
    if (lastFilterKey.current !== filterKey) {
      lastFilterKey.current = filterKey;
      setPage(1);
      pageRef.current = 1;
      return;
    }
    if (page > totalPage) { setPage(totalPage); pageRef.current = totalPage; }
  }, [filterKey, page, totalPage]);

  // Advance the page through a ref so rapid clicks in the same tick always accumulate.
  const changePage = useCallback((delta: number) => {
    pageRef.current = Math.min(totalPage, Math.max(1, pageRef.current + delta));
    setPage(pageRef.current);
  }, [totalPage]);

  // Jump to an absolute page (clamped), through the same ref so it stays consistent.
  const jumpToPage = useCallback((target: number) => {
    pageRef.current = Math.min(totalPage, Math.max(1, target));
    setPage(pageRef.current);
  }, [totalPage]);

  const pilih = (item: StudioModule | null) => {
    setSelected(item);
    urlModul(item?.id ?? null);
  };

  const favorit = (id: string) => setPrefs(toggleStudioFavorite(id));

  const buka = (item: StudioModule) => {
    setPrefs(markStudioRecent(item.id));
    onOpen(item);
  };

  const reset = () => {
    setQuery('');
    setDebouncedQuery('');
    setCategory('');
    setDomain('');
    setEngine('');
    setVariantId('');
    setFolder('');
    setWorkTypeIds([]);
    setView('all');
    pageRef.current = 1;
    setPage(1);
  };

  const toggleWorkType = (wt: string) => {
    setWorkTypeIds((prev) => {
      if (prev.includes(wt)) return prev.filter((w) => w !== wt);
      return [...prev, wt];
    });
  };

  /** Pilih satu modul acak dari hasil filter supaya pengguna bisa menemukan ide baru. */
  const acak = () => {
    let item: StudioModule | null = null;
    if (view === 'all') {
      const total = hasil.total || STUDIO_TOTAL;
      item = queryStudioModules({ ...filter, offset: Math.floor(Math.random() * total), limit: 1 }).items[0] ?? null;
    } else {
      const ids = view === 'favorites' ? prefs.favorites : prefs.recent.map((entry) => entry.id);
      const pool = ids
        .map((id) => studioModule(id))
        .filter((entry): entry is StudioModule => Boolean(entry))
        .filter((entry) => studioModuleMatches(entry, filter));
      item = pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
    }
    if (item) pilih(item);
  };

  const filteredCount = hasil.total.toLocaleString('id-ID');
  const hasActiveFilters = debouncedQuery || category || domain || engine || folder || variantId || workTypeIds.length || view !== 'all';
  const presentWorkTypes = useMemo(() => STUDIO_WORK_TYPE_IDS.filter((wt) => workTypeCounts[wt] > 0).slice(0, 12), [workTypeCounts]);

  return (
    <section ref={listRef} className="flex h-full min-h-0 flex-col overflow-y-auto bg-[#090B10]">
      <header className="border-b border-white/5 px-5 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <Layers3 className="h-5 w-5 text-violet-400" />
          <h2 className="text-base font-semibold text-slate-100">Katalog {STUDIO_TOTAL.toLocaleString('id-ID')} Studio</h2>
          <span className="rounded-full bg-violet-500/15 px-2 py-0.5 text-[10px] text-violet-200 ring-1 ring-violet-500/30">100 bidang · {STUDIO_INTENT_COUNT} jenis karya · {STUDIO_VARIANT_COUNT} macam</span>
          <span className="ml-auto text-[11px] text-zinc-500">{STUDIO_TOTAL.toLocaleString('id-ID')} modul nyata</span>
        </div>
        <p className="mt-1 max-w-4xl text-[11px] leading-relaxed text-zinc-500">
          Setiap modul adalah resep kerja khusus yang membuka mesin studio yang sesuai dan mengisi prompt awalnya. Pencarian, favorit, dan riwayat tersimpan per profil di perangkat ini.
        </p>
      </header>

              <div className="mx-5 mt-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <label className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Cari bidang, karya, atau kebutuhan…"
              className="w-full rounded-xl border border-white/10 bg-black/30 py-2.5 pl-9 pr-3 text-[12px] text-slate-100 outline-none placeholder:text-zinc-600 focus:border-violet-500/50"
              aria-label="Cari modul"
            />
            {debouncedQuery && (
              <button
                onClick={() => setQuery('')}
                className="pointer-events-auto absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 rounded-full text-zinc-600 hover:text-zinc-300 hover:bg-white/5"
                aria-label="Hapus pencarian"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-zinc-500" />
            <select value={folder} onChange={(event) => setFolder(event.target.value as StudioFolderId | '')} className="rounded-lg border border-white/10 bg-[#111621] px-2.5 py-2 text-[11px] text-zinc-300 outline-none" aria-label="Filter folder">
              <option value="">Semua folder</option>
              {STUDIO_FOLDERS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select>
            <select value={category} onChange={(event) => { setCategory(event.target.value); setDomain(''); setWorkTypeIds([]); }} className="rounded-lg border border-white/10 bg-[#111621] px-2.5 py-2 text-[11px] text-zinc-300 outline-none" aria-label="Filter kategori">
              <option value="">Semua kategori</option>
              {STUDIO_CATEGORIES.map((item) => <option key={item.id} value={item.id}>{item.label} ({item.count})</option>)}
            </select>
            <select value={domain} onChange={(event) => setDomain(event.target.value)} className="max-w-[190px] rounded-lg border border-white/10 bg-[#111621] px-2.5 py-2 text-[11px] text-zinc-300 outline-none" aria-label="Filter bidang">
              <option value="">Semua bidang ({domains.length})</option>
              {domains.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select>
            <select value={engine} onChange={(event) => setEngine(event.target.value as StudioEngine | '')} className="rounded-lg border border-white/10 bg-[#111621] px-2.5 py-2 text-[11px] text-zinc-300 outline-none" aria-label="Filter mesin">
              <option value="">Semua mesin</option>
              {engines.map(({ engine: id, count }) => <option key={id} value={id}>{TAB_LABEL[id]} ({count})</option>)}
            </select>
            <select value={variantId} onChange={(event) => setVariantId(event.target.value)} className="rounded-lg border border-white/10 bg-[#111621] px-2.5 py-2 text-[11px] text-zinc-300 outline-none" aria-label="Filter macam">
              <option value="">Semua macam ({STUDIO_VARIANTS.length})</option>
              {STUDIO_VARIANTS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select>
            <button onClick={acak} className="flex items-center gap-1.5 rounded-lg bg-violet-500/15 px-2.5 py-2 text-[11px] text-violet-200 hover:bg-violet-500/25" title="Buka satu modul acak dari hasil filter">
              <Shuffle className="h-3.5 w-3.5" /> Ide acak
            </button>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-1">
          {presentWorkTypes.map((wt) => (
            <button
              key={wt}
              type="button"
              onClick={() => toggleWorkType(wt)}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[10.5px] transition ${activeWorkTypeIds.includes(wt) ? 'border-violet-500/40 bg-violet-500/15 text-violet-200' : 'border-white/5 bg-white/5 text-zinc-400 hover:border-white/10 hover:text-zinc-300'}`}
              aria-pressed={activeWorkTypeIds.includes(wt)}
              title={`Filter pada jenis karya: ${wt}`}
            >
              <Tag className="h-3 w-3" />
              {STUDIO_WORK_TYPE_LABELS[wt]} <span className={activeWorkTypeIds.includes(wt) ? '' : 'text-zinc-600'}>{workTypeCounts[wt]}</span>
            </button>
          ))}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          {([
            ['all', 'Semua', STUDIO_TOTAL],
            ['favorites', 'Favorit', prefs.favorites.length],
            ['recent', 'Terakhir dibuka', prefs.recent.length],
          ] as const).map(([id, label, count]) => (
            <button key={id} onClick={() => setView(id)} className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] ${view === id ? 'bg-violet-500/20 text-violet-200 ring-1 ring-violet-500/30' : 'bg-white/5 text-zinc-400 hover:bg-white/10'}`}>
              {id === 'favorites' ? <Star className="h-3.5 w-3.5" /> : id === 'recent' ? <Clock3 className="h-3.5 w-3.5" /> : <Layers3 className="h-3.5 w-3.5" />}
              {label} <span className="text-zinc-500">{count}</span>
            </button>
          ))}
          {hasActiveFilters && <button onClick={reset} className="ml-auto text-[11px] text-zinc-500 hover:text-zinc-300">Reset filter</button>}
        </div>
      </div>

      <div className="mx-5 mt-4 flex items-center justify-between text-[11px] text-zinc-500">
        <span>{filteredCount} modul ditemukan</span>
        <span>Halaman {currentPage.toLocaleString('id-ID')} dari {totalPage.toLocaleString('id-ID')}</span>
      </div>

      {visible.length ? (
        <div className="mx-5 mt-2 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {visible.map((item) => {
            const disukai = prefs.favorites.includes(item.id);
            return (
              <article key={item.id} className="flex min-h-56 flex-col rounded-2xl border border-white/5 bg-white/[0.02] p-4 transition hover:border-violet-500/25 hover:bg-white/[0.035]">
                <div className="flex items-start gap-3">
                  <span className="rounded-lg bg-violet-500/10 px-2 py-1 font-mono text-[10px] text-violet-300">#{String(item.number).padStart(4, '0')}</span>
                  <button onClick={() => favorit(item.id)} aria-label={disukai ? 'Hapus dari favorit' : 'Tambah ke favorit'} className={`ml-auto rounded-lg p-1.5 ${disukai ? 'bg-amber-500/15 text-amber-300' : 'text-zinc-600 hover:bg-white/5 hover:text-amber-300'}`}>
                    <Star className={`h-4 w-4 ${disukai ? 'fill-current' : ''}`} />
                  </button>
                </div>
                <h3 className="mt-3 text-[13px] font-semibold leading-snug text-slate-100">{item.title}</h3>
                <p className="mt-1 text-[10.5px] text-zinc-500">{item.categoryLabel} · {item.domainLabel} · {folderLabel(folderForEngine(item.engine))}</p>
                <p className="mt-2 line-clamp-2 text-[11px] leading-relaxed text-zinc-400">{item.description}</p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <span className="inline-flex items-center gap-1 rounded-md bg-cyan-500/10 px-2 py-0.5 text-[10px] text-cyan-300">
                    <MousePointer2 className="h-3 w-3" /> {TAB_LABEL[item.engine]}
                  </span>
                  {item.tags.slice(0, 2).map((tag) => (
                    <span key={tag} className="rounded-md bg-white/5 px-2 py-0.5 text-[10px] text-zinc-500">{tag}</span>
                  ))}
                </div>
                <div className="mt-auto flex items-center gap-2 pt-4">
                  <button onClick={() => pilih(item)} className="rounded-lg bg-white/5 px-2.5 py-1.5 text-[11px] text-zinc-300 hover:bg-white/10">Detail</button>
                  <button onClick={() => buka(item)} className="ml-auto flex items-center gap-1.5 rounded-lg bg-violet-500/20 px-2.5 py-1.5 text-[11px] font-medium text-violet-200 hover:bg-violet-500/30">
                    Buka modul <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="mx-5 mt-4 rounded-2xl border border-dashed border-white/10 px-4 py-12 text-center">
          <BookOpen className="mx-auto h-6 w-6 text-zinc-600" />
          <p className="mt-2 text-[12px] text-zinc-400">
            {view === 'favorites' ? 'Belum ada modul favorit yang cocok.' : view === 'recent' ? 'Belum ada modul yang pernah dibuka.' : 'Tidak ada modul yang cocok dengan filter ini.'}
          </p>
          {!view.startsWith('favorites') && !view.startsWith('recent') && (
            <div className="mt-4 flex flex-wrap justify-center gap-2 text-[11px] text-zinc-500">
              {category && (
                <button onClick={() => setCategory('')} className="rounded-md bg-white/5 px-2.5 py-1 text-zinc-300 hover:bg-white/10">
                  Hapus filter kategori
                </button>
              )}
              {domain && (
                <button onClick={() => setDomain('')} className="rounded-md bg-white/5 px-2.5 py-1 text-zinc-300 hover:bg-white/10">
                  Hapus filter bidang
                </button>
              )}
              {engine && (
                <button onClick={() => setEngine('')} className="rounded-md bg-white/5 px-2.5 py-1 text-zinc-300 hover:bg-white/10">
                  Semua mesin
                </button>
              )}
              {folder && (
                <button onClick={() => setFolder('')} className="rounded-md bg-white/5 px-2.5 py-1 text-zinc-300 hover:bg-white/10">
                  Hapus filter folder
                </button>
              )}
              {activeWorkTypeIds.length && (
                <button onClick={() => setWorkTypeIds([])} className="rounded-md bg-white/5 px-2.5 py-1 text-zinc-300 hover:bg-white/10">
                  Hapus filter jenis karya
                </button>
              )}
            </div>
          )}
          <button onClick={reset} className="mt-3 rounded-lg bg-white/5 px-3 py-1.5 text-[11px] text-zinc-300 hover:bg-white/10">
            Tampilkan semua modul
          </button>
        </div>
      )}

      {hasil.total > PER_PAGE && (
        <PaginationControls currentPage={currentPage} totalPage={totalPage} onChange={changePage} onJump={jumpToPage} />
      )}

      {selected && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-5" onClick={() => pilih(null)}>
          <div role="dialog" aria-modal="true" aria-label={selected.title} onClick={(event) => event.stopPropagation()} className="max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-t-3xl border border-white/10 bg-[#0f1420] p-5 shadow-2xl sm:rounded-3xl">
            <div className="flex items-start gap-3">
              <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-violet-400" />
              <div className="min-w-0">
                <p className="font-mono text-[10px] text-violet-400">MODUL #{String(selected.number).padStart(4, '0')}</p>
                <h3 className="mt-1 text-lg font-semibold text-slate-100">{selected.title}</h3>
                <p className="mt-1 text-[11px] text-zinc-500">{selected.categoryLabel} · {selected.domainLabel}</p>
              </div>
              <button onClick={() => pilih(null)} className="ml-auto rounded-lg p-1.5 text-zinc-500 hover:bg-white/5 hover:text-zinc-200"><X className="h-4 w-4" /></button>
            </div>
            <p className="mt-4 text-[12px] leading-relaxed text-zinc-300">{selected.description}</p>
            <div className="mt-3 flex flex-wrap gap-2 text-[10.5px]">
              <span className="rounded-lg bg-cyan-500/10 px-2 py-1 text-cyan-300">Mesin: {TAB_LABEL[selected.engine]}</span>
              <span className="rounded-lg bg-violet-500/10 px-2 py-1 text-violet-200">Folder: {folderLabel(folderForEngine(selected.engine))}</span>
              <span className="rounded-lg bg-white/5 px-2 py-1 text-zinc-400">Hasil: {selected.output}</span>
            </div>
            <div className="mt-4 rounded-xl border border-white/5 bg-black/30 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">Prompt awal yang akan dikirim</p>
              <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-words font-sans text-[11px] leading-relaxed text-zinc-300">{selected.prompt}</pre>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button onClick={() => favorit(selected.id)} className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-[11px] ${prefs.favorites.includes(selected.id) ? 'bg-amber-500/15 text-amber-300' : 'bg-white/5 text-zinc-300 hover:bg-white/10'}`}>
                <Star className={`h-3.5 w-3.5 ${prefs.favorites.includes(selected.id) ? 'fill-current' : ''}`} /> {prefs.favorites.includes(selected.id) ? 'Favorit' : 'Tambah favorit'}
              </button>
              <button onClick={() => buka(selected)} className="ml-auto flex items-center gap-2 rounded-xl bg-violet-500/25 px-4 py-2.5 text-[12px] font-semibold text-violet-100 hover:bg-violet-500/35">
                Buka di {TAB_LABEL[selected.engine]} <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
