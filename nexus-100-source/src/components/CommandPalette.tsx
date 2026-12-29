'use client';

/**
 * Command palette (Ctrl+K): cari studio mana pun atau ketik permintaan bebas
 * lalu router niat memilih tab/mode yang paling cocok.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, CornerDownLeft, Search, Sparkles } from 'lucide-react';
import { routePrompt, TAB_LABEL, type WorkspaceTab } from '@/lib/router';
import { folderLabel, folderOfTab } from '@/lib/studio-folders';

interface Props {
  open: boolean;
  onClose: () => void;
  onNavigate: (tab: WorkspaceTab) => void;
  onAsk: (text: string) => void;
}

type Item =
  | { kind: 'ask'; text: string; hint: string; score: number }
  | { kind: 'tab'; tab: WorkspaceTab; label: string; folder: string; score: number };

const TABS = (Object.entries(TAB_LABEL) as [WorkspaceTab, string][]).map(([id, label]) => {
  const folder = folderOfTab(id);
  return { id, label, folder: folder ? folderLabel(folder) : 'Menu utama' };
});

function cariTabs(q: string): { id: WorkspaceTab; label: string; folder: string; score: number }[] {
  const s = q.trim().toLowerCase();
  if (!s) return TABS.map((t) => ({ ...t, score: 100 }));
  return TABS.map((t) => {
    const label = t.label.toLowerCase();
    const folder = t.folder.toLowerCase();
    let score = 0;
    if (label === s) score = 100;
    else if (label.startsWith(s)) score = 80;
    else if (label.includes(s)) score = 60;
    else if (s.split(/\s+/).every((w) => label.includes(w) || folder.includes(w))) score = 40;
    return { ...t, score };
  })
    .filter((t) => t.score > 0)
    .sort((a, b) => b.score - a.score);
}

export default function CommandPalette({ open, onClose, onNavigate, onAsk }: Props) {
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQ('');
    setActive(0);
    const id = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(id);
  }, [open]);

  const items = useMemo<Item[]>(() => {
    const text = q.trim();
    const out: Item[] = [];
    const tabs = cariTabs(text).slice(0, 12);
    if (text.length >= 2) {
      const route = routePrompt(text);
      const hint =
        route.primary.kind === 'tab'
          ? `Diarahkan ke ${TAB_LABEL[route.primary.tab as WorkspaceTab] ?? route.primary.tab}`
          : `Mode ${route.primary.mode}`;
      const ask: Item = { kind: 'ask', text, hint, score: 1000 + text.length };
      // Bila ada studio yang cocok, Enter membuka studio itu dulu; permintaan bebas tetap di bawah.
      if (tabs.length) out.push(...tabs.map((t) => ({ kind: 'tab' as const, tab: t.id, label: t.label, folder: t.folder, score: t.score })));
      out.push(ask);
      if (!tabs.length) out.sort((a, b) => b.score - a.score);
      return out;
    }
    for (const t of tabs) {
      out.push({ kind: 'tab', tab: t.id, label: t.label, folder: t.folder, score: t.score });
    }
    return out;
  }, [q]);

  useEffect(() => {
    setActive((a) => Math.min(a, Math.max(0, items.length - 1)));
  }, [items]);

  if (!open) return null;

  const pilih = (item: Item | undefined) => {
    if (!item) return;
    if (item.kind === 'ask') onAsk(item.text);
    else onNavigate(item.tab);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center bg-black/60 p-4 pt-[12vh] backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Pencarian cepat"
    >
      <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-white/10 bg-[#0d1119] shadow-2xl shadow-black/60">
        <div className="flex items-center gap-2 border-b border-white/5 px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-cyan-400" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setActive(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActive((a) => Math.min(a + 1, items.length - 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActive((a) => Math.max(a - 1, 0));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                pilih(items[active]);
              } else if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              }
            }}
            placeholder="Cari studio atau ketik permintaan bebas…"
            className="flex-1 bg-transparent text-sm text-white outline-none placeholder:text-zinc-600"
          />
          <kbd className="hidden rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-zinc-500 sm:inline">
            Esc
          </kbd>
        </div>

        <div className="max-h-[52vh] overflow-y-auto p-2">
          {!items.length && (
            <p className="px-3 py-8 text-center text-xs text-zinc-500">Tidak ada studio yang cocok. Coba kata lain.</p>
          )}
          {items.map((item, i) => {
            const on = i === active;
            return (
              <button
                key={item.kind === 'ask' ? `ask-${i}` : `tab-${item.tab}`}
                onMouseEnter={() => setActive(i)}
                onClick={() => pilih(item)}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition ${
                  on ? 'bg-indigo-600/20 text-white ring-1 ring-indigo-500/40' : 'text-zinc-300 hover:bg-white/5'
                }`}
              >
                {item.kind === 'ask' ? (
                  <>
                    <Sparkles className="h-4 w-4 shrink-0 text-cyan-400" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{item.text}</span>
                      <span className="block text-[11px] text-zinc-500">{item.hint}</span>
                    </span>
                    <CornerDownLeft className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                  </>
                ) : (
                  <>
                    <ArrowRight className="h-4 w-4 shrink-0 text-indigo-300" />
                    <span className="min-w-0 flex-1 truncate">{item.label}</span>
                    <span className="shrink-0 text-[10px] text-zinc-500">{item.folder}</span>
                  </>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between border-t border-white/5 px-4 py-2 text-[10px] text-zinc-500">
          <span>↑ ↓ pilih · Enter buka</span>
          <span>Ctrl+K buka/tutup</span>
        </div>
      </div>
    </div>
  );
}
