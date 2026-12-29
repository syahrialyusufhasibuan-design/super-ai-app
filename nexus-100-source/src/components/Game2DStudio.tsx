'use client';

import { Gamepad2 } from 'lucide-react';
import StudioEngineStudio from './StudioEngineStudio';
import type { PromptSeed, Settings } from '@/lib/types';

export default function Game2DStudio({ settings, seed, onSeedApplied }: { settings: Settings; seed?: PromptSeed | null; onSeedApplied?: () => void }) {
  return (
    <StudioEngineStudio
      kind="game2d"
      settings={settings}
      seed={seed}
      onSeedApplied={onSeedApplied}
      title="Studio Game 2D"
      subtitle="Ubah ide jadi game platformer 2D yang benar-benar bisa dimainkan, lalu unduh sebagai satu berkas HTML mandiri."
      placeholder="Brief game 2D, mis. platformer kartun tentang petualangan kucing mengumpulkan koin"
      icon={Gamepad2}
      iconClass="text-emerald-400"
    />
  );
}
