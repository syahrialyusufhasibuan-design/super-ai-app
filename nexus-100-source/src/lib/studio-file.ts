/**
 * Format berkas proyek studio yang kecil dan terstruktur (JSON, versi 1).
 * Dipakai untuk simpan/muat hasil studio beserta input dan pengaturannya.
 */

export const STUDIO_FILE_APP = 'superai-studio';
export const STUDIO_FILE_VERSION = 1;

export interface StudioFile {
  app: typeof STUDIO_FILE_APP;
  version: typeof STUDIO_FILE_VERSION;
  studio: string;
  title: string;
  savedAt: string;
  brief?: string;
  /** Nilai input studio: tone, platform, kanal, audiens, format, durasi, CTA, warna, nama bisnis, dll. */
  inputs?: Record<string, string>;
  result: string;
}

const MAX_RESULT = 200_000;
const MAX_BRIEF = 20_000;
const MAX_INPUT = 60_000;
const MAX_FILE_BYTES = 1_500_000;

function cleanInputs(value: unknown): Record<string, string> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (typeof v !== 'string' || !v.trim()) continue;
    const key = k.slice(0, 40);
    if (key) out[key] = v.slice(0, MAX_INPUT);
  }
  return Object.keys(out).length ? out : undefined;
}

/** Bentuk berkas kecil: hanya field yang terisi, tanpa metadata berlebih. */
export function serializeStudioFile(input: {
  studio: string;
  title: string;
  brief?: string;
  inputs?: Record<string, string>;
  result: string;
}): string {
  const inputs = cleanInputs(input.inputs);
  const file: StudioFile = {
    app: STUDIO_FILE_APP,
    version: STUDIO_FILE_VERSION,
    studio: input.studio,
    title: input.title,
    savedAt: new Date().toISOString(),
    ...(input.brief?.trim() ? { brief: input.brief.trim().slice(0, MAX_BRIEF) } : {}),
    ...(inputs ? { inputs } : {}),
    result: input.result,
  };
  const json = JSON.stringify(file);
  if (new Blob([json]).size > MAX_FILE_BYTES) {
    throw new Error(
      `Hasil terlalu panjang untuk disimpan sebagai berkas proyek. ` +
      `Ukuran: ${new Blob([json]).size} byte. Batas: ${MAX_FILE_BYTES.toLocaleString('id-ID')} byte. ` +
      `Kecilkan hasil atau simpan dalam bentuk lain.`,
    );
  }
  return json;
}

export function parseStudioFile(raw: string, expectedStudio?: string): StudioFile {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error('Berkas tidak valid: bukan JSON. Pilih berkas yang disimpan dari studio ini.');
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Berkas tidak valid: struktur tidak dikenali.');
  }
  const o = data as Record<string, unknown>;
  if (o.app !== STUDIO_FILE_APP) {
    throw new Error('Berkas ini bukan berkas proyek studio SuperAI.');
  }
  if (o.version !== STUDIO_FILE_VERSION) {
    throw new Error('Versi berkas tidak didukung. Hanya versi 1 yang bisa dimuat.');
  }
  if (typeof o.result !== 'string' || !o.result.trim()) {
    throw new Error('Berkas tidak memuat hasil studio yang bisa dimuat.');
  }
  const studio = typeof o.studio === 'string' ? o.studio : '';
  if (expectedStudio && studio && studio !== expectedStudio) {
    throw new Error('Berkas ini milik studio lain. Muat berkas dari studio yang sesuai.');
  }
  const inputs = cleanInputs(o.inputs);
  return {
    app: STUDIO_FILE_APP,
    version: STUDIO_FILE_VERSION,
    studio: studio || expectedStudio || '',
    title: typeof o.title === 'string' ? o.title : '',
    savedAt: typeof o.savedAt === 'string' ? o.savedAt : '',
    ...(typeof o.brief === 'string' && o.brief.trim() ? { brief: o.brief.slice(0, MAX_BRIEF) } : {}),
    ...(inputs ? { inputs } : {}),
    result: o.result,
  };
}
