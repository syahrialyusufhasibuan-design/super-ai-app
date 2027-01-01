'use client';
import { useEffect, useMemo, useState } from 'react';
import { Brain, Check, Crown, Database, Download, Eye, EyeOff, Loader2, Lock, MessageCircle, PlugZap, Plus, RefreshCw, Rocket, Save, Settings2, Trash2, Upload, UserRound, WifiOff, Zap } from 'lucide-react';
import { fetchStatus, testAnthropic, type StatusResult } from '@/lib/client';
import { DEFAULT_SETTINGS, download } from '@/lib/store';
import {
  collectSecrets,
  createVault,
  lockVault,
  MIN_PASSPHRASE,
  onVaultChange,
  removeVault,
  unlockVault,
  vaultStatus,
  type VaultStatus,
} from '@/lib/secret-vault';
import { OFFLINE_MODE_EVENT } from '@/lib/offline-strict';
import { createProfile, exportProfileData, importProfileData, loadProfiles, ownsWorkspaceKey, type WorkspaceProfile } from '@/lib/profiles';
import { BACKUP_MIN_PASSPHRASE, buildFullBackupFile, importFullBackup, parseFullBackupFile } from '@/lib/backup';
import { LS_BUDGET, formatBytes, measureStorage, type StorageMeter } from '@/lib/storage-meter';
import { MODEL_SLOTS } from '@/lib/modes';
import { ANTHROPIC_DEFAULT_MODEL, ANTHROPIC_MODELS, normalizeAnthropicModel } from '@/lib/anthropic-models';
import { DEFAULT_KILO_MODEL, normalizeKiloModel } from '@/lib/kilo';
import type { ModelInfo } from '@/lib/models';
import type { ProviderId, Settings } from '@/lib/types';
import ConnectionsPanel from '@/components/ConnectionsPanel';
import { FITUR_GRATIS, FITUR_PRO, HARGA_PRO, PERIODE_PRO, PERBANDINGAN_PAKET } from '@/lib/plan';
import {
  loadAgentMemory,
  memoryMarkdown,
  saveAgentMemory,
  withMemoryIndex,
  withMemoryTopic,
  withoutMemoryTopic,
  type AgentMemory,
} from '@/lib/nexus';

const PROVIDERS: { id: ProviderId; name: string; note: string }[] = [
  { id: 'auto', name: 'Otomatis (terbaik tersedia)', note: 'lokal → cloud → Kilo Gateway → OVH → LLM7' },
  { id: 'kilo', name: 'Kilo Gateway publik', note: `Tanpa kunci: ${DEFAULT_KILO_MODEL} dan model :free (200 perm./jam)` },
  { id: 'ovh', name: 'OVH publik', note: 'Tanpa kunci: DeepSeek V4.1 Flash, Qwen3.5 397B, VL 72B (±2 perm./menit)' },
  { id: 'llm7', name: 'LLM7 publik', note: 'Tanpa kunci tier turbo: default gpt-oss:20b; model lain bisa kena kuota anonim' },
  { id: 'pollinations', name: 'Pollinations gratis', note: 'API klasik dimatikan penyedia sejak 15 Des 2026 — hanya cadangan terakhir' },
  { id: 'ollama', name: 'Ollama di PC ini', note: 'Unlimited + vision, perlu install' },
  { id: 'local', name: 'Server lokal lain', note: 'LM Studio / llama.cpp / Jan (OpenAI /v1)' },
  { id: 'openrouter', name: 'OpenRouter', note: '14 model ":free", perlu kunci gratis' },
  { id: 'gemini', name: 'Google Gemini', note: 'Tier gratis, sangat dermawan' },
  { id: 'groq', name: 'Groq', note: 'Tier gratis, tercepat' },
  { id: 'custom', name: 'Endpoint kustom (OpenAI-kompatibel)', note: 'Mistral, Cohere, HuggingFace, dsb. — butuh base URL + kunci + model' },
  { id: 'anthropic', name: 'Anthropic Claude', note: 'API asli Anthropic (bukan proxy); butuh kunci Claude' },
];

const TIER_LABEL: Record<string, string> = { keyless: 'tanpa kunci', local: 'lokal', byok: 'perlu kunci' };

/** Pos yang isinya karya pengguna — aman dihapus setelah konfirmasi. Kunci/provider tidak termasuk. */
const DELETABLE = [
  'superai.conversations.v1',
  'superai.agent.memory.v1',
  'superai.gallery.v1',
  'superai.apps.v1',
  'superai.appdata.v1',
  'superai.coder.v1',
  'superai.aicode.v1',
  'superai.games.v1',
  'superai.songs.v1',
  'superai.transcripts.v1',
  'superai.designs.v1',
  'superai.reason.v1',
  'superai.reports.v1',
  'superai.animation.v1',
  'superai.film.v1',
  'superai.video-prompt.v1',
  'superai.surat.v1',
  'superai.slide.v1',
  'superai.health-report.v1',
  'superai.coder.checkpoints.v1',
  'superai.design.handoff.v1',
];

export default function SettingsPanel({ settings, onUpdate, profileId, onProfileChange }: { settings: Settings; onUpdate: (p: Partial<Settings>) => void; profileId?: string; onProfileChange?: (id: string) => void }) {
  const [status, setStatus] = useState<StatusResult | null>(null);
  const [profiles, setProfiles] = useState<WorkspaceProfile[]>([]);
  const [newProfile, setNewProfile] = useState('');
  const [busy, setBusy] = useState(false);
  const [showKeys, setShowKeys] = useState(false);
  const [saved, setSaved] = useState(false);
  const [meter, setMeter] = useState<StorageMeter | null>(null);
  const [storageBusy, setStorageBusy] = useState(true);
  const [profileNote, setProfileNote] = useState('');
  const [profileError, setProfileError] = useState('');
  const [fullBusy, setFullBusy] = useState(false);
  const [fullNote, setFullNote] = useState('');
  const [fullError, setFullError] = useState('');
  const [fullPass, setFullPass] = useState('');
  const [fullIncludeKeys, setFullIncludeKeys] = useState(true);
  const [fullIncludeHistory, setFullIncludeHistory] = useState(true);
  const [memory, setMemory] = useState<AgentMemory | null>(null);
  const [memIndex, setMemIndex] = useState('');
  const [memTitle, setMemTitle] = useState('');
  const [memBody, setMemBody] = useState('');
  const [memNote, setMemNote] = useState('');
  const [anthropicBusy, setAnthropicBusy] = useState(false);
  const [anthropicTest, setAnthropicTest] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [licenseInput, setLicenseInput] = useState('');
  const [licenseBusy, setLicenseBusy] = useState(false);
  const [licenseMsg, setLicenseMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [vault, setVault] = useState<VaultStatus>('none');
  const [vaultPass, setVaultPass] = useState('');
  const [vaultConfirm, setVaultConfirm] = useState('');
  const [vaultBusy, setVaultBusy] = useState(false);
  const [vaultMsg, setVaultMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const remeasure = async () => {
    setStorageBusy(true);
    setMeter(await measureStorage());
    setStorageBusy(false);
  };

  const refresh = async () => {
    setBusy(true);
    try {
      setStatus(await fetchStatus(settings, undefined, true));
    } catch {
      // Mode offline ketat atau server mati: katalog tetap kosong tanpa galat halaman.
      setStatus(null);
    } finally {
      setBusy(false);
    }
  };

  const buatBrankas = async () => {
    setVaultMsg(null);
    if (vaultPass.length < MIN_PASSPHRASE) {
      setVaultMsg({ kind: 'err', text: `Frasa sandi minimal ${MIN_PASSPHRASE} karakter.` });
      return;
    }
    if (vaultPass !== vaultConfirm) {
      setVaultMsg({ kind: 'err', text: 'Konfirmasi frasa sandi tidak sama.' });
      return;
    }
    setVaultBusy(true);
    try {
      await createVault(vaultPass, collectSecrets(settings as unknown as Record<string, unknown>));
      // Tulis ulang pengaturan tanpa kunci plaintext; simpan kunci di brankas saja.
      onUpdate({});
      setVault(vaultStatus());
      setVaultPass('');
      setVaultConfirm('');
      setVaultMsg({ kind: 'ok', text: 'Brankas dibuat. Kunci API sekarang terenkripsi di perangkat ini.' });
    } catch (e) {
      setVaultMsg({ kind: 'err', text: e instanceof Error ? e.message : 'Gagal membuat brankas.' });
    } finally {
      setVaultBusy(false);
    }
  };

  const bukaBrankas = async () => {
    setVaultMsg(null);
    setVaultBusy(true);
    try {
      await unlockVault(vaultPass);
      onUpdate({});
      setVault(vaultStatus());
      setVaultPass('');
      setVaultMsg({ kind: 'ok', text: 'Brankas terbuka. Kunci API tersedia untuk sesi tab ini.' });
    } catch (e) {
      setVaultMsg({ kind: 'err', text: e instanceof Error ? e.message : 'Gagal membuka brankas.' });
    } finally {
      setVaultBusy(false);
    }
  };

  const kunciBrankas = () => {
    lockVault();
    onUpdate({});
    setVault(vaultStatus());
    setVaultMsg({ kind: 'ok', text: 'Brankas dikunci. Kunci API dihapus dari memori tab ini.' });
  };

  const hapusBrankas = () => {
    if (!window.confirm('Hapus brankas terenkripsi beserta semua kunci API yang tersimpan di dalamnya?')) return;
    removeVault();
    onUpdate({});
    setVault(vaultStatus());
    setVaultMsg({ kind: 'ok', text: 'Brankas dan kunci API di dalamnya dihapus dari perangkat ini.' });
  };

  useEffect(() => {
    refresh();
    remeasure();
    setProfiles(loadProfiles());
    setVault(vaultStatus());
    const mem = loadAgentMemory();
    setMemory(mem);
    setMemIndex(mem.index);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => onVaultChange(() => setVault(vaultStatus())), []);

  useEffect(() => {
    setVault(vaultStatus());
    if (profileId) setProfiles(loadProfiles());
    const mem = loadAgentMemory();
    setMemory(mem);
    setMemIndex(mem.index);
  }, [profileId]);

  const simpanMemori = (next: AgentMemory, note: string) => {
    if (!saveAgentMemory(next)) {
      setMemNote('Gagal menyimpan memori: penyimpanan perangkat mungkin penuh.');
      return;
    }
    setMemory(loadAgentMemory());
    setMemNote(note);
  };

  const patch = (p: Partial<Settings>) => {
    onUpdate(p);
    setSaved(true);
    setTimeout(() => setSaved(false), 1200);
  };

  /** Verifikasi kode lisensi Pro ke server, lalu simpan status Pro beserta tanggal kedaluwarsanya. */
  const aktifkanLisensi = async () => {
    const kode = licenseInput.trim();
    if (!kode) {
      setLicenseMsg({ kind: 'err', text: 'Tempel kode lisensi Pro lebih dulu.' });
      return;
    }
    setLicenseBusy(true);
    setLicenseMsg(null);
    try {
      const res = await fetch('/api/license', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: kode }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; payload?: { sub?: string; exp?: string } };
      if (!res.ok || !data?.ok || !data.payload?.exp) throw new Error(data?.error || `HTTP ${res.status}`);
      const sub = data.payload.sub || 'Pelanggan Pro';
      const exp = data.payload.exp;
      patch({ plan: 'pro', proLicense: kode, proExpiresAt: exp });
      setLicenseInput('');
      setLicenseMsg({ kind: 'ok', text: `Lisensi Pro aktif untuk ${sub} sampai ${exp}. Kuota AI 500/hari dan ekspor Word/PDF sudah terbuka.` });
    } catch (e) {
      setLicenseMsg({ kind: 'err', text: e instanceof Error ? e.message : 'Aktivasi lisensi gagal.' });
    } finally {
      setLicenseBusy(false);
    }
  };

  const ujiAnthropic = async () => {
    setAnthropicBusy(true);
    setAnthropicTest(null);
    try {
      const r = await testAnthropic(settings);
      const usage = r.usage?.input_tokens != null ? ` (${r.usage.input_tokens} token masuk, ${r.usage.output_tokens ?? 0} keluar)` : '';
      setAnthropicTest({
        kind: 'ok',
        text: `Terhubung ke ${r.model} dalam ${r.ms} ms${usage}. Balasan uji: "${r.reply || '(kosong)'}"`,
      });
    } catch (e) {
      setAnthropicTest({ kind: 'err', text: e instanceof Error ? e.message : 'Uji koneksi gagal.' });
    } finally {
      setAnthropicBusy(false);
    }
  };

  const setSlot = (key: string, spec: string) => patch({ models: { ...(settings.models ?? {}), [key]: spec } });

  // Migrasi otomatis: model Claude dan Kilo lama yang sudah pensiun diganti model aktif.
  useEffect(() => {
    const next = normalizeAnthropicModel(settings.anthropicModel);
    if (next !== settings.anthropicModel) onUpdate({ anthropicModel: next });
    const nextKilo = normalizeKiloModel(settings.kiloModel);
    if (nextKilo !== settings.kiloModel) onUpdate({ kiloModel: nextKilo });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.anthropicModel, settings.kiloModel]);

  /** Semua model teks yang bisa dipilih, tanpa kunci lebih dulu supaya tetap bisa dicoba sebelum mengisi kunci. */
  const pickable = useMemo<ModelInfo[]>(() => {
    const list = (status?.catalog?.models ?? []).filter((m) => m.kind !== 'image');
    const rank = (m: ModelInfo) => (m.tier === 'keyless' ? 0 : m.tier === 'local' ? 1 : 2);
    return [...list].sort((a, b) => rank(a) - rank(b) || a.provider.localeCompare(b.provider) || a.label.localeCompare(b.label));
  }, [status]);
  const proPaymentUrl = /^https:\/\//i.test(settings.proPaymentUrl.trim()) ? settings.proPaymentUrl.trim() : '';

  const field = (key: keyof Settings, label: string, placeholder = '', secret = false) => {
    const lockedByVault = secret && vault === 'locked';
    return (
      <label className="block text-xs text-zinc-400">
        <span className="flex items-center gap-1">
          {label}
          {secret && (
            <button type="button" onClick={() => setShowKeys((v) => !v)} className="text-zinc-500 hover:text-zinc-300">
              {showKeys ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
            </button>
          )}
        </span>
        <input
          type={secret && !showKeys ? 'password' : 'text'}
          value={String(settings[key] ?? '')}
          onChange={(e) => patch({ [key]: e.target.value } as Partial<Settings>)}
          placeholder={lockedByVault ? 'Terkunci di brankas — buka brankas dulu' : placeholder}
          disabled={lockedByVault}
          className="input mt-1 font-mono text-xs disabled:opacity-50"
          spellCheck={false}
        />
      </label>
    );
  };

  return (
    <section className="h-full overflow-y-auto p-5">
      <header className="mb-4 flex items-center gap-2">
        <Settings2 className="h-5 w-5 text-indigo-400" />
        <h2 className="text-xl font-bold text-white">Pengaturan penyedia AI</h2>
        {saved && <span className="chip !border-emerald-500/40 !text-emerald-300"><Check className="mr-1 inline h-3 w-3" />tersimpan</span>}
      </header>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="glass rounded-2xl p-4">
          <h3 className="mb-3 text-sm font-semibold text-white">Prioritas penyedia</h3>
          <div className="space-y-2">
            {PROVIDERS.map((p) => {
              const st = status?.providers?.[p.id === 'auto' ? 'pollinations' : p.id];
              const active = settings.provider === p.id;
              const isAuto = p.id === 'auto';
              return (
                <button
                  key={p.id}
                  onClick={() => patch({ provider: p.id })}
                  className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left transition ${
                    active ? 'border-indigo-500 bg-indigo-500/10' : 'border-white/10 bg-white/[0.02] hover:border-white/20'
                  }`}
                >
                  <span className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${isAuto || st?.active ? 'bg-emerald-400' : 'bg-zinc-600'}`} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-zinc-100">{p.name}</span>
                    <span className="block text-[11px] text-zinc-500">{p.note}</span>
                    {st?.models?.length ? (
                      <span className="mt-1 block truncate text-[11px] text-emerald-300/80">terdeteksi: {st.models.slice(0, 4).join(', ')}</span>
                    ) : null}
                  </span>
                </button>
              );
            })}
          </div>
          <button onClick={refresh} className="btn btn-ghost mt-3 !py-1.5 text-xs">
            <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} /> Deteksi ulang penyedia
          </button>
        </div>

        <div className="space-y-4">
          <div className="glass rounded-2xl p-4" data-testid="vault-card">
            <h3 className="mb-1 flex items-center gap-2 text-sm font-semibold text-white">
              <Lock className="h-4 w-4 text-emerald-300" /> Brankas kunci API (terenkripsi)
            </h3>
            <p className="mb-3 text-[11px] leading-relaxed text-zinc-500">
              Kunci API (OpenRouter, Gemini, Groq, Pixazo, Netlify, Claude, endpoint kustom) dienkripsi AES-GCM 256-bit dengan frasa sandi
              lalu disimpan di perangkat ini. Frasa sandi tidak pernah disimpan. Setelah halaman dimuat ulang, brankas terkunci sampai Anda membukanya.
              Brankas terkunci otomatis setelah 5 menit tanpa aktivitas atau saat tab ini disembunyikan. Tab lain di peramban ini ikut tersinkron saat brankas
              dibuka atau dikunci manual.
            </p>
            <div className="flex items-center gap-2 text-xs text-zinc-400">
              <span>Status brankas:</span>
              <span
                data-testid="vault-status"
                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  vault === 'unlocked' ? 'bg-emerald-500/15 text-emerald-300' : vault === 'locked' ? 'bg-amber-500/15 text-amber-300' : 'bg-white/5 text-zinc-400'
                }`}
              >
                {vault === 'none' ? 'Belum ada' : vault === 'locked' ? 'Terkunci' : 'Terbuka'}
              </span>
            </div>
            {vault === 'none' ? (
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <input
                  data-testid="vault-passphrase"
                  type="password"
                  value={vaultPass}
                  onChange={(e) => setVaultPass(e.target.value)}
                  placeholder={`Frasa sandi (min. ${MIN_PASSPHRASE} karakter)`}
                  aria-label="Frasa sandi brankas"
                  className="input !py-1.5 text-xs"
                  spellCheck={false}
                />
                <input
                  data-testid="vault-confirm"
                  type="password"
                  value={vaultConfirm}
                  onChange={(e) => setVaultConfirm(e.target.value)}
                  placeholder="Ulangi frasa sandi"
                  aria-label="Ulangi frasa sandi brankas"
                  className="input !py-1.5 text-xs"
                  spellCheck={false}
                />
                <button
                  data-testid="vault-create"
                  onClick={() => void buatBrankas()}
                  disabled={vaultBusy || !vaultPass || !vaultConfirm}
                  className="btn btn-primary !py-1.5 text-xs disabled:opacity-40 sm:col-span-2"
                >
                  {vaultBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Lock className="h-3.5 w-3.5" />} Buat brankas
                </button>
              </div>
            ) : vault === 'locked' ? (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <input
                  data-testid="vault-passphrase"
                  type="password"
                  value={vaultPass}
                  onChange={(e) => setVaultPass(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && vaultPass) void bukaBrankas();
                  }}
                  placeholder="Masukkan frasa sandi brankas"
                  aria-label="Frasa sandi brankas"
                  className="input min-w-48 flex-1 !py-1.5 text-xs"
                  spellCheck={false}
                />
                <button
                  data-testid="vault-unlock"
                  onClick={() => void bukaBrankas()}
                  disabled={vaultBusy || !vaultPass}
                  className="btn btn-primary !py-1.5 text-xs disabled:opacity-40"
                >
                  {vaultBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Lock className="h-3.5 w-3.5" />} Buka brankas
                </button>
              </div>
            ) : (
              <div className="mt-2 flex flex-wrap gap-2">
                <button data-testid="vault-lock" onClick={kunciBrankas} className="btn btn-ghost !py-1.5 text-xs">
                  <Lock className="h-3.5 w-3.5" /> Kunci brankas
                </button>
                <button data-testid="vault-remove" onClick={hapusBrankas} className="btn !py-1.5 text-xs text-rose-300 hover:bg-rose-500/10">
                  <Trash2 className="h-3.5 w-3.5" /> Hapus brankas
                </button>
              </div>
            )}
            {vaultMsg && (
              <p data-testid="vault-message" className={`mt-2 text-[11px] leading-relaxed ${vaultMsg.kind === 'ok' ? 'text-emerald-300' : 'text-rose-300'}`}>
                {vaultMsg.text}
              </p>
            )}
          </div>

          <div className="glass rounded-2xl p-4" data-testid="offline-card">
            <h3 className="mb-1 flex items-center gap-2 text-sm font-semibold text-white">
              <WifiOff className="h-4 w-4 text-amber-300" /> Mode offline ketat
            </h3>
            <p className="mb-3 text-[11px] leading-relaxed text-zinc-500">
              Saat aktif, semua panggilan jaringan ke server dan penyedia AI diblokir sebelum dikirim. Antrean offline tidak dijalankan dan chat
              menolak kiriman dengan pesan jelas. Cocok saat ingin bekerja tanpa koneksi apa pun.
            </p>
            <label className="flex items-center gap-2 text-xs text-zinc-300">
              <input
                type="checkbox"
                data-testid="offline-mode-toggle"
                checked={settings.offlineMode}
                onChange={(e) => {
                  patch({ offlineMode: e.target.checked });
                  window.dispatchEvent(new Event(OFFLINE_MODE_EVENT));
                }}
                className="accent-amber-400"
              />
              Blokir semua panggilan jaringan
            </label>
            <p data-testid="offline-mode-status" className={`mt-2 text-[11px] font-medium ${settings.offlineMode ? 'text-amber-300' : 'text-zinc-500'}`}>
              Mode offline ketat: {settings.offlineMode ? 'AKTIF' : 'nonaktif'}
            </p>
          </div>

          <div className="glass rounded-2xl p-4">
            <h3 className="mb-1 flex items-center gap-2 text-sm font-semibold text-white">
              <UserRound className="h-4 w-4 text-indigo-300" /> Profil workspace
            </h3>
            <p className="mb-3 text-[11px] leading-relaxed text-zinc-500">
              Percakapan, pengaturan, proyek Studio, dan riwayatnya terpisah per profil di browser ini. Profil Utama memakai data lama Anda.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={profileId ?? profiles[0]?.id ?? 'utama'}
                onChange={(e) => onProfileChange?.(e.target.value)}
                className="input min-w-40 flex-1 !py-1.5 text-xs"
                aria-label="Pilih profil workspace"
              >
                {profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              <input
                value={newProfile}
                onChange={(e) => setNewProfile(e.target.value)}
                placeholder="Nama profil baru"
                className="input min-w-40 flex-1 !py-1.5 text-xs"
                onKeyDown={(e) => {
                  if (e.key !== 'Enter' || !newProfile.trim()) return;
                  const p = createProfile(newProfile, settings);
                  setProfiles(loadProfiles());
                  setNewProfile('');
                  onProfileChange?.(p.id);
                }}
              />
              <button
                onClick={() => {
                  if (!newProfile.trim()) return;
                  const p = createProfile(newProfile, settings);
                  setProfiles(loadProfiles());
                  setNewProfile('');
                  onProfileChange?.(p.id);
                }}
                className="btn btn-ghost !py-1.5 text-xs"
              >
                <Plus className="h-3.5 w-3.5" /> Buat & pindah
              </button>
            </div>
            <p className="mt-2 text-[10px] text-zinc-600">Profil baru menyalin pengaturan penyedia, tetapi tidak menyalin karya atau percakapan.</p>

            <div className="mt-3 border-t border-white/10 pt-3">
              <div className="mb-1 text-xs font-semibold text-zinc-200">Cadangan profil</div>
              <p className="mb-2 text-[11px] leading-relaxed text-zinc-500">
                Ekspor menyimpan semua data profil ini (percakapan, proyek studio, pengaturan, dan kunci API) ke satu berkas JSON.
                Impor selalu membuat profil baru, jadi profil yang sudah ada tidak tertimpa.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => {
                    const pid = profileId ?? profiles[0]?.id ?? 'utama';
                    const data = exportProfileData(pid);
                    const name = (data.profile.name || 'profil').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'profil';
                    const stamp = new Date().toISOString().slice(0, 10);
                    download(`superai-profil-${name}-${stamp}.json`, JSON.stringify(data, null, 2), 'application/json');
                    setProfileError('');
                    setProfileNote(`Cadangan «${data.profile.name}» diekspor (${Object.keys(data.keys).length} pos). Simpan berkasnya di tempat aman.`);
                  }}
                  className="btn btn-ghost !py-1.5 text-xs"
                >
                  <Download className="h-3.5 w-3.5" /> Ekspor profil
                </button>
                <label className="btn btn-ghost !py-1.5 cursor-pointer text-xs">
                  <Upload className="h-3.5 w-3.5" /> Impor profil
                  <input
                    type="file"
                    accept="application/json,.json"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      setProfileError('');
                      setProfileNote('Mengimpor cadangan profil…');
                      try {
                        const res = importProfileData(await file.text());
                        setProfiles(loadProfiles());
                        setProfileNote(`Profil «${res.profile.name}» dibuat dari cadangan (${res.count} pos). Proyek dan percakapan lama tetap aman.`);
                        onProfileChange?.(res.profile.id);
                      } catch (err) {
                        setProfileNote('');
                        setProfileError(err instanceof Error ? err.message : 'Impor gagal.');
                      }
                    }}
                  />
                </label>
              </div>
              {profileNote && <p className="mt-2 text-[11px] text-emerald-300">{profileNote}</p>}
              {profileError && <p className="mt-2 text-[11px] text-rose-300">{profileError}</p>}
            </div>
          </div>

          <div className="glass rounded-2xl p-4">
            <h3 className="mb-1 flex items-center gap-2 text-sm font-semibold text-white">
              <Database className="h-4 w-4 text-emerald-300" /> Cadangan lengkap perangkat (berversi)
            </h3>
            <p className="mb-3 text-[11px] leading-relaxed text-zinc-500">
              Satu berkas JSON (format v1) berisi semua profil, percakapan, pengaturan, kunci API, proyek Studio Aplikasi, Qoder Agent,
              artefak, galeri, memori agen, dan workspace File & Folder (termasuk berkas biner dalam base64). Dipakai untuk pindah perangkat atau pemulihan bencana.
            </p>
            <p data-testid="full-backup-warning" className="mb-3 rounded-lg border border-amber-400/40 bg-amber-500/10 p-2.5 text-[11px] leading-relaxed text-amber-200">
              PERINGATAN: tanpa frasa sandi, berkas cadangan berisi seluruh data pribadi dan kunci API dalam bentuk TERBUKA. Siapa pun yang memegang
              berkas itu bisa membaca kuncinya. Isi frasa sandi untuk mengenkripsi berkas, atau matikan opsi kunci API/riwayat di bawah.
            </p>
            <div className="mb-3 grid gap-2 sm:grid-cols-2">
              <input
                data-testid="full-backup-passphrase"
                type="password"
                value={fullPass}
                onChange={(e) => setFullPass(e.target.value)}
                placeholder={`Frasa sandi cadangan (opsional, min. ${BACKUP_MIN_PASSPHRASE} karakter)`}
                aria-label="Frasa sandi cadangan lengkap"
                className="input !py-1.5 text-xs"
                spellCheck={false}
              />
              <div className="flex flex-col justify-center gap-1 text-[11px] text-zinc-300">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    data-testid="full-backup-keys"
                    checked={fullIncludeKeys}
                    onChange={(e) => setFullIncludeKeys(e.target.checked)}
                    className="accent-emerald-400"
                  />
                  Sertakan kunci API dan brankas
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    data-testid="full-backup-history"
                    checked={fullIncludeHistory}
                    onChange={(e) => setFullIncludeHistory(e.target.checked)}
                    className="accent-emerald-400"
                  />
                  Sertakan riwayat percakapan dan workspace berkas
                </label>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                disabled={fullBusy}
                onClick={async () => {
                  setFullBusy(true);
                  setFullNote('');
                  setFullError('');
                  try {
                    const result = await buildFullBackupFile({
                      passphrase: fullPass || undefined,
                      includeHistory: fullIncludeHistory,
                      includeKeys: fullIncludeKeys,
                    });
                    const bytes = new TextEncoder().encode(result.content);
                    download(result.filename, result.content, 'application/json');
                    setFullNote(
                      `Cadangan lengkap diekspor: ${result.backup.source.profiles} profil, ${result.backup.source.keys} pos, ${result.backup.source.workspaces} workspace. Berkas ${formatBytes(bytes.length)}. ` +
                        (result.encrypted ? 'Terenkripsi dengan frasa sandi.' : 'TIDAK terenkripsi — berisi data terbuka, simpan di tempat aman.'),
                    );
                    setFullPass('');
                  } catch (err) {
                    setFullError(err instanceof Error ? err.message : 'Ekspor gagal.');
                  } finally {
                    setFullBusy(false);
                  }
                }}
                className="btn btn-ghost !py-1.5 text-xs"
              >
                <Download className="h-3.5 w-3.5" /> Ekspor semua data
              </button>
              <label className="btn btn-ghost !py-1.5 cursor-pointer text-xs">
                <Upload className="h-3.5 w-3.5" /> Impor gabung (aman)
                <input
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    setFullBusy(true);
                    setFullNote('');
                    setFullError('');
                    try {
                      const parsed = await parseFullBackupFile(await file.text(), fullPass);
                      const res = await importFullBackup(parsed, 'merge');
                      setProfiles(loadProfiles());
                      setFullPass('');
                      setFullNote(`Impor gabung selesai: ${res.profiles.length} profil baru, ${res.keys} pos, ${res.workspaces} workspace. Profil lama tetap utuh.`);
                      if (res.firstProfileId) onProfileChange?.(res.firstProfileId);
                    } catch (err) {
                      setFullError(err instanceof Error ? err.message : 'Impor gagal.');
                    } finally {
                      setFullBusy(false);
                    }
                  }}
                />
              </label>
              <label className="btn btn-ghost !py-1.5 cursor-pointer text-xs">
                <Trash2 className="h-3.5 w-3.5" /> Impor ganti semua (destruktif)
                <input
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    setFullBusy(true);
                    setFullNote('');
                    setFullError('');
                    try {
                      const parsed = await parseFullBackupFile(await file.text(), fullPass);
                      setFullPass('');
                      if (!window.confirm(`Ganti SEMUA data di perangkat ini dengan cadangan (${parsed.source.profiles} profil, ${parsed.source.keys} pos, ${parsed.source.workspaces} workspace)? Data yang ada sekarang akan ditimpa.`)) {
                        setFullBusy(false);
                        return;
                      }
                      const res = await importFullBackup(parsed, 'replace');
                      setFullNote(`Impor ganti semua selesai: ${res.profiles.length} profil, ${res.keys} pos, ${res.workspaces} workspace. Memuat ulang…`);
                      window.setTimeout(() => window.location.reload(), 900);
                    } catch (err) {
                      setFullError(err instanceof Error ? err.message : 'Impor gagal.');
                    } finally {
                      setFullBusy(false);
                    }
                  }}
                />
              </label>
            </div>
            {fullBusy && <p className="mt-2 text-[11px] text-zinc-400">Memproses…</p>}
            {fullNote && <p className="mt-2 text-[11px] text-emerald-300">{fullNote}</p>}
            {fullError && <p className="mt-2 text-[11px] text-rose-300">{fullError}</p>}
          </div>

          <div className="glass rounded-2xl p-4">
            <h3 className="mb-1 flex items-center gap-2 text-sm font-semibold text-white">
              <Brain className="h-4 w-4 text-violet-300" /> Memori agen (MEMORY.md + topik)
            </h3>
            <p className="mb-3 text-[11px] leading-relaxed text-zinc-500">
              Konsep memori berkas dari Nexus, disimpan di perangkat untuk profil ini. Isinya ikut dikirim ke Chat dan Coder Agent
              sebagai konteks (maks. 6.000 karakter). Jangan tulis rahasia atau kunci API di sini.
            </p>
            <label className="block text-xs text-zinc-400">
              Indeks MEMORY.md
              <textarea
                value={memIndex}
                onChange={(e) => setMemIndex(e.target.value)}
                rows={3}
                placeholder="Contoh: Pengguna bekerja di dinas desa; bahasa jawaban Indonesia; proyek utama: aplikasi kasir."
                className="input mt-1 text-xs"
              />
            </label>
            <button
              onClick={() => memory && simpanMemori(withMemoryIndex(memory, memIndex), 'Indeks MEMORY.md tersimpan.')}
              className="btn btn-ghost mt-2 !py-1.5 text-xs"
            >
              <Save className="h-3.5 w-3.5" /> Simpan indeks
            </button>
            {memory?.topics.length ? (
              <ul className="mt-3 space-y-1.5">
                {memory.topics.map((t) => (
                  <li key={t.id} className="flex items-start gap-2 rounded-lg border border-white/10 bg-white/[0.02] p-2 text-xs">
                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-zinc-200">{t.title}</div>
                      <div className="line-clamp-2 whitespace-pre-wrap text-[11px] text-zinc-500">{t.content}</div>
                    </div>
                    <button
                      onClick={() => memory && simpanMemori(withoutMemoryTopic(memory, t.id), `Topik «${t.title}» dihapus.`)}
                      className="rounded p-1 text-zinc-500 hover:bg-white/10 hover:text-rose-300"
                      title={`Hapus topik ${t.title}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-[11px] text-zinc-600">Belum ada topik memori.</p>
            )}
            <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
              <input
                value={memTitle}
                onChange={(e) => setMemTitle(e.target.value)}
                placeholder="Judul topik"
                className="input !py-1.5 text-xs"
              />
              <textarea
                value={memBody}
                onChange={(e) => setMemBody(e.target.value)}
                rows={2}
                placeholder="Isi topik (memory/<judul>.md)"
                className="input !py-1.5 text-xs"
              />
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button
                disabled={!memory || !memTitle.trim() || !memBody.trim()}
                onClick={() => {
                  if (!memory) return;
                  simpanMemori(withMemoryTopic(memory, memTitle, memBody), `Topik «${memTitle.trim()}» tersimpan.`);
                  setMemTitle('');
                  setMemBody('');
                }}
                className="btn btn-ghost !py-1.5 text-xs disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" /> Tambah/timpa topik
              </button>
              {memory && (
                <button
                  onClick={() => download('MEMORY.md', memoryMarkdown(memory), 'text/markdown')}
                  className="btn btn-ghost !py-1.5 text-xs"
                >
                  <Download className="h-3.5 w-3.5" /> Unduh MEMORY.md
                </button>
              )}
            </div>
            {memNote && <p className="mt-2 text-[11px] text-emerald-300">{memNote}</p>}
          </div>

          <div className="glass rounded-2xl p-4">
            <h3 className="mb-1 flex items-center gap-2 text-sm font-semibold text-white">
              <MessageCircle className="h-4 w-4 text-cyan-300" /> Gaya bahasa manusiawi
            </h3>
            <p className="mb-3 text-[11px] leading-relaxed text-zinc-500">AI memakai kalimat yang hangat, jelas, dan tidak kaku: ikut bahasa dan nada Anda, tidak membuka dengan basa-basi klise, serta jujur bila belum pasti. Informasi yang belum pasti tetap dinyatakan apa adanya.</p>
            <label className="flex items-center gap-2 text-xs text-zinc-300">
              <input type="checkbox" checked={settings.humanMode} onChange={(e) => patch({ humanMode: e.target.checked })} className="accent-cyan-400" />
              Aktifkan mode manusiawi untuk Chat, Studio Aplikasi, Surat, Slide, Video, Film, dan Animasi
            </label>
          </div>

          <div className="glass rounded-2xl p-4">
            <h3 className="mb-1 flex items-center gap-2 text-sm font-semibold text-white">
              <Crown className="h-4 w-4 text-amber-300" /> Paket Gratis & Pro
            </h3>
            <p className="mb-3 text-[11px] leading-relaxed text-zinc-500">
              Gratis membuka semua studio, agen AI, dan 1.100.000 modul katalog dengan kuota AI 30 permintaan/hari. Pro ({HARGA_PRO} {PERIODE_PRO}) menaikkan kuota AI menjadi 500 permintaan/hari, membuka ekspor Word (.docx) dan PDF di 10 studio alat lokal, memberi badge Pro, dan mendukung pengembangan.
              Aktivasi memakai kode lisensi Pro setelah pembayaran; kode diverifikasi tanda tangan HMAC-nya oleh server, bukan sekadar tombol aktif.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className={`rounded-xl border p-3 ${settings.plan === 'free' ? 'border-emerald-500/50 bg-emerald-500/10' : 'border-white/10 bg-white/[0.02]'}`}>
                <div className="flex items-center justify-between"><span className="text-sm font-semibold text-white">Gratis</span><span className="text-xs text-emerald-300">Rp0</span></div>
                <p className="mt-2 text-[11px] leading-relaxed text-zinc-400">{FITUR_GRATIS.join(' · ')}</p>
                <button
                  onClick={() => patch({ plan: 'free', proLicense: '', proExpiresAt: '' })}
                  disabled={settings.plan === 'free' && !settings.proLicense}
                  className="btn btn-ghost mt-3 w-full !py-1.5 text-xs disabled:opacity-60"
                >
                  {settings.plan === 'free' ? 'Paket aktif' : 'Pindah ke Gratis'}
                </button>
              </div>
              <div className={`rounded-xl border p-3 ${settings.plan === 'pro' ? 'border-amber-400/50 bg-amber-500/10' : 'border-white/10 bg-white/[0.02]'}`}>
                <div className="flex items-center justify-between"><span className="text-sm font-semibold text-white">Pro</span><span className="text-xs text-amber-200">{HARGA_PRO} {PERIODE_PRO}</span></div>
                <p className="mt-2 text-[11px] leading-relaxed text-zinc-400">{FITUR_PRO.join(' · ')}</p>
                <div className={`mt-3 rounded-lg px-2.5 py-1.5 text-[11px] ${settings.plan === 'pro' ? 'bg-amber-500/15 text-amber-200' : 'bg-white/5 text-zinc-500'}`}>
                  {settings.plan === 'pro'
                    ? `Pro aktif${settings.proExpiresAt ? ` sampai ${settings.proExpiresAt}` : ''}`
                    : settings.proExpiresAt
                      ? `Lisensi terakhir berakhir ${settings.proExpiresAt} — tidak aktif`
                      : 'Belum aktif — butuh kode lisensi'}
                </div>
                {settings.plan === 'pro' && (
                  <button
                    onClick={() => { patch({ plan: 'free', proLicense: '', proExpiresAt: '' }); setLicenseMsg(null); }}
                    className="btn btn-ghost mt-2 w-full !py-1.5 text-xs"
                  >
                    Nonaktifkan Pro di perangkat ini
                  </button>
                )}
              </div>
            </div>
            <div className="mt-3 overflow-hidden rounded-xl border border-white/10">
              <table className="w-full text-left text-[11px]">
                <thead className="bg-white/[0.03] text-[10px] uppercase tracking-wider text-zinc-500">
                  <tr>
                    <th className="px-3 py-1.5 font-semibold">Fitur</th>
                    <th className="px-3 py-1.5 font-semibold">Gratis</th>
                    <th className="px-3 py-1.5 font-semibold text-amber-200/80">Pro</th>
                  </tr>
                </thead>
                <tbody>
                  {PERBANDINGAN_PAKET.map((row) => (
                    <tr key={row.fitur} className="border-t border-white/5">
                      <td className="px-3 py-1.5 text-zinc-300">{row.fitur}</td>
                      <td className="px-3 py-1.5 text-zinc-400">{row.gratis}</td>
                      <td className="px-3 py-1.5 text-amber-200/90">{row.pro}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-3">
              {field('proPaymentUrl', 'Tautan pembayaran Pro (opsional)', 'https://…')}
              <button
                onClick={() => proPaymentUrl && window.open(proPaymentUrl, '_blank', 'noopener,noreferrer')}
                disabled={!proPaymentUrl}
                className="btn btn-ghost mt-2 !py-1.5 text-xs disabled:opacity-40"
              >
                <Crown className="h-3.5 w-3.5" /> 1) Buka tautan pembayaran
              </button>
              {!proPaymentUrl && <p className="mt-1 text-[10px] text-zinc-600">Belum ada tautan HTTPS. Pemilik aplikasi mengisi tautan pembayaran (mis. Midtrans/Xendit/Stripe Payment Link) di sini.</p>}
            </div>
            <div className="mt-3 rounded-xl border border-amber-400/20 bg-amber-500/[0.04] p-3">
              <label className="block text-xs text-zinc-300">
                2) Tempel kode lisensi Pro dari email setelah pembayaran diterima
                <textarea
                  value={licenseInput}
                  onChange={(e) => setLicenseInput(e.target.value)}
                  rows={2}
                  placeholder="SAI1.…"
                  className="input mt-1.5 w-full resize-none font-mono text-[11px]"
                  spellCheck={false}
                  aria-label="Kode lisensi Pro"
                />
              </label>
              <button
                onClick={() => void aktifkanLisensi()}
                disabled={licenseBusy || !licenseInput.trim()}
                className="btn mt-2 !py-1.5 text-xs text-amber-100 hover:bg-amber-500/15 disabled:opacity-40"
              >
                {licenseBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Crown className="h-3.5 w-3.5" />} Aktifkan lisensi Pro
              </button>
              {licenseMsg && (
                <p className={`mt-2 text-[11px] leading-relaxed ${licenseMsg.kind === 'ok' ? 'text-emerald-300' : 'text-rose-300'}`}>{licenseMsg.text}</p>
              )}
              <p className="mt-2 text-[10px] leading-relaxed text-zinc-600">
                Kode berlaku sampai tanggal di dalamnya dan otomatis kembali ke Gratis saat kedaluwarsa. Setelah pembayaran diterima, webhook gateway mengirim kode lisensi ke email pembeli. Penjual tetap bisa membuat kode manual dengan <code>npm run lisensi -- --nama &quot;Nama&quot; --bulan 1</code>.
              </p>
            </div>
          </div>

          <div className="glass rounded-2xl p-4">
            <h3 className="mb-1 flex items-center gap-2 text-sm font-semibold text-white">
              <Rocket className="h-4 w-4 text-emerald-300" /> Publikasi PWA satu klik (Netlify)
            </h3>
            <p className="mb-3 text-[11px] leading-relaxed text-zinc-500">
              Tombol <b>Publikasikan</b> di Studio Aplikasi dan Qoder Agent mengunggah paket PWA ke Netlify, lalu menampilkan tautan HTTPS
              dan kode QR. Buat personal access token gratis di{' '}
              <a
                href="https://app.netlify.com/user/applications#personal-access-tokens"
                target="_blank"
                rel="noopener noreferrer"
                className="text-cyan-300 underline"
              >
                app.netlify.com/user/applications
              </a>
              . Token disimpan di browser ini saja dan hanya dikirim ke server lokal aplikasi. Bisa juga diisi lewat{' '}
              <code className="rounded bg-white/10 px-1">NETLIFY_TOKEN</code> di <code className="rounded bg-white/10 px-1">.env.local</code>.
            </p>
            {field('netlifyToken', 'Netlify personal access token', 'nfp_…', true)}
          </div>

          <div className="glass rounded-2xl p-4">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-white">
              <Zap className="h-4 w-4 text-amber-400" /> Kunci gratis (opsional, melepas batas kuota)
            </h3>
            <p className="mb-3 text-[11px] leading-relaxed text-zinc-500">
              Semua aplikasi tetap jalan tanpa mengisi ini. Kunci disimpan hanya di browser Anda (localStorage) dan dikirim ke server
              lokal aplikasi ini untuk diteruskan ke penyedia.
            </p>
            <div className="grid gap-3">
              {field('openrouterKey', 'OpenRouter key — model ":free"', 'sk-or-…', true)}
              {field('geminiKey', 'Google AI Studio key (tier gratis)', 'AIza…', true)}
              {field('groqKey', 'Groq key (tier gratis)', 'gsk_…', true)}
              {field('pixazoApiKey', 'Pixazo API key (image-to-video berbayar)', 'Ocp-Apim-Subscription-Key', true)}
            </div>
          </div>

          <div className="glass rounded-2xl p-4">
            <h3 className="mb-3 text-sm font-semibold text-white">Endpoint kustom (OpenAI-kompatibel)</h3>
            <p className="mb-3 text-[11px] leading-relaxed text-zinc-500">
              Pakai kunci dari penyedia lain yang membuka endpoint OpenAI /v1 (Mistral, Cohere, HuggingFace, Anthropic lewat proxy, dsb.).
              Isi base URL, kunci, dan nama model; modelnya akan ikut daftar pilihan per tugas.
            </p>
            <div className="grid gap-3">
              {field('customBase', 'Base URL (akhiri /v1)', 'https://api.mistral.ai/v1')}
              {field('customKey', 'API key', 'sk-…', true)}
              {field('customModel', 'Nama model', 'mistral-large-latest')}
            </div>
          </div>

          <div className="glass rounded-2xl p-4">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-white">
              <Brain className="h-4 w-4 text-amber-400" /> Anthropic Claude (API asli)</h3>
            <p className="mb-3 text-[11px] leading-relaxed text-zinc-500">
              Claude berjalan lewat endpoint Anthropic yang asli (<code className="rounded bg-white/10 px-1">/v1/messages</code>, header{' '}
              <code className="rounded bg-white/10 px-1">x-api-key</code>), bukan proxy OpenAI. Butuh kunci Claude dari{' '}
              <a href="https://console.anthropic.com/settings/keys" target="_blank" rel="noreferrer" className="text-amber-300 underline">
                console.anthropic.com/settings/keys
              </a>
              . Aktifkan &quot;Anthropic Claude&quot; di Prioritas penyedia untuk memakainya, atau pilih modelnya di Model per jenis tugas.
            </p>
            <div className="grid gap-3">
              {field('anthropicKey', 'Kunci Claude', 'sk-ant-api03-', true)}
              <label className="block text-xs text-zinc-400">
                Model Claude
                <select
                  value={settings.anthropicModel || ANTHROPIC_DEFAULT_MODEL}
                  onChange={(e) => patch({ anthropicModel: e.target.value })}
                  className="input mt-1 text-xs"
                >
                  {ANTHROPIC_MODELS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label} — {m.id}
                    </option>
                  ))}
                  {settings.anthropicModel && !ANTHROPIC_MODELS.some((m) => m.id === settings.anthropicModel) && (
                    <option value={settings.anthropicModel}>{settings.anthropicModel} (kustom)</option>
                  )}
                </select>
              </label>
              {field('anthropicModel', 'Atau tulis ID model Claude sendiri', ANTHROPIC_DEFAULT_MODEL)}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={ujiAnthropic}
                disabled={anthropicBusy || !settings.anthropicKey?.trim()}
                className="btn btn-ghost text-xs disabled:opacity-50"
              >
                {anthropicBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PlugZap className="h-3.5 w-3.5" />}
                {anthropicBusy ? 'Menguji…' : 'Uji koneksi Anthropic'}
              </button>
              <span className="text-[10.5px] text-zinc-600">
                Mengirim satu permintaan kecil ke /v1/messages dengan kunci dan model di atas.
              </span>
            </div>
            {anthropicTest && (
              <p className={`mt-2 text-[11px] ${anthropicTest.kind === 'ok' ? 'text-emerald-300' : 'text-rose-300'}`}>
                {anthropicTest.text}
              </p>
            )}
          </div>

          <div className="glass rounded-2xl p-4">
            <h3 className="mb-1 flex items-center gap-2 text-sm font-semibold text-white">
              <Zap className="h-4 w-4 text-cyan-400" /> Model per jenis tugas
            </h3>
            <p className="mb-3 text-[11px] leading-relaxed text-zinc-500">
              {pickable.length} model terdeteksi ({Object.entries(status?.catalog?.sources ?? {})
                .filter(([, v]) => v)
                .map(([k]) => k)
                .join(', ') || 'hanya katalog bawaan'}). Pilih satu model untuk tiap pekerjaan — penyedia lain tetap dipakai sebagai
              cadangan bila model pilihan mogok, jadi pilihan yang butuh kunci tidak akan mengunci aplikasi.
            </p>
            <div className="grid gap-3">
              {MODEL_SLOTS.map((slot) => (
                <label key={slot.key} className="block text-xs text-zinc-400">
                  <span className="flex items-baseline justify-between gap-2">
                    <span>{slot.label}</span>
                    <span className="text-[10px] text-zinc-600">{slot.hint}</span>
                  </span>
                  <select
                    value={settings.models?.[slot.key] || 'auto'}
                    onChange={(e) => setSlot(slot.key, e.target.value)}
                    className="input mt-1 text-xs"
                  >
                    <option value="auto">Auto — rantai fallback terbaik</option>
                    {pickable.map((m) => (
                      <option key={m.spec} value={m.spec}>
                        {m.label} · {TIER_LABEL[m.tier]}
                        {m.vision ? ' · vision' : ''}
                        {m.ctx ? ` · ${(m.ctx / 1000).toFixed(0)}k` : ''}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            <button onClick={refresh} className="btn btn-ghost mt-3 !py-1.5 text-xs">
              <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} /> Ambil daftar model terbaru
            </button>
          </div>

          <div className="glass rounded-2xl p-4">
            <h3 className="mb-3 text-sm font-semibold text-white">AI lokal (tanpa batas & tanpa internet)</h3>
            <div className="grid gap-3">
              {field('ollamaBase', 'Alamat Ollama', 'http://127.0.0.1:11434')}
              {field('ollamaModel', 'Model Ollama', 'llama3.2 / qwen2.5-coder / llava')}
              {field('localBase', 'Alamat server lokal lain (OpenAI /v1)', 'http://127.0.0.1:1234/v1')}
              {field('localModel', 'Model lokal lain', 'nama model di LM Studio / llama.cpp / Jan')}
            </div>
            <ol className="mt-3 list-decimal space-y-1 pl-4 text-[11px] leading-relaxed text-zinc-500">
              <li>Unduh ollama.com/download lalu install.</li>
              <li>Buka terminal: <code className="rounded bg-white/10 px-1">ollama pull llama3.2</code></li>
              <li>Untuk gambar: <code className="rounded bg-white/10 px-1">ollama pull llava</code>.</li>
              <li>LM Studio/llama.cpp: nyalakan server, pastikan alamat /v1 di atas bisa dibuka.</li>
              <li>Pilih penyedia lokal di atas, lalu klik Deteksi ulang — modelnya muncul di daftar pilihan per tugas.</li>
            </ol>
            <p className="mt-2 text-[11px] leading-relaxed text-emerald-300/80">
              Selama Ollama atau LM Studio sedang berjalan, aplikasinya dipakai otomatis lebih dulu walau kolom model dibiarkan
              kosong — jawabannya tidak mengenal kuota maupun internet. Mesin tanpa kunci tetap jadi cadangan bila model lokal
              sedang sibuk.
            </p>
          </div>

          <div className="glass rounded-2xl p-4">
            <h3 className="mb-3 text-sm font-semibold text-white">Parameter model</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs text-zinc-400">
                Kreativitas: {settings.temperature.toFixed(2)}
                <input type="range" min={0} max={1.5} step={0.05} value={settings.temperature} onChange={(e) => patch({ temperature: Number(e.target.value) })} className="mt-3 w-full accent-indigo-400" />
              </label>
              <label className="text-xs text-zinc-400">
                Panjang maksimum: {settings.maxTokens} token
                <input type="range" min={400} max={16000} step={100} value={settings.maxTokens} onChange={(e) => patch({ maxTokens: Number(e.target.value) })} className="mt-3 w-full accent-indigo-400" />
              </label>
              {field('referrer', 'Referrer (identitas ke penyedia gratis)', 'super-ai-app')}
              {field('ovhModel', 'Model OVH publik (tanpa kunci)', 'DeepSeek-V4.1-Flash-1017 / Qwen3.5-397B-A17B / Qwen2.5-VL-72B-Instruct')}
              {field('llm7Model', 'Model LLM7 turbo (tanpa kunci)', 'gpt-oss:20b / mistral-Nemo-Instruct-2407')}
              {field('kiloModel', 'Model Kilo Gateway (tanpa kunci)', DEFAULT_KILO_MODEL)}
              {field('openrouterModel', 'Model OpenRouter cadangan', 'nvidia/nemotron-3-ultra-550b-a55b:free')}
              {field('geminiModel', 'Model Gemini cadangan', 'gemini-2.5-flash')}
              {field('groqModel', 'Model Groq cadangan', 'llama-3.3-70b-versatile')}
            </div>
            <button
              onClick={() => {
                onUpdate({ ...DEFAULT_SETTINGS });
                setTimeout(refresh, 100);
              }}
              className="btn mt-3 !py-1.5 text-xs text-rose-300 hover:bg-rose-500/10"
            >
              <Trash2 className="h-3.5 w-3.5" /> Reset pengaturan & hapus kunci
            </button>
          </div>

          <div className="glass rounded-2xl p-4">
            <ConnectionsPanel profileId={profileId} />
          </div>

          <div className="glass rounded-2xl p-4">
            <h3 className="mb-1 flex items-center gap-2 text-sm font-semibold text-white">
              <Database className="h-4 w-4 text-cyan-300" /> Penyimpanan perangkat
            </h3>
            <p className="mb-3 text-[11px] leading-relaxed text-zinc-500">
              Semua hasil kerja disimpan di peramban ini. Lampiran gambar masuk sebagai dataURL, jadi pos riwayat
              percakapan biasanya paling besar.
            </p>
            {!meter ? (
              <p className="text-xs text-zinc-500">{storageBusy ? 'Mengukur…' : 'Pengukuran belum jalan.'}</p>
            ) : (
              <>
                <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className={`h-full transition-all ${meter.level === 'kritis' ? 'bg-rose-500' : meter.level === 'perhatian' ? 'bg-amber-400' : 'bg-emerald-400'}`}
                    style={{ width: `${Math.max(2, meter.percent)}%` }}
                  />
                </div>
                <p className="mt-2 text-xs text-zinc-400">
                  {formatBytes(meter.localBytes)} dari batas {formatBytes(LS_BUDGET)} localStorage ({meter.percent}%) ·{' '}
                  {meter.rows.length} pos data
                  {meter.quotaPercent != null ? ` · seluruh asal ${meter.quotaPercent}% dari ${formatBytes(meter.quota ?? 0)}` : ''}
                </p>
                {meter.level !== 'aman' && (
                  <p
                    className={`mt-2 rounded-xl px-3 py-2 text-xs leading-relaxed ${
                      meter.level === 'kritis' ? 'bg-rose-500/10 text-rose-200' : 'bg-amber-500/10 text-amber-200'
                    }`}
                  >
                    {meter.level === 'kritis'
                      ? 'Penyimpanan hampir penuh (di atas 90%). Pengisian baru bisa gagal tanpa peringatan: hapus pos terbesar di bawah ini, lalu muat ulang halaman.'
                      : 'Penyimpanan sudah lewat 75%. Sebaiknya rapikan pos terbesar sebelum menambahkan proyek baru.'}
                  </p>
                )}
                <ul className="mt-3 space-y-1.5">
                  {meter.rows.map((r) => (
                    <li key={r.key} className="flex items-center gap-2 text-xs">
                      <span className="min-w-0 flex-1 truncate text-zinc-300" title={r.key}>
                        {r.label}
                      </span>
                      <span className="text-[10px] text-zinc-500">{r.entries} item</span>
                      <span className="w-16 text-right tabular-nums text-zinc-400">{formatBytes(r.bytes)}</span>
                      {DELETABLE.includes(r.key.split('@')[0]) && ownsWorkspaceKey(r.key, profileId) && (
                        <button
                          onClick={() => {
                            if (confirm(`Hapus «${r.label}» dari perangkat ini? Hasilnya tidak bisa dibatalkan.`)) {
                              localStorage.removeItem(r.key);
                              location.reload();
                            }
                          }}
                          className="rounded p-1 text-zinc-500 hover:bg-white/10 hover:text-rose-300"
                          title={`Hapus ${r.key}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </>
            )}
            <button onClick={remeasure} className="btn mt-3 !py-1.5 text-xs" disabled={storageBusy}>
              <RefreshCw className={`h-3.5 w-3.5 ${storageBusy ? 'animate-spin' : ''}`} /> Ukur ulang
            </button>
          </div>
        </div>
      </div>

      {status && (
        <div className="glass mt-4 rounded-2xl p-4 text-xs">
          <div className="mb-2 flex flex-wrap gap-2">
            {Object.entries(status.capabilities).map(([k, v]) => (
              <span key={k} className={`chip ${v ? '!border-emerald-500/40 !text-emerald-300' : '!border-zinc-700'}`}>
                {v ? '✓' : '○'} {k}
              </span>
            ))}
          </div>
          <p className="text-zinc-500">
            Model teks gratis aktif: {status.freeTextModels.map((m) => m.name).join(', ') || '—'} · pencarian web: {status.search?.note ?? '—'} ·
            gambar: {status.image?.note ?? '—'} · antrean kuota: teks {Math.ceil((status.gate.text ?? 0) / 1000)}s / gambar{' '}
            {Math.ceil((status.gate.image ?? 0) / 1000)}s · cache: {status.gate.cached} item
          </p>
        </div>
      )}
    </section>
  );
}
