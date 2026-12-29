/** Kemampuan AI yang berjalan penuh di browser: suara, transkripsi, dan perenderan video. */

export interface VoiceInfo {
  id: string;
  name: string;
  lang: string;
  local: boolean;
}

export function ttsSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function sttSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);
}

export function listVoices(): Promise<VoiceInfo[]> {
  return new Promise((resolve) => {
    if (!ttsSupported()) return resolve([]);
    const read = () =>
      window.speechSynthesis
        .getVoices()
        .map((v) => ({ id: v.voiceURI, name: v.name, lang: v.lang, local: v.localService }))
        .sort((a, b) => a.lang.localeCompare(b.lang) || a.name.localeCompare(b.name));
    const immediate = read();
    if (immediate.length) return resolve(immediate);
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve(read());
    };
    window.speechSynthesis.onvoiceschanged = finish;
    setTimeout(finish, 1500);
  });
}

export interface SpeakOptions {
  voiceId?: string;
  rate?: number;
  pitch?: number;
  lang?: string;
  onStart?: () => void;
  onBoundary?: (charIndex: number) => void;
  onEnd?: () => void;
}

export function speak(text: string, opts: SpeakOptions = {}): void {
  if (!ttsSupported() || !text.trim()) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const voices = window.speechSynthesis.getVoices();
  const chosen =
    voices.find((v) => v.voiceURI === opts.voiceId) ??
    voices.find((v) => (opts.lang ?? 'id-ID').toLowerCase().startsWith(v.lang.slice(0, 2).toLowerCase())) ??
    voices[0];
  if (chosen) u.voice = chosen;
  u.lang = opts.lang ?? chosen?.lang ?? 'id-ID';
  u.rate = opts.rate ?? 1;
  u.pitch = opts.pitch ?? 1;
  u.onstart = () => opts.onStart?.();
  u.onboundary = (e) => opts.onBoundary?.(e.charIndex);
  u.onend = () => opts.onEnd?.();
  u.onerror = () => opts.onEnd?.();
  window.speechSynthesis.speak(u);
}

/**
 * Narasi panjang dipecah per kalimat lalu diantrekan. Mesin suara tertentu memotong bacaan di
 * tengah paragraf. Jeda memakai pause() mesin, bukan cancel(): cancel memicu onend sehingga antrean
 * melompat ke kalimat berikutnya, yang justru bukan jeda.
 */
export interface SpeakQueue {
  parts: string[];
  speak: (from?: number) => void;
  pause: () => void;
  resume: () => void;
  /** Hentikan total: antrean tidak boleh lanjut walau mesin memicu onend. */
  stop: () => void;
  index: () => number;
  paused: () => boolean;
}

export function speakChunks(text: string, opts: SpeakOptions & { onChunk?: (i: number) => void } = {}): SpeakQueue {
  const parts = splitSentences(text);
  let i = 0;
  let stopped = false;
  let onHold = false;
  let detikHidup = 0;
  let tal: ReturnType<typeof setInterval> | null = null;

  /**
   * Chrome/Edge kadang membekukan sintesis pada narasi panjang: mesin mengaku "speaking" tapi
   * tidak ada peristiwa baca sama sekali. Kalau 12 detik tanpa tanda kehidupan, tendang mesin
   * (pause+resume) dan kalau antrean benar-benar mati, baca ulang potongannya.
   */
  const mulaiTal = () => {
    if (tal || !ttsSupported()) return;
    tal = setInterval(() => {
      if (stopped || onHold || !ttsSupported()) return;
      const s = window.speechSynthesis;
      detikHidup += 4;
      if (detikHidup < 12) return;
      detikHidup = 4;
      if (s.speaking && !s.paused) {
        s.pause();
        s.resume();
      } else if (!s.speaking && !s.pending && i < parts.length) {
        say(i);
      }
    }, 4000);
  };
  const hentikanTal = () => {
    if (tal) {
      clearInterval(tal);
      tal = null;
    }
  };

  const say = (k: number) => {
    i = k;
    if (stopped) return;
    if (k >= parts.length) {
      hentikanTal();
      opts.onEnd?.();
      return;
    }
    opts.onChunk?.(k);
    const u = makeUtterance(parts[k], opts);
    u.onstart = () => {
      if (stopped) return;
      detikHidup = 0;
      opts.onStart?.();
    };
    u.onboundary = () => {
      if (stopped) return;
      detikHidup = 0;
      opts.onBoundary?.(0);
    };
    // Engine kadang mengirim onend saat cancel; hanya lanjut kalau antreannya masih hidup.
    u.onend = () => {
      if (stopped || onHold) return;
      say(k + 1);
    };
    u.onerror = () => {
      if (stopped || onHold) return;
      say(k + 1);
    };
    window.speechSynthesis.speak(u);
  };

  return {
    parts,
    speak: (from = 0) => {
      if (!ttsSupported() || !parts.length) return;
      stopped = false;
      onHold = false;
      detikHidup = 0;
      window.speechSynthesis.cancel();
      say(from);
      mulaiTal();
    },
    pause: () => {
      if (!ttsSupported()) return;
      onHold = true;
      window.speechSynthesis.pause();
    },
    resume: () => {
      if (!ttsSupported()) return;
      onHold = false;
      detikHidup = 0;
      if (window.speechSynthesis.paused) window.speechSynthesis.resume();
      else if (!window.speechSynthesis.speaking) say(i);
    },
    stop: () => {
      stopped = true;
      onHold = false;
      hentikanTal();
      if (ttsSupported()) window.speechSynthesis.cancel();
    },
    index: () => i,
    paused: () => onHold,
  };
}

/** Kalimat panjang tetap dipecah supaya tidak ada yang terpotong di tengah napas. */
export function splitSentences(text: string): string[] {
  const out: string[] = [];
  for (const para of text.split(/\n{2,}/)) {
    const sentences = para.match(/[^.!?…]+[.!?…]+["')\]]*|\s*[^.!?…]+/g) || [];
    let buf = '';
    for (const s of sentences) {
      const t = s.trim();
      if (!t) continue;
      if ((buf + ' ' + t).length > 220) {
        if (buf) out.push(buf);
        buf = t.length > 220 ? hardWrap(t, 220).join(' ') : t;
        out.push(buf);
        buf = '';
      } else buf = buf ? `${buf} ${t}` : t;
    }
    if (buf) out.push(buf);
  }
  return out;
}

function hardWrap(s: string, max: number): string[] {
  const words = s.split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length > max) {
      if (cur) lines.push(cur);
      cur = w;
    } else cur = cur ? `${cur} ${w}` : w;
  }
  if (cur) lines.push(cur);
  return lines;
}

function makeUtterance(text: string, opts: SpeakOptions): SpeechSynthesisUtterance {
  const u = new SpeechSynthesisUtterance(text);
  const voices = window.speechSynthesis.getVoices();
  const chosen =
    voices.find((v) => v.voiceURI === opts.voiceId) ??
    voices.find((v) => (opts.lang ?? 'id-ID').toLowerCase().startsWith(v.lang.slice(0, 2).toLowerCase())) ??
    voices[0];
  if (chosen) u.voice = chosen;
  u.lang = opts.lang ?? chosen?.lang ?? 'id-ID';
  u.rate = opts.rate ?? 1;
  u.pitch = opts.pitch ?? 1;
  return u;
}

export function stopSpeak() {
  if (ttsSupported()) window.speechSynthesis.cancel();
}

export interface Recognizer {
  stop: () => void;
  done: Promise<string>;
}

/** Transkripsi suara langsung di browser (Web Speech API, tanpa kunci). */
export function startListening(lang = 'id-ID, en-US'): Recognizer | null {
  const Ctor =
    typeof window !== 'undefined' && ((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);
  if (!Ctor) return null;
  const rec = new Ctor();
  rec.lang = lang;
  rec.continuous = true;
  rec.interimResults = true;
  let final = '';
  let resolve!: (v: string) => void;
  let reject!: (e: Error) => void;
  const done = new Promise<string>((r, j) => {
    resolve = r;
    reject = j;
  });
  rec.onresult = (e: any) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const t = e.results[i][0].transcript;
      if (e.results[i].isFinal) final += `${t} `;
      else interim += t;
    }
    (rec as any).__live = `${final}${interim}`.trim();
  };
  rec.onerror = (e: any) => {
    const code = String(e?.error ?? '');
    if (code === 'not-allowed' || code === 'service-not-allowed') {
      reject(new Error('Izin mikrofon ditolak browser. Izinkan lewat ikon gembok di address bar, lalu coba lagi.'));
    } else if (code === 'audio-capture') {
      reject(new Error('Mikrofon tidak ditemukan di perangkat ini.'));
    } else {
      resolve(final.trim());
    }
  };
  rec.onend = () => resolve(final.trim());
  rec.start();
  return {
    done,
    stop: () => {
      try {
        rec.stop();
      } catch {
        /* sudah berhenti */
      }
    },
  };
}

export function liveTranscript(rec: Recognizer | null): string {
  return (rec as any)?.__live ?? '';
}

export async function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result));
    fr.onerror = () => reject(new Error('Gagal membaca berkas.'));
    fr.readAsDataURL(file);
  });
}

export async function fileToText(file: File): Promise<string | undefined> {
  const isText =
    file.type.startsWith('text/') ||
    /\.(txt|md|markdown|csv|json|log|ya?ml|xml|ini|conf|py|js|jsx|ts|tsx|java|c|h|cpp|go|rs|php|sql|sh|html|css)$/i.test(
      file.name,
    );
  if (!isText || file.size > 800_000) return undefined;
  return (await file.text()).slice(0, 400_000);
}

export async function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Gambar gagal dimuat untuk rendering video.'));
    img.src = src;
  });
}

export interface ReelScene {
  url: string;
  caption: string;
  seconds: number;
  camera?: string;
}

export interface ReelOptions {
  scenes: ReelScene[];
  width: number;
  height: number;
  fps?: number;
  audioUrl?: string;
  title?: string;
  onProgress?: (p: number) => void;
  signal?: AbortSignal;
}

function pickMime(): string {
  const candidates = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9', 'video/webm'];
  for (const c of candidates) if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c)) return c;
  return '';
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const w of text.split(/\s+/)) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth) {
      if (line) lines.push(line);
      line = w;
    } else line = test;
  }
  if (line) lines.push(line);
  return lines.slice(0, maxLines);
}

/** Menggambar satu bingkai klip pada detik ke-`t` (ken Burns + crossfade + subtitle). */
export function drawFrame(
  ctx: CanvasRenderingContext2D,
  images: HTMLImageElement[],
  scenes: ReelScene[],
  durations: number[],
  t: number,
  fade: number,
  title?: string,
) {
  const canvas = ctx.canvas;
  let acc = 0;
  let idx = 0;
  while (idx < durations.length - 1 && t > acc + durations[idx]) {
    acc += durations[idx];
    idx++;
  }
  const local = idx === 0 ? t : t - acc;
  const sceneLen = durations[idx];
  const nextIdx = Math.min(idx + 1, images.length - 1);
  const p = Math.min(1, local / sceneLen);

  ctx.fillStyle = '#05070c';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const paint = (img: HTMLImageElement, prog: number, alpha: number, camera: string) => {
    const move = camera.toLowerCase();
    let zoom = 1.06 + prog * 0.1;
    let panX = Math.sin(prog * Math.PI) * 0.06;
    let panY = 0;
    if (/tarik|pull|zoom.?out|jauh/.test(move)) zoom = 1.18 - prog * 0.12;
    else if (/dorong|push|zoom.?in|dekat/.test(move)) zoom = 1.02 + prog * 0.16;
    else if (/miring|diagonal/.test(move)) {
      zoom = 1.12;
      panX = (prog - 0.5) * 0.12;
      panY = (0.5 - prog) * 0.08;
    } else if (/tilt|atas|bawah|vertikal/.test(move)) {
      zoom = 1.12;
      panY = (0.5 - prog) * 0.1;
    } else if (/pan|geser|horizontal|kiri|kanan/.test(move)) {
      zoom = 1.12;
      panX = (prog - 0.5) * 0.12;
    }
    const iw = img.naturalWidth || canvas.width;
    const ih = img.naturalHeight || canvas.height;
    const scale = Math.max(canvas.width / iw, canvas.height / ih) * zoom;
    const dw = iw * scale;
    const dh = ih * scale;
    const dx = (canvas.width - dw) / 2 + panX * (dw - canvas.width);
    const dy = (canvas.height - dh) / 2 + panY * (dh - canvas.height);
    ctx.globalAlpha = alpha;
    ctx.drawImage(img, dx, dy, dw, dh);
    ctx.globalAlpha = 1;
  };

  const fadeOut = local > sceneLen - fade ? (local - (sceneLen - fade)) / fade : 0;
  paint(images[idx], p, 1 - fadeOut, scenes[idx]?.camera ?? '');
  if (fadeOut > 0) paint(images[nextIdx], 0, fadeOut, scenes[nextIdx]?.camera ?? '');

  const caption = scenes[idx]?.caption ?? '';
  if (caption) {
    const pad = Math.round(canvas.width * 0.03);
    const fontSize = Math.round(canvas.width / 22);
    ctx.font = `600 ${fontSize}px system-ui, -apple-system, Segoe UI, sans-serif`;
    const shown = wrap(ctx, caption, canvas.width - pad * 2, 3);
    const boxH = shown.length * fontSize * 1.3 + pad;
    ctx.fillStyle = 'rgba(5,7,12,0.62)';
    ctx.fillRect(0, canvas.height - boxH, canvas.width, boxH);
    ctx.fillStyle = '#fff';
    ctx.textBaseline = 'top';
    shown.forEach((l, i) => ctx.fillText(l, pad, canvas.height - boxH + pad * 0.6 + i * fontSize * 1.3));
  }

  if (title) {
    const fontSize = Math.round(canvas.width / 34);
    ctx.font = `700 ${fontSize}px system-ui, Segoe UI, sans-serif`;
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.textBaseline = 'top';
    ctx.fillText(title.slice(0, 46), Math.round(canvas.width * 0.03), Math.round(canvas.height * 0.035));
  }
}

/** Perpaduan "kamera": gambar AI digabung jadi satu klip bergerak + subtitle, direkam browser. */
export async function renderReel(opts: ReelOptions): Promise<Blob> {
  if (typeof MediaRecorder === 'undefined') throw new Error('Browser ini tidak mendukung perekaman video (pakai Chrome/Edge).');
  if (!opts.scenes.length) throw new Error('Belum ada keyframe untuk dirender.');
  const fps = opts.fps ?? 30;
  const canvas = document.createElement('canvas');
  canvas.width = opts.width;
  canvas.height = opts.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas tidak tersedia.');

  const keep: ReelScene[] = [];
  const loaded: HTMLImageElement[] = [];
  for (const scene of opts.scenes) {
    if (opts.signal?.aborted) throw new Error('Render dibatalkan.');
    try {
      loaded.push(await loadImage(scene.url));
      keep.push(scene);
    } catch {
      /* adegan dengan gambar rusak dilewati */
    }
  }
  if (!loaded.length) throw new Error('Keyframe belum termuat. Tekan "Muat keyframe" atau "Dari galeri" dulu.');

  const durations = keep.map((s) => Math.max(1.6, s.seconds));
  const total = durations.reduce((a, b) => a + b, 0);
  const fade = Math.min(0.5, total / 4);

  let audioCtx: AudioContext | null = null;
  const stream = canvas.captureStream(fps);
  let tracks: MediaStreamTrack[] = [...stream.getVideoTracks()];

  if (opts.audioUrl) {
    try {
      const buf = await (await fetch(opts.audioUrl)).arrayBuffer();
      audioCtx = new AudioContext();
      const decoded = await audioCtx.decodeAudioData(buf);
      const srcNode = audioCtx.createBufferSource();
      srcNode.buffer = decoded;
      const dest = audioCtx.createMediaStreamDestination();
      const gain = audioCtx.createGain();
      gain.gain.value = 1;
      srcNode.connect(gain).connect(dest);
      srcNode.start();
      tracks = [...stream.getVideoTracks(), ...dest.stream.getAudioTracks()];
    } catch {
      /* tanpa narasi, video tetap jalan */
    }
  }

  const mime = pickMime();
  const rec = new MediaRecorder(new MediaStream(tracks), { mimeType: mime || undefined, videoBitsPerSecond: 6_000_000 });
  const parts: Blob[] = [];
  rec.ondataavailable = (e) => {
    if (e.data.size) parts.push(e.data);
  };
  const stopped = new Promise<void>((resolve) => {
    rec.onstop = () => resolve();
  });

  const finish = () => {
    try {
      if (rec.state !== 'inactive') rec.stop();
    } catch {
      /* sudah berhenti */
    }
    audioCtx?.close().catch(() => undefined);
  };

  drawFrame(ctx, loaded, keep, durations, 0, fade, opts.title);
  rec.start(250);

  // Jam dinding, bukan requestAnimationFrame: tab di latar belakang tetap menyelesaikan rekaman.
  const startedAt = performance.now();
  try {
    await new Promise<void>((resolve, reject) => {
      const step = () => {
        if (opts.signal?.aborted) {
          clearInterval(handle);
          return reject(new Error('Perekaman dihentikan.'));
        }
        const t = (performance.now() - startedAt) / 1000;
        if (t >= total) {
          clearInterval(handle);
          return resolve();
        }
        if (t > total + 120) {
          clearInterval(handle);
          return reject(new Error('Render berhenti: waktu maksimum terlampaui.'));
        }
        drawFrame(ctx, loaded, keep, durations, t, fade, opts.title);
        opts.onProgress?.(Math.min(1, t / total));
      };
      const handle = setInterval(step, Math.max(16, Math.round(1000 / fps)));
      step();
    });
  } catch (e) {
    finish();
    await stopped;
    throw e;
  }

  finish();
  await stopped;
  if (!parts.length) throw new Error('Perekaman tidak menghasilkan data (coba rasio lain atau buka di tab depan).');
  return new Blob(parts, { type: mime ? mime.split(';')[0] : 'video/webm' });
}
