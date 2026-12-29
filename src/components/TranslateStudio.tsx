'use client';

import { useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  Copy,
  Download,
  Languages,
  Loader2,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { translateText } from '@/lib/client';
import { forge, TARGETS } from '@/lib/file-forge';
import { downloadReport } from '@/lib/file-io';
import { usePromptSeed } from '@/lib/hooks';
import { useStudioUndo } from '@/lib/studio-undo';
import { WorkspaceAttachmentDock } from '@/components/WorkspaceAttachments';
import AttachmentUseButton from '@/components/AttachmentUseButton';
import StudioFileBar from '@/components/StudioFileBar';
import { applyKnownInputs, clearStudioResult, loadStudioInputsWith, loadStudioResult, saveStudioInputs, saveStudioResult } from '@/lib/studio-save';
import type { PromptSeed, Settings } from '@/lib/types';

const TRANSLATE_DEFAULTS = { from: 'Indonesia', to: 'Inggris', tone: 'manusiawi', input: '' };
type TranslateTone = 'manusiawi' | 'formal' | 'santai';
const safeTone = (value: string): TranslateTone => (value === 'formal' || value === 'santai' ? value : 'manusiawi');

const BAHASA = ['Indonesia', 'Inggris', 'Arab', 'Mandarin', 'Jepang', 'Korea', 'Spanyol', 'Prancis', 'Jerman', 'Belanda', 'Jawa', 'Sunda'];

const NADA: { id: 'manusiawi' | 'formal' | 'santai'; label: string; hint: string }[] = [
  { id: 'manusiawi', label: 'Manusiawi', hint: 'Alami seperti ditulis penutur asli' },
  { id: 'formal', label: 'Formal', hint: 'Sopan untuk dokumen resmi' },
  { id: 'santai', label: 'Santai', hint: 'Sehari-hari, tetap jelas' },
];

const CONTOH = [
  'Selamat pagi, kami mengundang Bapak/Ibu untuk hadir di acara musyawarah warga pada hari Sabtu pukul 09.00 di balai desa.',
  'Mohon maaf atas keterlambatan pengiriman barang. Pesanan Anda sudah kami kirim hari ini dan akan tiba dalam 2 hari kerja.',
];

export default function TranslateStudio({
  settings,
  onQuota,
  seed,
  onSeedApplied,
}: {
  settings: Settings;
  onQuota: (ms: number) => void;
  seed?: PromptSeed | null;
  onSeedApplied?: () => void;
}) {
  const [restored] = useState(() => loadStudioInputsWith('translate', TRANSLATE_DEFAULTS));
  const [from, setFrom] = useState(restored.from);
  const [to, setTo] = useState(restored.to);
  const [tone, setTone] = useState<TranslateTone>(() => safeTone(restored.tone));
  const [input, setInput] = useState(restored.input);
  const [output, setOutput] = useState(() => loadStudioResult('translate') ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [copied, setCopied] = useState(false);
  const [downloadMsg, setDownloadMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const { pushUndo } = useStudioUndo();

  usePromptSeed(seed, (t) => setInput(t), onSeedApplied);

  // Simpan/muat input dan hasil terakhir memakai round trip yang sama dengan studio lain.
  useEffect(() => {
    saveStudioInputs('translate', { from, to, tone, input });
  }, [from, to, tone, input]);

  useEffect(() => {
    if (output.trim()) saveStudioResult('translate', output);
    else clearStudioResult('translate');
  }, [output]);

  const tukar = () => {
    setFrom(to);
    setTo(from);
    if (output.trim()) {
      setInput(output);
      setOutput('');
    }
  };

  const terjemahkan = async () => {
    if (!input.trim()) return setError('Tulis atau muat dulu teks yang mau diterjemahkan.');
    if (busy) return;
    if (from === to) return setError('Bahasa asal dan tujuan sama. Pilih bahasa lain atau tekan tombol tukar.');
    setBusy(true);
    setError('');
    setNote('Menerjemahkan…');
    try {
      const res = await translateText({ text: input, from, to, tone }, settings);
      setOutput(res.text);
      setNote(`Selesai · ${res.text.length.toLocaleString('id-ID')} karakter · nada ${tone}. Periksa lagi nama dan angka penting sebelum dipakai.`);
    } catch (e) {
      const err = e as Error & { retryAfterMs?: number };
      if (err.retryAfterMs) onQuota(err.retryAfterMs);
      setError(err.message || 'Terjemahan belum berhasil. Coba lagi sebentar.');
      setNote('');
    } finally {
      setBusy(false);
    }
  };

  const salin = () => {
    if (!output) return;
    navigator.clipboard
      ?.writeText(output)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1400);
      })
      .catch(() => setError('Browser menolak akses papan klip — blok teks hasil lalu salin manual.'));
  };

  const unduh = async (jenis: 'txt' | 'md' | 'docx' | 'pdf' | 'xlsx') => {
    if (!output.trim()) return setError('Terjemahkan dulu sebelum mengunduh.');
    const aman = to.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    setDownloadMsg(null);
    try {
      if (jenis === 'txt') return downloadReport(`terjemahan-${aman}.txt`, output, 'text/plain;charset=utf-8', setDownloadMsg, 'Terjemahan berhasil diunduh.');
      if (jenis === 'md') return downloadReport(`terjemahan-${aman}.md`, output, 'text/markdown;charset=utf-8', setDownloadMsg, 'Terjemahan berhasil diunduh.');
      setNote('Menyusun berkas…');
      const target = TARGETS.markdown.find((t) => t.id === jenis);
      if (!target) throw new Error('Format itu belum tersedia.');
      const hasil = await forge(new File([output], `terjemahan-${aman}.md`, { type: 'text/markdown' }), target);
      const bytes = new Uint8Array(await hasil.blob.arrayBuffer());
      downloadReport(hasil.name, bytes, hasil.blob.type || 'application/octet-stream', setDownloadMsg, 'Berkas berhasil diunduh.');
      setNote(`${hasil.name} siap · ${hasil.note}`);
    } catch (e) {
      setError(`Gagal menyiapkan berkas: ${(e as Error).message}`);
    }
  };

  return (
    <section className="flex h-full min-h-0 flex-col overflow-y-auto bg-[#090B10] p-5">
      <WorkspaceAttachmentDock inline title="Lampiran Studio Terjemah" />
      <header className="mb-4">
        <h2 className="flex items-center gap-2 text-xl font-bold text-white">
          <Languages className="h-5 w-5 text-sky-400" /> Studio Terjemah
        </h2>
        <p className="mt-1 max-w-3xl text-sm text-zinc-400">
          Terjemahkan teks, surat, atau isi lampiran ke bahasa lain dengan hasil yang terdengar wajar. Bisa langsung diunduh jadi TXT,
          Markdown, Word, PDF, atau Excel — tanpa API key.
        </p>
      </header>

      <div className="glass mb-4 rounded-2xl p-3">
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-[11px] text-zinc-400">
            Dari
            <select value={from} onChange={(e) => setFrom(e.target.value)} className="input !w-auto !py-1.5 text-xs" aria-label="Bahasa asal">
              {BAHASA.map((b) => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>
          </label>
          <button onClick={tukar} title="Tukar bahasa asal dan tujuan" className="btn btn-ghost !px-2 !py-1.5 text-xs">
            <ArrowLeftRight className="h-3.5 w-3.5" />
          </button>
          <label className="flex items-center gap-1.5 text-[11px] text-zinc-400">
            Ke
            <select value={to} onChange={(e) => setTo(e.target.value)} className="input !w-auto !py-1.5 text-xs" aria-label="Bahasa tujuan">
              {BAHASA.map((b) => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>
          </label>
          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            {NADA.map((n) => (
              <button
                key={n.id}
                onClick={() => setTone(n.id)}
                title={n.hint}
                className={`chip !text-[10px] ${tone === n.id ? '!border-sky-400/60 !bg-sky-500/20 !text-sky-100' : ''}`}
              >
                {n.label}
              </button>
            ))}
          </div>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <AttachmentUseButton
            onlyText
            max={12_000}
            onUse={(text) => {
              setInput(text);
              setError('');
            }}
            onUsed={(count) =>
              setNote(`Teks dari ${count} lampiran dimuat. Bagian yang bisa diterjemahkan dibatasi 12.000 karakter sekali jalan.`)
            }
          />
          {CONTOH.map((c, i) => (
            <button key={i} onClick={() => setInput(c)} className="chip max-w-[260px] !truncate !text-[10px] hover:border-sky-400/50 hover:text-sky-200">
              Contoh {i + 1}
            </button>
          ))}
          {input && (
            <button onClick={() => {
              const previousInput = input;
              const previousOutput = output;
              setInput('');
              setOutput('');
              setError('');
              setNote('');
              setDownloadMsg(null);
              clearStudioResult('translate');
              pushUndo('Pembersihan terjemahan dibatalkan', () => {
                setInput(previousInput);
                setOutput(previousOutput);
                if (previousOutput.trim()) saveStudioResult('translate', previousOutput);
                else clearStudioResult('translate');
              });
            }} className="chip !text-[10px] text-zinc-400 hover:text-rose-300">
              <Trash2 className="h-3 w-3" /> Bersihkan
            </button>
          )}
        </div>
      </div>

      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-2">
        <div className="glass flex min-h-[260px] flex-col rounded-2xl p-3">
          <div className="mb-2 flex items-center justify-between text-[11px] text-zinc-500">
            <span className="font-semibold uppercase tracking-wider">Teks asli · {from}</span>
            <span>{input.length.toLocaleString('id-ID')} / 12.000</span>
          </div>
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            rows={12}
            placeholder="Tempel teks di sini, atau pilih lampiran dan tekan “Pakai lampiran”…"
            className="input min-h-[200px] flex-1 resize-none leading-relaxed"
          />
          <button onClick={terjemahkan} disabled={busy || !input.trim()} className="btn btn-primary mt-3 w-full disabled:opacity-40">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {busy ? 'Menerjemahkan…' : `Terjemahkan ke ${to}`}
          </button>
        </div>

        <div className="glass flex min-h-[260px] flex-col rounded-2xl p-3">
          <div className="mb-2 flex flex-wrap items-center gap-2 text-[11px] text-zinc-500">
            <span className="font-semibold uppercase tracking-wider">Hasil · {to}</span>
            <span className="ml-auto">{output.length.toLocaleString('id-ID')} karakter</span>
            <button onClick={salin} disabled={!output} className="btn btn-ghost !px-2 !py-1 text-[10px] disabled:opacity-40">
              {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />} Salin
            </button>
          </div>
          <textarea
            value={output}
            onChange={(e) => setOutput(e.target.value)}
            rows={12}
            placeholder="Hasil terjemahan muncul di sini dan bisa disunting sebelum diunduh."
            className="input min-h-[200px] flex-1 resize-none leading-relaxed"
          />
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] uppercase tracking-wider text-zinc-500">Unduh</span>
            {([
              ['txt', 'TXT'],
              ['md', 'Markdown'],
              ['docx', 'Word'],
              ['pdf', 'PDF'],
              ['xlsx', 'Excel'],
            ] as const).map(([id, label]) => (
              <button key={id} onClick={() => void unduh(id)} disabled={!output.trim()} className="btn btn-ghost !px-2 !py-1 text-[10px] disabled:opacity-40">
                <Download className="h-3 w-3" /> {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {error && <p className="mt-3 whitespace-pre-line text-xs text-amber-300">{error}</p>}
      {note && !error && <p className="mt-3 text-xs text-teal-200">{note}</p>}
      {downloadMsg && (
        <p className={`mt-2 text-[11px] ${downloadMsg.kind === 'ok' ? 'text-emerald-300' : 'text-rose-300'}`}>{downloadMsg.text}</p>
      )}
      <StudioFileBar
        studio="translate"
        title="Studio Terjemah"
        brief={input}
        inputs={{ from, to, tone, input }}
        result={output}
        onLoad={(data) => {
          const known = applyKnownInputs({ from, to, tone, input }, data.inputs);
          setFrom(known.from || 'Indonesia');
          setTo(known.to || 'Inggris');
          setTone(safeTone(known.tone));
          setInput(known.input || data.brief || '');
          setOutput(data.result);
          setError('');
          setDownloadMsg(null);
          setNote('Proyek terjemahan dimuat: bahasa, nada, teks asli, dan hasil ikut terisi.');
          saveStudioResult('translate', data.result);
        }}
      />
      <p className="mt-2 text-[10.5px] leading-relaxed text-zinc-600">
        Hasil AI bisa keliru untuk nama, angka, atau istilah khusus — periksa lagi sebelum dipakai resmi. Teks dikirim ke penyedia AI gratis yang sama
        dengan Chat; tidak ada berkas yang diunggah ke layanan konversi.
      </p>
    </section>
  );
}
