/**
 * Jembatan ke Reason Worker: mengirim kode + kasus uji ke thread terpisah dan memotongnya
 * tepat waktu. Loop tanpa akhir tidak bisa dihentikan dari dalam worker, jadi satu-satunya
 * perlindungan yang jujur adalah terminate() dari thread induk.
 */
import type { ReasonTask, RunReport } from './reason';

export const RUN_TIMEOUT_MS = 8_000;

let seq = 0;

export function runReason(task: ReasonTask, timeoutMs = RUN_TIMEOUT_MS): Promise<RunReport> {
  if (typeof window === 'undefined' || typeof Worker === 'undefined') {
    return Promise.resolve({ results: [], logs: [], ok: false, timedOut: false, error: 'Web Worker tidak tersedia di lingkungan ini.' });
  }
  const id = ++seq;
  return new Promise((resolve) => {
    let settled = false;
    let w: Worker;
    try {
      w = new Worker('/workers/reason-worker.js');
    } catch (e) {
      resolve({ results: [], logs: [], ok: false, timedOut: false, error: String((e as Error).message || e) });
      return;
    }
    const finish = (r: RunReport) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        w.terminate();
      } catch {
        /* worker sudah mati */
      }
      resolve(r);
    };
    const timer = setTimeout(() => finish({ results: [], logs: [], ok: false, timedOut: true }), timeoutMs);
    w.onmessage = (ev: MessageEvent) => {
      const d = ev.data as { id: number; ok?: boolean; results?: RunReport['results']; logs?: string[]; error?: string };
      if (!d || d.id !== id) return;
      const results = d.results || [];
      finish({
        results,
        logs: d.logs || [],
        ok: Boolean(d.ok),
        timedOut: false,
        error: d.error,
      });
    };
    w.onerror = () => finish({ results: [], logs: [], ok: false, timedOut: false, error: 'Worker berhenti karena galat saat memuat kode.' });
    w.postMessage({ id, code: task.code, cases: task.cases });
  });
}
