import { NextRequest } from 'next/server';
import { STT_MODELS, transcribe } from '@/lib/stt';
import { describeError } from '@/lib/server-utils';
import { rateLimit, tooMany } from '@/lib/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_BYTES = 15 * 1024 * 1024;

/** Rekaman dari browser diumpan ke whisper publik — gratis, tanpa kunci, tanpa Web Speech. */
export async function POST(req: NextRequest) {
  const rl = rateLimit(req, 'transcribe', 60);
  if (!rl.ok) return tooMany(rl.retryAfterSec);

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return Response.json({ error: 'Kirim rekaman sebagai formulir berkas (multipart).' }, { status: 400 });
  }

  const file = form.get('file');
  if (!(file instanceof File)) return Response.json({ error: 'Berkas audio tidak ditemukan.' }, { status: 400 });
  // Beberapa browser mengirim tipe kosong/octet-stream untuk berkas audio yang dipilih dari disk.
  const looksAudio = file.type.startsWith('audio/') || /\.(wav|mp3|m4a|aac|ogg|opus|webm|flac)$/i.test(file.name);
  if (!looksAudio) return Response.json({ error: 'Yang dikirim harus berkas audio.' }, { status: 400 });
  if (file.size > MAX_BYTES) return Response.json({ error: 'Rekaman terlalu besar (maks 15 MB).' }, { status: 413 });

  try {
    const out = await transcribe(await file.arrayBuffer(), file.type || 'audio/wav', file.name || 'rekaman.webm', String(form.get('model') ?? ''));
    return Response.json(out);
  } catch (e) {
    return Response.json({ error: describeError(e) }, { status: 502 });
  }
}

export async function GET() {
  return Response.json({ models: STT_MODELS });
}
