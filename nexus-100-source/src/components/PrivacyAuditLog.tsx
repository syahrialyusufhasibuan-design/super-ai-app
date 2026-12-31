'use client';

import { useEffect, useState } from 'react';
import { History } from 'lucide-react';
import { describePrivacy } from '@/lib/privacy-guard';
import {
  clearPrivacyAudit,
  loadPrivacyAudit,
  PRIVACY_AUDIT_EVENT,
  privacyAuditLabel,
  type PrivacyAuditEntry,
} from '@/lib/privacy-audit';

/** Riwayat singkat audit privasi: temuan, tindakan, waktu, dan konteks. */
export default function PrivacyAuditLog({ className = '' }: { className?: string }) {
  const [entries, setEntries] = useState<PrivacyAuditEntry[]>([]);

  useEffect(() => {
    const sync = () => setEntries(loadPrivacyAudit());
    sync();
    window.addEventListener(PRIVACY_AUDIT_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(PRIVACY_AUDIT_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  if (!entries.length) return null;

  return (
    <details
      data-testid="privacy-audit-log"
      className={`rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-[11px] text-zinc-300 ${className}`}
    >
      <summary className="flex cursor-pointer items-center gap-1.5 text-zinc-400">
        <History className="h-3.5 w-3.5" />
        Riwayat audit privasi ({entries.length})
      </summary>
      <ul className="mt-2 max-h-36 space-y-1 overflow-y-auto">
        {entries.slice(0, 10).map((entry) => (
          <li key={entry.id} data-testid="privacy-audit-entry" className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="text-zinc-500">{new Date(entry.at).toLocaleTimeString('id-ID')}</span>
            <span className="font-medium text-amber-200">{privacyAuditLabel(entry.action)}</span>
            <span className="text-zinc-400">{entry.context}</span>
            <span className="text-zinc-500">{describePrivacy(entry.findings)}</span>
            {entry.note && <span className="w-full text-[10px] text-zinc-500">{entry.note}</span>}
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() => clearPrivacyAudit()}
        className="mt-1.5 text-[10px] text-zinc-500 underline decoration-dotted hover:text-zinc-300"
      >
        Hapus riwayat
      </button>
    </details>
  );
}
