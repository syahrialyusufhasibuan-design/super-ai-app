/**
 * Persistensi laporan PDF DocForge di localStorage — untuk Artifacts + Merge PDF.
 */
import type { ReportIn } from './doc-export';
import { workspaceKey } from './profiles';

const KEY = 'superai.reports.v1';
const MAX = 40;

export interface SavedReport extends ReportIn {
  id: string;
  savedAt: number;
}

export function loadReports(): SavedReport[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(workspaceKey(KEY));
    const list = raw ? (JSON.parse(raw) as SavedReport[]) : [];
    return Array.isArray(list) ? list.filter((r) => r && r.title && Array.isArray(r.sections)) : [];
  } catch {
    return [];
  }
}

export function saveReport(report: ReportIn): SavedReport {
  const full: SavedReport = {
    ...report,
    id: `rpt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    savedAt: Date.now(),
  };
  const next = [full, ...loadReports().filter((r) => r.title !== report.title)].slice(0, MAX);
  try {
    localStorage.setItem(workspaceKey(KEY), JSON.stringify(next));
  } catch {
    /* quota */
  }
  return full;
}

export function removeReport(id: string): SavedReport[] {
  const next = loadReports().filter((r) => r.id !== id);
  try {
    localStorage.setItem(workspaceKey(KEY), JSON.stringify(next));
  } catch {
    /* ignore */
  }
  return next;
}

export function clearReports() {
  try {
    localStorage.removeItem(workspaceKey(KEY));
  } catch {
    /* ignore */
  }
}
