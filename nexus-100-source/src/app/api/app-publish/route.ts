import { NextRequest, NextResponse } from 'next/server';
import { workspaceKey } from '@/lib/profiles';
import { loadApps, saveApp, type AppProject } from '@/lib/apps';
import { uid } from '@/lib/store';

const ARTIFACT_DATA_MAX_CHARS = 4000;

function sanitizeAsciiText(value: unknown): string {
  const raw = typeof value === 'string' ? value : '';
  return raw.replace(/\r\n?/g, '\n').slice(0, ARTIFACT_DATA_MAX_CHARS).trim();
}

function clampHistory(raw: unknown[]): { html: string; note: string; ts: number }[] {
  if (!Array.isArray(raw)) return [];
  const out: { html: string; note: string; ts: number }[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const html = sanitizeAsciiText(r.html);
    if (!html) continue;
    out.push({ html, note: sanitizeAsciiText(r.note ?? '')?.slice(0, 400) || '', ts: Number(r.ts) || Date.now() });
  }
  return out.slice(-6);
}

function clampMessages(raw: unknown[]): { role: 'user' | 'assistant'; content: string }[] {
  if (!Array.isArray(raw)) return [];
  const out: { role: 'user' | 'assistant'; content: string }[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const role = typeof r.role === 'string' && (r.role === 'user' || r.role === 'assistant') ? r.role as 'user' | 'assistant' : 'assistant';
    const content = sanitizeAsciiText(r.content);
    if (!content) continue;
    out.push({ role, content });
  }
  return out;
}

function clampSpec(raw: unknown): Record<string, unknown> | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(r)) {
    if (typeof key !== 'string') continue;
    if (typeof value === 'string') cleaned[key] = value.slice(0, 4000);
    else if (typeof value === 'number' && Number.isFinite(value)) cleaned[key] = value;
    else if (value === null || value === undefined) cleaned[key] = value;
    else if (typeof value === 'boolean') cleaned[key] = value;
  }
  return cleaned;
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({})) as Record<string, unknown>;
    const html = sanitizeAsciiText(body.html);
    if (!html) return NextResponse.json({ ok: false, error: 'html kosong.' }, { status: 400 });
    if (!body.name || typeof body.name !== 'string' || !body.name.trim()) {
      return NextResponse.json({ ok: false, error: 'name wajib diisi.' }, { status: 400 });
    }
    // Token Netlify wajib: kosong atau hanya spasi ditolak dengan pesan jelas, bukan diam-diam null.
    const token = typeof body.token === 'string' ? body.token.trim() : '';
    if (!token) {
      return NextResponse.json(
        { ok: false, error: 'Netlify personal access token belum diisi atau hanya spasi. Isi di Pengaturan → Publikasi PWA.' },
        { status: 400 },
      );
    }
    // Mode uji E2E: kembalikan appId tetap tanpa menulis ke penyimpanan server.
    if (process.env.SUPERAI_E2E_MOCK === '1') {
      return NextResponse.json({ ok: true, appId: 'app-uji-kafe', previewUrl: '/apps/app-uji-kafe' });
    }

    const prompt = sanitizeAsciiText(body.prompt ?? '')?.slice(0, 2000) || html.slice(0, 160).replace(/\s+/g, ' ');
    const existing = loadApps().find((a) => a.id === body.id && typeof body.id === 'string');
    const next: AppProject = {
      id: existing?.id ?? uid(),
      name: body.name.trim().slice(0, 80) || 'Aplikasi dari Chat',
      prompt,
      html,
      messages: clampMessages((body.messages as unknown[]) ?? []),
      updatedAt: Date.now(),
      history: clampHistory((body.history as unknown[]) ?? []),
      spec: clampSpec(body.spec as unknown),
    };

    saveApp(next);
    return NextResponse.json({
      ok: true,
      appId: next.id,
      previewUrl: `/apps/${encodeURIComponent(next.id)}`,
      hasHistory: next.history?.length ?? 0,
      hasSpec: typeof next.spec === 'object' && next.spec !== null,
    });
  } catch (error) {
    return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : 'Gagal menyimpan aplikasi.' }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');
  if (!id || typeof id !== 'string') return NextResponse.json({ ok: false, error: 'id wajib diisi.' }, { status: 400 });
  const app = loadApps().find((a) => a.id === id);
  if (!app) return NextResponse.json({ ok: false, error: 'Aplikasi tidak ditemukan.', appId: id }, { status: 404 });
  return NextResponse.json({
    ok: true,
    appId: app.id,
    name: app.name,
    previewUrl: `/apps/${encodeURIComponent(app.id)}`,
    hasHistory: app.history?.length ?? 0,
    hasSpec: typeof app.spec === 'object' && app.spec !== null,
  });
}
