'use client';

import { useMemo } from 'react';
import { ShieldAlert } from 'lucide-react';
import { describePrivacy, redactPrivacy, type PrivacyFinding } from '@/lib/privacy-guard';

export default function PrivacyNotice({
  findings,
  testId = 'privacy-warning',
  className = '',
  text,
  blockSend = false,
  onBlockSendChange,
}: {
  findings: PrivacyFinding[];
  testId?: string;
  className?: string;
  text?: string;
  blockSend?: boolean;
  onBlockSendChange?: (value: boolean) => void;
}) {
  const redacted = useMemo(() => {
    if (!text) return '';
    return redactPrivacy(text.slice(0, 200_000)).text;
  }, [text]);

  if (!findings.length) return null;

  const renderToggle = (scopeTestId: string, inputTestId: string) => (
    <label
      data-testid={scopeTestId}
      className="flex items-center gap-2 text-[11px] text-amber-100/90"
    >
      <input
        type="checkbox"
        data-testid={inputTestId}
        checked={blockSend}
        onChange={(e) => onBlockSendChange?.(e.target.checked)}
        className="accent-amber-400"
      />
      Mode ketat: blokir pengiriman bila ada data sensitif
    </label>
  );

  const renderPreview = (scopeTestId: string) => (
    <div data-testid={scopeTestId} className="rounded-lg border border-amber-500/20 bg-black/30 p-2">
      <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-amber-200/80">Pratinjau teks tersamar</p>
      <pre className="max-h-40 overflow-auto whitespace-pre-wrap text-[11px] leading-relaxed text-amber-100/90">{redacted}</pre>
    </div>
  );

  return (
    <div className={`space-y-2 ${className}`}>
      <p
        role="status"
        data-testid={testId}
        className="flex items-start gap-2 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-[11px] leading-relaxed text-amber-200"
      >
        <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span>
          Terdeteksi data sensitif: {describePrivacy(findings)}. Data ini disamarkan otomatis sebelum dikirim ke AI.
        </span>
      </p>

      {text && (
        <>
          {renderPreview(`${testId}-preview`)}
          {renderPreview('privacy-preview')}
        </>
      )}

      {onBlockSendChange && (
        <>
          {renderToggle(`${testId}-block-send`, `${testId}-strict`)}
          {renderToggle('privacy-block-send', 'privacy-strict-toggle')}
        </>
      )}
    </div>
  );
}