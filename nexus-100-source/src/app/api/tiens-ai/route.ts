import { NextRequest } from 'next/server';
import { quickText, withDefaults } from '@/lib/providers';
import { withHumanTone } from '@/lib/human-tone';
import { bodyJson, describeError } from '@/lib/server-utils';
import { rateLimit, tooMany } from '@/lib/rateLimit';
import type { Settings } from '@/lib/types';
import {
  BATAS_HTML_AI,
  BATAS_INSTRUKSI_AI,
  LABEL_AKSI_TIENS_AI,
  PESAN_BUTUH_IZIN,
  PESAN_TULIS_BELUM_AKTIF,
  terapkanPerubahanTeks,
  type AksiButuhIzin,
  type AksiTiensAi,
  type PerubahanTeksAi,
} from '@/lib/tiens-ai';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function extractJson(source: string): unknown {
  const cleaned = source.replace(/```json/gi, '```').trim();
  const start = cleaned.indexOf('{');
  if (start < 0) throw new Error('Model tidak mengembalikan hasil edit JSON.');
  for (let end = cleaned.length; end > start; end -= 1) {
    const slice = cleaned.slice(start, end);
    if (!slice.trimEnd().endsWith('}')) continue;
    try { return JSON.parse(slice); } catch { /* coba kurung yang lebih pendek */ }
  }
  throw new Error('JSON hasil edit tidak dapat dibaca.');
}

const AKSI_SAH: AksiTiensAi[] = ['teks', 'blok', 'halaman', 'tulis'];

function promptEdit(halaman: string, html: string, instruksi: string, bolehStruktur: boolean): string {
  const aturan = bolehStruktur
    ? `Izin admin sudah diberikan untuk halaman aktif ini. Kamu boleh mengubah teks dan menambah blok HTML di halaman aktif lewat operasi ganti (ganti boleh memuat tag HTML). Tetap jangan mengubah halaman lain dan jangan menulis ke situs.`
    : `Kamu hanya boleh mengubah teks yang tampil pada halaman aktif. Jangan menambah, menghapus, atau mengubah tag HTML, atribut, komentar, script, maupun style. Jangan memakai tag di "ganti".`;
  return `Kamu editor teks halaman web. ${aturan}
Balas HANYA JSON valid.
- Jika instruksi di luar cakupan (menambah blok, mengubah halaman/struktur, atau menulis ke situs), balas:
  {"aksi":"blok"|"halaman"|"tulis","pesan":"alasan singkat"}
  tanpa mengubah apa pun.
- Jika bisa dikerjakan, balas:
  {"aksi":"teks","perubahan":[{"cari":"teks lama persis seperti di HTML","ganti":"teks baru"}],"ringkasan":"ringkasan singkat"}
  Setiap "cari" harus potongan teks yang tampil apa adanya di dalam satu elemen (bukan tag, atribut, script, atau style), dan cukup unik.

Halaman aktif: ${halaman}
Instruksi pengguna: ${instruksi}

HTML halaman aktif saat ini:
${html}`;
}

export async function POST(req: NextRequest) {
  const rl = rateLimit(req, 'text', 60);
  if (!rl.ok) return tooMany(rl.retryAfterSec);
  const parsed = await bodyJson<{ halaman?: unknown; html?: unknown; instruksi?: unknown; settings?: Settings }>(req, 400_000);
  if (!parsed.ok) return Response.json({ ok: false, error: parsed.message }, { status: parsed.status ?? 400 });

  const halaman = typeof parsed.data.halaman === 'string' ? parsed.data.halaman.trim().slice(0, 300) : '';
  const html = typeof parsed.data.html === 'string' ? parsed.data.html : '';
  const instruksi = typeof parsed.data.instruksi === 'string' ? parsed.data.instruksi.trim().slice(0, BATAS_INSTRUKSI_AI) : '';
  if (!halaman) return Response.json({ ok: false, error: 'Nama halaman aktif wajib diisi.' }, { status: 400 });
  if (!html.trim()) return Response.json({ ok: false, error: 'Isi halaman aktif kosong; muat halaman dulu.' }, { status: 400 });
  if (html.length > BATAS_HTML_AI) {
    return Response.json({ ok: false, error: `Halaman terlalu besar untuk diedit AI (maksimal ${BATAS_HTML_AI.toLocaleString('id-ID')} karakter).` }, { status: 400 });
  }
  if (!instruksi) return Response.json({ ok: false, error: 'Instruksi edit teks wajib diisi.' }, { status: 400 });

  // Izin admin hanya lewat kunci server TIENS_ADMIN_KEY (header x-tiens-admin-key).
  const kunciDiberikan = (req.headers.get('x-tiens-admin-key') || '').trim();
  let admin = false;
  if (kunciDiberikan) {
    const kunciServer = (process.env.TIENS_ADMIN_KEY || '').trim();
    if (!kunciServer) {
      return Response.json({ ok: false, error: 'Kunci izin admin belum diatur di server (TIENS_ADMIN_KEY).' }, { status: 403 });
    }
    if (kunciDiberikan !== kunciServer) {
      return Response.json({ ok: false, error: 'Kunci izin admin tidak valid.' }, { status: 403 });
    }
    admin = true;
  }

  const butuhIzin = (aksi: AksiButuhIzin, pesan = PESAN_BUTUH_IZIN[aksi]) =>
    Response.json({ ok: false, butuhIzin: aksi, error: pesan }, { status: 403 });

  try {
    const settings = withDefaults(parsed.data.settings ?? {});
    const raw = await quickText(
      promptEdit(halaman, html, instruksi, admin),
      { ...settings, maxTokens: Math.max(1200, Math.min(4000, settings.maxTokens || 2000)), temperature: 0.2 },
      withHumanTone(
        'Kamu editor teks halaman web yang patuh cakupan. Balas hanya JSON valid sesuai bentuk yang diminta.',
        settings.humanMode,
      ),
    );
    const data = extractJson(raw) as { aksi?: unknown; perubahan?: unknown; ringkasan?: unknown; pesan?: unknown };
    const aksi = AKSI_SAH.includes(data.aksi as AksiTiensAi) ? (data.aksi as AksiTiensAi) : null;
    if (!aksi) throw new Error('Hasil AI tidak memuat aksi yang dikenal.');

    if (aksi === 'tulis') {
      if (!admin) return butuhIzin('tulis');
      return Response.json({ ok: false, butuhIzin: 'tulis', diizinkan: true, error: PESAN_TULIS_BELUM_AKTIF }, { status: 403 });
    }
    if (aksi !== 'teks' && !admin) return butuhIzin(aksi);

    const perubahan: PerubahanTeksAi[] = Array.isArray(data.perubahan)
      ? (data.perubahan as { cari?: unknown; ganti?: unknown }[])
          .filter((item) => item && typeof item.cari === 'string' && typeof item.ganti === 'string')
          .map((item) => ({ cari: item.cari as string, ganti: item.ganti as string }))
      : [];
    const hasil = terapkanPerubahanTeks(html, perubahan, { bolehTag: admin });
    if (!hasil.ok) {
      if (hasil.butuhIzin) return butuhIzin(hasil.butuhIzin, `AI mencoba menambah atau mengubah tag HTML. ${PESAN_BUTUH_IZIN.blok}`);
      return Response.json({ ok: false, error: hasil.error }, { status: 422 });
    }
    const ringkasan = typeof data.ringkasan === 'string' && data.ringkasan.trim()
      ? data.ringkasan.trim().slice(0, 500)
      : `Teks halaman diperbarui (${hasil.diubah} penggantian).`;
    const catatanAdmin = admin && aksi !== 'teks'
      ? `Izin admin dipakai untuk ${LABEL_AKSI_TIENS_AI[aksi]} di editor.`
      : '';
    return Response.json({
      ok: true,
      aksi,
      html: hasil.html,
      ringkasan: [ringkasan, catatanAdmin].filter(Boolean).join(' '),
    });
  } catch (e) {
    return Response.json({ ok: false, error: `AI belum dapat memproses (${describeError(e)}). Halaman tidak diubah.` }, { status: 502 });
  }
}
