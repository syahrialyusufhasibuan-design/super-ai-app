'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  AlignLeft,
  Braces,
  Captions,
  Check,
  Copy,
  Crown,
  Download,
  Globe,
  ListTree,
  Map as MapIcon,
  Megaphone,
  Palette,
  Play,
  Quote,
  Table2,
  Trash2,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { downloadReport, safeFileName } from '@/lib/file-io';
import { usePromptSeed } from '@/lib/hooks';
import {
  applyKnownInputs,
  clearStudioResult,
  loadStudioInputsWith,
  loadStudioResult,
  saveStudioInputs,
  saveStudioResult,
} from '@/lib/studio-save';
import { defaultToolOption, runTool, toolOptions, type ToolStudioId } from '@/lib/tool-studio';
import { hasFeature } from '@/lib/plan';
import type { PlanId, PromptSeed } from '@/lib/types';
import StudioFileBar from '@/components/StudioFileBar';
import { WorkspaceAttachmentDock } from '@/components/WorkspaceAttachments';
import AttachmentUseButton from '@/components/AttachmentUseButton';

export interface ToolStudioMeta {
  id: ToolStudioId;
  title: string;
  subtitle: string;
  placeholder: string;
  actionLabel: string;
  icon: LucideIcon;
  iconClass: string;
}

/** Sepuluh studio lokal baru, satu per folder Sidebar. */
export const TOOL_STUDIOS: ToolStudioMeta[] = [
  {
    id: 'ringkas',
    title: 'Studio Ringkas & Poin',
    subtitle: 'Ringkas teks atau laporan panjang menjadi inti, poin penting, angka penting, dan statistik. Jalan di perangkat tanpa kuota.',
    placeholder: 'Tempel teks atau laporan panjang di sini…',
    actionLabel: 'Ringkas teks',
    icon: AlignLeft,
    iconClass: 'text-amber-300',
  },
  {
    id: 'headline',
    title: 'Studio Variasi Headline',
    subtitle: 'Buat 10 variasi headline iklan untuk kanal berbeda dari satu deskripsi produk. Lokal dan langsung bisa dipakai.',
    placeholder: 'Tulis produk atau layanan, mis. kopi susu gula aren untuk karyawan kantor',
    actionLabel: 'Buat headline',
    icon: Megaphone,
    iconClass: 'text-orange-300',
  },
  {
    id: 'seo',
    title: 'Studio Meta SEO',
    subtitle: 'Susun meta title, meta description, slug, kata kunci, tag Open Graph, dan JSON-LD dari judul dan deskripsi halaman.',
    placeholder: 'Judul halaman | deskripsi singkat halaman…',
    actionLabel: 'Susun meta SEO',
    icon: Globe,
    iconClass: 'text-sky-300',
  },
  {
    id: 'json',
    title: 'Studio JSON Rapikan',
    subtitle: 'Rapikan, padatkan, atau ubah JSON menjadi tipe TypeScript. JSON rusak dilaporkan dengan pesan yang jelas.',
    placeholder: 'Tempel JSON di sini, mis. {"nama":"SuperAI","fitur":["chat","gambar"]}',
    actionLabel: 'Olah JSON',
    icon: Braces,
    iconClass: 'text-lime-300',
  },
  {
    id: 'srt',
    title: 'Studio Subtitle SRT',
    subtitle: 'Ubah naskah atau transkrip menjadi subtitle SRT atau WebVTT dengan pembagian baris dan waktu yang wajar.',
    placeholder: 'Tempel naskah atau transkrip video di sini…',
    actionLabel: 'Buat subtitle',
    icon: Captions,
    iconClass: 'text-rose-300',
  },
  {
    id: 'palet',
    title: 'Studio Palet Warna',
    subtitle: 'Buat skala warna 50–900, cek kontras teks, dan salin CSS variables. Tulis hex atau nama suasana.',
    placeholder: 'Tulis warna hex, mis. #2563EB #F59E0B, atau nama suasana: kopi hangat',
    actionLabel: 'Susun palet',
    icon: Palette,
    iconClass: 'text-fuchsia-300',
  },
  {
    id: 'level',
    title: 'Studio Peta Level',
    subtitle: 'Rancang peta level game berbasis teks dengan jalur tembus, koin, dan tilemap JSON. Hasil sama untuk tema yang sama.',
    placeholder: 'Tulis tema level, mis. desa sawah dengan sungai dan jembatan',
    actionLabel: 'Buat peta',
    icon: MapIcon,
    iconClass: 'text-emerald-300',
  },
  {
    id: 'tabel',
    title: 'Studio Tabel CSV',
    subtitle: 'Ubah CSV atau TSV menjadi JSON, tabel Markdown, atau ringkasan kolom berisi angka penting. Jalan di perangkat.',
    placeholder: 'Tempel CSV/TSV, baris pertama nama kolom…',
    actionLabel: 'Olah tabel',
    icon: Table2,
    iconClass: 'text-cyan-300',
  },
  {
    id: 'daftar',
    title: 'Studio Daftar Isi',
    subtitle: 'Susun daftar isi bertingkat dan bertaut dari judul Markdown. Bisa untuk Markdown, teks bernomor, atau HTML.',
    placeholder: 'Tempel Markdown dengan judul #, ##, ###…',
    actionLabel: 'Susun daftar isi',
    icon: ListTree,
    iconClass: 'text-blue-300',
  },
  {
    id: 'sitasi',
    title: 'Studio Sitasi',
    subtitle: 'Rapikan daftar rujukan menjadi format APA, MLA, atau IEEE. Satu rujukan per baris, tanpa mengarang sumber.',
    placeholder: 'Satu rujukan per baris: Penulis | Tahun | Judul | Penerbit atau URL',
    actionLabel: 'Format sitasi',
    icon: Quote,
    iconClass: 'text-violet-300',
  },
];


export default function ToolStudio({
  meta,
  seed,
  onSeedApplied,
  plan = 'free',
}: {
  meta: ToolStudioMeta;
  seed?: PromptSeed | null;
  onSeedApplied?: () => void;
  plan?: PlanId;
}) {
  const { id, title, subtitle, placeholder, actionLabel, icon: Icon, iconClass } = meta;
  const proLanjutan = hasFeature(plan, 'eksporLanjutan');
  const options = toolOptions(id);
  const [restored] = useState(() => loadStudioInputsWith(id, { input: '', option: defaultToolOption(id) }));
  const [input, setInput] = useState(restored.input);
  const [option, setOption] = useState(options.some((o) => o.id === restored.option) ? restored.option : defaultToolOption(id));
  const [result, setResult] = useState(() => loadStudioResult(id) ?? '');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [downloadMsg, setDownloadMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [exporting, setExporting] = useState(false);

  usePromptSeed(seed, (text) => setInput(text), onSeedApplied);

  useEffect(() => {
    saveStudioInputs(id, { input, option });
  }, [id, input, option]);

  useEffect(() => {
    if (result.trim()) saveStudioResult(id, result);
    else clearStudioResult(id);
  }, [id, result]);

  const jalankan = () => {
    if (!input.trim()) {
      setError('Isi kolom masukan lebih dulu.');
      return;
    }
    try {
      const res = runTool(id, input, option);
      setResult(res.output);
      setNote(res.note);
      setError('');
      setDownloadMsg(null);
    } catch (e) {
      setNote('');
      setError(e instanceof Error ? e.message : 'Masukan belum bisa diolah.');
    }
  };

  const bersihkan = () => {
    setInput('');
    setResult('');
    setNote('');
    setError('');
    setDownloadMsg(null);
    clearStudioResult(id);
  };

  const salin = () => {
    if (!result) return;
    navigator.clipboard
      ?.writeText(result)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1400);
      })
      .catch(() => setError('Browser menolak akses papan klip — blok teks hasil lalu salin manual.'));
  };

  /** Ekspor Word/PDF adalah fitur Pro; memakai mesin File Forge lokal. */
  const unduhLanjutan = async (jenis: 'docx' | 'pdf') => {
    if (!result.trim()) return setError('Proses masukan dulu sebelum mengunduh.');
    if (!proLanjutan) {
      setError('Ekspor Word (.docx) dan PDF adalah fitur Pro. Buka Pengaturan → Paket Gratis & Pro lalu aktifkan lisensi Pro untuk membukanya. Ekspor TXT, Markdown, dan JSON tetap gratis.');
      setDownloadMsg(null);
      return;
    }
    setError('');
    setDownloadMsg(null);
    setExporting(true);
    try {
      const { forge, TARGETS } = await import('@/lib/file-forge');
      const target = TARGETS.markdown.find((t) => t.id === jenis);
      if (!target) throw new Error('Format ekspor tidak tersedia.');
      const aman = safeFileName(input.slice(0, 40) || title, id);
      const md = `# ${title}\n\n${result}`;
      const hasil = await forge(new File([md], `${aman}-${id}.md`, { type: 'text/markdown' }), target);
      const bytes = new Uint8Array(await hasil.blob.arrayBuffer());
      downloadReport(`${aman}-${id}.${target.ext}`, bytes, hasil.blob.type || target.mime, setDownloadMsg, `Hasil ${target.label} berhasil diunduh.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Ekspor gagal.');
    } finally {
      setExporting(false);
    }
  };

  const unduh = (jenis: 'txt' | 'md' | 'json') => {
    if (!result.trim()) return setError('Proses masukan dulu sebelum mengunduh.');
    setError('');
    setDownloadMsg(null);
    const aman = safeFileName(input.slice(0, 40) || title, id);
    if (jenis === 'txt') {
      downloadReport(`${aman}-${id}.txt`, result, 'text/plain;charset=utf-8', setDownloadMsg, 'Hasil berhasil diunduh.');
    } else if (jenis === 'md') {
      downloadReport(`${aman}-${id}.md`, `# ${title}\n\n${result}`, 'text/markdown;charset=utf-8', setDownloadMsg, 'Hasil berhasil diunduh.');
    } else {
      const data = JSON.stringify({ studio: id, title, input, option, result }, null, 2);
      downloadReport(`${aman}-${id}.json`, data, 'application/json', setDownloadMsg, 'Hasil berhasil diunduh.');
    }
  };

  return (
    <section className="flex h-full min-h-0 flex-col overflow-y-auto bg-[#090B10] p-5">
      <WorkspaceAttachmentDock inline title={`Lampiran ${title}`} />
      <header className="mb-4">
        <h2 className="flex items-center gap-2 text-xl font-bold text-white">
          <Icon className={`h-5 w-5 ${iconClass}`} /> {title}
        </h2>
        <p className="mt-1 max-w-3xl text-sm text-zinc-400">{subtitle}</p>
      </header>

      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-2">
        <div className="glass flex min-h-[260px] flex-col rounded-2xl p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500">
            <span className="font-semibold uppercase tracking-wider">Masukan</span>
            <div className="flex flex-wrap items-center gap-1.5">
              {options.length > 1 && (
                <select
                  value={option}
                  onChange={(e) => setOption(e.target.value)}
                  className="input !w-auto !py-1 text-[11px]"
                  aria-label="Pilihan keluaran"
                >
                  {options.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </select>
              )}
              <AttachmentUseButton
                onlyText
                max={60_000}
                onUse={(text) => {
                  setInput(text);
                  setError('');
                }}
                onUsed={(count) => setNote(`Teks dari ${count} lampiran dimuat (maks. 60.000 karakter).`)}
              />
            </div>
          </div>
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            rows={12}
            placeholder={placeholder}
            className="input min-h-[200px] flex-1 resize-none leading-relaxed"
            aria-label={`Masukan ${title}`}
          />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button onClick={jalankan} disabled={!input.trim()} className="btn btn-primary flex-1 disabled:opacity-40">
              <Play className="h-4 w-4" /> {actionLabel}
            </button>
            {(input || result) && (
              <button onClick={bersihkan} className="btn btn-ghost text-xs text-zinc-400 hover:text-rose-300">
                <Trash2 className="h-3.5 w-3.5" /> Bersihkan
              </button>
            )}
          </div>
        </div>

        <div className="glass flex min-h-[260px] flex-col rounded-2xl p-3">
          <div className="mb-2 flex flex-wrap items-center gap-2 text-[11px] text-zinc-500">
            <span className="font-semibold uppercase tracking-wider">Hasil</span>
            <span className="ml-auto">{result.length.toLocaleString('id-ID')} karakter</span>
            <button onClick={salin} disabled={!result} className="btn btn-ghost !px-2 !py-1 text-[10px] disabled:opacity-40">
              {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />} Salin
            </button>
          </div>
          <textarea
            value={result}
            onChange={(e) => setResult(e.target.value)}
            rows={12}
            placeholder="Hasil muncul di sini dan bisa disunting sebelum diunduh."
            className="input min-h-[200px] flex-1 resize-none font-mono text-[12px] leading-relaxed"
            aria-label={`Hasil ${title}`}
            spellCheck={false}
          />
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] uppercase tracking-wider text-zinc-500">Unduh</span>
            {(
              [
                ['txt', 'TXT'],
                ['md', 'Markdown'],
                ['json', 'JSON'],
              ] as const
            ).map(([jenis, label]) => (
              <button
                key={jenis}
                onClick={() => unduh(jenis)}
                disabled={!result.trim()}
                className="btn btn-ghost !px-2 !py-1 text-[10px] disabled:opacity-40"
              >
                <Download className="h-3 w-3" /> {label}
              </button>
            ))}
            {(
              [
                ['docx', 'Word'],
                ['pdf', 'PDF'],
              ] as const
            ).map(([jenis, label]) => (
              <button
                key={jenis}
                onClick={() => void unduhLanjutan(jenis)}
                disabled={!result.trim() || exporting}
                className={`btn btn-ghost !px-2 !py-1 text-[10px] disabled:opacity-40 ${proLanjutan ? '!text-amber-200' : '!text-zinc-500'}`}
                title={proLanjutan ? `Ekspor ${label} (Pro)` : `Ekspor ${label} — fitur Pro`}
              >
                <Crown className="h-3 w-3" /> {label} {proLanjutan ? '' : '· Pro'}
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
        studio={id}
        title={title}
        brief={input.slice(0, 2000)}
        inputs={{ input, option }}
        result={result}
        onLoad={(data) => {
          const known = applyKnownInputs({ input, option }, data.inputs);
          setInput(known.input || data.brief || '');
          setOption(options.some((o) => o.id === known.option) ? known.option : defaultToolOption(id));
          setResult(data.result);
          setNote('Berkas proyek dimuat: masukan, pilihan, dan hasil ikut terisi.');
          setError('');
          setDownloadMsg(null);
          saveStudioResult(id, data.result);
        }}
      />
      <p className="mt-2 text-[10.5px] leading-relaxed text-zinc-600">
        Semua proses berjalan lokal di peramban ini. Tidak ada data yang dikirim ke layanan luar. Periksa lagi hasil sebelum dipakai resmi.
      </p>
    </section>
  );
}
