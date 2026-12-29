const BASE = 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1/audio/transcriptions';

/** Model whisper yang terbuka di endpoint publik OVH (tanpa kunci). */
export const STT_MODELS = [
  { id: 'whisper-large-v3-turbo', label: 'Whisper v3 Turbo (cepat)' },
  { id: 'whisper-large-v3', label: 'Whisper v3 (paling akurat)' },
];

export interface Transcript {
  text: string;
  language?: string;
  duration?: number;
  waitedMs: number;
  model: string;
}

/**
 * Transkripsi server-side: browser apa pun bisa dipakai (tidak perlu Web Speech), asal ada berkas audio.
 * Tanpa antrean lokal: bila endpoint publik membatasi permintaan, error langsung dikembalikan.
 */
export async function transcribe(bytes: ArrayBuffer, mime: string, filename: string, model: string): Promise<Transcript> {
  const useModel = STT_MODELS.some((m) => m.id === model) ? model : STT_MODELS[0].id;

  const form = new FormData();
  form.append('file', new Blob([bytes], { type: mime || 'audio/webm' }), filename);
  form.append('model', useModel);

  const res = await fetch(BASE, { method: 'POST', body: form, signal: AbortSignal.timeout(150_000) });
  if (!res.ok) {
    const body = (await res.text().catch(() => '')).slice(0, 300);
    if (res.status === 402 || res.status === 429)
      throw new Error('Penyedia transkripsi gratis sedang membatasi permintaan (HTTP ' + res.status + '). Coba lagi beberapa saat.');
    throw new Error(`Transkripsi membalas HTTP ${res.status} ${body}`);
  }

  const data = (await res.json()) as { text?: string; language?: string; duration?: number };
  const text = String(data.text ?? '').trim();
  if (!text) throw new Error('Rekaman tidak berisi suara yang bisa dibaca.');
  return { text, language: data.language, duration: data.duration, waitedMs: 0, model: useModel };
}

export function sttCooldownMs(): number {
  return 0;
}
