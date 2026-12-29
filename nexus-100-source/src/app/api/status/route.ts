import { NextRequest } from 'next/server';
import { gateStatus, lajuGabungan } from '@/lib/gate';
import { imageCacheInfo } from '@/lib/image-store';
import { liveCatalog, SEED_MODELS } from '@/lib/models';
import { STT_MODELS } from '@/lib/stt';
import { freeModels, ollamaModels, withDefaults } from '@/lib/providers';
import { DEFAULT_KILO_MODEL } from '@/lib/kilo';
import type { Settings } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Batas keras satu panggilan: status harus selalu menjawab, walau penyedia atau server lokal menggantung. */
function denganBatas<T>(janji: Promise<T>, ms: number, cadangan: T): Promise<T> {
  return new Promise<T>((resolve) => {
    let selesai = false;
    const timer = setTimeout(() => {
      if (selesai) return;
      selesai = true;
      resolve(cadangan);
    }, ms);
    janji
      .then((nilai) => {
        if (selesai) return;
        selesai = true;
        clearTimeout(timer);
        resolve(nilai);
      })
      .catch(() => {
        if (selesai) return;
        selesai = true;
        clearTimeout(timer);
        resolve(cadangan);
      });
  });
}

export async function POST(req: NextRequest) {
  const raw = (await req.json().catch(() => ({}))) as { settings?: Partial<Settings>; refresh?: boolean };
  const s: Settings = withDefaults(raw.settings);

  const [models, ollama, catalog] = await Promise.all([
    denganBatas(freeModels().catch(() => ({ models: [], online: false })), 5000, { models: [], online: false }),
    s.ollamaBase ? denganBatas(ollamaModels(s.ollamaBase).catch(() => [] as string[]), 3500, [] as string[]) : Promise.resolve<string[]>([]),
    denganBatas(
      liveCatalog(s, Boolean(raw.refresh)).catch(() => ({ models: SEED_MODELS, sources: {} as Record<string, boolean> })),
      6000,
      { models: SEED_MODELS, sources: {} as Record<string, boolean> },
    ),
  ]);
  const gate = gateStatus();

  const capabilities = {
    chat: true,
    appBuilder: true,
    image: true,
    photoStudio: true,
    imageBackup: Boolean(catalog.sources.ovh),
    webSearch: true,
    videoReel: true,
    filmStudio: true,
    animation: true,
    promptVideo: true,
    dataStudio: true,
    fileStudio: true,
    fileEditor: true,
    letterStudio: true,
    slideStudio: true,
    browserTts: true,
    vision: Boolean(s.anthropicKey || s.geminiKey || s.groqKey || s.openrouterKey || ollama.length || s.localModel || s.provider === 'auto' || s.provider === 'ovh' || s.provider === 'llm7' || s.provider === 'kilo'),
    cloudTts: Boolean(s.geminiKey),
    superMode: true,
    serverStt: true,
  };

  return Response.json({
    gate,
    freeTextModels: models.models,
    freeTextOnline: models.online,
    catalog,
    image: {
      ready: true,
      mesin: [
        { id: 'pollinations', label: 'Pollinations Flux/Sana (utama)', hidup: Boolean(catalog.sources.pollinations), antreMs: gate.image },
        { id: 'ovh-sdxl', label: 'Stable Diffusion XL · OVH (cadangan)', hidup: Boolean(catalog.sources.ovh), antreMs: gate.sdxl },
      ],
      note: 'Dua mesin gambar tanpa kunci. Cadangan dipakai otomatis ketika antrean utama melewati 20 detik untuk rasio 1:1 (100 detik untuk rasio lain), menolak, atau membalas berkas rusak; mesin itu hanya 1024×1024 dan mengabaikan seed.',
      cache: imageCacheInfo(),
    },
    search: { ready: true, note: 'Brave + Google Berita + Wikipedia, tanpa API key' },
    laju: {
      teks: lajuGabungan(['text', 'ovh', 'llm7']),
      gambar: lajuGabungan(['image', 'sdxl']),
      note: 'Taksiran laju hasil rotasi mesin tanpa kunci (OVH 31s + LLM7 4s; gambar Pollinations 46s + SDXL 9s). Batas ini milik penyedia, bukan aplikasi: mesin lokal dan perkakas di perangkat tidak dibatasi sama sekali.',
    },
    stt: { ready: true, note: 'Whisper v3 lewat endpoint publik OVH — tanpa kunci, tanpa antrean', models: STT_MODELS },
    queue: { textMs: gate.text, imageMs: gate.image, ovhMs: gate.ovh, llm7Ms: gate.llm7, sttMs: gate.stt, sdxlMs: gate.sdxl },
    capabilities,
    nexus: {
      alignedWith: 'nexus-research-lab/nexus architecture blueprint (2026-08-11)',
      protocol: 'http-sse',
      product: 'Next.js UI + API routes (kontrol produk)',
      runtime: 'src/app/api/chat + src/lib/agent.ts + src/lib/providers.ts (loop agen di server lokal)',
      capabilities: Object.entries(capabilities)
        .filter(([, v]) => v)
        .map(([k]) => k),
      delivery: {
        durable: ['riwayat percakapan', 'artefak', 'memori agen', 'pengaturan'],
        ephemeral: ['panel Super Mode', 'antrean kuota'],
        transient: ['delta token SSE', 'note', 'provider_skipped'],
      },
      memory: {
        owner: 'localStorage per profil (perangkat pengguna)',
        key: 'superai.agent.memory.v1',
        index: 'MEMORY.md',
        topics: 'memory/<slug>.md',
        injectedInto: ['chat', 'coder'],
        maxChars: 6000,
      },
      notAdopted: ['proses Runtime Go (nxs) terpisah', 'WebSocket', 'Room multi-agen', 'database produk'],
    },
    providers: {
      pollinations: { active: s.provider === 'auto' || s.provider === 'pollinations', label: 'Gratis tanpa kunci (gangguan penyedia)', cooldownMs: gate.text },
      kilo: {
        active: s.provider === 'auto' || s.provider === 'kilo',
        label: `Kilo Gateway (tanpa kunci, 200/jam; default ${DEFAULT_KILO_MODEL})`,
        models: catalog.models.filter((m) => m.provider === 'kilo').map((m) => m.spec.slice(5)),
      },
      ovh: {
        active: s.provider === 'auto' || s.provider === 'ovh',
        label: 'OVH publik (tanpa kunci, ±2/menit)',
        models: catalog.models.filter((m) => m.provider === 'ovh').map((m) => m.spec.slice(4)),
      },
      llm7: {
        active: s.provider === 'auto' || s.provider === 'llm7',
        label: 'LLM7 turbo (tanpa kunci; kuota anonim bisa habis)',
        models: catalog.models.filter((m) => m.provider === 'llm7').map((m) => m.spec.slice(5)),
      },
      ollama: { active: Boolean(ollama.length && (s.provider === 'auto' || s.provider === 'ollama')), models: ollama, label: 'Ollama lokal (tanpa batas)' },
      local: { active: Boolean(s.localBase), label: 'Server lokal (LM Studio / llama.cpp)', models: catalog.models.filter((m) => m.provider === 'local').map((m) => m.spec.slice(6)) },
      openrouter: { active: Boolean(s.openrouterKey), label: 'OpenRouter', models: catalog.models.filter((m) => m.provider === 'openrouter').map((m) => m.spec.slice(11)) },
      gemini: { active: Boolean(s.geminiKey), label: 'Google Gemini' },
      groq: { active: Boolean(s.groqKey), label: 'Groq' },
      anthropic: {
        active: Boolean(s.anthropicKey),
        label: 'Anthropic Claude (API asli, bukan proxy)',
        models: catalog.models.filter((m) => m.provider === 'anthropic').map((m) => m.spec.slice(10)),
      },
    },
  });
}

export async function GET() {
  return Response.json({
    probe: {
      server: { ready: true, note: 'Server lokal /api/status' },
      catalog: { ready: true, note: 'Katalog 1.100.000 Studio', count: 1100000, categories: 10, domains: 100, intents: 100, variants: 110 },
    },
  });
}
