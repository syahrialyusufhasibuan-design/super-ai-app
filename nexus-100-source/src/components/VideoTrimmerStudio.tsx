'use client';

import { useEffect, useRef, useState } from 'react';
import { Download, Loader2, Scissors, Trash2, Upload } from 'lucide-react';
import { usePromptSeed } from '@/lib/hooks';
import { useStudioSendResult } from '@/components/SendToServiceBar';
import { WorkspaceAttachmentDock } from '@/components/WorkspaceAttachments';
import AttachmentUseButton from '@/components/AttachmentUseButton';
import { clearStudioResult, loadStudioInputsWith, loadStudioResult, saveStudioInputs, saveStudioResult } from '@/lib/studio-save';
import { useStudioUndo } from '@/lib/studio-undo';
import { formatBytes } from '@/lib/storage-meter';
import StudioPresetBar from '@/components/StudioPresetBar';
import type { PromptSeed, Settings } from '@/lib/types';

type VideoDenganCapture = HTMLVideoElement & {
  captureStream?: () => MediaStream;
  mozCaptureStream?: () => MediaStream;
};

/** Ambil fungsi captureStream bila browser menyediakannya (tipe DOM TS belum memuatnya untuk video). */
function ambilStreamVideo(video: HTMLVideoElement): (() => MediaStream) | null {
  const v = video as VideoDenganCapture;
  const fn = v.captureStream ?? v.mozCaptureStream;
  return fn ? () => fn.call(video) : null;
}

export default function VideoTrimmerStudio({
  settings,
  seed,
  onSeedApplied,
}: {
  settings: Settings;
  seed?: PromptSeed | null;
  onSeedApplied?: () => void;
}) {
  const [input, setInput] = useState('');
  const [start, setStart] = useState('0');
  const [end, setEnd] = useState('30');
  const [result, setResult] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [videoName, setVideoName] = useState('');
  const [videoErr, setVideoErr] = useState('');
  const [trimBusy, setTrimBusy] = useState(false);
  const [trimNote, setTrimNote] = useState('');
  const [trimUrl, setTrimUrl] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const { pushUndo } = useStudioUndo();

  usePromptSeed(seed, (t) => setInput(t), onSeedApplied);

  useStudioSendResult({ studio: 'videotrimmer', title: 'Pemotong Video', content: result });

  useEffect(() => {
    const saved = loadStudioInputsWith('videotrimmer', { input: '', start: '0', end: '30' });
    setInput(saved.input || '');
    setStart(saved.start || '0');
    setEnd(saved.end || '30');
    const r = loadStudioResult('videotrimmer');
    if (r) setResult(r);
  }, []);

  useEffect(() => {
    return () => {
      if (videoUrl) URL.revokeObjectURL(videoUrl);
    };
  }, [videoUrl]);

  useEffect(() => {
    return () => {
      if (trimUrl) URL.revokeObjectURL(trimUrl);
    };
  }, [trimUrl]);

  const proses = () => {
    if (!input.trim()) return setNote('Masukkan URL video atau deskripsi terlebih dahulu.');
    setBusy(true);
    setNote('');
    setTimeout(() => {
      const out = `# Rencana Pemotongan Video\n\n## Sumber\n${input.trim()}\n\n## Segmen\n- Mulai: ${start} detik\n- Selesai: ${end} detik\n- Durasi: ${Math.max(0, Number(end) - Number(start))} detik\n\n## Catatan\nPotong video pada rentang waktu di atas, lalu ekspor sebagai berkas baru.`;
      setResult(out);
      saveStudioResult('videotrimmer', out);
      saveStudioInputs('videotrimmer', { input: input.trim(), start, end });
      setBusy(false);
      setNote('Rencana pemotongan selesai.');
    }, 300);
  };

  const pilihVideo = (file: File | null) => {
    if (!file) return;
    if (file.type && !file.type.startsWith('video/')) {
      return setVideoErr('Pilih berkas video (MP4, WebM, MOV).');
    }
    setVideoErr('');
    setTrimNote('');
    setTrimUrl('');
    setVideoName(file.name);
    setVideoUrl(URL.createObjectURL(file));
  };

  /** Potong berkas video langsung di browser lewat captureStream + MediaRecorder; rencana teks tetap tersedia bila gagal. */
  const potongVideo = async () => {
    const v = videoRef.current;
    if (!videoUrl || !v) return setVideoErr('Pilih berkas video terlebih dahulu.');
    const awal = Number(start);
    const akhir = Number(end);
    if (!Number.isFinite(awal) || !Number.isFinite(akhir) || awal < 0 || akhir <= awal) {
      return setVideoErr('Rentang tidak sah: waktu selesai harus lebih besar dari waktu mulai.');
    }
    const streamVideo = ambilStreamVideo(v);
    if (typeof MediaRecorder === 'undefined' || !streamVideo) {
      return setVideoErr('Browser ini belum mendukung pemotongan video langsung. Rencana teks di bawah tetap bisa dipakai.');
    }
    const durasi = Number.isFinite(v.duration) ? v.duration : Infinity;
    if (Number.isFinite(durasi) && awal >= durasi) {
      return setVideoErr(`Waktu mulai ${awal} detik melebihi durasi video (${durasi.toFixed(1)} detik).`);
    }
    const batasAkhir = Number.isFinite(durasi) ? Math.min(akhir, durasi) : akhir;
    // Tunggu bingkai pertama siap agar captureStream tidak menghasilkan rekaman kosong,
    // terutama saat mulai dari detik 0 (tanpa seek yang memaksa bingkai didekode).
    if (v.readyState < 2) {
      await new Promise<void>((resolve) => {
        const selesaiMuat = () => {
          v.removeEventListener('loadeddata', selesaiMuat);
          resolve();
        };
        v.addEventListener('loadeddata', selesaiMuat, { once: true });
        window.setTimeout(selesaiMuat, 2000);
      });
    }
    setTrimBusy(true);
    setVideoErr('');
    setTrimNote('Memotong video…');
    let stream: MediaStream | null = null;
    let rec: MediaRecorder | null = null;
    let raf = 0;
    try {
      if (Math.abs(v.currentTime - awal) >= 0.01) {
        await new Promise<void>((resolve) => {
          const onSeeked = () => {
            v.removeEventListener('seeked', onSeeked);
            resolve();
          };
          v.addEventListener('seeked', onSeeked);
          v.currentTime = awal;
        });
      }
      stream = streamVideo();
      const mime =
        ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find((m) =>
          MediaRecorder.isTypeSupported(m),
        ) ?? '';
      rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      const chunks: BlobPart[] = [];
      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };
      const selesai = new Promise<Blob>((resolve) => {
        rec!.onstop = () => resolve(new Blob(chunks, { type: rec!.mimeType || 'video/webm' }));
      });
      rec.start(100);
      // Hentikan rekaman lewat salah satu jalur: waktu selesai, video habis, atau safety.
      // Listener 'ended' dipasang sebelum play supaya kejadiannya tidak terlewat.
      await new Promise<void>((resolve) => {
        let sudahSelesai = false;
        const berhenti = () => {
          if (sudahSelesai) return;
          sudahSelesai = true;
          v.pause();
          resolve();
        };
        const cek = () => {
          if (v.currentTime >= batasAkhir || v.ended) {
            berhenti();
            return;
          }
          raf = requestAnimationFrame(cek);
        };
        v.addEventListener('ended', berhenti, { once: true });
        v.addEventListener('timeupdate', () => {
          if (v.currentTime >= batasAkhir) berhenti();
        });
        raf = requestAnimationFrame(cek);
        v.play().catch(() => {
          // Bila autoplay ditolak, coba lagi; bila tetap gagal, selesai dengan apa ada.
          v.play().catch(berhenti);
        });
        // Safety: jangan pernah menggantung (batasAkhir - awal + 2 detik).
        window.setTimeout(berhenti, Math.max(1000, (batasAkhir - awal + 2) * 1000));
      });
      if (rec.state !== 'inactive') rec.stop();
      const blob = await selesai;
      if (!blob.size) throw new Error('Hasil potongan kosong. Coba rentang lain.');
      setTrimUrl(URL.createObjectURL(blob));
      setTrimNote(`Potongan ${awal}–${batasAkhir.toFixed(1)} detik siap diunduh (${formatBytes(blob.size)}).`);
    } catch (e) {
      setTrimNote('');
      setVideoErr(e instanceof Error ? e.message : 'Gagal memotong video. Rencana teks di bawah tetap bisa dipakai.');
    } finally {
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((track) => track.stop());
      if (rec && rec.state !== 'inactive') rec.stop();
      setTrimBusy(false);
    }
  };

  const hapus = () => {
    const sebelumnya = result;
    clearStudioResult('videotrimmer');
    setResult('');
    setNote('Hasil dihapus.');
    pushUndo('Hasil rencana potong dihapus', () => {
      setResult(sebelumnya);
      if (sebelumnya) saveStudioResult('videotrimmer', sebelumnya);
    });
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto p-4">
      <WorkspaceAttachmentDock inline title="Lampiran Studio Pemotong Video" />
      <div className="flex items-center gap-2">
        <Scissors className="h-5 w-5 text-rose-300" />
        <h2 className="text-lg font-semibold text-zinc-100">Studio Pemotong Video</h2>
      </div>
      <textarea
        value={input}
        onChange={(e) => setInput(e.target.value)}
        placeholder="URL video atau deskripsi video..."
        rows={3}
        className="w-full resize-y rounded-xl border border-white/10 bg-black/30 p-3 text-sm text-zinc-100"
      />
      <div className="text-right text-[10px] text-zinc-500">{input.length.toLocaleString('id-ID')} karakter</div>
      <div className="flex gap-2">
        <label className="flex items-center gap-1 text-xs text-zinc-400">
          Mulai (detik)
          <input value={start} onChange={(e) => setStart(e.target.value)} className="w-20 rounded-lg border border-white/10 bg-black/30 p-2 text-sm text-zinc-100" />
        </label>
        <label className="flex items-center gap-1 text-xs text-zinc-400">
          Selesai (detik)
          <input value={end} onChange={(e) => setEnd(e.target.value)} className="w-20 rounded-lg border border-white/10 bg-black/30 p-2 text-sm text-zinc-100" />
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <button onClick={proses} disabled={busy || !input.trim()} className="btn btn-primary text-xs disabled:opacity-50">
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null} Buat rencana
        </button>
        <AttachmentUseButton
          onlyText
          onUse={(text) => setInput(text)}
          onUsed={(count) => setNote(`Isi ${count} lampiran dimuat ke sumber video.`)}
        />
        <button onClick={hapus} className="btn btn-ghost text-xs"><Trash2 className="h-3.5 w-3.5" /> Hapus</button>
      </div>
      <StudioPresetBar
        studio="videotrimmer"
        defaultName="Pemotong Video"
        values={{ input, start, end }}
        result={result}
        onApply={(p) => {
          setInput(p.values.input || '');
          setStart(p.values.start || '0');
          setEnd(p.values.end || '30');
          if (p.result) setResult(p.result);
        }}
      />
      {note && <div className="text-xs text-zinc-400">{note}</div>}
      <div className="rounded-xl border border-white/10 bg-black/20 p-3">
        <div className="mb-2 text-xs font-semibold text-zinc-300">Potong berkas video langsung di browser</div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="btn btn-ghost cursor-pointer text-xs">
            <Upload className="h-3.5 w-3.5" /> Pilih video
            <input
              type="file"
              accept="video/*"
              className="hidden"
              aria-label="Pilih berkas video untuk dipotong"
              onChange={(e) => {
                pilihVideo(e.target.files?.[0] ?? null);
                e.target.value = '';
              }}
            />
          </label>
          <button onClick={() => void potongVideo()} disabled={!videoUrl || trimBusy} className="btn btn-primary text-xs disabled:opacity-50">
            {trimBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Scissors className="h-3.5 w-3.5" />} Potong video
          </button>
          {trimUrl && (
            <a
              href={trimUrl}
              download={`potongan-${videoName.replace(/\.[^.]+$/, '') || 'video'}.webm`}
              className="btn btn-ghost text-xs"
            >
              <Download className="h-3.5 w-3.5" /> Unduh hasil potongan
            </a>
          )}
          {videoName && <span className="text-[10.5px] text-zinc-500">{videoName}</span>}
        </div>
        {videoUrl && (
          <video ref={videoRef} src={videoUrl} controls preload="metadata" className="mt-2 max-h-56 w-full rounded-lg bg-black" />
        )}
        {videoErr && <p className="mt-2 text-[11px] text-rose-300">{videoErr}</p>}
        {trimNote && <p role="status" className="mt-1 text-[11px] text-zinc-400">{trimNote}</p>}
        <p className="mt-2 text-[10px] text-zinc-600">
          Pemotongan berjalan di perangkat dan menghasilkan berkas WebM. Bila browser tidak mendukung, pakai Buat rencana untuk panduan potong manual.
        </p>
      </div>
      {result && (
        <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-white/10 bg-black/20 p-3">
          <pre className="whitespace-pre-wrap text-sm text-zinc-200">{result}</pre>
        </div>
      )}
    </div>
  );
}
