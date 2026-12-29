/**
 * Ekspor MIDI (Standard MIDI File format 1) dari kontrak lagu.
 *
 * Nota hasil realizeSong() dipetakan ke tick dengan pembagian 480 per ketukan, per instrumen
 * satu track, lengkap dengan meta tempo. Berkas .mid yang dihasilkan bisa dibuka di DAW mana
 * pun — cara tercepat memindahkan ide dari SuperAI ke perangkat lunak musik lain.
 */
import { realizeSong, type SongSpec, type Track } from './music';

const PPQ = 480;
const PROGRAM: Record<Track, number> = { bass: 38, pad: 89, lead: 80, drum: 0 };
const ORDER: Track[] = ['bass', 'pad', 'lead', 'drum'];

function vlq(value: number): number[] {
  let v = Math.max(0, Math.round(value));
  const out = [v & 0x7f];
  v >>= 7;
  while (v > 0) {
    out.unshift((v & 0x7f) | 0x80);
    v >>= 7;
  }
  return out;
}

function chunk(id: string, body: number[]): number[] {
  const len = body.length;
  return [...id.split('').map((c) => c.charCodeAt(0)), (len >>> 24) & 255, (len >>> 16) & 255, (len >>> 8) & 255, len & 255, ...body];
}

interface Event {
  tick: number;
  bytes: number[];
}

export function songToMidi(spec: SongSpec): Uint8Array {
  const { notes } = realizeSong(spec);
  const ticksPerSecond = (PPQ * spec.bpm) / 60;
  const toTick = (sec: number) => Math.max(0, Math.round(sec * ticksPerSecond));

  const tracks: Event[][] = ORDER.map(() => []);

  for (const n of notes) {
    const ti = ORDER.indexOf(n.track);
    if (ti < 0) continue;
    const start = toTick(n.t);
    const dur = Math.max(1, toTick(n.dur));
    const vel = Math.max(1, Math.min(127, Math.round(n.vel * 127)));
    const chan = n.track === 'drum' ? 9 : ti;
    const key = n.track === 'drum' ? (n.drum === 'snare' ? 38 : n.drum === 'hat' ? 42 : 36) : n.midi;
    tracks[ti].push({ tick: start, bytes: [0x90 | chan, key, vel] });
    tracks[ti].push({ tick: start + dur, bytes: [0x80 | chan, key, 0] });
  }

  const bodies: number[][] = [];

  // Track 0: tempo + tanda birama, supaya DAW tahu kecepatannya.
  const beat = spec.beatsPerBar;
  const tempo = Math.round(60_000_000 / spec.bpm);
  bodies.push(
    chunk(
      'MTrk',
      [
        ...vlq(0),
        0xff,
        0x51,
        0x03,
        (tempo >> 16) & 255,
        (tempo >> 8) & 255,
        tempo & 255,
        ...vlq(0),
        0xff,
        0x58,
        0x04,
        beat,
        2,
        24,
        8,
        ...vlq(0),
        0xff,
        0x2f,
        0x00,
      ],
    ),
  );

  ORDER.forEach((trackName, i) => {
    const events = tracks[i].sort((a, b) => a.tick - b.tick || (a.bytes[0] & 0xf0) - (b.bytes[0] & 0xf0));
    if (!events.length) return;
    const body: number[] = [];
    const chan = trackName === 'drum' ? 9 : i;
    if (trackName !== 'drum') body.push(...vlq(0), 0xc0 | chan, PROGRAM[trackName]);
    let last = 0;
    for (const e of events) {
      body.push(...vlq(e.tick - last), ...e.bytes);
      last = e.tick;
    }
    body.push(...vlq(0), 0xff, 0x2f, 0x00);
    bodies.push(chunk('MTrk', body));
  });

  const header = chunk('MThd', [0, 1, 0, bodies.length, (PPQ >> 8) & 255, PPQ & 255]);
  const all = [...header, ...bodies.flat()];
  return Uint8Array.from(all, (b) => b & 0xff);
}

export function midiBlob(spec: SongSpec): Blob {
  return new Blob([songToMidi(spec) as unknown as BlobPart], { type: 'audio/midi' });
}
