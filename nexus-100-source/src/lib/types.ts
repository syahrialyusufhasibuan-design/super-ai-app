import { DEFAULT_KILO_MODEL } from './kilo';

export type PlanId = 'free' | 'pro';

export type ProviderId =
  | 'auto'
  | 'pollinations'
  | 'ovh'
  | 'llm7'
  | 'kilo'
  | 'ollama'
  | 'local'
  | 'openrouter'
  | 'gemini'
  | 'groq'
  | 'custom'
  | 'anthropic';

export type ModeId =
  | 'chat'
  | 'coding'
  | 'sysdesign'
  | 'webdev'
  | 'mobile'
  | 'gamecode'
  | 'data'
  | 'security'
  | 'research'
  | 'grok'
  | 'agent'
  | 'builder'
  | 'coder'
  | 'reason'
  | 'design'
  | 'game'
  | 'super'
  | 'image'
  | 'video'
  | 'audio';

export interface Settings {
  plan: PlanId;
  proPaymentUrl: string;
  /** Kode lisensi Pro yang sudah diverifikasi server; disimpan di perangkat. */
  proLicense: string;
  /** Tanggal kedaluwarsa lisensi Pro (YYYY-MM-DD); kosong berarti tanpa lisensi. */
  proExpiresAt: string;
  humanMode: boolean;
  provider: ProviderId;
  referrer: string;
  temperature: number;
  maxTokens: number;
  ollamaBase: string;
  ollamaModel: string;
  localBase: string;
  localModel: string;
  ovhModel: string;
  llm7Model: string;
  kiloModel: string;
  openrouterKey: string;
  openrouterModel: string;
  geminiKey: string;
  geminiModel: string;
  groqKey: string;
  groqModel: string;
  /** Endpoint OpenAI-kompatibel milik pengguna (Mistral, Cohere, HuggingFace, dsb.). */
  customBase: string;
  customKey: string;
  customModel: string;
  /** Key Anthropic untuk Claude (tanpa proxy). */
  anthropicKey: string;
  anthropicModel: string;
  pixazoApiKey: string;
  /** Personal access token Netlify untuk tombol Publikasikan PWA di Studio Aplikasi & Qoder Agent. */
  netlifyToken: string;
  /** Mode offline ketat: blokir semua panggilan jaringan dari aplikasi. */
  offlineMode: boolean;
  /** Model per jenis tugas: { chat, coding, coder, research, super } → 'provider:id' atau 'auto'. */
  models: Record<string, string>;
}

/** Situs HTTPS hasil publikasi satu klik; disimpan di proyek agar publikasi ulang memakai alamat yang sama. */
export interface PublishInfo {
  siteId: string;
  url: string;
  at: number;
}

export interface Attachment {
  name: string;
  mime: string;
  dataUrl: string;
  text?: string;
}

export interface Source {
  title: string;
  url: string;
  snippet: string;
}

/** Satu anggota panel Super Mode. */
export interface PanelShot {
  index: number;
  label: string;
  status: 'jadi' | 'gagal';
  text: string;
}

/**
 * Prompt cepat dari dasbor. `at` menandai satu kiriman: tab tujuan memakainya sekali lalu
 * melapor ke induk, sehingga teks tidak mengulang setiap kali komponen dipasang ulang.
 */
export interface SeedScene {
  time: string;
  visual: string;
  textOnScreen: string;
  audio?: string;
}

export interface SeedVariant {
  headline?: string;
  subheadline?: string;
  body?: string;
  cta?: string;
  platform?: string;
  hashtags?: string[];
}

export interface PromptSeed {
  text: string;
  at: number;
  mode?: ModeId;
  moduleId?: string;
  title?: string;
  /** Daftar adegan dari studio lain (mis. Klipper → Video Editor). */
  scenes?: SeedScene[];
  /** Narasi voiceover dari studio lain. */
  voiceover?: string;
  /** Variasi copy dari Copywriting → WhatsApp Admin. */
  variant?: SeedVariant;
  /** Produk/layanan dan kanal asal Copywriting → WhatsApp Admin. */
  product?: string;
  channel?: string;
  /** Nilai input studio yang ikut dibawa, mis. { tone, platform, cta }. */
  inputs?: Record<string, string>;
}

/** Hasil aksi studio yang dipanggil dari chat lewat alat `@@tool`. */
export interface ChatToolResult {
  tool: string;
  title: string;
  summary: string;
  artifactId?: string;
  fileName?: string;
  mime?: string;
  imageUrl?: string;
  html?: string;
  slides?: { title: string; bullets: string[] }[];
  markdown?: string;
  error?: string;
  appId?: string;
  previewUrl?: string;
  /** Tautan edit di studio kode (opsional). */
  editUrl?: string;
  /** Tautan publikasi HTTPS dari kartu hasil, kalau publish sudah berhasil. */
  publishUrl?: string;
  /** ID situs/publikasi, opsional, dipakai bila hasil chat sudah punya situs yang aktif. */
  siteId?: string;
}

export interface UIMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  mode: ModeId;
  ts: number;
  provider?: string;
  sources?: Source[];
  panel?: PanelShot[];
  attachments?: Attachment[];
  /** Kartu hasil aksi studio (gambar, slide, website) yang tampil di chat. */
  toolResults?: ChatToolResult[];
  media?: { type: 'image' | 'video' | 'audio'; url: string };
  error?: string;
}

export interface Conversation {
  id: string;
  title: string;
  mode: ModeId;
  createdAt: number;
  updatedAt: number;
  messages: UIMessage[];
}

export interface ChatRequest {
  messages: { role: 'user' | 'assistant' | 'system'; content: string }[];
  mode: ModeId;
  settings: Settings;
  attachments?: Attachment[];
  useSearch?: boolean;
  /** Blok memori agen (MEMORY.md + topik) dari perangkat pengguna; disisipkan ke prompt sistem. */
  memory?: string;
  /** Loop agen: minta jawaban ramping (penalaran ditekan) supaya tidak kehabisan anggaran jawaban. */
  lean?: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  plan: 'free',
  proPaymentUrl: '',
  proLicense: '',
  proExpiresAt: '',
  humanMode: true,
  provider: 'auto',
  referrer: 'super-ai-app',
  temperature: 0.7,
  maxTokens: 4000,
  ollamaBase: 'http://127.0.0.1:11434',
  ollamaModel: '',
  localBase: 'http://127.0.0.1:1234/v1',
  localModel: '',
  ovhModel: 'DeepSeek-V4.1-Flash-1017',
  llm7Model: 'gpt-oss:20b',
  kiloModel: DEFAULT_KILO_MODEL,
  openrouterKey: '',
  openrouterModel: 'nvidia/nemotron-3-ultra-550b-a55b:free',
  geminiKey: '',
  geminiModel: 'gemini-2.5-flash',
  groqKey: '',
  groqModel: 'llama-3.3-70b-versatile',
  customBase: '',
  customKey: '',
  customModel: '',
  anthropicKey: '',
  anthropicModel: 'claude-sonnet-5-5',
  pixazoApiKey: '',
  netlifyToken: '',
  offlineMode: false,
  models: {},
};
