'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { AlertTriangle, Menu, Share2, Sparkles, X } from 'lucide-react';
import Sidebar, { type Tab } from '@/components/Sidebar';
const Dashboard = dynamic(() => import('@/components/Dashboard'), { ssr: false });
const UniversalStudio = dynamic(() => import('@/components/UniversalStudio'), { ssr: false });
const GlobalSearchStudio = dynamic(() => import('@/components/GlobalSearchStudio'), { ssr: false });
const StudioCatalog = dynamic(() => import('@/components/StudioCatalog'), { ssr: false });
const AiToolManager = dynamic(() => import('@/components/AiToolManager'), { ssr: false });
const ChatPanel = dynamic(() => import('@/components/ChatPanel'), { ssr: false });
const SideChat = dynamic(() => import('@/components/SideChat'), { ssr: false });
const ImageStudio = dynamic(() => import('@/components/ImageStudio'), { ssr: false });
const PhotoStudio = dynamic(() => import('@/components/PhotoStudio'), { ssr: false });
const DatabaseStudio = dynamic(() => import('@/components/DatabaseStudio'), { ssr: false });
const VideoStudio = dynamic(() => import('@/components/VideoStudio'), { ssr: false });
const FilmStudio = dynamic(() => import('@/components/FilmStudio'), { ssr: false });
const DraminaStudio = dynamic(() => import('@/components/DraminaStudio'), { ssr: false });
const AnimationStudio = dynamic(() => import('@/components/AnimationStudio'), { ssr: false });
const Animation3DStudio = dynamic(() => import('@/components/Animation3DStudio'), { ssr: false });
const Animation4DStudio = dynamic(() => import('@/components/Animation4DStudio'), { ssr: false });
const Game2DStudio = dynamic(() => import('@/components/Game2DStudio'), { ssr: false });
const Game4DStudio = dynamic(() => import('@/components/Game4DStudio'), { ssr: false });
const AdsStudio = dynamic(() => import('@/components/AdsStudio'), { ssr: false });
const PromptVideoStudio = dynamic(() => import('@/components/PromptVideoStudio'), { ssr: false });
const DataStudio = dynamic(() => import('@/components/DataStudio'), { ssr: false });
const FileStudio = dynamic(() => import('@/components/FileStudio'), { ssr: false });
const FileEditorStudio = dynamic(() => import('@/components/FileEditorStudio'), { ssr: false });
const ArsipLampiranStudio = dynamic(() => import('@/components/ArsipLampiranStudio'), { ssr: false });
const VoiceStudio = dynamic(() => import('@/components/VoiceStudio'), { ssr: false });
const MusicLab = dynamic(() => import('@/components/MusicLab'), { ssr: false });
const SearchPanel = dynamic(() => import('@/components/SearchPanel'), { ssr: false });
const TranslateStudio = dynamic(() => import('@/components/TranslateStudio'), { ssr: false });
const NoteStudio = dynamic(() => import('@/components/NoteStudio'), { ssr: false });
const AppStudio = dynamic(() => import('@/components/AppStudio'), { ssr: false });
const BangunAplikasiStudio = dynamic(() => import('@/components/BangunAplikasiStudio'), { ssr: false });
const ChatAiStudio = dynamic(() => import('@/components/ChatAiStudio'), { ssr: false });
const CoderAgent = dynamic(() => import('@/components/CoderAgent'), { ssr: false });
const AiCodeStudio = dynamic(() => import('@/components/AiCodeStudio'), { ssr: false });
const ReasonLab = dynamic(() => import('@/components/ReasonLab'), { ssr: false });
const DesignStudio = dynamic(() => import('@/components/DesignStudio'), { ssr: false });
const KlipperStudio = dynamic(() => import('@/components/KlipperStudio'), { ssr: false });
const CopywritingStudio = dynamic(() => import('@/components/CopywritingStudio'), { ssr: false });
const CreativeStudio = dynamic(() => import('@/components/CreativeStudio'), { ssr: false });
const VideoEditorStudio = dynamic(() => import('@/components/VideoEditorStudio'), { ssr: false });
const MetaAdsStudio = dynamic(() => import('@/components/MetaAdsStudio'), { ssr: false });
const LandingPageStudio = dynamic(() => import('@/components/LandingPageStudio'), { ssr: false });
const WhatsappAdminStudio = dynamic(() => import('@/components/WhatsappAdminStudio'), { ssr: false });
const AiStudioHub = dynamic(() => import('@/components/AiStudioHub'), { ssr: false });
const EmployeePanel = dynamic(() => import('@/components/EmployeePanel'), { ssr: false });
const GameStudio = dynamic(() => import('@/components/GameStudio'), { ssr: false });
const DocForge = dynamic(() => import('@/components/DocForge'), { ssr: false });
const DakwahStudio = dynamic(() => import('@/components/DakwahStudio'), { ssr: false });
const AppsScriptStudio = dynamic(() => import('@/components/AppsScriptStudio'), { ssr: false });
const VideoTrimmerStudio = dynamic(() => import('@/components/VideoTrimmerStudio'), { ssr: false });
const LetterStudio = dynamic(() => import('@/components/LetterStudio'), { ssr: false });
const TiensStudio = dynamic(() => import('@/components/TiensStudio'), { ssr: false });
const AdminPanel = dynamic(() => import('@/components/AdminPanel'), { ssr: false });
const SlideStudio = dynamic(() => import('@/components/SlideStudio'), { ssr: false });
const PdfStudio = dynamic(() => import('@/components/PdfStudio'), { ssr: false });
const FileTypeStudio = dynamic(() => import('@/components/FileTypeStudio'), { ssr: false });
import ToolStudio, { TOOL_STUDIOS } from '@/components/ToolStudio';
import { FILE_TYPE_STUDIOS } from '@/lib/file-type-studios';
const ArtifactsPanel = dynamic(() => import('@/components/ArtifactsPanel'), { ssr: false });
const HealthStudio = dynamic(() => import('@/components/HealthStudio'), { ssr: false });
const SettingsPanel = dynamic(() => import('@/components/SettingsPanel'), { ssr: false });
const StartupHealthBanner = dynamic(() => import('@/components/StartupHealthBanner'), { ssr: false });
const CommandPalette = dynamic(() => import('@/components/CommandPalette'), { ssr: false });
import { WorkspaceAttachmentProvider, AttachmentScopeProvider } from '@/components/WorkspaceAttachments';
import { StudioSendBar, StudioSendProvider } from '@/components/SendToServiceBar';
import StudioHistoryBar from '@/components/StudioHistoryBar';
import { StudioUndoProvider } from '@/lib/studio-undo';
import { WorkspaceExit, WorkspaceNav } from '@/components/WorkspaceNav';
import { routePrompt } from '@/lib/router';
import { clearShareHash, consumeShare, TAB_FOR_SHARE, type ShareImport } from '@/lib/share';
import { onGagalMenyimpan, peringatanGagalMenyimpan, uid } from '@/lib/store';
import { flushOfflineQueue } from '@/lib/offline-queue';
import { isStrictOffline } from '@/lib/offline-strict';
import { streamChat } from '@/lib/client';
import { hapusHasilLamaSimpanan, hitungHasilStudio } from '@/lib/studio-save';
import { loadSideChatOpenPref, saveSideChatOpenPref } from '@/lib/side-chat';
import { pasangPenjagaError } from '@/lib/error-watch';
import { bolehTinggalkanPanel } from '@/lib/admin-guard';
import { useActiveProfile, useConversations, useSettings, useStatus } from '@/lib/hooks';
import { useTabHistory } from '@/lib/use-tab-history';
import type { PromptSeed, Source } from '@/lib/types';
import type { StudioModule } from '@/lib/studio-catalog';
import { loadApps } from '@/lib/apps';

/** Tab yang memakai komponen studio yang sama dengan tab lain berbagi satu riwayat versi. */
const HISTORY_STUDIO: Partial<Record<Tab, string>> = { vibecoding: 'aicode' };

export default function Home() {
  const [tab, setTab] = useState<Tab>('home');
  const [navOpen, setNavOpen] = useState(false);
  const [navMini, setNavMini] = useState(false);
  const [exited, setExited] = useState(false);
  const [seed, setSeed] = useState<PromptSeed | null>(null);
  const [share, setShare] = useState<ShareImport | null>(null);
  const [gagalSimpan, setGagalSimpan] = useState('');
  const [konfirmasiHapusLama, setKonfirmasiHapusLama] = useState(false);
  const [jumlahHasil, setJumlahHasil] = useState(0);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [studioRevision, setStudioRevision] = useState(0);
  const [sideChatOpen, setSideChatOpen] = useState(false);
  const [appTabId, setAppTabId] = useState<string | undefined>(undefined);
  const [apps, setApps] = useState<{ id: string; name: string; updatedAt: number; html: string }[]>([]);
  const { profileId, switchProfile } = useActiveProfile();
  const { settings, update, ready } = useSettings(profileId);
  const convs = useConversations('chat', profileId);
  const { status, cooldown, setCooldownFor } = useStatus(settings);
  useTabHistory(tab, setTab);

  // Update daftar aplikasi untuk kartu chat bila daftar berubah.
  useEffect(() => {
    setApps(loadApps().map((a) => ({ id: a.id, name: a.name, updatedAt: a.updatedAt, html: a.html })));
  }, []);

  // Pindah tab lewat navigasi utama lewat penjaga Panel Admin (perubahan belum disimpan).
  const gantiTab = useCallback(
    async (next: Tab) => {
      if (next === tab) return;
      if (!(await bolehTinggalkanPanel())) return;
      setTab(next);
    },
    [tab],
  );

  // Lisensi Pro yang lewat tanggal kedaluwarsa otomatis kembali ke paket Gratis.
  useEffect(() => {
    if (!ready || settings.plan !== 'pro' || !settings.proExpiresAt) return;
    const akhir = new Date(`${settings.proExpiresAt}T23:59:59Z`).getTime();
    if (Number.isFinite(akhir) && akhir < Date.now()) update({ plan: 'free' });
  }, [ready, settings.plan, settings.proExpiresAt, update]);

  // Panel dasbor kiri bisa diperkecil menjadi ikon saja atau diperbesar kembali; pilihan disimpan di perangkat.
  useEffect(() => {
    try {
      if (localStorage.getItem('superai.nav-mini') === '1') setNavMini(true);
    } catch { /* abaikan */ }
  }, []);
  const setMini = (v: boolean) => {
    setNavMini(v);
    try {
      localStorage.setItem('superai.nav-mini', v ? '1' : '0');
    } catch { /* abaikan */ }
  };

  // Panel side chat di samping studio; status buka/tutup disimpan di perangkat.
  useEffect(() => {
    if (loadSideChatOpenPref()) setSideChatOpen(true);
  }, []);
  const toggleSideChat = () => {
    const next = !sideChatOpen;
    setSideChatOpen(next);
    saveSideChatOpenPref(next);
  };

  // Command palette: Ctrl/Cmd+K atau event dari tombol Dasbor.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setPaletteOpen(false);
      }
    };
    const onOpen = () => setPaletteOpen(true);
    window.addEventListener('keydown', onKey);
    window.addEventListener('superai:palette', onOpen);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('superai:palette', onOpen);
    };
  }, []);

  // Studio dapat meminta pindah ke Pengaturan (mis. tombol kelola koneksi layanan).
  useEffect(() => {
    const onSettings = () => setTab('settings');
    window.addEventListener('superai:settings', onSettings);
    return () => window.removeEventListener('superai:settings', onSettings);
  }, []);

  // Riwayat tab untuk tombol Kembali: tab sebelumnya disimpan saat pindah tab.
  const tabStack = useRef<Tab[]>([]);
  const prevTab = useRef<Tab | null>(null);
  const goingBack = useRef(false);
  useEffect(() => {
    if (prevTab.current === tab) return;
    if (goingBack.current) {
      goingBack.current = false;
      prevTab.current = tab;
      return;
    }
    if (prevTab.current) tabStack.current = [...tabStack.current.slice(-29), prevTab.current];
    prevTab.current = tab;
  }, [tab]);
  const kembali = () => {
    const target = tabStack.current.pop();
    if (!target) return;
    goingBack.current = true;
    void gantiTab(target);
  };

  // Galat peramban captured sejak awal supaya tab Periksa & Perbaiki punya bukti.
  useEffect(() => {
    pasangPenjagaError();
    return onGagalMenyimpan(setGagalSimpan);
  }, []);

  useEffect(() => {
    const tertunda = peringatanGagalMenyimpan();
    if (tertunda) setGagalSimpan(tertunda);
  }, []);

  // Tautan berbagi #bagikan=… diimpor sekali saat dibuka, lalu hash-nya dibersihkan.
  useEffect(() => {
    const imp = consumeShare();
    clearShareHash();
    if (imp) {
      setShare(imp);
      setTab(TAB_FOR_SHARE[imp.kind]);
    }
  }, []);

  const providerLabel =
    (Object.entries(status?.providers ?? {}).find(([, p]) => p.active)?.[1].label ?? '') +
    (status?.providers?.ollama?.active ? ' + lokal' : '');

  /**
   * Prompt cepat: bila tab tujuan disebut (mis. Satu Studio), buka tab itu; bila tidak,
   * pilih tab yang cocok lewat router dan bawa teksnya ke kolom input tab itu.
   */
  const launch = (text: string, targetTab?: Tab) => {
    if (targetTab) {
      setTab(targetTab);
      setSeed({ text, at: Date.now() });
      return;
    }
    const r = routePrompt(text);
    const target: Tab = r.primary.kind === 'tab' ? r.primary.tab : 'chat';
    setTab(target);
    setSeed({ text, at: Date.now(), mode: r.primary.mode });
  };

  const launchStudio = (module: StudioModule) => {
    setTab(module.engine);
    setSeed({ text: module.prompt, at: Date.now(), mode: module.mode, moduleId: module.id, title: module.title });
  };

  const seedProps = { seed, onSeedApplied: () => setSeed(null) };

  if (exited) return <WorkspaceExit onReopen={() => setExited(false)} />;

  return (
    <AttachmentScopeProvider scope={tab}>
    <WorkspaceAttachmentProvider>
    <StudioSendProvider>
    <StudioUndoProvider>
    <div className="flex h-[100dvh] overflow-hidden">
      <Sidebar
        tab={tab}
        setTab={gantiTab}
        conversations={convs.list}
        activeId={convs.activeId}
        onSelect={convs.setActiveId}
        onNew={() => {
          convs.create('chat');
          setTab('chat');
        }}
        onRemove={convs.remove}
        onClearAll={() => {
          if (confirm('Hapus seluruh riwayat percakapan di perangkat ini?')) {
            convs.list.forEach((c) => convs.remove(c.id));
          }
        }}
        providerLabel={providerLabel}
        plan={settings.plan}
        cooldown={cooldown}
        open={navOpen}
        setOpen={setNavOpen}
        mini={navMini}
        setMini={setMini}
      />

      <main className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-3 border-b border-white/5 px-4 py-2.5 md:hidden">
          <button onClick={() => setNavOpen(true)} className="btn btn-ghost !px-2">
            <Menu className="h-4 w-4" />
          </button>
          <span className="brand-text flex items-center gap-1 text-sm font-bold">
            <Sparkles className="h-4 w-4" /> SuperAI Studio
          </span>
          {cooldown > 0 && <span className="chip !border-amber-500/40 !text-amber-300">kuota {cooldown}s</span>}
        </div>

        <WorkspaceNav tab={tab} setTab={gantiTab} onBack={kembali} canBack={tabStack.current.length > 0 && tab !== 'home'} onExit={() => setExited(true)} sideChatOpen={sideChatOpen} onToggleSideChat={toggleSideChat} />

        {ready && <StartupHealthBanner settings={settings} onOpenSettings={() => void gantiTab('settings')} onOpenHealth={() => void gantiTab('health')} />}

        {share && (
          <div className="flex items-center gap-2 border-b border-emerald-500/25 bg-emerald-500/10 px-4 py-2 text-[12px] text-emerald-200">
            <Share2 className="h-3.5 w-3.5 shrink-0" />
            <span className="min-w-0 flex-1">{share.note}</span>
            <button onClick={() => setShare(null)} className="rounded p-1 text-emerald-300/70 hover:bg-white/10" title="Tutup">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {gagalSimpan && (
          <>
          <div className="flex items-center gap-2 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-[12px] text-amber-200">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span className="min-w-0 flex-1">{gagalSimpan}</span>
            <button
              onClick={() => {
                setJumlahHasil(hitungHasilStudio().jumlah);
                setKonfirmasiHapusLama(true);
              }}
              className="shrink-0 rounded-lg bg-amber-500/20 px-2 py-0.5 text-[11px] hover:bg-amber-500/30"
            >
              Hapus semua hasil studio
            </button>
            <button onClick={() => setTab('health')} className="shrink-0 rounded-lg bg-amber-500/20 px-2 py-0.5 text-[11px] hover:bg-amber-500/30">
              Periksa
            </button>
            <button onClick={() => setGagalSimpan('')} className="rounded p-1 text-amber-300/70 hover:bg-white/10" title="Tutup">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {konfirmasiHapusLama && (
            <div className="mt-2 rounded-xl border border-rose-400/30 bg-rose-500/10 p-3 text-[11px] leading-relaxed text-rose-100">
              <p className="font-semibold text-rose-200">Hapus semua hasil studio?</p>
              <p className="mt-1">
                Ini akan menghapus hasil yang tersimpan dari <strong>semua</strong> studio ({jumlahHasil} hasil). Input yang
                sedang diketik di layar tetap ada, tetapi hasil yang dihapus tidak bisa dikembalikan. Lanjutkan?
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setKonfirmasiHapusLama(false)}
                  className="rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-white/15"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const dihapus = hapusHasilLamaSimpanan();
                    setKonfirmasiHapusLama(false);
                    setGagalSimpan(dihapus > 0 ? '' : 'Gagal menghapus hasil: penyimpanan peramban diblokir.');
                  }}
                  className="rounded-lg bg-rose-500/30 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-rose-500/40"
                >
                  Hapus semua hasil
                </button>
              </div>
            </div>
          )}
          </>
        )}

        <div className="min-h-0 flex-1" key={`${tab}-${studioRevision}`}>
          {tab === 'satu' && (
            <UniversalStudio
              settings={settings}
              {...seedProps}
              onOpenStudio={(target, text) => {
                setTab(target);
                setSeed({ text, at: Date.now() });
              }}
            />
          )}
          {tab === 'home' && (
            <Dashboard
              onNavigate={gantiTab}
              onQuickPrompt={launch}
              providerLabel={providerLabel}
              status={status}
              plan={settings.plan}
              onPlanChange={(plan) => update(plan === 'free' ? { plan: 'free', proLicense: '', proExpiresAt: '' } : { plan })}
            />
          )}
          {tab === 'globalsearch' && <GlobalSearchStudio onNavigate={gantiTab} />}
          {tab === 'catalog' && <StudioCatalog profileId={profileId} onOpen={launchStudio} />}
          {tab === 'manager' && (
            <AiToolManager
              onOpenTab={(target, nextSeed) => {
                setTab(target);
                if (nextSeed) setSeed(nextSeed);
              }}
            />
          )}
          {tab === 'aistudio' && (
            <AiStudioHub
              settings={settings}
              {...seedProps}
              onSendToStudio={({ tab: target, seed: handoffSeed }) => {
                setTab(target);
                setSeed(handoffSeed);
              }}
            />
          )}
          {tab === 'karyawan' && (
            <EmployeePanel
              profileId={profileId}
              onOpenChat={(text, mode) => {
                setTab('chat');
                setSeed({ text, at: Date.now(), mode });
              }}
              onOpenStudio={setTab}
              onDeleteRole={(id, nextId) => { /* noop */ }}
            />
          )}
          {tab === 'chat' && convs.active && (
            <ChatPanel
              conv={convs.active}
              mutate={convs.mutate}
              settings={settings}
              onQuota={setCooldownFor}
              onProvider={() => undefined}
              onSwitchTab={setTab}
              seed={seed}
              onSeedApplied={() => setSeed(null)}
              setAppTabId={setAppTabId}
              apps={apps}
            />
          )}
          {tab === 'chatai' && <ChatAiStudio settings={settings} onQuota={setCooldownFor} {...seedProps} />}
          {tab === 'bangunapp' && <BangunAplikasiStudio {...seedProps} />}
          {tab === 'ads' && <AdsStudio settings={settings} {...seedProps} onOpenVideo={(text) => { setTab('video'); setSeed({ text, at: Date.now(), mode: 'video' }); }} />}
          {tab === 'image' && <ImageStudio settings={settings} onQuota={setCooldownFor} {...seedProps} />}
          {tab === 'photo' && <PhotoStudio settings={settings} {...seedProps} />}
          {tab === 'database' && <DatabaseStudio {...seedProps} />}
          {tab === 'app' && <AppStudio settings={settings} onQuota={setCooldownFor} {...seedProps} initialProjectId={appTabId} />}
          {tab === 'apppro' && <AppStudio settings={settings} onQuota={setCooldownFor} preset="pro" {...seedProps} initialProjectId={appTabId} />}
          {tab === 'website' && <AppStudio settings={settings} onQuota={setCooldownFor} preset="website" {...seedProps} initialProjectId={appTabId} />}
          {tab === 'tiens' && <TiensStudio settings={settings} onQuota={setCooldownFor} />}
          {tab === 'admin' && (
            <AdminPanel
              plan={settings.plan}
              proExpiresAt={settings.proExpiresAt}
              onActivatePro={(lisensi) => update({ plan: 'pro', proLicense: lisensi.code, proExpiresAt: lisensi.exp })}
            />
          )}
          {tab === 'coder' && <CoderAgent settings={settings} onQuota={setCooldownFor} {...seedProps} />}
          {tab === 'aicode' && <AiCodeStudio settings={settings} onQuota={setCooldownFor} {...seedProps} />}
          {tab === 'vibecoding' && <AiCodeStudio settings={settings} onQuota={setCooldownFor} {...seedProps} />}
          {tab === 'reason' && <ReasonLab settings={settings} onQuota={setCooldownFor} {...seedProps} />}
          {tab === 'design' && (
            <DesignStudio settings={settings} onQuota={setCooldownFor} onSwitchTab={setTab} {...seedProps} />
          )}
          {tab === 'klipper' && (
            <KlipperStudio
              settings={settings}
              {...seedProps}
              onSendToVideoEditor={(handoff) => {
                setTab('videoeditor');
                setSeed({
                  text: handoff.brief,
                  at: Date.now(),
                  mode: 'video',
                  title: 'Rencana edit dari Studio Klipper',
                  scenes: handoff.scenes,
                  voiceover: handoff.voice,
                });
              }}
            />
          )}
          {tab === 'copywriting' && (
            <CopywritingStudio
              settings={settings}
              {...seedProps}
              onSendToWhatsApp={({ variant, product, channel, tone }) => {
                setTab('whatsappadmin');
                setSeed({
                  text: variant.headline || product || 'Variasi dari Studio Copywriting',
                  at: Date.now(),
                  title: 'Variasi dari Studio Copywriting',
                  variant,
                  product,
                  channel,
                  inputs: { business: product, tone },
                });
              }}
              onSendToLanding={({ brief, business, cta }) => {
                setTab('landingpage');
                setSeed({
                  text: brief,
                  at: Date.now(),
                  title: 'Copy dari Studio Copywriting',
                  inputs: { business, cta },
                });
              }}
            />
          )}
          {tab === 'creative' && <CreativeStudio {...seedProps} />}
          {tab === 'videoeditor' && (
            <VideoEditorStudio
              settings={settings}
              {...seedProps}
              onSendToVideo={(brief) => {
                setTab('video');
                setSeed({ text: brief, at: Date.now(), mode: 'video', title: 'Rencana edit dari Studio Video Editor' });
              }}
            />
          )}
          {tab === 'metaads' && (
            <MetaAdsStudio
              settings={settings}
              {...seedProps}
              onSendToLanding={({ brief, business, cta }) => {
                setTab('landingpage');
                setSeed({
                  text: brief,
                  at: Date.now(),
                  title: 'Kampanye dari Studio Meta Ads',
                  inputs: { business, cta },
                });
              }}
            />
          )}
          {tab === 'landingpage' && <LandingPageStudio settings={settings} {...seedProps} />}
          {tab === 'whatsappadmin' && <WhatsappAdminStudio settings={settings} {...seedProps} onOpenVideo={() => setTab('video')} />}
          {tab === 'game' && <GameStudio settings={settings} onQuota={setCooldownFor} {...seedProps} />}
          {tab === 'video' && <VideoStudio settings={settings} onQuota={setCooldownFor} {...seedProps} />}
          {tab === 'film' && <FilmStudio settings={settings} onQuota={setCooldownFor} onSwitchTab={setTab} {...seedProps} />}
          {tab === 'dramina' && <DraminaStudio settings={settings} {...seedProps} />}
          {tab === 'animation' && <AnimationStudio settings={settings} onQuota={setCooldownFor} {...seedProps} />}
          {tab === 'animation3d' && <Animation3DStudio settings={settings} {...seedProps} />}
          {tab === 'animation4d' && <Animation4DStudio settings={settings} {...seedProps} />}
          {tab === 'game2d' && <Game2DStudio settings={settings} {...seedProps} />}
          {tab === 'game4d' && <Game4DStudio settings={settings} {...seedProps} />}
          {tab === 'promptvideo' && (
            <PromptVideoStudio
              settings={settings}
              {...seedProps}
              onOpenAnimation={(text) => {
                setTab('animation');
                setSeed({ text, at: Date.now(), mode: 'video' });
              }}
            />
          )}
          {tab === 'data' && <DataStudio {...seedProps} />}
          {tab === 'files' && <FileStudio {...seedProps} />}
          {tab === 'fileeditor' && <FileEditorStudio profileId={profileId} {...seedProps} />}
          {tab === 'arsipcdocx' && <ArsipLampiranStudio arsipId="cdocx" />}
          {tab === 'arsipqoder' && <ArsipLampiranStudio arsipId="Qoder" />}
          {tab === 'arsipgameku' && <ArsipLampiranStudio arsipId="Gameku_Retro_SNES" />}
          {tab === 'arsiptekken' && <ArsipLampiranStudio arsipId="tekken-3-recompiled-2-1" />}
          {tab === 'voice' && <VoiceStudio settings={settings} onSwitchTab={setTab} {...seedProps} />}
          {tab === 'music' && <MusicLab settings={settings} onQuota={setCooldownFor} {...seedProps} />}
          {tab === 'doc' && <DocForge settings={settings} onQuota={setCooldownFor} {...seedProps} />}
          {tab === 'dakwah' && <DakwahStudio settings={settings} {...seedProps} />}
          {tab === 'appsscript' && <AppsScriptStudio settings={settings} {...seedProps} />}
          {tab === 'videotrimmer' && <VideoTrimmerStudio settings={settings} {...seedProps} />}
          {tab === 'surat' && <LetterStudio profileId={profileId} settings={settings} onQuota={setCooldownFor} {...seedProps} />}
          {tab === 'slide' && <SlideStudio profileId={profileId} settings={settings} onQuota={setCooldownFor} {...seedProps} />}
          {tab === 'pdf' && <PdfStudio {...seedProps} />}
          {FILE_TYPE_STUDIOS.map((studio) => tab === studio.id && <FileTypeStudio key={studio.id} studio={studio} {...seedProps} />)}
          {TOOL_STUDIOS.map((meta) => tab === meta.id && <ToolStudio key={meta.id} meta={meta} plan={settings.plan} {...seedProps} />)}
          {tab === 'artifacts' && <ArtifactsPanel />}
          {tab === 'health' && <HealthStudio settings={settings} {...seedProps} />}
          {tab === 'search' && <SearchPanel settings={settings} {...seedProps} />}
          {tab === 'translate' && <TranslateStudio settings={settings} onQuota={setCooldownFor} {...seedProps} />}
          {tab === 'notes' && <NoteStudio {...seedProps} />}
          {tab === 'settings' && <SettingsPanel settings={settings} onUpdate={update} profileId={profileId} onProfileChange={switchProfile} />}
        </div>
        <StudioHistoryBar
          studio={HISTORY_STUDIO[tab] ?? tab}
          onRestored={() => setStudioRevision((n) => n + 1)}
        />
        <StudioSendBar />
      </main>

      <SideChat open={sideChatOpen} onClose={toggleSideChat} settings={settings} onQuota={setCooldownFor} tab={tab} onSwitchTab={setTab} setAppTabId={setAppTabId} />

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onNavigate={(t) => {
          setPaletteOpen(false);
          void gantiTab(t);
        }}
        onAsk={(text) => {
          setPaletteOpen(false);
          launch(text);
        }}
      />
    </div>
    </StudioUndoProvider>
    </StudioSendProvider>
    </WorkspaceAttachmentProvider>
    </AttachmentScopeProvider>
  );
}
