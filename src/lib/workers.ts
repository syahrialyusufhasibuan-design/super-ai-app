/**
 * Web Worker helpers — isolasi CPU dari UI thread.
 * Worker di /public/workers/* tidak punya DOM; hanya postMessage.
 */

export type WorkerRequest =
  | { type: 'lint-html'; html: string }
  | { type: 'validate-deck'; deck: unknown };

export interface WorkerResponse {
  id: number;
  ok: boolean;
  problems?: string[];
  issues?: string[];
  error?: string;
}

let seq = 0;

/** Jalankan tugas di worker sekali, dengan timeout. */
export function runDocWorker(req: WorkerRequest, timeoutMs = 8_000): Promise<WorkerResponse> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || typeof Worker === 'undefined') {
      resolve({ id: 0, ok: false, error: 'Worker tidak tersedia di lingkungan ini.' });
      return;
    }
    const id = ++seq;
    let settled = false;
    const finish = (r: WorkerResponse) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        w.terminate();
      } catch {
        /* ignore */
      }
      resolve(r);
    };
    const timer = setTimeout(() => finish({ id, ok: false, error: 'Worker timeout' }), timeoutMs);
    let w: Worker;
    try {
      w = new Worker('/workers/doc-worker.js');
    } catch (e) {
      finish({ id, ok: false, error: String((e as Error).message || e) });
      return;
    }
    w.onmessage = (ev: MessageEvent) => {
      const data = ev.data as WorkerResponse;
      if (data && data.id === id) finish(data);
    };
    w.onerror = () => finish({ id, ok: false, error: 'Worker error' });
    w.postMessage({ id, ...req });
  });
}
