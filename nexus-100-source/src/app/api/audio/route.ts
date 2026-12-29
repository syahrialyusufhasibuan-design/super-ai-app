import { NextRequest } from 'next/server';
import { bodyJson, describeError } from '@/lib/server-utils';
import { rateLimit, tooMany } from '@/lib/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const GEMINI_TTS = 'gemini-2.5-flash-preview-tts';

/**
 * Jalur tanpa kunci: endpoint TTS publik Google Terjemah. Satu permintaan hanya muat ±200
 * karakter (di atas itu dibalas 400), jadi naskah dipecah per kalimat lalu MP3-nya disambung;
 * frame MPEG-nya identik antar potongan sehingga hasil gabung tetap satu berkas yang utuh.
 * Batas karakter di sini pernah 4.000 — itu batas yang kita pasang sendiri, bukan batas
 * penyedia, dan diam-diam memotong naskah panjang. Sekarang 16.000 karakter (±15 menit audio)
 * dan potongan-potongannya dijemput paralel supaya naskah sepanjang itu tidak makan waktu lima menit.
 */
const GTT = 'https://translate.google.com/translate_tts';
const SAJA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const MAKS_POTONG = 180;
const MAKS_KARAKTER = 16_000;
const PARALEL = 3;

function potongNaskah(teks: string): string[] {
  const kalimat = teks.match(/[^.!?]+[.!?]+|\S+$/g) || [];
  const out: string[] = [];
  let sisa = '';
  for (const k of kalimat) {
    const t = k.trim();
    if (!t) continue;
    if ((sisa + ' ' + t).trim().length > MAKS_POTONG) {
      if (sisa) out.push(sisa);
      for (let i = 0; i < t.length; i += MAKS_POTONG) out.push(t.slice(i, i + MAKS_POTONG));
      sisa = '';
    } else sisa = sisa ? `${sisa} ${t}` : t;
  }
  if (sisa) out.push(sisa);
  return out;
}

async function kepingTts(p: string, bahasa: string): Promise<Buffer> {
  const url = `${GTT}?ie=UTF8&q=${encodeURIComponent(p)}&tl=${encodeURIComponent(bahasa)}&client=tw-ob`;
  let galat = 'tidak ada audio';
  for (let coba = 0; coba < 3; coba++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': SAJA, Referer: 'https://translate.google.com/' },
        signal: AbortSignal.timeout(25_000),
      });
      const buf = Buffer.from(await res.arrayBuffer());
      if (res.ok && buf.length >= 200) return buf;
      galat = `HTTP ${res.status}`;
    } catch (e) {
      galat = e instanceof Error ? e.message : 'jaringan';
    }
    await new Promise((r) => setTimeout(r, 300 * (coba + 1)));
  }
  throw new Error(galat);
}

/**
 * Tiga jalur jemputan paralel, hasil disusun ulang per urutan asli, tiap potongan diulang tiga kali.
 * Naskah panjang tidak boleh bolong di tengah hanya karena satu permintaan tersendat, dan tidak
 * boleh memakan satu menit per 180 karakter seperti waktu masih seri.
 */
async function ttsTanpaKunci(teks: string, bahasa: string): Promise<Buffer> {
  const potongan = potongNaskah(teks);
  if (!potongan.length) throw new Error('Naskah tidak berisi teks yang bisa dibacakan.');
  const hasil: Buffer[] = new Array(potongan.length);
  let galat = '';
  let berikutnya = 0;
  const jalur = async () => {
    while (berikutnya < potongan.length) {
      const i = berikutnya++;
      try {
        hasil[i] = await kepingTts(potongan[i], bahasa);
      } catch (e) {
        if (!galat) galat = `${e instanceof Error ? e.message : 'gagal'} pada potongan ${i + 1} dari ${potongan.length}`;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALEL, potongan.length) }, jalur));
  if (galat) throw new Error(`TTS publik gagal — ${galat}`);
  return Buffer.concat(hasil);
}

function wavFromPcm(pcm: Buffer, sampleRate = 24000): Buffer {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

export async function POST(req: NextRequest) {
  const rl = rateLimit(req, 'audio', 120);
  if (!rl.ok) return tooMany(rl.retryAfterSec);
  const parsed = await bodyJson<{ text: string; voice?: string; lang?: string; settings: any }>(req);
  if (!parsed.ok) return Response.json({ error: parsed.message }, { status: 400 });
  const { text, voice = 'Kore', lang = 'id', settings } = parsed.data;
  if (!text?.trim()) return Response.json({ error: 'Teks narasi wajib diisi.' }, { status: 400 });

  const asal = text.trim();
  const naskah = asal.slice(0, MAKS_KARAKTER);
  const catatan = naskah.length < asal.length ? ` Naskah dipotong ke ${MAKS_KARAKTER.toLocaleString('id-ID')} karakter.` : '';

  let galatGemini = '';
  if (settings?.geminiKey) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_TTS}:generateContent?key=${encodeURIComponent(settings.geminiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: `Bacakan dengan nada alami bahasa Indonesia:\n\n${naskah}` }] }],
            generationConfig: {
              responseModalities: ['AUDIO'],
              speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
            },
          }),
        },
      );
      if (!res.ok) throw new Error(`HTTP ${res.status} — ${(await res.text()).slice(0, 300)}`);
      const data = await res.json();
      const part = data?.candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData || p.inline_data);
      const inline = part?.inlineData ?? part?.inline_data;
      if (!inline?.data) throw new Error('Tidak ada audio yang dikembalikan penyedia.');
      const pcm = Buffer.from(inline.data, 'base64');
      const rate = Number(String(inline.mimeType ?? '').match(/rate=(\d+)/)?.[1] ?? 24000);
      const wav = wavFromPcm(pcm, rate);
      return Response.json({ audio: `data:audio/wav;base64,${wav.toString('base64')}`, bytes: wav.length, ext: 'wav', provider: `Gemini TTS · ${voice}${catatan}` });
    } catch (e) {
      // Kunci yang sudah diisi tidak boleh menghapus kemampuan unduhan: jatuh ke jalur tanpa kunci.
      galatGemini = describeError(e);
    }
  }

  try {
    const mp3 = await ttsTanpaKunci(naskah, lang);
    return Response.json({
      audio: `data:audio/mpeg;base64,${mp3.toString('base64')}`,
      bytes: mp3.length,
      ext: 'mp3',
      provider: `TTS Google tanpa kunci · ${potongNaskah(naskah).length} potongan${catatan}${galatGemini ? ` (Gemini gagal: ${galatGemini})` : ''}`,
    });
  } catch (e) {
    return Response.json({ error: `${describeError(e)}${galatGemini ? ` — Gemini: ${galatGemini}` : ''}`, browserFallback: true }, { status: 502 });
  }
}
