/**
 * Penyelarasan konsep Nexus (nexus-research-lab/nexus) ke SuperAI Studio.
 *
 * Yang diadopsi:
 * - Memori agen berbasis berkas: indeks `MEMORY.md` + topik `memory/<slug>.md`.
 *   Di aplikasi ini semuanya disimpan di localStorage per profil (kunci `superai.agent.memory.v1`).
 * - Semantik pengiriman pesan: durable / ephemeral / transient.
 * - Negosiasi kapabilitas: produk hanya memakai kapabilitas yang benar-benar siap
 *   (dihitung di `/api/status`, lihat `nexus.capabilities`).
 *
 * Yang tidak diadopsi: proses Runtime Go (`nxs`) terpisah, WebSocket, Room multi-agen,
 * dan basis data produk — aplikasi ini tetap lokal di browser + API route Next.js.
 */
import { workspaceKey } from './profiles';

export const NEXUS_MEMORY_KEY = 'superai.agent.memory.v1';
export const MEMORY_PROMPT_LIMIT = 6000;
export const MEMORY_TOPIC_LIMIT = 20;

/** Tiga kelas pengiriman pesan ala Nexus dan padanannya di aplikasi ini. */
export const DELIVERY_SEMANTICS = {
  durable: ['riwayat percakapan', 'artefak', 'memori agen', 'pengaturan', 'proyek studio'],
  ephemeral: ['panel Super Mode', 'status antrean/kuota', 'percakapan aktif'],
  transient: ['delta token SSE', 'catatan progres (note)', 'provider_skipped'],
} as const;

export interface MemoryTopic {
  id: string;
  title: string;
  content: string;
  updatedAt: number;
}

export interface AgentMemory {
  version: 1;
  /** Isi `MEMORY.md`: indeks ringkas yang selalu ikut ke prompt. */
  index: string;
  /** Topik `memory/<slug>.md`, diurutkan dari yang terbaru. */
  topics: MemoryTopic[];
  updatedAt: number;
}

const emptyMemory = (): AgentMemory => ({ version: 1, index: '', topics: [], updatedAt: 0 });

const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

export function loadAgentMemory(): AgentMemory {
  if (typeof window === 'undefined') return emptyMemory();
  try {
    const raw = localStorage.getItem(workspaceKey(NEXUS_MEMORY_KEY));
    if (!raw) return emptyMemory();
    const data = JSON.parse(raw) as Partial<AgentMemory>;
    const topics: MemoryTopic[] = Array.isArray(data.topics)
      ? data.topics
          .filter((t): t is MemoryTopic => Boolean(t && typeof t.title === 'string' && typeof t.content === 'string'))
          .map((t) => ({
            id: typeof t.id === 'string' && t.id ? t.id : newId(),
            title: t.title.trim().slice(0, 80) || 'Tanpa judul',
            content: t.content.slice(0, 4000),
            updatedAt: Number(t.updatedAt) || Date.now(),
          }))
          .slice(0, MEMORY_TOPIC_LIMIT)
      : [];
    return {
      version: 1,
      index: typeof data.index === 'string' ? data.index.slice(0, 2000) : '',
      topics,
      updatedAt: Number(data.updatedAt) || 0,
    };
  } catch {
    return emptyMemory();
  }
}

export function saveAgentMemory(memory: AgentMemory): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const clean: AgentMemory = {
      version: 1,
      index: memory.index.slice(0, 2000),
      topics: memory.topics.slice(0, MEMORY_TOPIC_LIMIT).map((t) => ({
        ...t,
        title: t.title.trim().slice(0, 80) || 'Tanpa judul',
        content: t.content.slice(0, 4000),
      })),
      updatedAt: Date.now(),
    };
    localStorage.setItem(workspaceKey(NEXUS_MEMORY_KEY), JSON.stringify(clean));
    return true;
  } catch {
    return false;
  }
}

export function withMemoryIndex(memory: AgentMemory, index: string): AgentMemory {
  return { ...memory, index: index.slice(0, 2000), updatedAt: Date.now() };
}

/** Tambah atau timpa topik dengan judul yang sama (seperti menulis `memory/<slug>.md`). */
export function withMemoryTopic(memory: AgentMemory, title: string, content: string): AgentMemory {
  const cleanTitle = title.trim().slice(0, 80);
  const cleanContent = content.trim().slice(0, 4000);
  if (!cleanTitle || !cleanContent) return memory;
  const now = Date.now();
  const existing = memory.topics.find((t) => t.title.toLowerCase() === cleanTitle.toLowerCase());
  const topic: MemoryTopic = { id: existing?.id ?? newId(), title: cleanTitle, content: cleanContent, updatedAt: now };
  const topics = [topic, ...memory.topics.filter((t) => t.id !== topic.id)].slice(0, MEMORY_TOPIC_LIMIT);
  return { ...memory, topics, updatedAt: now };
}

export function withoutMemoryTopic(memory: AgentMemory, id: string): AgentMemory {
  return { ...memory, topics: memory.topics.filter((t) => t.id !== id), updatedAt: Date.now() };
}

/** Isi berkas `MEMORY.md` yang bisa dibaca manusia (indeks + daftar topik). */
export function memoryMarkdown(memory: AgentMemory): string {
  const lines = ['# MEMORY.md', ''];
  if (memory.index.trim()) lines.push(memory.index.trim(), '');
  lines.push('## Topik');
  if (!memory.topics.length) lines.push('_(belum ada topik)_');
  else for (const t of memory.topics) lines.push(`- memory/${slug(t.title)}.md — ${t.title} (${new Date(t.updatedAt).toLocaleString('id-ID')})`);
  return lines.join('\n');
}

function slug(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'topik';
}

export function memoryHasContent(memory: AgentMemory): boolean {
  return Boolean(memory.index.trim() || memory.topics.length);
}

/**
 * Blok prompt memori agen. Dipakai oleh Chat (`/api/chat`) dan Coder Agent (`agent.ts`).
 * Kosong bila belum ada memori, sehingga tidak ada token terbuang.
 */
export function memoryPrompt(memory: AgentMemory = loadAgentMemory(), limit = MEMORY_PROMPT_LIMIT): string {
  if (!memoryHasContent(memory)) return '';
  const parts: string[] = ['MEMORI AGEN PERSISTEN (gaya Nexus: MEMORY.md + topik). Gunakan bila relevan; jangan mengarang isi yang tidak tertulis di sini.'];
  if (memory.index.trim()) parts.push(`## Indeks (MEMORY.md)\n${memory.index.trim().slice(0, 1500)}`);
  for (const t of memory.topics) {
    parts.push(`## Topik: ${t.title} (memory/${slug(t.title)}.md)\n${t.content.trim().slice(0, 1500)}`);
  }
  return parts.join('\n\n').slice(0, limit);
}
