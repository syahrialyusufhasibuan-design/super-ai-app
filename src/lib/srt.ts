/** Util subtitle SRT yang dipakai Studio Klipper dan Studio Video Editor. */

/** "0:05" atau "01:02" → detik. */
export function clockSeconds(time: string): number {
  const parts = time.split(/[:.]/).map((x) => Number(x) || 0);
  return parts.length > 1 ? parts[0] * 60 + parts[1] : parts[0];
}

export function srtStamp(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hh = String(Math.floor(s / 3600)).padStart(2, '0');
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${hh}:${mm}:${ss},000`;
}

export interface SrtCue {
  time: string;
  text: string;
}

/** Susun SRT dari daftar adegan; durasi adegan terakhir memakai `tailSeconds`. */
export function buildSrt(cues: SrtCue[], tailSeconds = 3): string {
  return cues
    .map((cue, i) => {
      const start = clockSeconds(cue.time);
      const next = cues[i + 1] ? clockSeconds(cues[i + 1].time) : start + tailSeconds;
      return `${i + 1}\n${srtStamp(start)} --> ${srtStamp(Math.max(next, start + 1))}\n${cue.text}\n`;
    })
    .join('\n');
}
