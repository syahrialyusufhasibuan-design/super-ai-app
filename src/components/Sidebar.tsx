'use client';
import { useEffect, useMemo, useState } from 'react';
import { Scissors, AlignLeft, Archive, Blocks, Braces, Hammer, MessageCircle, Briefcase, Captions, PanelLeftClose, PanelLeftOpen, Bot, Box, Boxes, BrainCircuit, ChevronDown, ChevronRight, Clapperboard, Code, Cuboid, Database, Eraser, FileAudio, FileCog, FileSpreadsheet, FileStack, FileText, Film, Folder, Gamepad2, Globe, Image, ImagePlus, Languages, LayoutDashboard, LayoutGrid, ListTree, Mail, Map as MapIcon, Megaphone, MessagesSquare, Mic, Music2, NotebookPen, Palette, PenTool, Presentation, Quote, ScrollText, Search, Settings, ShieldCheck, Sparkles, Stethoscope, Table2, Trash2, Video, Wrench, X, BookOpen } from 'lucide-react';
import type { Conversation, PlanId } from '@/lib/types';
import type { WorkspaceTab } from '@/lib/router';
import { useAiQuota } from '@/lib/hooks';
import { STUDIO_CROSS_LINKS, STUDIO_FOLDERS, folderOfTab } from '@/lib/studio-folders';
import { AI_STUDIOS } from '@/lib/ai-studios';

export type Tab = WorkspaceTab;

export const NAV: { id: Tab; label: string; icon: typeof Sparkles; hint: string }[] = [
  { id: 'home', label: 'Dasbor', icon: LayoutDashboard, hint: 'Pusat kendali semua mesin' },
  { id: 'satu', label: 'Satu Studio', icon: Sparkles, hint: 'Semua pekerjaan satu pintu: tulis apa saja, dikerjakan atau diarahkan ke studio tepat' },
  { id: 'globalsearch', label: 'Pencarian Global', icon: Search, hint: 'Cari teks di semua studio & hasil tersimpan' },
  { id: 'catalog', label: '1.100.000 Studio', icon: LayoutGrid, hint: '100 bidang · 100 jenis karya · 110 macam' },
  { id: 'manager', label: 'AI Tool Manager', icon: Wrench, hint: 'Atur semua studio, AI, aplikasi · render apa saja' },
  { id: 'aistudio', label: 'Studio AI & Agen', icon: BrainCircuit, hint: `${AI_STUDIOS.length} studio & agen AI siap pakai` },
  { id: 'karyawan', label: 'Karyawan AI', icon: Briefcase, hint: '64 peran semua bidang · alat · memori · rutinitas' },
  { id: 'chat', label: 'Chat & Agen', icon: MessagesSquare, hint: '16 mode ahli + preset' },
  { id: 'chatai', label: 'Chat AI', icon: MessageCircle, hint: 'Obrolan cepat dengan AI, riwayat di perangkat' },
  { id: 'search', label: 'Riset Web', icon: Globe, hint: 'Sumber nyata + ringkasan' },
  { id: 'translate', label: 'Studio Terjemah', icon: Languages, hint: 'Terjemah teks & dokumen, ekspor' },
  { id: 'notes', label: 'Studio Catatan', icon: NotebookPen, hint: 'Notulen Markdown, simpan otomatis' },
  { id: 'app', label: 'Studio Aplikasi', icon: Blocks, hint: 'AI bikin aplikasi + pratinjau' },
  { id: 'apppro', label: 'Studio Aplikasi Pro', icon: Sparkles, hint: 'Buat aplikasi ala BukaLapak, Shopee, Claude, Emergen.sh + pratinjau' },
  { id: 'bangunapp', label: 'Bangun Aplikasi', icon: Hammer, hint: 'Brief → aplikasi HTML satu berkas + pratinjau' },
  { id: 'website', label: 'Studio Website', icon: Globe, hint: 'Situs lengkap + pratinjau' },
  { id: 'tiens', label: 'Studio Website Tiens', icon: Globe, hint: 'Peluncur situs Tiens' },
  { id: 'admin', label: 'Panel Admin', icon: ShieldCheck, hint: 'Pemilik: aktifkan Pro, cari arsip, sunting situs Tiens' },
  { id: 'coder', label: 'Qoder Agent', icon: Bot, hint: 'Akses penuh: baca-tulis-uji' },
  { id: 'aicode', label: 'Studio Kode AI', icon: Code, hint: 'Editor kode + asisten AI ala Cursor' },
  { id: 'reason', label: 'Reason Lab', icon: BrainCircuit, hint: 'Penalaran + verifier' },
  { id: 'design', label: 'Studio Desain', icon: PenTool, hint: 'Cetak biru + kontras' },
  { id: 'klipper', label: 'Studio Klipper', icon: Clapperboard, hint: 'Klip pendek Reels/Shorts/TikTok' },
  { id: 'copywriting', label: 'Studio Copywriting', icon: PenTool, hint: 'Teks penjualan, headline, CTA' },
  { id: 'creative', label: 'Studio Creative', icon: Sparkles, hint: 'Big idea, nama, tagline, moodboard, papan konsep' },
  { id: 'videoeditor', label: 'Studio Video Editor', icon: Video, hint: 'Rencana edit video' },
  { id: 'metaads', label: 'Studio Meta Ads', icon: Megaphone, hint: 'Kampanye Facebook/Instagram' },
  { id: 'landingpage', label: 'Studio Landing Page', icon: Globe, hint: 'Landing page dari brief' },
  { id: 'whatsappadmin', label: 'Studio WhatsApp Admin', icon: MessagesSquare, hint: 'Template & balasan cepat' },
  { id: 'game', label: 'Studio Game 3D', icon: Gamepad2, hint: 'Game 3D WebGL + uji otomatis' },
  { id: 'ads', label: 'Studio Iklan', icon: Megaphone, hint: 'Naskah iklan, headline, CTA' },
  { id: 'image', label: 'Studio Gambar', icon: Image, hint: 'Teks jadi gambar' },
  { id: 'photo', label: 'Studio Edit Foto', icon: ImagePlus, hint: 'Putar, balik, resize, ekspor foto' },
  { id: 'database', label: 'Studio Database', icon: Database, hint: 'MySQL, edit data, SQL' },
  { id: 'video', label: 'Studio Video', icon: Video, hint: 'Reel AI dari prompt' },
  { id: 'film', label: 'Studio Film', icon: Film, hint: 'Naskah, shot list, keyframe, animatik' },
  { id: 'dramina', label: 'Studio Dramina AI', icon: Clapperboard, hint: 'Naskah drama: dracin, drakor, sinetron, web series' },
  { id: 'animation', label: 'Studio Animasi 2D', icon: Clapperboard, hint: 'Kartun, dracin, drakor, anime → animatik' },
  { id: 'animation3d', label: 'Studio Animasi 3D', icon: Box, hint: 'Animasi 3D real-time + unduh HTML' },
  { id: 'animation4d', label: 'Studio Animasi 4D', icon: Boxes, hint: 'Animasi tesseract 4D + unduh HTML' },
  { id: 'game2d', label: 'Studio Game 2D', icon: Gamepad2, hint: 'Game 2D bisa dimainkan + unduh HTML' },
  { id: 'game4d', label: 'Studio Game 4D', icon: Cuboid, hint: 'Game 4D bisa dimainkan + unduh HTML' },
  { id: 'promptvideo', label: 'Studio Prompt Video', icon: ScrollText, hint: 'Continuity Bible + prompt per adegan' },
  { id: 'data', label: 'Studio Data Lokal', icon: Database, hint: 'Profil, bersihkan, grafik, ekspor data' },
  { id: 'files', label: 'Studio Berkas', icon: FileCog, hint: '8 keluarga file/folder → konversi lokal' },
  { id: 'arsipcdocx', label: 'Studio cdocx', icon: Archive, hint: 'Dua gambar hasil ekstrak zip cdocx' },
  { id: 'arsipqoder', label: 'Studio Qoder', icon: FileText, hint: 'Skrip, dokumen, dan laporan hasil ekstrak zip Qoder' },
  { id: 'arsipgameku', label: 'Studio Gameku Retro SNES', icon: Gamepad2, hint: 'Game web Retro SNES: halaman, ikon, peluncur' },
  { id: 'arsiptekken', label: 'Studio Tekken 3 Recompiled', icon: Gamepad2, hint: 'Game Tekken 3 recompiled: peluncur dan berkas game' },
  { id: 'fileeditor', label: 'Studio File & Folder', icon: Folder, hint: 'Ubah nama, salin, pindah, hapus, sunting, ZIP' },
  { id: 'voice', label: 'Studio Suara', icon: Mic, hint: 'Narasi & dikte' },
  { id: 'music', label: 'Music Lab', icon: Music2, hint: 'Lagu AI: WAV + MIDI + MusicXML' },
  { id: 'doc', label: 'DocForge', icon: FileText, hint: 'Deck PPTX + laporan PDF' },
  { id: 'dakwah', label: 'Studio Naskah Dakwah', icon: BookOpen, hint: 'Naskah ceramah dan pembelajaran' },
  { id: 'vibecoding', label: 'Studio Vibe Coding', icon: Code, hint: 'Iterasi cepat dari deskripsi singkat' },
  { id: 'appsscript', label: 'Studio Apps Script Live', icon: Video, hint: 'Live streaming + Apps Script' },
  { id: 'videotrimmer', label: 'Studio Pemotong Video', icon: Scissors, hint: 'Potong video berdasarkan rentang waktu' },
  { id: 'surat', label: 'Studio Surat', icon: Mail, hint: 'Template surat, pratinjau, DOCX/PDF' },
  { id: 'slide', label: 'Studio Slide', icon: Presentation, hint: 'Editor slide manual + ekspor PPTX' },
  { id: 'pdf', label: 'PDF Studio', icon: FileStack, hint: 'Kompres, gabung, pisah, watermark' },
  { id: 'wordstudio', label: 'Word Studio', icon: FileText, hint: 'DOCX/ODT/RTF → teks, PDF, Word' },
  { id: 'excelstudio', label: 'Excel Studio', icon: FileSpreadsheet, hint: 'XLSX/ODS/CSV → bersihkan, CSV/JSON/XLSX/PDF' },
  { id: 'pptstudio', label: 'PPT Studio', icon: Presentation, hint: 'PPTX/ODP → teks, Markdown, bangun ulang PPTX' },
  { id: 'accessstudio', label: 'Access Studio', icon: Database, hint: 'ACCDB/MDB + tabel → SQL Access, CSV, XLSX' },
  { id: 'jpgstudio', label: 'JPG Studio', icon: Image, hint: 'JPG/PNG/WebP → kompres, resize, konversi, PDF' },
  { id: 'audiostudio', label: 'Audio Studio', icon: FileAudio, hint: 'MP3/WAV/M4A → WAV, potong, kompres' },
  { id: 'textstudio', label: 'Text Studio', icon: ScrollText, hint: 'TXT/MD/HTML/JSON/CSV/SRT/VTT → konversi' },
  { id: 'archivestudio', label: 'Archive Studio', icon: Archive, hint: 'ZIP/TAR/GZIP → bongkar isi, kompres' },
  { id: 'ringkas', label: 'Studio Ringkas & Poin', icon: AlignLeft, hint: 'Ringkasan, poin penting, angka penting' },
  { id: 'headline', label: 'Studio Variasi Headline', icon: Megaphone, hint: '10 variasi headline per kanal' },
  { id: 'seo', label: 'Studio Meta SEO', icon: Globe, hint: 'Meta title, deskripsi, slug, JSON-LD' },
  { id: 'json', label: 'Studio JSON Rapikan', icon: Braces, hint: 'Rapikan, padatkan, tipe TypeScript' },
  { id: 'srt', label: 'Studio Subtitle SRT', icon: Captions, hint: 'Naskah → SRT atau WebVTT' },
  { id: 'palet', label: 'Studio Palet Warna', icon: Palette, hint: 'Skala 50–900, kontras, CSS variables' },
  { id: 'level', label: 'Studio Peta Level', icon: MapIcon, hint: 'Peta teks + tilemap JSON' },
  { id: 'tabel', label: 'Studio Tabel CSV', icon: Table2, hint: 'CSV → JSON, Markdown, ringkasan' },
  { id: 'daftar', label: 'Studio Daftar Isi', icon: ListTree, hint: 'Daftar isi bertingkat dari Markdown' },
  { id: 'sitasi', label: 'Studio Sitasi', icon: Quote, hint: 'Rujukan format APA, MLA, IEEE' },
  { id: 'artifacts', label: 'Artefak', icon: Archive, hint: 'Proyek, laporan, unduhan' },
  { id: 'health', label: 'Periksa & Perbaiki', icon: Stethoscope, hint: 'Probe rusak + AI penambal' },
  { id: 'settings', label: 'Pengaturan', icon: Settings, hint: 'Penyedia & kunci' },
];

const NAV_BY_ID = new Map(NAV.map((item) => [item.id, item]));
const TOP_NAV_IDS: Tab[] = ['home', 'satu', 'globalsearch', 'catalog', 'manager', 'aistudio', 'karyawan', 'chat'];
const BOTTOM_NAV_IDS: Tab[] = ['artifacts', 'health', 'settings'];

interface Props {
  tab: Tab;
  setTab: (t: Tab) => void;
  conversations: Conversation[];
  activeId: string;
  onSelect: (id: string) => void;
  onNew: () => void;
  onRemove: (id: string) => void;
  onClearAll: () => void;
  providerLabel: string;
  plan: PlanId;
  cooldown: number;
  open: boolean;
  setOpen: (v: boolean) => void;
  mini: boolean;
  setMini: (v: boolean) => void;
}

type NavItem = (typeof NAV)[number];

export default function Sidebar({ tab, setTab, conversations, activeId, onSelect, onNew, onRemove, onClearAll, providerLabel, plan, cooldown, open, setOpen, mini, setMini }: Props) {
  const kuota = useAiQuota(plan);
  const [q, setQ] = useState('');
  const [studioQuery, setStudioQuery] = useState('');
  const [closedFolders, setClosedFolders] = useState<Record<string, boolean>>({});
  const filtered = useMemo(() => {
    const list = q ? conversations.filter((c) => c.title.toLowerCase().includes(q.toLowerCase())) : conversations;
    return [...list].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 40);
  }, [conversations, q]);

  const studioMatches = useMemo(() => {
    const needle = studioQuery.trim().toLowerCase();
    if (!needle) return null;
    return NAV.filter((n) => n.label.toLowerCase().includes(needle) || n.hint.toLowerCase().includes(needle));
  }, [studioQuery]);

  // Folder yang berisi tab aktif selalu terbuka supaya studio yang dipilih langsung terlihat.
  useEffect(() => {
    const folder = folderOfTab(tab);
    if (!folder) return;
    setClosedFolders((prev) => (prev[folder] ? { ...prev, [folder]: false } : prev));
  }, [tab]);

  const toggleFolder = (id: string) => setClosedFolders((prev) => ({ ...prev, [id]: !prev[id] }));
  const go = (id: Tab) => {
    setTab(id);
    setOpen(false);
  };

  const renderItem = (n: NavItem) => {
    const Icon = n.icon;
    const on = tab === n.id;
    return (
      <button
        key={n.id}
        onClick={() => go(n.id)}
        title={mini ? `${n.label} — ${n.hint}` : undefined}
        className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition ${mini ? 'md:justify-center md:px-2' : ''} ${
          on ? 'bg-indigo-600/20 text-white ring-1 ring-indigo-500/40' : 'text-zinc-400 hover:bg-white/5 hover:text-zinc-200'
        }`}
      >
        <Icon className="h-4 w-4 shrink-0" />
        <span className={`flex-1 ${mini ? 'md:hidden' : ''}`}>
          <span className="flex items-center gap-1.5">{n.label}</span>
          <em className="block text-[10px] not-italic text-zinc-500">{n.hint}</em>
        </span>
      </button>
    );
  };

  return (
    <>
      {open && <div onClick={() => setOpen(false)} className="fixed inset-0 z-30 bg-black/60 md:hidden" />}
      <aside
        className={`fixed z-40 flex h-full w-[286px] shrink-0 flex-col border-r border-white/5 bg-[#0a0c12]/95 backdrop-blur transition-[width,transform] md:static md:translate-x-0 md:bg-transparent ${
          open ? 'translate-x-0' : '-translate-x-full'
        } ${mini ? 'md:w-[68px]' : ''}`}
      >
        <div className={`flex items-center gap-2 px-4 py-4 ${mini ? 'md:flex-col md:px-2' : ''}`}>
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-cyan-400">
            <Sparkles className="h-5 w-5 text-white" />
          </div>
          <div className={`min-w-0 leading-tight ${mini ? 'md:hidden' : ''}`}>
            <div className="brand-text text-[15px] font-extrabold">SuperAI Studio</div>
            <div className="text-[10px] uppercase tracking-widest text-zinc-500">gratis &amp; pro</div>
          </div>
          <button
            onClick={() => setMini(!mini)}
            className={`ml-auto hidden rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-zinc-200 md:inline-flex ${mini ? 'md:mx-auto' : ''}`}
            title={mini ? 'Perbesar panel dasbor' : 'Perkecil panel dasbor'}
            aria-label={mini ? 'Perbesar panel dasbor' : 'Perkecil panel dasbor'}
          >
            {mini ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>
          <button onClick={() => setOpen(false)} className="ml-auto rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 md:hidden">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Menu lebih tinggi dari jendela laptop, jadi kolom ini yang menggulir.
            Studio dikelompokkan per folder; folder yang berisi tab aktif selalu terbuka. */}
        <div className={`min-h-0 flex-1 overflow-y-auto ${mini ? 'px-3 md:px-2' : 'px-3'}`}>
          {tab === 'chat' && (
            <div className={`mb-3 flex-col ${mini ? 'flex md:hidden' : 'flex'}`}>
              <div className="flex items-center gap-2">
                <button onClick={onNew} className="btn btn-primary flex-1 !py-2 text-xs">
                  <Sparkles className="h-3.5 w-3.5" /> Chat baru
                </button>
                <button onClick={onClearAll} title="Hapus semua riwayat" className="btn btn-ghost !px-2">
                  <Eraser className="h-3.5 w-3.5" />
                </button>
              </div>
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Cari riwayat…"
                className="input mt-2 !py-1.5 text-xs"
              />
              <div className="mt-2 max-h-[38vh] space-y-1 overflow-y-auto pb-2">
                {filtered.map((c) => (
                  <div
                    key={c.id}
                    className={`group flex items-center gap-2 rounded-xl px-2.5 py-2 text-xs transition ${
                      c.id === activeId ? 'bg-white/10 text-white' : 'text-zinc-400 hover:bg-white/5'
                    }`}
                  >
                    <button onClick={() => { onSelect(c.id); setOpen(false); }} className="min-w-0 flex-1 text-left">
                      <span className="block truncate">{c.title}</span>
                      <span className="block text-[10px] text-zinc-600">
                        {c.messages.length} pesan · {new Date(c.updatedAt).toLocaleDateString('id-ID')}
                      </span>
                    </button>
                    <button
                      onClick={() => onRemove(c.id)}
                      className="opacity-0 transition group-hover:opacity-100 hover:text-rose-400"
                      title="Hapus percakapan"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
                {!filtered.length && <p className="px-2 py-4 text-center text-xs text-zinc-600">Belum ada riwayat tersimpan.</p>}
              </div>
            </div>
          )}

          {!mini && (
            <input
              value={studioQuery}
              onChange={(e) => setStudioQuery(e.target.value)}
              placeholder="Cari studio…"
              className="input mb-2 !py-1.5 text-xs"
            />
          )}

          <nav className="space-y-1">
            {studioMatches && studioMatches.map(renderItem)}
            {studioMatches && studioMatches.length === 0 && (
              <p className="px-2 py-4 text-center text-xs text-zinc-600">Studio tidak ditemukan.</p>
            )}
            {!studioMatches && (
              <>
                {TOP_NAV_IDS.map((id) => NAV_BY_ID.get(id)).filter((item): item is NavItem => Boolean(item)).map(renderItem)}

            {STUDIO_FOLDERS.map((folder) => {
              const closed = Boolean(closedFolders[folder.id]);
              const items = folder.tabs.map((id) => NAV_BY_ID.get(id)).filter((item): item is NavItem => Boolean(item));
              return (
                <div key={folder.id} className="pt-1">
                  <button
                    type="button"
                    onClick={() => toggleFolder(folder.id)}
                    aria-expanded={!closed}
                    title={mini ? `${folder.label}: ${folder.hint}` : folder.hint}
                    className={`flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-left text-[10px] font-semibold uppercase tracking-wider text-zinc-500 transition hover:bg-white/5 hover:text-zinc-300 ${mini ? 'md:hidden' : ''}`}
                  >
                    {closed ? <ChevronRight className="h-3 w-3 shrink-0" /> : <ChevronDown className="h-3 w-3 shrink-0" />}
                    <span className="flex-1">{folder.label}</span>
                    <span className="text-[9px] font-normal normal-case tracking-normal text-zinc-600">{items.length}</span>
                  </button>
                  {(!closed || mini) && (
                    <div className="space-y-1">
                      {items.map(renderItem)}
                      {(STUDIO_CROSS_LINKS[folder.id] ?? []).map((id) => {
                        const n = NAV_BY_ID.get(id);
                        if (!n) return null;
                        return (
                          <button
                            key={`cross-${folder.id}-${id}`}
                            type="button"
                            onClick={() => go(n.id)}
                            title={`${n.label} — juga cocok di folder ${folder.label}`}
                            className={`ml-6 flex items-center gap-1 rounded-md px-2 py-1 text-[10px] text-zinc-500 hover:bg-white/5 hover:text-cyan-300 ${mini ? 'md:hidden' : ''}`}
                          >
                            <ChevronRight className="h-3 w-3" /> Tautan silang: {n.label}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}

            {BOTTOM_NAV_IDS.map((id) => NAV_BY_ID.get(id)).filter((item): item is NavItem => Boolean(item)).map(renderItem)}
              </>
            )}
          </nav>
        </div>

        <div className="shrink-0 space-y-1 border-t border-white/5 p-3 text-[11px]">
          {mini && (
            <div
              title={`${providerLabel || 'Mencari penyedia…'} · ${plan === 'pro' ? 'Pro' : 'Gratis'}`}
              className="hidden justify-center py-1 md:flex"
            >
              <span className={`h-2.5 w-2.5 rounded-full ${cooldown > 0 ? 'bg-amber-400' : plan === 'pro' ? 'bg-amber-300' : 'bg-emerald-400'}`} />
            </div>
          )}
          <div className={mini ? 'md:hidden' : ''}>
            <div className="flex items-center gap-2 text-zinc-400">
              <span className={`h-2 w-2 shrink-0 rounded-full ${cooldown > 0 ? 'bg-amber-400' : 'bg-emerald-400'}`} />
              <span className="truncate">{providerLabel || 'Mencari penyedia…'}</span>
            </div>
            {cooldown > 0 && <div className="pt-1 text-amber-300/80">Antrean kuota gratis: {cooldown}s</div>}
            <div className={`chip mt-1 !w-fit !py-0.5 !text-[10px] ${plan === 'pro' ? '!border-amber-400/40 !text-amber-200' : '!border-emerald-500/30 !text-emerald-300'}`}>
              {plan === 'pro' ? 'PRO · kuota 500/hari · ekspor Word/PDF' : 'GRATIS · kuota AI 30/hari'}
            </div>
            <div className="pt-1 text-zinc-500">
              Kuota AI hari ini: <span className={kuota.remaining === 0 ? 'text-rose-300' : 'text-zinc-300'}>{kuota.used}/{kuota.limit}</span>
            </div>
            <div className="pt-1 text-zinc-600">Data tersimpan di perangkat · tanpa API key</div>
          </div>
        </div>
      </aside>
    </>
  );
}
