export interface PortableScene {
  index: number;
  prompt: string;
  narration: string;
  seconds: number;
  url?: string;
}

const csvCell = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`;

const clock = (seconds: number, comma = false) => {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  const milli = ms % 1000;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}${comma ? ',' : '.'}${String(milli).padStart(3, '0')}`;
};

export function storyboardToMarkdown(title: string, ratio: string, scenes: PortableScene[]): string {
  const head = `# ${title}\n\n_Rasio ${ratio} · ${scenes.length} adegan · ${scenes.reduce((n, s) => n + s.seconds, 0)} detik_\n\n`;
  return head + scenes.map((s) => `## Adegan ${s.index}\n\n**Durasi:** ${s.seconds} detik\n\n**Narasi:** ${s.narration || '—'}\n\n**Prompt visual:** ${s.prompt || '—'}\n${s.url ? `\n**Keyframe:** ${s.url}\n` : ''}`).join('\n---\n\n');
}

export function storyboardToSrt(scenes: PortableScene[]): string {
  let at = 0;
  return scenes.map((s, i) => {
    const start = at;
    at += s.seconds;
    return `${i + 1}\n${clock(start, true)} --> ${clock(at, true)}\n${s.narration || ''}\n`;
  }).join('\n');
}

export function storyboardToCsv(scenes: PortableScene[]): string {
  const rows = scenes.map((s) => [s.index, s.seconds, s.narration, s.prompt, s.url ?? ''].map(csvCell).join(','));
  return ['adegan,detik,narasi,prompt_visual,keyframe', ...rows].join('\r\n');
}
