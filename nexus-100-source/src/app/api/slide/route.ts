import { NextRequest } from 'next/server';
import { quickText, withDefaults } from '@/lib/providers';
import { cleanSlideProject, slidesFromText } from '@/lib/slide-studio';
import { withHumanTone } from '@/lib/human-tone';
import { bodyJson, describeError } from '@/lib/server-utils';
import { rateLimit, tooMany } from '@/lib/rateLimit';
import type { Settings } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function extractJson(source: string): unknown {
  const cleaned = source.replace(/```json/gi, '```').trim();
  const start = cleaned.indexOf('{');
  if (start < 0) throw new Error('Model tidak mengembalikan presentasi JSON.');
  for (let end = cleaned.length; end > start; end -= 1) {
    const slice = cleaned.slice(start, end);
    if (!slice.trimEnd().endsWith('}')) continue;
    try { return JSON.parse(slice); } catch { /* coba kurung yang lebih pendek */ }
  }
  throw new Error('JSON presentasi tidak dapat dibaca.');
}

export async function POST(req: NextRequest) {
  const rl = rateLimit(req, 'text', 60);
  if (!rl.ok) return tooMany(rl.retryAfterSec);
  const parsed = await bodyJson<{ brief: string; settings?: Settings; penyusun?: 'ai' | 'lokal' }>(req);
  if (!parsed.ok) return Response.json({ error: parsed.message }, { status: 400 });
  const brief = typeof parsed.data.brief === 'string' ? parsed.data.brief.trim().slice(0, 8000) : '';
  if (!brief) return Response.json({ error: 'Brief presentasi wajib diisi.' }, { status: 400 });
  const local = () => slidesFromText(brief);
  if (parsed.data.penyusun === 'lokal') return Response.json({ project: local(), penyusun: 'lokal', catatan: 'Presentasi dirakit lokal dari teks tanpa kuota.' });

  try {
    const settings = withDefaults(parsed.data.settings ?? {});
    const raw = await quickText(
      `Susun presentasi yang mudah dipahami dan terasa manusiawi dari brief berikut. Pilih 6 sampai 12 slide, gunakan judul singkat, poin padat, dan catatan penyaji yang membantu. Gunakan layout bullets, two-column, kpi, atau chart. Jangan mengarang angka statistik; gunakan chart hanya jika brief memuat data.\n\nBrief:\n${brief}`,
      { ...settings, maxTokens: Math.max(4000, Math.min(10000, settings.maxTokens || 6000)), temperature: Math.max(0.6, settings.temperature) },
      withHumanTone('Kamu perancang presentasi yang jelas, hangat, dan tidak bertele-tele. Balas HANYA JSON valid dengan bentuk: {"v":1,"title":"...","subtitle":"...","slides":[{"title":"...","layout":"bullets","bullets":["..."],"bulletsRight":[],"kpis":[],"notes":"...","chart":null}]}. Jumlah slide 6-12.', settings.humanMode),
    );
    const cleaned = cleanSlideProject(extractJson(raw));
    if (!cleaned.project || cleaned.problems.length) throw new Error(cleaned.problems.join(' ') || 'Struktur presentasi belum lengkap.');
    return Response.json({ project: cleaned.project, penyusun: 'ai', catatan: 'Presentasi disusun AI. Setiap slide tetap bisa diedit manual sebelum diekspor.' });
  } catch (e) {
    return Response.json({ project: local(), penyusun: 'lokal', catatan: `AI belum dapat menyusun (${describeError(e)}). Presentasi lokal dari teks tetap dibuat tanpa kuota.` });
  }
}
