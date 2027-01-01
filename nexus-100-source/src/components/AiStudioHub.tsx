'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Bot, Check, Download, Eye, ExternalLink, Loader2, Search, Sparkles, Trash2, Upload } from 'lucide-react';
import { AI_STUDIOS, AI_STUDIO_GROUPS, aiStudio, aiStudioHandoff, type AiStudioDef, type AiStudioHandoff } from '@/lib/ai-studios';
import { quickText } from '@/lib/providers';
import { clearStudioResult, loadStudioInputs, loadStudioResult, saveStudioInputs, saveStudioResult } from '@/lib/studio-save';
import { busSendResult, busGetLatest } from '@/lib/studio-data-bus';
import { parseStudioFile, serializeStudioFile } from '@/lib/studio-file';
import { downloadReport, safeFileName } from '@/lib/file-io';
import type { PromptSeed, Settings } from '@/lib/types';
import { useStudioUndo } from '@/lib/studio-undo';
import SendToServiceBar from './SendToServiceBar';
import PrivacyNotice from './PrivacyNotice';
import { scanPrivacy } from '@/lib/privacy-guard';
import StudioHistoryBar from './StudioHistoryBar';

interface Props {
  settings: Settings;
  seed?: PromptSeed | null;
  onSeedApplied?: () => void;
  onSendToStudio?: (handoff: AiStudioHandoff) => void;
}

const STORE_PREFIX = 'aistudio-';
const storeKey = (id: string) => `${STORE_PREFIX}${id}`;
const ACTIVE_KEY = 'superai.aistudio.active.v1';

/** Ingat studio/agen terakhir yang dipilih agar muat ulang kembali ke sana. */
function muatStudioAktif(): string {
  try {
    const id = localStorage.getItem(ACTIVE_KEY) ?? '';
    if (aiStudio(id)) return id;
  } catch {
    /* abaikan */
  }
  return AI_STUDIOS[0].id;
}

const EXT_BY_LANG: Record<string, string> = {
  html: 'html', htm: 'html', css: 'css', js: 'js', javascript: 'js', jsx: 'jsx', ts: 'ts', typescript: 'ts', tsx: 'tsx',
  py: 'py', python: 'py', json: 'json', bash: 'sh', sh: 'sh', shell: 'sh', sql: 'sql', md: 'md', markdown: 'md', xml: 'xml', csv: 'csv',
};

interface HasilArtefak {
  code: string;
  lang: string;
  name: string;
  html: boolean;
}

/** Ambil blok kode terpanjang dari jawaban AI supaya bisa diunduh sebagai berkas nyata dan dipratinjau bila HTML. */
function artefakDari(out: string): HasilArtefak | null {
  const re = /```([A-Za-z0-9_+-]*)[ \t]*\r?\n([\s\S]*?)```/g;
  let m: RegExpExecArray | null;
  let best: { lang: string; code: string } | null = null;
  while ((m = re.exec(out))) {
    const code = m[2].trim();
    if (!code) continue;
    const lang = (m[1] || '').toLowerCase();
    const looksHtml = /^<!doctype\s+html/i.test(code) || /^<html[\s>]/i.test(code) || lang === 'html' || lang === 'htm';
    const candidate = { lang: looksHtml ? 'html' : lang, code };
    if (!best || candidate.code.length > best.code.length) best = candidate;
  }
  if (!best) {
    const start = out.search(/<!doctype\s+html|<html[\s>]/i);
    if (start >= 0) {
      const end = out.toLowerCase().lastIndexOf('</html>');
      const code = (end > start ? out.slice(start, end + 7) : out.slice(start)).trim();
      if (code.length >= 40) best = { lang: 'html', code };
    }
  }
  if (!best) return null;
  const ext = EXT_BY_LANG[best.lang] || 'txt';
  const html = ext === 'html';
  return { code: best.code + (best.code.endsWith('\n') ? '' : '\n'), lang: best.lang, name: html ? 'index.html' : `berkas.${ext}`, html };
}

/** Ubah jawaban teks menjadi dokumen HTML mandiri agar bisa dibuka dan dicetak. */
function dokumenHtml(title: string, text: string): string {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const body = text
    .split('\n')
    .map((line) => {
      const t = line.trim();
      if (!t) return '';
      if (/^#{1,3}\s+/.test(t)) return `<h${Math.min(3, t.match(/^#+/)![0].length)}>${esc(t.replace(/^#+\s+/, ''))}</h${Math.min(3, t.match(/^#+/)![0].length)}>`;
      if (/^[-*]\s+/.test(t)) return `<li>${esc(t.replace(/^[-*]\s+/, ''))}</li>`;
      return `<p>${esc(t)}</p>`;
    })
    .join('\n');
  return `<!doctype html>\n<html lang="id">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${esc(title)}</title>\n<style>body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:820px;margin:0 auto;padding:32px 22px;line-height:1.65;color:#1e293b;background:#fff}h1,h2,h3{line-height:1.25}p{margin:0 0 12px;white-space:pre-wrap}li{margin:4px 0}@media print{body{padding:0}}</style>\n</head>\n<body>\n<h1>${esc(title)}</h1>\n${body}\n</body>\n</html>`;
}

/** Studio AI & Agen: pilih satu persona studio/agen, tulis brief, lalu AI menjawab dengan gaya persona itu. */
export default function AiStudioHub({ settings, seed, onSeedApplied, onSendToStudio }: Props) {
  const [activeId, setActiveId] = useState(muatStudioAktif);
  const [query, setQuery] = useState('');
  const [brief, setBrief] = useState(() => loadStudioInputs(storeKey(activeId)).brief ?? '');
  const [out, setOut] = useState(() => loadStudioResult(storeKey(activeId)) ?? '');
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const [notice, setNotice] = useState('');
  const [downloadMsg, setDownloadMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [preview, setPreview] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const aiAbort = useRef<AbortController | null>(null);
  const { pushUndo } = useStudioUndo();

  const onDownload = (status: { kind: 'ok' | 'err'; text: string } | null) => {
    if (!status) return;
    if (status.kind === 'ok') setNotice(status.text);
    else {
      setNotice('');
      setErr(status.text);
    }
  };

  const active: AiStudioDef = aiStudio(activeId) ?? AI_STUDIOS[0];
  const artefak = out ? artefakDari(out) : null;
  const handoff = artefak?.html ? aiStudioHandoff(active, brief, artefak) : null;

  const pilih = (id: string) => {
    if (loading) return;
    setActiveId(id);
    setBrief(loadStudioInputs(storeKey(id)).brief ?? '');
    setOut(loadStudioResult(storeKey(id)) ?? '');
    setErr('');
    setNotice('');
    setPreview(false);
  };

  // Simpan brief per studio agar reload mengembalikan isian input.
  useEffect(() => {
    saveStudioInputs(storeKey(activeId), { brief });
  }, [activeId, brief]);

  useEffect(() => {
    try {
      localStorage.setItem(ACTIVE_KEY, activeId);
    } catch {
      /* abaikan */
    }
  }, [activeId]);

  useEffect(() => {
    if (!seed?.text) return;
    const id = seed.moduleId?.startsWith(STORE_PREFIX) ? seed.moduleId.slice(STORE_PREFIX.length) : '';
    if (id && aiStudio(id)) {
      setActiveId(id);
      setOut(loadStudioResult(storeKey(id)) ?? '');
    }
    setBrief(seed.text);
    setErr('');
    setNotice('');
    onSeedApplied?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed?.at]);

  const filtered = useMemo(() => {
    const kata = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!kata.length) return AI_STUDIOS;
    return AI_STUDIOS.filter((s) =>
      kata.every((k) => `${s.name} ${s.tagline} ${s.group} ${s.kind}`.toLowerCase().includes(k)),
    );
  }, [query]);

  const privacy = useMemo(() => scanPrivacy(brief), [brief]);

  const pilihLangsung = (item: AiStudioDef) => {
    if (loading) return;
    setActiveId(item.id);
    setBrief(loadStudioInputs(storeKey(item.id)).brief ?? '');
    setOut(loadStudioResult(storeKey(item.id)) ?? '');
    setErr('');
    setNotice('');
    setPreview(false);
  };

  const run = async () => {
    if (!brief.trim() || loading) return;
    const ctrl = new AbortController();
    aiAbort.current = ctrl;
    setLoading(true);
    setErr('');
    setNotice('');
    setPreview(false);
    try {
      const res = await quickText(brief.trim(), settings, active.system, ctrl.signal);
      setOut(res);
      saveStudioResult(storeKey(active.id), res);
      // Kirim hasil ke bus data antar studio
      busSendResult(active.id, res).catch(() => {});
    } catch (e) {
      setErr(ctrl.signal.aborted ? 'Permintaan AI dibatalkan.' : e instanceof Error ? e.message : 'Gagal membuat hasil.');
    } finally {
      if (aiAbort.current === ctrl) aiAbort.current = null;
      setLoading(false);
    }
  };

  const simpanKeFile = () => {
    if (!out) return;
    const data = serializeStudioFile({ studio: storeKey(active.id), title: active.name, brief, result: out });
    downloadReport(
      `${safeFileName(brief || active.name, active.id)}-${active.id}.json`,
      data,
      'application/json',
      onDownload,
      'Berkas proyek berhasil disimpan.',
    );
  };

  const unduhTeks = (ext: 'md' | 'txt' | 'html') => {
    if (!out) return;
    const base = safeFileName(brief || active.name, active.id);
    const okLabel = `Berkas .${ext} diunduh.`;
    const mime = ext === 'md' ? 'text/markdown;charset=utf-8' : ext === 'txt' ? 'text/plain;charset=utf-8' : 'text/html;charset=utf-8';
    const data = ext === 'html' ? dokumenHtml(active.name, out) : out;
    downloadReport(base + (ext === 'html' ? '-dokumen.html' : `.${ext}`), data, mime, (msg) => {
      if (!msg) return;
      if (msg.kind === 'ok') setNotice(okLabel);
      else {
        setNotice('');
        setErr(msg.text);
      }
    }, 'Hasil teks berhasil diunduh.');
  };

  const unduhArtefak = () => {
    if (!artefak) return;
    const base = safeFileName(brief || active.name, active.id);
    downloadReport(
      `${base}-${artefak.name}`,
      artefak.code,
      artefak.html ? 'text/html;charset=utf-8' : 'text/plain;charset=utf-8',
      (msg) => {
        if (!msg) return;
        if (msg.kind === 'ok') setNotice(`${artefak.name} diunduh sebagai berkas nyata.`);
        else {
          setNotice('');
          setErr(msg.text);
        }
      },
      'Artefak berhasil diunduh.',
    );
  };

  const bukaArtefak = () => {
    if (!artefak) return;
    const url = URL.createObjectURL(new Blob([artefak.code], { type: 'text/html;charset=utf-8' }));
    window.open(url, '_blank', 'noopener,noreferrer');
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  const muatDariFile = async (file: File | undefined) => {
    if (!file) return;
    setErr('');
    setNotice('');
    try {
      const raw = await file.text();
      const data = parseStudioFile(raw, storeKey(active.id));
      setBrief(data.brief ?? data.inputs?.brief ?? '');
      setOut(data.result);
      saveStudioResult(storeKey(active.id), data.result);
      setNotice('Berkas proyek dimuat. Hasil lama tampil lagi tanpa membuat ulang.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Gagal memuat berkas.');
    }
  };

  const clear = () => {
    const previousBrief = brief;
    const previousOut = out;
    const previousPreview = preview;
    const key = storeKey(active.id);
    setBrief('');
    setOut('');
    setErr('');
    setNotice('');
    setPreview(false);
    clearStudioResult(key);
    pushUndo('Hasil studio dihapus', () => {
      setBrief(previousBrief);
      setOut(previousOut);
      setPreview(previousPreview);
      setErr('');
      if (previousOut) saveStudioResult(key, previousOut);
    });
  };

  const saranCount = AI_STUDIOS.filter((s) => s.saran).length;

  return (
    <section className="flex h-full min-h-0 flex-col overflow-hidden bg-[#090B10]">
      <header className="border-b border-white/5 px-5 py-3">
        <h2 className="flex items-center gap-2 text-lg font-bold text-white">
          <Bot className="h-5 w-5 text-cyan-400" /> Studio AI &amp; Agen
        </h2>
        <p className="mt-1 text-[11px] leading-relaxed text-zinc-500">
          {AI_STUDIOS.length} persona siap pakai: {AI_STUDIOS.length - saranCount} dari daftar Anda dan {saranCount} saran tambahan. Pilih studio atau agen, tulis brief, lalu AI menjawab dengan gaya persona itu. Jika jawabannya berisi kode atau HTML, Anda bisa mempratinjau aplikasi/game dan mengunduhnya sebagai berkas nyata (.html, .js, .py, .json, .md, .txt).
        </p>
      </header>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden p-4 lg:flex-row">
        <aside className="flex min-h-0 shrink-0 flex-col gap-2 lg:w-[300px]">
          <label className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari studio atau agen…"
              className="input !py-2 !pl-8 text-xs"
            />
          </label>
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
            {AI_STUDIO_GROUPS.map((group) => {
              const items = filtered.filter((s) => s.group === group);
              if (!items.length) return null;
              return (
                <div key={group}>
                  <div className="mb-1 px-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    {group} <span className="text-zinc-600">({items.length})</span>
                  </div>
                  <div className="space-y-1">
                    {items.map((s) => {
                      const on = s.id === active.id;
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => pilihLangsung(s)}
                          className={`w-full rounded-xl border px-2.5 py-2 text-left transition ${
                            on
                              ? 'border-cyan-500/40 bg-cyan-500/10 text-white'
                              : 'border-transparent bg-white/[0.02] text-zinc-300 hover:bg-white/5'
                          }`}
                        >
                          <span className="flex items-center gap-1.5 text-xs font-medium">
                            {s.kind === 'Agen' ? <Bot className="h-3.5 w-3.5 text-cyan-400" /> : <Sparkles className="h-3.5 w-3.5 text-indigo-400" />}
                            <span className="truncate">{s.name}</span>
                            {s.saran && <span className="ml-auto shrink-0 rounded-full bg-violet-500/15 px-1.5 py-0.5 text-[9px] text-violet-200">saran</span>}
                          </span>
                          <span className="mt-0.5 block text-[10px] text-zinc-500">{s.tagline}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
            {!filtered.length && <p className="px-2 py-4 text-center text-xs text-zinc-600">Tidak ada studio yang cocok. Coba kata lain.</p>}
          </div>
        </aside>

        <div className="min-h-0 flex-1 overflow-y-auto rounded-2xl border border-white/10 bg-white/[0.02] p-4">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold text-white">{active.name}</h3>
            <span className="chip !py-0.5 !text-[10px]">{active.kind}</span>
            {active.saran && <span className="rounded-full bg-violet-500/15 px-2 py-0.5 text-[10px] text-violet-200 ring-1 ring-violet-500/30">saran tambahan</span>}
          </div>
          <p className="mt-1 text-[11px] text-zinc-500">{active.tagline}</p>

          <textarea
            value={brief}
            onChange={(e) => setBrief(e.target.value)}
            rows={4}
            placeholder={active.placeholder}
            className="input mt-3 text-sm"
          />
          <PrivacyNotice findings={privacy} testId="aistudio-privacy-warning" className="mt-2" />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button type="button" onClick={run} disabled={loading || !brief.trim()} className="btn btn-primary text-xs">
              {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
              {loading ? 'Menjalankan…' : `Jalankan ${active.kind}`}
            </button>
            {loading && (
              <button type="button" onClick={() => aiAbort.current?.abort()} className="btn btn-ghost text-xs">
                Batalkan
              </button>
            )}
            {out && (
              <button type="button" onClick={clear} disabled={loading} className="btn btn-ghost text-xs text-rose-300">
                <Trash2 className="h-3.5 w-3.5" /> Hapus hasil
              </button>
            )}
            <span className="text-[10.5px] text-zinc-600">Tersimpan otomatis per studio.</span>
          </div>

          {err && <p className="mt-3 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200">{err}</p>}
          {notice && <p className="mt-3 flex items-center gap-1.5 text-[11px] text-emerald-300"><Check className="h-3.5 w-3.5" /> {notice}</p>}

          {out && (
            <div className="mt-4 space-y-2">
              {artefak?.html && preview && (
                <iframe
                  title={`Pratinjau ${active.name}`}
                  srcDoc={artefak.code}
                  className="h-[460px] w-full rounded-xl border border-white/10 bg-white"
                  sandbox="allow-scripts allow-modals allow-downloads"
                />
              )}
              <pre className="whitespace-pre-wrap rounded-xl border border-white/10 bg-black/30 p-3 font-mono text-[12px] leading-relaxed text-zinc-200">
                {out}
              </pre>
              <div className="flex flex-wrap gap-2">
                {artefak && (
                  <button type="button" onClick={unduhArtefak} className="btn btn-primary text-xs">
                    <Download className="h-3.5 w-3.5" /> Unduh berkas nyata ({artefak.name})
                  </button>
                )}
                {artefak?.html && (
                  <button type="button" onClick={() => setPreview((p) => !p)} className="btn btn-primary text-xs">
                    <Eye className="h-3.5 w-3.5" /> {preview ? 'Sembunyikan pratinjau' : 'Pratinjau aplikasi/game'}
                  </button>
                )}
                {artefak?.html && (
                  <button type="button" onClick={bukaArtefak} className="btn btn-ghost text-xs">
                    <ExternalLink className="h-3.5 w-3.5" /> Buka di tab baru
                  </button>
                )}
                <button type="button" onClick={() => unduhTeks('md')} className="btn btn-ghost text-xs">
                  <Download className="h-3.5 w-3.5" /> Unduh .md
                </button>
                <button type="button" onClick={() => unduhTeks('txt')} className="btn btn-ghost text-xs">
                  <Download className="h-3.5 w-3.5" /> Unduh .txt
                </button>
                <button type="button" onClick={() => unduhTeks('html')} className="btn btn-ghost text-xs">
                  <Download className="h-3.5 w-3.5" /> Unduh dokumen .html
                </button>
                <button type="button" onClick={simpanKeFile} className="btn btn-ghost text-xs">
                  <Download className="h-3.5 w-3.5" /> Simpan ke file (.json)
                </button>
                {handoff && onSendToStudio && (
                  <button type="button" onClick={() => onSendToStudio(handoff)} className="btn btn-primary text-xs">
                    <ExternalLink className="h-3.5 w-3.5" /> Kirim ke studio terkait
                  </button>
                )}
              </div>
              <SendToServiceBar
                studio={active.id}
                title={`Hasil ${active.name}`}
                brief={brief}
                fileName={artefak?.name ?? `${safeFileName(brief || active.name, active.id)}-${active.id}.md`}
                mime={artefak?.html ? 'text/html' : 'text/markdown'}
                content={artefak?.code ?? out}
              />
           </div>
          )}

          {downloadMsg && (
            <p className={`mt-3 flex items-center gap-1.5 text-[11px] ${downloadMsg.kind === 'ok' ? 'text-emerald-300' : 'text-rose-300'}`}>
              <Check className="h-3.5 w-3.5" /> {downloadMsg.text}
            </p>
          )}

          {!out && !loading && !err && (
            <p className="mt-4 text-[11px] text-zinc-600">Hasil muncul di sini setelah Anda menekan tombol jalankan.</p>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/5 pt-3">
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                void muatDariFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <button type="button" onClick={() => fileRef.current?.click()} className="btn btn-ghost text-xs">
              <Upload className="h-3.5 w-3.5" /> Muat dari file (.json)
            </button>
            <span className="text-[10.5px] text-zinc-600">Berkas proyek kecil &amp; terstruktur untuk studio ini.</span>
          </div>
          <StudioHistoryBar
            studio={storeKey(active.id)}
            onRestored={(data) => {
              setOut(data);
              setPreview(false);
              setErr('');
              setNotice('');
            }}
          />
        </div>
      </div>
    </section>
  );
}

