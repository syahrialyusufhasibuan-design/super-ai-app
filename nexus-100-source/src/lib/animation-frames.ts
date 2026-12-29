import type { AnimationProject, AnimationScene } from './animation';

const PALETTES: Record<AnimationProject['genre'], [string, string, string]> = {
  animasi: ['#10233f', '#2d6a8a', '#f4b860'],
  kartun: ['#3b1d5e', '#e85d75', '#ffd166'],
  dracin: ['#111827', '#4b5563', '#f59e0b'],
  drakor: ['#172554', '#7c3aed', '#fb7185'],
  anime: ['#0f172a', '#2563eb', '#f472b6'],
  paper: ['#3f2d20', '#a16207', '#fef3c7'],
};

function hash(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ');
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = word;
      if (lines.length === maxLines) break;
    } else line = next;
  }
  if (lines.length < maxLines && line) lines.push(line);
  return lines;
}

function characterColor(id: string): string {
  const colors = ['#f97316', '#22d3ee', '#a78bfa', '#f472b6', '#facc15', '#4ade80'];
  return colors[hash(id) % colors.length];
}

export function createAnimationKeyframe(project: AnimationProject, scene: AnimationScene, index: number): string {
  if (typeof document === 'undefined') return '';
  const width = project.ratio === '9:16' ? 540 : project.ratio === '1:1' ? 720 : 960;
  const height = project.ratio === '9:16' ? 960 : project.ratio === '1:1' ? 720 : 540;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  const [dark, mid, accent] = PALETTES[project.genre];
  const seed = hash(`${scene.id}:${scene.seed}:${index}`);

  const sky = ctx.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, dark);
  sky.addColorStop(0.62, mid);
  sky.addColorStop(1, '#111827');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);

  ctx.globalAlpha = 0.22;
  for (let i = 0; i < 9; i += 1) {
    const x = ((seed >>> (i % 24)) + i * 137) % width;
    const y = ((seed >>> ((i + 7) % 24)) + i * 83) % Math.floor(height * 0.62);
    ctx.fillStyle = i % 2 ? accent : '#ffffff';
    ctx.beginPath();
    ctx.arc(x, y, 2 + (i % 3), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  ctx.fillStyle = '#0b1220';
  ctx.beginPath();
  ctx.moveTo(0, height * 0.72);
  for (let x = 0; x <= width; x += width / 8) {
    const y = height * (0.64 + ((seed + x) % 11) / 100);
    ctx.lineTo(x, y);
  }
  ctx.lineTo(width, height);
  ctx.lineTo(0, height);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#111827';
  ctx.fillRect(0, height * 0.82, width, height * 0.18);
  ctx.strokeStyle = '#ffffff18';
  ctx.lineWidth = 2;
  for (let i = 0; i < 6; i += 1) {
    const y = height * (0.84 + i * 0.03);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  const involved = project.characters.filter((character) => scene.characterIds.includes(character.id));
  const count = Math.max(1, involved.length);
  involved.forEach((character, i) => {
    const x = width * ((i + 1) / (count + 1));
    const ground = height * 0.82;
    const scale = scene.camera.toLowerCase().includes('close') ? 1.25 : scene.camera.toLowerCase().includes('wide') ? 0.82 : 1;
    const bodyH = height * 0.2 * scale;
    const headR = height * 0.043 * scale;
    const color = characterColor(character.id);
    ctx.fillStyle = '#00000055';
    ctx.beginPath();
    ctx.ellipse(x, ground + 4, bodyH * 0.42, height * 0.018, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x - bodyH * 0.22, ground - bodyH * 0.58);
    ctx.lineTo(x + bodyH * 0.22, ground - bodyH * 0.58);
    ctx.lineTo(x + bodyH * 0.31, ground);
    ctx.lineTo(x - bodyH * 0.31, ground);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f8d7b5';
    ctx.beginPath();
    ctx.arc(x, ground - bodyH * 0.77, headR, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#111827';
    ctx.beginPath();
    ctx.arc(x, ground - bodyH * 0.8, headR * 0.55, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.font = `600 ${Math.round(width / 38)}px system-ui`;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(character.name.slice(0, 22), x, ground + height * 0.045);
  });

  const pad = Math.round(width * 0.045);
  ctx.fillStyle = '#020617aa';
  ctx.fillRect(0, 0, width, height * 0.19);
  ctx.textAlign = 'left';
  ctx.fillStyle = accent;
  ctx.font = `700 ${Math.round(width / 30)}px system-ui`;
  ctx.fillText(`${index + 1}. ${scene.beat}`.slice(0, 52), pad, height * 0.072);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = `500 ${Math.round(width / 44)}px system-ui`;
  const actionLines = wrap(ctx, scene.action, width - pad * 2, 2);
  actionLines.forEach((line, i) => ctx.fillText(line, pad, height * 0.125 + i * height * 0.038));

  const caption = scene.dialogue || scene.narration;
  if (caption) {
    const lines = wrap(ctx, caption, width - pad * 2, 2);
    const boxH = lines.length * height * 0.052 + height * 0.035;
    ctx.fillStyle = '#020617bb';
    ctx.fillRect(0, height - boxH, width, boxH);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = `600 ${Math.round(width / 40)}px system-ui`;
    lines.forEach((line, i) => ctx.fillText(line, width / 2, height - boxH + height * 0.03 + i * height * 0.052, width - pad * 2));
  }

  return canvas.toDataURL('image/png');
}

export function createAnimationKeyframes(project: AnimationProject): Record<string, string> {
  const frames: Record<string, string> = {};
  project.scenes.forEach((scene, index) => {
    const frame = createAnimationKeyframe(project, scene, index);
    if (frame) frames[scene.id] = frame;
  });
  return frames;
}
