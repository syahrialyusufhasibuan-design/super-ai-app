import { NextRequest } from 'next/server';
import { quickText, withDefaults } from '@/lib/providers';
import { withHumanTone } from '@/lib/human-tone';
import { MODE_MAP } from '@/lib/modes';
import { buildLocalAnimationProject, cleanAnimationProject, type AnimationGenre, type AnimationRatio } from '@/lib/animation';
import { bodyJson, describeError } from '@/lib/server-utils';
import { rateLimit, tooMany } from '@/lib/rateLimit';
import type { Settings } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function extractJson(source: string): unknown {
  const cleaned = source.replace(/```json/gi, '```').trim();
  const start = cleaned.indexOf('{');
  if (start < 0) throw new Error('Model tidak mengembalikan proyek animasi JSON.');
  for (let end = cleaned.length; end > start; end -= 1) {
    const slice = cleaned.slice(start, end);
    if (!slice.trimEnd().endsWith('}')) continue;
    try {
      return JSON.parse(slice);
    } catch {
      // continue
    }
  }
  throw new Error('JSON proyek animasi tidak dapat dibaca.');
}

export async function POST(req: NextRequest) {
  const rl = rateLimit(req, 'video', 60);
  if (!rl.ok) return tooMany(rl.retryAfterSec);
  const parsed = await bodyJson<{
    prompt: string;
    genre?: AnimationGenre;
    ratio?: AnimationRatio;
    sceneCount?: number;
    seconds?: number;
    characterBrief?: string;
    style?: string;
    penyusun?: 'ai' | 'lokal';
    settings?: Settings;
  }>(req);
  if (!parsed.ok) return Response.json({ error: parsed.message }, { status: 400 });
  const body = parsed.data;
  if (!body.prompt?.trim()) return Response.json({ error: 'Ide cerita animasi wajib diisi.' }, { status: 400 });

  const input = {
    prompt: body.prompt.trim().slice(0, 12_000),
    genre: body.genre ?? 'animasi',
    ratio: body.ratio ?? '16:9',
    sceneCount: Math.max(3, Math.min(16, Number(body.sceneCount) || 6)),
    seconds: Math.max(2, Math.min(8, Number(body.seconds) || 4)),
    characterBrief: typeof body.characterBrief === 'string' ? body.characterBrief.slice(0, 3000) : '',
    style: typeof body.style === 'string' ? body.style.slice(0, 500) : '',
  };
  const local = () => buildLocalAnimationProject(input);
  if (body.penyusun === 'lokal') {
    return Response.json({ project: local(), penyusun: 'lokal', catatan: 'Proyek dirakit lokal: nol kuota teks. Keyframe tetap dibuat terpisah.' });
  }

  try {
    const settings = withDefaults(body.settings ?? {});
    const raw = await quickText(
      `Rancang proyek animasi untuk ide berikut.\nIde: ${input.prompt}\nGenre: ${input.genre}\nRasio: ${input.ratio}\nJumlah adegan: ${input.sceneCount}\nDurasi per adegan: ${input.seconds} detik\nKarakter: ${input.characterBrief || 'buat tokoh utama yang konsisten'}\nGaya tambahan: ${input.style || 'ikuti genre'}`,
      { ...settings, maxTokens: Math.max(3000, Math.min(9000, 1200 + input.sceneCount * 360)), temperature: Math.max(0.6, settings.temperature) },
      withHumanTone(`${MODE_MAP.video.system}\n\nDialog dan narasi harus terdengar wajar seperti orang bicara — bukan kalimat kaku. Balas HANYA JSON valid dengan bentuk: {"v":1,"title":"...","logline":"...","genre":"${input.genre}","ratio":"${input.ratio}","style":"...","characters":[{"id":"karakter-1","name":"...","role":"...","appearance":"..."}],"scenes":[{"id":"adegan-1","beat":"...","characterIds":["karakter-1"],"action":"...","camera":"...","dialogue":"...","narration":"...","seconds":${input.seconds},"prompt":"...","seed":1000}],"note":"..."}. Jumlah scenes tepat ${input.sceneCount}. Prompt visual harus Inggris, konsisten karakter, dan tanpa teks/watermark.`, settings.humanMode),
    );
    const cleaned = cleanAnimationProject(extractJson(raw));
    if (!cleaned.project) throw new Error(cleaned.problems.join(' '));
    const project = { ...cleaned.project, source: 'ai' as const };
    return Response.json({ project, penyusun: 'ai', catatan: 'Storyboard disusun AI. Konsistensi karakter ditanam di prompt tiap adegan, bukan dikunci sebagai identitas visual.' });
  } catch (e) {
    const fallback = local();
    return Response.json({
      project: fallback,
      penyusun: 'lokal',
      catatan: `Mesin teks gagal (${describeError(e)}), jadi proyek dirakit lokal tanpa kuota dan tetap bisa diedit.`,
    });
  }
}
