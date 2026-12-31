import { privacyRiskScore, type PrivacyFinding } from './privacy-guard';

/**
 * Catatan audit privasi: menyimpan temuan, tindakan, waktu, dan konteks
 * di perangkat pengguna (localStorage) tanpa menyimpan teks asli.
 */

export type PrivacyAuditAction = 'terdeteksi' | 'diblokir' | 'dikirim';

export interface PrivacyAuditEntry {
  id: string;
  at: number;
  action: PrivacyAuditAction;
  findings: PrivacyFinding[];
  riskScore: number;
  context: string;
  note?: string;
}

export const PRIVACY_AUDIT_KEY = 'superai.privacy-audit.v1';
export const PRIVACY_AUDIT_EVENT = 'superai:privacy-audit';
const MAX_ENTRIES = 50;

const ACTIONS: PrivacyAuditAction[] = ['terdeteksi', 'diblokir', 'dikirim'];

export function privacyAuditLabel(action: PrivacyAuditAction): string {
  if (action === 'diblokir') return 'Diblokir';
  if (action === 'dikirim') return 'Dikirim tersamar';
  return 'Terdeteksi';
}

function isEntry(value: unknown): value is PrivacyAuditEntry {
  if (!value || typeof value !== 'object') return false;
  const item = value as Partial<PrivacyAuditEntry>;
  return (
    typeof item.id === 'string' &&
    typeof item.at === 'number' &&
    typeof item.context === 'string' &&
    typeof item.action === 'string' &&
    ACTIONS.includes(item.action as PrivacyAuditAction) &&
    Array.isArray(item.findings)
  );
}

function baca(): PrivacyAuditEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(PRIVACY_AUDIT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isEntry).slice(0, MAX_ENTRIES);
  } catch {
    return [];
  }
}

function tulis(entries: PrivacyAuditEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PRIVACY_AUDIT_KEY, JSON.stringify(entries.slice(0, MAX_ENTRIES)));
  } catch {
    /* penyimpanan penuh atau diblokir: catatan audit dilewati */
  }
  try {
    window.dispatchEvent(new Event(PRIVACY_AUDIT_EVENT));
  } catch {
    /* abaikan */
  }
}

/** Baca seluruh catatan audit privasi, terbaru lebih dulu. */
export function loadPrivacyAudit(): PrivacyAuditEntry[] {
  return baca();
}

/** Catat satu tindakan privasi. Mengembalikan null bila tidak ada temuan. */
export function recordPrivacyAudit(input: {
  action: PrivacyAuditAction;
  findings: PrivacyFinding[];
  context: string;
  note?: string;
}): PrivacyAuditEntry | null {
  const findings = (input.findings ?? []).filter((item) => item && item.count > 0);
  if (!findings.length) return null;
  const entry: PrivacyAuditEntry = {
    id: `pa-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    at: Date.now(),
    action: input.action,
    findings: findings.map((item) => ({ ...item })),
    riskScore: privacyRiskScore(findings),
    context: input.context,
    ...(input.note ? { note: input.note } : {}),
  };
  tulis([entry, ...baca()]);
  return entry;
}

/** Hapus semua catatan audit privasi di perangkat ini. */
export function clearPrivacyAudit(): void {
  tulis([]);
}
