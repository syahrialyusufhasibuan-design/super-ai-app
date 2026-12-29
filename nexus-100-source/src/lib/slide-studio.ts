import type { SlideIn, SlideLayout } from './doc-export';
import { workspaceKey } from './profiles';

export interface SlideProject {
  v: 1;
  id: string;
  title: string;
  subtitle: string;
  slides: SlideIn[];
  updatedAt: number;
}

export const SLIDE_LAYOUTS: { id: SlideLayout; title: string; description: string }[] = [
  { id: 'bullets', title: 'Poin Utama', description: 'Judul dan 3–5 poin yang mudah dibaca.' },
  { id: 'two-column', title: 'Dua Kolom', description: 'Bandingkan dua kelompok informasi.' },
  { id: 'kpi', title: 'Kartu Angka', description: 'Sorotan indikator atau capaian penting.' },
  { id: 'chart', title: 'Grafik', description: 'Data berbentuk batang, garis, atau lingkaran.' },
];

const STORAGE_KEY = 'superai.slide.v1';
const text = (value: unknown, max: number, fallback = '') => typeof value === 'string' ? value.trim().slice(0, max) : fallback;
const list = (value: unknown, max = 8) => Array.isArray(value) ? value.map((item) => text(item, 300)).filter(Boolean).slice(0, max) : [];

function cleanSlide(raw: unknown, index: number): SlideIn {
  const value = (raw && typeof raw === 'object' ? raw : {}) as Partial<SlideIn>;
  const layout = SLIDE_LAYOUTS.some((item) => item.id === value.layout) ? value.layout as SlideLayout : 'bullets';
  const chart = value.chart && typeof value.chart === 'object'
    ? {
        type: value.chart.type === 'line' || value.chart.type === 'pie' || value.chart.type === 'area' ? value.chart.type : 'bar' as const,
        title: text(value.chart.title, 120),
        series: Array.isArray(value.chart.series) ? value.chart.series.slice(0, 4).map((series) => ({
          name: text(series?.name, 80, 'Seri'),
          labels: list(series?.labels, 12),
          values: Array.isArray(series?.values) ? series.values.slice(0, 12).map((number) => Number(number) || 0) : [],
        })) : [],
      }
    : undefined;
  return {
    title: text(value.title, 160, `Slide ${index + 1}`),
    bullets: list(value.bullets),
    bulletsRight: list(value.bulletsRight),
    kpis: Array.isArray(value.kpis) ? value.kpis.slice(0, 6).map((item) => ({ label: text(item?.label, 80, 'Indikator'), value: text(item?.value, 40, '0') })) : [],
    notes: text(value.notes, 1200),
    layout,
    ...(chart ? { chart } : {}),
  };
}

export function defaultSlideProject(): SlideProject {
  return {
    v: 1,
    id: `slide-${Date.now().toString(36)}`,
    title: 'Presentasi Baru',
    subtitle: 'Judul kecil atau nama penyaji',
    updatedAt: Date.now(),
    slides: [
      { title: 'Pendahuluan', layout: 'bullets', bullets: ['Latar belakang topik', 'Tujuan presentasi', 'Hal yang akan dibahas'], notes: 'Buka dengan kalimat yang dekat dengan audiens.' },
      { title: 'Poin Penting', layout: 'two-column', bullets: ['Kondisi saat ini', 'Temuan utama', 'Peluang perbaikan'], bulletsRight: ['Rencana tindakan', 'Mitra yang dibutuhkan', 'Target hasil'] },
      { title: 'Capaian', layout: 'kpi', kpis: [{ label: 'Peserta', value: '120' }, { label: 'Kepuasan', value: '92%' }, { label: 'Aksi', value: '18' }] },
      { title: 'Langkah Berikutnya', layout: 'bullets', bullets: ['Tetapkan penanggung jawab', 'Tentukan jadwal', 'Evaluasi hasil'], notes: 'Tutup dengan ajakan yang jelas.' },
    ],
  };
}

export function cleanSlideProject(raw: unknown): { project: SlideProject | null; problems: string[] } {
  if (!raw || typeof raw !== 'object') return { project: null, problems: ['Proyek slide tidak valid.'] };
  const value = raw as Partial<SlideProject>;
  const base = defaultSlideProject();
  const slides = Array.isArray(value.slides) ? value.slides.slice(0, 40).map(cleanSlide) : [];
  if (!slides.length) return { project: null, problems: ['Slide masih kosong.'] };
  return {
    project: {
      v: 1,
      id: text(value.id, 80, base.id),
      title: text(value.title, 160, base.title),
      subtitle: text(value.subtitle, 240, base.subtitle),
      slides,
      updatedAt: Number(value.updatedAt) || Date.now(),
    },
    problems: [],
  };
}

export function slidesFromText(source: string): SlideProject {
  const base = defaultSlideProject();
  const lines = source.replace(/\r/g, '').split('\n').map((line) => line.trim()).filter(Boolean);
  if (!lines.length) return base;
  const title = lines.shift()!.slice(0, 120);
  const groups: string[][] = [];
  for (const line of lines) {
    if (/^(slide|bagian)\s*\d+/i.test(line) || /^#+\s/.test(line)) {
      groups.push([line.replace(/^#+\s*/, '').replace(/^(slide|bagian)\s*\d+\s*[:.-]?\s*/i, '')]);
    } else if (!groups.length) groups.push([line]);
    else groups[groups.length - 1].push(line);
  }
  const slides = (groups.length ? groups : [[title]]).slice(0, 40).map((group, index) => {
    const heading = group[0].length <= 90 && !/[.!?]$/.test(group[0]) ? group.shift()! : `Poin ${index + 1}`;
    const bullets = group.map((line) => line.replace(/^[-*•]\s*/, '')).filter(Boolean).slice(0, 8);
    return { title: heading, layout: 'bullets' as const, bullets: bullets.length ? bullets : ['Rincian dapat ditambahkan di sini'], notes: '' };
  });
  return { ...base, title, subtitle: 'Disusun dari teks lokal', slides, updatedAt: Date.now() };
}

export function duplicateSlide(project: SlideProject, index: number): SlideProject {
  if (index < 0 || index >= project.slides.length) return project;
  const copy = structuredClone(project.slides[index]);
  copy.title = `${copy.title} (salinan)`.slice(0, 160);
  const slides = [...project.slides];
  slides.splice(index + 1, 0, copy);
  return { ...project, slides, updatedAt: Date.now() };
}

export function moveSlide(project: SlideProject, from: number, to: number): SlideProject {
  if (from === to || from < 0 || to < 0 || from >= project.slides.length || to >= project.slides.length) return project;
  const slides = [...project.slides];
  const [item] = slides.splice(from, 1);
  slides.splice(to, 0, item);
  return { ...project, slides, updatedAt: Date.now() };
}

export function loadSlides(): SlideProject | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(workspaceKey(STORAGE_KEY));
    return raw ? cleanSlideProject(JSON.parse(raw)).project : null;
  } catch {
    return null;
  }
}

export function saveSlides(project: SlideProject): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(workspaceKey(STORAGE_KEY), JSON.stringify({ ...project, updatedAt: Date.now() }));
}
