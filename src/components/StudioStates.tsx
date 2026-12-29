'use client';

import { Loader2, Sparkles } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

/** Status memuat yang jelas: spinner + label + bar berdenyut. */
export function StudioLoading({ label, color = 'text-indigo-400' }: { label: string; color?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="mt-4 flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.02] p-4"
    >
      <Loader2 className={`h-4 w-4 shrink-0 animate-spin ${color}`} />
      <div className="min-w-0 flex-1">
        <p className="text-[12px] font-medium text-zinc-200">{label}</p>
        <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-white/5">
          <div className="h-full w-1/2 animate-pulse rounded-full bg-gradient-to-r from-indigo-500/60 to-cyan-400/60" />
        </div>
      </div>
    </div>
  );
}

/** Status kosong: jelaskan kenapa kosong dan langkah berikutnya. */
export function StudioEmpty({
  title,
  hint,
  icon: Icon = Sparkles,
}: {
  title: string;
  hint: string;
  icon?: LucideIcon;
}) {
  return (
    <div className="mt-4 rounded-xl border border-dashed border-white/10 bg-white/[0.015] p-6 text-center">
      <Icon className="mx-auto h-6 w-6 text-zinc-600" />
      <p className="mt-2 text-[12.5px] font-medium text-zinc-300">{title}</p>
      <p className="mx-auto mt-1 max-w-md text-[11px] leading-relaxed text-zinc-500">{hint}</p>
    </div>
  );
}
