'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { DEFAULT_SETTINGS, loadConversations, loadSettingsBundle, loadSettingsBundleFromVault, markConversationsRemoved, newConversation, saveConversations, saveSettings } from './store';
import { activeProfileId, setActiveProfile, workspaceKey, type WorkspaceProfile } from './profiles';
import { onVaultChange } from './secret-vault';
import { fetchStatus, type StatusResult } from './client';
import { batasAi, kuotaAi, type KuotaAi } from './plan';
import type { Conversation, PlanId, PromptSeed, Settings } from './types';

/**
 * Menerima prompt cepat dari dasbor di tab mana pun. Tanpa ini, teks hanya sampai ke panel chat
 * sehingga tombol dasbor yang mengarah ke studio lain berpindah tab tanpa membawa permintaannya.
 */
export function usePromptSeed(
  seed: PromptSeed | null | undefined,
  pakai: (text: string, mode?: PromptSeed['mode']) => void,
  sudahDipakai?: () => void,
) {
  const pegang = useRef(pakai);
  pegang.current = pakai;
  const lapor = useRef(sudahDipakai);
  lapor.current = sudahDipakai;
  useEffect(() => {
    if (!seed?.text) return;
    // Effect muat proyek tersimpan pada komponen sering dideklarasikan setelah hook ini.
    // Satu tick memastikan seed katalog menang, bukan ditimpa proyek lama.
    const timer = setTimeout(() => {
      pegang.current(seed.text, seed.mode);
      lapor.current?.();
    }, 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed?.at, seed?.text]);
}

export function useSettings(profileId?: string) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let aktif = true;
    setSettings(loadSettingsBundle().settings);
    setReady(true);
    // Lengkapi dengan salinan terenkripsi vault-integration bila brankas terbuka.
    void loadSettingsBundleFromVault().then((bundle) => {
      if (aktif && bundle) setSettings(bundle.settings);
    });
    const key = workspaceKey('superai.settings.v1');
    const revKey = workspaceKey('superai.settings.revision.v1');
    const sync = (e: StorageEvent) => {
      if (e.key === key || e.key === revKey) setSettings(loadSettingsBundle().settings);
    };
    window.addEventListener('storage', sync);
    // Brankas bisa terbuka/terkunci dari tab lain: muat ulang pengaturan agar kunci rahasia ikut berubah.
    const offVault = onVaultChange(() => {
      setSettings(loadSettingsBundle().settings);
      void loadSettingsBundleFromVault().then((bundle) => {
        if (aktif && bundle) setSettings(bundle.settings);
      });
    });
    return () => {
      aktif = false;
      window.removeEventListener('storage', sync);
      offVault();
    };
  }, [profileId]);

  const update = useCallback((patch: Partial<Settings>) => {
    const bundle = loadSettingsBundle();
    const next = { ...bundle.settings, ...patch };
    const changed = Object.keys(patch) as (keyof Settings)[];
    if (saveSettings(next, changed, bundle.revision)) setSettings(next);
    else setSettings(loadSettingsBundle().settings);
  }, []);

  return { settings, update, ready };
}

/** Kuota AI hari ini untuk paket aktif; ikut diperbarui setiap kali permintaan AI dicatat. */
export function useAiQuota(plan: PlanId): KuotaAi {
  const paket: PlanId = plan === 'pro' ? 'pro' : 'free';
  const [kuota, setKuota] = useState<KuotaAi>(() => ({
    plan: paket,
    tanggal: '',
    used: 0,
    limit: batasAi(paket),
    remaining: batasAi(paket),
    resetAt: 0,
    tercatat: false,
  }));

  useEffect(() => {
    const segarkan = () => setKuota(kuotaAi(paket));
    segarkan();
    window.addEventListener('superai:ai-quota', segarkan);
    window.addEventListener('storage', segarkan);
    return () => {
      window.removeEventListener('superai:ai-quota', segarkan);
      window.removeEventListener('storage', segarkan);
    };
  }, [paket]);

  return kuota;
}

export function useActiveProfile() {
  const [profileId, setProfileId] = useState('utama');
  const [profile, setProfile] = useState<WorkspaceProfile | null>(null);

  useEffect(() => {
    const id = activeProfileId();
    setProfileId(id);
  }, []);

  const switchProfile = useCallback((id: string) => {
    const next = setActiveProfile(id);
    setProfileId(next.id);
    setProfile(next);
  }, []);

  return { profileId, profile, switchProfile };
}

export function useConversations(mode: Conversation['mode'], profileId?: string) {
  const [state, setState] = useState<{ profileId: string; list: Conversation[]; activeId: string }>({ profileId: '', list: [], activeId: '' });
  const list = state.profileId === profileId || !profileId ? state.list : [];
  const activeId = state.profileId === profileId || !profileId ? state.activeId : '';

  useEffect(() => {
    let aktif = true;
    void (async () => {
      const loaded = await loadConversations();
      if (!aktif) return;
      const first = loaded[0] ?? newConversation(mode);
      setState({ profileId: profileId ?? '', list: loaded.length ? loaded : [first], activeId: first.id });
    })();
    const key = workspaceKey('superai.conversations.v1');
    const deletedKey = workspaceKey('superai.conversations.deleted.v1');
    const sync = (e: StorageEvent) => {
      if (e.key !== key && e.key !== deletedKey) return;
      void loadConversations().then((next) => {
        setState((prev) => {
          if ((prev.profileId ?? '') !== (profileId ?? '')) return prev;
          return { ...prev, list: next, activeId: next.some((c) => c.id === prev.activeId) ? prev.activeId : next[0]?.id ?? '' };
        });
      });
    };
    window.addEventListener('storage', sync);
    return () => {
      aktif = false;
      window.removeEventListener('storage', sync);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileId]);

  useEffect(() => {
    if (profileId ? state.profileId === profileId : Boolean(state.profileId)) void saveConversations(state.list);
  }, [state, profileId]);

  const active = list.find((c) => c.id === activeId) ?? list[0];

  const mutate = useCallback((id: string, fn: (c: Conversation) => Conversation) => {
    setState((prev) => ({ ...prev, list: prev.list.map((c) => (c.id === id ? { ...fn(c), updatedAt: Date.now() } : c)) }));
  }, []);

  const create = useCallback(
    (m: Conversation['mode'] = mode) => {
      const c = newConversation(m);
      setState((prev) => ({ ...prev, list: [c, ...prev.list], activeId: c.id }));
      return c;
    },
    [mode],
  );

  const remove = useCallback((id: string) => {
    markConversationsRemoved([id]);
    setState((prev) => {
      const next = prev.list.filter((c) => c.id !== id);
      if (next.length === 0) {
        const fresh = newConversation('chat');
        return { ...prev, list: [fresh], activeId: fresh.id };
      }
      return { ...prev, list: next, activeId: prev.activeId === id ? next[0].id : prev.activeId };
    });
  }, []);

  const rename = useCallback((id: string, title: string) => mutate(id, (c) => ({ ...c, title })), [mutate]);

  return { list, active, activeId, setActiveId: (id: string) => setState((prev) => ({ ...prev, activeId: id })), create, remove, rename, mutate };
}

/** Status penyedia + hitung mundur kuota gratis. */
export function useStatus(settings: Settings) {
  const [status, setStatus] = useState<StatusResult | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const kendali = useRef<AbortController | null>(null);

  // Hanya permintaan terakhir yang boleh menulis status: settings sering berubah cepat
  // (mis. mengetik kunci BYOK) dan balasan lama bisa menimpa hasil yang baru.
  const refresh = useCallback(async () => {
    kendali.current?.abort();
    const c = new AbortController();
    kendali.current = c;
    try {
      const s = await fetchStatus(settings, c.signal);
      if (c.signal.aborted) return;
      setStatus(s);
      setCooldown(Math.ceil((s.gate.text ?? 0) / 1000));
    } catch {
      if (!c.signal.aborted) setStatus(null);
    }
  }, [settings]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Tick hitung mundur: berhenti sendiri saat mencapai nol, lalu refresh sekali saat habis.
  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => {
      if (cooldown === 1) refresh();
      else setCooldown(cooldown - 1);
    }, 1000);
    return () => clearTimeout(id);
  }, [cooldown, refresh]);

  const setCooldownFor = useCallback((ms: number) => setCooldown(Math.max(0, Math.ceil(ms / 1000))), []);

  return { status, cooldown, refresh, setCooldownFor };
}
