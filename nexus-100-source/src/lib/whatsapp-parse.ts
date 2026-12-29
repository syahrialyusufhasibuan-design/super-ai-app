export interface MessageTemplate {
  name: string;
  greeting: string;
  body: string;
  cta: string;
  quickReplies: string[];
  closing: string;
}

const EMPTY_TEMPLATE: MessageTemplate = { name: '', greeting: '', body: '', cta: '', quickReplies: [], closing: '' };

const WA_HEADING =
  /^(?:#+\s*)?(Nama template|Judul template|Template(?:\s+[^:]+)?|Sapaan|Greeting|Salam|Isi|Body|CTA|Action|Panggilan|Quick[ -]?reply|Balasan cepat|Opsi balas|Penutup|Closing|Salam penutup)\s*(?::\s*|\s*$)(.*)$/i;
const TEMPLATE_START = /\n(?=#{1,3}\s*Template\b|Template\s+\d+\s*[:.])/i;

const joinLine = (a: string, b: string) => (a ? `${a}\n${b}` : b);

const splitQuick = (value: string) =>
  value
    .replace(/^\s*\[|\]\s*$/g, '')
    .split(/[,;•\n]/)
    .map((x) => x.trim().replace(/^\d+[.)]\s*/, '').replace(/^["']|["']$/g, '').trim())
    .filter(Boolean);

/** Uraikan template WhatsApp per blok `# Template N`; nilai boleh sebaris atau di baris berikutnya. */
export function parseTemplates(text: string): MessageTemplate[] {
  if (!text.trim()) return [];
  const templates: MessageTemplate[] = [];

  for (const chunk of text.split(TEMPLATE_START)) {
    const t: MessageTemplate = { ...EMPTY_TEMPLATE, quickReplies: [] };
    let section: keyof MessageTemplate | '' = '';

    for (const line of chunk.split('\n')) {
      const raw = line.trim();
      if (!raw || raw.startsWith('```')) continue;

      const m = WA_HEADING.exec(raw);
      if (m) {
        const key = m[1].trim().toLowerCase().replace(/\s+/g, ' ');
        const value = m[2].trim();
        if (key.startsWith('template') || key.startsWith('nama template') || key.startsWith('judul template')) {
          if (value) t.name = value;
          else if (key.startsWith('template') && !/^template\s+\d+$/.test(key)) t.name = m[1].replace(/^template\s+/i, '').trim();
          section = t.name ? '' : 'name';
        } else if (/^(sapaan|greeting|salam)$/.test(key)) {
          if (value) t.greeting = joinLine(t.greeting, value);
          section = 'greeting';
        } else if (/^(isi|body)$/.test(key)) {
          if (value) t.body = joinLine(t.body, value);
          section = 'body';
        } else if (/^(cta|action|panggilan)$/.test(key)) {
          if (value) t.cta = joinLine(t.cta, value);
          section = 'cta';
        } else if (/^(quick ?-?reply|balasan cepat|opsi balas)$/.test(key)) {
          if (value) t.quickReplies.push(...splitQuick(value));
          section = 'quickReplies';
        } else if (/^(penutup|closing|salam penutup)$/.test(key)) {
          if (value) t.closing = joinLine(t.closing, value);
          section = 'closing';
        }
        continue;
      }

      if (/^#+\s/.test(raw)) {
        section = '';
        continue;
      }
      if (!section) continue;
      if (section === 'quickReplies') t.quickReplies.push(...splitQuick(raw));
      else if (section === 'name') {
        if (!t.name) t.name = raw;
      } else {
        t[section] = joinLine(t[section], raw);
      }
    }

    if (t.name || t.greeting || t.body || t.cta || t.closing) templates.push(t);
  }

  if (!templates.length) templates.push({ ...EMPTY_TEMPLATE, quickReplies: [], name: 'Standar', body: text.trim() });
  return templates;
}
