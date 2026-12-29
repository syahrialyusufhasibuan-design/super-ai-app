'use client';

import { useEffect, useState } from 'react';
import { Check, Download, Hammer, Play, Save, Trash2 } from 'lucide-react';
import { downloadReport, safeFileName } from '@/lib/file-io';
import { usePromptSeed } from '@/lib/hooks';
import { clearStudioResult, loadStudioInputs, loadStudioResult, saveStudioInputs, saveStudioResult } from '@/lib/studio-save';
import { saveApp } from '@/lib/apps';
import { buatAplikasi, JENIS_APLIKASI, type HasilAplikasi, type JenisAplikasi } from '@/lib/bangun-aplikasi';
import type { PromptSeed } from '@/lib/types';

const STORE = 'bangunapp';

interface Tersimpan extends HasilAplikasi {
  brief: string;
}

/** Bangun Aplikasi: ubah brief menjadi aplikasi web satu berkas yang bisa dipratinjau, disimpan, dan diunduh. */
export default function BangunAplikasiStudio({
  seed,
  onSeedApplied,
}: {
  seed?: PromptSeed | null;
  onSeedApplied?: () => void;
}) {
  const [restored] = useState(() => loadStudioInputs(STORE));
  const [brief, setBrief] = useState(restored.brief ?? '');
  const [jenis, setJenis] = useState<JenisAplikasi | 'auto'>(
    restored.jenis && (restored.jenis === 'auto' || JENIS_APLIKASI.some((j) => j.id === restored.jenis))
      ? (restored.jenis as JenisAplikasi | 'auto')
      : 'auto',
  );
  const [hasil, setHasil] = useState<Tersimpan | null>(() => {
    const raw = loadStudioResult(STORE);
    if (!raw) return null;
    try {
      const data = JSON.parse(raw) as Partial<Tersimpan>;
      if (typeof data.html === 'string' && typeof data.judul === 'string' && typeof data.jenis === 'string') {
        return {
          judul: data.judul,
          jenis: data.jenis as JenisAplikasi,
          html: data.html,
          ringkasan: typeof data.ringkasan === 'string' ? data.ringkasan : '',
          kegunaan: typeof data.kegunaan === 'string' ? data.kegunaan : '',
          item: Array.isArray(data.item) ? data.item.filter((x): x is string => typeof x === 'string') : [],
          brief: typeof data.brief === 'string' ? data.brief : '',
        };
      }
    } catch {
      /* hasil lama rusak — mulai bersih */
    }
    return null;
  });
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [tersimpan, setTersimpan] = useState(false);

  usePromptSeed(seed, (text) => setBrief(text), onSeedApplied);

  useEffect(() => {
    saveStudioInputs(STORE, { brief, jenis });
  }, [brief, jenis]);

  const bangun = () => {
    if (!brief.trim()) {
      setError('Tulis brief aplikasi lebih dulu.');
      return;
    }
    try {
      const res = buatAplikasi(brief, jenis === 'auto' ? undefined : jenis);
      const next: Tersimpan = { ...res, brief };
      setHasil(next);
      saveStudioResult(STORE, JSON.stringify(next));
      setNote(`Aplikasi "${res.judul}" siap. Kegunaan dan ${res.item.length} item terlihat di pratinjau.`);
      setError('');
      setTersimpan(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Brief belum bisa diolah.');
    }
  };

  const simpanKeDaftar = () => {
    if (!hasil) return;
    saveApp({
      id: `bangunapp-${hasil.jenis}-${Date.now().toString(36)}`,
      name: hasil.judul,
      prompt: hasil.brief || brief,
      html: hasil.html,
      messages: [
        { role: 'user', content: hasil.brief || brief },
        { role: 'assistant', content: `Aplikasi "${hasil.judul}" dibuat dengan Bangun Aplikasi.` },
      ],
      updatedAt: Date.now(),
    });
    setTersimpan(true);
    setNote(`Aplikasi "${hasil.judul}" masuk ke daftar aplikasi tersimpan.`);
  };

  const unduh = () => {
    if (!hasil) return;
    downloadReport(
      `${safeFileName(hasil.judul, STORE)}.html`,
      hasil.html,
      'text/html;charset=utf-8',
      (msg) => {
        if (msg) {
          setNote(msg.text);
          if (msg.kind === 'err') setError(msg.text);
        }
      },
      'Aplikasi berhasil diunduh.',
    );
  };

  const bersihkan = () => {
    setBrief('');
    setHasil(null);
    setNote('');
    setError('');
    setTersimpan(false);
    clearStudioResult(STORE);
  };

  return (
    <section className="flex h-full min-h-0 flex-col overflow-y-auto bg-[#090B10] p-5">
      <header className="mb-4">
        <h2 className="flex items-center gap-2 text-xl font-bold text-white">
          <Hammer className="h-5 w-5 text-cyan-300" /> Bangun Aplikasi
        </h2>
        <p className="mt-1 max-w-3xl text-sm text-zinc-400">
          Tulis untuk apa aplikasinya, pilih jenis, lalu Bangun Aplikasi. Hasilnya menampilkan kegunaan, daftar item
          yang disimpan, contoh baris, formulir, pencarian, dan ekspor CSV. Pratinjau berjalan di bingkai aman.
        </p>
      </header>

      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
        <div className="glass flex min-h-[300px] flex-col rounded-2xl p-3">
          <span className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Brief</span>
          <label className="mb-2 block">
            <span className="mb-1 block text-[11px] text-zinc-500">Jenis aplikasi</span>
            <select
              value={jenis}
              onChange={(e) => setJenis(e.target.value as JenisAplikasi | 'auto')}
              aria-label="Jenis aplikasi"
              className="input w-full text-xs"
            >
              <option value="auto">Deteksi otomatis dari brief</option>
              {JENIS_APLIKASI.map((j) => (
                <option key={j.id} value={j.id} title={j.hint}>
                  {j.label}
                </option>
              ))}
            </select>
          </label>
          {jenis !== 'auto' && (
            <div className="mb-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-[11px] leading-relaxed text-zinc-400">
              <p>
                <span className="font-semibold text-cyan-200">Kegunaan.</span>{' '}
                {JENIS_APLIKASI.find((j) => j.id === jenis)?.kegunaan}
              </p>
              <p className="mt-1">
                <span className="font-semibold text-cyan-200">Item.</span>{' '}
                {JENIS_APLIKASI.find((j) => j.id === jenis)
                  ?.kolom.map((k) => k.label)
                  .join(' · ')}
              </p>
            </div>
          )}
          <textarea
            value={brief}
            onChange={(e) => setBrief(e.target.value)}
            rows={8}
            placeholder="Contoh: aplikasi kasir untuk warung kopi dengan harga dan stok"
            className="input min-h-[160px] flex-1 resize-none leading-relaxed"
            aria-label="Brief bangun aplikasi"
          />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button onClick={bangun} disabled={!brief.trim()} className="btn btn-primary flex-1 disabled:opacity-40">
              <Play className="h-4 w-4" /> Bangun aplikasi
            </button>
            {hasil && (
              <button
                onClick={simpanKeDaftar}
                className="btn btn-ghost text-xs text-zinc-300"
                title="Simpan agar muncul di AI Tool Manager"
              >
                {tersimpan ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Save className="h-3.5 w-3.5" />} Simpan
              </button>
            )}
            {hasil && (
              <button onClick={unduh} className="btn btn-ghost text-xs text-zinc-300">
                <Download className="h-3.5 w-3.5" /> Unduh HTML
              </button>
            )}
            {(brief || hasil) && (
              <button onClick={bersihkan} className="btn btn-ghost text-xs text-zinc-400 hover:text-rose-300">
                <Trash2 className="h-3.5 w-3.5" /> Bersihkan
              </button>
            )}
          </div>
        </div>

        <div className="glass flex min-h-[320px] flex-col rounded-2xl p-3">
          <div className="mb-2 flex flex-wrap items-center gap-2 text-[11px] text-zinc-500">
            <span className="font-semibold uppercase tracking-wider">Pratinjau aplikasi</span>
            {hasil && <span className="truncate text-zinc-400">{hasil.judul}</span>}
          </div>
          {hasil && (hasil.kegunaan || hasil.item.length > 0) && (
            <div className="mb-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs leading-relaxed text-zinc-300">
              {hasil.kegunaan && (
                <p>
                  <span className="font-semibold text-cyan-200">Kegunaan.</span> {hasil.kegunaan}
                </p>
              )}
              {hasil.item.length > 0 && (
                <p className={hasil.kegunaan ? 'mt-1' : undefined}>
                  <span className="font-semibold text-cyan-200">Item.</span> {hasil.item.join(' · ')}
                </p>
              )}
            </div>
          )}
          {hasil ? (
            <iframe
              data-testid="bangunapp-frame"
              title="Pratinjau aplikasi hasil Bangun Aplikasi"
              sandbox="allow-scripts allow-forms allow-modals"
              srcDoc={hasil.html}
              className="min-h-[360px] flex-1 rounded-xl border border-white/10 bg-white"
            />
          ) : (
            <div className="flex min-h-[300px] flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-white/10 px-4 text-center">
              <Hammer className="h-5 w-5 text-zinc-600" />
              <p className="mt-2 max-w-[300px] text-[11px] leading-relaxed text-zinc-500">
                Tulis brief di kiri lalu tekan Bangun aplikasi. Pratinjau langsung tampil di sini dan bisa diunduh
                sebagai satu berkas HTML.
              </p>
            </div>
          )}
        </div>
      </div>

      {error && (
        <p role="alert" className="mt-3 whitespace-pre-line text-xs text-amber-300">
          {error}
        </p>
      )}
      {note && !error && <p className="mt-3 text-xs text-teal-200">{note}</p>}
    </section>
  );
}
