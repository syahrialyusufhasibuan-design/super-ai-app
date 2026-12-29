'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';

interface UndoEntry {
  id: number;
  label: string;
  restore: () => void;
}

interface StudioUndoValue {
  /** Tampilkan banner "Undo" untuk tindakan yang bisa dibatalkan. */
  pushUndo: (label: string, restore: () => void) => void;
  /** Batalkan tindakan terakhir dan sembunyikan banner. */
  undo: () => void;
  canUndo: boolean;
}

const StudioUndoContext = createContext<StudioUndoValue | null>(null);

export function StudioUndoProvider({ children }: { children: ReactNode }) {
  const [entry, setEntry] = useState<UndoEntry | null>(null);
  const entryRef = useRef<UndoEntry | null>(null);
  const idRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const pushUndo = useCallback(
    (label: string, restore: () => void) => {
      idRef.current += 1;
      clearTimer();
      const next: UndoEntry = { id: idRef.current, label, restore };
      entryRef.current = next;
      setEntry(next);
      // Banner hilang sendiri setelah beberapa detik bila tidak ditekan.
      timerRef.current = setTimeout(() => {
        entryRef.current = null;
        setEntry(null);
      }, 8000);
    },
    [clearTimer],
  );

  const undo = useCallback(() => {
    const current = entryRef.current;
    entryRef.current = null;
    setEntry(null);
    clearTimer();
    if (current) current.restore();
  }, [clearTimer]);

  useEffect(() => clearTimer, [clearTimer]);

  return (
    <StudioUndoContext.Provider value={{ pushUndo, undo, canUndo: entry !== null }}>
      {children}
      {entry && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 left-1/2 z-[100] flex w-[min(92vw,26rem)] -translate-x-1/2 items-center gap-3 rounded-xl border border-white/10 bg-[#121722]/95 px-3 py-2.5 text-sm text-zinc-100 shadow-2xl backdrop-blur"
        >
          <span className="min-w-0 flex-1 truncate">{entry.label}</span>
          <button
            type="button"
            onClick={undo}
            className="shrink-0 rounded-lg bg-indigo-600/30 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-600/50"
          >
            Undo
          </button>
        </div>
      )}
    </StudioUndoContext.Provider>
  );
}

export function useStudioUndo(): StudioUndoValue {
  const ctx = useContext(StudioUndoContext);
  if (!ctx) {
    // Di luar provider: beri fungsi kosong supaya komponen tidak rusak.
    return { pushUndo: () => undefined, undo: () => undefined, canUndo: false };
  }
  return ctx;
}
