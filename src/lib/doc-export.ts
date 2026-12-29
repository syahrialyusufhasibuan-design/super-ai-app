/**
 * DocForge export — pptxgenjs (layout + chart) · pdf-lib (primary + merge)
 * Dynamic import: aman di Next.js client components.
 */

export type SlideLayout = 'bullets' | 'two-column' | 'kpi' | 'chart';

export interface ChartSeries {
  name: string;
  labels: string[];
  values: number[];
}

export interface SlideChart {
  type?: 'bar' | 'line' | 'pie' | 'area';
  series: ChartSeries[];
  title?: string;
}

export interface SlideIn {
  title: string;
  bullets?: string[];
  /** Kolom kanan untuk layout two-column */
  bulletsRight?: string[];
  /** Kartu KPI: { label, value } */
  kpis?: { label: string; value: string }[];
  notes?: string;
  layout?: SlideLayout;
  chart?: SlideChart;
}

export interface DeckIn {
  title: string;
  subtitle?: string;
  slides: SlideIn[];
}

export interface ReportIn {
  title: string;
  sections: { heading: string; body: string }[];
  /** Data URL gambar (PNG/JPEG) untuk ditampilkan di bagian atas dokumen. */
  logo?: string;
  /** Data URL tanda tangan (PNG/JPEG) yang disisipkan pada akhir dokumen. */
  signature?: string;
}

function sanitize(s: string) {
  return String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
}

/**
 * Font standar PDF hanya menyandikan WinAnsi (CP1252). Teks AI penuh tanda tipografi
 * (U+2011, panah, emoji) yang membuat pdf-lib melempar "WinAnsi cannot encode".
 */
const WINANSI_OK =
  /^[\x09\x0A\x0D\x20-\x7E\xA0-\xFF\u20AC\u201A\u0192\u201E\u2026\u2020\u2021\u02C6\u2030\u0160\u2039\u0152\u017D\u2018\u2019\u201C\u201D\u2022\u2013\u2014\u02DC\u2122\u0161\u203A\u0153\u017E\u0178]$/;
const WINANSI_FALLBACK: Record<string, string> = {
  '\u2010': '-', '\u2011': '-', '\u2012': '-', '\u2212': '-', '\u00AD': '',
  '\u2032': "'", '\u2033': '"', '\u2044': '/',
  '\u2192': '->', '\u2190': '<-', '\u2194': '<->', '\u2264': '<=', '\u2265': '>=', '\u2260': '!=', '\u2248': '~',
  '\u2007': ' ', '\u202F': ' ', '\u2009': ' ', '\u200A': ' ', '\u2060': '', '\u200B': '', '\uFEFF': '',
};

export function pdfSafeText(value: string): string {
  let out = '';
  for (const ch of String(value || '')) {
    if (WINANSI_OK.test(ch)) out += ch;
    else out += WINANSI_FALLBACK[ch] ?? '';
  }
  return out.replace(/[ \t]{2,}/g, ' ').trim();
}

/** Susun deck PPTX (dipakai unduhan langsung dan konversi berkas). */
async function bangunDeck(deck: DeckIn) {
  const PptxGenJS = (await import('pptxgenjs')).default;
  const pptx = new PptxGenJS();
  pptx.author = 'SuperAI Studio DocForge';
  pptx.title = deck.title || 'Presentation';

  // —— Slide Master brand SuperAI Studio ——
  pptx.defineSlideMaster({
    title: 'SA_MASTER',
    background: { color: '0F141E' },
    objects: [
      {
        rect: {
          x: 0, y: 0, w: '100%', h: 0.08,
          fill: { color: '22D3EE' },
        },
      },
      {
        rect: {
          x: 0, y: 5.25, w: '100%', h: 0.4,
          fill: { color: '0B0E17' },
        },
      },
      {
        text: {
          text: 'SuperAI Studio · DocForge',
          options: {
            x: 0.5, y: 5.3, w: 7, h: 0.3,
            fontSize: 10, color: '64748B', fontFace: 'Arial',
          },
        },
      },
    ],
    slideNumber: { x: 8.7, y: 5.3, color: '64748B', fontSize: 10 },
  });

  pptx.defineSlideMaster({
    title: 'SA_TITLE',
    background: { color: '0B0E17' },
    objects: [
      {
        rect: {
          x: 0, y: 0, w: 0.12, h: '100%',
          fill: { color: '22D3EE' },
        },
      },
    ],
  });

  // Title slide
  {
    const s = pptx.addSlide({ masterName: 'SA_TITLE' });
    s.background = { color: '0B0E17' };
    s.addText(deck.title || 'Presentation', {
      x: 0.5, y: 2.2, w: 9, h: 1.2,
      fontSize: 32, bold: true, color: 'F1F5F9', fontFace: 'Arial',
    });
    if (deck.subtitle) {
      s.addText(deck.subtitle, {
        x: 0.5, y: 3.4, w: 9, h: 0.6,
        fontSize: 16, color: '94A3B8', fontFace: 'Arial',
      });
    }
    s.addText('SuperAI Studio · DocForge', {
      x: 0.5, y: 5.0, w: 9, h: 0.3,
      fontSize: 11, color: '38BDF8', fontFace: 'Arial',
    });
  }

  for (const slide of deck.slides || []) {
    const layout: SlideLayout = slide.layout || (slide.chart ? 'chart' : slide.kpis?.length ? 'kpi' : slide.bulletsRight?.length ? 'two-column' : 'bullets');
    const s = pptx.addSlide({ masterName: 'SA_MASTER' });
    s.background = { color: '0F141E' };
    s.addText(slide.title || 'Slide', {
      x: 0.5, y: 0.35, w: 9, h: 0.6,
      fontSize: 22, bold: true, color: 'F8FAFC', fontFace: 'Arial',
    });

    if (layout === 'two-column') {
      const left = (slide.bullets || []).filter(Boolean);
      const right = (slide.bulletsRight || []).filter(Boolean);
      if (left.length) {
        s.addText(
          left.map((b) => ({ text: b, options: { bullet: true, breakLine: true } })),
          { x: 0.5, y: 1.1, w: 4.3, h: 4.0, fontSize: 14, color: 'E2E8F0', fontFace: 'Arial', valign: 'top' },
        );
      }
      if (right.length) {
        s.addText(
          right.map((b) => ({ text: b, options: { bullet: true, breakLine: true } })),
          { x: 5.2, y: 1.1, w: 4.3, h: 4.0, fontSize: 14, color: 'E2E8F0', fontFace: 'Arial', valign: 'top' },
        );
      }
    } else if (layout === 'kpi') {
      const kpis = (slide.kpis || []).slice(0, 4);
      const gap = 0.25;
      const cardW = (9.0 - gap * (kpis.length - 1)) / Math.max(kpis.length, 1);
      kpis.forEach((k, i) => {
        const x = 0.5 + i * (cardW + gap);
        s.addShape(pptx.ShapeType.roundRect, {
          x, y: 1.4, w: cardW, h: 2.2,
          fill: { color: '1E293B' },
          shadow: { type: 'outer', color: '000000', blur: 8, offset: 3, opacity: 0.35 },
        });
        s.addText(k.value || '—', {
          x, y: 1.7, w: cardW, h: 0.9,
          fontSize: 28, bold: true, color: '38BDF8', fontFace: 'Arial', align: 'center',
        });
        s.addText(k.label || '', {
          x, y: 2.7, w: cardW, h: 0.5,
          fontSize: 12, color: '94A3B8', fontFace: 'Arial', align: 'center',
        });
      });
      const extra = (slide.bullets || []).filter(Boolean);
      if (extra.length) {
        s.addText(
          extra.map((b) => ({ text: b, options: { bullet: true, breakLine: true } })),
          { x: 0.5, y: 3.9, w: 9, h: 1.5, fontSize: 13, color: 'CBD5E1', fontFace: 'Arial' },
        );
      }
    } else if (layout === 'chart' && slide.chart?.series?.length) {
      const ctype = (slide.chart.type || 'bar') as string;
      const chartType =
        ctype === 'line' ? pptx.ChartType.line
        : ctype === 'pie' ? pptx.ChartType.pie
        : ctype === 'area' ? pptx.ChartType.area
        : pptx.ChartType.bar;
      const data = slide.chart.series.map((ser) => ({
        name: ser.name || 'Series',
        labels: ser.labels || [],
        values: ser.values || [],
      }));
      s.addChart(chartType, data, {
        x: 0.5, y: 1.1, w: 9.0, h: 4.0,
        showTitle: !!slide.chart.title,
        title: slide.chart.title || '',
        showLegend: true,
        legendPos: 'b',
        chartColors: ['38BDF8', 'A78BFA', '34D399', 'FBBF24', 'F472B6'],
        chartArea: { fill: { color: '0F141E' } },
        plotArea: { fill: { color: '1E293B' } },
        color: 'E2E8F0',
      } as Record<string, unknown>);
    } else {
      const bullets = (slide.bullets || []).filter(Boolean);
      if (bullets.length) {
        s.addText(
          bullets.map((b) => ({ text: b, options: { bullet: true, breakLine: true } })),
          { x: 0.6, y: 1.2, w: 8.8, h: 4.0, fontSize: 16, color: 'E2E8F0', fontFace: 'Arial', valign: 'top' },
        );
      }
    }

    if (slide.notes) s.addNotes(slide.notes);
  }

  return pptx;
}

/** PPTX dengan layout bullets | two-column | kpi | chart */
export async function exportPptx(deck: DeckIn, filename?: string): Promise<void> {
  const pptx = await bangunDeck(deck);
  await pptx.writeFile({ fileName: filename || `${sanitize(deck.title) || 'superai-deck'}.pptx` });
}

/** Blob PPTX untuk jalur konversi berkas (File Forge) — tanpa unduhan. */
export async function pptxBytes(deck: DeckIn): Promise<Blob> {
  const pptx = await bangunDeck(deck);
  return (await pptx.write({ outputType: 'blob' })) as Blob;
}

/** PDF via pdf-lib */
export async function exportPdfLibReport(report: ReportIn, filename?: string): Promise<void> {
  const bytes = await buildPdfLibBytes(report);
  downloadBytes(bytes, filename || `${sanitize(report.title) || 'superai-laporan'}.pdf`, 'application/pdf');
}

/** Gabungkan beberapa laporan jadi satu PDF (pdf-lib) */
export async function mergePdfReports(reports: ReportIn[], filename?: string): Promise<void> {
  if (!reports.length) throw new Error('Tidak ada laporan untuk digabung');
  const { PDFDocument } = await import('pdf-lib');
  const merged = await PDFDocument.create();

  for (const r of reports) {
    const partBytes = await buildPdfLibBytes(r);
    const part = await PDFDocument.load(partBytes);
    const pages = await merged.copyPages(part, part.getPageIndices());
    pages.forEach((pg) => merged.addPage(pg));
  }

  const out = await merged.save();
  downloadBytes(out, filename || `superai-merged-${Date.now()}.pdf`, 'application/pdf');
}

/** Byte PDF mentah untuk modul lain (File Forge, pratinjau) — tanpa unduhan. */
export async function exportPdfLibBytes(report: ReportIn): Promise<Uint8Array> {
  return buildPdfLibBytes(report);
}

export async function buildPdfLibBytes(report: ReportIn): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const pageW = 595;
  const pageH = 842;
  const margin = 48;
  const maxW = pageW - margin * 2;
  let page = pdfDoc.addPage([pageW, pageH]);
  let y = pageH - margin;

  const newPage = () => {
    page = pdfDoc.addPage([pageW, pageH]);
    y = pageH - margin;
  };
  const ensure = (need: number) => {
    if (y - need < margin) newPage();
  };
  const wrap = (text: string, size: number, f = font) => {
    const words = pdfSafeText(text).split(/\s+/);
    const lines: string[] = [];
    let line = '';
    for (const w of words) {
      const trial = line ? `${line} ${w}` : w;
      if (f.widthOfTextAtSize(trial, size) > maxW && line) {
        lines.push(line);
        line = w;
      } else line = trial;
    }
    if (line) lines.push(line);
    return lines;
  };

  // Logo opsional di bagian atas dokumen (mis. kop surat).
  const logoDataUrl = typeof report.logo === 'string' ? report.logo.trim() : '';
  if (logoDataUrl && /^data:image\//.test(logoDataUrl)) {
    try {
      const [meta, b64] = logoDataUrl.split(',');
      const mime = (meta.match(/^data:([^;]+)/)?.[1] || '').toLowerCase();
      if (b64) {
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        let image = null;
        if (mime === 'image/png') image = await pdfDoc.embedPng(bytes);
        else if (mime === 'image/jpeg' || mime === 'image/jpg') image = await pdfDoc.embedJpg(bytes);
        if (image) {
          const maxH = 60;
          const scale = Math.min(maxH / image.height, maxH / image.width, 1);
          const w = Math.max(1, Math.round(image.width * scale));
          const h = Math.max(1, Math.round(image.height * scale));
          ensure(h + 12);
          page.drawImage(image, { x: margin, y: y - h, width: w, height: h });
          y -= h + 12;
        }
      }
    } catch {
      // Abaikan logo yang tidak bisa dibaca; teks tetap diekspor.
    }
  }

  const titleLines = wrap(report.title || 'Laporan', 20, fontBold);
  ensure(titleLines.length * 24 + 20);
  for (const ln of titleLines) {
    page.drawText(ln, { x: margin, y: y - 18, size: 20, font: fontBold, color: rgb(0.06, 0.09, 0.16) });
    y -= 24;
  }
  page.drawLine({
    start: { x: margin, y: y - 4 },
    end: { x: margin + 140, y: y - 4 },
    thickness: 2,
    color: rgb(0.05, 0.65, 0.91),
  });
  y -= 28;

  for (const sec of report.sections || []) {
    const heads = wrap(sec.heading || 'Bagian', 13, fontBold);
    ensure(heads.length * 18 + 8);
    for (const ln of heads) {
      page.drawText(ln, { x: margin, y: y - 14, size: 13, font: fontBold, color: rgb(0.01, 0.41, 0.63) });
      y -= 18;
    }
    y -= 4;
    for (const ln of wrap(sec.body || '', 11, font)) {
      ensure(16);
      page.drawText(ln, { x: margin, y: y - 12, size: 11, font, color: rgb(0.06, 0.09, 0.16) });
      y -= 15;
    }
    y -= 14;
  }

  // Tanda tangan digital opsional di akhir dokumen.
  const signatureDataUrl = typeof report.signature === 'string' ? report.signature.trim() : '';
  if (signatureDataUrl && /^data:image\//.test(signatureDataUrl)) {
    try {
      const [meta, b64] = signatureDataUrl.split(',');
      const mime = (meta.match(/^data:([^;]+)/)?.[1] || '').toLowerCase();
      if (b64) {
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        let image = null;
        if (mime === 'image/png') image = await pdfDoc.embedPng(bytes);
        else if (mime === 'image/jpeg' || mime === 'image/jpg') image = await pdfDoc.embedJpg(bytes);
        if (image) {
          const maxH = 60;
          const scale = Math.min(maxH / image.height, maxH / image.width, 1);
          const w = Math.max(1, Math.round(image.width * scale));
          const h = Math.max(1, Math.round(image.height * scale));
          ensure(h + 12);
          y -= 24;
          page.drawText('Tanda tangan:', { x: margin, y: y - 12, size: 11, font: fontBold, color: rgb(0.06, 0.09, 0.16) });
          y -= 16;
          page.drawImage(image, { x: margin, y: y - h, width: w, height: h });
          y -= h + 12;
        }
      }
    } catch {
      // Abaikan tanda tangan yang tidak bisa dibaca.
    }
  }

  try { pdfDoc.setTitle(report.title || 'Dokumen'); } catch { /* noop */ }
  return pdfDoc.save();
}

function downloadBytes(bytes: Uint8Array, filename: string, mime: string) {
  const blob = new Blob([bytes as unknown as Uint8Array<ArrayBuffer>], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
