'use client';
import { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, X } from 'lucide-react';
import { useCopied } from '@/lib/use-copied';
import { qrDataUrl } from '@/lib/qr';
import type { PublishResult } from '@/lib/publish';

/** Tautan publikasi + kode QR untuk PWA yang sudah diunggah ke hosting HTTPS. */
export default function PublishPanel({ result, onClose }: { result: PublishResult; onClose?: () => void }) {
  const { copied, copy } = useCopied();
  const [qr, setQr] = useState('');
  useEffect(() => {
    try {
      setQr(qrDataUrl(result.url));
    } catch {
      setQr('');
    }
  }, [result.url]);

  const warnings = result.warnings ?? [];
  return (
    <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-100">
      <div className="mb-2 flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="font-semibold text-emerald-200">Aplikasi sudah tayang di HTTPS</div>
          <a
            href={result.url}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-1 block break-all font-mono text-[11px] text-cyan-200 underline"
          >
            {result.url}
          </a>
        </div>
        {onClose && (
          <button onClick={onClose} title="Tutup" className="rounded p-1 text-emerald-200/70 hover:bg-white/10">
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {qr ? (
          <img src={qr} alt={`Kode QR untuk ${result.url}`} className="h-36 w-36 shrink-0 rounded-lg bg-white p-1.5" />
        ) : (
          <div className="flex h-36 w-36 shrink-0 items-center justify-center rounded-lg border border-white/10 text-[10px] text-emerald-200/70">
            QR belum siap
          </div>
        )}
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="text-[11px] leading-relaxed text-emerald-100/90">
            Pindai QR dengan HP untuk membuka alamat HTTPS ini. Tombol <b>Pasang</b> dan pemberitahuan{' '}
            <b>Pembaruan tersedia</b> bekerja dari alamat ini. Tekan Publikasikan lagi setelah aplikasi diubah untuk memperbarui
            situs yang sama.
          </p>
          <div className="flex flex-wrap gap-1.5">
            <a href={result.url} target="_blank" rel="noopener noreferrer" className="btn btn-ghost !py-1 text-[11px]">
              <ExternalLink className="h-3.5 w-3.5" /> Buka
            </a>
            <button onClick={() => void copy('url', result.url)} className="btn btn-ghost !py-1 text-[11px]">
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} {copied ? 'Tersalin' : 'Salin tautan'}
            </button>
            {result.adminUrl && (
              <a href={result.adminUrl} target="_blank" rel="noopener noreferrer" className="btn btn-ghost !py-1 text-[11px]">
                Dasbor Netlify
              </a>
            )}
          </div>
          {warnings.length > 0 && <p className="text-[11px] text-amber-200">Catatan audit: {warnings.join(' ')}</p>}
        </div>
      </div>
    </div>
  );
}
