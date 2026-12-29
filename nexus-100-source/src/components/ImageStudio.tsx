'use client';
import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Download, Images, Loader2, RefreshCw, Shuffle, Sparkles, Trash2, Wand2 } from 'lucide-react';
import { IMAGE_STYLES, RATIOS, downloadImageUrl, seedOfProxy, splitImagePrompts } from '@/lib/media';
import { genImageOne } from '@/lib/client';
import { promptDariLampiran } from '@/lib/attachment-prompt';
import { useWorkspaceAiAttachments, WorkspaceAttachmentDock } from './WorkspaceAttachments';
import { useStudioSendResult } from './SendToServiceBar';
import { addGallery, loadGallery, removeGallery, saveGallery, type GalleryItem } from '@/lib/gallery';
import { useStudioUndo } from '@/lib/studio-undo';
import { usePromptSeed } from '@/lib/hooks';
import type { PromptSeed, Settings } from '@/lib/types';

interface Shot {
  id: string;
  url: string;
  prompt: string;
  ratio: string;
}

const IDEAS = [
  'Poster festival kuliner Nusantara, gaya retro travel, warna hangat',
  'Foto produk kopi susu gelas kaca, studio light, latar krem, sangat detail',
  'Gedung pemerintahan modern tropis dengan taman hijau, drone view, pagi berkabut',
  'Ikon aplikasi: otak bercahaya dengan sirkuit, flat vector, latar gelap',
];

export default function ImageStudio({
  settings,
  onQuota,
  seed,
  onSeedApplied,
}: {
  settings: Settings;
  onQuota: (ms: number) => void;
  seed?: PromptSeed | null;
  onSeedApplied?: () => void;
}) {
  usePromptSeed(seed, (t) => setPrompt(t), onSeedApplied);
  const { attachments: lampiran, errors: lampiranErrors } = useWorkspaceAiAttachments();
  const [prompt, setPrompt] = useState('');
  const [splitSubjects, setSplitSubjects] = useState(true);
  const [style, setStyle] = useState('photo');
  const [ratio, setRatio] = useState('1:1');
  const [count, setCount] = useState(2);
  const [shots, setShots] = useState<Shot[]>([]);
  const [gallery, setGallery] = useState<GalleryItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(0);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [fails, setFails] = useState<{ slot: number; msg: string; prompt: string; seed?: number }[]>([]);
  // Gambar yang URL-nya pernah rusak dicoba lagi dengan penanda waktu; tanpa ini pengguna
  // hanya melihat kotak kosong sementara antrean penyedia sebenarnya sudah longgar.
  const [reload, setReload] = useState<Record<string, number>>({});
  const { pushUndo } = useStudioUndo();

  useStudioSendResult({
    studio: 'image',
    title: `Gambar: ${prompt.slice(0, 80) || 'Studio Gambar'}`,
    brief: prompt.slice(0, 4000),
    fileName: 'gambar-studio.json',
    mime: 'application/json',
    content: shots.length
      ? JSON.stringify({ prompt, style, ratio, images: shots.map((s) => ({ prompt: s.prompt, ratio: s.ratio, url: s.url })) }, null, 2)
      : '',
  });

  useEffect(() => {
    setGallery(loadGallery());
  }, []);

  const plannedPrompts = useMemo(() => {
    const clean = prompt.trim();
    if (!clean) return [];
    return (splitSubjects ? splitImagePrompts(clean) : [clean]).slice(0, 12);
  }, [prompt, splitSubjects]);
  const maxCount = plannedPrompts.length > 1 ? Math.max(1, Math.floor(12 / plannedPrompts.length)) : 12;
  const plannedTotal = Math.min(12, plannedPrompts.length * count);

  useEffect(() => {
    setCount((value) => Math.min(value, maxCount));
  }, [maxCount]);

  const hapusGaleri = (id: string) => {
    const previous = gallery;
    setGallery(removeGallery(id));
    pushUndo('Gambar dikeluarkan dari galeri', () => {
      saveGallery(previous);
      setGallery(previous);
    });
  };

  const srcOf = (s: { id: string; url: string }) => {
    const n = reload[s.id];
    return n ? `${s.url}${s.url.includes('?') ? '&' : '?'}r=${n}` : s.url;
  };

  const generate = async () => {
    if (!prompt.trim() && !lampiran.length) return setError('Tulis deskripsi gambar atau pilih lampiran dulu.');
    if (lampiranErrors.length) return setError(lampiranErrors.join('\n'));
    setBusy(true);
    setError('');
    setNote('');
    setDone(0);
    setShots([]);
    setFails([]);
    const collected: Shot[] = [];
    const failed: { slot: number; msg: string; prompt: string }[] = [];
    let promptAktif = prompt;
    try {
      promptAktif = await promptDariLampiran(prompt, lampiran, {
        mode: 'image',
        settings,
        instruksi: `Baca gambar acuan dan ubah deskripsi menjadi prompt pembuatan gambar yang kaya detail. Gaya ${style}, rasio ${ratio}. Jangan mengaku bisa menyalin gambar secara identik. Jangan menambah atau mengarang subjek, jenis kelamin, jumlah orang, atau objek yang tidak diminta. Jika pengguna meminta beberapa subjek sebagai gambar terpisah, tulis satu prompt per baris dan jangan menggabungkannya dalam satu adegan.`,
        onNote: setNote,
      });
    } catch (e) {
      const err = e as Error & { retryAfterMs?: number };
      if (err.retryAfterMs) onQuota(err.retryAfterMs);
      setError(err.message);
      setBusy(false);
      return;
    }

    const prompts = (splitSubjects ? splitImagePrompts(promptAktif) : [promptAktif.trim()]).filter(Boolean).slice(0, 12);
    const jobs = prompts
      .flatMap((text) => Array.from({ length: count }, (_, variant) => ({ prompt: text, variant: variant + 1 })))
      .slice(0, 12);
    if (!jobs.length) {
      setError('Prompt masih kosong setelah diproses.');
      setBusy(false);
      return;
    }

    for (let i = 0; i < jobs.length; i++) {
      const job = jobs[i];
      let attempt = 0;
      for (;;) {
        try {
          const res = await genImageOne({ prompt: job.prompt, style, ratio }, settings);
          collected.push({ id: `${res.seed}-${i}`, url: res.url, prompt: job.prompt, ratio });
          setShots([...collected]);
          setDone(i + 1);
          setGallery(addGallery({ url: res.url, prompt: job.prompt, seed: res.seed, ratio }));
          const label = prompts.length > 1 ? `${job.prompt.slice(0, 42)} · variasi ${job.variant}` : `gambar ke-${i + 1}`;
          if (res.catatan) setNote(`${res.catatan} (${label})`);
          else if (res.waitedMs > 1000) setNote(`Menunggu antrean gratis ${Math.round(res.waitedMs / 1000)} detik untuk ${label}.`);
          break;
        } catch (e) {
          const err = e as Error & { retryAfterMs?: number };
          if (err.retryAfterMs && attempt < 3) {
            attempt += 1;
            const wait = Math.min(err.retryAfterMs, 90_000);
            setNote(`Antrean kuota gratis: menunggu ${Math.round(wait / 1000)} detik lalu mencoba ulang gambar ke-${i + 1}.`);
            await new Promise((r) => setTimeout(r, wait + 500));
            continue;
          }
          if (err.retryAfterMs) onQuota(err.retryAfterMs);
          failed.push({ slot: i + 1, msg: err.message, prompt: job.prompt });
          setFails([...failed]);
          break;
        }
      }
    }
    if (!collected.length) {
      setError(failed.length ? `Semua ${jobs.length} gambar gagal. ${failed[0].msg}` : 'Belum ada gambar yang jadi, coba lagi sebentar.');
    } else if (failed.length) {
      setError(`${collected.length} dari ${jobs.length} gambar jadi — ${failed.map((f) => `gambar ${f.slot}: ${f.msg}`).join('; ')}`);
    }
    setBusy(false);
  };

  /** Mengulang satu slot yang gagal saja, lengkap dengan antrean kuota yang sama seperti batch. */
  const retrySlot = async (slot: number) => {
    setBusy(true);
    setError('');
    const promptAktif = fails.find((item) => item.slot === slot)?.prompt || prompt;
    let attempt = 0;
    for (;;) {
      try {
        const res = await genImageOne({ prompt: promptAktif, style, ratio }, settings);
        setShots((prev) => [...prev, { id: `${res.seed}-r${slot}`, url: res.url, prompt: promptAktif, ratio }]);
        setGallery(addGallery({ url: res.url, prompt: promptAktif, seed: res.seed, ratio }));
        setFails((prev) => prev.filter((f) => f.slot !== slot));
        setNote(res.catatan ?? (res.waitedMs > 1000 ? `Gambar ${slot} jadi setelah menunggu ${Math.round(res.waitedMs / 1000)} detik.` : ''));
        break;
      } catch (e) {
        const err = e as Error & { retryAfterMs?: number };
        if (err.retryAfterMs && attempt < 3) {
          attempt += 1;
          const wait = Math.min(err.retryAfterMs, 90_000);
          setNote(`Antrean kuota gratis: menunggu ${Math.round(wait / 1000)} detik untuk gambar ${slot}.`);
          await new Promise((r) => setTimeout(r, wait + 500));
          continue;
        }
        if (err.retryAfterMs) onQuota(err.retryAfterMs);
        setFails((prev) => prev.map((f) => (f.slot === slot ? { ...f, msg: err.message } : f)));
        break;
      }
    }
    setBusy(false);
  };

  const enrich = async () => {
    if (!prompt.trim() && !lampiran.length) return;
    setBusy(true);
    setError('');
    try {
      const text = await promptDariLampiran(prompt, lampiran, {
        mode: 'image',
        settings,
        instruksi: `Perhalus prompt gambar dengan komposisi, pencahayaan, tekstur, dan detail visual. Gaya ${style}, rasio ${ratio}. Jangan mengaku image-to-image. Jangan menambah atau mengarang subjek, jenis kelamin, jumlah orang, atau objek yang tidak diminta. Jika pengguna meminta beberapa subjek sebagai gambar terpisah, tulis satu prompt per baris dan jangan menggabungkannya dalam satu adegan.`,
        onNote: setNote,
      });
      if (text && !lampiran.some((item) => item.text)) setPrompt(text);
    } catch (e) {
      const err = e as Error & { retryAfterMs?: number };
      if (err.retryAfterMs) onQuota(err.retryAfterMs);
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  /** Variasi lewat POST: server yang mengantre dan menyimpan hasilnya, jadi browser tidak menggantung di antrean. */
  const vary = async (s: Shot) => {
    const seed = seedOfProxy(s.url);
    setBusy(true);
    setError('');
    try {
      const res = await genImageOne({ prompt: s.prompt, style, ratio: s.ratio, seed: (seed ?? 0) + 7 }, settings);
      setShots((prev) => prev.map((x) => (x.id === s.id ? { ...x, url: res.url, id: `${res.seed}-${s.id}` } : x)));
      setGallery(addGallery({ url: res.url, prompt: s.prompt, seed: res.seed, ratio: s.ratio }));
      if (res.catatan) setNote(`Variasi dibuat mesin cadangan (seed diabaikan mesin itu): ${res.catatan}`);
      else if (res.waitedMs > 1000) setNote(`Variasi menunggu antrean ${Math.round(res.waitedMs / 1000)} detik.`);
    } catch (e) {
      const err = e as Error & { retryAfterMs?: number };
      if (err.retryAfterMs) onQuota(err.retryAfterMs);
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="h-full overflow-y-auto p-5">
      <WorkspaceAttachmentDock inline title="Lampiran Studio Gambar" />
      <header className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-bold text-white">
            <Images className="h-5 w-5 text-fuchsia-400" /> Studio Gambar
          </h2>
          <p className="text-sm text-zinc-400">
            Dua mesin tanpa API key: Flux (Pollinations) sebagai utama, Stable Diffusion XL (OVH) sebagai cadangan otomatis. Hasil bisa
            diunduh; Pollinations kadang menempel cap kecil. Gambar yang sudah pernah dibuat disimpan permanen di server, jadi prompt
            dan seed yang sama tidak memakai kuota lagi — bahkan setelah aplikasi dinyalakan ulang.
          </p>
        </div>
        <span className="chip">antrean diatur server · mesin berganti otomatis, tidak menunggu 45 detik untuk rasio 1:1</span>
      </header>

      <div className="glass rounded-2xl p-4">
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          rows={2}
          placeholder="Contoh: foto macro embun di daun keladi, cahaya pagi, bokeh lembut"
          className="input resize-none"
        />
        <p className="mt-2 text-[11px] text-zinc-500">
          {lampiran.length
            ? `${lampiran.length} lampiran dipakai sebagai acuan. Mesin gambar menerima prompt turunannya; ini bukan image-to-image.`
            : 'Satu baris atau pemisah | = satu gambar. Untuk daftar subjek lain, tiap subjek dipisahkan agar tidak menjadi satu gambar gabungan.'}
        </p>
        <label className="mt-2 inline-flex items-center gap-2 text-[11px] text-zinc-400">
          <input type="checkbox" checked={splitSubjects} onChange={(e) => setSplitSubjects(e.target.checked)} className="accent-fuchsia-500" />
          Pisahkan otomatis pasangan subjek seperti “anak laki-laki dan anak perempuan”
        </label>
        {plannedPrompts.length > 1 && (
          <p className="mt-2 text-[11px] text-fuchsia-200">
            {plannedPrompts.length} prompt terpisah · rencana {plannedTotal} gambar (maksimal 12 per batch).
          </p>
        )}
        <div className="mt-2 flex flex-wrap gap-1.5">
          {IDEAS.map((s) => (
            <button key={s} onClick={() => setPrompt(s)} className="chip hover:border-fuchsia-500/50 hover:text-fuchsia-200">
              {s.slice(0, 34)}…
            </button>
          ))}
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block text-xs text-zinc-400">
            Gaya
            <select value={style} onChange={(e) => setStyle(e.target.value)} className="input mt-1">
              {IMAGE_STYLES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs text-zinc-400">
            Rasio
            <select value={ratio} onChange={(e) => setRatio(e.target.value)} className="input mt-1">
              {RATIOS.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs text-zinc-400">
            {plannedPrompts.length > 1 ? 'Variasi per prompt' : 'Jumlah'}: {count}
            <input type="range" min={1} max={maxCount} value={count} onChange={(e) => setCount(Number(e.target.value))} className="mt-3 w-full accent-fuchsia-500" />
          </label>
          <div className="flex items-end gap-2">
            <button onClick={enrich} className="btn btn-ghost flex-1" title="Perhalus prompt memakai LLM">
              <Wand2 className="h-4 w-4" /> Perkaya
            </button>
            <button onClick={generate} disabled={busy} className="btn btn-primary flex-1 disabled:opacity-50">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} Buat {plannedTotal}{done ? ` · ${done}/${plannedTotal}` : ''}
            </button>
          </div>
        </div>
        {note && <p className="mt-3 text-xs text-cyan-200">{note}</p>}
        {error && <p className="mt-3 text-sm text-amber-300">{error}</p>}
      </div>

      {fails.length > 0 && (
        <div className="mt-4 rounded-2xl border border-amber-500/25 bg-amber-500/5 p-3">
          <p className="text-[12px] font-medium text-amber-200">{fails.length} gambar tidak jadi:</p>
          <ul className="mt-1.5 space-y-1">
            {fails.map((f) => (
              <li key={f.slot} className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                <span className="min-w-0 flex-1">Gambar {f.slot} · {f.prompt.slice(0, 60)}: {f.msg}</span>
                <button
                  onClick={() => retrySlot(f.slot)}
                  className="rounded-lg bg-white/10 px-2 py-1 text-zinc-200 hover:bg-white/20"
                  disabled={busy}
                  title="Buat ulang satu gambar ini saja"
                >
                  <RefreshCw className="mr-1 inline h-3 w-3" /> Coba lagi
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {shots.length > 0 && (
        <>
          <h3 className="mb-2 mt-6 text-sm font-semibold text-white">Hasil terbaru</h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {shots.map((s) => (
              <figure key={s.id} className="rise overflow-hidden rounded-2xl border border-white/10 bg-black/40">
                <div className="relative">
                  <img
                    src={srcOf(s)}
                    alt={s.prompt}
                    className="aspect-square w-full bg-white/5 object-cover"
                    onError={() => setReload((prev) => (prev[s.id] ? prev : { ...prev, [s.id]: Date.now() }))}
                  />
                  {reload[s.id] && (
                    <span className="absolute left-2 top-2 rounded-lg bg-black/70 px-2 py-1 text-[10px] text-amber-200">
                      pernah gagal dimuat — dimuat ulang
                    </span>
                  )}
                </div>
                <figcaption className="flex items-center justify-between gap-2 p-2 text-[11px] text-zinc-400">
                  <span className="truncate">
                    {s.ratio} · {s.prompt.slice(0, 24)}
                  </span>
                  <div className="flex items-center gap-1">
                    <button onClick={() => vary(s)} title="Coba seed lain" className="rounded-lg bg-white/10 px-2 py-1 text-zinc-200 hover:bg-white/20">
                      <Shuffle className="h-3.5 w-3.5" />
                    </button>
                    <button onClick={() => downloadImageUrl(s.url, `superai-${Date.now()}.png`)} title="Unduh" className="rounded-lg bg-white/10 px-2 py-1 text-zinc-200 hover:bg-white/20">
                      <Download className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </figcaption>
              </figure>
            ))}
          </div>
        </>
      )}

      {gallery.length > 0 && (
        <>
          <div className="mb-2 mt-6 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-white">Galeri perangkat ({gallery.length})</h3>
            <span className="text-[11px] text-zinc-500">Bisa dipakai lagi di Studio Video tanpa menunggu antrean</span>
          </div>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-8">
            {gallery.slice(0, 24).map((g) => (
              <div key={g.id} className="group relative overflow-hidden rounded-xl border border-white/10 bg-black/40">
                <img
                  src={srcOf(g)}
                  alt={g.prompt}
                  className="aspect-square w-full object-cover bg-white/5"
                  title={g.prompt}
                  onError={() => setReload((prev) => (prev[g.id] ? prev : { ...prev, [g.id]: Date.now() }))}
                />
                <button
                  onClick={() => hapusGaleri(g.id)}
                  className="absolute right-1 top-1 rounded-lg bg-black/70 p-1 text-zinc-300 opacity-0 transition group-hover:opacity-100 hover:text-rose-400"
                  title="Hapus dari galeri"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        </>
      )}

      {!shots.length && !busy && <p className="mt-10 text-center text-sm text-zinc-500">Hasil gambar muncul di sini. Tekan Buat untuk mendapat seed baru.</p>}
    </section>
  );
}
