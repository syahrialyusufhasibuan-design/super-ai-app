'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Eye,
  FileText,
  History,
  Loader2,
  Play,
  RotateCcw,
  Shuffle,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { downloadReport, safeFileName } from '@/lib/file-io';
import { usePromptSeed } from '@/lib/hooks';
import { clearStudioResult, loadStudioInputs, loadStudioResult, saveStudioInputs, saveStudioResult } from '@/lib/studio-save';
import {
  bandingkanPaket,
  buatKreatif,
  CREATIVE_MODES,
  CREATIVE_NOVE,
  papanKonsepHtml,
  type CreativeMode,
  type CreativeNada,
} from '@/lib/creative-studio';
import type { PromptSeed } from '@/lib/types';

const STORE = 'creative';
const RIWAYAT_KEY = 'superai.creative.riwayat.v1';
const MAKS_RIWAYAT = 20;

interface RiwayatIde {
  id: string;
  judul: string;
  brief: string;
  mode: CreativeMode;
  nada: CreativeNada;
  output: string;
  at: number;
}

function bacaRiwayat(): RiwayatIde[] {
  try {
    const raw = localStorage.getItem(RIWAYAT_KEY);
    const data = raw ? (JSON.parse(raw) as unknown) : [];
    if (!Array.isArray(data)) return [];
    return data.filter(
      (r): r is RiwayatIde =>
        Boolean(r) &&
        typeof r.id === 'string' &&
        typeof r.judul === 'string' &&
        typeof r.brief === 'string' &&
        typeof r.output === 'string' &&
        typeof r.at === 'number',
    );
  } catch {
    return [];
  }
}

function simpanRiwayat(list: RiwayatIde[]): void {
  try {
    localStorage.setItem(RIWAYAT_KEY, JSON.stringify(list.slice(0, MAKS_RIWAYAT)));
  } catch {
    /* penyimpanan peramban diblokir — riwayat tetap tampil di layar */
  }
}

/** Studio Creative: ubah brief menjadi paket ide kreatif lokal dan papan konsep yang bisa dirender. */
export default function CreativeStudio({
  seed,
  onSeedApplied,
}: {
  seed?: PromptSeed | null;
  onSeedApplied?: () => void;
}) {
  const [restored] = useState(() => loadStudioInputs(STORE));
  const [brief, setBrief] = useState(restored.brief ?? '');
  const [mode, setMode] = useState<CreativeMode>(
    CREATIVE_MODES.some((m) => m.id === restored.mode) ? (restored.mode as CreativeMode) : 'lengkap',
  );
  const [nada, setNada] = useState<CreativeNada>(
    CREATIVE_NOVE.some((n) => n.id === restored.nada) ? (restored.nada as CreativeNada) : 'santai',
  );
  const [variasi, setVariasi] = useState(0);
  const [riwayat, setRiwayat] = useState<RiwayatIde[]>(() => bacaRiwayat());
  const [pilihBanding, setPilihBanding] = useState<string[]>([]);
  const [result, setResult] = useState(() => loadStudioResult(STORE) ?? '');
  const [judul, setJudul] = useState('Papan Konsep Kreatif');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [lihatPapan, setLihatPapan] = useState(true);
  const [downloadMsg, setDownloadMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const hasilTerakhir = useRef('');

  usePromptSeed(seed, (text) => setBrief(text), onSeedApplied);

  useEffect(() => {
    saveStudioInputs(STORE, { brief, mode, nada });
  }, [brief, mode, nada]);

  useEffect(() => {
    if (result.trim()) saveStudioResult(STORE, result);
    else clearStudioResult(STORE);
  }, [result]);

  const papan = useMemo(() => {
    if (!result.trim()) return '';
    const judulPapan = (judul || 'Papan Konsep Kreatif').trim();
    return papanKonsepHtml(judulPapan, result);
  }, [result, judul]);

  const catatRiwayat = (output: string, judulPapan: string, briefDipakai: string, modeDipakai: CreativeMode, nadaDipakai: CreativeNada) => {
    setRiwayat((prev) => {
      if (prev[0]?.output === output && prev[0]?.brief === briefDipakai) return prev;
      const next: RiwayatIde[] = [
        { id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`, judul: judulPapan, brief: briefDipakai, mode: modeDipakai, nada: nadaDipakai, output, at: Date.now() },
        ...prev,
      ].slice(0, MAKS_RIWAYAT);
      simpanRiwayat(next);
      return next;
    });
  };

  const jalankan = () => {
    if (!brief.trim()) {
      setError('Tulis brief atau topik lebih dulu.');
      return;
    }
    try {
      const res = buatKreatif(brief, mode, nada, variasi);
      setResult(res.output);
      setNote(res.note);
      setError('');
      setDownloadMsg(null);
      const barisJudul = res.output.split('\n')[0].replace(/^#\s+/, '').trim();
      if (barisJudul) setJudul(barisJudul);
      catatRiwayat(res.output, barisJudul || 'Papan Konsep Kreatif', brief.trim(), mode, nada);
      hasilTerakhir.current = res.output;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Brief belum bisa diolah.');
    }
  };

  const acakUlang = () => {
    if (!brief.trim()) {
      setError('Tulis brief atau topik lebih dulu.');
      return;
    }
    const next = variasi + 1;
    setVariasi(next);
    const res = buatKreatif(brief, mode, nada, next);
    setResult(res.output);
    setNote('Variasi ide baru dibuat dari brief yang sama.');
    setError('');
    setDownloadMsg(null);
    const barisJudul = res.output.split('\n')[0].replace(/^#\s+/, '').trim();
    if (barisJudul) setJudul(barisJudul);
    catatRiwayat(res.output, barisJudul || 'Papan Konsep Kreatif', brief.trim(), mode, nada);
  };

  const pulihkanRiwayat = (item: RiwayatIde) => {
    setBrief(item.brief);
    setMode(item.mode);
    setNada(item.nada);
    setVariasi(0);
    setResult(item.output);
    setJudul(item.judul || 'Papan Konsep Kreatif');
    setLihatPapan(true);
    setNote(`Paket ide "${item.judul}" dipulihkan dari riwayat.`);
    setError('');
    setDownloadMsg(null);
    hasilTerakhir.current = item.output;
  };

  const hapusRiwayat = (id: string) => {
    setRiwayat((prev) => {
      const next = prev.filter((r) => r.id !== id);
      simpanRiwayat(next);
      return next;
    });
    setPilihBanding((prev) => prev.filter((x) => x !== id));
  };

  // Centang riwayat untuk dibandingkan; maksimal dua, centang ketiga mengganti yang paling lama dipilih.
  const toggleBanding = (id: string) => {
    setPilihBanding((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 2) return [prev[1], id];
      return [...prev, id];
    });
  };

  const duaBanding = useMemo(() => {
    const kiri = riwayat.find((r) => r.id === pilihBanding[0]);
    const kanan = riwayat.find((r) => r.id === pilihBanding[1]);
    return kiri && kanan ? { kiri, kanan, hasil: bandingkanPaket(kiri.output, kanan.output) } : null;
  }, [riwayat, pilihBanding]);

  const bersihkan = () => {
    setBrief('');
    setResult('');
    setNote('');
    setError('');
    setDownloadMsg(null);
    clearStudioResult(STORE);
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

  const unduh = (jenis: 'txt' | 'md' | 'json' | 'html') => {
    if (!result.trim()) return setError('Buat ide dulu sebelum mengunduh.');
    setError('');
    setDownloadMsg(null);
    const aman = safeFileName(brief.slice(0, 40) || 'ide-kreatif', STORE);
    if (jenis === 'txt') {
      downloadReport(`${aman}-creative.txt`, result, 'text/plain;charset=utf-8', setDownloadMsg, 'Hasil berhasil diunduh.');
    } else if (jenis === 'md') {
      downloadReport(`${aman}-creative.md`, result, 'text/markdown;charset=utf-8', setDownloadMsg, 'Hasil berhasil diunduh.');
    } else if (jenis === 'html') {
      downloadReport(
        `${aman}-papan-konsep.html`,
        papan || papanKonsepHtml('Papan Konsep Kreatif', result),
        'text/html;charset=utf-8',
        setDownloadMsg,
        'Papan konsep berhasil diunduh.',
      );
    } else {
      const data = JSON.stringify({ studio: STORE, brief, mode, nada, result }, null, 2);
      downloadReport(`${aman}-creative.json`, data, 'application/json', setDownloadMsg, 'Hasil berhasil diunduh.');
    }
  };

  return (
    <section className="flex h-full min-h-0 flex-col overflow-y-auto bg-[#090B10] p-5">
      <header className="mb-4">
        <h2 className="flex items-center gap-2 text-xl font-bold text-white">
          <Sparkles className="h-5 w-5 text-fuchsia-300" /> Studio Creative
        </h2>
        <p className="mt-1 max-w-3xl text-sm text-zinc-400">
          Ubah satu brief menjadi paket ide kreatif: big idea, konsep kampanye, alternatif nama, tagline, ide
          konten, dan moodboard. Semua dibuat di perangkat tanpa kuota, lalu bisa dipratinjau sebagai papan konsep
          dan diunduh.
        </p>
      </header>

      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-2">
        <div className="glass flex min-h-[300px] flex-col rounded-2xl p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500">
            <span className="font-semibold uppercase tracking-wider">Brief</span>
            <div className="flex flex-wrap items-center gap-1.5">
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as CreativeMode)}
                className="input !w-auto !py-1 text-[11px]"
                aria-label="Jenis keluaran kreatif"
              >
                {CREATIVE_MODES.map((m) => (
                  <option key={m.id} value={m.id} title={m.hint}>
                    {m.label}
                  </option>
                ))}
              </select>
              <select
                value={nada}
                onChange={(e) => setNada(e.target.value as CreativeNada)}
                className="input !w-auto !py-1 text-[11px]"
                aria-label="Nada bahasa"
              >
                {CREATIVE_NOVE.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <p className="mb-2 text-[11px] text-zinc-500">
            {CREATIVE_MODES.find((m) => m.id === mode)?.hint}
          </p>
          <textarea
            value={brief}
            onChange={(e) => setBrief(e.target.value)}
            rows={12}
            placeholder="Contoh: kopi susu gula aren untuk karyawan kantor, ingin terasa hangat dan cepat"
            className="input min-h-[200px] flex-1 resize-none leading-relaxed"
            aria-label="Brief Studio Creative"
          />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button onClick={jalankan} disabled={!brief.trim()} className="btn btn-primary flex-1 disabled:opacity-40">
              <Play className="h-4 w-4" /> Buat ide kreatif
            </button>
            <button
              onClick={acakUlang}
              disabled={!brief.trim()}
              className="btn btn-ghost text-xs text-zinc-300 disabled:opacity-40"
              title="Buat variasi lain dari brief yang sama"
            >
              <Shuffle className="h-3.5 w-3.5" /> Variasi lain
            </button>
            {(brief || result) && (
              <button onClick={bersihkan} className="btn btn-ghost text-xs text-zinc-400 hover:text-rose-300">
                <Trash2 className="h-3.5 w-3.5" /> Bersihkan
              </button>
            )}
          </div>
        </div>

        <div className="glass flex min-h-[300px] flex-col rounded-2xl p-3">
          <div className="mb-2 flex flex-wrap items-center gap-2 text-[11px] text-zinc-500">
            <span className="font-semibold uppercase tracking-wider">Hasil</span>
            <span className="ml-auto">{result.length.toLocaleString('id-ID')} karakter</span>
            <button
              onClick={() => setLihatPapan((v) => !v)}
              disabled={!result.trim()}
              className="btn btn-ghost !px-2 !py-1 text-[10px] disabled:opacity-40"
            >
              {lihatPapan ? <FileText className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
              {lihatPapan ? 'Lihat teks' : 'Lihat papan konsep'}
            </button>
            <button onClick={salin} disabled={!result} className="btn btn-ghost !px-2 !py-1 text-[10px] disabled:opacity-40">
              {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />} Salin
            </button>
          </div>

          {lihatPapan && papan ? (
            <iframe
              data-testid="creative-board-frame"
              title="Papan konsep Studio Creative"
              sandbox=""
              srcDoc={papan}
              className="min-h-[320px] flex-1 rounded-xl border border-white/10 bg-white"
            />
          ) : (
            <textarea
              value={result}
              onChange={(e) => setResult(e.target.value)}
              rows={12}
              placeholder="Hasil ide kreatif muncul di sini dan bisa disunting sebelum diunduh."
              className="input min-h-[200px] flex-1 resize-none font-mono text-[12px] leading-relaxed"
              aria-label="Hasil Studio Creative"
              spellCheck={false}
            />
          )}

          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] uppercase tracking-wider text-zinc-500">Unduh</span>
            {(
              [
                ['txt', 'TXT'],
                ['md', 'Markdown'],
                ['json', 'JSON'],
                ['html', 'Papan HTML'],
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
          </div>
        </div>
      </div>

      <section aria-label="Riwayat paket ide" className="glass mt-4 rounded-2xl p-3">
        <div className="mb-2 flex flex-wrap items-center gap-2 text-[11px] text-zinc-500">
          <History className="h-3.5 w-3.5" />
          <span className="font-semibold uppercase tracking-wider">Riwayat paket ide</span>
          <span className="ml-auto">{riwayat.length} tersimpan</span>
        </div>
        {riwayat.length === 0 ? (
          <p className="text-[11px] text-zinc-600">
            Setiap paket ide yang dibuat tersimpan otomatis di sini, hingga {MAKS_RIWAYAT} paket terakhir.
          </p>
        ) : (
          <ul className="max-h-56 space-y-1 overflow-y-auto">
            {riwayat.map((item) => (
              <li
                key={item.id}
                data-testid="creative-history-item"
                className="flex flex-wrap items-center gap-2 rounded-lg px-2 py-1.5 text-[11px] text-zinc-300 hover:bg-white/5"
              >
                <span className="min-w-0 flex-1 truncate" title={item.judul}>
                  {item.judul}
                  <span className="ml-2 text-[10px] text-zinc-500">
                    {CREATIVE_MODES.find((m) => m.id === item.mode)?.label ?? item.mode} ·{' '}
                    {CREATIVE_NOVE.find((n) => n.id === item.nada)?.label ?? item.nada} ·{' '}
                    {new Date(item.at).toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' })}
                  </span>
                </span>
                <label className="flex cursor-pointer items-center gap-1 text-[10px] text-zinc-400">
                  <input
                    type="checkbox"
                    checked={pilihBanding.includes(item.id)}
                    onChange={() => toggleBanding(item.id)}
                    aria-label={`Pilih ${item.judul} untuk dibandingkan`}
                    className="h-3 w-3 accent-fuchsia-500"
                  />
                  Bandingkan
                </label>
                <button
                  type="button"
                  onClick={() => pulihkanRiwayat(item)}
                  aria-pressed={result === item.output}
                  className="btn btn-ghost !px-2 !py-1 text-[10px] text-zinc-300"
                >
                  <RotateCcw className="h-3 w-3" /> Pulihkan
                </button>
                <button
                  type="button"
                  onClick={() => hapusRiwayat(item.id)}
                  aria-label={`Hapus riwayat ${item.judul}`}
                  className="rounded p-1 text-zinc-500 hover:bg-white/10 hover:text-rose-300"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </li>
            ))}
          </ul>
        )}
        {duaBanding && (
          <div data-testid="creative-compare" className="mt-3 rounded-xl border border-white/10 bg-black/25 p-3">
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="font-semibold uppercase tracking-wider text-zinc-400">Bandingkan paket ide</span>
              <span data-testid="compare-ringkasan" className="text-zinc-500">
                {duaBanding.hasil.sama} baris sama · {duaBanding.hasil.hanyaKiri} baris hanya di kiri · {duaBanding.hasil.hanyaKanan} baris hanya di kanan
              </span>
              <button
                type="button"
                onClick={() => setPilihBanding([])}
                className="btn btn-ghost ml-auto !px-2 !py-1 text-[10px] text-zinc-400"
              >
                Tutup perbandingan
              </button>
            </div>
            <div className="mt-2 grid gap-3 lg:grid-cols-2">
              {([
                ['kiri', duaBanding.kiri, duaBanding.hasil.kiri],
                ['kanan', duaBanding.kanan, duaBanding.hasil.kanan],
              ] as const).map(([sisi, item, baris]) => (
                <div key={sisi} data-testid={`compare-${sisi}`} className="min-w-0 rounded-lg border border-white/10 bg-[#070A10] p-2">
                  <p className="truncate text-[11px] font-semibold text-zinc-200" title={item.judul}>
                    {sisi === 'kiri' ? 'Kiri' : 'Kanan'}: {item.judul}
                  </p>
                  <p className="truncate text-[10px] text-zinc-500">
                    Brief: {item.brief} · {CREATIVE_NOVE.find((n) => n.id === item.nada)?.label ?? item.nada}
                  </p>
                  <div className="mt-1 max-h-64 overflow-auto font-mono text-[10.5px] leading-relaxed">
                    {baris.map((b, i) =>
                      b.teks.trim() ? (
                        <div
                          key={i}
                          data-beda={b.beda ? '1' : '0'}
                          className={`whitespace-pre-wrap break-words rounded px-1 ${b.beda ? 'bg-amber-400/10 text-amber-100' : 'text-zinc-400'}`}
                        >
                          {b.teks}
                        </div>
                      ) : (
                        <div key={i} className="h-1.5" />
                      ),
                    )}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => pulihkanRiwayat(item)}
                      className="btn btn-ghost !px-2 !py-1 text-[10px] text-zinc-300"
                    >
                      <RotateCcw className="h-3 w-3" /> Pulihkan {sisi}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {error && (
        <p role="alert" className="mt-3 whitespace-pre-line text-xs text-amber-300">
          {error}
        </p>
      )}
      {note && !error && <p className="mt-3 text-xs text-teal-200">{note}</p>}
      {downloadMsg && (
        <p className={`mt-2 text-[11px] ${downloadMsg.kind === 'ok' ? 'text-emerald-300' : 'text-rose-300'}`}>{downloadMsg.text}</p>
      )}
      {mode === 'lengkap' && !result && (
        <p className="mt-3 flex items-center gap-2 text-[11px] text-zinc-500">
          <Loader2 className="hidden h-3.5 w-3.5 animate-spin" /> Isi brief lalu tekan Buat ide kreatif. Tidak ada data
          yang dikirim ke luar perangkat.
        </p>
      )}
    </section>
  );
}
