/** Alat studio yang dapat dipanggil dari chat lewat baris `@@tool`.
 * Setiap hasil dikembalikan sebagai kartu untuk ditampilkan di chat dan diterbitkan
 * sebagai artefak di bus bersama (lengkap dengan lampiran).
 */

import type { ChatToolResult, Settings } from './types';
import { genImageOne, postJson } from './client';
import { buatAplikasi, JENIS_APLIKASI, type JenisAplikasi } from './bangun-aplikasi';
import { saveSlides, type SlideProject } from './slide-studio';
import { saveApp } from './apps';
import { IMAGE_STYLES, RATIOS } from './media';
import { publishArtifact } from './shared-bus';
import {
  parseToolCalls,
  stripToolCalls,
  STUDIO_TOOL_PROMPT,
  type StudioToolName,
  type ToolCall,
} from './studio-tool-prompt';

export { parseToolCalls, stripToolCalls, STUDIO_TOOL_PROMPT };
export type { StudioToolName, ToolCall };

function slugOf(text: string, fallback: string): string {
  return (
    String(text || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || fallback
  );
}

function arg(call: ToolCall, ...keys: string[]): string {
  for (const key of keys) {
    const value = call.args[key.toLowerCase()];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return '';
}

function slideMarkdown(project: SlideProject): string {
  const lines: string[] = [`# ${project.title}`];
  if (project.subtitle) lines.push(`_${project.subtitle}_`);
  project.slides.forEach((slide, index) => {
    lines.push('', `## ${index + 1}. ${slide.title}`);
    for (const bullet of slide.bullets ?? []) lines.push(`- ${bullet}`);
    for (const bullet of slide.bulletsRight ?? []) lines.push(`- ${bullet}`);
    for (const kpi of slide.kpis ?? []) lines.push(`- ${kpi.label}: ${kpi.value}`);
  });
  return lines.join('\n').slice(0, 18_000);
}

async function publishToolArtifact(result: ChatToolResult, content: string, mime: string): Promise<string | undefined> {
  try {
    const artifact = await publishArtifact({
      from: 'chat',
      to: 'chat',
      type: 'result',
      kind: 'tool',
      data: {
        tool: result.tool,
        title: result.title,
        summary: result.summary,
        fileName: result.fileName,
        mime,
      },
      attachments: [
        {
          name: result.fileName || `${result.tool}.txt`,
          mime,
          size: content.length,
          text: content.slice(0, 80_000),
        },
      ],
    });
    return artifact?.id;
  } catch {
    return undefined;
  }
}

async function jalankanGambar(call: ToolCall, settings: Settings): Promise<ChatToolResult> {
  const prompt = arg(call, 'prompt', 'teks', 'deskripsi', 'desk');
  if (!prompt) throw new Error('Prompt gambar kosong. Tulis prompt="..." pada baris alat.');
  const ratioArg = arg(call, 'rasio', 'ratio', 'ukuran');
  const ratio = RATIOS.some((r) => r.id === ratioArg) ? ratioArg : '1:1';
  const styleArg = arg(call, 'gaya', 'style');
  const style = IMAGE_STYLES.some((s) => s.id === styleArg) ? styleArg : 'none';
  const res = await genImageOne({ prompt, style, ratio }, settings);
  const title = prompt.length > 64 ? `${prompt.slice(0, 61)}…` : prompt;
  const fileName = `${slugOf(title, 'gambar')}.png`;
  const content = `![${title}](${res.url})\n\nPrompt: ${prompt}\nRasio: ${ratio}\nSeed: ${res.seed}`;
  const result: ChatToolResult = {
    tool: 'gambar',
    title,
    summary: `Gambar ${ratio} siap · ${res.fromCache ? 'dari cache' : 'baru dibuat'}`,
    fileName,
    mime: 'image/png',
    imageUrl: res.url,
    markdown: content,
  };
  result.artifactId = await publishToolArtifact(result, content, 'image/png');
  return result;
}

async function jalankanSlide(call: ToolCall, settings: Settings): Promise<ChatToolResult> {
  const brief = arg(call, 'brief', 'topik', 'judul', 'permintaan', 'prompt');
  if (!brief) throw new Error('Brief presentasi kosong. Tulis brief="..." pada baris alat.');
  const res = await postJson<{ project: SlideProject; penyusun: 'ai' | 'lokal'; catatan?: string }>(
    '/api/slide',
    { brief, settings },
    undefined,
  );
  const project = res.project;
  if (typeof window !== 'undefined') {
    try {
      saveSlides(project);
    } catch {
      /* penyimpanan studio tidak tersedia — hasil tetap tampil di chat */
    }
  }
  const markdown = slideMarkdown(project);
  const fileName = `${slugOf(project.title, 'slide')}.slide.json`;
  const result: ChatToolResult = {
    tool: 'slide',
    title: project.title || 'Presentasi',
    summary: `${project.slides.length} slide · ${res.penyusun === 'ai' ? 'disusun AI' : 'disusun lokal'} · bisa dibuka di Studio Slide`,
    fileName,
    mime: 'application/json',
    slides: project.slides.slice(0, 20).map((slide) => ({
      title: slide.title,
      bullets: (slide.bullets?.length ? slide.bullets : slide.bulletsRight ?? []).slice(0, 4),
    })),
    markdown,
  };
  result.artifactId = await publishToolArtifact(result, JSON.stringify(project), 'application/json');
  return result;
}

async function jalankanWebsite(call: ToolCall, options: ExecuteToolOptions): Promise<ChatToolResult> {
  const brief = arg(call, 'brief', 'prompt', 'deskripsi', 'topik', 'judul');
  if (!brief) throw new Error('Deskripsi website kosong. Tulis brief="..." pada baris alat.');
  const jenisArg = arg(call, 'jenis', 'tipe') as JenisAplikasi;
  const jenis = JENIS_APLIKASI.some((j) => j.id === jenisArg) ? jenisArg : undefined;
  const hasil = buatAplikasi(brief, jenis);
  const fileName = `${slugOf(hasil.judul, 'website')}.html`;
  const result: ChatToolResult = {
    tool: 'website',
    title: hasil.judul,
    summary: `${hasil.ringkasan} · HTML mandiri siap diunduh`,
    fileName,
    mime: 'text/html',
    html: hasil.html,
  };

  let savedApp: { appId: string; previewUrl: string } | null = null;
  try {
    savedApp = await publishAppFromChat({
      name: hasil.judul,
      html: hasil.html,
      prompt: brief,
      settings: options.settings,
      onQuota: options.onQuota,
    });
  } catch (e) {
    // Token kosong atau ditolak server: kartu website tetap tampil, pesan penolakan ikut di ringkasan.
    result.summary += ` · ${e instanceof Error ? e.message : 'Gagal menyimpan aplikasi.'}`;
  }
  result.appId = savedApp?.appId;
  result.previewUrl = savedApp?.previewUrl;
  if (savedApp) {
    // Simpan proyek di peramban agar tombol "Buka Studio" menemukan appId ini di Studio Aplikasi.
    try {
      saveApp({
        id: savedApp.appId,
        name: hasil.judul,
        prompt: brief,
        html: hasil.html,
        messages: [],
        updatedAt: Date.now(),
      });
    } catch {
      /* penyimpanan peramban tidak tersedia — hasil tetap tampil di chat */
    }
  }
  result.artifactId = await publishToolArtifact(result, hasil.html, 'text/html');
  return result;
}

interface PublishAppFromChatInput {
  name: string;
  html: string;
  prompt: string;
  settings: Settings;
  onQuota?: (ms: number) => void;
}

async function publishAppFromChat(input: PublishAppFromChatInput): Promise<{ appId: string; previewUrl: string }> {
  const rawToken = (input.settings as Settings & { netlifyToken?: unknown } | null)?.netlifyToken;
  const token = typeof rawToken === 'string' ? rawToken.trim() : '';
  if (!token) {
    throw new Error('Netlify personal access token belum diisi atau hanya spasi. Isi di Pengaturan → Publikasi PWA.');
  }
  const res = await postJson<{ ok: boolean; appId?: string; previewUrl?: string; error?: string }>(
    '/api/app-publish',
    {
      name: input.name,
      html: input.html,
      prompt: input.prompt,
      token,
    },
    undefined,
    60_000,
  );
  if (!res.ok || !res.appId || !res.previewUrl) {
    throw new Error(res.error || 'Aplikasi gagal disimpan untuk Studio.');
  }
  return { appId: res.appId, previewUrl: res.previewUrl };
}

export interface ExecuteToolOptions {
  settings: Settings;
  messageId?: string;
  onQuota?: (ms: number) => void;
}

/** Jalankan panggilan alat studio berurutan. Kegagalan satu alat tidak menghentikan alat lain. */
export async function executeStudioTools(calls: ToolCall[], options: ExecuteToolOptions): Promise<ChatToolResult[]> {
  const results: ChatToolResult[] = [];
  for (const call of calls) {
    try {
      if (call.tool === 'gambar') results.push(await jalankanGambar(call, options.settings));
      else if (call.tool === 'slide') results.push(await jalankanSlide(call, options.settings));
      else results.push(await jalankanWebsite(call, options));
    } catch (e) {
      const err = e as Error & { retryAfterMs?: number };
      if (err?.retryAfterMs) options.onQuota?.(err.retryAfterMs);
      results.push({
        tool: call.tool,
        title: `Aksi ${call.tool} gagal`,
        summary: err?.message || 'Aksi studio gagal dijalankan.',
        error: err?.message || 'Gagal',
      });
    }
  }
  return results;
}
