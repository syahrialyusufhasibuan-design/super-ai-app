/**
 * Music Lab — kontrak lagu (JSON dari model) diubah jadi deretan nota nyata.
 *
 * Kontraknya yang tetap, modelnya yang boleh berganti: keluaran model hanya boleh berisi
 * judul, tempo, nada dasar, tangga nada, dan urutan akor per bagian. Semua realisasi
 * (voicing, bass, melodi, drum) dihitung di sini secara deterministik, jadi lagu yang sama
 * selalu terdengar sama dan bisa diperiksa orang lain.
 */

export type ScaleName = 'major' | 'minor' | 'dorian' | 'mixolydian';

export interface MusicChord {
  /** Notasi romawi (I, IV, V7, bVII) atau nama akor (Am, F, G7, Cmaj7). */
  chord: string;
  bars: number;
}

export type Energy = 'tenang' | 'sedang' | 'terang' | 'penuh';

export interface MusicSection {
  name: string;
  bars: number;
  chords: MusicChord[];
  /** Derajat tangganada (0..6) yang dimainkan berulang sebagai melodi. Bila kosong, dipakai pola akor. */
  motif?: number[];
  energy?: Energy;
  /** Satu baris lirik per bar; metadata notasi, bukan suara vokal yang disintesis. */
  lyrics?: string[];
}

export interface SongSpec {
  title: string;
  bpm: number;
  key: string;
  scale: ScaleName;
  beatsPerBar: number;
  sections: MusicSection[];
  drums: boolean;
  style?: string;
  brief?: string;
}

export type Track = 'bass' | 'pad' | 'lead' | 'drum';
export type DrumHit = 'kick' | 'snare' | 'hat';

export interface Note {
  t: number;
  dur: number;
  midi: number;
  vel: number;
  track: Track;
  drum?: DrumHit;
}

export interface RealizedSong {
  notes: Note[];
  duration: number;
  bars: number;
  problems: string[];
}

export const SCALES: Record<ScaleName, number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
};

export const SCALE_LABELS: { id: ScaleName; label: string }[] = [
  { id: 'major', label: 'Mayor — ceria' },
  { id: 'minor', label: 'Minor — sendu' },
  { id: 'dorian', label: 'Dorian — jazzy' },
  { id: 'mixolydian', label: 'Mixolydian — rock/folk' },
];

const LETTERS: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
const ROMAN: Record<string, number> = { i: 0, ii: 1, iii: 2, iv: 3, v: 4, vi: 5, vii: 6 };
const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export function keyToSemitone(raw: string): number | null {
  const m = /^\s*([a-gA-G])([#b]?)\s*$/.exec(raw || '');
  if (!m) return null;
  return (LETTERS[m[1].toLowerCase()] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12) % 12;
}

/** Nada ke-`deg` tangga nada (0 = tonic), dalam oktaf 5, lalu digeser ke rentang [lo, hi]. */
function scaleMidi(keySemi: number, scale: number[], deg: number, lo: number, hi: number): number {
  const n = scale.length;
  const oct = Math.floor(deg / n);
  const idx = ((deg % n) + n) % n;
  return fitTo(60 + keySemi + scale[idx] + 12 * (oct - (keySemi >= 6 ? 1 : 0)), lo, hi);
}

/** Transposisi oktaf agar masuk rentang registrasi suatu instrumen. */
function fitTo(midi: number, lo: number, hi: number): number {
  let m = midi;
  while (m < lo) m += 12;
  while (m > hi) m -= 12;
  return m;
}

/** Akor diatonik dari derajat: kualitasnya mengikuti tangga nada, jadi I/iv tidak perlu ditebak. */
function romanToMidi(token: string, keySemi: number, scale: number[]): number[] | null {
  const m = /^([b#]?)(i|ii|iii|iv|v|vi|vii)(m|maj|dim|aug|sus2|sus4|6|7|9)?$/i.exec(token.trim());
  if (!m) return null;
  let deg = ROMAN[m[2].toLowerCase()];
  if (deg === undefined) return null;
  if (m[1] === 'b') deg -= 1;
  if (m[1] === '#') deg += 1;
  const suffix = (m[3] || '').toLowerCase();
  const stack = suffix === '6' ? 2 : suffix === '9' ? 3 : suffix === '7' ? 3 : 2;
  const tones = [0, 2, 4, 6].slice(0, stack === 2 ? 3 : 4).map((k) => scaleMidi(keySemi, scale, deg + k, 48, 76));
  if (suffix === 'sus2') tones[1] = scaleMidi(keySemi, scale, deg + 1, 48, 76);
  if (suffix === 'sus4') tones[1] = scaleMidi(keySemi, scale, deg + 3, 48, 76);
  if (suffix === '6') {
    tones.length = 3;
    tones.push(scaleMidi(keySemi, scale, deg + 5, 48, 76));
  }
  return tones;
}

const QUALITY: { re: RegExp; iv: number[] }[] = [
  { re: /^maj7$/, iv: [0, 4, 7, 11] },
  { re: /^m7b5$/, iv: [0, 3, 6, 10] },
  { re: /^m7$/, iv: [0, 3, 7, 10] },
  { re: /^mmaj7$/, iv: [0, 3, 7, 11] },
  { re: /^dim7$/, iv: [0, 3, 6, 9] },
  { re: /^dim$/, iv: [0, 3, 6] },
  { re: /^aug$/, iv: [0, 4, 8] },
  { re: /^sus2$/, iv: [0, 2, 7] },
  { re: /^sus4$/, iv: [0, 5, 7] },
  { re: /^add9$/, iv: [0, 4, 7, 14] },
  { re: /^6$/, iv: [0, 4, 7, 9] },
  { re: /^9$/, iv: [0, 4, 7, 14] },
  { re: /^7$/, iv: [0, 4, 7, 10] },
  { re: /^maj$/, iv: [0, 4, 7] },
  { re: /^(m|min)$/, iv: [0, 3, 7] },
];

/** Nama akor absolut (Am, F#m7, Bb) → MIDI di registrasi tengah. */
function absoluteToMidi(token: string): number[] | null {
  const m = /^([A-G])([#b]?)(.*)$/.exec(token.trim());
  if (!m) return null;
  const root = (LETTERS[m[1].toLowerCase()] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12) % 12;
  const quality = m[3].replace(/\s/g, '').toLowerCase();
  const hit = QUALITY.find((q) => q.re.test(quality));
  const iv = hit ? hit.iv : quality === '' ? [0, 4, 7] : null;
  if (!iv) return null;
  return iv.map((s) => fitTo(60 + root + s, 48, 79));
}

export function chordPitches(token: string, keySemi: number, scale: number[]): number[] | null {
  return romanToMidi(token, keySemi, scale) ?? absoluteToMidi(token);
}

export const DEFAULT_SONG: SongSpec = {
  title: 'Lagu contoh',
  bpm: 96,
  key: 'A',
  scale: 'minor',
  beatsPerBar: 4,
  drums: true,
  style: 'pop sinematik',
  sections: [
    { name: 'Verse', bars: 8, chords: [{ chord: 'i', bars: 2 }, { chord: 'VI', bars: 2 }, { chord: 'III', bars: 2 }, { chord: 'VII', bars: 2 }], energy: 'sedang' },
    { name: 'Reff', bars: 8, chords: [{ chord: 'VII', bars: 2 }, { chord: 'VI', bars: 2 }, { chord: 'i', bars: 2 }, { chord: 'i', bars: 2 }], energy: 'penuh' },
  ],
};

/** Sanitasi keluaran model: angka dijepit ke rentang aman, akor tak terbaca dilaporkan, bukan disembunyikan. */
export function cleanSong(raw: unknown): { song: SongSpec | null; problems: string[] } {
  const problems: string[] = [];
  const o = raw as SongSpec | null;
  if (!o || typeof o !== 'object' || Array.isArray(o)) return { song: null, problems: ['Keluaran model bukan objek kontrak lagu.'] };

  const rawBpm = Number(o.bpm);
  if (!Number.isFinite(rawBpm)) problems.push('bpm tidak terbaca — dipakai 96.');
  const key = String(o.key || 'C').trim();
  if (keyToSemitone(key) === null) problems.push(`Nada dasar "${key}" tidak dikenali — dipakai C.`);
  const scale = (o.scale && SCALES[o.scale] ? o.scale : 'major') as ScaleName;
  const beats = Math.min(6, Math.max(2, Math.round(Number(o.beatsPerBar) || 4)));

  const sections = (Array.isArray(o.sections) ? o.sections : []).slice(0, 10).map((s, i) => {
    const chords = (Array.isArray(s?.chords) ? s.chords : []).slice(0, 12).map((c) => ({
      chord: String(c?.chord || '').trim().slice(0, 10),
      bars: Math.min(16, Math.max(1, Math.round(Number(c?.bars) || 1))),
    }));
    if (!chords.length) problems.push(`Bagian ${i + 1} tidak punya akor — diisi I selama 4 bar.`);
    const bars = Math.min(64, Math.max(1, Math.round(Number(s?.bars) || chords.reduce((a, c) => a + c.bars, 0) || 4)));
    return {
      name: String(s?.name || `Bagian ${i + 1}`).slice(0, 28),
      bars,
      chords: chords.length ? chords : [{ chord: 'I', bars: 4 }],
      motif: Array.isArray(s?.motif) ? s.motif.slice(0, 16).map((n) => Math.round(Number(n) || 0)) : undefined,
      energy: (['tenang', 'sedang', 'terang', 'penuh'] as Energy[]).includes(s?.energy as Energy) ? (s.energy as Energy) : undefined,
      lyrics: Array.isArray(s?.lyrics) ? s.lyrics.slice(0, bars).map((line) => String(line ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, 180)) : undefined,
    };
  });

  if (!sections.length) return { song: null, problems: problems.concat('Tidak ada satu pun bagian lagu.') };

  const keySemi = keyToSemitone(key) ?? 0;
  const scaleArr = SCALES[scale];
  sections.forEach((s, si) => {
    s.chords.forEach((c, ci) => {
      if (!c.chord) problems.push(`Bagian ${si + 1} akor ${ci + 1} kosong.`);
      else if (!chordPitches(c.chord, keySemi, scaleArr)) problems.push(`Akor "${c.chord}" (bagian ${si + 1}) tidak terbaca — tidak dibunyikan.`);
    });
  });

  return {
    song: {
      title: String(o.title || 'Lagu tanpa judul').slice(0, 70),
      bpm: Math.min(220, Math.max(40, Math.round(Number.isFinite(rawBpm) ? rawBpm : 96))),
      key: keyToSemitone(key) === null ? 'C' : key,
      scale,
      beatsPerBar: beats,
      drums: o.drums !== false,
      style: String(o.style || '').slice(0, 40) || undefined,
      brief: String(o.brief || '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, 3000) || undefined,
      sections,
    },
    problems,
  };
}

/** Susun bar-akor agar tiap bagian tepat sepanjang `bars` (diulang/dipotong kalau perlu). */
function planBars(sec: MusicSection): { chord: string; bar: number }[] {
  const out: { chord: string; bar: number }[] = [];
  if (!sec.chords.length) return out;
  let bar = 0;
  while (bar < sec.bars) {
    for (const c of sec.chords) {
      for (let k = 0; k < c.bars && bar < sec.bars; k++, bar++) out.push({ chord: c.chord, bar });
    }
  }
  return out;
}

/**
 * Realisasi: kontrak → nota. Bass mengambil root oktaf rendah, pad menahan akor,
 * melodi memakai motif model bila ada atau nada akor + sisipan tangganada bila tidak.
 */
export function realizeSong(spec: SongSpec): RealizedSong {
  const keySemi = keyToSemitone(spec.key) ?? 0;
  const scale = SCALES[spec.scale] || SCALES.major;
  const spb = 60 / spec.bpm;
  const barLen = spec.beatsPerBar * spb;
  const notes: Note[] = [];
  const problems: string[] = [];
  let t = 0;
  let bars = 0;

  for (const sec of spec.sections) {
    const plan = planBars(sec);
    if (!plan.length) {
      problems.push(`Bagian "${sec.name}" dilewati — tidak ada akor.`);
      continue;
    }
    const dense = sec.energy === 'penuh' || sec.energy === 'terang';
    const calm = sec.energy === 'tenang';
    const bassEvery = dense ? 1 : 2;
    const leadStep = calm ? 1 : 0.5;
    const chordOfBar = new Map<number, number[]>();

    for (const item of plan) {
      const pitches = chordPitches(item.chord, keySemi, scale);
      if (!pitches) {
        t += barLen;
        bars += 1;
        continue;
      }
      chordOfBar.set(item.bar, pitches);
      const bt = t;
      bars += 1;

      const bass = fitTo(pitches[0], 36, 50);
      for (let k = 0; k < spec.beatsPerBar; k += bassEvery) {
        notes.push({ t: bt + k * spb, dur: spb * 0.85, midi: bass, vel: dense ? 0.85 : 0.7, track: 'bass' });
      }
      pitches.forEach((m, idx) => notes.push({ t: bt + idx * 0.015, dur: barLen * 0.95, midi: fitTo(m, 55, 74), vel: calm ? 0.2 : 0.26, track: 'pad' }));

      const cells = Math.max(1, Math.floor(spec.beatsPerBar / leadStep));
      for (let c = 0; c < cells; c++) {
        if (calm && c % 2 === 1) continue;
        const rest = dense ? c % 8 === 7 : c % 4 === 3;
        if (rest) continue;
        const midi = sec.motif?.length
          ? scaleMidi(keySemi, scale, sec.motif[c % sec.motif.length], 65, 86)
          : leadFrom(pitches, c);
        notes.push({ t: bt + c * leadStep * spb, dur: leadStep * spb * 0.8, midi, vel: c % 4 === 0 ? 0.46 : 0.32, track: 'lead' });
      }

      if (spec.drums) {
        for (let k = 0; k < spec.beatsPerBar; k++) {
          notes.push({ t: bt + k * spb, dur: 0.12, midi: k % 2 === 0 ? 36 : 38, vel: 0.9, track: 'drum', drum: k % 2 === 0 ? 'kick' : 'snare' });
          if (!calm) notes.push({ t: bt + (k + 0.5) * spb, dur: 0.05, midi: 42, vel: dense ? 0.5 : 0.32, track: 'drum', drum: 'hat' });
        }
      }
      t = bt + barLen;
    }
  }

  notes.sort((a, b) => a.t - b.t);
  return { notes, duration: t, bars, problems };
}

/** Melodi dari nada akor bar itu, dengan sisipan tangganada supaya tidak kaku. */
function leadFrom(pitches: number[], step: number): number {
  const base = pitches[step % pitches.length];
  const lift = [0, 2, 0, -2, 0, 4, 2, 0][step % 8];
  return fitTo(base + lift, 65, 88);
}

export function songDuration(spec: SongSpec): number {
  const bars = spec.sections.reduce((a, s) => a + s.bars, 0);
  return (bars * spec.beatsPerBar * 60) / spec.bpm;
}

/** Ringkasan terbaca untuk pengguna & prompt lanjutan. */
export function describeSong(spec: SongSpec): string {
  const bars = spec.sections.reduce((a, s) => a + s.bars, 0);
  const secs = songDuration(spec);
  return `${spec.title} · ${spec.bpm} BPM · ${spec.key} ${spec.scale} · ${bars} bar · ${Math.floor(secs / 60)}m${String(Math.round(secs % 60)).padStart(2, '0')} · ${spec.sections
    .map((s) => `${s.name} (${s.chords.map((c) => c.chord).join(' ')})`)
    .join(' | ')}`;
}

export const KEY_OPTIONS = NOTE_NAMES;
