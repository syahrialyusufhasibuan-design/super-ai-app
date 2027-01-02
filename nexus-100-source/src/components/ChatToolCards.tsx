'use client';

import { Download, Globe, Image as ImageIcon, Presentation, Rocket, ExternalLink } from 'lucide-react';
import type { ChatToolResult } from '@/lib/types';
import { downloadFile } from '@/lib/file-io';
import { downloadImageUrl } from '@/lib/media';
import { publishPwa } from '@/lib/publish';

const ICONS: Record<string, typeof ImageIcon> = {
  gambar: ImageIcon,
  slide: Presentation,
  website: Globe,
};

interface ChatToolCardsProps {
  results?: ChatToolResult[];
  /** Bila ada, tombol "Buka Studio Aplikasi" akan memanggil callback ini dengan appId. */
  onOpenAppStudio?: (appId: string) => void;
  /** Bila ada, tombol "Publikasikan" akan memanggil publishPwa dengan pengaturan ini. */
  publishSettings?: { netlifyToken: string; onQuota: (ms: number) => void } | null;
}

/** Kartu hasil aksi studio yang dipanggil dari chat (gambar, slide, website). */
export default function ChatToolCards({ results, onOpenAppStudio, publishSettings }: ChatToolCardsProps) {
  if (!results?.length) return null;
  return (
    <div className="mt-2 space-y-2">
      {results.map((r, i) => {
        const Icon = ICONS[r.tool] ?? Globe;
        const gagal = Boolean(r.error);
        const website = r.tool === 'website' && r.html;
        const adaAppId = typeof r.appId === 'string' && r.appId.length > 0;
        return (
          <div
            key={`${r.tool}-${i}`}
            className={`rounded-xl border p-3 text-xs ${
              gagal ? 'border-amber-500/30 bg-amber-500/10 text-amber-200' : 'border-indigo-400/25 bg-indigo-500/[0.08] text-zinc-200'
            }`}
          >
            <div className="flex items-start gap-2">
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-indigo-500/20 text-indigo-200">
                <Icon className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-zinc-100">{r.title}</p>
                <p className="mt-0.5 text-[11px] text-zinc-400">{r.summary}</p>
              </div>
              {r.tool === 'gambar' && r.imageUrl ? (
                <button
                  type="button"
                  onClick={() => void downloadImageUrl(r.imageUrl!, r.fileName || 'gambar.png').catch(() => undefined)}
                  className="rounded-lg border border-white/10 px-2 py-1 text-[10px] text-zinc-300 hover:bg-white/10"
                  title="Unduh gambar"
                >
                  <Download className="h-3 w-3" />
                </button>
              ) : null}
              {website && (
                <button
                  type="button"
                  onClick={() => downloadFile(r.fileName || 'website.html', r.html!, 'text/html')}
                  className="rounded-lg border border-white/10 px-2 py-1 text-[10px] text-zinc-300 hover:bg-white/10"
                  title="Unduh HTML"
                >
                  <Download className="h-3 w-3" />
                </button>
              )}
              {r.tool === 'slide' && r.markdown ? (
                <button
                  type="button"
                  onClick={() => downloadFile((r.fileName || 'slide').replace(/\.json$/, '.md'), r.markdown!, 'text/markdown')}
                  className="rounded-lg border border-white/10 px-2 py-1 text-[10px] text-zinc-300 hover:bg-white/10"
                  title="Unduh teks slide"
                >
                  <Download className="h-3 w-3" />
                </button>
              ) : null}
              {website && adaAppId && onOpenAppStudio ? (
                <button
                  type="button"
                  onClick={() => { const id = r.appId; if (id) onOpenAppStudio(id); }}
                  className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[10px] text-emerald-200 hover:bg-emerald-500/20"
                  title="Buka di Studio Aplikasi"
                >
                  <ExternalLink className="h-3 w-3" />
                </button>
              ) : null}
              {website && adaAppId && publishSettings?.netlifyToken ? (
                <button
                  type="button"
                  onClick={() => {
                    const html = r.html;
                    if (!html) return;
                    void publishPwa({
                      name: r.title,
                      html,
                      token: publishSettings.netlifyToken,
                    }).then((res) => {
                      if (res.url) {
                        window.open(res.url, '_blank', 'noopener');
                      }
                    }).catch(() => undefined);
                  }}
                  className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2 py-1 text-[10px] text-amber-200 hover:bg-amber-500/20"
                  title="Publikasikan satu klik ke HTTPS"
                >
                  <Rocket className="h-3 w-3" />
                </button>
              ) : null}
            </div>

            {r.imageUrl ? (
              <img src={r.imageUrl} alt={r.title} className="mt-2 max-h-72 w-full rounded-lg border border-white/10 object-contain" />
            ) : null}

            {r.slides?.length ? (
              <ol className="mt-2 space-y-1 pl-4 text-[11px] text-zinc-300">
                {r.slides.map((s, j) => (
                  <li key={j} className="list-decimal">
                    <span className="font-medium text-zinc-100">{s.title}</span>
                    {s.bullets.length ? <span className="text-zinc-400"> — {s.bullets.join(' · ')}</span> : null}
                  </li>
                ))}
              </ol>
            ) : null}

            {website ? (
              <details className="mt-2">
                <summary className="cursor-pointer text-[11px] text-indigo-200">Pratinjau website</summary>
                <iframe
                  title={`Pratinjau ${r.title}`}
                  srcDoc={r.html}
                  sandbox="allow-scripts"
                  className="mt-2 h-64 w-full rounded-lg border border-white/10 bg-white"
                />
              </details>
            ) : null}

            {r.tool === 'slide' && r.markdown ? (
              <details className="mt-2">
                <summary className="cursor-pointer text-[11px] text-violet-200">Buka teks slide</summary>
                <pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap rounded-lg bg-black/30 p-2 text-[11px] text-zinc-300">
                  {r.markdown}
                </pre>
              </details>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
