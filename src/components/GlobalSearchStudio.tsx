'use client';

/**
 * Pencarian Global — cari teks di semua studio dan hasil tersimpan di perangkat.
 * Hasil dikelompokkan menjadi studio (nama studio) dan hasil (isi tersimpan).
 */
import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, FileText, Loader2, Search, Sparkles } from 'lucide-react';
import type { Tab } from './Sidebar';
import { cariGlobal } from '@/lib/global-search';

interface Props {
  onNavigate: (tab: Tab) => void;
}

export default function GlobalSearchStudio({ onNavigate }: Props) {
  const [q, setQ] = useState('');
  const [tick, setTick] = useState(0);

  // Muat ulang hasil saat data di perangkat berubah (tab lain menyimpan hasil).
  useEffect(() => {
    const segarkan = () => setTick((t) => t + 1);
    window.addEventListener('storage', segarkan);
    window.addEventListener('superai:profile', segarkan);
    return () => {
      window.removeEventListener('storage', segarkan);
      window.removeEventListener('superai:profile', segarkan);
    };
  }, []);

  const hasil = useMemo(() => {
    void tick;
    return cariGlobal(q);
  }, [q, tick]);

  const kata = q.trim();
  const total = hasil.studio.length + hasil.hasil.length;

  return (
    <section className="flex h-full min-h-0 flex-col overflow-y-auto bg-[#090B10] p-4 sm:p-6">
      <div className="mx-auto w-full max-w-3xl">
        <header className="flex items-center gap-2">
          <Search className="h-5 w-5 text-cyan-400" />
          <h2 className="text-lg font-semibold tracking-tight text-white">Pencarian Global</h2>
        </header>
        <p className="mt-1 text-[12px] text-zinc-500">
          Cari teks di nama semua studio dan hasil tersimpan di perangkat ini (hasil studio, Chat AI, catatan,
          laporan, aplikasi, surat, slide, dan lainnya). Pencarian berjalan lokal tanpa mengirim data ke server.
        </p>

        <div className="relative mt-4">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Contoh: laporan kopi, kata di chat, nama studio…"
            aria-label="Cari di semua studio dan hasil tersimpan"
            className="input w-full !py-2.5 pl-9 text-sm"
          />
        </div>

        {!kata && (
          <p className="mt-3 flex items-center gap-2 text-[12px] text-zinc-500">
            <Loader2 className="h-3.5 w-3.5 opacity-0" aria-hidden />
            Ketik minimal 2 huruf untuk mencari isi hasil tersimpan.
          </p>
        )}

        {kata && (
          <p className="mt-3 text-[12px] text-zinc-500" role="status">
            {total} hasil untuk “{kata}”.
          </p>
        )}

        {kata && hasil.studio.length > 0 && (
          <div className="mt-4">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.18em] text-cyan-400/80">Studio</h3>
            <ul className="mt-2 space-y-1.5">
              {hasil.studio.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => onNavigate(item.tab)}
                    className="flex w-full items-center gap-3 rounded-xl border border-white/5 bg-[#0F141E] px-3 py-2.5 text-left transition hover:border-cyan-500/30 hover:bg-white/[0.04]"
                  >
                    <Sparkles className="h-4 w-4 shrink-0 text-cyan-300" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-slate-100">{item.judul}</span>
                      <span className="block text-[11px] text-zinc-500">{item.sumber}</span>
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0 text-zinc-600" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {kata && hasil.hasil.length > 0 && (
          <div className="mt-5">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-400/80">Hasil tersimpan</h3>
            <ul className="mt-2 space-y-1.5">
              {hasil.hasil.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => onNavigate(item.tab)}
                    className="flex w-full items-start gap-3 rounded-xl border border-white/5 bg-[#0F141E] px-3 py-2.5 text-left transition hover:border-emerald-500/30 hover:bg-white/[0.04]"
                  >
                    <FileText className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-slate-100">{item.judul}</span>
                      <span className="block text-[10px] uppercase tracking-wide text-zinc-500">{item.sumber}</span>
                      <span className="mt-1 block line-clamp-2 break-words text-[12px] text-zinc-400">{item.cuplikan}</span>
                    </span>
                    <ArrowRight className="mt-1 h-3.5 w-3.5 shrink-0 text-zinc-600" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {kata && total === 0 && (
          <p className="mt-6 rounded-2xl border border-white/5 bg-[#0F141E] px-4 py-8 text-center text-sm text-zinc-500">
            Tidak ada studio atau hasil tersimpan yang cocok dengan “{kata}”. Coba kata lain.
          </p>
        )}
      </div>
    </section>
  );
}
