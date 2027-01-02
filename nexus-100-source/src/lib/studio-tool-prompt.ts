/** Protokol alat studio untuk chat.
 * Model memanggil aksi studio dengan menulis satu baris `@@tool <nama> arg="nilai"`.
 * Parser dan prompt ini murni (tanpa dependensi browser) agar bisa dipakai server dan klien.
 */

export type StudioToolName = 'gambar' | 'slide' | 'website';

export interface ToolCall {
  tool: StudioToolName;
  args: Record<string, string>;
  raw: string;
}

const ALIASES: Record<string, StudioToolName> = {
  gambar: 'gambar',
  image: 'gambar',
  img: 'gambar',
  foto: 'gambar',
  picture: 'gambar',
  slide: 'slide',
  slides: 'slide',
  presentasi: 'slide',
  presentation: 'slide',
  ppt: 'slide',
  website: 'website',
  web: 'website',
  situs: 'website',
  aplikasi: 'website',
  app: 'website',
};

const TOOL_LINE_RE = /^\s*@@\s*tool\b\s*(.*)$/i;
const NAME_KEYS = new Set(['tool', 'nama', 'action', 'name']);

/** Instruksi yang disisipkan ke prompt sistem agar model tahu cara memanggil alat studio. */
export const STUDIO_TOOL_PROMPT = [
  'Kamu bisa memanggil alat studio dari chat. Cara memanggil: tulis SATU baris di jawabanmu dengan format:',
  '@@tool gambar prompt="deskripsi gambar yang diinginkan" rasio="16:9"',
  '@@tool slide brief="topik presentasi yang diminta"',
  '@@tool website brief="deskripsi website atau aplikasi yang diminta"',
  'Nama alat yang tersedia: gambar, slide, website. Aturan:',
  '- Panggil alat hanya jika pengguna meminta gambar, presentasi/slide, atau website/aplikasi. Untuk permintaan biasa, jawab seperti biasa tanpa baris alat.',
  '- Tulis satu kalimat pengantar singkat sebelum baris alat, lalu baris alat di baris sendiri.',
  '- Jangan menulis HTML, outline slide, JSON, atau URL gambar sendiri; alat yang membuat hasilnya dan menampilkannya di chat.',
  '- Satu jawaban boleh memuat lebih dari satu baris alat bila pengguna meminta beberapa hasil.',
  '- Nilai argumen wajib diapit tanda kutip ganda, huruf kecil untuk nama argumen.',
].join('\n');

function parseArgs(rest: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /([a-zA-Z_][\w-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|(\S+))/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(rest))) {
    const key = m[1].toLowerCase();
    out[key] = (m[2] ?? m[3] ?? m[4] ?? '').trim();
  }
  return out;
}

function parseToolLine(content: string): ToolCall | null {
  const raw = content.trim();
  if (!raw) return null;
  if (raw.startsWith('{')) {
    try {
      const obj = JSON.parse(raw) as Record<string, unknown>;
      const name = String(obj.tool ?? obj.nama ?? obj.action ?? obj.name ?? '').trim().toLowerCase();
      const tool = ALIASES[name];
      if (!tool) return null;
      const args: Record<string, string> = {};
      for (const [k, v] of Object.entries(obj)) {
        if (NAME_KEYS.has(k.toLowerCase())) continue;
        if (typeof v === 'string' || typeof v === 'number') args[k.toLowerCase()] = String(v).trim();
      }
      return { tool, args, raw: `@@tool ${raw}` };
    } catch {
      return null;
    }
  }
  const m = /^([A-Za-z]+)\b([\s\S]*)$/.exec(raw);
  if (!m) return null;
  const tool = ALIASES[m[1].toLowerCase()];
  if (!tool) return null;
  return { tool, args: parseArgs(m[2] || ''), raw: `@@tool ${raw}` };
}

/** Ambil semua panggilan alat dari teks jawaban dan bersihkan barisnya dari teks yang ditampilkan. */
export function parseToolCalls(text: string): { calls: ToolCall[]; clean: string } {
  const lines = String(text || '').split(/\r?\n/);
  const calls: ToolCall[] = [];
  const kept: string[] = [];
  for (const line of lines) {
    const m = TOOL_LINE_RE.exec(line);
    if (m) {
      const call = parseToolLine(m[1]);
      if (call) {
        calls.push(call);
        continue;
      }
    }
    kept.push(line);
  }
  const clean = kept.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return { calls, clean };
}

/** Buang baris alat dari teks yang sedang dialirkan, termasuk baris alat yang belum selesai. */
export function stripToolCalls(text: string): string {
  const lines = String(text || '').split(/\r?\n/);
  const kept = lines.filter((line) => !TOOL_LINE_RE.test(line));
  return kept.join('\n').replace(/\n{3,}/g, '\n\n');
}
