import { NextRequest } from 'next/server';
import { quickText, withDefaults } from '@/lib/providers';
import { withHumanTone } from '@/lib/human-tone';
import { bodyJson, describeError, QuotaError } from '@/lib/server-utils';
import { rateLimit, tooMany } from '@/lib/rateLimit';
import type { Settings } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const rl = rateLimit(req, 'enhance', 120);
  if (!rl.ok) return tooMany(rl.retryAfterSec);
  const parsed = await bodyJson<{ kind?: 'image' | 'video' | 'chat'; text: string; settings: Settings }>(req);
  if (!parsed.ok) return Response.json({ error: parsed.message }, { status: 400 });
  const { kind = 'image', text, settings } = parsed.data;
  if (!text?.trim()) return Response.json({ error: 'Teks wajib diisi.' }, { status: 400 });

  const systems: Record<string, string> = {
    image:
      'Kamu ahli prompt gambar AI. Ubah ide pengguna menjadi satu prompt gambar bahasa Inggris yang kaya: subjek jelas, komposisi, pencahayaan, lensa, palet warna, gaya render, dan detail tekstur. Balas HANYA prompt final, satu baris, maksimal 300 kata, tanpa tanda kutip dan tanpa penjelasan.',
    video:
      'Kamu ahli sinematografi. Kembangkan ide pengguna menjadi deskripsi adegan berbahasa Inggris yang kuat: gerakan kamera, subjek, atmosfer, pencahayaan, tempo. Balas HANYA deskripsi final satu paragraf pendek.',
    chat:
      'Kamu prompt engineer. Perbaiki permintaan pengguna agar lebih spesifik, terstruktur, dan menghasilkan jawaban AI yang lebih baik. Balas HANYA versi final permintaan, pertahankan bahasa Indonesia.',
  };

  try {
    const effective = withDefaults(settings);
    const out = await quickText(text.slice(0, 2000), effective, withHumanTone(systems[kind] ?? systems.image, effective.humanMode));
    return Response.json({ text: out.trim() });
  } catch (e) {
    const status = e instanceof QuotaError ? 429 : 502;
    return Response.json(
      { error: describeError(e), retryAfterMs: e instanceof QuotaError ? e.retryAfterMs : undefined },
      { status },
    );
  }
}
