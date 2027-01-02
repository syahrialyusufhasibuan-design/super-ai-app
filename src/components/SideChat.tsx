'use client';
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { CircleStop, Copy, FileText, FolderOpen, Loader2, MessageSquare, Paperclip, Send, Sparkles, Trash2, X } from 'lucide-react';
import Markdown from './Markdown';
import PrivacyNotice from './PrivacyNotice';
import { scanPrivacy } from '@/lib/privacy-guard';
import { buildApiMessages, streamChat } from '@/lib/client';
import { ATTACHMENT_LIMITS, attachmentName, filesFromDataTransfer, mergeAttachments, readAttachments, toChatAttachments, type PickedAttachment } from '@/lib/attachments';
import { publishArtifact } from '@/lib/shared-bus';
import { executeStudioTools, parseToolCalls, stripToolCalls, type ToolCall } from '@/lib/studio-tools';
import ChatToolCards from './ChatToolCards';
import { memoryPrompt } from '@/lib/nexus';
import { activeEmployeePrompt } from '@/lib/employees';
import { uid } from '@/lib/store';
import {
  clearSideChat,
  loadSideChat,
  loadSideChatContextPref,
  konteksTerkirim,
  ringkasKonteks,
  saveSideChat,
  saveSideChatContextPref,
  BATAS_KONTEKS_SERVER,
} from '@/lib/side-chat';
import { TAB_LABEL, type WorkspaceTab } from '@/lib/router';
import type { Settings, UIMessage } from '@/lib/types';
import type { Tab } from './Sidebar';

interface Props {
  open: boolean;
  onClose: () => void;
  settings: Settings;
  onQuota: (ms: number) => void;
  /** Tab studio yang sedang terbuka; drafnya ikut dikirim sebagai konteks. */
  tab: string;
  onSwitchTab?: (tab: Tab) => void;
  setAppTabId?: (id: string) => void;
}

interface InfoKonteks {
  pratinjau: string;
  dipakai: number;
  terpotong: boolean;
}

const KONTEKS_KOSONG: InfoKonteks = { pratinjau: '', dipakai: 0, terpotong: false };

/** Chat ringan di samping studio aktif agar pengguna bisa bertanya tanpa pindah tab. */
export default function SideChat({ open, onClose, settings, onQuota, tab, onSwitchTab, setAppTabId }: Props) {
  const openAppStudio = (appId: string) => {
    if (!onSwitchTab) return;
    setAppTabId?.(appId);
    onSwitchTab('app');
  };
  const [messages, setMessages] = useState<UIMessage[]>([]);
  const [ready, setReady] = useState(false);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [stream, setStream] = useState('');
  const [error, setError] = useState('');
  const [lampirkanKonteks, setLampirkanKonteks] = useState(loadSideChatContextPref);
  const [konteks, setKonteks] = useState<InfoKonteks>(KONTEKS_KOSONG);
  const [lampiran, setLampiran] = useState<PickedAttachment[]>([]);
  const [lampiranWarning, setLampiranWarning] = useState('');
  const [membacaLampiran, setMembacaLampiran] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const dragDepth = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const folderInput = useRef<HTMLInputElement | null>(null);
  const privacy = useMemo(
    () => scanPrivacy([draft, ...lampiran.map((item) => (item.text ?? '').slice(0, 50_000))].join('\n')),
    [draft, lampiran],
  );

  useEffect(() => {
    setMessages(loadSideChat());
    setReady(true);
  }, []);

  useEffect(() => {
    if (ready) saveSideChat(messages);
  }, [messages, ready]);

  const ubahLampiranKonteks = (nyala: boolean) => {
    setLampirkanKonteks(nyala);
    saveSideChatContextPref(nyala);
  };

  const tambahLampiran = async (list: FileList | File[] | null) => {
    if (!list?.length || membacaLampiran) return;
    setMembacaLampiran(true);
    setLampiranWarning('');
    try {
      const usedBytes = lampiran.reduce((n, item) => n + item.file.size, 0);
      const result = await readAttachments(list, {
        maxFiles: Math.max(0, ATTACHMENT_LIMITS.maxFiles - lampiran.length),
        maxTotalBytes: Math.max(0, ATTACHMENT_LIMITS.maxTotalBytes - usedBytes),
      });
      setLampiran((now) => mergeAttachments(now, result.items));
      setLampiranWarning(result.errors.join('\n'));
    } catch (e) {
      setLampiranWarning(e instanceof Error ? e.message : 'Berkas gagal dibaca.');
    } finally {
      setMembacaLampiran(false);
    }
  };

  const adaBerkasSeret = (transfer: DataTransfer | null | undefined) =>
    !!transfer && Array.from(transfer.types || []).includes('Files');

  const lepasLampiran = (e: DragEvent<HTMLElement>) => {
    if (!adaBerkasSeret(e.dataTransfer)) return;
    e.preventDefault();
    dragDepth.current = 0;
    setDragActive(false);
    if (membacaLampiran) return;
    const transfer = e.dataTransfer;
    void (async () => {
      try {
        const files = await filesFromDataTransfer(transfer);
        if (!files.length) {
          setLampiranWarning('Tidak ada berkas yang bisa dibaca dari seretan.');
          return;
        }
        await tambahLampiran(files);
      } catch (err) {
        setLampiranWarning(err instanceof Error ? err.message : 'Berkas gagal dibaca.');
      }
    })();
  };

  // Pratinjau dan anggaran konteks disegarkan berkala selama panel terbuka agar mengikuti draf studio.
  useEffect(() => {
    if (!open || !lampirkanKonteks) {
      setKonteks(KONTEKS_KOSONG);
      return;
    }
    const perbarui = () => {
      const { teks, terpotong } = konteksTerkirim(tab);
      setKonteks({ pratinjau: ringkasKonteks(teks), dipakai: teks.length, terpotong });
    };
    perbarui();
    const timer = setInterval(perbarui, 1000);
    return () => clearInterval(timer);
  }, [open, lampirkanKonteks, tab]);

  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length, stream, open]);

  useEffect(() => {
    if (!open) {
      abortRef.current?.abort();
      dragDepth.current = 0;
      setDragActive(false);
    }
  }, [open]);

  const run = async (history: UIMessage[]) => {
    setError('');
    setBusy(true);
    setStream('');
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    let acc = '';
    let provider: string | undefined;
    let toolCalls: ToolCall[] = [];
    let toolMsgId = '';
    const last = history[history.length - 1];
    // Payload konteks dihitung sekali di sini dengan fungsi yang sama seperti indikator anggaran.
    const konteksStudio = lampirkanKonteks ? konteksTerkirim(tab).teks : '';
    try {
      await streamChat(
        {
          messages: buildApiMessages(history),
          mode: 'chat',
          settings,
          attachments: last?.attachments,
          memory: [
            activeEmployeePrompt(),
            memoryPrompt(),
            konteksStudio,
          ].filter(Boolean).join('\n\n') || undefined,
        },
        {
          onMeta: (m) => { provider = m.provider; },
          onDelta: (t) => {
            acc += t;
            setStream(stripToolCalls(acc));
          },
          onDone: (done) => {
            const { calls: panggilanAlat, clean: hasilBersih } = parseToolCalls(acc);
            toolCalls = panggilanAlat;
            const ai: UIMessage = {
              id: uid(),
              role: 'assistant',
              content: hasilBersih || (panggilanAlat.length ? 'Siap, saya kerjakan lewat studio:' : '(jawaban kosong — coba kirim ulang)'),
              mode: 'chat',
              ts: Date.now(),
              provider: done?.provider ?? provider,
            };
            setMessages((now) => [...now, ai]);
            if (panggilanAlat.length) toolMsgId = ai.id;
            void publishArtifact({ from: 'ai', to: 'chat', type: 'ai', kind: 'chat', data: { role: 'assistant', content: ai.content, provider: ai.provider, contextTab: tab } }).catch(() => {});
            setStream('');
            setBusy(false);
          },
          onError: (msg, retryAfterMs) => {
            if (retryAfterMs) onQuota(retryAfterMs);
            setError(msg);
            setStream('');
            setBusy(false);
          },
        },
        ctrl.signal,
      );
      if (toolMsgId && toolCalls.length) {
        const hasilAlat = await executeStudioTools(toolCalls, {
          settings,
          messageId: toolMsgId,
          onQuota: (ms: number) => onQuota(ms),
        }).catch(() => []);
        if (hasilAlat.length) {
          const id = toolMsgId;
          setMessages((now) => now.map((m) => (m.id === id ? { ...m, toolResults: [...(m.toolResults ?? []), ...hasilAlat] } : m)));
        }
        toolMsgId = '';
        toolCalls = [];
      }
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError') setError(e instanceof Error ? e.message : 'Koneksi ke AI terputus.');
    } finally {
      setBusy(false);
    }
  };

  const send = async () => {
    const text = draft.trim();
    if (busy) return;
    const hasilLampiran = toChatAttachments(lampiran);
    setLampiranWarning(hasilLampiran.errors.join('\n'));
    if (!text && !hasilLampiran.attachments.length) {
      if (hasilLampiran.errors.length) setError(hasilLampiran.errors.join('\n'));
      return;
    }
    const user: UIMessage = {
      id: uid(),
      role: 'user',
      content: text || 'Baca dan jawab lampiran berikut.',
      mode: 'chat',
      ts: Date.now(),
      attachments: hasilLampiran.attachments,
    };
    const history = [...messages, user];
    setMessages(history);
    void publishArtifact({ from: 'chat', to: 'chat', type: 'chat', kind: 'chat', data: { role: 'user', content: user.content, contextTab: tab }, attachments: hasilLampiran.attachments }).catch(() => {});
    setDraft('');
    setLampiran([]);
    await run(history);
  };

  const stop = () => {
    abortRef.current?.abort();
    if (stream) {
      setMessages((now) => [...now, { id: uid(), role: 'assistant', content: `${stream}\n\n_(dihentikan pengguna)_`, mode: 'chat', ts: Date.now() }]);
    }
    setStream('');
    setBusy(false);
  };

  const reset = () => {
    if (busy) stop();
    clearSideChat();
    setMessages([]);
    setLampiran([]);
    setLampiranWarning('');
    setError('');
  };

  const ambilLampiran = (e: ChangeEvent<HTMLInputElement>) => {
    void tambahLampiran(e.target.files);
    e.target.value = '';
  };

  if (!open) return null;

  return (
    <aside
      aria-label="Side chat"
      onDragEnter={(e) => {
        if (!adaBerkasSeret(e.dataTransfer)) return;
        e.preventDefault();
        dragDepth.current += 1;
        setDragActive(true);
      }}
      onDragOver={(e) => {
        if (!adaBerkasSeret(e.dataTransfer)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
      }}
      onDragLeave={(e) => {
        if (!adaBerkasSeret(e.dataTransfer)) return;
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (dragDepth.current === 0) setDragActive(false);
      }}
      onDrop={lepasLampiran}
      className={`fixed inset-y-0 right-0 z-40 flex w-full max-w-[420px] flex-col border-l border-white/10 bg-[#0B0E17] shadow-2xl shadow-black/60 md:static md:z-auto md:w-[380px] md:max-w-none md:shadow-none xl:w-[420px] ${dragActive ? 'ring-2 ring-inset ring-cyan-400/70' : ''}`}
    >
      <div className="flex items-center gap-2 border-b border-white/5 px-3 py-2.5">
        <MessageSquare className="h-4 w-4 text-cyan-300" />
        <span className="text-sm font-semibold text-white">Side chat</span>
        <div className="ml-auto flex items-center gap-1">
          <button onClick={reset} className="btn btn-ghost !px-2 !py-1.5 text-xs" title="Kosongkan side chat" aria-label="Kosongkan side chat">
            <Trash2 className="h-3.5 w-3.5" />
          </button>
          <button onClick={onClose} className="btn btn-ghost !px-2 !py-1.5 text-xs" title="Tutup side chat" aria-label="Tutup side chat">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <label className="flex cursor-pointer items-center gap-2 border-b border-white/5 px-3 py-1.5 text-[11px] text-zinc-400">
        <input
          type="checkbox"
          checked={lampirkanKonteks}
          onChange={(e) => ubahLampiranKonteks(e.target.checked)}
          className="h-3.5 w-3.5 accent-cyan-400"
        />
        <span>Lampirkan konteks studio</span>
        <span className="min-w-0 truncate text-zinc-600">
          {lampirkanKonteks ? `· konteks: ${TAB_LABEL[tab as WorkspaceTab] ?? tab}` : '· tidak dilampirkan'}
        </span>
      </label>
      {lampirkanKonteks && (
        <p aria-label="Pratinjau konteks studio" className="border-b border-white/5 px-3 py-1.5 text-[10.5px] leading-relaxed text-zinc-500">
          Pratinjau:{' '}
          <span className="text-zinc-400">
            {konteks.pratinjau || 'tidak ada konteks studio untuk tab ini'}
          </span>
        </p>
      )}

      {lampirkanKonteks && (
        <div className="border-b border-white/5 px-3 py-1.5 text-[10.5px] leading-relaxed text-zinc-500" aria-label="Indikator anggaran konteks studio">
          <span className="text-zinc-400">Konteks: {konteks.dipakai.toLocaleString()} / {BATAS_KONTEKS_SERVER.toLocaleString()} karakter</span>
          {konteks.terpotong && (
            <span className="ml-2 text-amber-300">
              Konteks terpotong. Payload yang dikirim sudah mencapai batas {BATAS_KONTEKS_SERVER.toLocaleString()} karakter.
            </span>
          )}
        </div>
      )}

      <div ref={scroller} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-4">
        {messages.length === 0 && !stream && (
          <div className="mt-8 text-center">
            <Sparkles className="mx-auto h-6 w-6 text-indigo-300" />
            <p className="mt-2 text-sm font-medium text-zinc-200">Ada pertanyaan saat bekerja?</p>
            <p className="mt-1 text-xs leading-relaxed text-zinc-500">Tulis di sini. Studio yang sedang terbuka tidak ikut berubah.</p>
          </div>
        )}
        {messages.map((m) => (
          <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : ''}`}>
            <div className={`max-w-[90%] rounded-2xl px-3 py-2 text-sm ${m.role === 'user' ? 'border border-indigo-500/30 bg-indigo-600/20 text-zinc-100' : 'glass text-zinc-100'}`}>
              {m.attachments?.length ? (
                <div className="mb-2 flex flex-wrap gap-2">
                  {m.attachments.map((a, i) =>
                    a.dataUrl?.startsWith('data:image/') ? (
                      <img key={i} src={a.dataUrl} alt={a.name} className="max-h-28 rounded-lg border border-white/10" />
                    ) : (
                      <span
                        key={i}
                        title={a.name}
                        className="inline-flex max-w-[220px] items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2 py-1 text-[10px] text-zinc-300"
                      >
                        <FileText className="h-3 w-3 shrink-0" />
                        <span className="truncate">{a.name}</span>
                      </span>
                    ),
                  )}
                </div>
              ) : null}
              <Markdown text={m.content} />
              {m.toolResults?.length ? (
                <ChatToolCards
                  results={m.toolResults}
                  onOpenAppStudio={openAppStudio}
                  publishSettings={{ netlifyToken: settings.netlifyToken, onQuota }}
                />
              ) : null}
              {m.role === 'assistant' && (
                <button
                  onClick={() => navigator.clipboard?.writeText(m.content).catch(() => undefined)}
                  className="mt-1.5 text-zinc-500 hover:text-zinc-300"
                  title="Salin jawaban"
                  aria-label="Salin jawaban"
                >
                  <Copy className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>
        ))}
        {stream && (
          <div className="flex">
            <div className="glass max-w-[90%] rounded-2xl px-3 py-2">
              <Markdown text={stream} />
            </div>
          </div>
        )}
        {busy && !stream && (
          <div className="flex items-center gap-2 text-xs text-zinc-400">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Menghubungi model…
          </div>
        )}
        {error && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-200">{error}</div>
        )}
      </div>

      <div className="border-t border-white/5 bg-black/30 p-3">
        {dragActive && (
          <p role="status" className="mb-2 rounded-xl border border-cyan-400/40 bg-cyan-500/10 px-3 py-2 text-[11px] text-cyan-100">
            Lepaskan berkas atau folder untuk melampirkan.
          </p>
        )}
        {lampiran.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-2">
            {lampiran.map((item, i) => {
              const nama = attachmentName(item);
              return (
                <div key={`${nama}-${item.file.size}-${item.file.lastModified}-${i}`} className="relative rounded-xl border border-white/10 bg-white/5 p-1 pr-7 text-xs">
                  {item.dataUrl ? (
                    <img src={item.dataUrl} alt={nama} className="h-12 w-12 rounded-lg object-cover" />
                  ) : (
                    <span className="flex h-12 max-w-[170px] items-center gap-2 px-2 text-zinc-300">
                      <FileText className="h-4 w-4 shrink-0" />
                      <span className="truncate" title={nama}>{nama.slice(0, 22)}</span>
                      {!item.text && <em className="text-amber-300">(teks tak terbaca)</em>}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setLampiran((now) => now.filter((_, j) => j !== i))}
                    className="absolute right-1 top-1 rounded-md bg-black/60 p-0.5 text-zinc-300 hover:text-white"
                    title={`Hapus lampiran ${nama}`}
                    aria-label={`Hapus lampiran ${nama}`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
        <PrivacyNotice findings={privacy} testId="sidechat-privacy-warning" className="mb-2" />
        {lampiranWarning && (
          <p className="mb-2 whitespace-pre-line rounded-xl border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-[11px] text-amber-200">
            Sebagian lampiran dilewati: {lampiranWarning}
          </p>
        )}
        <div className="flex items-end gap-2">
          <input
            ref={fileInput}
            type="file"
            multiple
            className="hidden"
            aria-label="Pilih berkas lampiran side chat"
            onChange={ambilLampiran}
          />
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            disabled={membacaLampiran}
            className="btn btn-ghost !px-2.5 disabled:opacity-40"
            title="Lampirkan gambar, PDF, dokumen Office, atau berkas teks"
            aria-label="Lampirkan berkas"
          >
            {membacaLampiran ? <Loader2 className="h-4 w-4 animate-spin" /> : <Paperclip className="h-4 w-4" />}
          </button>
          <input
            ref={(node) => {
              folderInput.current = node;
              node?.setAttribute('webkitdirectory', '');
              node?.setAttribute('directory', '');
            }}
            type="file"
            multiple
            className="hidden"
            aria-label="Pilih folder lampiran side chat"
            onChange={ambilLampiran}
          />
          <button
            type="button"
            onClick={() => folderInput.current?.click()}
            disabled={membacaLampiran}
            className="btn btn-ghost !px-2.5 disabled:opacity-40"
            title="Lampirkan seluruh isi folder"
            aria-label="Lampirkan folder"
          >
            <FolderOpen className="h-4 w-4" />
          </button>
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void send();
              }
            }}
            rows={1}
            placeholder="Tanya apa pun… Enter kirim, Shift+Enter baris baru."
            aria-label="Pesan side chat"
            className="input max-h-40 min-h-[44px] flex-1 resize-none py-2.5 text-sm"
          />
          {busy ? (
            <button onClick={stop} className="btn bg-rose-600 font-medium text-white" title="Hentikan" aria-label="Hentikan">
              <CircleStop className="h-4 w-4" />
            </button>
          ) : (
            <button onClick={() => void send()} disabled={!draft.trim() && lampiran.length === 0} className="btn btn-primary disabled:cursor-not-allowed disabled:opacity-40" title="Kirim" aria-label="Kirim">
              <Send className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}
