'use client';

/**
 * Panel mode produksi bertahap yang dipakai bersama Studio Game, Studio Film, dan Studio Animasi.
 *
 * Komponen ini hanya mengatur alur dan tampilan tahap; isi proyek, pembuatan aset, dan ekspor
 * tetap dijalankan oleh studio masing-masing lewat props. Semua keputusan pengguna disimpan di
 * ProductionState milik induk.
 */
import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronRight,
  Download,
  FileText,
  FlaskConical,
  ListChecks,
  Loader2,
  Lock,
  Package,
  ShieldCheck,
  Unlock,
  X,
} from 'lucide-react';
import { workspaceKey } from '@/lib/profiles';
import {
  PRODUCTION_STAGES,
  PRODUCTION_STUDIO_LABEL,
  blockingPassed,
  conceptChecks,
  conceptReady,
  emptyProduction,
  loadProduction,
  productionAccess,
  productionKey,
  productionSignature,
  saveProduction,
  type ProductionCheck,
  type ProductionConcept,
  type ProductionStageId,
  type ProductionState,
  type ProductionStudio,
} from '@/lib/production';

export interface ProductionAssetAction {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  primary?: boolean;
  title?: string;
}

export interface ProductionExportAction {
  id: string;
  label: string;
  hint?: string;
  onClick: () => void;
  primary?: boolean;
  disabled?: boolean;
}

export interface ProductionModeProps {
  studio: ProductionStudio;
  state: ProductionState;
  onChange: (next: ProductionState) => void;
  hasSource: boolean;
  sourceSig: string;
  sourceLabel: string;
  defaultConcept: ProductionConcept | null;
  assetChecks: ProductionCheck[];
  assetActions?: ProductionAssetAction[];
  trialBusy?: boolean;
  onRunTrial: () => void;
  trialHint: string;
  exportActions: ProductionExportAction[];
  onDownloadManifest: () => void;
  busy?: boolean;
}

const ACCENT: Record<
  ProductionStudio,
  { chip: string; active: string; num: string; primary: string; border: string; link: string }
> = {
  game: {
    chip: 'border-orange-400/30 bg-orange-500/10 text-orange-200',
    active: 'border-orange-400/60 bg-orange-500/10 ring-1 ring-orange-400/20',
    num: 'bg-orange-400 text-orange-950',
    primary: 'bg-orange-500 text-orange-950 hover:bg-orange-400',
    border: 'border-orange-400/25',
    link: 'text-orange-200 hover:text-orange-100',
  },
  film: {
    chip: 'border-rose-400/30 bg-rose-500/10 text-rose-200',
    active: 'border-rose-400/60 bg-rose-500/10 ring-1 ring-rose-400/20',
    num: 'bg-rose-400 text-rose-950',
    primary: 'bg-rose-500 text-rose-50 hover:bg-rose-400',
    border: 'border-rose-400/25',
    link: 'text-rose-200 hover:text-rose-100',
  },
  animation: {
    chip: 'border-fuchsia-400/30 bg-fuchsia-500/10 text-fuchsia-200',
    active: 'border-fuchsia-400/60 bg-fuchsia-500/10 ring-1 ring-fuchsia-400/20',
    num: 'bg-fuchsia-400 text-fuchsia-950',
    primary: 'bg-fuchsia-500 text-fuchsia-50 hover:bg-fuchsia-400',
    border: 'border-fuchsia-400/25',
    link: 'text-fuchsia-200 hover:text-fuchsia-100',
  },
};

const STAGE_ICON: Record<ProductionStageId, typeof ListChecks> = {
  konsep: ListChecks,
  aset: Package,
  uji: FlaskConical,
  ekspor: Download,
};

const timeFmt = (ts: number) =>
  new Date(ts).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });

/** State produksi yang tersimpan per studio dan per profil workspace. */
export function useProductionState(studio: ProductionStudio) {
  const key = workspaceKey(productionKey(studio));
  const [state, setState] = useState<ProductionState>(() => emptyProduction(studio));
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    setState(loadProduction(studio, key));
    setLoaded(true);
  }, [studio, key]);
  useEffect(() => {
    if (loaded) saveProduction(state, key);
  }, [state, key, loaded]);
  return [state, setState] as const;
}

function CheckRows({ checks }: { checks: ProductionCheck[] }) {
  return (
    <ul className="mt-2 space-y-1.5">
      {checks.map((c) => (
        <li key={c.id} className="flex items-start gap-2 text-[11px]">
          {c.ok ? (
            <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
          ) : (
            <X className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${c.blocking === false ? 'text-amber-400' : 'text-rose-400'}`} />
          )}
          <div className="min-w-0">
            <p className="text-zinc-200">
              {c.label}
              {c.blocking === false && <span className="ml-1 text-[10px] text-zinc-500">(catatan)</span>}
            </p>
            <p className="text-[10px] leading-relaxed text-zinc-500">{c.detail}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

function TrialRows({ steps }: { steps: { name: string; ok: boolean; detail: string; blocking?: boolean }[] }) {
  return (
    <ul className="mt-2 space-y-1.5">
      {steps.map((s, i) => (
        <li key={`${s.name}-${i}`} className="flex items-start gap-2 text-[11px]">
          {s.ok ? (
            <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
          ) : (
            <X className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${s.blocking === false ? 'text-amber-400' : 'text-rose-400'}`} />
          )}
          <div className="min-w-0">
            <p className="text-zinc-200">
              {s.name}
              {s.blocking === false && <span className="ml-1 text-[10px] text-zinc-500">(catatan)</span>}
            </p>
            <p className="text-[10px] leading-relaxed text-zinc-500">{s.detail}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

export default function ProductionMode({
  studio,
  state,
  onChange,
  hasSource,
  sourceSig,
  sourceLabel,
  defaultConcept,
  assetChecks,
  assetActions = [],
  trialBusy = false,
  onRunTrial,
  trialHint,
  exportActions,
  onDownloadManifest,
  busy = false,
}: ProductionModeProps) {
  const accent = ACCENT[studio];
  const access = productionAccess(state, assetChecks, sourceSig);
  const conceptLocked = Boolean(state.conceptLockedAt);
  const conceptStale = conceptLocked && !access.conceptFresh;
  const blank =
    !state.concept.title.trim() &&
    !state.concept.logline.trim() &&
    state.concept.pillars.every((p) => !p.trim());
  const draft = blank && defaultConcept ? defaultConcept : state.concept;
  const draftChecks = conceptChecks(draft);
  const [copiedNote, setCopiedNote] = useState('');

  const goStage = (stage: ProductionStageId) => {
    if (!access.unlock[stage]) return;
    setCopiedNote('');
    onChange({ ...state, stage, updatedAt: Date.now() });
  };

  const unlockConcept = (withLatest: boolean) => {
    if (withLatest && defaultConcept) {
      onChange({
        ...state,
        concept: defaultConcept,
        conceptLockedAt: null,
        conceptSig: '',
        trial: null,
        stage: 'konsep',
        updatedAt: Date.now(),
      });
      setCopiedNote('Konsep diambil ulang dari proyek terbaru.');
      return;
    }
    onChange({ ...state, conceptLockedAt: null, conceptSig: '', trial: null, stage: 'konsep', updatedAt: Date.now() });
  };

  const lockConcept = () => {
    if (!conceptReady(draft) || !hasSource) return;
    const concept: ProductionConcept = {
      ...draft,
      constraints: draft.constraints.map((x) => x.trim()).filter(Boolean).slice(0, 6),
    };
    onChange({
      ...state,
      concept,
      conceptLockedAt: Date.now(),
      conceptSig: productionSignature(sourceSig, concept),
      trial: null,
      stage: 'aset',
      updatedAt: Date.now(),
    });
    setCopiedNote('');
  };

  const updateDraft = (patch: Partial<ProductionConcept>) => {
    onChange({ ...state, concept: { ...draft, ...patch }, conceptLockedAt: null, conceptSig: '' });
    setCopiedNote('');
  };

  if (!state.active) {
    return (
      <div className="mt-4 flex flex-wrap items-center gap-2 rounded-2xl border border-white/10 bg-[#0F141E] px-4 py-3">
        <ShieldCheck className="h-4 w-4 text-zinc-500" />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-zinc-200">Mode produksi bertahap nonaktif</p>
          <p className="text-[10.5px] text-zinc-500">Alur konsep → aset → uji coba → ekspor tidak mengunci apa pun saat dimatikan.</p>
        </div>
        <button
          type="button"
          onClick={() => onChange({ ...state, active: true, updatedAt: Date.now() })}
          className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-[11px] font-semibold text-zinc-200 hover:bg-white/10"
        >
          Aktifkan mode produksi
        </button>
      </div>
    );
  }

  const primaryBtn = `inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${accent.primary}`;
  const ghostBtn =
    'inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-[11px] font-semibold text-zinc-200 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40';
  const sectionTitle = 'text-[10px] font-semibold uppercase tracking-wider text-zinc-500';
  const stage = state.stage;

  const sourceHint = !hasSource
    ? 'Rakit proyek dulu di bagian atas studio. Setelah proyek ada, konsep bisa disusun, dikunci, lalu tahap lain terbuka.'
    : '';

  return (
    <section className="mt-4 rounded-2xl border border-white/10 bg-[#0B121C] p-4" aria-label={`Mode produksi bertahap ${PRODUCTION_STUDIO_LABEL[studio]}`}>
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
            <ShieldCheck className={`h-4 w-4 ${accent.link}`} />
            Mode produksi bertahap
          </h3>
          <p className="mt-0.5 max-w-3xl text-[11px] leading-relaxed text-zinc-500">
            Konsep → Aset → Uji coba → Ekspor. Tiap tahap terkunci sampai tahap sebelumnya selesai pada versi proyek yang sama.
            {sourceLabel ? ` Sumber: ${sourceLabel}.` : ''}
          </p>
        </div>
        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${accent.chip}`}>Aktif</span>
        <button
          type="button"
          onClick={() => onChange({ ...state, active: false, updatedAt: Date.now() })}
          className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[10px] font-medium text-zinc-300 hover:bg-white/10"
          title="Sembunyikan alur bertahap; tombol ekspor lama tetap tersedia"
        >
          Matikan mode
        </button>
      </div>

      <ol className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {PRODUCTION_STAGES.map((s) => {
          const unlocked = access.unlock[s.id];
          const done = access.done[s.id];
          const current = stage === s.id;
          const Icon = STAGE_ICON[s.id];
          return (
            <li key={s.id}>
              <button
                type="button"
                disabled={!unlocked}
                onClick={() => goStage(s.id)}
                aria-current={current ? 'step' : undefined}
                title={unlocked ? s.desc : 'Terkunci: selesaikan tahap sebelumnya dulu.'}
                className={`w-full rounded-xl border p-2.5 text-left transition disabled:cursor-not-allowed disabled:opacity-55 ${
                  current ? accent.active : 'border-white/10 bg-white/[0.02] hover:border-white/20'
                }`}
              >
                <span className="flex items-center gap-2">
                  <span
                    className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-bold ${
                      done ? 'bg-emerald-500 text-emerald-950' : current ? accent.num : 'bg-white/10 text-zinc-300'
                    }`}
                  >
                    {done ? <Check className="h-3.5 w-3.5" /> : s.no}
                  </span>
                  <Icon className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                  <span className="text-xs font-semibold text-white">{s.label}</span>
                  <span className="ml-auto text-[10px] text-zinc-500">
                    {done ? 'selesai' : current ? 'aktif' : unlocked ? 'terbuka' : 'terkunci'}
                  </span>
                </span>
                <span className="mt-1 block text-[10px] leading-relaxed text-zinc-500">{s.desc}</span>
              </button>
            </li>
          );
        })}
      </ol>

      <div className="mt-3 rounded-xl border border-white/10 bg-black/20 p-3">
        {sourceHint && (
          <p className="mb-3 rounded-lg border border-dashed border-white/15 px-3 py-2 text-[11px] leading-relaxed text-zinc-400">{sourceHint}</p>
        )}
        {copiedNote && stage === 'konsep' && (
          <p className="mb-3 rounded-lg border border-emerald-400/20 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-200">{copiedNote}</p>
        )}

        {stage === 'konsep' && (
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h4 className={sectionTitle}>Tahap 1 · Konsep</h4>
              {conceptLocked && !conceptStale && (
                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                  Terkunci · {timeFmt(state.conceptLockedAt || 0)}
                </span>
              )}
              {conceptStale && (
                <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">Perlu dikunci ulang</span>
              )}
            </div>

            {!hasSource ? (
              <p className="mt-2 text-[11px] leading-relaxed text-zinc-500">
                Belum ada proyek untuk dijadikan konsep. Rakit dulu di atas, lalu kembali ke tahap ini.
              </p>
            ) : conceptStale ? (
              <>
                <div className="mt-2 flex items-start gap-2 rounded-lg border border-amber-400/25 bg-amber-500/10 px-3 py-2 text-[11px] leading-relaxed text-amber-200">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    Proyek berubah setelah konsep dikunci. Konsep lama tidak lagi mewakili proyek ini, jadi aset, uji coba, dan ekspor
                    ditutup sampai konsep diperbarui dan dikunci ulang.
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {defaultConcept && (
                    <button type="button" onClick={() => unlockConcept(true)} className={primaryBtn}>
                      <Unlock className="h-3.5 w-3.5" /> Perbarui dari proyek terbaru
                    </button>
                  )}
                  <button type="button" onClick={() => unlockConcept(false)} className={ghostBtn}>
                    <Unlock className="h-3.5 w-3.5" /> Buka kunci saja
                  </button>
                </div>
              </>
            ) : conceptLocked ? (
              <>
                <div className="mt-2 rounded-xl border border-white/10 bg-white/[0.02] p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <h5 className="text-sm font-semibold text-white">{state.concept.title}</h5>
                    <span className="rounded-full bg-white/5 px-2 py-0.5 text-[10px] text-zinc-300">{state.concept.genre}</span>
                  </div>
                  <p className="mt-1 text-[11.5px] leading-relaxed text-zinc-300">{state.concept.logline}</p>
                  <dl className="mt-2 grid gap-2 text-[11px] sm:grid-cols-2">
                    <div><dt className="text-[10px] text-zinc-500">Audiens</dt><dd className="text-zinc-300">{state.concept.audience}</dd></div>
                    <div><dt className="text-[10px] text-zinc-500">Ruang lingkup</dt><dd className="text-zinc-300">{state.concept.scope}</dd></div>
                    <div className="sm:col-span-2"><dt className="text-[10px] text-zinc-500">Arah visual</dt><dd className="text-zinc-300">{state.concept.visual}</dd></div>
                  </dl>
                  <div className="mt-2 grid gap-2 sm:grid-cols-2">
                    <div>
                      <p className={sectionTitle}>Tiga pilar</p>
                      <ol className="mt-1 list-decimal space-y-0.5 pl-4 text-[11px] leading-relaxed text-zinc-300">
                        {state.concept.pillars.map((p, i) => <li key={i}>{p}</li>)}
                      </ol>
                    </div>
                    <div>
                      <p className={sectionTitle}>Batasan produksi</p>
                      <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] leading-relaxed text-zinc-300">
                        {state.concept.constraints.length ? state.concept.constraints.map((c, i) => <li key={i}>{c}</li>) : <li>—</li>}
                      </ul>
                    </div>
                  </div>
                  <CheckRows checks={conceptChecks(state.concept)} />
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button type="button" onClick={() => goStage('aset')} disabled={!access.unlock.aset} className={primaryBtn}>
                    Lanjut ke Aset <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                  <button type="button" onClick={() => unlockConcept(false)} className={ghostBtn}>
                    <Unlock className="h-3.5 w-3.5" /> Buka kunci konsep
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <p className="text-[11px] leading-relaxed text-zinc-500">
                    Konsep disusun dari proyek dan bisa disunting. Kunci konsep agar aset serta uji coba memakai acuan yang sama.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      if (defaultConcept) {
                        onChange({ ...state, concept: defaultConcept, conceptLockedAt: null, conceptSig: '' });
                        setCopiedNote('Konsep diisi ulang dari proyek.');
                      }
                    }}
                    disabled={!defaultConcept}
                    className={`${ghostBtn} ml-auto`}
                  >
                    <ListChecks className="h-3.5 w-3.5" /> Ambil dari proyek
                  </button>
                </div>
                <CheckRows checks={draftChecks} />
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  <label className="text-[11px] text-zinc-400">
                    Judul
                    <input value={draft.title} onChange={(e) => updateDraft({ title: e.target.value.slice(0, 90) })} className="input mt-1 !py-1.5 text-xs" />
                  </label>
                  <label className="text-[11px] text-zinc-400">
                    Genre / bentuk
                    <input value={draft.genre} onChange={(e) => updateDraft({ genre: e.target.value.slice(0, 90) })} className="input mt-1 !py-1.5 text-xs" />
                  </label>
                  <label className="text-[11px] text-zinc-400 sm:col-span-2">
                    Premis / logline
                    <textarea value={draft.logline} onChange={(e) => updateDraft({ logline: e.target.value.slice(0, 320) })} rows={2} className="input mt-1 resize-none text-xs" />
                  </label>
                  <label className="text-[11px] text-zinc-400">
                    Audiens
                    <input value={draft.audience} onChange={(e) => updateDraft({ audience: e.target.value.slice(0, 140) })} className="input mt-1 !py-1.5 text-xs" />
                  </label>
                  <label className="text-[11px] text-zinc-400">
                    Ruang lingkup
                    <input value={draft.scope} onChange={(e) => updateDraft({ scope: e.target.value.slice(0, 240) })} className="input mt-1 !py-1.5 text-xs" />
                  </label>
                  <label className="text-[11px] text-zinc-400 sm:col-span-2">
                    Arah visual
                    <textarea value={draft.visual} onChange={(e) => updateDraft({ visual: e.target.value.slice(0, 320) })} rows={2} className="input mt-1 resize-none text-xs" />
                  </label>
                  {[0, 1, 2].map((i) => (
                    <label key={i} className={`text-[11px] text-zinc-400 ${i === 2 ? 'sm:col-span-2' : ''}`}>
                      Pilar {i + 1}
                      <input
                        value={draft.pillars[i] || ''}
                        onChange={(e) => {
                          const pillars = [draft.pillars[0] || '', draft.pillars[1] || '', draft.pillars[2] || ''];
                          pillars[i] = e.target.value.slice(0, 180);
                          updateDraft({ pillars });
                        }}
                        className="input mt-1 !py-1.5 text-xs"
                      />
                    </label>
                  ))}
                  <label className="text-[11px] text-zinc-400 sm:col-span-2">
                    Batasan produksi — satu per baris (maks. 6)
                    <textarea
                      value={draft.constraints.join('\n')}
                      onChange={(e) => updateDraft({ constraints: e.target.value.split('\n').map((x) => x.slice(0, 160)).slice(0, 6) })}
                      rows={3}
                      className="input mt-1 resize-none text-xs"
                      placeholder="Contoh: rasio 16:9; durasi maksimal 60 detik"
                    />
                  </label>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button type="button" onClick={lockConcept} disabled={!conceptReady(draft) || !hasSource} className={primaryBtn}>
                    <Lock className="h-3.5 w-3.5" /> Kunci konsep &amp; lanjut ke Aset
                  </button>
                  <span className="text-[10px] text-zinc-500">
                    {conceptReady(draft) ? 'Semua syarat konsep terpenuhi.' : 'Lengkapi lima pemeriksaan konsep sebelum mengunci.'}
                  </span>
                </div>
              </>
            )}
          </div>
        )}

        {stage === 'aset' && (
          <div>
            <h4 className={sectionTitle}>Tahap 2 · Aset</h4>
            {!access.unlock.aset ? (
              <div className="mt-2 rounded-lg border border-amber-400/25 bg-amber-500/10 px-3 py-2 text-[11px] leading-relaxed text-amber-200">
                <p>Aset belum bisa diperiksa karena konsep proyek ini belum dikunci atau sudah tidak cocok dengan proyek terbaru.</p>
                <button type="button" onClick={() => goStage('konsep')} className={`${ghostBtn} mt-2`}>
                  <Lock className="h-3.5 w-3.5" /> Kembali ke Konsep
                </button>
              </div>
            ) : (
              <>
                <p className={`mt-1 text-[11px] font-semibold ${blockingPassed(assetChecks) ? 'text-emerald-300' : 'text-amber-200'}`}>
                  {blockingPassed(assetChecks)
                    ? 'Aset inti siap untuk uji coba.'
                    : 'Lengkapi pemeriksaan bertanda silang sebelum uji coba.'}
                </p>
                {assetChecks.length ? <CheckRows checks={assetChecks} /> : <p className="mt-2 text-[11px] text-zinc-500">Belum ada aset untuk diperiksa.</p>}
                {assetActions.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {assetActions.map((a) => (
                      <button
                        key={a.label}
                        type="button"
                        onClick={a.onClick}
                        disabled={a.disabled || busy}
                        title={a.title}
                        className={a.primary ? primaryBtn : ghostBtn}
                      >
                        {a.primary ? <Package className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                        {a.label}
                      </button>
                    ))}
                  </div>
                )}
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button type="button" onClick={() => goStage('uji')} disabled={!access.unlock.uji} className={primaryBtn}>
                    Lanjut ke Uji coba <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                  {!access.unlock.uji && <span className="text-[10px] text-zinc-500">Selesaikan semua pemeriksaan aset inti dulu.</span>}
                </div>
              </>
            )}
          </div>
        )}

        {stage === 'uji' && (
          <div>
            <h4 className={sectionTitle}>Tahap 3 · Uji coba</h4>
            {!access.unlock.uji ? (
              <div className="mt-2 rounded-lg border border-amber-400/25 bg-amber-500/10 px-3 py-2 text-[11px] leading-relaxed text-amber-200">
                <p>Uji coba belum terbuka. Selesaikan tahap Aset pada konsep yang sudah dikunci lebih dulu.</p>
                <button type="button" onClick={() => goStage(access.unlock.aset ? 'aset' : 'konsep')} className={`${ghostBtn} mt-2`}>
                  <ChevronRight className="h-3.5 w-3.5" /> Buka tahap {access.unlock.aset ? 'Aset' : 'Konsep'}
                </button>
              </div>
            ) : (
              <>
                <p className="mt-1 text-[11px] leading-relaxed text-zinc-500">{trialHint}</p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <button type="button" onClick={onRunTrial} disabled={trialBusy || busy} className={primaryBtn}>
                    {trialBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FlaskConical className="h-3.5 w-3.5" />}
                    {trialBusy ? 'Menjalankan uji coba…' : state.trial ? 'Jalankan ulang uji coba' : 'Jalankan uji coba'}
                  </button>
                  {state.trial && (
                    <span className={`text-[11px] font-semibold ${state.trial.ok && access.trialFresh ? 'text-emerald-300' : 'text-amber-200'}`}>
                      {state.trial.ok ? 'Lulus' : 'Gagal'} · {timeFmt(state.trial.at)}
                    </span>
                  )}
                </div>
                {state.trial && !access.trialFresh && state.trial.sig !== state.conceptSig && (
                  <p className="mt-2 flex items-start gap-2 rounded-lg border border-amber-400/25 bg-amber-500/10 px-3 py-2 text-[11px] leading-relaxed text-amber-200">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    Hasil uji coba sebelumnya tidak berlaku karena konsep atau proyek berubah. Jalankan ulang uji coba.
                  </p>
                )}
                {state.trial && (
                  <div className="mt-2 rounded-xl border border-white/10 bg-white/[0.02] p-3">
                    <p className={`text-[11px] font-semibold ${state.trial.ok ? 'text-emerald-300' : 'text-rose-300'}`}>{state.trial.summary}</p>
                    <TrialRows steps={state.trial.steps} />
                  </div>
                )}
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button type="button" onClick={() => goStage('ekspor')} disabled={!access.unlock.ekspor} className={primaryBtn}>
                    Lanjut ke Ekspor <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                  {!access.unlock.ekspor && <span className="text-[10px] text-zinc-500">Ekspor terbuka setelah uji coba lulus.</span>}
                </div>
              </>
            )}
          </div>
        )}

        {stage === 'ekspor' && (
          <div>
            <h4 className={sectionTitle}>Tahap 4 · Ekspor</h4>
            {!access.unlock.ekspor ? (
              <>
                <div className="mt-2 rounded-lg border border-amber-400/25 bg-amber-500/10 px-3 py-2 text-[11px] leading-relaxed text-amber-200">
                  <p className="flex items-center gap-2 font-semibold"><Lock className="h-3.5 w-3.5" /> Ekspor produksi masih terkunci</p>
                  <ul className="mt-1.5 space-y-1">
                    <li>{access.conceptFresh ? <Check className="mr-1 inline h-3 w-3 text-emerald-400" /> : <X className="mr-1 inline h-3 w-3 text-rose-400" />}Konsep terkunci untuk versi proyek ini</li>
                    <li>{access.assetReady ? <Check className="mr-1 inline h-3 w-3 text-emerald-400" /> : <X className="mr-1 inline h-3 w-3 text-rose-400" />}Aset inti lengkap</li>
                    <li>{access.trialFresh ? <Check className="mr-1 inline h-3 w-3 text-emerald-400" /> : <X className="mr-1 inline h-3 w-3 text-rose-400" />}Uji coba lulus pada versi ini</li>
                  </ul>
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => goStage(!access.conceptFresh ? 'konsep' : !access.unlock.uji ? 'aset' : 'uji')}
                    className={ghostBtn}
                  >
                    <ChevronRight className="h-3.5 w-3.5" /> Buka tahap {!access.conceptFresh ? 'Konsep' : !access.unlock.uji ? 'Aset' : 'Uji coba'}
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="mt-2 flex items-start gap-2 rounded-lg border border-emerald-400/25 bg-emerald-500/10 px-3 py-2 text-[11px] leading-relaxed text-emerald-200">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>Siap diekspor. Konsep terkunci, aset siap, dan uji coba lulus untuk versi proyek ini.</span>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {exportActions.map((action) => (
                    <button
                      key={action.id}
                      type="button"
                      onClick={action.onClick}
                      disabled={action.disabled || busy}
                      title={action.hint}
                      className={action.primary ? primaryBtn : ghostBtn}
                    >
                      {action.primary ? <Download className="h-3.5 w-3.5" /> : <FileText className="h-3.5 w-3.5" />}
                      {action.label}
                    </button>
                  ))}
                  <button type="button" onClick={onDownloadManifest} disabled={busy} className={ghostBtn} title="Unduh konsep, status aset, hasil uji coba, dan riwayat ekspor">
                    <FileText className="h-3.5 w-3.5" /> Laporan produksi (.md)
                  </button>
                </div>
                {state.exports.length > 0 && (
                  <div className="mt-3">
                    <p className={sectionTitle}>Riwayat ekspor</p>
                    <ul className="mt-1 space-y-0.5 text-[10.5px] text-zinc-400">
                      {state.exports.slice(0, 5).map((e, i) => (
                        <li key={`${e.at}-${i}`}>{timeFmt(e.at)} — {e.label}</li>
                      ))}
                    </ul>
                  </div>
                )}
                <p className="mt-2 text-[10px] leading-relaxed text-zinc-500">
                  Tombol ekspor di toolbar studio tetap tersedia kapan saja. Paket ZIP juga membawa laporan produksi ini.
                </p>
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
