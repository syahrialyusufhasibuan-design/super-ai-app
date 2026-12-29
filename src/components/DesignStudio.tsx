'use client';

/**
 * Studio Desain: mencetak biru sebelum ada satu baris kode aplikasi.
 *
 * Model mengirim token, layar, komponen, dan alur. Panduan gayanya dirender sungguhan, dan
 * tiap pasangan warna diukur dengan rumus kontras WCAG. Kalau rasionya di bawah 4.5:1, itu
 * ditampilkan sebagai kegagalan, bukan disembunyikan di balik kata "modern".
 */
import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Download, Layers, Link2, Loader2, PenTool, Save, Send, Wand2 } from 'lucide-react';
import { streamChat } from '@/lib/client';
import { parseContract } from '@/lib/contract';
import { download } from '@/lib/store';
import { auditBlueprint, blueprintHtml, cleanBlueprint, handoffPrompt, tokensCss, type Blueprint, type DesignTokens } from '@/lib/design';
import { loadDesigns, saveDesign, setHandoff } from '@/lib/design-store';
import { makeShareLink } from '@/lib/share';
import LiveCanvas from './LiveCanvas';
import { usePromptSeed } from '@/lib/hooks';
import { useWorkspaceAiAttachments, WorkspaceAttachmentDock } from './WorkspaceAttachments';
import { useStudioSendResult } from './SendToServiceBar';
import type { PromptSeed, Settings } from '@/lib/types';
import type { Tab } from './Sidebar';

const PRESET = [
  'Aplikasi laporan kegiatan harian pegawai dinas sosial',
  'Dasbor rekap data penerima bantuan sosial per desa',
  'Form pendaftaran layanan + antrean loket untuk warga',
];

const COLOR_KEYS: { k: keyof DesignTokens; label: string }[] = [
  { k: 'bg', label: 'Latar' },
  { k: 'surface', label: 'Kartu' },
  { k: 'primary', label: 'Utama' },
  { k: 'accent', label: 'Aksen' },
  { k: 'text', label: 'Teks' },
  { k: 'muted', label: 'Teks lembut' },
];

const slug = (s: string) =>
  (
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'cetak-biru'
  );

export default function DesignStudio({
  settings,
  onQuota,
  onSwitchTab,
  seed,
  onSeedApplied,
}: {
  settings: Settings;
  onQuota?: (ms: number) => void;
  onSwitchTab?: (t: Tab) => void;
  seed?: PromptSeed | null;
  onSeedApplied?: () => void;
}) {
  usePromptSeed(seed, (t) => setPrompt(t), onSeedApplied);
  const { attachments: lampiran, errors: lampiranErrors } = useWorkspaceAiAttachments();
  const [prompt, setPrompt] = useState(PRESET[0]);
  const [bp, setBp] = useState<Blueprint | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [problems, setProblems] = useState<string[]>([]);
  const [copied, setCopied] = useState('');

  // Cetak biru terakhir (termasuk hasil impor tautan) dibuka lagi supaya panel tidak mulai dari kosong.
  useEffect(() => {
    const saved = loadDesigns();
    if (saved.length) setBp((b) => b || saved[0].bp);
  }, []);

  const html = useMemo(() => (bp ? blueprintHtml(bp) : ''), [bp]);
  const css = useMemo(() => (bp ? tokensCss(bp.tokens) : ''), [bp]);
  const audit = useMemo(() => (bp ? auditBlueprint(bp) : null), [bp]);

  useStudioSendResult({
    studio: 'design',
    title: bp?.title || 'Studio Desain',
    brief: prompt.slice(0, 4000),
    fileName: `${bp ? slug(bp.title) : 'desain'}-gaya.html`,
    mime: 'text/html',
    content: html,
  });

  const generate = async () => {
    if (!prompt.trim() || busy) return;
    setBusy(true);
    setError(lampiranErrors.join('\n'));
    setNote('');
    setProblems([]);
    let acc = '';
    let fail = '';
    try {
      await streamChat(
        { messages: [{ role: 'user', content: prompt.trim() }], mode: 'design', settings: { ...settings, maxTokens: Math.max(settings.maxTokens || 0, 3200) }, attachments: lampiran },
        {
          onDelta: (c) => {
            acc += c;
          },
          onError: (message, retryAfterMs) => {
            fail = message;
            if (retryAfterMs && onQuota) onQuota(retryAfterMs);
          },
          onDone: () => {},
        },
        AbortSignal.timeout(150_000),
      );
      if (fail) throw new Error(fail);
      const parsed = parseContract<unknown>(acc);
      if (!parsed) throw new Error('Balasan model bukan JSON cetak biru. Coba lagi atau perpendek permintaannya.');
      const { bp: clean, problems: found } = cleanBlueprint(parsed);
      if (!clean) throw new Error(found.join(' '));
      setBp(clean);
      setProblems(found);
      const bad = auditBlueprint(clean).failing.length;
      setNote(`${clean.screens.length} layar · ${clean.components.length} komponen siap${bad ? `, ${bad} pasangan warna harus diperbaiki` : ''}.`);
    } catch (e) {
      setError((e as Error).message || 'Gagal membuat cetak biru.');
    } finally {
      setBusy(false);
    }
  };

  const tokenEdit = (k: keyof DesignTokens, v: string | number) =>
    setBp((b) => (b ? { ...b, tokens: { ...b.tokens, [k]: v } } : b));

  const copy = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(label);
      setNote(`${label} disalin ke papan klip.`);
    } catch {
      download(`${slug(label)}.txt`, text, 'text/plain');
      setNote(`Papan klip tidak diizinkan browser, jadi ${label} diunduh sebagai berkas.`);
    }
  };

  return (
    <section className="flex h-full min-h-0 flex-col bg-[#090B10]">
      <WorkspaceAttachmentDock inline title="Lampiran Studio Desain" />
      <header className="flex items-center gap-2 border-b border-white/5 px-4 py-3">
        <PenTool className="h-5 w-5 text-fuchsia-400" />
        <div>
          <h2 className="text-sm font-semibold tracking-tight">Studio Desain</h2>
          <p className="text-[11px] text-zinc-500">Cetak biru: token, layar, komponen, diuji kontras, lalu dioper ke Studio Aplikasi</p>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <div className="mx-auto grid max-w-6xl gap-4 xl:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
          <div className="space-y-3">
            <div className="rounded-2xl border border-white/5 bg-[#0F141E] p-3">
              <textarea
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                rows={3}
                placeholder="Jelaskan aplikasinya untuk siapa dan layar apa saja yang perlu ada…"
                className="input w-full resize-none text-sm"
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {PRESET.map((p) => (
                  <button
                    key={p}
                    onClick={() => setPrompt(p)}
                    className={`rounded-full px-2.5 py-1 text-[11px] ring-1 ${prompt === p ? 'bg-fuchsia-600/25 text-fuchsia-200 ring-fuchsia-500/40' : 'bg-white/5 text-zinc-400 ring-white/10 hover:bg-white/10'}`}
                  >
                    {p}
                  </button>
                ))}
              </div>
              <button onClick={generate} disabled={busy || !prompt.trim()} className="btn btn-primary mt-2 flex items-center gap-1.5 text-xs disabled:opacity-40">
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wand2 className="h-3.5 w-3.5" />}
                {busy ? 'Menyusun…' : 'Rancang cetak biru'}
              </button>
            </div>

            {bp && (
              <div className="rounded-2xl border border-white/5 bg-[#0F141E] p-3">
                <h3 className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">Token</h3>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {COLOR_KEYS.map(({ k, label }) => (
                    <label key={k} className="flex items-center gap-2 text-[11px] text-zinc-400">
                      <input type="color" value={String(bp.tokens[k])} onChange={(e) => tokenEdit(k, e.target.value)} className="h-7 w-9 cursor-pointer rounded bg-transparent" />
                      <span className="min-w-0 flex-1">{label}</span>
                      <span className="font-mono text-[10px] text-zinc-600">{String(bp.tokens[k])}</span>
                    </label>
                  ))}
                </div>
                <div className="mt-3 space-y-2">
                  {(['radius', 'space', 'scale'] as const).map((k) => (
                    <label key={k} className="block text-[11px] text-zinc-400">
                      {k === 'radius' ? `Sudut membulat (${bp.tokens.radius}px)` : k === 'space' ? `Basis ruang (${bp.tokens.space}px)` : `Rasio huruf (${bp.tokens.scale.toFixed(2)})`}
                      <input
                        type="range"
                        min={k === 'radius' ? 0 : k === 'space' ? 2 : 1.05}
                        max={k === 'radius' ? 32 : k === 'space' ? 24 : 1.4}
                        step={k === 'scale' ? 0.01 : 1}
                        value={bp.tokens[k] as number}
                        onChange={(e) => tokenEdit(k, Number(e.target.value))}
                        className="mt-1 w-full accent-fuchsia-500"
                      />
                    </label>
                  ))}
                </div>
                <p className="mt-2 text-[10px] leading-relaxed text-zinc-600">Setiap perubahan token langsung mengubah pratinjau dan hitungan kontras di samping.</p>
              </div>
            )}

            {audit && (
              <div className="rounded-2xl border border-white/5 bg-[#0F141E] p-3">
                <h3 className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">Kontras terukur</h3>
                <ul className="mt-2 space-y-1">
                  {audit.rows.map((r) => (
                    <li key={r.label} className="flex items-center gap-2 text-[11px]">
                      <span className={`w-14 shrink-0 tabular-nums ${r.aa ? 'text-emerald-300' : r.aaLarge ? 'text-amber-300' : 'text-rose-300'}`}>{r.ratio.toFixed(2)}</span>
                      <span className="min-w-0 flex-1 truncate text-zinc-400">{r.label}</span>
                      {r.aa ? <Check className="h-3 w-3 text-emerald-400" /> : <span className="text-[10px] text-rose-300">di bawah AA</span>}
                    </li>
                  ))}
                </ul>
                {audit.failing.length > 0 && (
                  <p className="mt-2 rounded-lg bg-rose-500/10 px-2 py-1.5 text-[11px] text-rose-200">
                    {audit.failing.length} pasangan perlu diubah sebelum kode ditulis. Naikkan selisih terang/gelapnya, bukan pakai garis tepi.
                  </p>
                )}
              </div>
            )}

            {bp && (
              <div className="rounded-2xl border border-white/5 bg-[#0F141E] p-3">
                <h3 className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">Oper ke pembangunan</h3>
                <div className="mt-2 grid gap-1.5">
                  <button
                    onClick={() => {
                      setHandoff(bp, handoffPrompt(bp));
                      onSwitchTab?.('app');
                    }}
                    className="btn btn-primary flex items-center gap-1.5 text-xs"
                  >
                    <Send className="h-3.5 w-3.5" /> Kirim ke Studio Aplikasi
                  </button>
                  <button onClick={() => void copy('CSS token', css)} className="btn btn-ghost flex items-center gap-1.5 text-xs">
                    {copied === 'CSS token' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />} Salin CSS token
                  </button>
                  <button onClick={() => void copy('Prompt cetak biru', handoffPrompt(bp))} className="btn btn-ghost flex items-center gap-1.5 text-xs">
                    <Copy className="h-3.5 w-3.5" /> Salin prompt siap-tempel
                  </button>
                  <button onClick={() => download(`${slug(bp.title)}-gaya.html`, html, 'text/html')} className="btn btn-ghost flex items-center gap-1.5 text-xs">
                    <Download className="h-3.5 w-3.5" /> Unduh panduan gaya HTML
                  </button>
                  <button
                    onClick={() => {
                      saveDesign(bp, prompt);
                      setNote('Cetak biru tersimpan di Artefak.');
                    }}
                    className="btn btn-ghost flex items-center gap-1.5 text-xs"
                  >
                    <Save className="h-3.5 w-3.5" /> Simpan ke Artefak
                  </button>
                  <button
                    onClick={() => {
                      const link = makeShareLink('design', bp.title, bp);
                      if (!link) {
                        setNote('Cetak biru ini terlalu besar untuk tautan berbagi. Pakai "Simpan ke Artefak" atau unduh HTML-nya.');
                        return;
                      }
                      copy('Tautan berbagi', link);
                    }}
                    className="btn btn-ghost flex items-center gap-1.5 text-xs"
                  >
                    <Link2 className="h-3.5 w-3.5" /> Salin tautan berbagi
                  </button>
                </div>
              </div>
            )}

            {error && <p className="whitespace-pre-line rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[12px] text-rose-200">{error}</p>}
            {note && <p className="rounded-xl border border-cyan-500/25 bg-cyan-500/10 px-3 py-2 text-[12px] text-cyan-200">{note}</p>}
            {problems.map((p, i) => (
              <p key={i} className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[12px] text-amber-200">
                {p}
              </p>
            ))}
          </div>

          <div className="min-h-[520px] rounded-2xl border border-white/5 bg-[#0F141E] p-2">
            {bp ? (
              <LiveCanvas title={`Panduan gaya ${bp.title}`} html={html} />
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center text-zinc-500">
                <Layers className="h-9 w-9 text-fuchsia-500/40" />
                <p className="text-[13px]">Panduan gaya muncul di sini: palet, skala huruf, wireframe tiap layar, state komponen, alur, dan tabel kontras yang dihitung sungguhan.</p>
                <p className="text-[11px] text-zinc-600">Isi 21 token, 4 bagian, 5 komponen, dan 4 catatan aksesibilitas dari satu prompt.</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
