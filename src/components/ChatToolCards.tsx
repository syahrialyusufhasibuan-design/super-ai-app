'use client';

import { Download, Globe, Image as ImageIcon, Presentation, Rocket, ExternalLink, Link2 } from 'lucide-react';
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
  /** Bila ada, tombol studio membuka aplikasi lewat appId, atau pratinjau lewat previewUrl. */
  onOpenAppStudio?: (appId: string, editUrl?: string) => void;
  /** Bila ada, tombol "Publikasikan" akan memanggil publishPwa dengan pengaturan ini. */
  publishSettings?: { netlifyToken: string; onQuota?: (ms: number) => void } | null;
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
        const adaSiteId = typeof r.siteId === 'string' && r.siteId.length > 0;
        const publishUrl = typeof r.publishUrl === 'string' && r.publishUrl.length > 0 ? r.publishUrl : null;
        const statusLabel = (() => {
          if (r.error) return null;
          if (publishUrl) return 'Terbit';
          if (adaAppId) return 'Simpan';
          return 'Belum diterbitkan';
        })();
        const statusUrl = (() => {
          if (r.error) return null;
          if (publishUrl) return publishUrl;
          if (adaAppId) return '/apps/' + r.appId;
          return null;
        })();
        const statusWarna = (() => {
          if (r.error) return 'text-amber-300';
          if (publishUrl) return 'text-emerald-300';
          if (adaAppId) return 'text-zinc-400';
          return 'text-amber-300';
        })();

        return (
          <div
            key={r.tool + '-' + i}
            className={gagal
              ? 'rounded-xl border p-3 text-xs border-amber-500/30 bg-amber-500/10 text-amber-200'
              : 'rounded-xl border p-3 text-xs border-indigo-400/25 bg-indigo-500/[0.08] text-zinc-200'}
          >
            <div className="flex items-start gap-2">
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-indigo-500/20 text-indigo-200">
                <Icon className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-zinc-100">{r.title}</p>
                <p className="mt-0.5 text-[11px] text-zinc-400">{r.summary}</p>
                {statusLabel && (
                  <div className="mt-1 flex items-center gap-1">
                    {statusUrl ? (
                      <a
                        href={statusUrl}
                        target="_blank"
                        rel="noreferrer"
                        className={"chip !text-[10px] " + statusWarna}
                      >
                        <Link2 className="inline h-3 w-3" />
                        {statusLabel}: {statusUrl}
                      </a>
                    ) : (
                      <span className={"chip !text-[10px] " + statusWarna}>
                        <Rocket className="inline h-3 w-3" /> {statusLabel}
                      </span>
                    )}
                  </div>
                )}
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
              {website && typeof r.html === 'string' && r.html.length > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    const name = typeof r.fileName === 'string' && r.fileName.length > 0 ? r.fileName : 'website.html';
                    downloadFile(name, r.html as string, 'text/html');
                  }}
                  className="rounded-lg border border-white/10 px-2 py-1 text-[10px] text-zinc-300 hover:bg-white/10"
                  title="Unduh HTML"
                >
                  <Download className="h-3 w-3" />
                </button>
              ) : null}
              {r.tool === 'slide' && typeof r.markdown === 'string' ? (
                <button
                  type="button"
                  onClick={() => {
                    const base = typeof r.fileName === 'string' && r.fileName.length > 0 ? r.fileName : 'slide';
                    const name = base.replace(/\.json$/, '.md');
                    downloadFile(name, r.markdown as string, 'text/markdown');
                  }}
                  className="rounded-lg border border-white/10 px-2 py-1 text-[10px] text-zinc-300 hover:bg-white/10"
                  title="Unduh teks slide"
                >
                  <Download className="h-3 w-3" />
                </button>
              ) : null}
              {website && onOpenAppStudio ? (
                <button
                  type="button"
                  onClick={() => {
                    const id =
                      typeof r.appId === 'string' && r.appId.length > 0
                        ? r.appId
                        : typeof r.siteId === 'string' && r.siteId.length > 0
                          ? r.siteId
                          : typeof r.previewUrl === 'string' && r.previewUrl.length > 0
                            ? r.previewUrl
                            : undefined;
                    if (!id) return;

                    if (typeof r.appId === 'string' && r.appId.length > 0) {
                      const editUrl = typeof r.editUrl === 'string' && r.editUrl.length > 0 ? r.editUrl : undefined;
                      onOpenAppStudio(id, editUrl);
                    } else if (typeof r.siteId === 'string' && r.siteId.length > 0) {
                      onOpenAppStudio(r.siteId, undefined);
                    } else {
                      // Jalankan alur studio pakai appId hasil chat, bukan hanya pratinjau.
                      const appId = typeof r.previewUrl === 'string' && r.previewUrl.length > 0 ? r.previewUrl : undefined;
                      if (appId) onOpenAppStudio(appId, undefined);
                      else window.open(r.previewUrl || '', '_blank', 'noopener');
                    }
                  }}
                  className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[10px] text-emerald-200 hover:bg-emerald-500/20"
                  title="Buka di Studio Aplikasi / Studio Kode"
                >
                  <ExternalLink className="h-3 w-3" />
                </button>
              ) : null}
              {website && publishSettings?.netlifyToken && typeof r.html === 'string' && r.html.length > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    const html = r.html as string;
                    void publishPwa({
                      name: r.title,
                      html,
                      token: publishSettings.netlifyToken,
                      siteId: typeof r.siteId === 'string' && r.siteId.length > 0 ? r.siteId : undefined,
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

            {website && typeof r.html === 'string' ? (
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
