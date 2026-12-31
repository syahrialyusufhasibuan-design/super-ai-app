'use client';

/**
 * Satu Studio — satu pintu untuk semua permintaan SuperAI Studio.
 *
 * Tulis permintaan dalam bahasa biasa. Studio ini mengerjakan tugas teks, kode, dan dokumen
 * langsung lewat AI (termasuk aplikasi HTML dengan pratinjau), lalu menawarkan satu klik ke
 * studio khusus untuk tugas yang butuh alat lain (gambar, video, audio, berkas, database, game).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  Loader2,
  RotateCcw,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import type { Tab } from './Sidebar';
import { routePrompt, TAB_LABEL, type WorkspaceTab } from '@/lib/router';
import { quickText } from '@/lib/providers';
import { usePromptSeed } from '@/lib/hooks';
import {
  clearStudioResult,
  loadStudioInputs,
  loadStudioResult,
  saveStudioInputs,
  saveStudioResult,
} from '@/lib/studio-save';
import { downloadReport, safeFileName } from '@/lib/file-io';
import { useStudioUndo } from '@/lib/studio-undo';
import type { PromptSeed, Settings } from '@/lib/types';
import Markdown from './Markdown';
import PrivacyNotice from './PrivacyNotice';
import PrivacyAuditLog from './PrivacyAuditLog';
import { recordPrivacyAudit } from '@/lib/privacy-audit';
import { privacyRiskScore, scanPrivacy, type PrivacyKind } from '@/lib/privacy-guard';

interface Props {
  settings: Settings;
  seed?: PromptSeed | null;
  onSeedApplied?: () => void;
  onOpenStudio: (tab: Tab, text: string) => void;
}

const STORE = 'satu';

const SYSTEM = [
  'Kamu adalah mesin utama SuperAI Studio, ruang kerja AI serba bisa di perangkat pengguna.',
  'Kerjakan permintaan pengguna secara langsung dan lengkap dalam Bahasa Indonesia yang jelas dan praktis.',
  'Jika pengguna meminta aplikasi, situs, atau alat: tulis SATU berkas HTML lengkap dan mandiri (CSS dan JavaScript di dalam berkas yang sama) di dalam satu blok kode ```html.',
  'Jika diminta naskah, rencana, analisis, ringkasan, surat, atau teks lain: tulis hasil akhirnya langsung tanpa basa-basi.',
  'Jangan mengaku sudah membuat gambar, audio, atau video. Untuk itu, tulis prompt atau brief siap pakai, lalu sarankan studio khusus.',
  'Jangan mengarang data yang tidak ada; tandai dengan jelas bila ada yang perlu dicek pengguna.',
].join(' ');

const CONTOH: { label: string; text: string }[] = [
  {
    label: 'Aplikasi kasir',
    text: 'Buatkan aplikasi kasir warung sederhana berupa satu berkas HTML lengkap dengan pratinjau: daftar barang, keranjang, total, dan tombol cetak struk.',
  },
  {
    label: 'Caption promosi',
    text: 'Tulis 5 caption promosi Instagram untuk kopi susu gula aren, masing-masing dengan CTA dan hashtag.',
  },
  {
    label: 'Rencana konten',
    text: 'Buat rencana konten TikTok 7 hari untuk kedai kopi lokal, lengkap dengan ide video, hook, dan jam posting.',
  },
  {
    label: 'Poster promo',
    text: 'Buat poster promosi kopi susu gula aren dengan nuansa hangat dan teks besar yang mudah dibaca.',
  },
];

/** Tab yang tidak cocok dijadikan tujuan lempar: tab generik/navigasi, bukan studio khusus. */
const BUKAN_TUJUAN = new Set<string>([
  'home', 'satu', 'globalsearch', 'catalog', 'manager', 'aistudio', 'karyawan', 'chat', 'chatai',
  'artifacts', 'health', 'settings', 'admin',
]);

/** Studio yang butuh alat khusus (gambar, video, audio, berkas): permintaan dibuka di sana. */
const BUTUH_STUDIO = new Set<string>([
  'image', 'photo', 'video', 'film', 'dramina', 'animation', 'animation3d', 'animation4d',
  'game', 'game2d', 'game4d', 'promptvideo', 'music', 'voice', 'files', 'fileeditor', 'pdf',
  'database', 'jpgstudio', 'audiostudio', 'archivestudio', 'accessstudio', 'excelstudio',
  'pptstudio', 'wordstudio', 'slide', 'doc',
]);

interface HasilArtefak {
  code: string;
  name: string;
}

/** Ambil blok HTML terpanjang dari jawaban AI agar bisa dipratinjau dan diunduh sebagai berkas nyata. */
function artefakHtml(out: string): HasilArtefak | null {
  const re = /```([A-Za-z0-9_+-]*)[ \t]*\r?\n([\s\S]*?)```/g;
  let m: RegExpExecArray | null;
  let best = '';
  while ((m = re.exec(out))) {
    const lang = (m[1] || '').toLowerCase();
    const code = m[2].trim();
    const html = lang === 'html' || lang === 'htm' || /^<!doctype\s+html/i.test(code) || /^<html[\s>]/i.test(code);
    if (html && code.length > best.length) best = code;
  }
  if (!best) {
    const start = out.search(/<!doctype\s+html|<html[\s>]/i);
    if (start >= 0) {
      const end = out.toLowerCase().lastIndexOf('</html>');
      const code = (end > start ? out.slice(start, end + 7) : out.slice(start)).trim();
      if (code.length >= 40) best = code;
    }
  }
  return best ? { code: best, name: 'index.html' } : null;
}

function cuplikanHasil(data: string): string {
  try {
    const parsed = JSON.parse(data) as unknown;
    if (typeof parsed === 'string') return parsed;
  } catch {
    /* bukan JSON */
  }
  return data;
}

export default function UniversalStudio({ settings, seed, onSeedApplied, onOpenStudio }: Props) {
  const [brief, setBrief] = useState(() => loadStudioInputs(STORE).brief ?? '');
  const [out, setOut] = useState(() => cuplikanHasil(loadStudioResult(STORE) ?? ''));
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const [notice, setNotice] = useState('');
  const [preview, setPreview] = useState(false);
  const [privacyBlockSend, setPrivacyBlockSend] = useState(false);
  const [blockedKinds, setBlockedKinds] = useState<PrivacyKind[]>([]);
  const [copied, setCopied] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const { pushUndo } = useStudioUndo();

  usePromptSeed(seed, (text) => {
    setBrief(text);
    setErr('');
    setNotice('Permintaan sudah diisi. Tekan Kerjakan untuk mulai.');
    setTimeout(() => inputRef.current?.focus(), 0);
  }, onSeedApplied);

  useEffect(() => {
    saveStudioInputs(STORE, { brief });
  }, [brief]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const rute = useMemo(() => {
    const t = brief.trim();
    return t.length >= 8 ? routePrompt(t) : null;
  }, [brief]);

  const tujuan = useMemo(() => {
    if (!rute) return [];
    const seen = new Set<string>();
    const outList: { tab: WorkspaceTab; label: string }[] = [];
    for (const c of [rute.primary, ...rute.alternatives]) {
      if (c.kind !== 'tab' || c.confidence < 0.5) continue;
      if (BUKAN_TUJUAN.has(c.tab) || seen.has(c.tab)) continue;
      seen.add(c.tab);
      outList.push({ tab: c.tab, label: TAB_LABEL[c.tab] ?? c.tab });
      if (outList.length >= 3) break;
    }
    return outList;
  }, [rute]);

  const autoTarget = tujuan.find((t) => BUTUH_STUDIO.has(t.tab)) ?? null;
  const artefak = useMemo(() => (out ? artefakHtml(out) : null), [out]);
  const privacy = useMemo(() => scanPrivacy(brief), [brief]);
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
      recordPrivacyAudit({ action: 'terdeteksi', findings: privacy, context: 'Satu Studio' });
    }
    lastPrivacySig.current = privacySig;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [privacySig]);

  const bukaStudio = (tab: Tab) => {
    const text = brief.trim();
    if (!text) {
      setErr('Tulis permintaan dulu.');
      return;
    }
    if (privacy.length) {
      recordPrivacyAudit({ action: 'dikirim', findings: privacy, context: 'Satu Studio', note: 'Diteruskan ke studio lain' });
    }
    setErr('');
    onOpenStudio(tab, text);
  };

  const runText = async () => {
    const text = brief.trim();
    if (!text || loading) return;
    if (kirimDiblokir) {
      setErr('Pengiriman diblokir karena data sensitif terdeteksi.');
      recordPrivacyAudit({
        action: 'diblokir',
        findings: privacy,
        context: 'Satu Studio',
        note: 'Mode ketat: jenis terpilih terdeteksi',
      });
      return;
    }
    if (privacy.length) {
      recordPrivacyAudit({ action: 'dikirim', findings: privacy, context: 'Satu Studio' });
    }
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setLoading(true);
    setErr('');
    setNotice('');
    setPreview(false);
    try {
      const res = await quickText(text, settings, SYSTEM, ctrl.signal);
      setOut(res);
      saveStudioResult(STORE, res);
    } catch (e) {
      setErr(ctrl.signal.aborted ? 'Permintaan AI dibatalkan.' : e instanceof Error ? e.message : 'Gagal mengerjakan permintaan.');
    } finally {
      if (abortRef.current === ctrl) abortRef.current = null;
      setLoading(false);
    }
  };

  const batal = () => abortRef.current?.abort();

  const salin = async () => {
    if (!out) return;
    try {
      await navigator.clipboard.writeText(out);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = out;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };

  const unduh = (ext: 'md' | 'txt' | 'html') => {
    if (!out) return;
    const base = safeFileName(brief || 'satu-studio', 'satu');
    const data = ext === 'html' && artefak ? artefak.code : out;
    const mime = ext === 'md' ? 'text/markdown;charset=utf-8' : ext === 'html' ? 'text/html;charset=utf-8' : 'text/plain;charset=utf-8';
    downloadReport(`${base}.${ext}`, data, mime, (msg) => {
      if (!msg) return;
      if (msg.kind === 'ok') setNotice(msg.text || 'Berkas diunduh.');
      else setErr(msg.text);
    }, 'Berkas berhasil diunduh.');
  };

  const hapus = () => {
    const prevOut = out;
    const prevBrief = brief;
    setOut('');
    setBrief('');
    setPreview(false);
    setErr('');
    setNotice('');
    clearStudioResult(STORE);
    pushUndo('Hasil Satu Studio dihapus', () => {
      setOut(prevOut);
      setBrief(prevBrief);
      setErr('');
      if (prevOut) saveStudioResult(STORE, prevOut);
    });
  };

  const utama = () => {
    if (kirimDiblokir) {
      setErr('Pengiriman diblokir karena data sensitif terdeteksi.');
      recordPrivacyAudit({
        action: 'diblokir',
        findings: privacy,
        context: 'Satu Studio',
        note: 'Mode ketat: jenis terpilih terdeteksi',
      });
      return;
    }
    if (loading) {
      batal();
      return;
    }
    if (autoTarget) bukaStudio(autoTarget.tab);
    else void runText();
  };

  return (
    <section className="h-full min-h-0 overflow-y-auto bg-[#090B10]" data-testid="satu-studio">
      <div className="mx-auto max-w-4xl space-y-4 p-4 sm:p-6">
        <header className="rounded-2xl border border-white/5 bg-gradient-to-br from-[#0F141E] to-[#0B0E17] p-5">
          <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-white">
            <Sparkles className="h-5 w-5 text-cyan-300" /> Satu Studio
          </h1>
          <p className="mt-2 max-w-2xl text-[13px] leading-relaxed text-zinc-400">
            Satu tempat untuk semua pekerjaan: tulis permintaan apa saja dengan bahasa biasa. Teks, kode,
            aplikasi, dan dokumen dikerjakan langsung di sini. Untuk gambar, video, musik, berkas, atau
            database, Satu Studio membuka studio yang tepat dengan permintaan Anda sudah terisi.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {CONTOH.map((c) => (
              <button
                key={c.label}
                type="button"
                onClick={() => {
                  setBrief(c.text);
                  setErr('');
                  setNotice('');
                  inputRef.current?.focus();
                }}
                className="rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-[11px] text-zinc-300 hover:bg-white/10"
              >
                {c.label}
              </button>
            ))}
          </div>
        </header>

        <div className="rounded-2xl border border-white/5 bg-[#0F141E] p-4">
          <label htmlFor="satu-input" className="text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-500">
            Apa yang ingin Anda buat?
          </label>
          <textarea
            id="satu-input"
            ref={inputRef}
            data-testid="satu-input"
            value={brief}
            onChange={(e) => setBrief(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                utama();
              }
            }}
            rows={5}
            placeholder="Contoh: buatkan aplikasi absensi warga, tulis caption promosi, atau buat poster kopi…"
            className="input mt-2 w-full resize-y text-sm leading-relaxed"
          />

          <PrivacyNotice
            findings={privacy}
            testId="satu-privacy-warning"
            className="mt-3"
            text={brief}
            blockSend={privacyBlockSend}
            onBlockSendChange={setPrivacyBlockSend}
            blockedKinds={blockedKinds}
            onBlockedKindsChange={setBlockedKinds}
          />

          <PrivacyAuditLog className="mt-3" />

          {tujuan.length > 0 && (
            <div data-testid="satu-handoff" className="mt-3 rounded-xl border border-cyan-500/20 bg-cyan-500/5 p-3">
              <p className="text-[11px] text-cyan-200/90">
                {autoTarget
                  ? `Permintaan ini paling cocok dikerjakan di ${autoTarget.label}.`
                  : 'Studio khusus yang juga cocok untuk permintaan ini:'}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {tujuan.map((t) => (
                  <button
                    key={t.tab}
                    type="button"
                    onClick={() => bukaStudio(t.tab)}
                    className="inline-flex items-center gap-1 rounded-lg border border-cyan-400/30 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-medium text-cyan-100 hover:bg-cyan-500/20"
                  >
                    Buka {t.label} <ArrowRight className="h-3 w-3" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {privacy.length > 0 && (
            <p
              data-testid="satu-privacy-risk-score"
              className={`mt-3 text-[11px] font-medium ${privacyScore >= 60 ? 'text-rose-300' : privacyScore >= 30 ? 'text-amber-300' : 'text-emerald-300'}`}
            >
              Skor risiko privasi: {privacyScore}/100
            </p>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="satu-run"
              onClick={utama}
              disabled={loading || !brief.trim() || kirimDiblokir}
              className="btn btn-primary inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {loading ? <Square className="h-4 w-4" /> : autoTarget ? <ArrowRight className="h-4 w-4" /> : <Sparkles className="h-4 w-4" />}
              {loading ? 'Batalkan' : autoTarget ? `Buka ${autoTarget.label}` : 'Kerjakan di sini'}
            </button>
            {autoTarget && !loading && (
              <button
                type="button"
                data-testid="satu-run-text"
                onClick={() => void runText()}
                disabled={!brief.trim()}
                className="btn btn-ghost inline-flex items-center gap-1.5 text-xs disabled:opacity-50"
              >
                Kerjakan sebagai teks di sini
              </button>
            )}
            {!loading && out && (
              <button
                type="button"
                onClick={hapus}
                className="btn btn-ghost ml-auto inline-flex items-center gap-1.5 text-xs text-rose-200/80 hover:text-rose-100"
              >
                <Trash2 className="h-3.5 w-3.5" /> Hapus hasil
              </button>
            )}
          </div>

          {loading && (
            <p className="mt-3 flex items-center gap-2 text-[12px] text-cyan-300">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Mengerjakan permintaan…
            </p>
          )}
          {err && (
            <p role="alert" className="mt-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[12px] text-rose-200">
              {err}
            </p>
          )}
          {notice && !err && (
            <p className="mt-3 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-[12px] text-emerald-200">
              {notice}
            </p>
          )}
        </div>

        {out && (
          <div className="rounded-2xl border border-white/5 bg-[#0F141E] p-4" data-testid="satu-output">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-white">Hasil</h2>
              <div className="ml-auto flex flex-wrap items-center gap-1.5">
                <button type="button" onClick={() => void salin()} className="btn btn-ghost !px-2 !py-1 text-[11px]">
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} {copied ? 'Tersalin' : 'Salin'}
                </button>
                <button type="button" onClick={() => unduh('md')} className="btn btn-ghost !px-2 !py-1 text-[11px]">
                  <Download className="h-3.5 w-3.5" /> .md
                </button>
                <button type="button" onClick={() => unduh('txt')} className="btn btn-ghost !px-2 !py-1 text-[11px]">
                  <Download className="h-3.5 w-3.5" /> .txt
                </button>
                {artefak && (
                  <>
                    <button type="button" onClick={() => unduh('html')} className="btn btn-ghost !px-2 !py-1 text-[11px]">
                      <Download className="h-3.5 w-3.5" /> HTML
                    </button>
                    <button
                      type="button"
                      data-testid="satu-preview-toggle"
                      onClick={() => setPreview((v) => !v)}
                      className="btn btn-ghost !px-2 !py-1 text-[11px] text-cyan-200"
                    >
                      {preview ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />} {preview ? 'Sembunyikan' : 'Pratinjau'}
                    </button>
                  </>
                )}
              </div>
            </div>
            {artefak && preview && (
              <iframe
                title="Pratinjau hasil Satu Studio"
                sandbox="allow-scripts allow-forms allow-modals allow-popups allow-downloads"
                srcDoc={artefak.code}
                className="mt-3 h-[420px] w-full rounded-xl border border-white/10 bg-white"
              />
            )}
            <div className="prose-studio mt-3 text-[13px] leading-relaxed text-zinc-200">
              <Markdown text={out} />
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
