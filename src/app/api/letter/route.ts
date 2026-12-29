import { NextRequest } from 'next/server';
import { quickText, withDefaults } from '@/lib/providers';
import { cleanLetter, type LetterDraft } from '@/lib/letter-studio';
import { withHumanTone } from '@/lib/human-tone';
import { bodyJson, describeError } from '@/lib/server-utils';
import { rateLimit, tooMany } from '@/lib/rateLimit';
import type { Settings } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function extractJson(source: string): unknown {
  const cleaned = source.replace(/```json/gi, '```').trim();
  const start = cleaned.indexOf('{');
  if (start < 0) throw new Error('Model tidak mengembalikan draf surat JSON.');
  for (let end = cleaned.length; end > start; end -= 1) {
    const slice = cleaned.slice(start, end);
    if (!slice.trimEnd().endsWith('}')) continue;
    try { return JSON.parse(slice); } catch { /* coba kurung yang lebih pendek */ }
  }
  throw new Error('JSON draf surat tidak dapat dibaca.');
}

export async function POST(req: NextRequest) {
  const rl = rateLimit(req, 'text', 60);
  if (!rl.ok) return tooMany(rl.retryAfterSec);
  const parsed = await bodyJson<{ draft: LetterDraft; settings?: Settings; penyusun?: 'ai' | 'lokal' }>(req);
  if (!parsed.ok) return Response.json({ error: parsed.message }, { status: 400 });
  if (!parsed.data.draft || typeof parsed.data.draft !== 'object' || !String(parsed.data.draft.isi ?? '').trim()) {
    return Response.json({ error: 'Draf surat wajib memuat isi yang tidak kosong.' }, { status: 400 });
  }
  const cleaned = cleanLetter(parsed.data.draft);
  if (!cleaned.draft) return Response.json({ error: cleaned.problems.join(' ') || 'Draf surat tidak valid.' }, { status: 400 });
  const draft = cleaned.draft;
  if (parsed.data.penyusun === 'lokal') return Response.json({ draft, penyusun: 'lokal', catatan: 'Draf surat dipakai apa adanya dari perangkat.' });

  try {
    const settings = withDefaults(parsed.data.settings ?? {});
    const raw = await quickText(
      `Perhalus draf surat berikut menjadi bahasa Indonesia yang hangat, jelas, sopan, dan tidak kaku. Jangan mengubah nama, tanggal, nomor, jabatan, fakta, atau maksud utama. Jangan menambah klaim baru. Kembalikan HANYA JSON dengan field pembuka, isi, dan penutup.\n\nDraf:\n${JSON.stringify({ template:draft.template, tone:draft.tone, perihal:draft.perihal, penerima:draft.penerima, jabatanPenerima:draft.jabatanPenerima, pembuka:draft.pembuka, isi:draft.isi, penutup:draft.penutup, namaPengirim:draft.namaPengirim, jabatanPengirim:draft.jabatanPengirim })}`,
      { ...settings, maxTokens: Math.max(2000, Math.min(6000, settings.maxTokens || 4000)), temperature: Math.max(0.55, settings.temperature) },
      withHumanTone('Kamu editor surat profesional yang menjaga fakta dan membuat kalimat terasa manusiawi. Balas hanya JSON valid: {"pembuka":"...","isi":"...","penutup":"..."}.', settings.humanMode),
    );
    const value = extractJson(raw) as Partial<LetterDraft>;
    const polished = cleanLetter({ ...draft, pembuka:value.pembuka, isi:value.isi, penutup:value.penutup });
    if (!polished.draft || typeof value.pembuka !== 'string' || typeof value.isi !== 'string' || typeof value.penutup !== 'string' || !value.isi.trim()) {
      throw new Error('Hasil AI tidak memuat pembuka, isi, dan penutup yang lengkap.');
    }
    return Response.json({ draft: polished.draft, penyusun: 'ai', catatan: 'Bahasa surat diperhalus AI; nama, nomor, tanggal, dan fakta utama tetap dipertahankan.' });
  } catch (e) {
    return Response.json({ draft, penyusun: 'lokal', catatan: `AI belum dapat memproses (${describeError(e)}). Draf asli tetap aman dan bisa diedit manual.` });
  }
}
