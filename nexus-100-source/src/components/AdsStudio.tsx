'use client';

import { useEffect, useState } from 'react';
import { Download, Eye, Loader2, Megaphone, Wand2, Film } from 'lucide-react';
import { usePromptSeed } from '@/lib/hooks';
import type { PromptSeed, Settings } from '@/lib/types';
import { enhancePrompt } from '@/lib/client';
import { downloadReport, safeFileName } from '@/lib/file-io';
import { useWorkspaceAiAttachments, WorkspaceAttachmentDock } from './WorkspaceAttachments';
import { useStudioSendResult } from './SendToServiceBar';

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Bangun berkas HTML iklan mandiri yang bisa dibuka di browser atau dipakai sebagai materi presentasi. */
function iklanHtml(product: string, channel: string, tone: string, output: string): string {
  const lines = output.split('\n');
  let heroHtml = '';
  const bodyLines: string[] = [];
  let inBody = false;

  for (const line of lines) {
    const t = line.trim();
    if (!t) continue;
    if (inBody) {
      bodyLines.push(line);
      continue;
    }
    if (/^headline\s*:/i.test(t)) {
      heroHtml = `<h1>${esc(t.replace(/^headline\s*:/i, '').trim())}</h1>`;
      inBody = true;
      continue;
    }
    if (/^subheadline\s*:/i.test(t)) {
      heroHtml = `<small>${esc(channel)} · ${esc(tone)}</small><h1 style="margin-top:8px">${esc(t.replace(/^subheadline\s*:/i, '').trim())}</h1>`;
      inBody = true;
      continue;
    }
    if (/^manfaat\s*:/i.test(t)) {
      heroHtml = heroHtml || `<small>${esc(channel)} · ${esc(tone)}</small>`;
      bodyLines.push(`<h2>Manfaat</h2>`);
      inBody = true;
      continue;
    }
    if (/^call to action|^cta\s*:/i.test(t)) {
      if (!heroHtml) heroHtml = `<small>${esc(channel)} · ${esc(tone)}</small>`;
      bodyLines.push(`<p class="cta">${esc(t.replace(/^(call to action|cta)\s*:/i, '').trim())}</p>`);
      inBody = true;
      continue;
    }
    if (/^kanal\s*:/i.test(t)) {
      bodyLines.push(`<p class="meta">${esc(t)}</p>`);
      inBody = true;
      continue;
    }
    bodyLines.push(`<p>${esc(t)}</p>`);
  }

  return `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Iklan — ${esc(product || 'Produk')}</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f1f5f9;color:#0f172a;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;padding:24px}
.card{max-width:680px;margin:0 auto;background:#fff;border-radius:20px;overflow:hidden;box-shadow:0 18px 50px rgba(15,23,42,.16)}
.hero{padding:34px 30px;background:linear-gradient(135deg,#4f46e5,#0ea5e9);color:#fff}
.hero small{letter-spacing:.14em;text-transform:uppercase;font-size:11px;opacity:.85}
h1{margin:12px 0 0;font-size:32px;line-height:1.15}.sub{margin:10px 0 0;font-size:16px;opacity:.92}
.body{padding:26px 30px}.body h2{font-size:15px;text-transform:uppercase;letter-spacing:.1em;color:#475569;margin:0 0 10px}
.body p{font-size:15px;line-height:1.65;margin:0 0 12px;white-space:pre-wrap}
.body p:nth-of-type(n+3){margin-bottom:6px}
.cta{display:inline-block;margin-top:12px;background:#4f46e5;color:#fff!important;padding:12px 20px;border-radius:12px;font-weight:700}
.meta{font-size:12px!important;color:#64748b!important;margin-top:16px!important}
footer{padding:16px 30px;font-size:11px;color:#94a3b8;border-top:1px solid #e2e8f0}
</style>
</head>
<body>
<div class="card">
${heroHtml ? `<div class="hero">${heroHtml}</div>` : ''}
<div class="body">${bodyLines.join('\n') || '<p>Iklan belum tersusun.</p>'}</div>
<footer>Berkas iklan mandiri dibuat dengan SuperAI Studio. Produk: ${esc(product || '—')}</footer>
</div>
</body>
</html>`;
}

export default function AdsStudio({
  seed,
  onSeedApplied,
  onOpenVideo,
  settings,
}: {
  seed?: PromptSeed | null;
  onSeedApplied?: () => void;
  onOpenVideo?: (text: string) => void;
  settings?: Settings;
}) {
  const [product, setProduct] = useState('');
  const [audience, setAudience] = useState('');
  const [channel, setChannel] = useState('Instagram');
  const [tone, setTone] = useState('Persuasif');
  const [notes, setNotes] = useState('');
  const [output, setOutput] = useState('');
  const [busy, setBusy] = useState(false);
  const [useAi, setUseAi] = useState(false);
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [preview, setPreview] = useState(false);

  useEffect(() => {
    if (!statusMsg) return;
    if (statusMsg.kind === 'ok') setError('');
    else setError(statusMsg.text);
  }, [statusMsg]);
  const { attachments: lampiran, errors: lampiranErrors } = useWorkspaceAiAttachments();

  usePromptSeed(seed, (text) => setProduct(text), onSeedApplied);

  useStudioSendResult({
    studio: 'ads',
    title: `Iklan ${product || 'Studio Iklan'}`,
    brief: `${product}${audience ? ` · ${audience}` : ''} · ${channel} · ${tone}`,
    fileName: `${safeFileName(product || 'iklan', 'iklan')}.md`,
    mime: 'text/markdown',
    content: output,
  });

  const generate = async () => {
    if (!product.trim() && !lampiran.length) {
      setError('Isi produk atau layanan, atau pilih lampiran dulu.');
      return;
    }
    if (lampiranErrors.length) {
      setError(lampiranErrors.join('\n'));
      return;
    }
    setBusy(true);
    setError('');
    setOutput('');
    setPreview(false);
    try {
      const p = product.trim() || 'produk ini';
      const aud = audience.trim() || 'semua kalangan';
      const manfaat = notes.trim()
        ? notes.trim().split(/[,;\n]/).map((s) => s.trim()).filter(Boolean).slice(0, 5)
        : [`${p} praktis dan mudah digunakan`, `Hemat waktu untuk ${aud}`, `Kualitas terjamin`];
      const headlineMap: Record<string, string> = {
        Persuasif: `${p}: solusi yang Anda tunggu`,
        Santai: `${p} — enak, simpel, langsung coba`,
        Formal: `${p}: pilihan tepat untuk kebutuhan Anda`,
        Lucu: `${p}: bikin hari Anda lebih ceria`,
        Urgent: `${p}: promo terbatas, segera ambil!`,
      };
      const headline = headlineMap[tone] ?? `${p} untuk Anda`;
      const ctaMap: Record<string, string> = {
        Instagram: 'Klik link di bio dan pesan sekarang.',
        TikTok: 'Komentar "MAU" dan kami hubungi.',
        Facebook: 'Kirim pesan untuk info lengkap.',
        WhatsApp: 'Chat WhatsApp kami sekarang.',
        'Google Ads': 'Kunjungi situs dan beli hari ini.',
        Email: 'Balas email ini untuk penawaran khusus.',
      };
      const cta = ctaMap[channel] ?? 'Hubungi kami sekarang.';
      const text = [
        `Headline: ${headline}`,
        '',
        `Subheadline: ${p} untuk ${aud}.`,
        '',
        'Manfaat:',
        ...manfaat.map((m, i) => `${i + 1}. ${m}`),
        '',
        `Kanal: ${channel} · Nada: ${tone}`,
        '',
        `Call to action: ${cta}`,
        lampiran.length ? `\nAcuan: ${lampiran.length} berkas lampiran terpasang.` : '',
      ]
        .filter((line) => line !== undefined)
        .join('\n');
      let finalText = text.trim();
      if (useAi && settings) {
        try {
          const enhanced = await enhancePrompt(finalText, 'chat', settings);
          if (enhanced?.text) finalText = enhanced.text;
        } catch (e) {
          // fallback tetap pakai templat lokal
          setError(`AI tidak tersedia, memakai templat lokal. ${(e as Error).message}`);
        }
      }
      setOutput(finalText);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="h-full overflow-y-auto p-5">
      <WorkspaceAttachmentDock inline title="Lampiran Studio Iklan" />
      <header className="mb-4">
        <h2 className="flex items-center gap-2 text-xl font-bold text-white">
          <Megaphone className="h-5 w-5 text-rose-400" /> Studio Iklan
        </h2>
        <p className="text-sm text-zinc-400">
          Buat naskah iklan siap pakai: headline, manfaat, dan ajakan bertindak. Pratinjau dan unduh sebagai berkas HTML, TXT, atau JSON. Disusun lokal tanpa kuota server.
        </p>
      </header>

      <div className="glass rounded-2xl p-4">
        <label className="block text-xs text-zinc-400">
          Produk atau layanan
          <textarea
            value={product}
            onChange={(e) => setProduct(e.target.value)}
            rows={2}
            placeholder="Contoh: kopi susu gula aren botol 250 ml"
            className="input mt-1 resize-none"
          />
        </label>

        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block text-xs text-zinc-400">
            Audiens
            <input value={audience} onChange={(e) => setAudience(e.target.value)} placeholder="Mahasiswa, karyawan, ibu rumah tangga" className="input mt-1" />
          </label>
          <label className="block text-xs text-zinc-400">
            Kanal
            <select value={channel} onChange={(e) => setChannel(e.target.value)} className="input mt-1">
              <option>Instagram</option>
              <option>TikTok</option>
              <option>Facebook</option>
              <option>WhatsApp</option>
              <option>Google Ads</option>
              <option>Email</option>
            </select>
          </label>
          <label className="block text-xs text-zinc-400">
            Nada
            <select value={tone} onChange={(e) => setTone(e.target.value)} className="input mt-1">
              <option>Persuasif</option>
              <option>Santai</option>
              <option>Formal</option>
              <option>Lucu</option>
              <option>Urgent</option>
            </select>
          </label>
          <div className="flex flex-col items-end gap-1">
            <label className="flex items-center gap-1.5 text-[11px] text-zinc-400">
              <input type="checkbox" checked={useAi} onChange={(e) => setUseAi(e.target.checked)} />
              Gunakan AI (opsional)
            </label>
            <button onClick={generate} disabled={busy} className="btn btn-primary w-full disabled:opacity-50">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />} Buat iklan
            </button>
          </div>
        </div>

        <label className="mt-3 block text-xs text-zinc-400">
          Catatan tambahan
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="Promo, harga, batas waktu, fitur unggulan" className="input mt-1 resize-none" />
        </label>

        {lampiran.length > 0 && (
          <p className="mt-2 text-[11px] text-zinc-500">{lampiran.length} lampiran terpasang; isinya dapat dipakai sebagai acuan.</p>
        )}
        {error && <p className="mt-3 text-sm text-amber-300 whitespace-pre-line">{error}</p>}
      </div>

      {output && (
        <div className="mt-4 glass rounded-2xl p-4">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-white">Hasil iklan</h3>
            <button
              type="button"
              onClick={() => setPreview((p) => !p)}
              className="btn btn-ghost !py-1.5 text-xs"
            >
              <Eye className="h-3.5 w-3.5" /> {preview ? 'Sembunyikan pratinjau' : 'Pratinjau iklan'}
            </button>
            <button
              type="button"
              onClick={() => downloadReport(
                `${safeFileName(product || 'iklan', 'iklan')}.html`,
                iklanHtml(product, channel, tone, output),
                'text/html;charset=utf-8',
                setStatusMsg,
                'Iklan berhasil diunduh.'
              )}
              className="btn btn-ghost !py-1.5 text-xs"
            >
              <Download className="h-3.5 w-3.5" /> Unduh iklan (.html)
            </button>
            <button
              type="button"
              onClick={() => downloadReport(
                `${safeFileName(product || 'iklan', 'iklan')}.txt`,
                output,
                'text/plain;charset=utf-8',
                setStatusMsg,
                'Berkas iklan .txt berhasil diunduh.'
              )}
              className="btn btn-ghost !py-1.5 text-xs"
            >
              <Download className="h-3.5 w-3.5" /> .txt
            </button>
            <button
              type="button"
              onClick={() => downloadReport(
                `${safeFileName(product || 'iklan', 'iklan')}.json`,
                JSON.stringify({ product, audience, channel, tone, notes, output }, null, 2),
                'application/json',
                setStatusMsg,
                'Konteks iklan berhasil diunduh.'
              )}
              className="btn btn-ghost !py-1.5 text-xs"
            >
              <Download className="h-3.5 w-3.5" /> .json
            </button>
          </div>
          {preview && (
            <iframe
              title="Pratinjau iklan"
              srcDoc={iklanHtml(product, channel, tone, output)}
              className="mb-3 h-[420px] w-full rounded-xl border border-white/10 bg-white"
              sandbox=""
            />
          )}
          <pre className="whitespace-pre-wrap text-sm leading-relaxed text-zinc-200">{output}</pre>
          {onOpenVideo && (
            <button onClick={() => onOpenVideo(output)} className="btn btn-ghost mt-3 !py-1.5 text-xs">
              <Film className="h-3.5 w-3.5" /> Buat video iklan di Studio Video
            </button>
          )}
        </div>
      )}
    </section>
  );
}
