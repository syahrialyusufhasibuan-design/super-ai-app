'use client';
import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, ShieldAlert, X } from 'lucide-react';
import { runStartupHealth, type StartupReport } from '@/lib/startup-health';
import type { Settings } from '@/lib/types';

const DISMISS_KEY = 'superai.startup-health.dismiss.v2';

function signatureOf(report: StartupReport): string {
  return report.warnings.map((w) => `${w.kind}:${w.level}:${w.message}`).join('|');
}

/**
 * Banner pemeriksaan saat mulai: hanya tampil bila ada peringatan penyedia, kuota, atau
 * penyimpanan. Penutupan disimpan per sesi tab, jadi muat ulang halaman memunculkan lagi.
 */
export default function StartupHealthBanner({
  settings,
  onOpenSettings,
  onOpenHealth,
}: {
  settings: Settings;
  onOpenSettings: () => void;
  onOpenHealth: () => void;
}) {
  const [report, setReport] = useState<StartupReport | null>(null);
  const [hidden, setHidden] = useState(false);
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    let alive = true;
    void runStartupHealth(settings).then((r) => {
      if (!alive) return;
      try {
        if (sessionStorage.getItem(DISMISS_KEY) === signatureOf(r)) setHidden(true);
      } catch {
        /* sessionStorage bisa ditolak */
      }
      setReport(r);
    });
    return () => {
      alive = false;
    };
    // Pemeriksaan hanya sekali saat mulai; perubahan pengaturan berikutnya tidak perlu memicu ulang.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!report || hidden || !report.warnings.length) return null;
  const hasError = report.warnings.some((w) => w.level === 'error');

  const dismiss = () => {
    try {
      sessionStorage.setItem(DISMISS_KEY, signatureOf(report));
    } catch {
      /* abaikan */
    }
    setHidden(true);
  };

  return (
    <div
      role={hasError ? 'alert' : 'status'}
      className={`flex items-start gap-2 border-b px-4 py-2 text-[12px] ${
        hasError ? 'border-rose-500/30 bg-rose-500/10 text-rose-200' : 'border-amber-500/30 bg-amber-500/10 text-amber-200'
      }`}
    >
      {hasError ? <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />}
      <div className="min-w-0 flex-1">
        <div className="mb-0.5 flex items-center gap-1.5 font-semibold">
          Pemeriksaan awal
          <span className="font-normal opacity-70">· penyedia AI, kuota, penyimpanan</span>
        </div>
        <ul className="space-y-0.5">
          {report.warnings.map((w) => (
            <li key={`${w.kind}-${w.message}`}>{w.message}</li>
          ))}
        </ul>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          <button onClick={onOpenSettings} className="rounded-lg bg-white/10 px-2 py-0.5 text-[11px] hover:bg-white/20">
            Buka Pengaturan
          </button>
          <button onClick={onOpenHealth} className="rounded-lg bg-white/10 px-2 py-0.5 text-[11px] hover:bg-white/20">
            Periksa &amp; Perbaiki
          </button>
        </div>
      </div>
      <button onClick={dismiss} title="Tutup untuk sesi ini" className="rounded p-1 opacity-70 hover:bg-white/10 hover:opacity-100">
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
