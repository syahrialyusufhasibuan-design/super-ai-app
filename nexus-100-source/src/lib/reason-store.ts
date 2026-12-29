/**
 * Riwayat rencana penalaran yang sudah dibuktikan. Disimpan beserta laporan verifier-nya supaya
 * lencana mutu di panel Artefak bisa memeriksa ulang, bukan percaya pada catatan lama.
 */
import type { ReasonTask, RunReport } from './reason';
import { workspaceKey } from './profiles';

const KEY = 'superai.reason.v1';
const MAX = 20;

export interface SavedPlan {
  id: string;
  savedAt: number;
  prompt: string;
  task: ReasonTask;
  report: RunReport;
}

export function loadPlans(): SavedPlan[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(workspaceKey(KEY));
    const list = raw ? (JSON.parse(raw) as SavedPlan[]) : [];
    return Array.isArray(list) ? list.filter((p) => p && p.task && Array.isArray(p.task.cases)) : [];
  } catch {
    return [];
  }
}

export function savePlan(task: ReasonTask, report: RunReport, prompt: string): SavedPlan {
  const full: SavedPlan = {
    id: `rsn-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    savedAt: Date.now(),
    prompt: prompt.slice(0, 400),
    task,
    report,
  };
  const next = [full, ...loadPlans().filter((p) => p.task.title !== task.title)].slice(0, MAX);
  try {
    localStorage.setItem(workspaceKey(KEY), JSON.stringify(next));
  } catch {
    /* penyimpanan perangkat penuh */
  }
  return full;
}

export function removePlan(id: string): SavedPlan[] {
  const next = loadPlans().filter((p) => p.id !== id);
  try {
    localStorage.setItem(workspaceKey(KEY), JSON.stringify(next));
  } catch {
    /* abaikan */
  }
  return next;
}
