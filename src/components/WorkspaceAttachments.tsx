'use client';

import { createContext, useContext, useEffect, useMemo, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { File, FileText, FolderOpen, Image as ImageIcon, Loader2, Music, Paperclip, RotateCcw, Sparkles, Trash2, X } from 'lucide-react';
import { ATTACHMENT_LIMITS, attachmentName, filesFromDataTransfer, mergeAttachments, readAttachments, toChatAttachments, type PickedAttachment } from '@/lib/attachments';
import { formatBytes } from '@/lib/storage-meter';
import { ATTACHMENT_FIT_CHARS, ringkasEkstraktif, sudahDiringkas } from '@/lib/summarize-fit';
import { activeProfileId } from '@/lib/profiles';
import { scanPrivacy } from '@/lib/privacy-guard';
import PrivacyNotice from './PrivacyNotice';
import { loadAttachmentList, saveAttachmentList } from '@/lib/attachment-store';
import { setScopeAttachments } from '@/lib/bus-attachments';

interface WorkspaceAttachmentValue {
  attachments: PickedAttachment[];
  setAttachments: Dispatch<SetStateAction<PickedAttachment[]>>;
  clearAttachments: () => void;
  /** Pesan singkat saat lampiran gagal disimpan (mis. penyimpanan penuh); kosong bila aman. */
  saveNotice: string;
  dismissSaveNotice: () => void;
}

const WorkspaceAttachmentContext = createContext<WorkspaceAttachmentValue | null>(null);
const AttachmentScopeContext = createContext<string>('global');

/** Pembungkus cakupan lampiran: tiap studio/tab punya daftar lampirannya sendiri. */
export function AttachmentScopeProvider({ scope, children }: { scope: string; children: ReactNode }) {
  return <AttachmentScopeContext.Provider value={scope}>{children}</AttachmentScopeContext.Provider>;
}

export function useAttachmentScope(): string {
  return useContext(AttachmentScopeContext);
}

function attachmentKey(item: PickedAttachment): string {
  return `${item.path}\u0000${item.file.size}`;
}

export function WorkspaceAttachmentProvider({ children }: { children: ReactNode }) {
  const scope = useAttachmentScope();
  const [profileId, setProfileId] = useState(() => activeProfileId());
  const [store, setStore] = useState<Record<string, PickedAttachment[]>>({});
  const storageKey = `${profileId}:${scope}`;
  const [hydratedKey, setHydratedKey] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState('');

  useEffect(() => {
    const onProfile = () => {
      setProfileId(activeProfileId());
      setStore({});
      setHydratedKey(null);
    };
    window.addEventListener('superai:profile', onProfile);
    return () => window.removeEventListener('superai:profile', onProfile);
  }, []);

  // Pulihkan lampiran studio ini dari IndexedDB saat tab dibuka atau halaman dimuat ulang.
  useEffect(() => {
    let alive = true;
    setHydratedKey(null);
    void loadAttachmentList(storageKey).then((saved) => {
      if (!alive) return;
      if (saved.length) {
        setStore((prev) => {
          const current = prev[scope] ?? [];
          const seen = new Set(current.map(attachmentKey));
          const restored = saved.filter((item) => !seen.has(attachmentKey(item)));
          return restored.length ? { ...prev, [scope]: [...restored, ...current] } : prev;
        });
      }
      setHydratedKey(storageKey);
    });
    return () => {
      alive = false;
    };
  }, [storageKey, scope]);

  // Simpan setiap perubahan daftar lampiran setelah pemulihan selesai agar daftar lama tidak terhapus.
  useEffect(() => {
    if (hydratedKey !== storageKey) return;
    void (async () => {
      const result = await saveAttachmentList(storageKey, store[scope] ?? []);
      if (result.ok) {
        setSaveNotice('');
      } else {
        setSaveNotice(
          result.penuh
            ? 'Penyimpanan lampiran penuh, jadi lampiran baru bisa hilang saat muat ulang. Buang berkas besar atau pindah ke tab lain untuk membebaskan ruang.'
            : 'Lampiran belum tersimpan di perangkat; lampiran hanya ada di memori tab ini.',
        );
      }
    })();
  }, [hydratedKey, storageKey, scope, store]);
  const attachments = useMemo(() => store[scope] ?? [], [store, scope]);
  // Daftarkan lampiran aktif agar item bus bersama dari studio ini ikut membawanya.
  useEffect(() => {
    setScopeAttachments(
      scope,
      attachments.map((item) => ({
        name: attachmentName(item),
        mime: item.file.type || 'application/octet-stream',
        size: item.file.size,
        text: item.text,
        dataUrl: item.dataUrl,
      })),
    );
  }, [scope, attachments]);
  const value = useMemo<WorkspaceAttachmentValue>(
    () => ({
      attachments,
      setAttachments: (updater) =>
        setStore((prev) => {
          const current = prev[scope] ?? [];
          const next = typeof updater === 'function' ? (updater as (now: PickedAttachment[]) => PickedAttachment[])(current) : updater;
          return { ...prev, [scope]: next };
        }),
      clearAttachments: () => setStore((prev) => ({ ...prev, [scope]: [] })),
      saveNotice,
      dismissSaveNotice: () => setSaveNotice(''),
    }),
    [attachments, scope, setStore, saveNotice],
  );
  return <WorkspaceAttachmentContext.Provider value={value}>{children}</WorkspaceAttachmentContext.Provider>;
}

export function useWorkspaceAttachments(): WorkspaceAttachmentValue {
  const value = useContext(WorkspaceAttachmentContext);
  if (!value) throw new Error('useWorkspaceAttachments harus dipakai di dalam WorkspaceAttachmentProvider.');
  return value;
}

export function useWorkspaceAiAttachments() {
  const { attachments } = useWorkspaceAttachments();
  return useMemo(() => toChatAttachments(attachments), [attachments]);
}

function AttachmentIcon({ item }: { item: PickedAttachment }) {
  if (item.file.type.startsWith('image/')) return <ImageIcon className="h-4 w-4 shrink-0 text-fuchsia-300" />;
  if (item.file.type.startsWith('audio/')) return <Music className="h-4 w-4 shrink-0 text-orange-300" />;
  if (item.text) return <FileText className="h-4 w-4 shrink-0 text-sky-300" />;
  return <File className="h-4 w-4 shrink-0 text-zinc-400" />;
}

export function WorkspaceAttachmentDock({
  inline = false,
  embedded = false,
  title = 'Lampiran Studio',
}: {
  inline?: boolean;
  embedded?: boolean;
  title?: string;
} = {}) {
  const { attachments, setAttachments, clearAttachments, saveNotice, dismissSaveNotice } = useWorkspaceAttachments();
  const [open, setOpen] = useState(false);
  const [reading, setReading] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [info, setInfo] = useState('');
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const folderInput = useRef<HTMLInputElement | null>(null);
  const toggleRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).has('lampiran')) setOpen(true);
  }, []);

  // Escape menutup panel dan mengembalikan fokus ke tombol Lampiran.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      setOpen(false);
      toggleRef.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const add = async (list: FileList | File[] | null) => {
    if (!list?.length || reading) return;
    setReading(true);
    setErrors([]);
    setInfo('');
    try {
      const usedBytes = attachments.reduce((n, item) => n + item.file.size, 0);
      const result = await readAttachments(list, {
        maxFiles: Math.max(0, ATTACHMENT_LIMITS.maxFiles - attachments.length),
        maxTotalBytes: Math.max(0, ATTACHMENT_LIMITS.maxTotalBytes - usedBytes),
      });
      setAttachments((now) => mergeAttachments(now, result.items));
      setErrors(result.errors);
      if (result.items.length) setOpen(true);
    } catch (e) {
      setErrors([(e as Error).message || 'Berkas gagal dibaca.']);
    } finally {
      setReading(false);
    }
  };

  const ringkasPanjang = () => {
    const target = attachments.filter((item) => item.text && item.text.length > ATTACHMENT_FIT_CHARS && !sudahDiringkas(item.text));
    if (!target.length) return;
    setAttachments((now) =>
      now.map((item) => {
        const text = item.text ?? '';
        if (text.length <= ATTACHMENT_FIT_CHARS || sudahDiringkas(text)) return item;
        return {
          ...item,
          originalText: item.originalText ?? text,
          summarized: true,
          text: ringkasEkstraktif(text, '', ATTACHMENT_FIT_CHARS),
        };
      }),
    );
    setInfo(`${target.length} lampiran panjang diringkas ekstraktif di perangkat agar muat (batas ${ATTACHMENT_FIT_CHARS.toLocaleString('id-ID')} karakter per lampiran).`);
  };

  const kembalikanAsli = () => {
    const count = attachments.filter((item) => item.originalText).length;
    if (!count) return;
    setAttachments((now) =>
      now.map((item) => {
        if (!item.originalText) return item;
        const next = { ...item, text: item.originalText };
        delete next.originalText;
        delete next.summarized;
        return next;
      }),
    );
    setInfo(`${count} lampiran dikembalikan ke teks aslinya.`);
  };

  const total = attachments.reduce((n, item) => n + item.file.size, 0);
  const readable = attachments.filter((item) => item.dataUrl || item.text).length;
  const longCount = attachments.filter((item) => item.text && item.text.length > ATTACHMENT_FIT_CHARS && !sudahDiringkas(item.text)).length;
  const summarizedCount = attachments.filter((item) => item.originalText || (item.text && sudahDiringkas(item.text))).length;
  const privacy = useMemo(() => {
    const text = attachments
      .filter((item) => item.text)
      .slice(0, 20)
      .map((item) => (item.text ?? '').slice(0, 50_000))
      .join('\n');
    return scanPrivacy(text);
  }, [attachments]);

  return (
    <div
      className={embedded ? 'relative z-40 flex w-full justify-end print:hidden' : inline ? 'relative z-40 flex shrink-0 justify-end border-b border-white/5 bg-[#0b0f17]/80 px-3 py-2 print:hidden' : 'fixed bottom-4 right-4 z-50 print:hidden'}
      data-testid="workspace-attachment-dock"
    >
      {open && (
        <section
          className={`${embedded ? 'relative mt-2 w-full' : inline ? 'absolute right-3 top-full mt-2' : 'mb-3'} w-[min(430px,calc(100vw-2rem))] overflow-hidden rounded-2xl border bg-[#0d111a]/95 shadow-2xl backdrop-blur-xl ${
            dragging ? 'border-indigo-400 bg-indigo-950/80' : 'border-white/10'
          }`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (reading) return;
            setReading(true);
            setErrors([]);
            setInfo('');
            void (async () => {
              try {
                const dropped = await filesFromDataTransfer(e.dataTransfer);
                const usedBytes = attachments.reduce((n, item) => n + item.file.size, 0);
                const result = await readAttachments(dropped, {
                  maxFiles: Math.max(0, ATTACHMENT_LIMITS.maxFiles - attachments.length),
                  maxTotalBytes: Math.max(0, ATTACHMENT_LIMITS.maxTotalBytes - usedBytes),
                });
                setAttachments((now) => mergeAttachments(now, result.items));
                setErrors(result.errors);
                if (result.items.length) setOpen(true);
              } catch (e) {
                setErrors([(e as Error).message || 'Berkas gagal dibaca.']);
              } finally {
                setReading(false);
              }
            })();
          }}
          role="dialog"
          aria-label={title}
        >
          <header className="flex items-center gap-2 border-b border-white/5 px-3 py-2.5">
            <Paperclip className="h-4 w-4 text-indigo-300" />
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-semibold text-zinc-100">{title}</h2>
              <p className="truncate text-[10px] text-zinc-500">File atau folder · path folder dipertahankan · dibaca di perangkat</p>
            </div>
            <button onClick={() => setOpen(false)} className="rounded-lg p-1.5 text-zinc-500 hover:bg-white/5 hover:text-white" aria-label="Tutup lampiran">
              <X className="h-4 w-4" />
            </button>
          </header>

          <div className="grid grid-cols-2 gap-2 p-3">
            <button onClick={() => fileInput.current?.click()} disabled={reading} className="btn btn-ghost justify-center !px-2 text-xs">
              <Paperclip className="h-3.5 w-3.5" /> Pilih file
            </button>
            <button onClick={() => folderInput.current?.click()} disabled={reading} className="btn btn-ghost justify-center !px-2 text-xs">
              <FolderOpen className="h-3.5 w-3.5" /> Pilih folder
            </button>
            <input
              ref={fileInput}
              type="file"
              multiple
              className="sr-only"
              aria-label="Pilih berkas lampiran"
              onChange={(e) => {
                void add(e.target.files);
                e.target.value = '';
              }}
            />
            <input
              ref={(node) => {
                folderInput.current = node;
                node?.setAttribute('webkitdirectory', '');
                node?.setAttribute('directory', '');
              }}
              type="file"
              multiple
              className="sr-only"
              aria-label="Pilih folder lampiran"
              onChange={(e) => {
                void add(e.target.files);
                e.target.value = '';
              }}
            />
          </div>

          {reading && (
            <div className="flex items-center gap-2 px-3 pb-2 text-xs text-indigo-200">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Membaca berkas dan mengekstrak dokumen…
            </div>
          )}

          {saveNotice && (
            <div className="flex items-start gap-2 border-y border-amber-500/20 bg-amber-500/10 px-3 py-2 text-[11px] leading-relaxed text-amber-200">
              <span className="min-w-0 flex-1">{saveNotice}</span>
              <button
                type="button"
                onClick={dismissSaveNotice}
                className="shrink-0 rounded p-0.5 text-amber-300/70 hover:bg-amber-500/10 hover:text-amber-100"
                aria-label="Tutup peringatan penyimpanan"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {errors.length > 0 && (
            <ul className="max-h-24 overflow-auto border-y border-amber-500/15 bg-amber-500/5 px-3 py-2 text-[11px] text-amber-200">
              {errors.map((error, i) => <li key={`${error}-${i}`}>• {error}</li>)}
            </ul>
          )}

          <PrivacyNotice findings={privacy} testId="lampiran-privacy-warning" className="mx-3 my-2" />

          {attachments.length > 0 ? (
            <>
              <div className="max-h-64 overflow-auto p-2">
                {attachments.map((item, i) => (
                  <div key={`${item.path}-${item.file.size}-${item.file.lastModified}-${i}`} className="flex items-center gap-2 rounded-xl px-2 py-2 hover:bg-white/5">
                    {item.dataUrl ? (
                      <img src={item.dataUrl} alt="" className="h-9 w-9 shrink-0 rounded-lg border border-white/10 object-cover" />
                    ) : (
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/5"><AttachmentIcon item={item} /></span>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs text-zinc-200" title={attachmentName(item)}>{attachmentName(item)}</p>
                      <p className="truncate text-[10px] text-zinc-500">
                        {formatBytes(item.file.size)}{item.text ? ` · ${item.text.length.toLocaleString('id-ID')} karakter${item.summarized || sudahDiringkas(item.text) ? ' · diringkas agar muat' : ''}` : item.dataUrl ? ' · gambar' : ' · berkas biner'}
                      </p>
                    </div>
                    <button
                      onClick={() => setAttachments((now) => now.filter((_, index) => index !== i))}
                      className="rounded-lg p-1.5 text-zinc-500 hover:bg-white/10 hover:text-rose-300"
                      aria-label={`Hapus ${attachmentName(item)}`}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
              {(longCount > 0 || summarizedCount > 0) && (
                <div className="flex flex-wrap items-center gap-2 border-t border-white/5 px-3 py-2 text-[10px]">
                  {longCount > 0 && (
                    <button
                      onClick={ringkasPanjang}
                      className="flex shrink-0 items-center gap-1 rounded-lg border border-indigo-400/30 bg-indigo-500/10 px-2 py-1 text-indigo-200 hover:bg-indigo-500/20"
                      title={`Ringkas lampiran teks di atas ${ATTACHMENT_FIT_CHARS.toLocaleString('id-ID')} karakter agar muat di konteks AI`}
                    >
                      <Sparkles className="h-3 w-3" /> Ringkas agar muat ({longCount})
                    </button>
                  )}
                  {summarizedCount > 0 && (
                    <button
                      onClick={kembalikanAsli}
                      className="flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
                      title="Kembalikan lampiran ke teks aslinya"
                    >
                      <RotateCcw className="h-3 w-3" /> Kembalikan asli
                    </button>
                  )}
                  <span className="text-zinc-500">Batas {ATTACHMENT_FIT_CHARS.toLocaleString('id-ID')} karakter per lampiran</span>
                </div>
              )}
              {info && (
                <p aria-live="polite" className="border-t border-emerald-500/15 bg-emerald-500/5 px-3 py-1.5 text-[10px] text-emerald-200">
                  {info}
                </p>
              )}
              <footer className="flex items-center gap-2 border-t border-white/5 px-3 py-2 text-[10px] text-zinc-500">
                <span className="min-w-0 flex-1">{attachments.length} berkas · {formatBytes(total)} · {readable} bisa dibaca AI</span>
                <button
                  onClick={() => {
                    clearAttachments();
                    setInfo('');
                  }}
                  className="flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-rose-300 hover:bg-rose-500/10"
                >
                  <Trash2 className="h-3 w-3" /> Hapus semua
                </button>
              </footer>
            </>
          ) : (
            <p className="px-4 pb-4 text-xs leading-relaxed text-zinc-500">
              Belum ada lampiran. Pilih folder untuk membawa seluruh isi proyek, atau tarik berkas ke panel ini. Berkas biner tetap tersimpan untuk Studio yang memprosesnya langsung.
            </p>
          )}
        </section>
      )}

      <button
        ref={toggleRef}
        onClick={() => setOpen((v) => !v)}
        className={`ml-auto flex items-center gap-2 border text-xs font-semibold transition ${
          inline ? 'rounded-xl px-3 py-2' : 'rounded-full px-4 py-3 shadow-xl backdrop-blur-xl'
        } ${
          attachments.length ? 'border-indigo-400/50 bg-indigo-600 text-white' : 'border-white/10 bg-[#111622]/90 text-zinc-200 hover:border-indigo-400/40'
        }`}
        aria-expanded={open}
        aria-label={`${title}, ${attachments.length} berkas`}
      >
        {reading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Paperclip className="h-4 w-4" />}
        Lampiran
        {attachments.length > 0 && <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px]">{attachments.length}</span>}
      </button>
    </div>
  );
}
