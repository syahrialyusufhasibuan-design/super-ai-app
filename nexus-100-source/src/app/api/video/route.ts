import { NextRequest } from 'next/server';
import { quickText, withDefaults } from '@/lib/providers';
import { withHumanTone } from '@/lib/human-tone';
import { MODE_MAP } from '@/lib/modes';
import { imageUrl, RATIOS } from '@/lib/media';
import { bodyJson, describeError } from '@/lib/server-utils';
import { rateLimit, tooMany } from '@/lib/rateLimit';
import type { Settings } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function extractJson(text: string): any {
  const cleaned = text.replace(/```json/gi, '```').trim();
  const start = cleaned.indexOf('{');
  if (start < 0) throw new Error('Model tidak mengembalikan storyboard JSON.');
  for (let end = cleaned.length; end > start; end--) {
    const slice = cleaned.slice(start, end);
    if (!slice.trimEnd().endsWith('}')) continue;
    try {
      return JSON.parse(slice);
    } catch {
      /* lanjut coba pemotongan lebih pendek */
    }
  }
  throw new Error('Storyboard JSON tidak dapat dibaca.');
}

const POLA = [
  { bab: 'Pembuka', gaya: 'cinematic wide establishing shot', suara: (t: string) => `Perkenalkan: ${t}.` },
  { bab: 'Asal', gaya: 'vintage archive photograph, soft grain', suara: (t: string) => `Cerita ${t} bermula dari satu kebutuhan yang nyata.` },
  { bab: 'Masalah', gaya: 'dramatic close-up, high contrast', suara: (t: string) => `Yang biasanya luput dari ${t}: detail kecil yang justru memutuskan hasilnya.` },
  { bab: 'Rincian', gaya: 'macro detail shot, shallow depth of field', suara: (t: string) => `Kita lihat lebih dekat bagian-bagian ${t}.` },
  { bab: 'Proses', gaya: 'overhead flat lay of work in progress', suara: (t: string) => `Langkah demi langkah ${t} disusun, satu per satu, tanpa melompat.` },
  { bab: 'Hasil', gaya: 'golden hour wide shot, hopeful light', suara: (t: string) => `Hasilnya: ${t} bekerja seperti yang seharusnya.` },
  { bab: 'Penutup', gaya: 'slow pull-back shot, city at dusk', suara: (t: string) => `Penutup. ${Capital(t)} dimulai dari langkah paling kecil hari ini.` },
];

function Capital(t: string): string { return t.charAt(0).toUpperCase() + t.slice(1); }

/**
 * Storyboard nol kuota: pola babak tetap yang diisi kata-kata pemakai sendiri, tanpa satu pun
 * panggilan ke mesin teks. Dipakai saat semua mesin keyless sedang mengantre atau menjawab kosong,
 * supaya Studio Video tetap punya kerangka yang bisa langsung dirender dan diedit.
 */
function rakitLokal(prompt: string, count: number, secs: number) {
  const topik = prompt.trim().replace(/\s+/g, ' ').replace(/[.!?]+$/, '').slice(0, 120) || 'topik video';
  const scenes = Array.from({ length: count }, (_, i) => {
    const pola = POLA[i % POLA.length];
    const bab = i < POLA.length ? pola.bab : `${pola.bab} sudut ${Math.floor(i / POLA.length) + 1}`;
    const promptGambar = `${topik}, ${pola.gaya}, photorealistic, consistent colour grade, natural lighting, no text, no watermark`;
    return {
      index: i,
      prompt: promptGambar.slice(0, 800),
      narration: `${bab}: ${pola.suara(topik)}`.slice(0, 400),
      seconds: secs,
    };
  });
  return { title: topik.slice(0, 80), scenes };
}

export async function POST(req: NextRequest) {
  const rl = rateLimit(req, 'video', 60);
  if (!rl.ok) return tooMany(rl.retryAfterSec);
  const parsed = await bodyJson<{
    prompt: string;
    settings: Settings;
    ratio?: string;
    scenes?: number;
    secondsPerScene?: number;
    penyusun?: 'ai' | 'lokal';
  }>(req);
  if (!parsed.ok) return Response.json({ error: parsed.message }, { status: 400 });
  const body = parsed.data;

  if (!body.prompt?.trim()) return Response.json({ error: 'Deskripsi video wajib diisi.' }, { status: 400 });

  const dims = RATIOS.find((r) => r.id === (body.ratio ?? '16:9')) ?? RATIOS.find((r) => r.id === '16:9')!;
  const count = Math.max(3, Math.min(16, Number(body.scenes) || 5));
  const secs = Math.max(2, Math.min(8, Number(body.secondsPerScene) || 4));
  const def = MODE_MAP.video;
  const settings: Settings = withDefaults(body.settings);
  // Storyboard panjang butuh ruang jawaban yang cukup; 1500 token hanya cukup untuk 4 adegan.
  const ruang = Math.max(1500, Math.min(8000, 600 + count * 160));

  const denganUrl = (list: { index: number; prompt: string; narration: string; seconds: number }[]) =>
    list.map((s) => ({ ...s, url: imageUrl({ prompt: s.prompt, width: dims.width, height: dims.height, seed: 1000 + s.index * 37 }, settings.referrer) }));
  const jawab = (title: string, scenes: any[], penyusun: 'ai' | 'lokal', catatan?: string) =>
    Response.json({ title, ratio: dims, scenes, totalSeconds: scenes.reduce((a, s) => a + s.seconds, 0), penyusun, catatan });

  // Pilihan sadar, bukan hanya jaring pengaman: rakit lokal tidak menyentuh kuota teks sama sekali
  // dan selesai di bawah satu detik, cocok untuk mencoba susunan adegan lebih dulu.
  if (body.penyusun === 'lokal') {
    const lokal = rakitLokal(body.prompt, count, secs);
    return jawab(lokal.title, denganUrl(lokal.scenes), 'lokal', 'Storyboard dirakit lokal di server: nol kuota teks. Keyframe tetap dibuat oleh mesin gambar gratis.');
  }

  try {
    const raw = await quickText(
      `Topik video: ${body.prompt}\nBuat tepat ${count} adegan. Tiap adegan: prompt gambar bahasa Inggris yang detail dan konsisten gayanya, narasi bahasa Indonesia 1-2 kalimat, dan seconds=${secs}.`,
      { ...settings, maxTokens: Math.max(settings.maxTokens, ruang), temperature: Math.max(0.6, settings.temperature) },
      withHumanTone(`${def.system}\n\nBalas HANYA dengan JSON valid, tanpa teks lain. Narasi tiap adegan harus terdengar seperti orang bercerita: kalimat pendek, wajar, dan tidak kaku.`, settings.humanMode),
    );
    const json = extractJson(raw);
    const list: any[] = Array.isArray(json?.scenes) ? json.scenes : [];
    if (!list.length) throw new Error('Tidak ada adegan yang dihasilkan.');

    const scenes = denganUrl(
      list.slice(0, count).map((s, i) => ({
        index: i,
        prompt: String(s.prompt ?? body.prompt).slice(0, 800),
        narration: String(s.narration ?? '').slice(0, 400),
        seconds: Math.max(2, Math.min(8, Number(s.seconds) || secs)),
      })),
    );
    return jawab(String(json.title ?? body.prompt).slice(0, 80), scenes, 'ai');
  } catch (e) {
    // Mesin teks mengantre atau menjawab kosong: kerangka tetap disusun, bukan pekerjaan pemakai
    // yang hilang. Keyframe memang masih butuh kuota gambar, storyboard-nya tidak.
    const lokal = rakitLokal(body.prompt, count, secs);
    return jawab(
      lokal.title,
      denganUrl(lokal.scenes),
      'lokal',
      `Mesin teks gagal menyusun storyboard (${describeError(e)}), jadi kerangkanya dirakit lokal tanpa kuota. Narasi tiap adegan bisa diedit langsung.`,
    );
  }
}
