'use client';

import { ShieldAlert } from 'lucide-react';
import { describePrivacy, type PrivacyFinding } from '@/lib/privacy-guard';

/** Peringatan data sensitif sebelum prompt atau lampiran dikirim ke penyedia AI. */
export default function PrivacyNotice({
  findings,
  testId = 'privacy-warning',
  className = '',
}: {
  findings: PrivacyFinding[];
  testId?: string;
  className?: string;
}) {
  if (!findings.length) return null;
  return (
    <p
      role="status"
      data-testid={testId}
      className={`flex items-start gap-2 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-[11px] leading-relaxed text-amber-200 ${className}`}
    >
      <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <span>
        Terdeteksi data sensitif: {describePrivacy(findings)}. Data ini disamarkan otomatis sebelum dikirim ke AI.
      </span>
    </p>
  );
}
