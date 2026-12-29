let tokenPromise: Promise<string> | null = null;

async function ambilToken(signal?: AbortSignal): Promise<string> {
  if (!tokenPromise) {
    tokenPromise = (async () => {
      let res: Response;
      try {
        res = await fetch('/api/repair?access=1', { cache: 'no-store', signal });
      } catch (error) {
        if (signal?.aborted || (error as Error).name === 'AbortError') throw error;
        throw new Error('Server SuperAI tidak dapat dihubungi. Jalankan jalan.bat lalu buka alamat yang ditampilkan di jendela server.');
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || typeof data.token !== 'string') throw new Error(data.error ?? 'Akses perbaikan lokal tidak tersedia.');
      return data.token as string;
    })().catch((error) => {
      tokenPromise = null;
      throw error;
    });
  }
  return tokenPromise;
}

async function kirim(init: RequestInit, signal?: AbortSignal, segarkan = false): Promise<Response> {
  if (segarkan) tokenPromise = null;
  const token = await ambilToken(signal);
  const headers = new Headers(init.headers);
  headers.set('x-superai-repair-token', token);
  try {
    return await fetch('/api/repair', { ...init, headers, signal });
  } catch (error) {
    if (signal?.aborted || (error as Error).name === 'AbortError') throw error;
    throw new Error('Server SuperAI tidak dapat dihubungi. Jalankan jalan.bat lalu buka alamat yang ditampilkan di jendela server.');
  }
}

export async function repairFetch(init: RequestInit = {}, signal?: AbortSignal): Promise<Response> {
  const pertama = await kirim(init, signal);
  if (pertama.status !== 401) return pertama;
  return kirim(init, signal, true);
}

export async function repairPost<T>(body: unknown, signal?: AbortSignal): Promise<T> {
  const res = await repairFetch({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, signal);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err: Error & { retryAfterMs?: number; status?: number } = new Error(data.error ?? `HTTP ${res.status}`);
    err.retryAfterMs = data.retryAfterMs;
    err.status = res.status;
    throw err;
  }
  return data as T;
}
