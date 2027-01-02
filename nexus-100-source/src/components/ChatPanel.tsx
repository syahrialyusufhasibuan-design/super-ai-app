'use client';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AtSign,
  ArrowRight,
  Blocks,
  Bot,
  Briefcase,
  Check,
  ChevronDown,
  CircleStop,
  Copy,
  FileText,
  FolderOpen,
  ImagePlus,
  Link2,
  Loader2,
  Mic,
  Minimize2,
  Quote,
  RefreshCw,
  Send,
  Sparkles,
  Volume2,
  WifiOff,
  VolumeX,
  Wand2,
  X,
} from 'lucide-react';
import Markdown from './Markdown';
import PrivacyNotice from './PrivacyNotice';
import PrivacyAuditLog from './PrivacyAuditLog';
import { recordPrivacyAudit } from '@/lib/privacy-audit';
import { mergePrivacyFindings, privacyRiskScore, scanPrivacy, type PrivacyFinding, type PrivacyKind } from '@/lib/privacy-guard';
import { AGENTS, MODES } from '@/lib/modes';
import { routePrompt, TAB_LABEL } from '@/lib/router';
import { buildApiMessages, enhancePrompt, streamChat, type ProviderSkipped } from '@/lib/client';
import { liveTranscript, speak, startListening, stopSpeak, sttSupported, ttsSupported } from '@/lib/browser-ai';
import { titleFrom, uid } from '@/lib/store';
import { mergeAttachments, readAttachments, toChatAttachments } from '@/lib/attachments';
import { publishArtifact } from '@/lib/shared-bus';
import { executeStudioTools, parseToolCalls, stripToolCalls, type ToolCall } from '@/lib/studio-tools';
import ChatToolCards from './ChatToolCards';
import { useWorkspaceAttachments } from './WorkspaceAttachments';
import { memoryPrompt } from '@/lib/nexus';
import { activeEmployeePrompt, loadEmployeeState, roleById } from '@/lib/employees';
import { activeProfileId } from '@/lib/profiles';
import type { Tab } from './Sidebar';
import { enqueueChat, queuedForConversation, subscribeOfflineQueue } from '@/lib/offline-queue';
import { vaultStatus } from '@/lib/secret-vault';
import { isStrictOffline, STRICT_OFFLINE_MESSAGE } from '@/lib/offline-strict';
import type { ChatRequest, Conversation, ModeId, PanelShot, Settings, Source, UIMessage } from '@/lib/types';

/** Chip yang selalu terlihat; sisanya masuk dropdown "Ahli lain" agar header tetap satu baris. */
const MODE_CORE: ModeId[] = ['chat', 'coding', 'builder', 'research', 'agent', 'super'];

interface Props {
  conv: Conversation;
  mutate: (id: string, fn: (c: Conversation) => Conversation) => void;
  settings: Settings;
  onQuota: (ms: number) => void;
  onProvider: (label: string) => void;
  /** Router menemukan tempat kerja yang lebih cocok untuk prompt ini. */
  onSwitchTab?: (tab: Tab) => void;
  /** Prompt bawaan dari dasbor. */
  seed?: { text: string; at: number; mode?: ModeId } | null;
  onSeedApplied?: () => void;
}

/** URL datang dari mesin pencari luar — jangan sampai satu tautan aneh meruntuhkan seluruh panel. */
const host = (url: string) => {
  try {
    return new URL(url).hostname;
  } catch {
    return url.slice(0, 60);
  }
};

export default function ChatPanel({ conv, mutate, settings, onQuota, onProvider, onSwitchTab, seed, onSeedApplied, setAppTabId, apps }: Props & { setAppTabId?: (id: string) => void; apps?: { id: string }[] }) {
  const openAppStudio = useCallback((appId: string, editUrl?: string) => {
    if (!onSwitchTab) return;
    setAppTabId?.(appId);
    onSwitchTab('app');
  }, [onSwitchTab]);

  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [stream, setStream] = useState('');
  const [meta, setMeta] = useState<{ provider?: string; sources?: Source[] }>({});
  const [panel, setPanel] = useState<PanelShot[]>([]);
  const [note, setNote] = useState('');
  const [skipped, setSkipped] = useState<ProviderSkipped[]>([]);
  const [lampiranWarning, setLampiranWarning] = useState('');
  const [serverPrivacy, setServerPrivacy] = useState<PrivacyFinding[]>([]);
  const [privacyBlockSend, setPrivacyBlockSend] = useState(false);
  const [blockedKinds, setBlockedKinds] = useState<PrivacyKind[]>([]);
  const [queuedCount, setQueuedCount] = useState(0);
  const [error, setError] = useState('');
  const { attachments: files, setAttachments } = useWorkspaceAttachments();
  const [useSearch, setUseSearch] = useState(false);
  const [listening, setListening] = useState(false);
  const [readingId, setReadingId] = useState('');
  const [showAgents, setShowAgents] = useState(false);
  const [employeeName, setEmployeeName] = useState('');
  const [bukaAhli, setBukaAhli] = useState(false);
  const recRef = useRef<{ stop: () => void; done: Promise<string> } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement | null>(null);

  const mode = conv.mode;

  // Karyawan AI yang aktif di profil ini (aturan dan memorinya ikut ke setiap jawaban).
  useEffect(() => {
    const load = () => {
      const pid = activeProfileId();
      const activeId = loadEmployeeState(pid).activeId;
      setEmployeeName(activeId ? roleById(activeId, pid).name : '');
    };
    load();
    window.addEventListener('superai:employee', load);
    window.addEventListener('superai:profile', load);
    window.addEventListener('storage', load);
    return () => {
      window.removeEventListener('superai:employee', load);
      window.removeEventListener('superai:profile', load);
      window.removeEventListener('storage', load);
    };
  }, []);

  useEffect(() => {
    stopSpeak();
    setReadingId('');
    setStream('');
    setMeta({});
    setPanel([]);
    setNote('');
    setSkipped([]);
    setLampiranWarning('');
    setServerPrivacy([]);
    setError('');
  }, [conv.id]);

  // Antrean offline: tampilkan jumlah permintaan percakapan ini yang menunggu dikirim.
  useEffect(() => {
    const sync = async () => setQueuedCount((await queuedForConversation(conv.id)).length);
    void sync();
    return subscribeOfflineQueue(() => {
      void sync();
    });
  }, [conv.id]);

  // Prompt bawaan dari dasbor: isi textarea (dan mode-nya bila masih di panel chat), lalu minta induk melupakannya.
  useEffect(() => {
    if (!seed?.text) return;
    setDraft(seed.text);
    const sm = seed.mode;
    if (sm && MODES.some((m) => m.id === sm && m.kind === 'chat')) {
      mutate(conv.id, (c) => ({ ...c, mode: sm }));
    }
    taRef.current?.focus();
    onSeedApplied?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed?.at]);

  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [conv.messages.length, stream, error]);
  useEffect(() => {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = `${Math.min(220, ta.scrollHeight)}px`;
  }, [draft]);

  const addFiles = async (list: FileList | File[] | null) => {
    if (!list?.length) return;
    try {
      const result = await readAttachments(list);
      setAttachments((now) => mergeAttachments(now, result.items));
      if (result.errors.length) setError(result.errors.join('\n'));
    } catch (e) {
      setError(`Sebagian lampiran gagal dibaca: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  /** Susun badan permintaan untuk riwayat tertentu; dipakai saat kirim langsung dan saat antre offline. */
  const requestBody = useCallback((history: UIMessage[]): ChatRequest => ({
    messages: buildApiMessages(history),
    mode,
    settings,
    attachments: history[history.length - 1]?.attachments,
    memory: [activeEmployeePrompt(), memoryPrompt()].filter(Boolean).join('\n\n') || undefined,
    useSearch: useSearch || MODES.find((m) => m.id === mode)?.search,
  }), [mode, settings, useSearch]);

  /** Simpan permintaan ke antrean offline agar dikirim otomatis saat koneksi kembali. */
  const queueOffline = useCallback(async (history: UIMessage[]): Promise<boolean> => {
    if (vaultStatus() === 'locked') {
      setError('Permintaan tidak bisa diantrekan: antrean tidak tersimpan karena brankas terkunci.');
      return false;
    }
    const ok = await enqueueChat({ id: uid(), conversationId: conv.id, body: requestBody(history), createdAt: Date.now() });
    if (!ok) setError('Permintaan tidak bisa diantrekan: penyimpanan peramban penuh atau diblokir.');
    return ok;
  }, [conv.id, requestBody]);

  /** Mengirim riwayat ke server dan menempelkan jawabannya. Riwayat selalu dihitung dari state terbaru agar tidak ada pesan ganda. */
  const run = useCallback(async (history: UIMessage[]) => {
    setError('');
    setBusy(true);
    setStream('');
    setMeta({});
    setPanel([]);
    setNote('');
    setSkipped([]);
    setServerPrivacy([]);

    const ctrl = new AbortController();
    abortRef.current = ctrl;
    let acc = '';
    let info: { provider?: string; sources?: Source[] } = {};
    let shots: PanelShot[] = [];
    let toolCalls: ToolCall[] = [];
    let toolMsgId = '';

    try {
      await streamChat(
        requestBody(history),
        {
          onMeta: (m) => {
            info = { provider: m.provider, sources: m.sources };
            setMeta(info);
            onProvider(m.provider);
            if (m.privacy?.length) setServerPrivacy(m.privacy);
          },
          onPanel: (shot) => {
            shots = [...shots.filter((s) => s.index !== shot.index), shot].sort((a, b) => a.index - b.index);
            setPanel(shots);
          },
          onNote: setNote,
          onProviderSkipped: (event) => setSkipped((now) => [...now.filter((item) => item.providerId !== event.providerId), event].slice(-6)),
          onDelta: (t) => {
            acc += t;
            setStream(stripToolCalls(acc));
          },
          onDone: (done) => {
            if (done?.provider) {
              info = { ...info, provider: done.provider };
              setMeta(info);
              onProvider(done.provider);
            }
            const { calls: panggilanAlat, clean: hasilBersih } = parseToolCalls(acc);
            toolCalls = panggilanAlat;
            const ai: UIMessage = {
              id: uid(),
              role: 'assistant',
              content: hasilBersih || (panggilanAlat.length ? 'Siap, saya kerjakan lewat studio:' : '(jawaban kosong — coba kirim ulang)'),
              mode,
              ts: Date.now(),
              provider: info.provider,
              sources: info.sources,
              panel: shots.length ? shots : undefined,
            };
            mutate(conv.id, (c) => ({ ...c, messages: [...c.messages, ai] }));
            if (panggilanAlat.length) toolMsgId = ai.id;
            void publishArtifact({ from: 'ai', to: 'chat', type: 'ai', kind: 'chat', data: { role: 'assistant', content: ai.content, provider: info.provider, conversationId: conv.id } }).catch(() => {});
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
        setNote('Menjalankan aksi studio…');
        const hasilAlat = await executeStudioTools(toolCalls, {
          settings,
          messageId: toolMsgId,
          onQuota: (ms: number) => onQuota(ms),
        }).catch(() => []);
        setNote('');
        if (hasilAlat.length) {
          const id = toolMsgId;
          mutate(conv.id, (c) => ({
            ...c,
            messages: c.messages.map((m) => (m.id === id ? { ...m, toolResults: [...(m.toolResults ?? []), ...hasilAlat] } : m)),
          }));
        }
        toolMsgId = '';
        toolCalls = [];
      }
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError') {
        const offline = typeof navigator !== 'undefined' && navigator.onLine === false && !isStrictOffline();
        // Koneksi putus tepat saat mengirim: antrekan permintaan agar berjalan otomatis nanti.
        if (offline && !acc) await queueOffline(history);
        else setError(e instanceof Error ? e.message : 'Koneksi ke AI terputus.');
      }
    } finally {
      setBusy(false);
    }
  }, [requestBody, onQuota, onProvider, conv.id, mutate, mode, queueOffline, settings]);

  const privacy = useMemo(
    () => mergePrivacyFindings(scanPrivacy([draft, ...files.map((f) => f.text ?? '')].join('\n')), serverPrivacy),
    [draft, files, serverPrivacy],
  );
  const privacyText = useMemo(() => [draft, ...files.map((f) => f.text ?? '')].join('\n'), [draft, files]);
  // Sinkronkan daftar jenis yang diblokir dengan temuan terbaru (default: semua temuan).
  useEffect(() => {
    setBlockedKinds((prev) => {
      const kinds = privacy.map((f) => f.kind);
      const kept = prev.filter((k) => kinds.includes(k));
      const added = kinds.filter((k) => !prev.includes(k));
      return [...kept, ...added];
    });
  }, [privacy]);
  const kirimDiblokir = privacyBlockSend && privacy.some((f) => blockedKinds.includes(f.kind));
  const privacyScore = privacyRiskScore(privacy);
  const privacySig = privacy.map((f) => f.kind).join(',');
  const lastPrivacySig = useRef('');
  useEffect(() => {
    if (privacySig && privacySig !== lastPrivacySig.current) {
      recordPrivacyAudit({ action: 'terdeteksi', findings: privacy, context: 'Chat Utama' });
    }
    lastPrivacySig.current = privacySig;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [privacySig]);

  const send = useCallback(async (textOverride?: string) => {
    // Cek langsung dari mode ketat, temuan, dan jenis terpilih agar Enter dan tombol memakai aturan yang sama.
    const terblokir = privacyBlockSend && privacy.some((f) => blockedKinds.includes(f.kind));
    if (terblokir) {
      recordPrivacyAudit({
        action: 'diblokir',
        findings: privacy,
        context: 'Chat Utama',
        note: 'Mode ketat: jenis terpilih terdeteksi',
      });
      return;
    }
    const text = (textOverride ?? draft).trim();
    if (busy) return;
    if (isStrictOffline()) {
      setError(STRICT_OFFLINE_MESSAGE);
      return;
    }
    const hasilLampiran = toChatAttachments(files);
    setLampiranWarning(hasilLampiran.errors.join('\n'));
    if (!text && !hasilLampiran.attachments.length) {
      if (hasilLampiran.errors.length) setError(hasilLampiran.errors.join('\n'));
      return;
    }
    if (privacy.length) {
      recordPrivacyAudit({ action: 'dikirim', findings: privacy, context: 'Chat Utama' });
    }
    const user: UIMessage = {
      id: uid(),
      role: 'user',
      content: text || 'Baca dan jawab lampiran berikut.',
      mode,
      ts: Date.now(),
      attachments: hasilLampiran.attachments,
    };
    const history = [...conv.messages, user];
    mutate(conv.id, (c) => ({ ...c, messages: history, title: c.messages.length ? c.title : titleFrom(user.content) }));
    void publishArtifact({ from: 'chat', to: 'chat', type: 'chat', kind: 'chat', data: { role: 'user', content: user.content, conversationId: conv.id }, attachments: hasilLampiran.attachments }).catch(() => {});
    setDraft('');
    setAttachments([]);
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      await queueOffline(history);
      return;
    }
    await run(history);
  }, [privacyBlockSend, blockedKinds, privacy, draft, busy, files, conv.id, conv.messages, mode, mutate, setAttachments, queueOffline, run]);

  const stop = () => {
    abortRef.current?.abort();
    const note = stream ? `${stream}\n\n_(dihentikan pengguna)_` : '_(dihentikan sebelum jawaban dimulai — tekan ikon Bangkitkan Ulang di bawah untuk mencoba lagi)_';
    mutate(conv.id, (c) => ({ ...c, messages: [...c.messages, { id: uid(), role: 'assistant', content: note, mode, ts: Date.now() }] }));
    setStream('');
    setBusy(false);
  };

  /** Buang jawaban terakhir, lalu minta ulang dari pesan pengguna yang sama — lampiran aslinya ikut terbawa. */
  const regenerate = () => {
    if (busy) return;
    const idx = conv.messages.map((m) => m.role).lastIndexOf('user');
    if (idx < 0) return;
    const history = conv.messages.slice(0, idx + 1);
    mutate(conv.id, (c) => ({ ...c, messages: history }));
    void run(history);
  };

  const toggleMic = async () => {
    if (!sttSupported()) {
      setError('Transkripsi suara butuh Chrome/Edge (Web Speech API).');
      return;
    }
    if (listening) {
      recRef.current?.stop();
      return;
    }
    stopSpeak();
    setReadingId('');
    let recognizer: ReturnType<typeof startListening>;
    try {
      recognizer = startListening('id-ID,en-US');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Mikrofon gagal dibuka.');
      return;
    }
    if (!recognizer) {
      setError('Mikrofon tidak tersedia di browser ini.');
      return;
    }
    recRef.current = recognizer;
    setListening(true);
    const tick = setInterval(() => {
      const live = liveTranscript(recognizer);
      if (live) setDraft(live);
    }, 350);
    try {
      const text = await recognizer.done;
      if (text) setDraft(text);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Dikte gagal.');
    } finally {
      clearInterval(tick);
      setListening(false);
      taRef.current?.focus();
    }
  };

  const enhance = async () => {
    if (!draft.trim() || busy) return;
    setBusy(true);
    try {
      const { text } = await enhancePrompt(draft, mode === 'image' ? 'image' : 'chat', settings);
      if (text) setDraft(text);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal memperkaya prompt');
    } finally {
      setBusy(false);
    }
  };

  const readAloud = (m: UIMessage) => {
    if (!ttsSupported()) return;
    if (readingId === m.id) {
      stopSpeak();
      setReadingId('');
      return;
    }
    speak(m.content.replace(/```[\s\S]*?```/g, ' ').replace(/[#*`>_|-]/g, ' '), {
      lang: 'id-ID',
      onStart: () => setReadingId(m.id),
      onEnd: () => setReadingId(''),
    });
  };

  const isEmpty = conv.messages.length === 0 && !stream;

  const chatModes = MODES.filter((m) => m.kind === 'chat');
  const modeUtama = chatModes.filter((m) => MODE_CORE.includes(m.id));
  const modeAhli = chatModes.filter((m) => !MODE_CORE.includes(m.id));
  // Mode ahli yang sedang dipakai ditahan sebagai chip sendiri supaya pengguna tidak buta mode.
  const modeSematan = modeAhli.find((m) => m.id === mode);

  // Router nol-kuota: sarankan mode (atau tab lain) selama pengguna belum mengirim.
  const primary = (draft.trim().length > 15 ? routePrompt(draft) : null)?.primary;
  const routeMode = primary && primary.kind === 'mode' && primary.confidence >= 0.6 ? primary.mode : undefined;
  const suggestedMode =
    routeMode && routeMode !== mode && MODES.some((m) => m.id === routeMode && m.kind === 'chat') ? routeMode : undefined;
  const tabTarget = primary && primary.kind === 'tab' && primary.confidence >= 0.6 ? primary : undefined;
  const suggestedTab =
    tabTarget && tabTarget.tab !== 'chat'
      ? { tab: tabTarget.tab, label: TAB_LABEL[tabTarget.tab], pct: Math.round(tabTarget.confidence * 100), reason: tabTarget.reason }
      : undefined;

  return (
    <section className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-white/5 px-4 py-2.5">
        {modeSematan && (
          <button
            key={modeSematan.id}
            title={`${modeSematan.hint} — klik untuk kembali ke Mode Umum`}
            onClick={() => mutate(conv.id, (c) => ({ ...c, mode: 'chat' as ModeId }))}
            className="whitespace-nowrap rounded-full bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white shadow-lg shadow-indigo-900/40"
          >
            {modeSematan.label}
          </button>
        )}
        {modeUtama.map((m) => (
          <button
            key={m.id}
            title={m.hint}
            onClick={() => mutate(conv.id, (c) => ({ ...c, mode: m.id as ModeId }))}
            className={`whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium transition ${
              mode === m.id ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-900/40' : 'bg-white/5 text-zinc-400 hover:bg-white/10'
            }`}
          >
            {m.label}
          </button>
        ))}
        {modeAhli.length > 0 && (
          <div className="relative">
            <button
              onClick={() => setBukaAhli((v) => !v)}
              className={`flex items-center gap-1 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium transition ${
                modeSematan || bukaAhli ? 'bg-indigo-600/40 text-white' : 'bg-white/5 text-zinc-400 hover:bg-white/10'
              }`}
            >
              Ahli lain ({modeAhli.length}) <ChevronDown className="h-3 w-3" />
            </button>
            {bukaAhli && (
              <>
                <button className="fixed inset-0 z-20 cursor-default" aria-label="Tutup daftar mode" onClick={() => setBukaAhli(false)} />
                <div className="absolute left-0 z-30 mt-1.5 max-h-72 w-64 overflow-y-auto rounded-xl border border-white/10 bg-[#0F141E] p-1.5 shadow-2xl shadow-black/60">
                  {modeAhli.map((m) => (
                    <button
                      key={m.id}
                      onClick={() => {
                        mutate(conv.id, (c) => ({ ...c, mode: m.id as ModeId }));
                        setBukaAhli(false);
                      }}
                      className={`block w-full rounded-lg px-2.5 py-2 text-left hover:bg-white/5 ${mode === m.id ? 'bg-indigo-600/25' : ''}`}
                    >
                      <span className="block text-xs font-medium text-slate-200">{m.label}</span>
                      <span className="block text-[10px] leading-snug text-zinc-500">{m.hint}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
        <div className="ml-auto flex items-center gap-1.5">
          {employeeName && onSwitchTab && (
            <button
              onClick={() => onSwitchTab('karyawan')}
              className="btn !py-1.5 text-xs bg-cyan-600/80 text-white hover:bg-cyan-500"
              title="Karyawan AI aktif — aturan dan memorinya dipakai di chat ini"
            >
              <Briefcase className="h-3.5 w-3.5" /> {employeeName}
            </button>
          )}

          <button
            onClick={() => setShowAgents((s) => !s)}
            className="btn btn-ghost !py-1.5 text-xs"
            title="Pekerjaan siap pakai"
          >
            <Bot className="h-3.5 w-3.5" /> Preset
          </button>
          <button
            onClick={() => setUseSearch((v) => !v)}
            className={`btn !py-1.5 text-xs ${useSearch ? 'bg-emerald-600 text-white' : 'btn-ghost'}`}
            title="Sertakan hasil pencarian web real-time"
          >
            <Link2 className="h-3.5 w-3.5" /> Web {useSearch ? 'on' : 'off'}
          </button>
        </div>
      </div>

      {showAgents && (
        <div className="flex gap-2 overflow-x-auto border-b border-white/5 bg-black/20 px-4 py-2.5">
          {AGENTS.map((a) => (
            <button
              key={a.name}
              onClick={() => {
                setDraft(a.prompt);
                setShowAgents(false);
                taRef.current?.focus();
              }}
              className="whitespace-nowrap rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-zinc-300 hover:border-indigo-500/60 hover:bg-indigo-500/10"
            >
              {a.name}
            </button>
          ))}
        </div>
      )}

      <div ref={scroller} className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-5">
        {isEmpty && (
          <div className="mx-auto mt-8 max-w-2xl text-center">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-cyan-400 text-2xl font-black text-white">
              S
            </div>
            <h2 className="text-xl font-bold text-white">SuperAI Studio</h2>
            <p className="mt-2 text-sm leading-relaxed text-zinc-400">
              Halo! Mau mulai dari mana? Tulis saja dengan bahasa sehari-hari — atau pilih salah satu contoh di bawah. Semua fitur di sini
              gratis tanpa API key.
            </p>
            <div className="mt-5 grid gap-2 text-left sm:grid-cols-2">
              {[
                'Buatkan landing page HTML+Tailwind untuk kedai kopi, lengkap dan siap dijalankan',
                'Riset: tren AI 2026 untuk UMKM Indonesia beserta sumbernya',
                'Debug error ini dan jelaskan akar masalahnya: [tempel kode]',
                'Buat rencana kerja 30 hari menaikkan layanan dinas dan hasilkan dokumennya',
              ].map((s) => (
                <button
                  key={s}
                  onClick={() => send(s)}
                  className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs text-zinc-300 transition hover:border-indigo-500/50 hover:bg-indigo-500/10"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {conv.messages.map((m, i) => (
          <div key={m.id} className={`rise flex gap-3 ${m.role === 'user' ? 'justify-end' : ''}`}>
            {m.role === 'assistant' && (
              <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500/80 to-cyan-400/80">
                <Sparkles className="h-4 w-4 text-white" />
              </div>
            )}
            <div className={`max-w-[85%] ${m.role === 'user' ? 'order-1' : ''}`}>
              <div
                className={`rounded-2xl px-4 py-3 ${
                  m.role === 'user'
                    ? 'border border-indigo-500/30 bg-indigo-600/20 text-zinc-100'
                    : 'glass text-zinc-100'
                }`}
              >
                {m.attachments?.length ? (
                  <div className="mb-2 flex flex-wrap gap-2">
                    {m.attachments.map((a, i) =>
                      typeof a?.dataUrl === 'string' && a.dataUrl.startsWith('data:image/') ? (
                        <img key={i} src={a.dataUrl} alt={a.name} className="max-h-32 rounded-lg border border-white/10" />
                      ) : (
                        <span key={i} className="chip">
                          <FileText className="mr-1 inline h-3 w-3" />
                          {a.name}
                        </span>
                      ),
                    )}
                  </div>
                ) : null}
                <Markdown text={m.content} />
                <ChatToolCards
                  results={m.toolResults}
                  onOpenAppStudio={openAppStudio}
                  publishSettings={onSwitchTab ? { netlifyToken: settings.netlifyToken, onQuota } : null}
                />
                {m.panel?.length ? <PanelBlock shots={m.panel} /> : null}
                {m.sources?.length ? (
                  <details className="mt-3 rounded-xl border border-white/10 bg-black/20 p-2">
                    <summary className="cursor-pointer text-xs text-emerald-300">
                      <Quote className="mr-1 inline h-3 w-3" />
                      {m.sources.length} sumber web
                    </summary>
                    <ol className="mt-2 space-y-1.5 pl-4 text-xs">
                      {m.sources.map((s, i) => (
                        <li key={s.url + i} className="list-decimal">
                          <a className="text-sky-300 underline decoration-sky-500/40" href={s.url} target="_blank" rel="noreferrer">
                            {s.title}
                          </a>
                          <div className="text-zinc-500">{host(s.url)}</div>
                        </li>
                      ))}
                    </ol>
                  </details>
                ) : null}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2 px-1 text-[11px] text-zinc-500">
                <span>{new Date(m.ts).toLocaleTimeString('id-ID')}</span>
                {m.provider && <span className="chip !text-[10px]">{m.provider}</span>}
                {m.role === 'assistant' && (
                  <>
                    <button
                      onClick={() =>
                        navigator.clipboard
                          ?.writeText(m.content)
                          .catch(() => setError('Browser menolak akses papan klip — salin manual dari teks jawaban.'))
                      }
                      className="hover:text-zinc-300"
                      title="Salin jawaban"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    {ttsSupported() && (
                      <button onClick={() => readAloud(m)} className="hover:text-zinc-300" title="Bacakan dengan suara">
                        {readingId === m.id ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                      </button>
                    )}
                    {i === conv.messages.length - 1 && (
                      <button onClick={regenerate} className="hover:text-zinc-300" title="Buat ulang jawaban terakhir">
                        <RefreshCw className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        ))}

        {stream && (
          <div className="flex gap-3">
            <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500/80 to-cyan-400/80">
              <Sparkles className="h-4 w-4 text-white" />
            </div>
            <div className="glass max-w-[85%] rounded-2xl px-4 py-3">
              <Markdown text={stream} />
              <span className="dot-stream mt-1 flex gap-1 text-indigo-300">
                <span>●</span>
                <span>●</span>
                <span>●</span>
              </span>
            </div>
          </div>
        )}

        {busy && panel.length > 0 && !stream && <PanelBlock shots={panel} live />}

        {busy && skipped.length > 0 && (
          <div className="mt-2 rounded-xl border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-[11px] text-amber-200">
            {skipped.map((item) => (
              <p key={item.providerId}>{item.provider} dilewati sementara · coba lagi ±{Math.ceil(item.retryAfterMs / 1000)} detik.</p>
            ))}
          </div>
        )}

        {busy && !stream && (
          <div className="flex items-center gap-2 text-sm text-zinc-400">
            <Loader2 className="h-4 w-4 animate-spin" /> {note || 'Menghubungi model…'}
          </div>
        )}

        {busy && stream && note && (
          <div className="flex items-center gap-2 text-xs text-zinc-500">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> {note}
          </div>
        )}

        {lampiranWarning && (
          <p className="mb-2 whitespace-pre-line rounded-xl border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-xs text-amber-200">
            Sebagian lampiran dilewati: {lampiranWarning}
          </p>
        )}

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200">
            <X className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <div className="whitespace-pre-line">{error}</div>
              <div className="mt-1 text-xs text-amber-200/70">
                Tip: batas gratis Pollinations kira-kira 1 permintaan per 45 detik per IP. Nyalakan Ollama/LM Studio lokal atau isi
                kunci OpenRouter/Groq/Gemini gratis di Pengaturan untuk melepas batas itu dan membuka lebih banyak model.
              </div>
            </div>
          </div>
        )}
      </div>

      {privacy.length > 0 && (
        <div className="px-4 pb-2">
          <PrivacyNotice
            findings={privacy}
            text={privacyText}
            blockSend={privacyBlockSend}
            onBlockSendChange={setPrivacyBlockSend}
            blockedKinds={blockedKinds}
            onBlockedKindsChange={setBlockedKinds}
          />
        </div>
      )}

      <PrivacyAuditLog className="mx-4 mb-2" />

      {queuedCount > 0 && (
        <div className="px-4 pb-2">
          <p
            role="status"
            data-testid="offline-queue-notice"
            className="flex items-start gap-2 rounded-xl border border-sky-500/25 bg-sky-500/10 px-3 py-2 text-[11px] leading-relaxed text-sky-200"
          >
            <WifiOff className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              Antrean offline: {queuedCount} permintaan menunggu dikirim. Permintaan berjalan otomatis setelah koneksi kembali.
            </span>
          </p>
        </div>
      )}

      {files.length > 0 && (
        <div className="flex flex-wrap gap-2 px-4 pb-2">
          {files.map((f, i) => (
            <div key={`${f.path}-${f.file.size}-${f.file.lastModified}-${i}`} className="relative rounded-xl border border-white/10 bg-white/5 p-1 pr-7 text-xs">
              {f.dataUrl ? (
                <img src={f.dataUrl} alt={f.path || f.file.name} className="h-12 w-12 rounded-lg object-cover" />
              ) : (
                <span className="flex h-12 items-center gap-2 px-2 text-zinc-300">
                  <FileText className="h-4 w-4" /> {(f.path || f.file.name).slice(0, 22)}
                  {!f.text && <em className="text-amber-300">(teks tak terbaca)</em>}
                </span>
              )}
              <button
                onClick={() => setAttachments((prev) => prev.filter((_, j) => j !== i))}
                className="absolute right-1 top-1 rounded-md bg-black/60 p-0.5 text-zinc-300 hover:text-white"
              >
                <Minimize2 className="h-3 w-3 rotate-45" />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="border-t border-white/5 bg-black/30 px-4 py-3">
        <div className="flex items-end gap-2">
          <input
            ref={fileInput}
            type="file"
            multiple
            className="hidden"
            aria-label="Pilih berkas lampiran"
            onChange={(e) => {
              void addFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <button onClick={() => fileInput.current?.click()} className="btn btn-ghost !px-2.5" title="Lampirkan gambar, PDF, dokumen Office, atau berkas teks">
            <ImagePlus className="h-4 w-4" />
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
            aria-label="Pilih folder lampiran"
            onChange={(e) => {
              void addFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <button onClick={() => folderInput.current?.click()} className="btn btn-ghost !px-2.5" title="Lampirkan seluruh isi folder">
            <FolderOpen className="h-4 w-4" />
          </button>
          <button
            onClick={toggleMic}
            className={`btn !px-2.5 ${listening ? 'bg-rose-600 text-white' : 'btn-ghost'}`}
            title={sttSupported() ? 'Dikte suara (gratis, di browser)' : 'Tidak didukung browser ini'}
          >
            {listening ? <span className="flex items-center gap-1 text-xs">Mendengar…</span> : <Mic className="h-4 w-4" />}
          </button>
          <button onClick={enhance} className="btn btn-ghost !px-2.5" title="Perkaya prompt dengan AI">
            <Wand2 className="h-4 w-4" />
          </button>
          <textarea
            ref={taRef}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            rows={1}
            placeholder={listening ? 'Bicara saja… teks muncul di sini' : 'Tanya apa pun. Enter kirim, Shift+Enter baris baru.'}
            className="input max-h-[220px] min-h-[44px] flex-1 resize-none py-3"
          />
          {busy ? (
            <button onClick={stop} className="btn bg-rose-600 font-medium text-white" title="Hentikan">
              <CircleStop className="h-4 w-4" />
            </button>
          ) : (
            <button onClick={() => send()} disabled={!draft.trim() || kirimDiblokir} className="btn btn-primary disabled:cursor-not-allowed disabled:opacity-40">
              <Send className="h-4 w-4" />
              <span className="hidden sm:inline">Kirim</span>
            </button>
          )}
        </div>
        <div className="mt-1.5 flex items-center gap-3 px-1 text-[11px] text-zinc-500">
          <span className="flex items-center gap-1">
            <AtSign className="h-3 w-3" /> mode: {MODES.find((m) => m.id === mode)?.label}
          </span>
          {privacy.length > 0 && (
            <span
              data-testid="chat-privacy-risk-score"
              className={`font-medium ${privacyScore >= 60 ? 'text-rose-300' : privacyScore >= 30 ? 'text-amber-300' : 'text-emerald-300'}`}
            >
              Skor risiko privasi: {privacyScore}/100
            </span>
          )}
          {suggestedMode && (
            <button
              onClick={() => mutate(conv.id, (c) => ({ ...c, mode: suggestedMode }))}
              className="flex items-center gap-1 rounded-full border border-indigo-500/40 bg-indigo-500/10 px-2 py-0.5 text-indigo-300 hover:bg-indigo-500/20"
              title="Kata kunci dalam permintaan cocok dengan mode ini"
            >
              <Sparkles className="h-3 w-3" /> sarankan {MODES.find((m) => m.id === suggestedMode)?.label}
            </button>
          )}
          {suggestedTab && onSwitchTab && (
            <button
              onClick={() => onSwitchTab(suggestedTab.tab)}
              className="flex items-center gap-1 rounded-full border border-cyan-500/40 bg-cyan-500/10 px-2 py-0.5 text-cyan-300 hover:bg-cyan-500/20"
              title={suggestedTab.reason}
            >
              <ArrowRight className="h-3 w-3" /> buka {suggestedTab.label} · {suggestedTab.pct}%
            </button>
          )}
          {meta.provider && (
            <span className="flex items-center gap-1">
              <Check className="h-3 w-3 text-emerald-400" /> {meta.provider}
            </span>
          )}
        </div>
      </div>
    </section>
  );
}

/** Isi panel Super Mode: jawaban tiap model yang sudah selesai, bisa dibuka satu-satu. */
function PanelBlock({ shots, live }: { shots: PanelShot[]; live?: boolean }) {
  const jadi = shots.filter((s) => s.status === 'jadi').length;
  return (
    <details className="mt-3 rounded-xl border border-white/10 bg-black/20 p-2" open={Boolean(live) && jadi < shots.length}>
      <summary className="cursor-pointer text-xs text-indigo-300">
        <Bot className="mr-1 inline h-3 w-3" />
        Panel ahli: {jadi}/{shots.length} jawaban {live ? 'sedang berjalan…' : 'selesai'}
      </summary>
      <ul className="mt-2 space-y-2">
        {shots.map((s) => (
          <li key={s.index} className="rounded-lg border border-white/5 bg-white/[0.03] p-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-zinc-300">{s.label}</span>
              <span className={s.status === 'jadi' ? 'text-emerald-400' : 'text-amber-400'}>{s.status}</span>
            </div>
            {s.status === 'jadi' ? (
              <div className="mt-1 max-h-40 overflow-y-auto whitespace-pre-wrap text-zinc-400">{s.text}</div>
            ) : (
              <div className="mt-1 text-zinc-500">{s.text || 'Tidak menjawab.'}</div>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}
