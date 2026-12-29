'use client';
import { useEffect, useRef, useState } from 'react';
import { useWorkspaceAttachments, WorkspaceAttachmentDock } from '@/components/WorkspaceAttachments';
import { useStudioSendResult } from '@/components/SendToServiceBar';
import { attachmentName } from '@/lib/attachments';
import { AlertCircle, AudioLines, Check, Download, FileText, Loader2, Mic, Pause, Play, Save, Square, StopCircle, Trash2, Upload } from 'lucide-react';
import { listVoices, speakChunks, splitSentences, startListening, stopSpeak, sttSupported, ttsSupported, type SpeakQueue, type VoiceInfo } from '@/lib/browser-ai';
import { cloudTts, transcribeAudio } from '@/lib/client';
import { download } from '@/lib/store';
import { saveTranscript } from '@/lib/transcripts';
import { usePromptSeed } from '@/lib/hooks';
import { useStudioUndo } from '@/lib/studio-undo';
import type { WorkspaceTab } from '@/lib/router';
import type { PromptSeed, Settings } from '@/lib/types';

const SAMPLES = [
  'Selamat datang di SuperAI Studio. Semua fitur dapat digunakan gratis tanpa kartu kredit.',
  'Laporan ini merangkum kegiatan hari Senin: pelayanan warga, verifikasi data, dan penyaluran bantuan.',
];

const EKSTENSI_AUDIO = new Set(['mp3', 'm4a', 'wav', 'ogg', 'oga', 'opus', 'aac', 'flac', 'aif', 'aiff', 'amr', 'webm']);
const adalahAudio = (file: File) => {
  const mime = file.type.toLowerCase();
  if (mime.startsWith('audio/')) return true;
  if (mime.startsWith('video/')) return false;
  return EKSTENSI_AUDIO.has((file.name.split('.').pop() || '').toLowerCase());
};

type StatusAudio = 'menunggu' | 'memproses' | 'selesai' | 'gagal';
interface ProgresAudio {
  id: string;
  path: string;
  status: StatusAudio;
  detail: string;
}

const LABEL_STATUS: Record<StatusAudio, string> = {
  menunggu: 'Menunggu',
  memproses: 'Sedang ditranskripsi',
  selesai: 'Selesai',
  gagal: 'Gagal',
};

export default function VoiceStudio({
  settings,
  onSwitchTab,
  seed,
  onSeedApplied,
}: {
  settings: Settings;
  onSwitchTab?: (tab: WorkspaceTab) => void;
  seed?: PromptSeed | null;
  onSeedApplied?: () => void;
}) {
  const { attachments } = useWorkspaceAttachments();
  const { pushUndo } = useStudioUndo();
  const [text, setText] = useState(SAMPLES[0]);
  usePromptSeed(seed, (t) => setText(t), onSeedApplied);
  const [voices, setVoices] = useState<VoiceInfo[]>([]);
  const [voiceId, setVoiceId] = useState('');
  const [rate, setRate] = useState(1);
  const [pitch, setPitch] = useState(1);
  const [speaking, setSpeaking] = useState(false);
  const [paused, setPaused] = useState(false);
  const [cursor, setCursor] = useState(0);
  const [parts, setParts] = useState<string[]>([]);
  const queue = useRef<SpeakQueue | null>(null);
  const cursorRef = useRef(0);
  const builtFrom = useRef('');
  const [listening, setListening] = useState(false);
  const [cloud, setCloud] = useState('');
  const [cloudExt, setCloudExt] = useState('mp3');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const rec = useRef<{ stop: () => void; done: Promise<string> } | null>(null);
  const [serverState, setServerState] = useState<'idle' | 'merekam' | 'mengirim'>('idle');
  const mediaRec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const [audioBusy, setAudioBusy] = useState(false);
  const [audioBatch, setAudioBatch] = useState<ProgresAudio[]>([]);

  useStudioSendResult({
    studio: 'voice',
    title: 'Studio Suara',
    brief: text.slice(0, 4000),
    fileName: cloud ? 'audio-studio.json' : 'naskah-narasi.txt',
    mime: cloud ? 'application/json' : 'text/plain',
    content: cloud ? JSON.stringify({ audio: cloud, ext: cloudExt, naskah: text }, null, 2) : text,
  });

  /** Rekaman apa pun dikirim ke whisper publik: tidak butuh kunci, dan tetap jalan di browser tanpa Web Speech. */
  const runTranscribe = async (blob: Blob, name: string) => {
    setServerState('mengirim');
    setNote('Mengirim rekaman ke transkripsi server (antrean gratis ±21 detik)…');
    try {
      const out = await transcribeAudio(blob, name);
      setText((prev) => (prev.trim() ? `${prev.trimEnd()} ${out.text}` : out.text));
      let artefak = '';
      try {
        saveTranscript({ title: name.replace(/\.[^.]+$/, '') || 'Rekaman Whisper', text: out.text, source: `Rekaman · ${name}`, language: out.language, duration: out.duration, model: out.model });
        artefak = ' Tersimpan di Artefak.';
      } catch {
        artefak = ' Teks jadi, tetapi penyimpanan Artefak penuh.';
      }
      setNote(
        `Transkrip ${out.language ? `(${out.language}) ` : ''}${out.duration ? `${Math.round(out.duration)} detik ` : ''}jadi.${artefak}${out.waitedMs > 1000 ? ` Menunggu antrean ${Math.round(out.waitedMs / 1000)} detik.` : ''}`,
      );
    } catch (e) {
      const err = e as Error & { retryAfterMs?: number };
      setNote(err.retryAfterMs ? `${err.message} Coba lagi dalam ${Math.ceil(err.retryAfterMs / 1000)} detik.` : err.message);
    } finally {
      setServerState('idle');
    }
  };

  const recordToText = async () => {
    if (serverState === 'merekam') {
      mediaRec.current?.stop();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined')
      return setNote('Browser ini tidak bisa merekam audio (butuh MediaRecorder).');
    stopSpeak();
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      return setNote('Mikrofon ditolak browser. Izinkan akses mikrofon lalu coba lagi.');
    }
    const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', ''].find((m) => !m || MediaRecorder.isTypeSupported(m))!;
    const mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    chunks.current = [];
    mr.ondataavailable = (ev) => ev.data.size && chunks.current.push(ev.data);
    mr.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      mediaRec.current = null;
      const ext = mime.includes('mp4') ? 'm4a' : 'webm';
      void runTranscribe(new Blob(chunks.current, { type: mime || 'audio/webm' }), `rekaman-${Date.now()}.${ext}`);
    };
    mr.start();
    mediaRec.current = mr;
    setServerState('merekam');
    setNote('Merekam… klik lagi untuk menghentikan dan mengirim ke transkripsi.');
  };

  const onAudioFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (!adalahAudio(f)) return setNote('Pilih berkas audio (mp3, m4a, webm, wav).');
    if (f.size > 15 * 1024 * 1024) return setNote('Berkas audio terlalu besar (maks 15 MB).');
    await runTranscribe(f, f.name);
  };

  useEffect(() => {
    if (!ttsSupported()) {
      setNote('Browser ini tidak punya mekanisme suara. Gunakan Chrome atau Edge.');
      return;
    }
    listVoices().then((v) => {
      setVoices(v);
      const id = v.find((x) => x.lang.toLowerCase().startsWith('id'))?.id ?? v.find((x) => x.lang.startsWith('en'))?.id ?? v[0]?.id;
      if (id) setVoiceId(id);
    });
    // Berhenti total saat tab ditinggalkan: antrean memegang tal 4 detik yang akan terus
    // membaca ulang kalau hanya speechSynthesis.cancel() yang dipanggil, dan mikrofon
    // harus dilepas agar ikon izin tidak tinggal menyala.
    return () => {
      queue.current?.stop();
      stopSpeak();
      const mr = mediaRec.current;
      if (mr && mr.state !== 'inactive') {
        mr.onstop = null;
        mr.stream.getTracks().forEach((t) => t.stop());
        mr.stop();
      }
      mediaRec.current = null;
      rec.current?.stop();
    };
  }, []);

  /** Antrean per kalimat: naskah panjang tidak dipotong mesin, dan jeda tidak mengulang dari awal. */
  const build = (): SpeakQueue => {
    const q = speakChunks(text, {
      voiceId,
      rate,
      pitch,
      lang: 'id-ID',
      onChunk: (i) => {
        cursorRef.current = i;
        setCursor(i);
        setSpeaking(true);
        setPaused(false);
      },
      onStart: () => setSpeaking(true),
      onEnd: () => {
        setSpeaking(false);
        setPaused(false);
        setCursor(0);
      },
    });
    queue.current = q;
    builtFrom.current = text;
    setParts(q.parts);
    return q;
  };

  const play = () => {
    setNote('');
    setPaused(false);
    cursorRef.current = 0;
    setCursor(0);
    const q = build();
    if (q.parts.length > 1) setNote(`${q.parts.length} potong kalimat diantrekan — pembacaan panjang tidak terpotong.`);
    q.speak(0);
    // Mesin suara di jendela tersembunyi kadang tidak mengirim onstart — tanpa ini tombol Jeda
    // tidak pernah muncul dan pembacaan terlihat mati padahal antreannya jalan.
    if (q.parts.length) setSpeaking(true);
  };

  const pause = () => {
    (queue.current || build()).pause();
    setSpeaking(false);
    setPaused(true);
    setNote(`Dijeda pada kalimat ${cursorRef.current + 1} dari ${parts.length || 1}; lanjutkan tanpa mengulang dari awal.`);
  };

  const resume = () => {
    setNote('');
    const q = queue.current && builtFrom.current === text ? queue.current : build();
    q.resume();
    setPaused(false);
    setSpeaking(true);
  };

  const stopNarration = () => {
    if (queue.current) queue.current.stop();
    else stopSpeak();
    setSpeaking(false);
    setPaused(false);
    setCursor(0);
    setNote('');
  };

  const pakaiTeksLampiran = () => {
    const bersih = attachments
      .filter((item) => typeof item.text === 'string' && item.text.trim())
      .slice()
      .sort((a, b) => attachmentName(a).localeCompare(attachmentName(b), 'id-ID', { numeric: true, sensitivity: 'base' }));
    if (!bersih.length) return setNote('Belum ada lampiran workspace yang memiliki teks.');
    stopNarration();
    const naskah = bersih.map((item) => `--- ${attachmentName(item)} ---\n${item.text!.trim()}`).join('\n\n');
    setText(naskah);
    setNote(`${bersih.length} lampiran teks digabung menurut path dan mengganti naskah saat ini.`);
  };

  const ubahStatusAudio = (id: string, status: StatusAudio, detail = '') => {
    setAudioBatch((prev) => prev.map((item) => item.id === id ? { ...item, status, detail } : item));
  };

  const transkripsiSemuaAudio = async () => {
    if (audioBusy || serverState !== 'idle') return;
    const audio = attachments.filter((item) => adalahAudio(item.file));
    if (!audio.length) return setNote('Belum ada attachment audio di workspace.');
    stopSpeak();
    setAudioBusy(true);
    setServerState('mengirim');
    setAudioBatch(audio.map((item, i) => ({
      id: `${attachmentName(item)}\u0000${item.file.size}\u0000${item.file.lastModified}\u0000${i}`,
      path: attachmentName(item),
      status: 'menunggu',
      detail: '',
    })));
    const hasil: string[] = [];
    let gagalSimpan = 0;
    for (let i = 0; i < audio.length; i++) {
      const item = audio[i];
      const path = attachmentName(item);
      const id = `${path}\u0000${item.file.size}\u0000${item.file.lastModified}\u0000${i}`;
      ubahStatusAudio(id, 'memproses');
      setNote(`Mentranskripsi attachment audio ${i + 1}/${audio.length}: ${path}`);
      try {
        if (item.file.size > 15 * 1024 * 1024) throw new Error('Berkas melebihi batas 15 MB.');
        const out = await transcribeAudio(item.file, path);
        if (!out.text.trim()) throw new Error('Transkripsi tidak menghasilkan teks.');
        hasil.push(`--- ${path} ---\n${out.text.trim()}`);
        let detail = `${out.language ? `Bahasa ${out.language}` : 'Bahasa tidak dilaporkan'}${out.duration ? ` · ${Math.round(out.duration)} detik` : ''}.`;
        try {
          saveTranscript({ title: path.replace(/\.[^.]+$/, '') || 'Transkrip lampiran', text: out.text, source: `Lampiran audio · ${path}`, language: out.language, duration: out.duration, model: out.model });
          detail += ' Tersimpan di Artefak.';
        } catch {
          gagalSimpan++;
          detail += ' Teks jadi, tetapi gagal disimpan ke Artefak.';
        }
        ubahStatusAudio(id, 'selesai', detail);
      } catch (e) {
        const err = e as Error & { retryAfterMs?: number };
        ubahStatusAudio(id, 'gagal', err.retryAfterMs ? `${err.message} Coba lagi dalam ${Math.ceil(err.retryAfterMs / 1000)} detik.` : err.message);
      }
    }
    if (hasil.length) setText((prev) => [prev.trim(), ...hasil].filter(Boolean).join('\n\n'));
    setNote(`${hasil.length} dari ${audio.length} attachment audio berhasil ditranskripsi${hasil.length ? ' dan ditambahkan ke naskah' : ''}.${gagalSimpan ? ` ${gagalSimpan} transkrip gagal disimpan ke Artefak.` : ''}`);
    setAudioBusy(false);
    setServerState('idle');
  };

  const saveCurrentTranscript = () => {
    if (!text.trim()) return setNote('Belum ada teks untuk disimpan.');
    try {
      saveTranscript({ title: text.trim().split(/\n|[.!?]\s/)[0].slice(0, 80) || 'Naskah Studio Suara', text, source: 'Naskah Studio Suara' });
      setNote('Naskah/transkrip tersimpan di Artefak.');
    } catch {
      setNote('Teks belum tersimpan: penyimpanan perangkat penuh. Hapus artefak lama lalu coba lagi.');
    }
  };

  /** Naskah bernomor persis seperti potongan yang diantrekan, siap untuk dibaca presenter. */
  const naskahText = () => {
    const p = splitSentences(text);
    return [
      `Naskah narasi — ${new Date().toLocaleString('id-ID')}`,
      `Kecepatan ${rate.toFixed(2)}x · nada ${pitch.toFixed(2)}x · ${p.length} potong baca`,
      '',
      ...p.map((s, i) => `${i + 1}. ${s}`),
      '',
    ].join('\n');
  };

  const dictate = async () => {
    if (!sttSupported()) return setNote('Transkripsi tidak didukung browser ini (pakai Chrome/Edge).');
    if (listening) {
      rec.current?.stop();
      return;
    }
    stopSpeak();
    setNote('');
    let recognizer: ReturnType<typeof startListening>;
    try {
      recognizer = startListening('id-ID,en-US');
    } catch (e) {
      return setNote(e instanceof Error ? e.message : 'Mikrofon gagal dibuka.');
    }
    if (!recognizer) return setNote('Mikrofon tidak tersedia di browser ini.');
    rec.current = recognizer;
    setListening(true);
    const timer = setInterval(() => {
      const live = (recognizer as any)?.__live;
      if (live) setText(live);
    }, 400);
    try {
      const t = await recognizer.done;
      if (t) setText(t);
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'Dikte gagal.');
    } finally {
      clearInterval(timer);
      setListening(false);
    }
  };

  const makeCloud = async () => {
    setBusy(true);
    setCloud('');
    setNote('');
    try {
      const res = await cloudTts(text, 'Kore', settings);
      setCloudExt(res.ext || 'mp3');
      setCloud(res.audio);
      setNote(`${res.provider} — ${Math.round(res.bytes / 1024)} KB. Klik Simpan untuk mengunduh ${(res.ext || 'mp3').toUpperCase()}.`);
    } catch (e) {
      setNote(e instanceof Error && e.message ? e.message : 'Pembuatan file audio gagal. Pemutaran Web Speech di browser tetap bisa dipakai tanpa kuota cloud.');
    } finally {
      setBusy(false);
    }
  };

  const grouped = voices.reduce<Record<string, VoiceInfo[]>>((acc, v) => {
    (acc[v.lang.slice(0, 2).toUpperCase()] ??= []).push(v);
    return acc;
  }, {});

  return (
    <section className="h-full overflow-y-auto p-5">
      <WorkspaceAttachmentDock inline title="Lampiran Studio Suara" />
      <header className="mb-4">
        <h2 className="flex items-center gap-2 text-xl font-bold text-white">
          <AudioLines className="h-5 w-5 text-orange-400" /> Studio Suara
        </h2>
        <p className="text-sm text-zinc-400">Narasi teks-ke-suara dan dikte suara berjalan penuh di browser, plus berkas audio siap unduh lewat TTS publik tanpa kunci. Layanan eksternal tetap berkuota; naskah audio dipotong di 16.000 karakter.</p>
        <p className="mt-2 flex flex-wrap items-center gap-2 text-xs text-zinc-400">
          Butuh naskah drama? Buka Studio Dramina AI, lalu bawa naskahnya ke sini untuk audio.
          {onSwitchTab && (
            <button onClick={() => onSwitchTab('dramina')} className="rounded-lg border border-rose-400/40 px-2 py-0.5 text-rose-200 hover:bg-rose-500/10">Buka Studio Dramina AI</button>
          )}
        </p>
      </header>

      <div className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
        <div className="glass rounded-2xl p-4">
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={7} className="input resize-none leading-relaxed" />
          <div className="mt-3 flex flex-wrap gap-2">
            {SAMPLES.map((s) => (
              <button key={s.slice(0, 18)} onClick={() => setText(s)} className="chip hover:border-orange-400/60">
                {s.slice(0, 26)}…
              </button>
            ))}
            <button
              onClick={pakaiTeksLampiran}
              disabled={!attachments.some((item) => typeof item.text === 'string' && item.text.trim())}
              className="chip hover:border-orange-400/60 disabled:opacity-40"
              title="Gabungkan teks lampiran menurut path relatif dan jadikan naskah"
            >
              <FileText className="mr-1 inline h-3 w-3" /> Pakai teks lampiran sebagai naskah
            </button>
            <button onClick={() => {
              const previous = text;
              setText('');
              pushUndo('Teks suara dikosongkan dibatalkan', () => setText(previous));
            }} className="chip hover:border-rose-400/60">
              <Trash2 className="mr-1 inline h-3 w-3" /> Kosongkan
            </button>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <label className="text-xs text-zinc-400">
              Kecepatan: {rate.toFixed(2)}
              <input type="range" min={0.6} max={1.6} step={0.05} value={rate} onChange={(e) => setRate(Number(e.target.value))} className="mt-3 w-full accent-orange-400" />
            </label>
            <label className="text-xs text-zinc-400">
              Nada: {pitch.toFixed(2)}
              <input type="range" min={0.5} max={1.8} step={0.05} value={pitch} onChange={(e) => setPitch(Number(e.target.value))} className="mt-3 w-full accent-orange-400" />
            </label>
            <label className="text-xs text-zinc-400">
              Suara peramban
              <select value={voiceId} onChange={(e) => setVoiceId(e.target.value)} className="input mt-1">
                {Object.entries(grouped).map(([grp, vs]) => (
                  <optgroup key={grp} label={grp}>
                    {vs.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name} {v.local ? '' : '(jaringan)'}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            {!speaking && !paused && (
              <button onClick={play} disabled={!text.trim()} className="btn btn-primary disabled:opacity-40">
                <Play className="h-4 w-4" /> Putar narasi
              </button>
            )}
            {speaking && (
              <button onClick={pause} className="btn btn-primary">
                <Pause className="h-4 w-4" /> Jeda
              </button>
            )}
            {paused && (
              <button onClick={resume} className="btn btn-primary">
                <Play className="h-4 w-4" /> Lanjutkan
              </button>
            )}
            {(speaking || paused) && (
              <button onClick={stopNarration} className="btn btn-ghost">
                <StopCircle className="h-4 w-4" /> Stop
              </button>
            )}
            {(speaking || paused) && parts.length > 1 && (
              <span className="chip self-center">kalimat {Math.min(cursor + 1, parts.length)} dari {parts.length}</span>
            )}
            <button onClick={() => download(`naskah-narasi-${Date.now()}.txt`, naskahText(), 'text/plain')} disabled={!text.trim()} className="btn btn-ghost disabled:opacity-40" title="Unduh naskah bernomor sesuai urutan baca">
              <Download className="h-4 w-4" /> Naskah
            </button>
            <button onClick={saveCurrentTranscript} disabled={!text.trim()} className="btn btn-ghost disabled:opacity-40" title="Simpan naskah atau transkrip saat ini ke panel Artefak">
              <Save className="h-4 w-4" /> Simpan ke Artefak
            </button>
            <button onClick={dictate} className={`btn ${listening ? 'bg-rose-600 text-white' : 'btn-ghost'}`}>
              <Mic className="h-4 w-4" /> {listening ? 'Merekam… stop untuk simpan' : 'Dikte suara'}
            </button>
            <input ref={fileRef} type="file" accept="audio/*" className="hidden" onChange={onAudioFile} />
            <button
              onClick={recordToText}
              disabled={serverState === 'mengirim'}
              className={`btn ${serverState === 'merekam' ? 'bg-rose-600 text-white' : 'btn-ghost'} disabled:opacity-50`}
              title="Rekam lalu transkripsi dengan Whisper di server (tanpa API key)"
            >
              {serverState === 'mengirim' ? <Loader2 className="h-4 w-4 animate-spin" /> : <AudioLines className="h-4 w-4" />}
              {serverState === 'merekam' ? 'Hentikan & transkripsi' : serverState === 'mengirim' ? 'Mentranskripsi…' : 'Rekam → teks (Whisper)'}
            </button>
            <button onClick={() => fileRef.current?.click()} disabled={serverState === 'mengirim'} className="btn btn-ghost disabled:opacity-50" title="Transkripsi berkas rekaman yang sudah ada">
              <Upload className="h-4 w-4" /> Berkas audio
            </button>
            <button
              onClick={() => void transkripsiSemuaAudio()}
              disabled={audioBusy || serverState !== 'idle' || !attachments.some((item) => adalahAudio(item.file))}
              className="btn btn-ghost disabled:opacity-50"
              title="Kirim attachment audio satu per satu ke transkripsi Whisper; bukan analisis video"
            >
              {audioBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <AudioLines className="h-4 w-4" />}
              {audioBusy ? 'Mentranskripsi attachment…' : 'Transkripsi semua lampiran audio'}
            </button>
            <button onClick={makeCloud} disabled={busy} className="btn btn-ghost disabled:opacity-50" title="Buat berkas audio — tanpa kunci memakai TTS publik Google; kalau kunci Gemini diisi, hasilnya WAV dengan suara pilihan">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Square className="h-4 w-4" />} Buat file audio
            </button>
          </div>
          {note && <p className="mt-3 text-sm text-amber-200">{note}</p>}
          {audioBatch.length > 0 && (
            <div className="mt-3 rounded-xl border border-white/10 bg-black/25 p-3">
              <p className="text-[11px] text-zinc-400">
                {audioBatch.filter((item) => item.status === 'selesai' || item.status === 'gagal').length} dari {audioBatch.length} audio selesai diproses
              </p>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full bg-orange-400 transition-all"
                  style={{ width: `${Math.round((audioBatch.filter((item) => item.status === 'selesai' || item.status === 'gagal').length / audioBatch.length) * 100)}%` }}
                />
              </div>
              <ul className="mt-2 max-h-56 space-y-1.5 overflow-y-auto">
                {audioBatch.map((item) => (
                  <li key={item.id} className="rounded-lg bg-white/[0.03] px-2.5 py-2 text-[11px]">
                    <div className="flex items-start gap-2">
                      {item.status === 'selesai' ? (
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-300" />
                      ) : item.status === 'gagal' ? (
                        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-300" />
                      ) : item.status === 'memproses' ? (
                        <Loader2 className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin text-orange-300" />
                      ) : (
                        <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-zinc-600" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap gap-x-2">
                          <span className="min-w-0 flex-1 truncate text-zinc-200" title={item.path}>{item.path}</span>
                          <span className={item.status === 'gagal' ? 'text-rose-300' : item.status === 'selesai' ? 'text-emerald-300' : 'text-orange-200'}>
                            {LABEL_STATUS[item.status]}
                          </span>
                        </div>
                        {item.detail && <p className="mt-0.5 break-words text-zinc-400">{item.detail}</p>}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {cloud && (
            <div className="mt-4 rounded-xl border border-white/10 bg-black/30 p-3">
              <audio src={cloud} controls className="w-full" />
              <button
                onClick={() => {
                  const a = document.createElement('a');
                  a.href = cloud;
                  a.download = `superai-narasi-${Date.now()}.${cloudExt}`;
                  a.click();
                }}
                className="btn btn-ghost mt-2 !py-1.5 text-xs"
              >
                <Download className="h-3.5 w-3.5" /> Simpan {cloudExt.toUpperCase()}
              </button>
            </div>
          )}
        </div>

        <aside className="glass space-y-3 rounded-2xl p-4 text-sm">
          <h3 className="font-semibold text-white">Cara pakai</h3>
          {[
            ['Putar narasi', 'Tempel teks, pilih voice, klik Putar. Naskah panjang dipecah per kalimat dan diantrekan, jadi tidak ada bacaan yang terpotong di tengah.'],
            ['Jeda & lanjut', 'Klik Jeda di tengah bacaan, lanjutkan dari kalimat yang sama. Tombol Stop menghapus antreannya.'],
            ['Naskah', 'Unduh naskah bernomor persis seperti potongan yang dibacakan — dipakai untuk pencatat waktu atau pembaca manual.'],
            ['Dikte suara', 'Klik Dikte, bicara, klik lagi. Transkrip masuk ke kotak teks dan bisa langsung dikirim ke chat.'],
            ['Whisper server', 'Klik "Rekam → teks (Whisper)" atau "Berkas audio" untuk mentranskripsi lewat server — jalan di browser apa pun, termasuk Safari, dan tetap tanpa API key.'],
            ['File audio', 'Klik Buat file audio untuk menaruh narasi di presentasi atau reel. Jalan tanpa kunci memakai TTS publik Google (bahasa Indonesia, MP3); kalau kunci Gemini tier gratis diisi, hasilnya WAV dengan pilihan suara yang lebih variatif.'],
          ].map(([t, d]) => (
            <div key={t} className="rounded-xl border border-white/5 bg-white/[0.03] p-3">
              <div className="font-medium text-zinc-100">{t}</div>
              <p className="mt-1 text-xs leading-relaxed text-zinc-400">{d}</p>
            </div>
          ))}
          <p className="text-xs text-zinc-500">{voices.length} voice terdeteksi di perangkat ini.</p>
        </aside>
      </div>
    </section>
  );
}
