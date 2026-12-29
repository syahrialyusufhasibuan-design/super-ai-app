'use client';

import { Boxes } from 'lucide-react';
import StudioEngineStudio from './StudioEngineStudio';
import type { PromptSeed, Settings } from '@/lib/types';

export default function Animation4DStudio({ settings, seed, onSeedApplied }: { settings: Settings; seed?: PromptSeed | null; onSeedApplied?: () => void }) {
  return (
    <StudioEngineStudio
      kind="animation4d"
      settings={settings}
      seed={seed}
      onSeedApplied={onSeedApplied}
      title="Studio Animasi 4D"
      subtitle="Buat animasi tesseract 4D real-time yang berputar di empat dimensi, lalu unduh sebagai satu berkas HTML."
      placeholder="Brief animasi 4D, mis. instalasi ruang waktu untuk pameran seni interaktif"
      icon={Boxes}
      iconClass="text-violet-400"
    />
  );
}
