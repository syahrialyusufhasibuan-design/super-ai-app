'use client';

/**
 * Kanvas langsung — panel pratinjau hidup gaya Hyperforge:
 * grid, status bisa disunting, slot untuk srcDoc / media URL.
 */
import { useState } from 'react';
import { Maximize2, Monitor, Smartphone, Sparkles } from 'lucide-react';

interface Props {
  title?: string;
  html?: string;
  url?: string;
  emptyHint?: string;
}

export default function LiveCanvas({ title = 'Kanvas langsung', html, url, emptyHint }: Props) {
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop');
  const hasContent = !!(html || url);

  return (
    <div className="flex h-full min-h-[280px] flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0B0E17]">
      <div className="flex items-center gap-2 border-b border-white/5 px-3 py-2">
        <span className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-300">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
          {title}
        </span>
        <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300">Bisa disunting</span>
        <div className="ml-auto flex gap-1">
          <button
            onClick={() => setDevice('desktop')}
            className={`rounded p-1 ${device === 'desktop' ? 'bg-white/10 text-white' : 'text-zinc-500'}`}
            title="Layar lebar"
          >
            <Monitor className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => setDevice('mobile')}
            className={`rounded p-1 ${device === 'mobile' ? 'bg-white/10 text-white' : 'text-zinc-500'}`}
            title="Layar HP"
          >
            <Smartphone className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
      <div
        className="relative flex flex-1 items-center justify-center overflow-hidden bg-[linear-gradient(rgba(34,211,238,0.04)_1px,transparent_1px),linear-gradient(90deg,rgba(34,211,238,0.04)_1px,transparent_1px)] bg-[size:24px_24px] p-3"
      >
        {!hasContent ? (
          <div className="flex flex-col items-center gap-2 text-zinc-500">
            <Sparkles className="h-8 w-8 text-cyan-500/40" />
            <p className="text-sm">{emptyHint || 'Pratinjau hidup muncul di sini'}</p>
          </div>
        ) : (
          <div
            className={`h-full overflow-hidden rounded-lg border border-white/10 bg-white shadow-2xl transition-all ${
              device === 'mobile' ? 'w-[390px] max-w-full' : 'w-full'
            }`}
          >
            {html ? (
              <iframe title="live-canvas" className="h-full min-h-[320px] w-full" srcDoc={html} sandbox="allow-scripts allow-forms" />
            ) : (
              <iframe title="live-canvas-url" className="h-full min-h-[320px] w-full" src={url} />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
