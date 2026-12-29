import { realizeSong, type Note, type SongSpec, type Track } from './music';

const DIVISIONS = 480;
const TRACKS: { id: Track; name: string }[] = [
  { id: 'bass', name: 'Bass' },
  { id: 'pad', name: 'Pad' },
  { id: 'lead', name: 'Melodi' },
  { id: 'drum', name: 'Drum' },
];
const NATURAL_FIFTHS: Record<string, number> = { f: -1, c: 0, g: 1, d: 2, a: 3, e: 4, b: 5 };
const MODE_SHIFT: Record<SongSpec['scale'], number> = { major: 0, minor: -3, dorian: -2, mixolydian: -1 };
const SHARP_STEP = ['C', 'C', 'D', 'D', 'E', 'F', 'F', 'G', 'G', 'A', 'A', 'B'];
const SHARP_ALTER = [0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0];
const DRUM_DISPLAY: Record<string, { step: string; octave: number }> = {
  kick: { step: 'F', octave: 4 },
  snare: { step: 'C', octave: 5 },
  hat: { step: 'G', octave: 5 },
};

const xml = (value: unknown) => String(value ?? '')
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

function fifths(spec: SongSpec): number {
  const match = /^([a-gA-G])([#b]?)$/.exec(spec.key.trim());
  if (!match) return 0;
  return Math.max(-7, Math.min(7, NATURAL_FIFTHS[match[1].toLowerCase()] + (match[2] === '#' ? 7 : match[2] === 'b' ? -7 : 0) + MODE_SHIFT[spec.scale]));
}

interface Fragment {
  start: number;
  end: number;
  note: Note;
  voice: number;
  lyric?: string;
}

function noteXml(fragment: Fragment): string {
  const { note } = fragment;
  const duration = Math.max(1, fragment.end - fragment.start);
  let body = '';
  if (note.track === 'drum') {
    const display = DRUM_DISPLAY[note.drum || 'kick'];
    body = `<unpitched><display-step>${display.step}</display-step><display-octave>${display.octave}</display-octave></unpitched>`;
  } else {
    const midi = ((Math.round(note.midi) % 12) + 12) % 12;
    const octave = Math.max(0, Math.min(9, Math.floor(Math.round(note.midi) / 12) - 1));
    body = `<pitch><step>${SHARP_STEP[midi]}</step>${SHARP_ALTER[midi] ? `<alter>${SHARP_ALTER[midi]}</alter>` : ''}<octave>${octave}</octave></pitch>`;
  }
  body += `<duration>${duration}</duration><voice>${fragment.voice}</voice>`;
  if (fragment.lyric) body += `<lyric number="1"><syllabic>single</syllabic><text>${xml(fragment.lyric)}</text></lyric>`;
  return `<note>${body}</note>`;
}

export function songToMusicXml(spec: SongSpec): string {
  const realized = realizeSong(spec);
  const ticksPerSecond = (DIVISIONS * spec.bpm) / 60;
  const measureTicks = Math.round(spec.beatsPerBar * DIVISIONS);
  const bars = Math.max(1, spec.sections.reduce((sum, section) => sum + section.bars, 0));
  const sectionAt = new Map<number, { name: string; lyric?: string }>();
  let barCursor = 0;
  for (const section of spec.sections) {
    for (let local = 0; local < section.bars; local++) {
      sectionAt.set(barCursor + local, { name: local === 0 ? section.name : '', lyric: section.lyrics?.[local] });
    }
    barCursor += section.bars;
  }

  const parts = TRACKS.map((track, partIndex) => {
    const measures: string[] = [];
    for (let bar = 0; bar < bars; bar++) {
      const from = bar * measureTicks;
      const to = from + measureTicks;
      const fragments: Fragment[] = [];
      for (const note of realized.notes) {
        if (note.track !== track.id) continue;
        const start = Math.round(note.t * ticksPerSecond);
        const end = Math.round((note.t + Math.max(0.01, note.dur)) * ticksPerSecond);
        if (end <= from || start >= to) continue;
        fragments.push({ start: Math.max(from, start) - from, end: Math.min(to, end) - from, note, voice: 1 });
      }
      fragments.sort((a, b) => a.start - b.start || a.end - b.end);
      const lyricTarget = fragments.find((f) => f.note.track === 'lead');
      if (lyricTarget) lyricTarget.lyric = sectionAt.get(bar)?.lyric;

      let body = '';
      if (bar === 0) {
        body += `<attributes><divisions>${DIVISIONS}</divisions><key><fifths>${fifths(spec)}</fifths><mode>${spec.scale}</mode></key><time><beats>${spec.beatsPerBar}</beats><beat-type>4</beat-type></time><clef><sign>${track.id === 'drum' ? 'percussion' : track.id === 'bass' ? 'F' : 'G'}</sign>${track.id === 'drum' ? '' : '<line>4</line>'}</clef></attributes>`;
        if (partIndex === 0) body += `<direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${spec.bpm}</per-minute></metronome></direction-type><sound tempo="${spec.bpm}"/></direction>`;
      }
      const sectionName = sectionAt.get(bar)?.name;
      if (sectionName) body += `<direction placement="above"><direction-type><words>${xml(sectionName)}</words></direction-type></direction>`;

      const voices: Fragment[][] = [];
      const voiceEnds: number[] = [];
      for (const fragment of fragments) {
        let voice = voiceEnds.findIndex((end) => end <= fragment.start);
        if (voice < 0) {
          voice = voices.length;
          voices.push([]);
          voiceEnds.push(0);
        }
        fragment.voice = voice + 1;
        voices[voice].push(fragment);
        voiceEnds[voice] = Math.max(voiceEnds[voice], fragment.end);
      }
      if (!voices.length) voices.push([]);

      let cursor = 0;
      voices.forEach((voice, voiceIndex) => {
        if (voiceIndex > 0) body += `<backup><duration>${measureTicks}</duration></backup>`;
        cursor = 0;
        for (const fragment of voice) {
          if (fragment.start > cursor) body += `<note><rest/><duration>${fragment.start - cursor}</duration><voice>${voiceIndex + 1}</voice></note>`;
          body += noteXml(fragment);
          cursor = fragment.end;
        }
        if (cursor < measureTicks) body += `<note><rest/><duration>${measureTicks - cursor}</duration><voice>${voiceIndex + 1}</voice></note>`;
      });
      measures.push(`<measure number="${bar + 1}">${body}</measure>`);
    }
    return `<part id="P${partIndex + 1}">${measures.join('')}</part>`;
  }).join('');

  const partList = TRACKS.map((track, i) => `<score-part id="P${i + 1}"><part-name>${track.name}</part-name></score-part>`).join('');
  const brief = spec.brief ? `<miscellaneous><miscellaneous-field name="brief">${xml(spec.brief)}</miscellaneous-field></miscellaneous>` : '';
  return `<?xml version="1.0" encoding="UTF-8"?>\n<score-partwise version="3.1"><work><work-title>${xml(spec.title)}</work-title></work><identification><encoding><software>SuperAI Studio Music Lab</software></encoding>${brief}</identification><part-list>${partList}</part-list>${parts}</score-partwise>`;
}

export function musicXmlBlob(spec: SongSpec): Blob {
  return new Blob([songToMusicXml(spec)], { type: 'application/vnd.recordare.musicxml+xml' });
}
