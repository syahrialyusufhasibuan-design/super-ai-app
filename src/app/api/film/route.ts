import { NextRequest } from 'next/server';
import { quickText, withDefaults } from '@/lib/providers';
import { withHumanTone } from '@/lib/human-tone';
import { MODE_MAP } from '@/lib/modes';
import { buildLocalFilm, cleanFilmProject, type FilmGenre, type FilmRatio } from '@/lib/film';
import { bodyJson, describeError } from '@/lib/server-utils';
import { rateLimit, tooMany } from '@/lib/rateLimit';
import type { Settings } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function extractJson(source: string): unknown {
  const cleaned = source.replace(/```json/gi, '```').trim();
  const start = cleaned.indexOf('{');
  if (start < 0) throw new Error('Model tidak mengembalikan proyek film JSON.');
  for (let end = cleaned.length; end > start; end -= 1) {
    const slice = cleaned.slice(start, end);
    if (!slice.trimEnd().endsWith('}')) continue;
    try {
      return JSON.parse(slice);
    } catch {
      // coba kurung yang lebih pendek
    }
  }
  throw new Error('JSON proyek film tidak dapat dibaca.');
}

export async function POST(req: NextRequest) {
  const rl = rateLimit(req, 'video', 60);
  if (!rl.ok) return tooMany(rl.retryAfterSec);
  const parsed = await bodyJson<{
    prompt: string;
    genre?: FilmGenre;
    ratio?: FilmRatio;
    sceneCount?: number;
    secondsPerShot?: number;
    shotsPerScene?: number;
    characterBrief?: string;
    locationBrief?: string;
    style?: string;
    tone?: string;
    penyusun?: 'ai' | 'lokal';
    settings?: Settings;
  }>(req);
  if (!parsed.ok) return Response.json({ error: parsed.message }, { status: 400 });
  const body = parsed.data;
  if (!body.prompt?.trim()) return Response.json({ error: 'Ide film wajib diisi.' }, { status: 400 });

  const input = {
    idea: body.prompt.trim().slice(0, 12_000),
    genre: body.genre ?? 'drama',
    ratio: body.ratio ?? '16:9',
    sceneCount: Math.max(3, Math.min(12, Number(body.sceneCount) || 6)),
    secondsPerShot: Math.max(2, Math.min(8, Number(body.secondsPerShot) || 4)),
    shotsPerScene: Math.max(1, Math.min(4, Number(body.shotsPerScene) || 2)),
    characterBrief: typeof body.characterBrief === 'string' ? body.characterBrief.slice(0, 4000) : '',
    locationBrief: typeof body.locationBrief === 'string' ? body.locationBrief.slice(0, 4000) : '',
    style: typeof body.style === 'string' ? body.style.slice(0, 800) : '',
    tone: typeof body.tone === 'string' ? body.tone.slice(0, 300) : '',
  };
  const local = () => buildLocalFilm(input);
  if (body.penyusun === 'lokal') {
    return Response.json({ project: local(), penyusun: 'lokal', catatan: 'Naskah dan shot list dirakit lokal: nol kuota teks. Keyframe dibuat terpisah.' });
  }

  try {
    const settings = withDefaults(body.settings ?? {});
    const totalShots = input.sceneCount * input.shotsPerScene;
    const raw = await quickText(
      `Rancang proyek film pendek untuk ide berikut.\nIde: ${input.idea}\nGenre: ${input.genre}\nRasio: ${input.ratio}\nJumlah adegan: ${input.sceneCount}\nShot per adegan: ${input.shotsPerScene}\nDetik per shot: ${input.secondsPerShot}\nKarakter: ${input.characterBrief || 'buat tokoh utama yang konsisten'}\nLokasi: ${input.locationBrief || 'buat lokasi utama yang konsisten'}\nGaya: ${input.style || 'ikuti genre'}\nNada: ${input.tone || 'ikuti genre'}`,
      { ...settings, maxTokens: Math.max(4000, Math.min(12000, 1600 + totalShots * 420)), temperature: Math.max(0.6, settings.temperature) },
      withHumanTone(`${MODE_MAP.video.system}\n\nDialog, narasi, dan catatan harus terdengar wajar seperti orang bicara — bukan kalimat kaku. Balas HANYA JSON valid dengan bentuk: {"v":1,"title":"...","logline":"...","genre":"${input.genre}","ratio":"${input.ratio}","targetDuration":${totalShots * input.secondsPerShot},"style":"...","tone":"...","characters":[{"id":"karakter-1","name":"...","role":"...","appearance":"...","arc":"..."}],"locations":[{"id":"lokasi-1","name":"...","setting":"INT.","time":"SIANG","description":"..."}],"scenes":[{"id":"adegan-1","heading":"INT. LOKASI · SIANG","time":"SIANG","locationId":"lokasi-1","characterIds":["karakter-1"],"beat":"...","action":"...","dialogue":"...","narration":"...","sound":"...","transition":"CUT","shots":[{"id":"shot-1-1","size":"wide","camera":"...","action":"...","dialogue":"...","narration":"...","sound":"...","seconds":${input.secondsPerShot},"prompt":"...","seed":1000}]}],"note":"..."}. Jumlah scenes tepat ${input.sceneCount}, tiap scene tepat ${input.shotsPerScene} shots. Prompt visual harus self-contained, konsisten tokoh/lokasi, tanpa teks/watermark.`, settings.humanMode),
    );
    const cleaned = cleanFilmProject(extractJson(raw));
    if (!cleaned.project || cleaned.problems.length) throw new Error(cleaned.problems.join(' ') || 'Struktur film dari model tidak lengkap.');
    const project = { ...cleaned.project, source: 'ai' as const };
    return Response.json({ project, penyusun: 'ai', catatan: 'Naskah dan shot list disusun AI. Konsistensi tokoh/lokasi ditanam di prompt tiap shot, bukan dikunci sebagai identitas visual.' });
  } catch (e) {
    return Response.json({
      project: local(),
      penyusun: 'lokal',
      catatan: `Mesin teks gagal (${describeError(e)}), jadi naskah dirakit lokal tanpa kuota dan tetap bisa diedit.`,
    });
  }
}
