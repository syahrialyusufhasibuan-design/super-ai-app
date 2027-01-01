'use client';

/**
 * Dasbor — pusat kendali: peluncur cepat, telemetri mesin nyata (dari /api/status),
 * dan artefak terakhir yang dibuat di perangkat ini.
 */
import { useEffect, useMemo, useState } from 'react';
import {Activity, Archive, ArrowRight, Blocks, Bot, BrainCircuit, Check, Clapperboard, Code, Crown, Database, FileCog, FileStack, FileText, Film, Folder, Image as ImageIcon, ImagePlus, LayoutGrid, Loader2, Mail, MessagesSquare, Mic, Music2, PenTool, Presentation, ScrollText, Search, Sparkles, Stethoscope, Zap} from 'lucide-react';
import type { Tab } from './Sidebar';
import { loadConversations } from '@/lib/store';
import { initIntegration } from '@/lib/integration-hub';
import { loadApps } from '@/lib/apps';
import { loadGallery } from '@/lib/gallery';
import { loadReports } from '@/lib/reports-store';
import { loadAnimationProject } from '@/lib/animation';
import { filmGenre, loadFilmProject } from '@/lib/film';
import { MODES } from '@/lib/modes';
import type { StatusResult } from '@/lib/client';
import type { PlanId } from '@/lib/types';
import { FITUR_GRATIS, FITUR_PRO, HARGA_PRO, PERIODE_PRO, PERBANDINGAN_PAKET, riwayatKuotaAi, type RiwayatKuota } from '@/lib/plan';
import { useAiQuota } from '@/lib/hooks';
import { sapaanHangat } from '@/lib/human-tone';

const JUMLAH_MODE = MODES.filter((m) => m.kind === 'chat').length;

interface HasilCariArsip {
  folder: string;
  path: string;
  baris: number;
  cuplikan: string;
}

const LABEL_ARSIP: Record<string, string> = {
  cdocx: 'Studio cdocx',
  Qoder: 'Studio Qoder',
  Gameku_Retro_SNES: 'Studio Gameku Retro SNES',
  'tekken-3-recompiled-2-1': 'Studio Tekken 3 Recompiled',
};

const TAB_ARSIP: Record<string, Tab> = {
  cdocx: 'arsipcdocx',
  Qoder: 'arsipqoder',
  Gameku_Retro_SNES: 'arsipgameku',
  'tekken-3-recompiled-2-1': 'arsiptekken',
};

const LAUNCHERS: { id: Tab; title: string; desc: string; icon: typeof MessagesSquare; accent: string }[] = [
  { id: 'catalog', title: '1.100.000 Studio', desc: '100 bidang · 100 jenis karya · 110 macam · buka satu klik', icon: LayoutGrid, accent: 'from-violet-500/20 to-violet-500/5 text-violet-300' },
  { id: 'chat', title: 'Chat & Agen', desc: `${JUMLAH_MODE} mode ahli, Super Mode multi-model, tanpa kunci`, icon: MessagesSquare, accent: 'from-sky-500/20 to-sky-500/5 text-sky-300' },
  { id: 'app', title: 'Studio Aplikasi', desc: 'Prompt → aplikasi HTML lengkap + pratinjau hidup', icon: Blocks, accent: 'from-teal-500/20 to-teal-500/5 text-teal-300' },
  { id: 'coder', title: 'Qoder Agent · Agen Super', desc: 'Rencana, tulis berkas, jalankan, uji, perbaiki bug, cek keamanan', icon: Bot, accent: 'from-lime-500/20 to-lime-500/5 text-lime-300' },
  { id: 'aicode', title: 'Studio Kode AI', desc: 'Editor kode + asisten AI ala Cursor', icon: Code, accent: 'from-indigo-500/20 to-indigo-500/5 text-indigo-300' },
  { id: 'health', title: 'Periksa & Perbaiki', desc: 'Probe mandiri + AI penambal kerusakan', icon: Stethoscope, accent: 'from-teal-500/20 to-teal-500/5 text-teal-300' },
  { id: 'reason', title: 'Reason Lab', desc: 'Rencana + kode yang dijalankan sebagai verifier', icon: BrainCircuit, accent: 'from-yellow-500/20 to-yellow-500/5 text-yellow-300' },
  { id: 'design', title: 'Studio Desain', desc: 'Cetak biru token, layar, dan kontras terukur', icon: PenTool, accent: 'from-fuchsia-500/20 to-fuchsia-500/5 text-fuchsia-300' },
  { id: 'image', title: 'Studio Gambar', desc: 'Teks jadi gambar, varian, unduhan batch', icon: ImageIcon, accent: 'from-fuchsia-500/20 to-fuchsia-500/5 text-fuchsia-300' },
  { id: 'photo', title: 'Studio Edit Foto', desc: 'Putar, balik, resize, cahaya, ekspor JPG/PNG', icon: ImagePlus, accent: 'from-emerald-500/20 to-emerald-500/5 text-emerald-300' },
  { id: 'database', title: 'Studio Database', desc: 'Hubungkan MySQL, edit data, jalankan SQL', icon: Database, accent: 'from-sky-500/20 to-sky-500/5 text-sky-300' },
  { id: 'film', title: 'Studio Film', desc: 'Naskah, shot list, keyframe, animatik WebM', icon: Film, accent: 'from-rose-500/20 to-rose-500/5 text-rose-300' },
  { id: 'animation', title: 'Studio Animasi', desc: 'Kartun, dracin, drakor, anime → animatik + WebM', icon: Clapperboard, accent: 'from-violet-500/20 to-violet-500/5 text-violet-300' },
  { id: 'promptvideo', title: 'Studio Prompt Video', desc: 'Continuity Bible + prompt per adegan, lokal', icon: ScrollText, accent: 'from-amber-500/20 to-amber-500/5 text-amber-300' },
  { id: 'data', title: 'Studio Data Lokal', desc: 'Profil, pembersihan, grafik, ekspor CSV/JSON', icon: Database, accent: 'from-emerald-500/20 to-emerald-500/5 text-emerald-300' },
  { id: 'files', title: 'Studio Berkas', desc: '8 keluarga file/folder → konversi di perangkat', icon: FileCog, accent: 'from-cyan-500/20 to-cyan-500/5 text-cyan-300' },
  { id: 'fileeditor', title: 'Studio File & Folder', desc: 'Ubah nama, salin, pindah, hapus, sunting, ekspor ZIP', icon: Folder, accent: 'from-cyan-500/20 to-cyan-500/5 text-cyan-300' },
  { id: 'doc', title: 'DocForge', desc: 'Deck PPTX (bullets/KPI/grafik) & laporan PDF', icon: FileText, accent: 'from-blue-500/20 to-blue-500/5 text-blue-300' },
  { id: 'surat', title: 'Studio Surat', desc: 'Template surat human-friendly + DOCX/PDF', icon: Mail, accent: 'from-cyan-500/20 to-cyan-500/5 text-cyan-300' },
  { id: 'slide', title: 'Studio Slide', desc: 'Editor slide manual + ekspor PPTX/PDF', icon: Presentation, accent: 'from-violet-500/20 to-violet-500/5 text-violet-300' },
  { id: 'pdf', title: 'PDF Studio', desc: 'Kompres, gabung, pisah, ubah, watermark — lokal', icon: FileStack, accent: 'from-rose-500/20 to-rose-500/5 text-rose-300' },
  { id: 'music', title: 'Music Lab', desc: 'Prompt jadi lagu: putar, unduh WAV/MIDI/MusicXML', icon: Music2, accent: 'from-pink-500/20 to-pink-500/5 text-pink-300' },
  { id: 'voice', title: 'Studio Suara', desc: 'Narasi TTS peramban + transkripsi Whisper', icon: Mic, accent: 'from-orange-500/20 to-orange-500/5 text-orange-300' },
];

/** Mesin yang dilaporkan /api/status — hanya menampilkan yang benar-benar siap. */
const ENGINES: { key: string; label: string; tab: Tab }[] = [
  { key: 'chat', label: 'Teks multi-penyedia', tab: 'chat' },
  { key: 'appBuilder', label: 'Pembangun aplikasi', tab: 'app' },
  { key: 'image', label: 'Sintesis gambar', tab: 'image' },
  { key: 'photoStudio', label: 'Editor foto lokal', tab: 'photo' },
  { key: 'imageBackup', label: 'Mesin gambar cadangan', tab: 'image' },
  { key: 'videoReel', label: 'Reel storyboard', tab: 'video' },
  { key: 'filmStudio', label: 'Studio film & shot list', tab: 'film' },
  { key: 'animation', label: 'Studio animasi multi-genre', tab: 'animation' },
  { key: 'promptVideo', label: 'Prompt video & continuity', tab: 'promptvideo' },
  { key: 'dataStudio', label: 'Studio data lokal', tab: 'data' },
  { key: 'fileStudio', label: 'Studio berkas lokal', tab: 'files' },
  { key: 'fileEditor', label: 'Editor file & folder', tab: 'fileeditor' },
  { key: 'letterStudio', label: 'Studio surat & dokumen', tab: 'surat' },
  { key: 'slideStudio', label: 'Editor presentasi slide', tab: 'slide' },
  { key: 'webSearch', label: 'Riset web', tab: 'search' },
  { key: 'browserTts', label: 'Narasi TTS', tab: 'voice' },
  { key: 'serverStt', label: 'Transkripsi Whisper', tab: 'voice' },
  { key: 'superMode', label: 'Super Mode', tab: 'chat' },
  { key: 'vision', label: 'Pembaca gambar', tab: 'chat' },
];

interface Props {
  onNavigate: (tab: Tab) => void;
  onQuickPrompt?: (text: string, tab?: Tab) => void;
  providerLabel?: string;
  status?: StatusResult | null;
  plan: PlanId;
  onPlanChange: (plan: PlanId) => void;
}

type Recent = { title: string; sub: string; tab: Tab };
const NO_STATS = { convos: 0, apps: 0, media: 0, reports: 0 };

export default function Dashboard({ onNavigate, onQuickPrompt, providerLabel, status, plan, onPlanChange }: Props) {
  // Isi localStorage baru dibaca setelah dipasang di peramban: render pertama harus identik
  // dengan HTML server supaya hidrasi tidak bertabrakan.
  const [stats, setStats] = useState(NO_STATS);
  const [recent, setRecent] = useState<Recent[]>([]);
  const [greeting, setGreeting] = useState('');
  const [riwayat, setRiwayat] = useState<RiwayatKuota[]>([]);
  const kuota = useAiQuota(plan);
  const [cariArsip, setCariArsip] = useState('');
  const [hasilArsip, setHasilArsip] = useState<HasilCariArsip[]>([]);
  const [memuatArsip, setMemuatArsip] = useState(false);

  useEffect(() => {
    const segarkanRiwayat = () => setRiwayat(riwayatKuotaAi(7));
    segarkanRiwayat();
    window.addEventListener('superai:ai-quota', segarkanRiwayat);
    window.addEventListener('storage', segarkanRiwayat);
    return () => {
      window.removeEventListener('superai:ai-quota', segarkanRiwayat);
      window.removeEventListener('storage', segarkanRiwayat);
    };
  }, []);

  useEffect(() => {
    initIntegration();
  }, []);

  useEffect(() => {
    setGreeting(sapaanHangat());
    let batal = false;
    void (async () => {
      try {
        const convos = await loadConversations();
        if (batal) return;
        setStats({
          convos: convos.length,
          apps: loadApps().length,
          media: loadGallery().length,
          reports: loadReports().length,
        });
        const out: Recent[] = [];
        for (const a of loadApps().slice(0, 3)) out.push({ title: a.name || 'Aplikasi', sub: (a.prompt || '').slice(0, 60), tab: 'app' });
        for (const r of loadReports().slice(0, 2)) out.push({ title: r.title, sub: `${r.sections.length} bagian · laporan PDF`, tab: 'doc' });
        for (const c of convos.slice(0, 3)) out.push({ title: c.title || 'Percakapan', sub: `mode ${c.mode}`, tab: 'chat' });
        const animasi = loadAnimationProject();
        if (animasi) out.push({ title: animasi.title, sub: `${animasi.scenes.length} adegan · ${animasi.genre}`, tab: 'animation' });
        const film = loadFilmProject();
        if (film) out.push({ title: film.title, sub: `${film.scenes.length} adegan · ${filmGenre(film.genre).label}`, tab: 'film' });
        setRecent(out.slice(0, 8));
      } catch {
        if (!batal) {
          setStats(NO_STATS);
          setRecent([]);
        }
      }
    })();
    return () => {
      batal = true;
    };
  }, []);

  useEffect(() => {
    const q = cariArsip.trim();
    if (!q) {
      setHasilArsip([]);
      setMemuatArsip(false);
      return;
    }
    let batal = false;
    setMemuatArsip(true);
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/arsip-lampiran/cari?semua=1&q=${encodeURIComponent(q)}`, { cache: 'no-store' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as { hasil?: HasilCariArsip[] };
        if (!batal) setHasilArsip(Array.isArray(data.hasil) ? data.hasil : []);
      } catch {
        if (!batal) setHasilArsip([]);
      } finally {
        if (!batal) setMemuatArsip(false);
      }
    }, 300);
    return () => {
      batal = true;
      clearTimeout(timer);
    };
  }, [cariArsip]);

  const grupArsip = useMemo(() => {
    const peta = new Map<string, Map<string, HasilCariArsip[]>>();
    for (const item of hasilArsip) {
      let perFolder = peta.get(item.folder);
      if (!perFolder) {
        perFolder = new Map<string, HasilCariArsip[]>();
        peta.set(item.folder, perFolder);
      }
      const daftar = perFolder.get(item.path) ?? [];
      daftar.push(item);
      perFolder.set(item.path, daftar);
    }
    return [...peta.entries()].map(([folder, files]) => ({
      folder,
      files: [...files.entries()].map(([path, items]) => ({ path, items })),
    }));
  }, [hasilArsip]);

  const caps = status?.capabilities ?? {};
  const readyEngines = ENGINES.filter((e) => caps[e.key]);
  const modelCount = status?.catalog?.models?.length ?? status?.freeTextModels?.length ?? 0;
  const totalArtifacts = stats.convos + stats.apps + stats.media + stats.reports;

  return (
    <section className="h-full min-h-0 overflow-y-auto bg-[#090B10]">
      <div className="border-b border-white/5 bg-[#0B0E17]/80 px-4 py-3 backdrop-blur">
        <div className="mx-auto max-w-6xl pb-2 text-xs text-zinc-400">
          <span className="font-semibold text-zinc-200">SuperAI Studio</span> — ruang kerja AI di perangkat Anda untuk menulis, membuat gambar/video, membangun aplikasi, dan mengolah dokumen serta berkas. Tulis permintaan apa saja di <span className="font-semibold text-cyan-300">Satu Studio</span>; semua fitur inti berjalan tanpa API key, dan kunci opsional menambah kuota.
        </div>
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-xs text-cyan-400/90">
            <span className={`h-1.5 w-1.5 rounded-full ${status ? 'animate-pulse bg-emerald-400' : 'bg-zinc-500'}`} />
            {status ? `GATEWAY GRATIS AKTIF · ${readyEngines.length}/${ENGINES.length} mesin siap` : 'Memeriksa mesin…'}
          </div>
          <div className="ml-auto flex items-center gap-2 text-[11px] text-zinc-500">
            <Activity className="h-3.5 w-3.5 text-emerald-400" />
            {modelCount > 0 ? <>{modelCount} model siap pilih</> : null}
            <span className="rounded bg-white/5 px-2 py-0.5 font-mono text-zinc-400">{providerLabel || 'auto'}</span>
          </div>
        </div>
        <div className="mx-auto mt-3 flex max-w-6xl gap-2">
          <input
            id="dash-quick"
            placeholder="Tulis apa saja… mis. buatkan aplikasi absensi warga"
            aria-label="Tulis permintaan ke Satu Studio"
            className="input flex-1 !py-2.5 text-sm"
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                const v = (e.target as HTMLInputElement).value.trim();
                if (v) onQuickPrompt?.(v, 'satu');
              }
            }}
          />
          <button
            onClick={() => window.dispatchEvent(new Event('superai:palette'))}
            title="Cari studio atau tanya apa saja (Ctrl+K)"
            className="btn btn-ghost hidden items-center gap-1.5 sm:inline-flex"
          >
            <Search className="h-4 w-4" /> Cari…
            <kbd className="rounded border border-white/10 bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-zinc-500">Ctrl K</kbd>
          </button>
          <button
            onClick={() => {
              const el = document.getElementById('dash-quick') as HTMLInputElement | null;
              const v = el?.value.trim();
              if (v) onQuickPrompt?.(v, 'satu');
            }}
            className="btn btn-primary flex items-center gap-1.5"
            title="Buka permintaan ini di Satu Studio"
          >
            <Zap className="h-4 w-4" /> Jalankan di Satu Studio
          </button>
        </div>
      </div>

      <div className="mx-auto grid max-w-6xl gap-6 p-4 sm:p-6 lg:grid-cols-[1fr_280px]">
        <div className="space-y-6">
          <section aria-label="Pencarian isi arsip" className="rounded-2xl border border-white/5 bg-[#0F141E] p-4">
            <div className="flex items-center gap-2">
              <Search className="h-4 w-4 text-cyan-300" />
              <h2 className="text-sm font-semibold text-white">Cari isi berkas di semua arsip</h2>
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-zinc-500">
              Cari teks di keempat studio lampiran. Hasil dikelompokkan per arsip dan berkas sumber.
            </p>
            <div className="relative mt-3">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
              <input
                type="search"
                value={cariArsip}
                onChange={(e) => setCariArsip(e.target.value)}
                placeholder="Cari isi berkas di semua arsip…"
                aria-label="Cari isi berkas di semua arsip"
                className="input w-full pl-8 text-sm"
              />
            </div>
            {memuatArsip && (
              <p className="mt-2 flex items-center gap-2 text-[11px] text-zinc-500">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Mencari…
              </p>
            )}
            {cariArsip.trim() && !memuatArsip && (
              <p className="mt-2 text-[11px] text-zinc-500">{hasilArsip.length} berkas cocok</p>
            )}
            {grupArsip.length > 0 && (
              <div className="mt-3 space-y-3">
                {grupArsip.map((grup) => (
                  <div key={grup.folder} data-arsip={grup.folder}>
                    <h3 className="text-[11px] font-semibold uppercase tracking-wide text-amber-300">
                      {LABEL_ARSIP[grup.folder] ?? grup.folder}
                    </h3>
                    <ul className="mt-1 space-y-1">
                      {grup.files.map((file) => (
                        <li key={file.path} data-file={file.path}>
                          <button
                            type="button"
                            onClick={() => onNavigate(TAB_ARSIP[grup.folder] ?? 'admin')}
                            className="w-full rounded-lg px-2 py-1.5 text-left hover:bg-white/5"
                          >
                            <span className="flex items-center gap-2">
                              <FileText className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                              <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-zinc-200">{file.path}</span>
                            </span>
                            {file.items.map((item, i) => (
                              <span key={`${item.baris}-${i}`} className="mt-0.5 block pl-5 font-mono text-[10px] text-zinc-500">
                                baris {item.baris}: {item.cuplikan}
                              </span>
                            ))}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
            {cariArsip.trim() && !memuatArsip && hasilArsip.length === 0 && (
              <p className="mt-3 text-xs text-zinc-500">Tidak ada berkas yang cocok.</p>
            )}
          </section>

          <div className="rounded-2xl border border-white/5 bg-gradient-to-br from-[#0F141E] to-[#0B0E17] p-6">
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-cyan-400/80">Kegunaan SuperAI Studio</p>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
              Satu ruang kerja AI di perangkat Anda untuk{' '}
              <span className="bg-gradient-to-r from-cyan-400 to-blue-400 bg-clip-text text-transparent">menulis, membuat, dan membangun</span>
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-zinc-400">
              {greeting ? `${greeting} ` : ''}
              Aplikasi ini dipakai untuk mengerjakan pekerjaan sehari-hari dengan AI, tanpa API key wajib.
              Buka <strong className="text-zinc-200">Satu Studio</strong>, tulis permintaan dengan bahasa biasa, lalu satu studio itu yang mengerjakan atau membuka studio khusus yang tepat.
              Hasil surat, gambar, aplikasi, dan percakapan tersimpan di perangkat ini.
            </p>
            <ol className="mt-3 grid gap-1.5 text-[12px] text-zinc-400 sm:grid-cols-3">
              <li className="rounded-lg border border-white/5 bg-black/20 px-3 py-2"><strong className="text-cyan-300">1.</strong> Tulis permintaan di Satu Studio.</li>
              <li className="rounded-lg border border-white/5 bg-black/20 px-3 py-2"><strong className="text-cyan-300">2.</strong> Dikerjakan langsung atau diarahkan ke studio khusus.</li>
              <li className="rounded-lg border border-white/5 bg-black/20 px-3 py-2"><strong className="text-cyan-300">3.</strong> Hasil tersimpan di perangkat dan bisa diunduh.</li>
            </ol>
            <ul className="mt-4 grid gap-2 text-[12px] text-zinc-300 sm:grid-cols-2">
              <li className="rounded-xl border border-white/5 bg-black/20 px-3 py-2"><span className="font-semibold text-white">Menulis.</span> Chat, surat, slide, catatan, PDF, dan laporan.</li>
              <li className="rounded-xl border border-white/5 bg-black/20 px-3 py-2"><span className="font-semibold text-white">Membuat visual.</span> Gambar, foto, video, film, animasi, dan musik.</li>
              <li className="rounded-xl border border-white/5 bg-black/20 px-3 py-2"><span className="font-semibold text-white">Membangun.</span> Aplikasi HTML, kode, situs, dan game yang bisa dicoba.</li>
              <li className="rounded-xl border border-white/5 bg-black/20 px-3 py-2"><span className="font-semibold text-white">Mengelola.</span> Berkas, data, arsip, terjemahan, dan kuota AI.</li>
            </ul>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="hero-satu"
                onClick={() => onNavigate('satu')}
                className="btn btn-primary inline-flex items-center gap-1.5 text-sm"
              >
                <Sparkles className="h-4 w-4" /> Buka Satu Studio
              </button>
              <button type="button" onClick={() => onNavigate('catalog')} className="btn btn-ghost inline-flex items-center gap-1.5 text-sm">
                Lihat semua studio <ArrowRight className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-zinc-500">
              <span>Coba langsung:</span>
              {[
                { label: 'Buat aplikasi kasir', text: 'Buatkan aplikasi kasir warung sederhana berupa satu berkas HTML lengkap dengan pratinjau.' },
                { label: 'Tulis caption promosi', text: 'Tulis 5 caption promosi Instagram untuk kopi susu gula aren.' },
                { label: 'Buat poster promo', text: 'Buat poster promosi kopi susu gula aren dengan nuansa hangat.' },
              ].map((c) => (
                <button
                  key={c.label}
                  type="button"
                  onClick={() => onQuickPrompt?.(c.text, 'satu')}
                  className="rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-zinc-300 hover:bg-white/10"
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          <section aria-label="Pilihan paket" className="grid gap-3 sm:grid-cols-2">
            <div className={`rounded-2xl border p-4 ${plan === 'free' ? 'border-emerald-500/40 bg-emerald-500/10' : 'border-white/5 bg-[#0F141E]'}`}>
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-white"><Check className="h-4 w-4 text-emerald-300" /> Gratis</div>
                <span className="text-lg font-bold text-emerald-300">Rp0</span>
              </div>
              <ul className="mt-3 space-y-1.5 text-[12px] text-zinc-400">
                {FITUR_GRATIS.map((item) => (
                  <li key={item} className="flex gap-1.5"><Check className="mt-0.5 h-3 w-3 shrink-0 text-emerald-400/80" /> {item}</li>
                ))}
              </ul>
              <button onClick={() => onPlanChange('free')} disabled={plan === 'free'} className="btn btn-ghost mt-4 w-full !py-1.5 text-xs disabled:opacity-60">
                {plan === 'free' ? 'Paket aktif' : 'Pindah ke Gratis'}
              </button>
            </div>
            <div className={`rounded-2xl border p-4 ${plan === 'pro' ? 'border-amber-400/50 bg-amber-500/10' : 'border-white/5 bg-[#0F141E]'}`}>
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-white"><Crown className="h-4 w-4 text-amber-300" /> Pro</div>
                <span className="text-sm font-semibold text-amber-200">{HARGA_PRO}<span className="text-[10px] font-normal text-zinc-500"> {PERIODE_PRO}</span></span>
              </div>
              <ul className="mt-3 space-y-1.5 text-[12px] text-zinc-400">
                {FITUR_PRO.map((item) => (
                  <li key={item} className="flex gap-1.5"><Crown className="mt-0.5 h-3 w-3 shrink-0 text-amber-300/80" /> {item}</li>
                ))}
              </ul>
              <p className="mt-2 text-[10px] leading-relaxed text-zinc-500">Aktivasi memakai kode lisensi Pro setelah pembayaran. Selama lisensi aktif: kuota AI 500/hari, ekspor Word/PDF di studio alat lokal, dan badge Pro terbuka.</p>
              <button onClick={() => onNavigate('settings')} disabled={plan === 'pro'} className="btn mt-4 w-full !py-1.5 text-xs text-amber-100 hover:bg-amber-500/15 disabled:opacity-60">
                {plan === 'pro' ? 'Paket aktif' : 'Aktifkan lisensi di Pengaturan'}
              </button>
            </div>
          </section>

          <section aria-label="Perbandingan paket" className="overflow-hidden rounded-2xl border border-white/5 bg-[#0F141E]">
            <div className="border-b border-white/5 px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-500">Perbandingan Gratis vs Pro</div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[12px]">
                <thead className="text-[10px] uppercase tracking-wider text-zinc-500">
                  <tr>
                    <th className="px-4 py-2 font-semibold">Fitur</th>
                    <th className="px-4 py-2 font-semibold">Gratis</th>
                    <th className="px-4 py-2 font-semibold text-amber-200/80">Pro</th>
                  </tr>
                </thead>
                <tbody>
                  {PERBANDINGAN_PAKET.map((row) => (
                    <tr key={row.fitur} className="border-t border-white/5">
                      <td className="px-4 py-2 text-zinc-300">{row.fitur}</td>
                      <td className="px-4 py-2 text-zinc-400">{row.gratis}</td>
                      <td className="px-4 py-2 font-medium text-amber-200/90">{row.pro}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <div>
            <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-500">Peluncur cepat</h2>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {LAUNCHERS.map((L) => {
                const Icon = L.icon;
                return (
                  <button
                    key={L.id}
                    onClick={() => onNavigate(L.id)}
                    className={`group rounded-2xl border border-white/5 bg-gradient-to-br ${L.accent} p-4 text-left transition hover:border-white/15`}
                  >
                    <Icon className="mb-2 h-5 w-5 opacity-90" />
                    <div className="text-sm font-semibold text-white">{L.title}</div>
                    <p className="mt-1 text-[12px] leading-snug text-zinc-400">{L.desc}</p>
                    <span className="mt-3 inline-flex items-center gap-1 text-[11px] text-zinc-500 group-hover:text-cyan-300">
                      Buka <ArrowRight className="h-3 w-3" />
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {recent.length > 0 && (
            <div>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-500">Artefak terbaru</h2>
                <button onClick={() => onNavigate('artifacts')} className="text-[11px] text-cyan-400 hover:underline">
                  Lihat semua →
                </button>
              </div>
              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {recent.map((r, i) => (
                  <button
                    key={i}
                    onClick={() => onNavigate(r.tab)}
                    className="rounded-xl border border-white/5 bg-[#0F141E] p-3 text-left hover:border-white/10"
                  >
                    <div className="truncate text-sm text-slate-200">{r.title}</div>
                    <div className="truncate text-[11px] text-zinc-500">{r.sub}</div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <aside className="space-y-4">
          <div className="rounded-2xl border border-white/5 bg-[#0F141E] p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-500">Kuota AI hari ini</h3>
              <span className={`chip !py-0.5 !text-[10px] ${plan === 'pro' ? '!border-amber-400/40 !text-amber-200' : '!border-emerald-500/30 !text-emerald-300'}`}>{plan === 'pro' ? 'PRO' : 'GRATIS'}</span>
            </div>
            <div className="mt-2 flex items-end justify-between">
              <span className={`text-2xl font-bold ${kuota.remaining === 0 ? 'text-rose-300' : plan === 'pro' ? 'text-amber-200' : 'text-emerald-300'}`}>
                {kuota.used}<span className="text-sm font-medium text-zinc-500">/{kuota.limit}</span>
              </span>
              <span className="text-[11px] text-zinc-500">{kuota.remaining} sisa hari ini</span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/5">
              <div
                className={`h-full rounded-full transition-all ${kuota.remaining === 0 ? 'bg-rose-400' : plan === 'pro' ? 'bg-amber-400' : 'bg-emerald-400'}`}
                style={{ width: `${Math.min(100, (kuota.used / Math.max(1, kuota.limit)) * 100)}%` }}
              />
            </div>
            <div className="mt-3 flex h-14 items-end gap-1" aria-label="Riwayat pemakaian AI 7 hari">
              {(riwayat.length ? riwayat : Array.from({ length: 7 }, (_, i) => ({ tanggal: `kosong-${i}`, label: '', jumlah: 0 }))).map((r) => (
                <div key={r.tanggal} className="flex h-full flex-1 flex-col items-center justify-end gap-1" title={`${r.tanggal}: ${r.jumlah} permintaan`}>
                  <div
                    className={`w-full rounded-t ${r.jumlah > 0 ? 'bg-cyan-400/60' : 'bg-white/5'}`}
                    style={{ height: `${Math.max(4, Math.min(100, (r.jumlah / Math.max(1, kuota.limit)) * 100))}%` }}
                  />
                  <span className="text-[9px] text-zinc-600">{r.label}</span>
                </div>
              ))}
            </div>
            <p className="mt-2 text-[10.5px] leading-relaxed text-zinc-500">
              {plan === 'pro'
                ? 'Paket Pro aktif. Ekspor Word/PDF di 10 studio alat lokal terbuka dan kuota AI naik 500 permintaan per hari.'
                : 'Paket Gratis: kuota AI 30 permintaan per hari. Pro menaikkan kuota ke 500/hari dan membuka ekspor Word/PDF di alat lokal.'}
            </p>
            <button onClick={() => onNavigate('settings')} className="btn btn-ghost mt-2 w-full !py-1.5 text-[11px]">
              {plan === 'pro' ? 'Kelola lisensi Pro' : 'Tingkatkan ke Pro'}
            </button>
          </div>

          <div className="rounded-2xl border border-white/5 bg-[#0F141E] p-4">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-500">Telemetri mesin</h3>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-black/30 p-3 text-center">
                <div className="text-2xl font-bold text-cyan-300">{totalArtifacts}</div>
                <div className="text-[10px] text-zinc-500">artefak dibuat</div>
              </div>
              <div className="rounded-xl bg-black/30 p-3 text-center">
                <div className="text-2xl font-bold text-emerald-300">
                  {readyEngines.length}/{ENGINES.length}
                </div>
                <div className="text-[10px] text-zinc-500">mesin siap</div>
              </div>
            </div>
            <ul className="mt-3 space-y-1.5 text-[12px] text-zinc-400">
              {ENGINES.map((e) => {
                const on = readyEngines.includes(e);
                return (
                  <li key={e.key} className="flex items-center gap-2">
                    <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${on ? 'bg-emerald-400' : 'bg-zinc-700'}`} />
                    <button onClick={() => onNavigate(e.tab)} className={`truncate text-left hover:underline ${on ? '' : 'text-zinc-600'}`}>
                      {e.label}
                    </button>
                  </li>
                );
              })}
            </ul>
            {status?.laju && (
              <p className="mt-3 rounded-xl bg-black/30 p-2.5 text-[11px] leading-relaxed text-zinc-400">
                <span className="font-semibold text-cyan-300">±{status.laju.teks} permintaan teks/menit</span> dan{' '}
                <span className="font-semibold text-fuchsia-300">±{status.laju.gambar} gambar/menit</span> dari rotasi mesin tanpa
                kunci. Yang benar-benar tanpa batas: server lokal (Ollama/LM Studio), semua perkakas yang jalan di perangkat —
                PDF, File Forge, Music Lab, game 3D, pembuat suara peramban — dan gambar yang sudah pernah dibuat:{' '}
                <span className="font-semibold text-emerald-300">{status.image?.cache?.disk?.items ?? 0} berkas</span> tersimpan
                permanen di cache server, jadi prompt lama dijawab tanpa kuota sama sekali.
              </p>
            )}
            {!status && <p className="mt-2 text-[11px] text-zinc-600">Status belum dimuat — periksa koneksi ke server dev.</p>}
          </div>

          <div className="rounded-2xl border border-white/5 bg-[#0F141E] p-4">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-500">Peta kemampuan</h3>
            <div className="mt-2 space-y-1">
              {[
                { tab: 'catalog' as Tab, label: 'Katalog 1.100.000 Studio', hint: '100 bidang · 100 jenis karya · 110 macam' },
                { tab: 'image' as Tab, label: 'Image Lab', hint: 'poster, konsep, varian' },
                { tab: 'photo' as Tab, label: 'Studio Edit Foto', hint: 'putar · balik · resize · cahaya' },
                { tab: 'video' as Tab, label: 'Motion Studio', hint: 'storyboard + reel' },
                { tab: 'film' as Tab, label: 'Studio Film', hint: 'naskah · shot list · animatik' },
                { tab: 'animation' as Tab, label: 'Studio Animasi', hint: 'animatik multi-genre + WebM' },
                { tab: 'promptvideo' as Tab, label: 'Studio Prompt Video', hint: 'continuity bible + prompt adegan' },
                { tab: 'data' as Tab, label: 'Studio Data Lokal', hint: 'profil · bersihkan · grafik · ekspor' },
                { tab: 'files' as Tab, label: 'Studio Berkas', hint: '8 keluarga file/folder' },
                { tab: 'fileeditor' as Tab, label: 'Studio File & Folder', hint: 'ubah nama · salin · pindah · sunting' },
                { tab: 'doc' as Tab, label: 'DocForge', hint: 'PPTX, laporan PDF, gabung PDF' },
                { tab: 'surat' as Tab, label: 'Studio Surat', hint: 'template · nada bahasa · DOCX/PDF' },
                { tab: 'slide' as Tab, label: 'Studio Slide', hint: 'editor manual · layout · PPTX/PDF' },
                { tab: 'pdf' as Tab, label: 'PDF Studio', hint: 'kompres · pisah · watermark' },
                { tab: 'search' as Tab, label: 'Riset Web', hint: 'berita + Wikipedia' },
                { tab: 'coder' as Tab, label: 'Coder Layer', hint: 'bangun di luar chat' },
                { tab: 'health' as Tab, label: 'Periksa & Perbaiki', hint: 'probe + AI penambal' },
                { tab: 'ringkas' as Tab, label: 'Studio Ringkas & Poin', hint: 'ringkasan · poin · angka penting' },
                { tab: 'headline' as Tab, label: 'Studio Variasi Headline', hint: '10 headline per kanal' },
                { tab: 'seo' as Tab, label: 'Studio Meta SEO', hint: 'meta title · deskripsi · JSON-LD' },
                { tab: 'json' as Tab, label: 'Studio JSON Rapikan', hint: 'rapikan · padatkan · TypeScript' },
                { tab: 'srt' as Tab, label: 'Studio Subtitle SRT', hint: 'naskah → SRT/WebVTT' },
                { tab: 'palet' as Tab, label: 'Studio Palet Warna', hint: 'skala · kontras · CSS' },
                { tab: 'level' as Tab, label: 'Studio Peta Level', hint: 'peta teks · tilemap JSON' },
                { tab: 'tabel' as Tab, label: 'Studio Tabel CSV', hint: 'CSV → JSON · Markdown · ringkasan' },
                { tab: 'daftar' as Tab, label: 'Studio Daftar Isi', hint: 'daftar isi dari judul Markdown' },
                { tab: 'sitasi' as Tab, label: 'Studio Sitasi', hint: 'rujukan APA · MLA · IEEE' },
                { tab: 'artifacts' as Tab, label: 'Artefak', hint: 'riwayat & unduhan' },
              ].map((c) => (
                <button
                  key={c.tab}
                  onClick={() => onNavigate(c.tab)}
                  className="flex w-full items-center justify-between rounded-lg px-2 py-2 text-left text-sm hover:bg-white/5"
                >
                  <span>
                    <span className="text-slate-200">{c.label}</span>
                    <span className="block text-[10px] text-zinc-500">{c.hint}</span>
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-zinc-600" />
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-2xl border border-white/5 bg-[#0F141E] p-4 text-[11px] text-zinc-500">
            <Archive className="h-4 w-4 text-amber-400" />
            Hasil tersimpan lokal di peramban ini. Saat memakai AI, prompt dan lampiran yang dipilih ikut dikirim ke penyedia; periksa folder berisi data sensitif sebelum mengirimnya.
          </div>
        </aside>
      </div>
    </section>
  );
}
