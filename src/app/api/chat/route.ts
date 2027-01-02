import { NextRequest } from 'next/server';
import { ATTACHMENT_FIT_CHARS, ringkasEkstraktif } from '@/lib/summarize-fit';
import { CircuitOpenError, prepareChat, withDefaults, type Msg, type ProviderRun } from '@/lib/providers';
import { MODE_MAP } from '@/lib/modes';
import { specFor } from '@/lib/models';
import { buildPanel, panelBrief } from '@/lib/super';
import { cacheGet, cacheSet, cleanHistory, describeError } from '@/lib/server-utils';
import { rateLimit, tooMany } from '@/lib/rateLimit';
import type { ChatRequest, ModeId } from '@/lib/types';
import { withHumanTone } from '@/lib/human-tone';
import { STUDIO_TOOL_PROMPT } from '@/lib/studio-tool-prompt';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_BODY_BYTES = 12 * 1024 * 1024;
const MAX_IMAGE_CHARS = 3_500_000;

const enc = new TextEncoder();
const sse = (event: string, data: unknown) => enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

interface CachedChat {
  text: string;
  producer: { providerId: string; provider: string; model: string };
}

function readVersionedCache(raw: string | undefined): CachedChat | undefined {
  if (!raw) return undefined;
  try {
    const entry = JSON.parse(raw);
    const producer = entry?.producer;
    if (
      entry?.version === 2 &&
      typeof entry.text === 'string' &&
      entry.text.length > 0 &&
      typeof producer?.providerId === 'string' &&
      typeof producer.provider === 'string' &&
      typeof producer.model === 'string'
    )
      return { text: entry.text, producer };
  } catch {
    /* cache rusak — biarkan rantai menghasilkan jawaban baru */
  }
  return undefined;
}

export async function POST(req: NextRequest) {
  // Mode uji E2E: balas SSE deterministik berisi tool call website tanpa memanggil penyedia AI.
  if (process.env.SUPERAI_E2E_MOCK === '1') {
    const rawText = await req.text().catch(() => '');
    interface BodyMock {
      messages?: { role?: string; content?: unknown }[];
    }
    let bodyMock: BodyMock | null = null;
    try {
      bodyMock = JSON.parse(rawText) as BodyMock;
    } catch {
      bodyMock = null;
    }
    const adaPerintah = Array.isArray(bodyMock?.messages)
      ? bodyMock.messages.some((m) => m?.role === 'user' && typeof m.content === 'string' && m.content.includes('@@tool website'))
      : false;
    if (!adaPerintah) return Response.json({ error: 'Mode uji E2E: pesan @@tool website tidak ditemukan.' }, { status: 400 });
    const balasan =
      `event: meta\ndata: ${JSON.stringify({ provider: 'uji-e2e', sources: [], mode: 'chat' })}\n\n` +
      `event: delta\ndata: ${JSON.stringify({ text: 'Siap, saya buatkan website lewat studio.\n@@tool website brief="landing page kafe sejuk dengan menu, galeri, dan tombol WhatsApp"' })}\n\n` +
      `event: done\ndata: ${JSON.stringify({ provider: 'uji-e2e' })}\n\n`;
    return new Response(balasan, {
      status: 200,
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-store, must-revalidate',
      },
    });
  }

  let declared: number;
  try {
    const header = req.headers.get ? req.headers.get('content-length') : undefined;
    declared = header ? Number(header) : 0;
  } catch {
    declared = 0;
  }
  if (declared > MAX_BODY_BYTES)
    return Response.json({ error: 'Lampiran terlalu besar (maks 12 MB).' }, { status: 413 });


  let body: ChatRequest;
  let bodyOnly: ChatRequest | undefined;
  try {
    const rawText = await req.text().catch(() => '');
    try {
      const rawObj = JSON.parse(rawText) as unknown;
      if (rawObj && typeof rawObj === 'object') {
        bodyOnly = rawObj as ChatRequest;
      } else if (rawText.trim()) {
        return Response.json({ error: 'Bentuk permintaan tidak dikenal: nilai JSON bukan object. Isi: ' + rawText.slice(0, 300) }, { status: 400 });
      } else {
        return new Response(null, {
          status: 200,
          headers: {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-store, must-revalidate',
            Connection: 'keep-alive',
          },
        });
      }
    } catch (e) {
      const reason = describeError(e);
      if (!rawText.trim()) {
        return new Response(null, {
          status: 200,
          headers: {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-store, must-revalidate',
            Connection: 'keep-alive',
          },
        });
      }
      return Response.json({ error: 'Bentuk permintaan JSON tidak dikenal: ' + reason + ' (isi: ' + rawText.slice(0, 300) + ')' }, { status: 400 });
    }
  } catch {
    // Jika saja gagal total, ini biasanya heartbeat SSE.
    return new Response(null, {
      status: 200,
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-store, must-revalidate',
        Connection: 'keep-alive',
      },
    });
  }
  body = bodyOnly!;
  body = bodyOnly!;


  const rl = rateLimit(req, 'chat', 240);
  if (!rl.ok) return tooMany(rl.retryAfterSec);


  const mode = (body.mode ?? 'chat') as ModeId;
  const def = MODE_MAP[mode] ?? MODE_MAP.chat;
  const useSearch = Boolean(body.useSearch) || def.search;

  const images = (body.attachments ?? [])
    .filter((a) => typeof a?.dataUrl === 'string' && a.dataUrl.startsWith('data:image/') && a.dataUrl.length <= MAX_IMAGE_CHARS)
    .slice(0, 8);
  const docs = (body.attachments ?? []).filter((a) => typeof a?.text === 'string' && a.text.length > 0);

  const history: Msg[] = cleanHistory(body.messages)
    .filter((m) => m.role !== 'system')
    .map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content }));

  // Body {} dulu dijawab 200: sistem mengirim satu permintaan nyata ke penyedia gratis hanya
  // untuk menjawab ruang hampa, jadi kuota terbuang dan riwayat kosong menumpuk.
  const adaIsi =
    history.some((m) => m.role === 'user' && String(m.content ?? '').trim().length > 0) || docs.length > 0 || images.length > 0;
  if (!adaIsi) return Response.json({ error: 'Tidak ada pesan untuk dijawab.' }, { status: 400 });

  const docBlock = docs
    .map((d) => {
      const teks = typeof d.text === 'string' ? d.text : '';
      const isi = teks.length > ATTACHMENT_FIT_CHARS ? ringkasEkstraktif(teks, '', ATTACHMENT_FIT_CHARS) : teks;
      return `\n\n--- Berkas: ${typeof d.name === 'string' && d.name ? d.name : 'tanpa nama'} ---\n${isi}`;
    })
    .join('');
  const lastUser = history.map((m) => m.role).lastIndexOf('user');
  if (lastUser >= 0 && (images.length || docBlock)) {
    const text = `${typeof history[lastUser].content === 'string' ? history[lastUser].content : ''}${docBlock}`;
    history[lastUser].content = images.length
      ? [
          { type: 'text' as const, text },
          ...images.map((i) => ({ type: 'image_url' as const, image_url: { url: i.dataUrl } })),
        ]
      : text;
  }

  const settings = withDefaults(body.settings);
  const memoryBlock = typeof body.memory === 'string' ? body.memory.trim().slice(0, 6000) : '';
  const toolPrompt = def.kind === 'chat' ? `\n\n${STUDIO_TOOL_PROMPT}` : '';
  const systemPrompt = withHumanTone(def.system, settings.humanMode) + (memoryBlock ? `\n\n${memoryBlock}` : '') + toolPrompt;
  const messages: Msg[] = [{ role: 'system', content: systemPrompt }, ...history];
  const spec = specFor(settings, mode);

  let prepared;
  try {
    prepared = await prepareChat({ messages, settings: body.settings, vision: images.length > 0, enableSearch: useSearch, lean: body.lean, spec });
  } catch (e) {
    return Response.json({ error: describeError(e) }, { status: 502 });
  }

  const cachePayload = { mode, useSearch, spec, messages: prepared.messages };
  // Mode agen tidak di-cache: saat mencoba ulang, loop butuh generasi baru, bukan salinan jawab yang sama.
  const reusable = def.kind !== 'runner';
  const cachedRaw = reusable ? cacheGet('chat', cachePayload) : undefined;
  const cached = cachedRaw ? readVersionedCache(cachedRaw) : undefined;
  const primary = prepared.candidates[0];

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let judgeMessages = prepared.messages;
      try {
        controller.enqueue(
          sse('meta', {
            provider: mode === 'super' ? 'Panel Super' : primary.label,
            providerId: primary.id,
            sources: prepared.sources,
            mode,
            alternates: prepared.candidates.length - 1,
            privacy: prepared.privacy,
            panel: mode === 'super' ? [] : undefined,
          }),
        );
        if (cached) {
          controller.enqueue(sse('delta', { text: cached.text }));
          controller.enqueue(sse('done', { cached: true, ...cached.producer }));
          return;
        }

        if (mode === 'super') {
          controller.enqueue(sse('note', { text: 'Panel ahli sedang menjawab paralel…' }));
          const shots = await buildPanel(withDefaults(body.settings), prepared.messages, prepared.cfg, req.signal, (shot) =>
            controller.enqueue(sse('panel', shot)),
          );
          const brief = panelBrief(shots);
          if (brief) {
            judgeMessages = [
              ...prepared.messages,
              { role: 'user' as const, content: `BAHAN DARI PANEL AHLI:\n\n${brief}\n\nSusun jawaban final sekarang untuk pertanyaan terakhir di atas.` },
            ];
            controller.enqueue(sse('note', { text: 'Judge menyintesis jawaban panel…' }));
          }
        }

        let out = '';
        let used: ProviderRun | undefined;
        let lastErr: unknown;
        // Coba tiap penyedia berurutan tanpa antrean: yang menolak langsung dilewati.
        for (const run of prepared.candidates) {
          try {
            for await (const chunk of run.gen(judgeMessages, prepared.cfg, req.signal)) {
              if (chunk.trim()) used = run;
              out += chunk;
              controller.enqueue(sse('delta', { text: chunk }));
            }
            if (out.trim()) break;
          } catch (e) {
            if (req.signal.aborted) throw e;
            if (e instanceof CircuitOpenError) {
              controller.enqueue(sse('provider_skipped', {
                providerId: run.id,
                provider: run.label,
                model: run.model,
                reason: 'circuit_open',
                retryAfterMs: e.retryAfterMs,
              }));
              continue;
            }
            if (out) throw e;
            lastErr = e;
          }
        }
        if (!out)
          controller.enqueue(
            sse('error', {
              message: lastErr ? `${describeError(lastErr)} (semua penyedia gratis gagal)` : 'Model mengembalikan jawaban kosong. Coba kirim ulang.',
            }),
          );
        else if (reusable && used && out.trim()) cacheSet('chat', cachePayload, JSON.stringify({
          version: 2,
          text: out,
          producer: { providerId: used.id, provider: used.label, model: used.model || '' },
        }));
        controller.enqueue(sse('done', {
          chars: out.length,
          provider: used?.label,
          providerId: used?.id,
          model: used?.model,
        }));
      } catch (e) {
        controller.enqueue(sse('error', { message: describeError(e) }));
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store, must-revalidate',
      Connection: 'keep-alive',
    },
  });
}
