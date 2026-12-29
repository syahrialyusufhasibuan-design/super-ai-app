'use client';

import { Cuboid } from 'lucide-react';
import StudioEngineStudio from './StudioEngineStudio';
import type { PromptSeed, Settings } from '@/lib/types';

export default function Game4DStudio({ settings, seed, onSeedApplied }: { settings: Settings; seed?: PromptSeed | null; onSeedApplied?: () => void }) {
  return (
    <StudioEngineStudio
      kind="game4d"
      settings={settings}
      seed={seed}
      onSeedApplied={onSeedApplied}
      title="Studio Game 4D"
      subtitle="Buat game teka-teki 4 lapisan dimensi yang bisa langsung dimainkan, lengkap dengan unduhan berkas HTML."
      placeholder="Brief game 4D, mis. teka-teki ruang-waktu yang bisa berpindah lapisan dimensi"
      icon={Cuboid}
      iconClass="text-cyan-400"
    />
  );
}
