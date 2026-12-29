/** Parse hasil markdown dari beberapa studio agar bisa diuji dan dipakai ulang. */

export interface KlipScene {
  time: string;
  visual: string;
  textOnScreen: string;
  voice: string;
}

export interface KlipParts {
  hook: string;
  voice: string;
  scenes: KlipScene[];
  caption: string;
  cta: string;
  hashtags: string[];
}

export const EMPTY_KLIP: KlipParts = { hook: '', voice: '', scenes: [], caption: '', cta: '', hashtags: [] };

const FIELD_HEADING = /^(?:#\s*)?(Hook|Voice|Caption|CTA|Call to action|Hashtags?)\s*(?::\s*|\s*$)(.*)$/i;
const SCENE_HEADING = /^(?:#\s*)?(\d{1,2}(?::\d{2})?)\s*[→\-]\s*(.*)$/;

/** Uraikan balasan markdown Klipper; nilai boleh ditulis sebaris atau di baris berikutnya. */
export function parseKlip(text: string): KlipParts {
  const parts: KlipParts = { ...EMPTY_KLIP, scenes: [], hashtags: [] };
  let field: 'hook' | 'voice' | 'caption' | 'cta' | 'hashtags' | 'scene' | '' = '';

  const append = (key: 'hook' | 'voice' | 'caption' | 'cta', value: string) => {
    if (value) parts[key] = parts[key] ? `${parts[key]}\n${value}` : value;
  };

  for (const line of text.split('\n')) {
    const t = line.trim().replace(/^\*\*(.+?)\*\:?$/, '$1').trim();
    if (!t || t.startsWith('```')) continue;

    const scene = SCENE_HEADING.exec(t);
    if (scene) {
      parts.scenes.push({ time: scene[1], visual: scene[2].trim(), textOnScreen: '', voice: '' });
      field = 'scene';
      continue;
    }

    const heading = FIELD_HEADING.exec(t);
    if (heading) {
      const key = heading[1].toLowerCase();
      const value = heading[2].trim();
      if (key.startsWith('hashtag')) {
        if (value) parts.hashtags.push(...value.split(/\s+/).filter(Boolean));
        field = 'hashtags';
      } else {
        field = key === 'call to action' ? 'cta' : (key as 'hook' | 'voice' | 'caption' | 'cta');
        append(field, value);
      }
      continue;
    }

    if (field === 'hashtags') {
      parts.hashtags.push(...t.split(/\s+/).filter(Boolean));
    } else if (field === 'scene') {
      const current = parts.scenes[parts.scenes.length - 1];
      const clean = t.replace(/^(?:\d+[.)]|[-•])\s*/, '');
      if (!clean) continue;
      if (!current.visual) current.visual = clean;
      else if (!current.textOnScreen) current.textOnScreen = clean;
      else current.visual = `${current.visual} — ${clean}`;
    } else if (field) {
      append(field, t);
    }
  }
  return parts;
}

export interface EditSegment {
  time: string;
  visual: string;
  textOnScreen: string;
  audio: string;
  transition: string;
}

export interface EditPlan {
  goal: string;
  segments: EditSegment[];
  audio: string;
  export: string;
}

export const EMPTY_PLAN: EditPlan = { goal: '', segments: [], audio: '', export: '' };

const SCENE_LINE = /^(?:#\s*)?(\d+[:.]\d+)\s*[→\-]\s*(.*)$/;
const PLAN_HEADING = /^(?:#\s*)?(Format ekspor|Format keluaran|Tujuan|Goal|Adegan|Audio|Narasi|Musik|Suara|Ekspor|Keluaran)\s*(?::\s*|\s*$)(.*)$/i;

/** Uraikan rencana edit; baris setelah judul adegan menjadi teks on-screen lalu narasi. */
export function parseEdit(text: string): EditPlan {
  const plan: EditPlan = { ...EMPTY_PLAN, segments: [] };
  let section: 'goal' | 'audio' | 'export' | 'scene' | '' = '';

  const append = (key: 'goal' | 'audio' | 'export', value: string) => {
    if (value) plan[key] = plan[key] ? `${plan[key]}\n${value}` : value;
  };

  for (const line of text.split('\n')) {
    const t = line.trim();
    if (!t || t.startsWith('```')) continue;

    const scene = SCENE_LINE.exec(t);
    if (scene) {
      plan.segments.push({ time: scene[1], visual: scene[2].trim(), textOnScreen: '', audio: '', transition: 'potong' });
      section = 'scene';
      continue;
    }

    const heading = PLAN_HEADING.exec(t);
    if (heading) {
      const key = heading[1].toLowerCase();
      if (key === 'adegan') {
        section = '';
        continue;
      }
      section = key === 'tujuan' || key === 'goal' ? 'goal' : /^(audio|narasi|musik|suara)$/.test(key) ? 'audio' : 'export';
      append(section, heading[2].trim());
      continue;
    }

    if (section === 'scene') {
      const seg = plan.segments[plan.segments.length - 1];
      const clean = t.replace(/^[-•]\s*/, '');
      if (!seg || !clean) continue;
      if (!seg.textOnScreen) seg.textOnScreen = clean;
      else seg.audio = seg.audio ? `${seg.audio}\n${clean}` : clean;
    } else if (section) {
      append(section, t);
    }
  }
  return plan;
}

import type { SeedVariant } from '@/lib/types';

type Variant = SeedVariant;

const VARIANT_FIELD = /^(?:#\s*)?(Headline|Subheadline|Body|CTA|Platform|Hashtags?)\s*:\s*(.*)$/i;

/** Uraikan satu atau beberapa variasi copy dari teks markdown (# Headline: …). */
export function parseVariants(text: string): Variant[] {
  if (!text.trim()) return [];
  const out: Variant[] = [];
  for (const block of text.split(/\n(?=#?\s*Headline\s*:)/i)) {
    const v: Variant = {};
    const body: string[] = [];
    let inBody = false;
    for (const line of block.split('\n')) {
      const t = line.trim();
      if (!t || t.startsWith('```')) continue;
      const m = VARIANT_FIELD.exec(t);
      if (!m) {
        if (inBody) body.push(t);
        continue;
      }
      const key = m[1].toLowerCase();
      const value = m[2].trim();
      inBody = key === 'body';
      if (key === 'headline') v.headline = value;
      else if (key === 'subheadline') v.subheadline = value;
      else if (key === 'cta') v.cta = value;
      else if (key === 'platform') v.platform = value;
      else if (key.startsWith('hashtag')) v.hashtags = value.split(/\s+/).filter(Boolean);
      else if (value) body.push(value);
    }
    if (body.length) v.body = body.join('\n');
    if (v.headline || v.body || v.cta) out.push(v);
  }
  if (!out.length) {
    const clean = text.trim();
    out.push({ body: clean, headline: clean.split('\n')[0].slice(0, 80) });
  }
  return out;
}
