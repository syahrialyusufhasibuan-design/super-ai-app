'use client';

import { useRef, useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { buildStudioPreset, parseStudioPresetDetailed, presetFileName, PRESET_MAX_BYTES, type StudioPreset } from '@/lib/studio-save';
import { download } from '@/lib/store';

/** Satu bilah preset bersama: Simpan mengekspor berkas JSON, Muat mengimpornya. */
export default function StudioPresetBar({
  studio,
  defaultName,
  values,
  result,
  onApply,
}: {
  studio: string;
  defaultName: string;
  values: Record<string, string>;
  result?: string;
  onApply: (preset: StudioPreset) => void;
}) {
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const simpan = () => {
    const preset = buildStudioPreset(studio, name.trim() || defaultName, values, result);
    if (!preset) return setNote('Isi nama preset terlebih dahulu.');
    download(presetFileName(preset), JSON.stringify(preset, null, 2), 'application/json');
    setNote(`Preset "${preset.name}" diekspor.`);
  };

  const impor = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (f.size > PRESET_MAX_BYTES) {
      return setNote(`Berkas preset terlalu besar (maks. ${Math.round(PRESET_MAX_BYTES / 1024)} KB).`);
    }
    const hasil = parseStudioPresetDetailed(await f.text(), studio, f.size);
    if (!hasil.ok) return setNote(hasil.error);
    onApply(hasil.preset);
    setNote(`Preset "${hasil.preset.name}" dimuat.`);
  };

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-black/20 p-2">
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder={`Nama preset (bawaan: ${defaultName})`}
        className="w-52 rounded-lg border border-white/10 bg-black/30 p-2 text-xs text-zinc-100"
      />
      <button onClick={simpan} className="btn btn-ghost text-xs">
        <Download className="h-3.5 w-3.5" /> Simpan
      </button>
      <button onClick={() => fileRef.current?.click()} className="btn btn-ghost text-xs">
        <Upload className="h-3.5 w-3.5" /> Muat
      </button>
      <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={(e) => void impor(e)} />
      {note && (
        <span role="status" aria-live="polite" className="text-xs text-zinc-400">
          {note}
        </span>
      )}
    </div>
  );
}
