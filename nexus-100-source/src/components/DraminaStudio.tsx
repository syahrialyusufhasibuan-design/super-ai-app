'use client';

import { useEffect, useRef, useState } from 'react';
import { Clapperboard, Loader2, Sparkles, Trash2 } from 'lucide-react';
import { usePromptSeed } from '@/lib/hooks';
import { useStudioSendResult } from '@/components/SendToServiceBar';
import { WorkspaceAttachmentDock } from '@/components/WorkspaceAttachments';
import AttachmentUseButton from '@/components/AttachmentUseButton';
import { clearStudioResult, loadStudioInputsWith, loadStudioResult, saveStudioInputs, saveStudioResult } from '@/lib/studio-save';
import { useStudioUndo } from '@/lib/studio-undo';
import { quickText } from '@/lib/providers';
import StudioPresetBar from '@/components/StudioPresetBar';
import type { PromptSeed, Settings } from '@/lib/types';

const FORMAT_DRAMA = ['Dracin', 'Drakor', 'Sinetron', 'Web Series'];

export default function DraminaStudio({
  settings,
  seed,
  onSeedApplied,
}: {
  settings: Settings;
  seed?: PromptSeed | null;
  onSeedApplied?: () => void;
}) {
  const [input, setInput] = useState('');
  const [format, setFormat] = useState('Dracin');
  const [duration, setDuration] = useState('');
  const [result, setResult] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const aiAbort = useRef<AbortController | null>(null);
  const { pushUndo } = useStudioUndo();

  usePromptSeed(seed, (t) => setInput(t), onSeedApplied);

  useStudioSendResult({ studio: 'dramina', title: 'Naskah Drama Dramina AI', content: result });

  useEffect(() => {
    const saved = loadStudioInputsWith('dramina', { input: '', format: 'Dracin', duration: '' });
    setInput(saved.input || '');
    setFormat(saved.format || 'Dracin');
    setDuration(saved.duration || '');
    const r = loadStudioResult('dramina');
    if (r) setResult(r);
  }, []);

  useEffect(() => {
    saveStudioInputs('dramina', { input, format, duration });
  }, [input, format, duration]);

  /** Draf lokal naskah drama: langsung jadi tanpa jaringan dan tanpa kuota. */
  const naskahLokal = (ide: string, gaya: string, lama: string) => {
    const dur = lama.trim();
    return `# Naskah Drama — ${gaya}

## Ide Cerita
${ide}

## Format
${gaya}${dur ? ` · ${dur}` : ''}

## Logline
Kisah tentang ${ide} yang berkembang dari konflik kecil menjadi pilihan besar bagi tokoh utama.

## Tokoh
- **Tokoh utama:** punya keinginan kuat dan luka masa lalu yang mendorong ceritanya.
- **Tokoh pendamping:** setia, tetapi menyimpan rahasia yang memengaruhi keputusan.
- **Penghalang:** mewakili tekanan keluarga, status, atau rahasia dari masa lalu.

## Babak 1 — Pembuka
**Adegan 1 (Pagi, tempat kerja/sekolah).** Tokoh utama menjalani rutinitas, lalu satu kejadian tak terduga membuka masalah utama.

**Adegan 2 (Sore, rumah).** Konflik mulai terasa. Tokoh pendamping menawarkan bantuan, tetapi ada syarat yang membuat tokoh utama ragu.

## Babak 2 — Konflik
**Adegan 3 (Malam, tempat rahasia).** Rahasia terbongkar sebagian. Tokoh utama harus memilih antara tujuan pribadi dan orang yang ia sayangi.

**Adegan 4 (Pagi, ruang publik).** Penghalang menekan tokoh utama. Ketegangan memuncak di depan orang banyak.

## Babak 3 — Klimaks & Penyelesaian
**Adegan 5 (Senja, titik balik).** Tokoh utama menghadapi konflik utama dengan keberanian baru.

**Adegan 6 (Malam, penutup).** Keputusan diambil. Hubungan dipulihkan, dengan satu pertanyaan kecil untuk episode berikutnya.

## Catatan Produksi
- Sudut kamera: dekat pada ekspresi saat konflik, lebar saat memperlihatkan tempat.
- Musik: naik perlahan di akhir setiap adegan.
- Akhiri setiap episode dengan pertanyaan atau kejutan kecil.${dur ? `\n- Target durasi: ${dur}.` : ''}`;
  };

  const proses = () => {
    const ide = input.trim();
    if (!ide) return setNote('Tulis ide cerita drama terlebih dahulu.');
    const out = naskahLokal(ide, format, duration);
    setResult(out);
    saveStudioResult('dramina', out);
    saveStudioInputs('dramina', { input: ide, format, duration });
    setNote('Draf lokal Dramina selesai dibuat. Tekan "Perbaiki dengan AI" bila ingin versi AI.');
  };

  /** Opsional: minta AI memperbaiki draf. Draf lokal tetap utuh bila gagal atau dibatalkan. */
  const perbaikiAi = async () => {
    const ide = input.trim();
    if (!ide) return setNote('Tulis ide cerita drama terlebih dahulu.');
    const ctrl = new AbortController();
    aiAbort.current = ctrl;
    setBusy(true);
    setNote('Meminta AI memperbaiki naskah...');
    try {
      const prompt = `Buat naskah drama pendek bergaya ${format} dari ide berikut: ${ide}.
${duration.trim() ? `Target durasi: ${duration.trim()}.\n` : ''}
Format markdown ketat:
# Naskah Drama — [judul]
## Ide Cerita
[ringkas ide]
## Format
[gaya dan durasi]
## Logline
[1–2 kalimat]
## Tokoh
[3 tokoh dengan keinginan, rahasia, dan peran]
## Babak 1 — Pembuka
[2 adegan: nomor, waktu/tempat, aksi, dialog]
## Babak 2 — Konflik
[2 adegan: rintangan dan ketegangan meningkat]
## Babak 3 — Klimaks & Penyelesaian
[2 adegan: titik balik dan penutup]
## Catatan Produksi
[sudut kamera, musik, dan cara menutup episode]

Tulis dalam Bahasa Indonesia yang natural dan mudah difilmkan.`;
      const out = await quickText(
        prompt,
        settings,
        'Kamu adalah penulis naskah drama TV pendek yang kuat pada konflik dan emosi.',
        ctrl.signal,
      );
      setResult(out);
      saveStudioResult('dramina', out);
      setNote('Naskah versi AI selesai dibuat.');
    } catch (e) {
      setNote(
        ctrl.signal.aborted
          ? 'Permintaan AI dibatalkan. Draf lokal tetap tersedia.'
          : e instanceof Error
            ? e.message
            : 'Gagal memperbaiki dengan AI. Draf lokal tetap tersedia.',
      );
    } finally {
      if (aiAbort.current === ctrl) aiAbort.current = null;
      setBusy(false);
    }
  };

  const hapus = () => {
    const sebelumnya = result;
    clearStudioResult('dramina');
    setResult('');
    setNote('Hasil dihapus.');
    pushUndo('Hasil naskah drama dihapus', () => {
      setResult(sebelumnya);
      if (sebelumnya) saveStudioResult('dramina', sebelumnya);
    });
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 p-4">
      <WorkspaceAttachmentDock inline title="Lampiran Studio Dramina AI" />
      <div className="flex items-center gap-2">
        <Clapperboard className="h-5 w-5 text-rose-300" />
        <h2 className="text-lg font-semibold text-zinc-100">Studio Dramina AI</h2>
      </div>
      <p className="text-[11px] text-zinc-500">
        Naskah drama pendek: dracin, drakor, sinetron, dan web series. Draf lokal langsung jadi tanpa jaringan.
      </p>
      <textarea
        value={input}
        onChange={(e) => setInput(e.target.value)}
        placeholder="Tulis ide cerita drama, mis. pewaris kafe yang menyamar jadi barista biasa..."
        rows={4}
        className="min-h-[110px] w-full rounded-xl border border-white/10 bg-black/30 p-3 text-sm text-zinc-100"
      />
      <div className="flex flex-wrap gap-2">
        {FORMAT_DRAMA.map((gaya) => (
          <button
            key={gaya}
            type="button"
            onClick={() => setFormat(gaya)}
            className={`rounded-full border px-2.5 py-1 text-[11px] transition ${
              format === gaya
                ? 'border-rose-400/60 bg-rose-500/15 text-rose-200'
                : 'border-white/10 bg-white/[0.02] text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {gaya}
          </button>
        ))}
        <input
          value={duration}
          onChange={(e) => setDuration(e.target.value)}
          placeholder="Durasi (opsional), mis. 6 episode × 7 menit"
          className="input min-w-[220px] flex-1 !py-2 text-xs"
          aria-label="Durasi naskah drama"
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <button onClick={proses} disabled={!input.trim()} className="btn btn-primary text-xs disabled:opacity-50">
          Buat naskah
        </button>
        <button
          onClick={() => void perbaikiAi()}
          disabled={busy || !input.trim()}
          className="btn btn-ghost text-xs disabled:opacity-50"
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />} Perbaiki dengan AI
        </button>
        {busy && (
          <button type="button" onClick={() => aiAbort.current?.abort()} className="btn btn-ghost text-xs">
            Batalkan
          </button>
        )}
        <AttachmentUseButton
          onlyText
          onUse={(text) => setInput(text)}
          onUsed={(count) => setNote(`Isi ${count} lampiran dimuat ke ide cerita.`)}
        />
        <button onClick={hapus} className="btn btn-ghost text-xs">
          <Trash2 className="h-3.5 w-3.5" /> Hapus
        </button>
      </div>
      <StudioPresetBar
        studio="dramina"
        defaultName="Dramina AI"
        values={{ input, format, duration }}
        result={result}
        onApply={(p) => {
          setInput(p.values.input || '');
          setFormat(p.values.format || 'Dracin');
          setDuration(p.values.duration || '');
          if (p.result) setResult(p.result);
        }}
      />
      {note && <div className="text-xs text-zinc-400">{note}</div>}
      {result && (
        <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-white/10 bg-black/20 p-3">
          <pre className="whitespace-pre-wrap text-sm text-zinc-200">{result}</pre>
        </div>
      )}
    </div>
  );
}
