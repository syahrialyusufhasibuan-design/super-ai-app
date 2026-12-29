'use client';

import { useEffect, useRef, useState } from 'react';
import { Globe, Eye, Download, Trash, Copy, ArrowRight } from 'lucide-react';
import { quickText } from '@/lib/providers';
import { downloadReport, safeFileName } from '@/lib/file-io';
import { loadStudioResult, saveStudioResult, clearStudioResult, loadStudioInputsWith, saveStudioInputs, applyKnownInputs } from '@/lib/studio-save';
import { useCopied } from '@/lib/use-copied';
import { useStudioUndo } from '@/lib/studio-undo';
import StudioFileBar from './StudioFileBar';
import { StudioEmpty, StudioLoading } from './StudioStates';
import { WorkspaceAttachmentDock } from '@/components/WorkspaceAttachments';
import AttachmentUseButton from '@/components/AttachmentUseButton';
import type { PromptSeed, Settings } from '@/lib/types';

const LANDING_DEFAULTS = { brief: '', style: 'modern', cta: 'Pesan Sekarang', brand: '#4f46e5', business: '' };
type LandingInput = typeof LANDING_DEFAULTS;

/** Ambil HTML bersih dari balasan AI (buang pagar kode/penjelasan di luar <!doctype). */
function extractHtml(text: string): string {
  const fence = text.match(/```(?:html)?\s*([\s\S]*?)```/i);
  const body = fence ? fence[1] : text;
  const start = body.search(/<!doctype\s+html/i);
  if (start >= 0) {
    const end = body.toLowerCase().lastIndexOf('</html>');
    return end > start ? body.slice(start, end + 7) : body.slice(start);
  }
  return body.trim();
}

interface Props {
  settings: Settings;
  seed?: PromptSeed | null;
  onSeedApplied?: () => void;
}

export default function LandingPageStudio({ settings, seed, onSeedApplied }: Props) {
  const [input, setInput] = useState<LandingInput>(() => loadStudioInputsWith('landingpage', LANDING_DEFAULTS));
  const brief = input.brief;
  const style = input.style;
  const cta = input.cta;
  const brand = input.brand;
  const business = input.business;
  const setBrief = (v: string) => setInput((p) => ({ ...p, brief: v }));
  const setStyle = (v: string) => setInput((p) => ({ ...p, style: v }));
  const setCta = (v: string) => setInput((p) => ({ ...p, cta: v }));
  const setBrand = (v: string) => setInput((p) => ({ ...p, brand: v }));
  const setBusiness = (v: string) => setInput((p) => ({ ...p, business: v }));
  const [html, setHtml] = useState('');
  const [preview, setPreview] = useState(false);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const [notice, setNotice] = useState('');
  const [downloadMsg, setDownloadMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const { copied, copy } = useCopied();
  const { pushUndo } = useStudioUndo();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const aiAbort = useRef<AbortController | null>(null);

  useEffect(() => {
    const saved = loadStudioResult('landingpage');
    if (saved) setHtml(saved);
  }, []);

  // Simpan input + pengaturan (gaya, CTA, warna, nama bisnis) ke localStorage.
  useEffect(() => {
    saveStudioInputs('landingpage', input);
  }, [input]);

  // Terima serahan dari studio lain: isi brief dan pengaturan yang dikenal (nama bisnis, CTA).
  useEffect(() => {
    if (!seed) return;
    setInput((p) => applyKnownInputs({ ...p, ...(seed.text ? { brief: seed.text } : {}) }, seed.inputs));
    setNotice(`${seed.title || 'Brief'} diterima. Periksa pengaturan lalu tekan Buat landing page untuk membuat halaman.`);
    onSeedApplied?.();
    setTimeout(() => textareaRef.current?.focus(), 50);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed?.at]);

  const run = async () => {
    if (!brief.trim() && !html) return;
    const ctrl = new AbortController();
    aiAbort.current = ctrl;
    setLoading(true);
    setErr('');
    setNotice('');
    try {
      const prompt = `Buat landing page HTML/CSS standalone (satu berkas, tidak pakai framework eksternal) untuk brief: ${brief.trim()}.
Nama bisnis: ${business || '—'}.
Gaya visual: ${style}.
Warna utama (CSS --brand): ${brand}.
Tombol CTA utama: ${cta || 'Hubungi Kami'}.

Aturan ketat:
- Gunakan HTML5 + CSS biasa, tanpa framework JS.
- Sertakan hero, fitur/manfaat, testimoni, CTA, dan footer.
- Warna utama memakai variabel CSS --brand.
- Desain rapi di desktop dan mobile.
- Tulis konten dalam Bahasa Indonesia.
- Awali dengan komentar HTML pendek yang menjelaskan bagian utama.

Keluaran HARUS kode HTML lengkap dari <!doctype html> sampai </html>, tanpa penjelasan di luar kode.`;

      const res = await quickText(
        prompt,
        settings,
        'Kamu hanya menjawab kode HTML lengkap. Tidak ada teks di luar kode. HTML diawali <!doctype html>.',
        ctrl.signal,
      );
      const clean = extractHtml(res);
      setHtml(clean);
      saveStudioResult('landingpage', clean);
      setTimeout(() => textareaRef.current?.focus(), 50);
    } catch (e) {
      setErr(ctrl.signal.aborted ? 'Permintaan AI dibatalkan.' : e instanceof Error ? e.message : 'Gagal membuat landing page.');
      if (!ctrl.signal.aborted) setHtml('');
    } finally {
      if (aiAbort.current === ctrl) aiAbort.current = null;
      setLoading(false);
    }
  };

  const cleanHtml = extractHtml(html || '');

  const openPreview = () => {
    const blob = new Blob([cleanHtml], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank');
  };

  const clear = () => {
    const sebelum = { input, html, err, notice };
    setInput({ ...LANDING_DEFAULTS });
    setHtml('');
    setErr('');
    setNotice('');
    clearStudioResult('landingpage');
    pushUndo('Landing page dihapus', () => {
      setInput(sebelum.input);
      setHtml(sebelum.html);
      setErr(sebelum.err);
      setNotice(sebelum.notice);
      if (sebelum.html) saveStudioResult('landingpage', sebelum.html);
      else clearStudioResult('landingpage');
    });
  };

  return (
    <section className="h-full overflow-y-auto p-5">
      <WorkspaceAttachmentDock inline title="Lampiran Studio Landing Page" />
      <h2 className="mb-1 flex items-center gap-2 text-xl font-bold text-white">
        <Globe className="h-5 w-5 text-emerald-400" /> Studio Landing Page
      </h2>
      <p className="mb-4 text-[11px] text-zinc-500">Hasilkan landing page HTML lengkap yang bisa langsung dipratinjau, disunting, dan diunduh.</p>

      <div className="grid gap-3">
        <textarea
          value={brief}
          onChange={(e) => setBrief(e.target.value)}
          rows={4}
          placeholder="Brief landing page, mis. SaaS invoice otomatis untuk UMKM, fitur utama: scan faktur, laporan, notifikasi"
          className="input"
          ref={textareaRef}
        />
        <div className="flex flex-wrap gap-3">
          <input value={style} onChange={(e) => setStyle(e.target.value)} placeholder="Gaya: modern, minimalis, bold, corporate…" className="input flex-1" />
          <input value={cta} onChange={(e) => setCta(e.target.value)} placeholder="Teks tombol CTA" className="input flex-1" />
          <input value={business} onChange={(e) => setBusiness(e.target.value)} placeholder="Nama bisnis (opsional)" className="input flex-1" />
          <label className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-[11px] text-zinc-400">
            Warna
            <input type="color" value={brand} onChange={(e) => setBrand(e.target.value)} className="h-6 w-8 cursor-pointer border-0 bg-transparent p-0" />
            <span className="font-mono">{brand}</span>
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={run} disabled={loading || !brief.trim()} className="btn btn-primary">
            {loading ? 'Membuat…' : 'Buat landing page'}
          </button>
          {loading && (
            <button type="button" onClick={() => aiAbort.current?.abort()} className="btn btn-ghost text-xs">
              Batalkan
            </button>
          )}
          <AttachmentUseButton onlyText onUse={(text) => setBrief(text)} />
        </div>
      </div>

      {err && <p className="mt-3 text-[11px] text-rose-300">{err}</p>}
      {notice && <p className="mt-3 flex items-center gap-1.5 text-[11px] text-emerald-300"><ArrowRight className="h-3.5 w-3.5" /> {notice}</p>}
      {loading && <StudioLoading label="Menulis landing page HTML lengkap…" color="text-emerald-400" />}

      {cleanHtml && !loading && (
        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-zinc-200">Hasil (HTML)</span>
            <button type="button" onClick={() => setPreview((p) => !p)} className="btn btn-ghost text-xs">
              {preview ? 'Sembunyikan pratinjau' : 'Pratinjau'}
            </button>
            <button type="button" onClick={openPreview} className="btn btn-ghost text-xs" title="Buka di tab baru">
              <Eye className="h-3.5 w-3.5" /> Buka
            </button>
            <button
              type="button"
              onClick={() => void copy('html', cleanHtml)}
              className="btn btn-ghost text-xs"
            >
              <Copy className="h-3.5 w-3.5" /> {copied === 'html' ? 'Tersalin' : 'Salin HTML'}
            </button>
            <button
              type="button"
              onClick={() => downloadReport(
                safeFileName(brief, 'landing') + '.html',
                cleanHtml,
                'text/html',
                setDownloadMsg,
                'Halaman berhasil diunduh.'
              )}
              className="btn btn-ghost text-xs"
            >
              <Download className="h-3.5 w-3.5" /> Unduh .html
            </button>
            <button type="button" onClick={clear} className="btn btn-ghost text-xs text-rose-300">
              <Trash className="h-3.5 w-3.5" /> Hapus
            </button>
          </div>

          {preview && (
            <iframe
              title="Pratinjau landing page"
              srcDoc={cleanHtml}
              className="h-[420px] w-full rounded-xl border border-white/10 bg-white"
              sandbox="allow-scripts"
            />
          )}

          <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
            <div className="flex items-center justify-between text-sm font-semibold text-zinc-100">
              <span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-zinc-500" /> Sunting kode</span>
              <span className="text-[10px] text-zinc-500">{html.length.toLocaleString('id-ID')} karakter</span>
            </div>
            <textarea
              value={html}
              onChange={(e) => setHtml(e.target.value)}
              rows={12}
              className="input mt-2 font-mono text-[11px] leading-relaxed"
              spellCheck={false}
            />
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  saveStudioResult('landingpage', html);
                  setNotice('Perubahan kode disimpan di perangkat.');
                }}
                className="btn btn-ghost text-xs"
              >
                Simpan suntingan
              </button>
              <button
                type="button"
                onClick={() => downloadReport(
                  safeFileName(brief, 'landing') + '.json',
                  JSON.stringify({ brief, style, cta, brand, business, html }, null, 2),
                  'application/json',
                  setDownloadMsg,
                  'Data landing page berhasil diunduh.'
                )}
                className="btn btn-ghost text-xs"
              >
                <Download className="h-3.5 w-3.5" /> Unduh data (.json)
              </button>
            </div>
          </div>

        </div>
      )}

      {!cleanHtml && !loading && (
        <div className="mt-4">
          <StudioEmpty
            icon={Globe}
            title="Belum ada landing page"
            hint="Isi brief, gaya, dan warna, lalu tekan Buat landing page. Hasil terakhir tersimpan di perangkat dan tetap ada setelah pindah tab."
          />
        </div>
      )}

      {!loading && (
        <StudioFileBar
          studio="landingpage"
          title="Studio Landing Page"
          brief={brief}
          inputs={input}
          result={html}
          onLoad={(d) => {
            const sebelum = { input, html, err, notice };
            setInput((p) => applyKnownInputs({ ...p, ...(d.brief ? { brief: d.brief } : {}) }, d.inputs));
            setHtml(d.result);
            saveStudioResult('landingpage', d.result);
            if (html) {
              pushUndo('Hasil diganti dari berkas proyek', () => {
                setInput(sebelum.input);
                setHtml(sebelum.html);
                setErr(sebelum.err);
                setNotice(sebelum.notice);
                saveStudioResult('landingpage', sebelum.html);
              });
            }
          }}
        />
      )}
    </section>
  );
}
