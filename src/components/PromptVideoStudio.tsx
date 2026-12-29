'use client';

import { useEffect, useState } from 'react';
import { Check, Clipboard, Clapperboard, Download, FileJson, Loader2, RefreshCw, ScrollText, Sparkles, Wand2 } from 'lucide-react';
import { WorkspaceAttachmentDock, useWorkspaceAiAttachments } from '@/components/WorkspaceAttachments';
import { useStudioSendResult } from '@/components/SendToServiceBar';
import { promptDariLampiran } from '@/lib/attachment-prompt';
import { summarizeLocalImages } from '@/lib/image-reference';
import { usePromptSeed } from '@/lib/hooks';
import { download } from '@/lib/store';
import { buildZip } from '@/lib/file-zip';
import {
  VIDEO_TEMPLATES,
  buildLocalVideoPrompt,
  cleanVideoPromptProject,
  loadVideoPromptProject,
  refreshVideoPromptPrompts,
  saveVideoPromptProject,
  videoPromptToHtml,
  videoPromptToMarkdown,
  videoTemplate,
  type VideoPromptProject,
  type VideoRatio,
  type VideoTemplateId,
} from '@/lib/video-prompt';
import type { PromptSeed, Settings } from '@/lib/types';

const fileSafe = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'prompt-video';

export default function PromptVideoStudio({
  settings,
  seed,
  onSeedApplied,
  onOpenAnimation,
}: {
  settings: Settings;
  seed?: PromptSeed | null;
  onSeedApplied?: () => void;
  onOpenAnimation: (prompt: string) => void;
}) {
  const [idea, setIdea] = useState('Seorang anak desa menemukan naga kecil yang tersesat di kota malam.');
  usePromptSeed(seed, setIdea, onSeedApplied);
  const { attachments: lampiran, errors: galatLampiran } = useWorkspaceAiAttachments();
  const [template, setTemplate] = useState<VideoTemplateId>('sinematik');
  const [duration, setDuration] = useState(30);
  const [sceneCount, setSceneCount] = useState(5);
  const [ratio, setRatio] = useState<VideoRatio>('16:9');
  const [style, setStyle] = useState('');
  const [characters, setCharacters] = useState('Raka: anak laki-laki, jaket merah, rambut hitam, tas kain cokelat.\nNaga: kecil, sisik hijau, mata kuning, sayap tembus pandang.');
  const [location, setLocation] = useState('Kota malam setelah hujan, lampu jalan hangat, gang sempit, atap biru, genangan air.');
  const [props, setProps] = useState('Tas kain cokelat, lentera kecil, peta lipat, anak panah berkilau.');
  const [lighting, setLighting] = useState('Lampu jalan hangat dari atas, bayangan biru, kilau air, kabut ringan.');
  const [camera, setCamera] = useState('');
  const [audio, setAudio] = useState('');
  const [negative, setNegative] = useState('no watermark, no logo, no subtitle, no caption, no character or wardrobe changes, no teleporting, no distorted anatomy, no robotic motion, no sudden camera reversal, no clipped audio');
  const [project, setProject] = useState<VideoPromptProject | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  useStudioSendResult({
    studio: 'promptvideo',
    title: project?.title || 'Studio Prompt Video',
    brief: idea.slice(0, 4000),
    fileName: `${fileSafe(project?.title || 'prompt-video')}.md`,
    mime: 'text/markdown',
    content: project ? videoPromptToMarkdown(project) : '',
  });

  useEffect(() => {
    const saved = loadVideoPromptProject();
    if (!saved) return;
    setProject(saved);
    setIdea(saved.idea);
    setTemplate(saved.template);
    setDuration(saved.duration);
    setSceneCount(saved.scenes.length);
    setRatio(saved.ratio);
    setStyle(saved.style);
    setCharacters(saved.characters);
    setLocation(saved.location);
    setProps(saved.props);
    setLighting(saved.lighting);
    setCamera(saved.camera);
    setAudio(saved.audio);
    setNegative(saved.negative);
  }, []);

  useEffect(() => {
    if (!project) return;
    try {
      saveVideoPromptProject(project);
    } catch {
      setNote('Proyek terlalu besar untuk disimpan di perangkat; ekspor JSON tetap tersedia.');
    }
  }, [project]);

  const build = async () => {
    if (!idea.trim() && !lampiran.length) return setError('Tulis ide video atau pilih lampiran dahulu.');
    setBusy(true);
    setError('');
    setNote(galatLampiran.map((item) => `Lampiran dilewati: ${item}`).join('\n'));
    try {
      const teks = lampiran.filter((item) => item.text);
      const gambar = lampiran.filter((item) => !item.text && item.dataUrl.startsWith('data:image/'));
      const bahan = await promptDariLampiran(idea, teks, {
        mode: 'video', settings,
        instruksi: 'Gunakan dokumen sebagai bahan cerita, tokoh, lokasi, atau detail visual. Jangan mengarang fakta.',
      });
      const ringkas = await summarizeLocalImages(gambar);
      const next = buildLocalVideoPrompt({
        idea: [bahan, ringkas].filter(Boolean).join('\n\n'), template, duration, ratio, sceneCount,
        style, characters, location, props, lighting, camera, audio, negative,
      });
      setProject(next);
      setNote(`Continuity Bible dan ${next.scenes.length} prompt adegan siap. Tidak ada model video eksternal yang dipanggil.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const updateProject = (patch: Partial<VideoPromptProject>) => setProject((now) => now ? refreshVideoPromptPrompts({ ...now, ...patch, updatedAt: Date.now() }) : now);
  const updateScene = (index: number, patch: Partial<VideoPromptProject['scenes'][number]>) => setProject((now) => {
    if (!now) return now;
    const next = { ...now, scenes: now.scenes.map((scene, i) => i === index ? { ...scene, ...patch } : scene), updatedAt: Date.now() };
    return 'prompt' in patch ? next : refreshVideoPromptPrompts(next);
  });

  const salin = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setNote(`${label} disalin ke papan klip.`);
    } catch {
      setError('Papan klip tidak diizinkan browser. Gunakan ekspor Markdown atau HTML.');
    }
  };

  const eksporZip = async () => {
    if (!project) return;
    setBusy(true);
    try {
      const enc = new TextEncoder();
      const bytes = await buildZip([
        { path: 'proyek.json', data: enc.encode(JSON.stringify(project, null, 2)) },
        { path: 'prompt-video.md', data: enc.encode(videoPromptToMarkdown(project)) },
        { path: 'prompt-video.html', data: enc.encode(videoPromptToHtml(project)) },
      ]);
      download(`${fileSafe(project.title)}-prompt-video.zip`, new Blob([bytes as unknown as BlobPart], { type: 'application/zip' }));
      setNote('ZIP berisi JSON, Markdown, dan HTML siap-buka.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const info = project ? videoTemplate(project.template) : videoTemplate(template);

  return (
    <section className="flex h-full min-h-0 flex-col bg-[#090B10]">
      <WorkspaceAttachmentDock inline title="Lampiran Studio Prompt Video" />
      <div className="min-h-0 flex-1 overflow-y-auto p-4 md:p-5">
        <div className="mx-auto max-w-7xl">
          <header className="mb-4">
            <h2 className="flex items-center gap-2 text-xl font-bold text-white"><ScrollText className="h-5 w-5 text-amber-300" /> Studio Prompt Video</h2>
            <p className="mt-1 max-w-3xl text-sm text-zinc-400">Ubah satu ide menjadi Continuity Bible dan prompt per adegan yang siap dipakai di model video pilihanmu. Berjalan lokal; tidak memanggil Seedance, Veo, atau Google Flow.</p>
          </header>

          <div className="glass rounded-2xl p-4">
            <textarea value={idea} onChange={(e) => setIdea(e.target.value)} rows={3} className="input resize-none" placeholder="Cerita inti, tokoh, lokasi, hasil akhir, dan hal yang wajib dipertahankan…" />
            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {VIDEO_TEMPLATES.map((item) => (
                <button key={item.id} onClick={() => setTemplate(item.id)} className={`rounded-xl border p-3 text-left transition ${template === item.id ? 'border-amber-400/60 bg-amber-500/10 ring-1 ring-amber-400/20' : 'border-white/10 bg-black/20 hover:border-white/20'}`}>
                  <span className="block text-sm font-semibold text-zinc-100">{item.label}</span>
                  <span className="mt-0.5 block text-[10px] text-zinc-500">{item.short}</span>
                </button>
              ))}
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="text-xs text-zinc-400">Durasi total: {duration} detik<input type="range" min={5} max={120} step={5} value={duration} onChange={(e) => setDuration(Number(e.target.value))} className="mt-3 w-full accent-amber-400" /></label>
              <label className="text-xs text-zinc-400">Jumlah adegan: {sceneCount}<input type="range" min={2} max={12} value={sceneCount} onChange={(e) => setSceneCount(Number(e.target.value))} className="mt-3 w-full accent-amber-400" /></label>
              <label className="text-xs text-zinc-400">Rasio<select value={ratio} onChange={(e) => setRatio(e.target.value as VideoRatio)} className="input mt-1"><option value="16:9">Lanskap 16:9</option><option value="9:16">Vertikal 9:16</option><option value="1:1">Persegi 1:1</option></select></label>
              <div className="flex items-end"><button onClick={build} disabled={busy} className="btn btn-primary w-full disabled:opacity-50">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />} Susun prompt video</button></div>
            </div>
            <div className="mt-3 grid gap-3 lg:grid-cols-2">
              <label className="text-xs text-zinc-400">Gaya visual<textarea value={style} onChange={(e) => setStyle(e.target.value)} rows={2} className="input mt-1 resize-none text-xs" placeholder={info.visual} /></label>
              <label className="text-xs text-zinc-400">Karakter — ciri yang tidak boleh berubah<textarea value={characters} onChange={(e) => setCharacters(e.target.value)} rows={2} className="input mt-1 resize-none text-xs" /></label>
              <label className="text-xs text-zinc-400">Lokasi & lingkungan<textarea value={location} onChange={(e) => setLocation(e.target.value)} rows={2} className="input mt-1 resize-none text-xs" /></label>
              <label className="text-xs text-zinc-400">Properti penting<textarea value={props} onChange={(e) => setProps(e.target.value)} rows={2} className="input mt-1 resize-none text-xs" /></label>
              <label className="text-xs text-zinc-400">Pencahayaan<textarea value={lighting} onChange={(e) => setLighting(e.target.value)} rows={2} className="input mt-1 resize-none text-xs" /></label>
              <label className="text-xs text-zinc-400">Bahasa kamera<textarea value={camera} onChange={(e) => setCamera(e.target.value)} rows={2} className="input mt-1 resize-none text-xs" placeholder={info.camera} /></label>
              <label className="text-xs text-zinc-400">Desain audio<textarea value={audio} onChange={(e) => setAudio(e.target.value)} rows={2} className="input mt-1 resize-none text-xs" placeholder={info.audio} /></label>
              <label className="text-xs text-zinc-400">Batasan / negative prompt<textarea value={negative} onChange={(e) => setNegative(e.target.value)} rows={2} className="input mt-1 resize-none text-xs" /></label>
            </div>
            {note && <p className="mt-3 whitespace-pre-line rounded-xl border border-amber-500/20 bg-amber-500/5 p-3 text-[11px] leading-relaxed text-amber-100">{note}</p>}
            {error && <p className="mt-3 rounded-xl border border-rose-500/25 bg-rose-500/10 p-3 text-xs text-rose-200">{error}</p>}
          </div>

          {project && (
            <>
              <div className="mt-4 glass rounded-2xl p-4">
                <div className="grid gap-3 lg:grid-cols-[1fr_1.4fr]">
                  <label className="text-xs text-zinc-400">Judul proyek<input value={project.title} onChange={(e) => updateProject({ title: e.target.value })} className="input mt-1" /></label>
                  <label className="text-xs text-zinc-400">Ide inti<textarea value={project.idea} onChange={(e) => updateProject({ idea: e.target.value })} rows={2} className="input mt-1 resize-none" /></label>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <span className="chip">{info.label}</span><span className="chip">{project.duration} detik</span><span className="chip">{project.ratio}</span><span className="chip">{project.scenes.length} adegan</span>
                  <button onClick={() => { if (project) setProject(refreshVideoPromptPrompts(project)); setNote('Semua prompt disegarkan dari Continuity Bible terbaru.'); }} className="btn btn-ghost !py-1.5 text-xs"><RefreshCw className="h-3.5 w-3.5" /> Segarkan semua prompt</button>
                  <button onClick={() => salin(project.scenes.map((scene) => scene.prompt).join('\n\n'), 'Semua prompt')} className="btn btn-ghost !py-1.5 text-xs"><Clipboard className="h-3.5 w-3.5" /> Salin semua</button>
                  <button onClick={() => onOpenAnimation(project.idea)} className="btn btn-ghost !py-1.5 text-xs"><Clapperboard className="h-3.5 w-3.5" /> Buka di Studio Animasi</button>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                <button onClick={() => download(`${fileSafe(project.title)}.json`, JSON.stringify(project, null, 2), 'application/json')} className="btn btn-ghost !py-1.5 text-xs"><FileJson className="h-3.5 w-3.5" /> JSON</button>
                <button onClick={() => download(`${fileSafe(project.title)}.md`, videoPromptToMarkdown(project), 'text/markdown')} className="btn btn-ghost !py-1.5 text-xs"><Download className="h-3.5 w-3.5" /> Markdown</button>
                <button onClick={() => download(`${fileSafe(project.title)}.html`, videoPromptToHtml(project), 'text/html')} className="btn btn-ghost !py-1.5 text-xs"><Sparkles className="h-3.5 w-3.5" /> HTML mandiri</button>
                <button onClick={eksporZip} disabled={busy} className="btn btn-primary !py-1.5 text-xs disabled:opacity-40"><Download className="h-3.5 w-3.5" /> ZIP proyek</button>
              </div>

              <div className="mt-4 grid gap-3 xl:grid-cols-2">
                {project.scenes.map((scene, index) => (
                  <article key={index} className="rounded-2xl border border-white/10 bg-[#0d121c] p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <input value={scene.beat} onChange={(e) => updateScene(index, { beat: e.target.value })} className="min-w-0 flex-1 bg-transparent text-sm font-semibold text-white outline-none" aria-label={`Nama adegan ${index + 1}`} />
                      <span className="text-[10px] text-zinc-500">{scene.start}–{scene.end}s</span>
                      <button onClick={() => salin(scene.prompt, `Prompt adegan ${index + 1}`)} className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10" title="Salin prompt"><Clipboard className="h-3.5 w-3.5" /></button>
                    </div>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      <label className="text-[10px] text-zinc-500">Aksi<textarea value={scene.action} onChange={(e) => updateScene(index, { action: e.target.value })} rows={2} className="input mt-1 resize-none text-[11px]" /></label>
                      <label className="text-[10px] text-zinc-500">Kamera<textarea value={scene.camera} onChange={(e) => updateScene(index, { camera: e.target.value })} rows={2} className="input mt-1 resize-none text-[11px]" /></label>
                      <label className="text-[10px] text-zinc-500">Dialog<textarea value={scene.dialogue} onChange={(e) => updateScene(index, { dialogue: e.target.value })} rows={2} className="input mt-1 resize-none text-[11px]" /></label>
                      <label className="text-[10px] text-zinc-500">Audio<textarea value={scene.audio} onChange={(e) => updateScene(index, { audio: e.target.value })} rows={2} className="input mt-1 resize-none text-[11px]" /></label>
                    </div>
                    <label className="mt-2 block text-[10px] text-zinc-500">END FRAME<textarea value={scene.endFrame} onChange={(e) => updateScene(index, { endFrame: e.target.value })} rows={2} className="input mt-1 resize-none text-[11px]" /></label>
                    <label className="mt-2 block text-[10px] text-zinc-500">Prompt mandiri<textarea value={scene.prompt} onChange={(e) => updateScene(index, { prompt: e.target.value })} rows={7} className="input mt-1 resize-y font-mono text-[10px] leading-relaxed" /></label>
                  </article>
                ))}
              </div>

              <div className="mt-4 glass rounded-2xl p-4">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-white"><Check className="h-4 w-4 text-emerald-300" /> Checklist sebelum generate</h3>
                <div className="mt-2 grid gap-2 text-[11px] text-zinc-400 sm:grid-cols-2 lg:grid-cols-3">
                  {['Identitas wajah, pakaian, dan aksesori tokoh konsisten', 'Lokasi, properti, cuaca, dan waktu tidak berubah tanpa alasan', 'END FRAME tiap adegan menjadi awal adegan berikutnya', 'Gerak kamera dan arah tokoh masuk akal', 'Dialog hanya memakai teks yang memang diminta', 'Audio bersih, tidak terpotong, dan volume konsisten', 'Tidak ada watermark, logo, subtitle, atau caption', 'Klaim produk/fakta tidak melebihi bahan sumber'].map((item) => <p key={item} className="flex gap-2"><span className="text-emerald-300">□</span>{item}</p>)}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
