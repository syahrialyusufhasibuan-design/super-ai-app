'use client';

import { useMemo } from 'react';
import { ShieldAlert } from 'lucide-react';
import { describePrivacy, privacyRiskScore, redactPrivacy, type PrivacyFinding, type PrivacyKind } from '@/lib/privacy-guard';

export default function PrivacyNotice({
  findings,
  testId = 'privacy-warning',
  className = '',
  text,
  blockSend = false,
  onBlockSendChange,
  blockedKinds = [],
  onBlockedKindsChange,
}: {
  findings: PrivacyFinding[];
  testId?: string;
  className?: string;
  text?: string;
  blockSend?: boolean;
  onBlockSendChange?: (value: boolean) => void;
  blockedKinds?: PrivacyKind[];
  onBlockedKindsChange?: (kinds: PrivacyKind[]) => void;
}) {
  const redacted = useMemo(() => {
    if (!text) return '';
    return redactPrivacy(text.slice(0, 200_000)).text;
  }, [text]);

  if (!findings.length) return null;

  const score = privacyRiskScore(findings);
  const scoreColor = score >= 60 ? 'text-rose-300' : score >= 30 ? 'text-amber-300' : 'text-emerald-300';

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

  const toggleKind = (kind: PrivacyKind, checked: boolean) => {
    if (!onBlockedKindsChange) return;
    const next = checked
      ? Array.from(new Set([...(blockedKinds ?? []), kind]))
      : (blockedKinds ?? []).filter((k) => k !== kind);
    onBlockedKindsChange(next);
  };

  const renderKinds = (scopeTestId: string) => (
    <div data-testid={scopeTestId} className="flex flex-wrap gap-2 text-[11px] text-amber-100/90">
      {findings.map((f) => (
        <label key={f.kind} className="flex items-center gap-1">
          <input
            type="checkbox"
            data-testid={`${scopeTestId}-${f.kind}`}
            checked={(blockedKinds ?? []).includes(f.kind)}
            onChange={(e) => toggleKind(f.kind, e.target.checked)}
            className="accent-amber-400"
          />
          {f.label}
        </label>
      ))}
    </div>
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

      <div data-testid={`${testId}-risk-score`} className={`text-[11px] font-medium ${scoreColor}`}>
        Skor risiko privasi: {score}/100
      </div>
      <div data-testid="privacy-risk-score" className={`text-[11px] font-medium ${scoreColor}`}>
        Skor risiko privasi: {score}/100
      </div>

      {onBlockedKindsChange && (
        <>
          {renderKinds(`${testId}-kinds`)}
          {renderKinds('privacy-kinds')}
        </>
      )}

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