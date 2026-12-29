import { NextRequest } from 'next/server';
import { quickText, withDefaults } from '@/lib/providers';
import { bodyJson, describeError, QuotaError } from '@/lib/server-utils';
import { rateLimit, tooMany } from '@/lib/rateLimit';
import type { Settings } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAKS_TEKS = 12_000;

const NADA: Record<string, string> = {
  manusiawi: 'Hasil harus terdengar alami seperti ditulis penutur asli: hangat, mengalir, tidak kaku, dan tidak terasa seperti terjemahan kata per kata.',
  formal: 'Gunakan ragam formal yang sopan, konsisten, dan siap dipakai di dokumen resmi.',
  santai: 'Gunakan ragam santai sehari-hari yang tetap jelas dan sopan.',
};

export async function POST(req: NextRequest) {
  const rl = rateLimit(req, 'translate', 120);
  if (!rl.ok) return tooMany(rl.retryAfterSec);
  const parsed = await bodyJson<{
    text?: string;
    from?: string;
    to?: string;
    tone?: string;
    settings?: Settings;
  }>(req);
  if (!parsed.ok) return Response.json({ error: parsed.message }, { status: 400 });
  const text = typeof parsed.data.text === 'string' ? parsed.data.text.trim() : '';
  if (!text) return Response.json({ error: 'Teks yang mau diterjemahkan masih kosong.' }, { status: 400 });
  if (text.length > MAKS_TEKS) {
    return Response.json(
      { error: `Teks terlalu panjang (${text.length.toLocaleString('id-ID')} karakter). Pecah jadi beberapa bagian di bawah ${MAKS_TEKS.toLocaleString('id-ID')} karakter.` },
      { status: 400 },
    );
  }
  const from = (typeof parsed.data.from === 'string' && parsed.data.from.trim() ? parsed.data.from.trim() : 'bahasa yang terdeteksi').slice(0, 40);
  const to = (typeof parsed.data.to === 'string' && parsed.data.to.trim() ? parsed.data.to.trim() : 'Inggris').slice(0, 40);
  const tone = NADA[parsed.data.tone ?? 'manusiawi'] ? (parsed.data.tone ?? 'manusiawi') : 'manusiawi';

  try {
    const effective = withDefaults(parsed.data.settings);
    const system =
      `Kamu penerjemah profesional. Terjemahkan teks dari pengguna dari ${from} ke ${to}. ` +
      'Pertahankan format Markdown, daftar, tabel, angka, nama orang, nama tempat, dan istilah khusus yang belum punya padanan. ' +
      'Jangan menambah pengantar, penjelasan, catatan, atau tanda kutip. Balas HANYA hasil terjemahannya. ' +
      NADA[tone] +
      (effective.humanMode ? ' Sampaikan dengan kalimat yang wajar dan enak dibaca.' : '');
    const out = await quickText(text.slice(0, MAKS_TEKS), { ...effective, temperature: 0.3, maxTokens: Math.max(effective.maxTokens, 4000) }, system);
    const hasil = out.trim();
    if (!hasil) throw new Error('Penerjemah tidak mengirim hasil. Coba lagi sebentar.');
    return Response.json({ text: hasil, from, to, tone });
  } catch (e) {
    const status = e instanceof QuotaError ? 429 : 502;
    return Response.json(
      { error: describeError(e), retryAfterMs: e instanceof QuotaError ? e.retryAfterMs : undefined },
      { status },
    );
  }
}
