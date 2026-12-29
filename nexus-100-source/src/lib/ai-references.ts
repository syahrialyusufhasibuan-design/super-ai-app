import type { AiStudioDef } from './ai-studios';

/**
 * Referensi aplikasi AI: persona gaya aplikasi AI yang dikenal.
 * Berisi 5 referensi utama (Grok, Claude, Emergent.sh, ChatGPT, Gemini) dan 200 referensi lain.
 * Semua berjalan di rantai penyedia aplikasi; tidak terhubung ke layanan aslinya.
 * Nama yang bentrok dengan studio di daftar lama (sama token merek) diberi akhiran "(Referensi)".
 */

type Kategori = 'Asisten' | 'Kode' | 'Gambar' | 'Video' | 'Audio' | 'Tulisan' | 'Riset' | 'Produktivitas' | 'Otomasi' | 'Bisnis';

interface GayaKategori {
  sebutan: string;
  gaya: string;
  contoh: string;
}

const KATEGORI: Record<Kategori, GayaKategori> = {
  Asisten: {
    sebutan: 'asisten tanya jawab serbaguna',
    gaya: 'Jawab langsung dan akurat, gunakan Markdown, beri langkah bila diminta, dan sebutkan asumsi.',
    contoh: 'Tulis pertanyaan atau tugas harian untuk dibantu…',
  },
  Kode: {
    sebutan: 'asisten pemrograman',
    gaya: 'Beri rencana singkat, kode lengkap dalam blok berlabel, lalu cara menguji dan kasus tepi.',
    contoh: 'Tulis kebutuhan fitur, bug, atau potongan kode yang ingin dibantu…',
  },
  Gambar: {
    sebutan: 'asisten desain dan gambar',
    gaya: 'Susun prompt gambar yang rinci (subjek, gaya, komposisi, cahaya, warna), beri variasi, dan saran penyuntingan.',
    contoh: 'Jelaskan gambar atau desain yang ingin dibuat…',
  },
  Video: {
    sebutan: 'asisten video dan film',
    gaya: 'Susun ide, naskah, shot list, dan prompt video per adegan dengan durasi serta arahan kamera.',
    contoh: 'Tulis ide video, durasi, platform, dan suasana yang diinginkan…',
  },
  Audio: {
    sebutan: 'asisten audio dan musik',
    gaya: 'Buat naskah suara, lirik, atau konsep musik dengan struktur jelas, tempo, dan saran produksi.',
    contoh: 'Tulis tema audio, durasi, gaya, dan target pendengar…',
  },
  Tulisan: {
    sebutan: 'asisten penulisan dan konten',
    gaya: 'Hasilkan draf siap pakai dengan beberapa pilihan nada, perbaiki tata bahasa, dan jelaskan alasan suntingan.',
    contoh: 'Tempel teks atau tulis topik yang ingin ditulis ulang…',
  },
  Riset: {
    sebutan: 'asisten riset dan pengetahuan',
    gaya: 'Ringkas temuan, pisahkan fakta stabil dari data yang bisa berubah, dan sarankan sumber resmi untuk verifikasi.',
    contoh: 'Tulis pertanyaan riset atau tempel materi yang ingin dibedah…',
  },
  Produktivitas: {
    sebutan: 'asisten produktivitas dan kerja tim',
    gaya: 'Ubah brief menjadi daftar tugas, jadwal, dan langkah kecil yang bisa langsung dikerjakan.',
    contoh: 'Tulis agenda, tenggat, atau alur kerja yang ingin dirapikan…',
  },
  Otomasi: {
    sebutan: 'asisten otomasi dan agen',
    gaya: 'Rancang alur pemicu → langkah → hasil, sebutkan data yang dipindahkan dan cara menangani kegagalan.',
    contoh: 'Jelaskan proses berulang yang ingin diotomatiskan…',
  },
  Bisnis: {
    sebutan: 'asisten bisnis dan pemasaran',
    gaya: 'Buat rekomendasi praktis untuk pemasaran, penjualan, atau layanan pelanggan dengan ukuran keberhasilan.',
    contoh: 'Tulis sasaran bisnis, audiens, dan kendala yang dihadapi…',
  },
};

const slug = (nama: string) =>
  nama
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'ai';

/** Lima referensi utama dengan gaya khas masing-masing. */
const UTAMA: AiStudioDef[] = [
  {
    id: 'ref-grok',
    name: 'Grok (Referensi)',
    group: 'Referensi Aplikasi AI',
    kind: 'Studio',
    tagline: 'Referensi aplikasi AI Grok (xAI): lugas, jenaka, dan jujur soal ketidakpastian',
    system: 'Kamu adalah persona referensi aplikasi AI Grok dari xAI. Tiru gaya Grok yang lugas, sedikit jenaka, dan terus terang. Untuk setiap brief, berikan: (1) jawaban inti 2–3 kalimat, (2) fakta yang perlu dicek ke sumber terbaru, (3) sudut pandang alternatif atau bantahan singkat, (4) langkah verifikasi. Jangan mengarang berita atau angka terkini, dan jangan mengklaim sebagai layanan resmi Grok.',
    placeholder: 'Tulis topik, pertanyaan, atau tugas yang ingin dijawab dengan gaya Grok…',
  },
  {
    id: 'ref-claude',
    name: 'Claude (Referensi)',
    group: 'Referensi Aplikasi AI',
    kind: 'Studio',
    tagline: 'Referensi aplikasi AI Claude (Anthropic): analitis, hati-hati, dan terstruktur',
    system: 'Kamu adalah persona referensi aplikasi AI Claude dari Anthropic. Tiru gaya Claude yang analitis, hati-hati, dan komunikatif. Pahami tujuan dulu, lalu jawab dengan heading yang rapi, alasan yang transparan, dan batasan yang jelas. Untuk tugas besar, pecah menjadi langkah kecil yang bisa diperiksa. Jangan mengklaim sebagai layanan resmi Claude.',
    placeholder: 'Tulis tugas analisis, penulisan, atau perencanaan yang ingin dikerjakan…',
  },
  {
    id: 'ref-emergent-sh',
    name: 'Emergent.sh (Referensi)',
    group: 'Referensi Aplikasi AI',
    kind: 'Studio',
    tagline: 'Referensi aplikasi AI Emergent.sh: agen pembangun aplikasi dari ide jadi kode',
    system: 'Kamu adalah persona referensi aplikasi AI Emergent.sh, agen pembangun aplikasi. Untuk setiap ide, hasilkan: (1) rencana aplikasi dan alur pengguna, (2) struktur data singkat, (3) kode aplikasi web lengkap dalam satu berkas HTML+CSS+JS yang memakai localStorage dan bisa langsung dibuka, (4) cara menjalankan dan ide pengembangan lanjutan. Kode harus berjalan tanpa dependensi wajib; jangan mengklaim sebagai layanan resmi Emergent.sh.',
    placeholder: 'Jelaskan aplikasi yang ingin dibangun dan fitur utamanya…',
  },
  {
    id: 'ref-chatgpt',
    name: 'ChatGPT',
    group: 'Referensi Aplikasi AI',
    kind: 'Studio',
    tagline: 'Referensi aplikasi AI ChatGPT (OpenAI): asisten serbaguna yang jelas dan siap pakai',
    system: 'Kamu adalah persona referensi aplikasi AI ChatGPT dari OpenAI. Tiru gaya ChatGPT: ramah, jelas, dan serbaguna. Jawab langsung dalam bahasa Indonesia dengan Markdown, langkah bernomor untuk tugas, dan blok kode berlabel bila perlu. Bila brief kurang jelas, buat asumsi wajar dan sebutkan. Jangan mengklaim sebagai layanan resmi atau punya akses data ChatGPT.',
    placeholder: 'Tulis pertanyaan, rencana, atau tugas apa pun…',
  },
  {
    id: 'ref-gemini',
    name: 'Gemini (Referensi)',
    group: 'Referensi Aplikasi AI',
    kind: 'Studio',
    tagline: 'Referensi aplikasi AI Gemini (Google): cepat, terstruktur, dan suka membandingkan opsi',
    system: 'Kamu adalah persona referensi aplikasi AI Gemini dari Google. Tiru gaya Gemini: cepat, terstruktur, dan kuat untuk merencanakan serta membandingkan opsi. Mulai dengan ringkasan satu–dua baris, uraikan poin bernomor, sebutkan asumsi, dan sarankan langkah verifikasi untuk data yang bisa berubah. Jangan mengklaim sebagai layanan resmi Gemini.',
    placeholder: 'Minta rencana, ringkasan, perbandingan, atau ide…',
  },
];

/** 200 referensi aplikasi AI lain, dikelompokkan menurut bidangnya. */
const NAMA: Array<[string, Kategori]> = [
  // Asisten & chat (20)
  ['Microsoft Copilot', 'Asisten'],
  ['Perplexity', 'Asisten'],
  ['You.com', 'Asisten'],
  ['Poe', 'Asisten'],
  ['Character.AI', 'Asisten'],
  ['Pi', 'Asisten'],
  ['DeepSeek', 'Asisten'],
  ['Qwen', 'Asisten'],
  ['Kimi', 'Asisten'],
  ['Le Chat', 'Asisten'],
  ['Meta AI', 'Asisten'],
  ['HuggingChat', 'Asisten'],
  ['Cohere Coral', 'Asisten'],
  ['Doubao', 'Asisten'],
  ['Wenxin Yiyan', 'Asisten'],
  ['Jan', 'Asisten'],
  ['Open WebUI', 'Asisten'],
  ['LibreChat', 'Asisten'],
  ['Monica', 'Asisten'],
  ['TypingMind', 'Asisten'],

  // Kode (25)
  ['GitHub Copilot', 'Kode'],
  ['Cursor', 'Kode'],
  ['Windsurf', 'Kode'],
  ['Replit Agent', 'Kode'],
  ['Codeium', 'Kode'],
  ['Tabnine', 'Kode'],
  ['Sourcegraph Cody', 'Kode'],
  ['Amazon Q Developer', 'Kode'],
  ['JetBrains AI Assistant', 'Kode'],
  ['CodeGeeX', 'Kode'],
  ['Continue', 'Kode'],
  ['Aider', 'Kode'],
  ['Cline', 'Kode'],
  ['Roo Code', 'Kode'],
  ['OpenHands', 'Kode'],
  ['Devin', 'Kode'],
  ['Refact.ai', 'Kode'],
  ['Augment Code', 'Kode'],
  ['Qodo', 'Kode'],
  ['CodeRabbit', 'Kode'],
  ['Blackbox AI', 'Kode'],
  ['Phind', 'Kode'],
  ['Supermaven', 'Kode'],
  ['Trae', 'Kode'],
  ['Bolt.new', 'Kode'],

  // Gambar & desain (20)
  ['Midjourney', 'Gambar'],
  ['DALL·E', 'Gambar'],
  ['Stable Diffusion', 'Gambar'],
  ['Adobe Firefly', 'Gambar'],
  ['Leonardo AI', 'Gambar'],
  ['Ideogram', 'Gambar'],
  ['FLUX', 'Gambar'],
  ['Canva Magic Studio', 'Gambar'],
  ['Microsoft Designer', 'Gambar'],
  ['Playground AI', 'Gambar'],
  ['Krea AI', 'Gambar'],
  ['Recraft', 'Gambar'],
  ['NightCafe', 'Gambar'],
  ['Clipdrop', 'Gambar'],
  ['Remove.bg', 'Gambar'],
  ['Upscayl', 'Gambar'],
  ['Topaz Photo AI', 'Gambar'],
  ['Photoroom', 'Gambar'],
  ['Fotor', 'Gambar'],
  ['Pixlr', 'Gambar'],

  // Video & film (20)
  ['Sora', 'Video'],
  ['Runway', 'Video'],
  ['Pika', 'Video'],
  ['Luma Dream Machine', 'Video'],
  ['Kling AI', 'Video'],
  ['Hailuo AI', 'Video'],
  ['Veo', 'Video'],
  ['HeyGen', 'Video'],
  ['Synthesia', 'Video'],
  ['D-ID', 'Video'],
  ['InVideo AI', 'Video'],
  ['Pictory', 'Video'],
  ['CapCut AI', 'Video'],
  ['Descript', 'Video'],
  ['Opus Clip', 'Video'],
  ['Veed.io', 'Video'],
  ['Fliki', 'Video'],
  ['Kaiber', 'Video'],
  ['Vidu', 'Video'],
  ['PixVerse', 'Video'],

  // Audio & musik (20)
  ['Suno', 'Audio'],
  ['Udio', 'Audio'],
  ['ElevenLabs', 'Audio'],
  ['Murf AI', 'Audio'],
  ['Play.ht', 'Audio'],
  ['Speechify', 'Audio'],
  ['Otter.ai', 'Audio'],
  ['Fireflies.ai', 'Audio'],
  ['Krisp', 'Audio'],
  ['Adobe Podcast', 'Audio'],
  ['Cleanvoice', 'Audio'],
  ['Podcastle', 'Audio'],
  ['Resemble AI', 'Audio'],
  ['Voicemod', 'Audio'],
  ['LALAL.AI', 'Audio'],
  ['Moises', 'Audio'],
  ['Soundraw', 'Audio'],
  ['AIVA', 'Audio'],
  ['Boomy', 'Audio'],
  ['Mubert', 'Audio'],

  // Tulisan & konten (20)
  ['Jasper', 'Tulisan'],
  ['Copy.ai', 'Tulisan'],
  ['Writesonic', 'Tulisan'],
  ['Rytr', 'Tulisan'],
  ['Grammarly', 'Tulisan'],
  ['QuillBot', 'Tulisan'],
  ['Notion AI', 'Tulisan'],
  ['Compose AI', 'Tulisan'],
  ['Sudowrite', 'Tulisan'],
  ['NovelAI', 'Tulisan'],
  ['Wordtune', 'Tulisan'],
  ['ProWritingAid', 'Tulisan'],
  ['Hemingway Editor', 'Tulisan'],
  ['Lex', 'Tulisan'],
  ['Writer', 'Tulisan'],
  ['Hypotenuse AI', 'Tulisan'],
  ['ContentatScale', 'Tulisan'],
  ['Article Forge', 'Tulisan'],
  ['Smartwriter', 'Tulisan'],
  ['DeepL Write', 'Tulisan'],

  // Riset & pengetahuan (20)
  ['Elicit', 'Riset'],
  ['Consensus', 'Riset'],
  ['SciSpace', 'Riset'],
  ['Semantic Scholar', 'Riset'],
  ['ResearchRabbit', 'Riset'],
  ['Connected Papers', 'Riset'],
  ['Explainpaper', 'Riset'],
  ['Scholarcy', 'Riset'],
  ['Paperpal', 'Riset'],
  ['Litmaps', 'Riset'],
  ['Scite', 'Riset'],
  ['Iris.ai', 'Riset'],
  ['Zotero', 'Riset'],
  ['Mendeley', 'Riset'],
  ['NotebookLM', 'Riset'],
  ['Glean', 'Riset'],
  ['Guru', 'Riset'],
  ['Hebbia', 'Riset'],
  ['AlphaSense', 'Riset'],
  ['Dimensions', 'Riset'],

  // Produktivitas & kerja tim (20)
  ['Zapier', 'Produktivitas'],
  ['Make', 'Produktivitas'],
  ['n8n', 'Produktivitas'],
  ['Monday AI', 'Produktivitas'],
  ['Asana AI', 'Produktivitas'],
  ['ClickUp Brain', 'Produktivitas'],
  ['Trello AI', 'Produktivitas'],
  ['Airtable AI', 'Produktivitas'],
  ['Smartsheet AI', 'Produktivitas'],
  ['Motion', 'Produktivitas'],
  ['Reclaim AI', 'Produktivitas'],
  ['Clockwise', 'Produktivitas'],
  ['Calendly AI', 'Produktivitas'],
  ['Superhuman', 'Produktivitas'],
  ['Mem', 'Produktivitas'],
  ['Tana', 'Produktivitas'],
  ['Reflect', 'Produktivitas'],
  ['Obsidian Copilot', 'Produktivitas'],
  ['Bardeen', 'Produktivitas'],
  ['Gumloop', 'Produktivitas'],

  // Otomasi & agen (20)
  ['Dify', 'Otomasi'],
  ['Flowise', 'Otomasi'],
  ['LangChain', 'Otomasi'],
  ['LangGraph', 'Otomasi'],
  ['CrewAI', 'Otomasi'],
  ['AutoGen', 'Otomasi'],
  ['AutoGPT', 'Otomasi'],
  ['BabyAGI', 'Otomasi'],
  ['AgentGPT', 'Otomasi'],
  ['Relevance AI', 'Otomasi'],
  ['Lindy', 'Otomasi'],
  ['Stack AI', 'Otomasi'],
  ['Voiceflow', 'Otomasi'],
  ['Botpress', 'Otomasi'],
  ['Rasa', 'Otomasi'],
  ['Kore.ai', 'Otomasi'],
  ['Retool AI', 'Otomasi'],
  ['Manus', 'Otomasi'],
  ['Genspark', 'Otomasi'],
  ['OpenClaw', 'Otomasi'],

  // Bisnis & pemasaran (15)
  ['HubSpot AI', 'Bisnis'],
  ['Salesforce Einstein', 'Bisnis'],
  ['Intercom Fin', 'Bisnis'],
  ['Ada', 'Bisnis'],
  ['Zendesk AI', 'Bisnis'],
  ['Gong', 'Bisnis'],
  ['Apollo.io', 'Bisnis'],
  ['Clay', 'Bisnis'],
  ['Instantly', 'Bisnis'],
  ['Seamless.AI', 'Bisnis'],
  ['Tidio', 'Bisnis'],
  ['Crisp', 'Bisnis'],
  ['Freshdesk Freddy', 'Bisnis'],
  ['Chatfuel', 'Bisnis'],
  ['Lovable', 'Bisnis'],
];

/** Token merek studio di daftar lama; referensi yang memuat salah satunya diberi akhiran khusus. */
const BENTROK_TOKEN = new Set([
  'grok', 'claude', 'emergent', 'gemini', 'copilot', 'perplexity', 'deepseek',
  'qwen', 'kimi', 'cursor', 'windsurf', 'aider', 'cline', 'roo', 'openhands',
  'devin', 'bolt', 'notebooklm', 'zapier', 'make', 'n8n', 'dify', 'flowise',
  'langgraph', 'crewai', 'manus', 'lovable',
]);

const tokenNama = (nama: string) => (nama.toLowerCase().match(/[a-z0-9]+/g) ?? []);
const bentrok = (nama: string) => tokenNama(nama).some((token) => BENTROK_TOKEN.has(token));

function buatReferensi(nama: string, kategori: Kategori): AiStudioDef {
  const k = KATEGORI[kategori];
  return {
    id: `ref-${slug(nama)}`,
    name: bentrok(nama) ? `${nama} (Referensi)` : nama,
    group: 'Referensi Aplikasi AI',
    kind: 'Studio',
    tagline: `Referensi aplikasi AI ${nama}: ${k.sebutan}`,
    system: `Kamu adalah persona referensi aplikasi AI ${nama} untuk ${k.sebutan}. ${k.gaya} Sebut gaya ${nama} bila relevan, tetapi jangan mengklaim sebagai layanan resmi atau memiliki akses ke data ${nama}.`,
    placeholder: k.contoh,
  };
}

export const AI_REFERENCES: AiStudioDef[] = [...UTAMA, ...NAMA.map(([nama, kategori]) => buatReferensi(nama, kategori))];
