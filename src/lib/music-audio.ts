/**
 * Pembunyi Music Lab — sintesis murni dengan Web Audio API, tanpa model berbayar.
 *
 * Yang dibunyikan adalah nota hasil realizeSong(): bass, pad, melodi, dan drum dirakit dari
 * osilator + noise. Karena jadwalnya sama persis dengan yang dipakai mengekspor WAV,
 * apa yang pengguna dengar itulah yang keluar di berkas.
 */
import { realizeSong, type Note, type SongSpec, type Track } from './music';

export type Muted = Partial<Record<Track, boolean>>;

const freq = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

const MIX: Record<Track, number> = { bass: 0.5, pad: 0.22, lead: 0.3, drum: 0.35 };

function noiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * 0.4);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  return buf;
}

function env(ctx: BaseAudioContext, at: number, peak: number, attack: number, release: number, end: number): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.linearRampToValueAtTime(peak, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, Math.max(at + attack + 0.02, end + release));
  g.connect(ctx.destination);
  return g;
}

function tone(ctx: BaseAudioContext, n: Note, buffer: AudioBuffer, shape: OscillatorType, cutoff: number) {
  const at = n.t;
  const end = n.t + n.dur;
  const gain = env(ctx, at, n.vel * MIX[n.track], n.track === 'pad' ? 0.08 : 0.006, n.track === 'pad' ? 0.35 : 0.12, end);
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(cutoff, at);
  filter.Q.value = n.track === 'lead' ? 6 : 1;
  filter.connect(gain);

  const detunes = n.track === 'pad' ? [-7, 0, 7] : [0];
  for (const cents of detunes) {
    const osc = ctx.createOscillator();
    osc.type = shape;
    osc.frequency.setValueAtTime(freq(n.midi), at);
    osc.detune.setValueAtTime(cents, at);
    osc.connect(filter);
    osc.start(at);
    osc.stop(end + (n.track === 'pad' ? 0.4 : 0.15));
  }
}

function drum(ctx: BaseAudioContext, n: Note, buffer: AudioBuffer) {
  const at = n.t;
  const level = n.vel * MIX.drum;
  if (n.drum === 'kick') {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(150, at);
    osc.frequency.exponentialRampToValueAtTime(45, at + 0.12);
    g.gain.setValueAtTime(level, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.18);
    osc.connect(g).connect(ctx.destination);
    osc.start(at);
    osc.stop(at + 0.2);
    return;
  }
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = n.drum === 'snare' ? 'bandpass' : 'highpass';
  filter.frequency.value = n.drum === 'snare' ? 1900 : 8200;
  const g = ctx.createGain();
  const life = n.drum === 'snare' ? 0.16 : 0.05;
  g.gain.setValueAtTime(level, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + life);
  src.connect(filter).connect(g).connect(ctx.destination);
  src.start(at);
  src.stop(at + life + 0.02);
}

export function scheduleNotes(ctx: BaseAudioContext, notes: Note[], muted: Muted, offset = 0) {
  const buffer = noiseBuffer(ctx);
  for (const n of notes) {
    if (muted[n.track]) continue;
    const at = n.t - offset;
    if (at < 0) continue;
    const shifted: Note = { ...n, t: at };
    if (shifted.track === 'drum') drum(ctx, shifted, buffer);
    else if (shifted.track === 'bass') tone(ctx, shifted, buffer, 'triangle', 420);
    else if (shifted.track === 'pad') tone(ctx, shifted, buffer, 'sawtooth', 1300);
    else tone(ctx, shifted, buffer, 'square', 2600);
  }
}

export interface Player {
  stop: () => void;
  /** Detik terakhir yang dijadwalkan, untuk progress bar. */
  length: number;
}

/** Memutar langsung di AudioContext browser. Mengembalikan null bila lagu kosong. */
export async function playSong(spec: SongSpec, muted: Muted = {}, onEnd?: () => void): Promise<Player | null> {
  const { notes } = realizeSong(spec);
  if (!notes.length) return null;
  const Ctor: typeof AudioContext = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctor();
  await ctx.resume();
  const length = notes[notes.length - 1].t + notes[notes.length - 1].dur;
  scheduleNotes(ctx, notes, muted);
  const timer = window.setTimeout(() => {
    onEnd?.();
    ctx.close().catch(() => undefined);
  }, (length + 0.4) * 1000);
  return {
    length,
    stop: () => {
      window.clearTimeout(timer);
      ctx.close().catch(() => undefined);
      onEnd?.();
    },
  };
}

/** Menyimpan render menjadi WAV 16-bit — memakai jadwal nota yang sama dengan pemutaran. */
export async function renderSongToWav(spec: SongSpec, muted: Muted = {}, sampleRate = 44100): Promise<Blob> {
  const { notes } = realizeSong(spec);
  if (!notes.length) throw new Error('Tidak ada nota untuk dirender — periksa akornya.');
  const length = notes[notes.length - 1].t + notes[notes.length - 1].dur + 0.8;
  const Ctor: typeof OfflineAudioContext =
    window.OfflineAudioContext || (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  const ctx = new Ctor(2, Math.ceil(length * sampleRate), sampleRate);
  scheduleNotes(ctx, notes, muted);
  const rendered = await ctx.startRendering();
  return wavBlob(rendered);
}

export function wavBlob(buffer: AudioBuffer): Blob {
  const channels = Math.min(2, buffer.numberOfChannels);
  const frames = buffer.length;
  const bytes = 44 + frames * channels * 2;
  const view = new DataView(new ArrayBuffer(bytes));
  const str = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };

  str(0, 'RIFF');
  view.setUint32(4, bytes - 8, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, buffer.sampleRate, true);
  view.setUint32(28, buffer.sampleRate * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  str(36, 'data');
  view.setUint32(40, frames * channels * 2, true);

  const data: Float32Array[] = [];
  for (let c = 0; c < channels; c++) data.push(buffer.getChannelData(c));
  let off = 44;
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < channels; c++) {
      const s = Math.max(-1, Math.min(1, data[c][i]));
      view.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      off += 2;
    }
  }
  return new Blob([view.buffer as ArrayBuffer], { type: 'audio/wav' });
}
