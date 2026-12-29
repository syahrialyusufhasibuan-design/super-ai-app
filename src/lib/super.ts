import { panelSpecs } from './models';
import { listProviders, type Cfg, type Gen, type Msg, type ProviderRun } from './providers';
import type { PanelShot, Settings } from './types';

export type { PanelShot };

const PERSONAS = [
  'Berpikir seperti analis yang dingin dan terukur: utamakan data, sebab-akibat, dan asumsi yang sering terlupakan.',
  'Berpikir seperti praktisi lapangan yang pragmatis: utamakan langkah yang bisa dikerjakan hari ini, biayanya, dan jebakan praktisnya.',
  'Berpikir seperti pengkritik yang tajam: cari kesalahan penalaran, risiko, dan opsi yang diabaikan jawaban umum.',
  'Berpikir seperti perencana strategis: lihat jangka panjang, efek kedua, dan pilihan yang paling tahan perubahan.',
  'Berpikir seperti periset yang hati-hati: bedakan fakta yang teruji dari dugaan, dan sebutkan cara memverifikasi tiap klaim.',
];

const PANEL_TIMEOUT_MS = 90_000;

async function collect(gen: Gen, messages: Msg[], cfg: Cfg, persona: string, signal?: AbortSignal): Promise<string> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), PANEL_TIMEOUT_MS);
  signal?.addEventListener('abort', () => ctrl.abort(), { once: true });
  const seeded: Msg[] = [{ role: 'system', content: persona }, ...messages];
  let out = '';
  try {
    for await (const chunk of gen(seeded, cfg, ctrl.signal)) out += chunk;
  } finally {
    clearTimeout(timer);
  }
  return out.trim();
}

function hasImages(messages: Msg[]): boolean {
  return messages.some((m) => Array.isArray(m.content) && m.content.some((p: any) => p.type === 'image_url'));
}

/**
 * Panel ahli: tiap anggota memakai penyedia/model berbeda supaya jawabannya benar-benar berbeda.
 * Semua berjalan paralel; antrean kuota per penyedia (text/ovh/llm7) membatasi sendiri tanpa saling tunggu.
 */
export async function buildPanel(
  settings: Settings,
  messages: Msg[],
  cfg: Cfg,
  signal: AbortSignal | undefined,
  onShot: (shot: PanelShot) => void,
): Promise<PanelShot[]> {
  const wanted = Math.max(2, Math.min(5, Number(process.env.SUPER_PANEL ?? 3)));
  const chain = listProviders(settings).filter((r) => (hasImages(messages) ? r.vision : true));
  const byId = new Map<string, ProviderRun>();
  for (const r of chain) if (!byId.has(r.id)) byId.set(r.id, r);

  // Daftar panel dari .env / Pengaturan menang, sisanya diambil dari rantai penyedia yang aktif.
  const chosen: ProviderRun[] = [];
  for (const spec of panelSpecs(settings, wanted)) {
    const run = listProviders(settings, spec).find((r) => spec.startsWith(`${r.id}:`) && (hasImages(messages) ? r.vision : true));
    if (run && !chosen.some((c) => c.id === run.id && c.model === run.model)) chosen.push(run);
  }
  byId.forEach((r) => {
    if (chosen.length < wanted) chosen.push(r);
  });

  const panel = chosen.slice(0, wanted);

  if (panel.length >= 2) {
    const shots = await Promise.all(
      panel.map(async (run, i) => {
        try {
          const text = await collect(run.gen, messages, cfg, PERSONAS[i % PERSONAS.length], signal);
          if (!text) throw new Error('jawaban kosong');
          return { index: i, label: run.label, status: 'jadi' as const, text };
        } catch (e) {
          return { index: i, label: run.label, status: 'gagal' as const, text: e instanceof Error ? e.message.slice(0, 140) : 'gagal' };
        }
      }),
    );
    shots.forEach(onShot);
    return shots;
  }

  // Satu penyedia saja (misalnya Pollinations seorang diri): pakai sudut pandang bergantian, berurutan.
  const run = panel[0] ?? chain[0];
  if (!run) return [];
  const shots: PanelShot[] = [];
  for (let i = 0; i < wanted; i++) {
    const label = `${run.label} · sudut ${i + 1}`;
    try {
      const text = await collect(run.gen, messages, { ...cfg, temperature: Math.min(1.1, cfg.temperature + i * 0.15) }, PERSONAS[i % PERSONAS.length], signal);
      if (!text) throw new Error('jawaban kosong');
      shots.push({ index: i, label, status: 'jadi', text });
    } catch (e) {
      shots.push({ index: i, label, status: 'gagal', text: e instanceof Error ? e.message.slice(0, 140) : 'gagal' });
    }
    onShot(shots[shots.length - 1]);
    if (signal?.aborted) break;
  }
  return shots;
}

/** Bahan mentah untuk judge: jawaban panel yang jadi, dipotong agar muat di permintaan. */
export function panelBrief(shots: PanelShot[]): string {
  const ok = shots.filter((s) => s.status === 'jadi' && s.text);
  if (!ok.length) return '';
  return ok
    .map((s, i) => `--- Jawaban ${i + 1} (${s.label}) ---\n${s.text.slice(0, 4000)}`)
    .join('\n\n')
    .slice(0, 14_000);
}
