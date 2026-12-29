'use client';

import { Box } from 'lucide-react';
import StudioEngineStudio from './StudioEngineStudio';
import type { PromptSeed, Settings } from '@/lib/types';

export default function Animation3DStudio({ settings, seed, onSeedApplied }: { settings: Settings; seed?: PromptSeed | null; onSeedApplied?: () => void }) {
  return (
    <StudioEngineStudio
      kind="animation3d"
      settings={settings}
      seed={seed}
      onSeedApplied={onSeedApplied}
      title="Studio Animasi 3D"
      subtitle="Buat animasi 3D real-time di kanvas yang bisa diputar, diatur, dan diunduh sebagai berkas HTML mandiri."
      placeholder="Brief animasi 3D, mis. adegan peluruhan atom bergaya sci-fi dengan kubus berputar"
      icon={Box}
      iconClass="text-indigo-400"
    />
  );
}
