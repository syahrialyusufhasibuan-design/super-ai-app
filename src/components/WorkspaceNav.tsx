'use client';

import { ChevronLeft, ChevronRight, LogOut, MessageSquare, RotateCcw, Sparkles, Undo2 } from 'lucide-react';
import { TAB_LABEL, TAB_SEQUENCE, type WorkspaceTab } from '@/lib/router';

interface WorkspaceNavProps {
  tab: WorkspaceTab;
  setTab: (tab: WorkspaceTab) => void;
  onBack: () => void;
  canBack: boolean;
  onExit: () => void;
  sideChatOpen?: boolean;
  onToggleSideChat?: () => void;
}

export function WorkspaceNav({ tab, setTab, onBack, canBack, onExit, sideChatOpen, onToggleSideChat }: WorkspaceNavProps) {
  const index = TAB_SEQUENCE.indexOf(tab);
  const previous = index > 0 ? TAB_SEQUENCE[index - 1] : null;
  const next = index >= 0 && index < TAB_SEQUENCE.length - 1 ? TAB_SEQUENCE[index + 1] : null;

  return (
    <nav aria-label="Navigasi workspace" className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1.5 border-b border-white/5 bg-[#0B0E17]/70 px-3 py-2 backdrop-blur">
      <span className="hidden min-w-0 flex-1 truncate text-[11px] font-medium text-zinc-400 lg:block">{TAB_LABEL[tab]}</span>
      <div className="flex flex-1 flex-wrap items-center gap-1.5 lg:flex-none">
        <button
          type="button"
          onClick={() => previous && setTab(previous)}
          disabled={!previous}
          className="btn btn-ghost !px-2.5 !py-1.5 text-[11px] disabled:cursor-not-allowed disabled:opacity-35"
          title={previous ? `Sebelumnya: ${TAB_LABEL[previous]}` : 'Sudah di tab pertama'}
          aria-label={previous ? `Sebelumnya: ${TAB_LABEL[previous]}` : 'Sebelumnya'}
        >
          <ChevronLeft className="h-3.5 w-3.5" /><span>Sebelumnya</span>
        </button>
        <button
          type="button"
          onClick={() => next && setTab(next)}
          disabled={!next}
          className="btn btn-ghost !px-2.5 !py-1.5 text-[11px] disabled:cursor-not-allowed disabled:opacity-35"
          title={next ? `Sesudahnya: ${TAB_LABEL[next]}` : 'Sudah di tab terakhir'}
          aria-label={next ? `Sesudahnya: ${TAB_LABEL[next]}` : 'Sesudahnya'}
        >
          <span>Sesudahnya</span><ChevronRight className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onBack}
          disabled={!canBack}
          className="btn btn-ghost !px-2.5 !py-1.5 text-[11px] disabled:cursor-not-allowed disabled:opacity-35"
          title="Kembali ke tab yang baru saja dibuka"
          aria-label="Kembali"
        >
          <Undo2 className="h-3.5 w-3.5" /><span>Kembali</span>
        </button>
        {onToggleSideChat && (
          <button
            type="button"
            onClick={onToggleSideChat}
            aria-pressed={Boolean(sideChatOpen)}
            className={`btn !px-2.5 !py-1.5 text-[11px] ${sideChatOpen ? 'bg-cyan-600/80 text-white hover:bg-cyan-500' : 'btn-ghost'}`}
            title={sideChatOpen ? 'Tutup side chat' : 'Buka side chat di samping studio'}
            aria-label={sideChatOpen ? 'Tutup side chat' : 'Buka side chat'}
          >
            <MessageSquare className="h-3.5 w-3.5" /><span>Side chat</span>
          </button>
        )}
        <button
          type="button"
          onClick={onExit}
          className="btn ml-auto !px-2.5 !py-1.5 text-[11px] text-rose-200 hover:bg-rose-500/15"
          title="Keluar dari workspace"
          aria-label="Keluar"
        >
          <LogOut className="h-3.5 w-3.5" /><span>Keluar</span>
        </button>
      </div>
    </nav>
  );
}

export function WorkspaceExit({ onReopen }: { onReopen: () => void }) {
  return (
    <main className="flex h-[100dvh] items-center justify-center bg-[#07080d] p-6">
      <div className="w-full max-w-md rounded-3xl border border-white/10 bg-[#0F141E] p-8 text-center shadow-2xl">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-cyan-400">
          <Sparkles className="h-7 w-7 text-white" />
        </div>
        <h1 className="mt-5 text-2xl font-bold text-white">Anda telah keluar</h1>
        <p className="mt-2 text-sm leading-relaxed text-zinc-400">Workspace ditutup di layar ini. Data proyek tetap tersimpan di perangkat dan dapat dibuka lagi kapan saja.</p>
        <button onClick={onReopen} className="btn btn-primary mt-6 !py-2.5">
          <RotateCcw className="h-4 w-4" /> Buka SuperAI Studio
        </button>
      </div>
    </main>
  );
}
