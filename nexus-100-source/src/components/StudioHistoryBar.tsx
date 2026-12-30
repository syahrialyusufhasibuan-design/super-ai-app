'use client';

/**
 * Bilah riwayat versi hasil studio yang aktif: tampil bila ada versi sebelumnya.
 * Bisa membatalkan perubahan terakhir (undo) dan memulihkan versi lama, juga setelah
 * aplikasi ditutup/dibuka lagi karena riwayat disimpan di perangkat.
 */
import { useCallback, useEffect, useState } from 'react';
import { History, RotateCcw, Undo2 } from 'lucide-react';
import { loadStudioHistory, restoreStudioVersion, undoStudioResult, type StudioVersion } from '@/lib/studio-save';

interface Props {
  studio: string;
  onRestored: (data: string) => void;
}

function waktu(at: number): string {
  try {
    return new Date(at).toLocaleString('id-ID');
  } catch {
    return '-';
  }
}

function cuplikan(data: string): string {
  let teks = data;
  try {
    const parsed = JSON.parse(data) as unknown;
    if (typeof parsed === 'string') teks = parsed;
  } catch {
    /* data bukan JSON — pakai teks apa adanya */
  }
  return teks.replace(/\s+/g, ' ').trim().slice(0, 140) || '(kosong)';
}

export default function StudioHistoryBar({ studio, onRestored }: Props) {
  const [versions, setVersions] = useState<StudioVersion[]>([]);
  const [open, setOpen] = useState(false);

  const segarkan = useCallback(() => setVersions(loadStudioHistory(studio)), [studio]);

  useEffect(() => {
    segarkan();
    setOpen(false);
    const onEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ studio?: string }>).detail;
      if (!detail?.studio || detail.studio === studio) segarkan();
    };
    window.addEventListener('superai:studio-result', onEvent);
    window.addEventListener('storage', segarkan);
    return () => {
      window.removeEventListener('superai:studio-result', onEvent);
      window.removeEventListener('storage', segarkan);
    };
  }, [studio, segarkan]);

  if (!versions.length) return null;

  const undo = () => {
    const data = undoStudioResult(studio);
    if (data !== null) onRestored(data);
  };

  const pulihkan = (index: number) => {
    const data = restoreStudioVersion(studio, index);
    if (data !== null) {
      setOpen(false);
      onRestored(data);
    }
  };

  return (
    <div className="border-t border-white/5 bg-[#0d111a]/95 px-4 py-2 print:hidden" data-testid="studio-history-bar">
      <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
        <History className="h-3.5 w-3.5 shrink-0 text-cyan-300" />
        <span className="min-w-0">
          Riwayat versi: <strong className="text-zinc-200">{versions.length}</strong> versi sebelumnya tersimpan.
        </span>
        <button
          type="button"
          onClick={undo}
          data-testid="studio-undo"
          className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] px-2 py-1 text-zinc-200 hover:bg-white/10"
        >
          <Undo2 className="h-3 w-3" /> Batalkan perubahan terakhir
        </button>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          data-testid="studio-history-toggle"
          className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] px-2 py-1 text-zinc-300 hover:bg-white/10"
        >
          {open ? 'Tutup riwayat' : 'Lihat riwayat versi'}
        </button>
      </div>
      {open && (
        <ul aria-label="Daftar versi hasil studio" className="mt-2 max-h-56 space-y-1 overflow-y-auto">
          {versions.map((v, i) => (
            <li
              key={`${v.at}-${i}`}
              data-testid="studio-history-item"
              className="flex items-start gap-2 rounded-lg border border-white/5 bg-white/[0.02] px-2 py-1.5"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-[10px] text-zinc-500">{waktu(v.at)}</span>
                <span className="block truncate text-[11px] text-zinc-300">{cuplikan(v.data)}</span>
              </span>
              <button
                type="button"
                onClick={() => pulihkan(i)}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-indigo-600/30 px-2 py-1 text-[11px] font-medium text-white hover:bg-indigo-600/50"
              >
                <RotateCcw className="h-3 w-3" /> Pulihkan
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
