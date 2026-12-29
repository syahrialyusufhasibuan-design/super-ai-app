'use client';
import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, FlaskConical, Loader2, Play, Trash2 } from 'lucide-react';
import { genPixazoVideo } from '@/lib/client';
import { renderReel } from '@/lib/browser-ai';
import type { Settings } from '@/lib/types';

/** Bingkai uji kecil yang dibuat lokal — tidak memakai kuota gambar. */
function testFrame(): string {
  const c = document.createElement('canvas');
  c.width = 640;
  c.height = 360;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createLinearGradient(0, 0, 640, 360);
    g.addColorStop(0, '#0ea5e9');
    g.addColorStop(1, '#7c3aed');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 640, 360);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Uji Pixazo', 320, 175);
    ctx.font = '18px system-ui, sans-serif';
    ctx.fillText('bingkai uji lokal', 320, 210);
  }
  return c.toDataURL('image/png');
}

/**
 * Panel uji SEMENTARA untuk Pixazo image-to-video.
 * Kunci yang diketik di sini hanya hidup di komponen ini (tidak disimpan ke Pengaturan/localStorage).
 * Hapus komponen ini beserta pemakaiannya di VideoStudio setelah pengujian selesai.
 */
export default function PixazoTestPanel({ settings, onQuota }: { settings: Settings; onQuota: (ms: number) => void }) {
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState<'' | 'pixazo' | 'fallback'>('');
  const [log, setLog] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [pixazoClip, setPixazoClip] = useState('');
  const [fallbackClip, setFallbackClip] = useState('');
  const [progress, setProgress] = useState(0);
  const ctrl = useRef<AbortController | null>(null);
  const urls = useRef<string[]>([]);

  const track = (url: string) => {
    urls.current.push(url);
    return url;
  };
  const revoke = (url: string) => {
    if (!url) return;
    urls.current = urls.current.filter((u) => u !== url);
    URL.revokeObjectURL(url);
  };

  useEffect(
    () => () => {
      ctrl.current?.abort();
      urls.current.forEach((u) => URL.revokeObjectURL(u));
      urls.current = [];
    },
    [],
  );

  const addLog = (line: string) => setLog((l) => [...l.slice(-19), line]);

  const testPixazo = async () => {
    const apiKey = key.trim();
    if (!apiKey) return setError('Masukkan kunci Pixazo asli dulu (hanya dipakai di panel ini).');
    setError('');
    setBusy('pixazo');
    setProgress(0);
    setLog([]);
    if (pixazoClip) {
      revoke(pixazoClip);
      setPixazoClip('');
    }
    const c = new AbortController();
    ctrl.current = c;
    addLog('Mengirim bingkai uji lokal ke Pixazo dengan kunci sementara…');
    try {
      const hasil = await genPixazoVideo(
        { image: testFrame(), prompt: 'Kamera bergerak perlahan ke kanan, cahaya lembut', duration: 4 },
        { ...settings, pixazoApiKey: apiKey },
        c.signal,
      );
      addLog(`Pixazo berhasil. URL video: ${hasil.url}`);
      setPixazoClip(hasil.url);
      setProgress(1);
    } catch (e) {
      if (c.signal.aborted) return;
      const err = e as Error & { retryAfterMs?: number };
      if (err.retryAfterMs) onQuota(err.retryAfterMs);
      setError(`Jalur Pixazo gagal: ${err.message}`);
      addLog(`Pixazo gagal: ${err.message}`);
    } finally {
      if (ctrl.current === c) ctrl.current = null;
      setBusy('');
    }
  };

  const testFallback = async () => {
    setError('');
    setBusy('fallback');
    setProgress(0);
    setLog([]);
    if (fallbackClip) {
      revoke(fallbackClip);
      setFallbackClip('');
    }
    const c = new AbortController();
    ctrl.current = c;
    addLog('Memaksa Pixazo gagal memakai kunci salah (bukan kunci asli)…');
    try {
      await genPixazoVideo({ image: testFrame(), prompt: 'uji gagal sengaja', duration: 4 }, { ...settings, pixazoApiKey: 'uji-fallback-salah-sengaja' }, c.signal);
      addLog('Pixazo ternyata menjawab sukses dengan kunci salah — fallback tidak bisa diuji dengan cara ini.');
      setError('Pixazo tidak menolak kunci salah. Coba periksa ulang endpoint atau pengaturan kunci.');
      return;
    } catch (e) {
      if (c.signal.aborted) return;
      const err = e as Error & { retryAfterMs?: number };
      if (err.retryAfterMs) onQuota(err.retryAfterMs);
      addLog(`Pixazo gagal seperti diharapkan: ${err.message}`);
    }
    try {
      addLog('Beralih ke animatik lokal — merender klip uji 2 detik…');
      const blob = await renderReel({
        scenes: [{ url: testFrame(), caption: 'Uji fallback animatik lokal', seconds: 2 }],
        width: 640,
        height: 360,
        title: 'Uji fallback Pixazo',
        onProgress: setProgress,
        signal: c.signal,
      });
      const url = track(URL.createObjectURL(blob));
      setFallbackClip(url);
      const pesan = `Fallback lokal berhasil: klip animatik lokal dirender (${Math.round(blob.size / 1024)} KB).`;
      addLog(pesan);
      setError('');
      setProgress(1);
    } catch (e) {
      if (c.signal.aborted) return;
      const msg = e instanceof Error ? e.message : String(e);
      setError(`Fallback animatik lokal juga gagal: ${msg}`);
      addLog(`Fallback lokal gagal: ${msg}`);
    } finally {
      if (ctrl.current === c) ctrl.current = null;
      setBusy('');
    }
  };

  const clearAll = () => {
    if (pixazoClip) revoke(pixazoClip);
    if (fallbackClip) revoke(fallbackClip);
    setPixazoClip('');
    setFallbackClip('');
    setLog([]);
    setError('');
    setProgress(0);
  };

  return (
    <div className="mt-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-amber-200">
          <FlaskConical className="h-3.5 w-3.5" /> Panel uji sementara Pixazo
        </span>
        <span className="chip !border-amber-500/40 !text-[10px] !text-amber-200">sementara — bisa dihapus setelah uji</span>
        <button onClick={clearAll} disabled={Boolean(busy)} className="btn btn-ghost ml-auto !py-1 text-[11px] disabled:opacity-40">
          <Trash2 className="h-3 w-3" /> Bersihkan hasil
        </button>
      </div>
      <p className="mb-2 text-[11px] leading-relaxed text-zinc-400">
        Kunci di bawah hanya dipakai di panel ini dan tidak disimpan ke Pengaturan atau perangkat. Bingkai uji dibuat lokal,
        jadi pengujian tidak memakai kuota gambar.
      </p>
      <div className="flex flex-wrap gap-2">
        <input
          type="password"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          placeholder="Tempel kunci Pixazo asli di sini"
          aria-label="Kunci Pixazo sementara untuk pengujian"
          autoComplete="off"
          spellCheck={false}
          className="input min-w-56 flex-1 font-mono text-xs"
          disabled={Boolean(busy)}
        />
        <button onClick={() => void testPixazo()} disabled={Boolean(busy) || !key.trim()} className="btn btn-primary !py-1.5 text-xs disabled:opacity-40">
          {busy === 'pixazo' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />} Uji Pixazo (kunci nyata)
        </button>
        <button onClick={() => void testFallback()} disabled={Boolean(busy)} className="btn btn-ghost !py-1.5 text-xs disabled:opacity-40">
          {busy === 'fallback' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <AlertTriangle className="h-3.5 w-3.5" />} Uji fallback lokal
        </button>
      </div>

      {Boolean(busy) && (
        <div className="mt-2">
          <p className="text-[11px] text-cyan-200">
            {busy === 'pixazo' ? 'Menunggu Pixazo membuat video (bisa sampai beberapa menit)…' : 'Menguji kegagalan Pixazo lalu merender animatik lokal…'}
            {progress > 0 ? ` (${Math.round(progress * 100)}%)` : ''}
          </p>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10">
            <div className="h-full bg-cyan-400 transition-all" style={{ width: `${Math.round(progress * 100)}%` }} />
          </div>
        </div>
      )}

      {error && (
        <p className="mt-2 flex items-start gap-1.5 text-xs text-amber-300" role="alert">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {error}
        </p>
      )}

      {log.length > 0 && (
        <ul className="mt-2 space-y-0.5 rounded-lg bg-black/30 p-2 text-[11px] text-zinc-300">
          {log.map((line, i) => (
            <li key={`${i}-${line.slice(0, 20)}`} className="flex gap-1.5">
              <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 opacity-50" />
              <span className="break-all">{line}</span>
            </li>
          ))}
        </ul>
      )}

      {pixazoClip && (
        <div className="mt-2">
          <p className="mb-1 text-[11px] font-semibold text-emerald-300">Hasil Pixazo</p>
          <video src={pixazoClip} controls className="w-full max-w-md rounded-xl border border-white/10" />
        </div>
      )}
      {fallbackClip && (
        <div className="mt-2">
          <p className="mb-1 text-[11px] font-semibold text-emerald-300">Hasil fallback animatik lokal</p>
          <video src={fallbackClip} controls className="w-full max-w-md rounded-xl border border-white/10" />
        </div>
      )}
    </div>
  );
}
