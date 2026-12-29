'use client';

/**
 * Periksa & Perbaiki — tab perbaikan mandiri.
 *
 * Alur: probe kesehatan dijalankan di peramban → temuan yang gagal dikirim ke AI tanpa kunci →
 * AI mengusulkan tambalan berkas nyata → diverifikasi server (potongan harus cocok persis satu
 * kali) → diterapkan dengan cadangan di .repair/ → probe dijalankan ulang. Ada tombol pulihkan
 * kalau hasil tambalan justru memburuk.
 */
import { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clipboard,
  Clock3,
  Download,
  FileJson,
  Filter,
  History,
  Loader2,
  MinusCircle,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Stethoscope,
  Trash2,
  Wrench,
} from 'lucide-react';
import { berkasTercurigai, jalankanPemeriksaan, ringkasHasil, type HasilPeriksa } from '@/lib/health';
import { bersihkanError, daftarError, onErrorBaru, ringkasanErrorSejak, type CatatanError } from '@/lib/error-watch';
import { repairPost } from '@/lib/repair-client';
import { download } from '@/lib/store';
import { healthReportHtml, healthReportJson, loadHealthReport, saveHealthReport } from '@/lib/health-report';
import { workspaceKey } from '@/lib/profiles';
import { usePromptSeed } from '@/lib/hooks';
import { useWorkspaceAiAttachments, WorkspaceAttachmentDock } from './WorkspaceAttachments';
import { useStudioSendResult } from './SendToServiceBar';
import type { PromptSeed, Settings } from '@/lib/types';
import { useStudioUndo } from '@/lib/studio-undo';

interface UsulanTambalan {
  berkas: string;
  potongan_lama: string;
  potongan_baru: string;
  alasan: string;
  baris?: number;
  sah?: boolean;
  konteks_sebelum?: string;
  konteks_sesudah?: string;
}

interface Diagnosis {
  ringkasan: string;
  penyebab: string[];
  langkah: string[];
  berkas: string[];
}

interface Cadangan {
  waktu: string;
  berkas: string[];
  dipulihkan: boolean;
  status?: string;
}

const KELOMPOK: { id: HasilPeriksa['kelompok']; label: string }[] = [
  { id: 'server', label: 'Server & jalur AI' },
  { id: 'batas', label: 'Penolakan masukan rusak' },
  { id: 'perangkat', label: 'Penyimpanan di perangkat' },
  { id: 'logika', label: 'Logika router & tautan' },
  { id: 'browser', label: 'Kemampuan browser' },
  { id: 'konsol', label: 'Catatan galat' },
];

function Lencana({ status }: { status: HasilPeriksa['status'] }) {
  if (status === 'ok') return <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />;
  if (status === 'lewati') return <MinusCircle className="h-4 w-4 shrink-0 text-amber-400" />;
  return <AlertTriangle className="h-4 w-4 shrink-0 text-red-400" />;
}

export default function HealthStudio({ settings, seed, onSeedApplied }: { settings: Settings; seed?: PromptSeed | null; onSeedApplied?: () => void }) {
  const { attachments: lampiran, errors: lampiranErrors } = useWorkspaceAiAttachments();
  const [hasil, setHasil] = useState<HasilPeriksa[]>([]);
  const [diagnosis, setDiagnosis] = useState<Diagnosis | null>(null);
  const [usulan, setUsulan] = useState<UsulanTambalan[]>([]);
  const [ditolak, setDitolak] = useState<string[]>([]);
  const [riwayat, setRiwayat] = useState<Cadangan[]>([]);
  const [catatan, setCatatan] = useState<CatatanError[]>(() => daftarError());
  const [sedang, setSedang] = useState('');
  const [pesan, setPesan] = useState('');
  const [galat, setGalat] = useState('');
  const [ujiNyata, setUjiNyata] = useState(false);
  const [tsc, setTsc] = useState<{ ok: boolean; keluaran: string; detik: number } | null>(null);
  const [autoCheck, setAutoCheck] = useState(() => {
    if (typeof window === 'undefined') return false;
    try { return localStorage.getItem(workspaceKey('superai.health-auto.v1')) === '1'; } catch { return false; }
  });
  const [onlyFailures, setOnlyFailures] = useState(false);
  const [lastCheck, setLastCheck] = useState<number | null>(null);
  const [errorBaseline, setErrorBaseline] = useState(0);

  useStudioSendResult({
    studio: 'health',
    title: 'Laporan Periksa & Perbaiki',
    brief: pesan.slice(0, 4000),
    fileName: 'laporan-kesehatan.json',
    mime: 'application/json',
    content: hasil.length ? healthReportJson(hasil) : diagnosis ? JSON.stringify(diagnosis, null, 2) : '',
  });

  usePromptSeed(seed, (t) => setPesan(`Permintaan dari dasbor: ${t}. Tekan „Jalankan pemeriksaan“ untuk melihat kondisi aplikasi sekarang.`), onSeedApplied);

  useEffect(() => onErrorBaru(setCatatan), []);
  useEffect(() => {
    const report = loadHealthReport();
    if (report) {
      setHasil(report.results);
      setLastCheck(report.at);
      setErrorBaseline(report.at);
      setPesan('Menampilkan laporan pemeriksaan terakhir yang tersimpan di perangkat.');
    }
    repairPost<{ riwayat: Cadangan[] }>({ mode: 'history' })
      .then((d) => setRiwayat(d.riwayat ?? []))
      .catch(() => setRiwayat([]));
  }, []);

  const { pushUndo } = useStudioUndo();

  const bersihkanCatatan = () => {
    const previous = catatan;
    bersihkanError();
    setCatatan([]);
    pushUndo('Catatan galat dibersihkan', () => setCatatan(previous));
  };

  const refreshHistory = async () => {
    try {
      const data = await repairPost<{ riwayat: Cadangan[] }>({ mode: 'history' });
      setRiwayat(data.riwayat ?? []);
    } catch {
      setRiwayat([]);
    }
  };

  const temuan = (daftar: HasilPeriksa[]) =>
    daftar
      .filter((h) => h.status === 'gagal')
      .slice(0, 24)
      .map((h) => ({ label: h.label, detail: h.detail }));

  // Lampiran hanya menjadi bukti untuk AI; nama berkas unggahan tidak pernah dipakai sebagai target tambalan.
  const buktiLampiran = lampiran.map((item) => ({
    label: `Bukti lampiran ruang kerja: ${item.name}`,
    detail: item.text
      ? `Isi bukti pengguna (bukan berkas sumber):\n${item.text.slice(0, 480)}`
      : item.dataUrl
        ? `Gambar bukti pengguna (${item.mime}); mesin perbaikan berbasis teks tidak dapat membaca isi visualnya.`
        : 'Lampiran pengguna tidak memuat teks yang bisa dijadikan bukti.',
  }));

  const cek = async (lulusAi = ujiNyata) => {
    setSedang('Menjalankan probe…');
    setGalat('');
    setErrorBaseline(Date.now());
    setDiagnosis(null);
    setUsulan([]);
    setDitolak([]);
    setTsc(null);
    try {
      const daftar = await jalankanPemeriksaan({ settings, sertakanAi: lulusAi });
      setHasil(daftar);
      setLastCheck(Date.now());
      try { saveHealthReport(daftar); } catch { setGalat('Laporan berjalan tidak dapat disimpan di perangkat.'); }
      const r = ringkasHasil(daftar);
      setPesan(r.gagal.length ? `${r.gagal.length} dari ${r.jumlah} probe gagal. AI bisa diminta mendiagnosis penyebabnya.` : `Semua probe beres (${r.ok} lulus, ${r.lewati} dilewati karena bukan salah aplikasi).`);
      return daftar;
    } catch (e) {
      setGalat(`Pemeriksaan gagal: ${(e as Error).message}`);
      return [];
    } finally {
      setSedang('');
    }
  };

  useEffect(() => {
    if (autoCheck) void cek(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const eksporLaporan = (format: 'json' | 'html') => {
    if (!hasil.length) return setPesan('Belum ada laporan untuk diekspor. Jalankan pemeriksaan lebih dulu.');
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    if (format === 'json') download(`laporan-kesehatan-${stamp}.json`, healthReportJson(hasil), 'application/json');
    else download(`laporan-kesehatan-${stamp}.html`, healthReportHtml(hasil), 'text/html');
  };

  const salinRingkasan = async () => {
    if (!hasil.length) return;
    const r = ringkasHasil(hasil);
    const text = `SuperAI Studio · ${r.ok} lulus, ${r.gagal.length} gagal, ${r.lewati} dilewati.\n${r.gagal.map((item) => `- ${item.label}: ${item.detail}`).join('\n') || 'Tidak ada probe yang gagal.'}`;
    try {
      await navigator.clipboard.writeText(text);
      setPesan('Ringkasan laporan disalin ke clipboard.');
    } catch {
      setGalat('Clipboard tidak tersedia di browser ini. Gunakan Ekspor JSON atau HTML.');
    }
  };

  const mintaDiagnosis = async () => {
    if (!hasil.length) return;
    if (!adaGagal) {
      setPesan('Tidak ada probe yang gagal — tidak ada yang perlu didiagnosis. Nyalakan „sekalian uji jawaban AI nyata“ bila ingin menguji jalur AI sungguhan.');
      return;
    }
    setSedang('AI membaca temuan (menyediakan jawaban tanpa kunci, ±10–60 detik)…');
    setGalat(lampiranErrors.join('\n'));
    try {
      const d = await repairPost<Diagnosis>({ mode: 'diagnosis', temuan: [...temuan(hasil), ...buktiLampiran], catatanBrowser: ringkasanErrorSejak(errorBaseline, 12), settings });
      setDiagnosis(d);
      setPesan(d.ringkasan || 'Diagnosis diterima.');
    } catch (e) {
      setGalat(`Diagnosis gagal: ${(e as Error).message}`);
    } finally {
      setSedang('');
    }
  };

  const mintaTambalan = async () => {
    if (!hasil.length) return;
    const berkas = diagnosis?.berkas?.length ? diagnosis.berkas : berkasTercurigai(hasil);
    if (!berkas.length) {
      setGalat('Tidak ada berkas kandidat dari probe yang gagal — minta diagnosis AI lebih dulu.');
      return;
    }
    setSedang(`AI menyusun tambalan untuk ${berkas.length} berkas…`);
    setGalat(lampiranErrors.join('\n'));
    try {
      const d = await repairPost<{ ringkasan: string; usulan: UsulanTambalan[]; ditolak: string[] }>({
        mode: 'patch',
        temuan: [...temuan(hasil), ...buktiLampiran],
        catatanBrowser: ringkasanErrorSejak(errorBaseline, 12),
        berkas,
        settings,
      });
      setUsulan(d.usulan ?? []);
      setDitolak(d.ditolak ?? []);
      setPesan(d.ringkasan || (d.usulan?.length ? `${d.usulan.length} tambalan diusulkan — periksa diff sebelum diterapkan.` : 'AI tidak menemukan tambalan yang aman dari berkas kandidat ini.'));
    } catch (e) {
      setGalat(`Usul tambalan gagal: ${(e as Error).message}`);
    } finally {
      setSedang('');
    }
  };

  const terapkan = async () => {
    if (!usulan.length) return;
    if (!confirm(`Tambal ${usulan.length} berkas di src/ dan buat cadangan di .repair/? TypeScript diuji otomatis; bila gagal, semua berkas dikembalikan.`)) return;
    setSedang('Mencadangkan, menulis, lalu menguji TypeScript…');
    setGalat('');
    try {
      const d = await repairPost<{ waktu: string; ditulis: string[]; verifikasi?: { detik: number } }>({
        mode: 'apply',
        tambalan: usulan.map((u) => ({ berkas: u.berkas, potongan_lama: u.potongan_lama, potongan_baru: u.potongan_baru, alasan: u.alasan })),
        settings,
      });
      setPesan(`${d.ditulis.length} berkas ditambal · TypeScript bersih${d.verifikasi ? ` dalam ${d.verifikasi.detik.toFixed(1)}s` : ''} · cadangan ${d.waktu}. Memeriksa ulang…`);
      setUsulan([]);
      await new Promise((r) => setTimeout(r, 4000));
      await cek(false);
      await refreshHistory();
    } catch (e) {
      setGalat(`Penerapan dibatalkan: ${(e as Error).message}`);
    } finally {
      setSedang('');
    }
  };

  const pulihkan = async (waktu?: string) => {
    const label = waktu ?? riwayat[0]?.waktu ?? 'terbaru';
    if (!confirm(`Pulihkan berkas ke keadaan sebelum ${label}? Perubahan sesudah itu di berkas yang sama akan hilang.`)) return;
    setSedang('Mengembalikan cadangan…');
    setGalat('');
    try {
      const d = await repairPost<{ dipulihkan: string[] }>({ mode: 'rollback', waktu });
      setPesan(d.dipulihkan?.length ? `Dipulihkan: ${d.dipulihkan.join(', ')}` : 'Tidak ada berkas yang bisa dipulihkan dari cadangan itu.');
      await new Promise((r) => setTimeout(r, 3000));
      await cek(false);
      await refreshHistory();
    } catch (e) {
      setGalat(`Pemulihan gagal: ${(e as Error).message}`);
    } finally {
      setSedang('');
    }
  };

  const ujiTsc = async () => {
    setSedang('Menjalankan npx tsc --noEmit (bisa sampai 3 menit)…');
    setGalat('');
    try {
      const d = await repairPost<{ ok: boolean; keluaran: string; detik: number }>({ mode: 'verify' });
      setTsc(d);
      setPesan(d.ok ? 'Typecheck bersih — tambalan tidak merusak kontrak TypeScript.' : `Typecheck menemukan ${d.keluaran.split('\n').filter((l) => l.includes('error TS')).length} galat.`);
    } catch (e) {
      setGalat(`Uji tsc gagal: ${(e as Error).message}`);
    } finally {
      setSedang('');
    }
  };

  const ringkas = ringkasHasil(hasil);
  const adaGagal = ringkas.gagal.length > 0;
  const skor = hasil.length ? Math.round((ringkas.ok / hasil.length) * 100) : 0;

  return (
    <section className="flex h-full min-h-0 flex-col overflow-y-auto bg-[#090B10]">
      <WorkspaceAttachmentDock inline title="Lampiran bukti Periksa & Perbaiki" />
      <header className="border-b border-white/5 px-5 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <Stethoscope className="h-5 w-5 text-teal-400" />
          <h2 className="text-base font-semibold text-slate-100">Periksa &amp; Perbaiki</h2>
          <span className="rounded-full bg-teal-500/15 px-2 py-0.5 text-[10px] text-teal-200 ring-1 ring-teal-500/30">mandiri · tanpa kunci</span>
          <div className="ml-auto flex flex-wrap items-center gap-2 text-[11px] text-zinc-500">
            {hasil.length > 0 && <span className={`rounded-full px-2 py-0.5 font-semibold ${skor >= 90 ? 'bg-emerald-500/15 text-emerald-300' : skor >= 70 ? 'bg-amber-500/15 text-amber-300' : 'bg-rose-500/15 text-rose-300'}`}>Skor {skor}</span>}
            <span>{hasil.length ? `${ringkas.ok} lulus · ${ringkas.gagal.length} gagal · ${ringkas.lewati} lewati` : 'belum diperiksa'}</span>
            {lastCheck && <span className="flex items-center gap-1 text-zinc-600"><Clock3 className="h-3 w-3" />{new Date(lastCheck).toLocaleString('id-ID')}</span>}
          </div>
        </div>
        <p className="mt-1 text-[11px] leading-relaxed text-zinc-500">
          Probe memeriksa server, hidup tidaknya kedua mesin gambar tanpa kunci, penolakan masukan rusak tiap jalur AI, penyimpanan perangkat, logika router, kemampuan browser, dan catatan galat.
          Kerusakan yang nyata bisa ditambal AI — tiap tambalan dicocokkan ke berkas asli, dicadangkan ke <code className="text-teal-300">.repair/</code>, diuji TypeScript, lalu probe dijalankan ulang.
        </p>
      </header>

      <div className="mx-5 mt-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => cek()} disabled={Boolean(sedang)} className="btn btn-primary flex items-center gap-2 disabled:opacity-50">
            {sedang.startsWith('Menjalankan probe') ? <Loader2 className="h-4 w-4 animate-spin" /> : <Activity className="h-4 w-4" />} Jalankan pemeriksaan
          </button>
          <label className="flex items-center gap-1.5 text-[11px] text-zinc-400">
            <input type="checkbox" checked={ujiNyata} onChange={(e) => setUjiNyata(e.target.checked)} className="accent-teal-500" />
            sekalian uji jawaban AI nyata (pakai kuota gratis)
          </label>
          <button onClick={mintaDiagnosis} disabled={Boolean(sedang) || !hasil.length} className="btn btn-ghost flex items-center gap-2 disabled:opacity-40">
            <Sparkles className="h-4 w-4" /> Minta AI mendiagnosis
          </button>
          <button onClick={mintaTambalan} disabled={Boolean(sedang) || !adaGagal} className="btn btn-ghost flex items-center gap-2 disabled:opacity-40">
            <Wrench className="h-4 w-4" /> Usulkan tambalan
          </button>
          <button onClick={ujiTsc} disabled={Boolean(sedang)} className="btn btn-ghost flex items-center gap-2 disabled:opacity-40">
            <ShieldAlert className="h-4 w-4" /> Uji tsc
          </button>
          <button onClick={() => eksporLaporan('html')} disabled={!hasil.length} className="btn btn-ghost flex items-center gap-2 disabled:opacity-40">
            <Download className="h-4 w-4" /> Laporan HTML
          </button>
          <button onClick={() => eksporLaporan('json')} disabled={!hasil.length} className="btn btn-ghost flex items-center gap-2 disabled:opacity-40">
            <FileJson className="h-4 w-4" /> JSON
          </button>
          <button onClick={salinRingkasan} disabled={!hasil.length} className="btn btn-ghost flex items-center gap-2 disabled:opacity-40">
            <Clipboard className="h-4 w-4" /> Salin
          </button>
          <label className="flex items-center gap-1.5 text-[11px] text-zinc-400">
            <input type="checkbox" checked={autoCheck} onChange={(e) => {
              setAutoCheck(e.target.checked);
              try { localStorage.setItem(workspaceKey('superai.health-auto.v1'), e.target.checked ? '1' : '0'); } catch { /* preferensi tidak wajib untuk pemeriksaan */ }
              if (e.target.checked) void cek(false);
            }} className="accent-teal-500" />
            otomatis saat tab dibuka
          </label>
          <label className="flex items-center gap-1.5 text-[11px] text-zinc-400">
            <Filter className="h-3.5 w-3.5" /><input type="checkbox" checked={onlyFailures} onChange={(e) => setOnlyFailures(e.target.checked)} className="accent-teal-500" />
            hanya yang gagal
          </label>
          {riwayat.length > 0 && (
            <button onClick={() => pulihkan()} disabled={Boolean(sedang)} className="btn btn-ghost flex items-center gap-2 text-amber-300 disabled:opacity-40">
              <RotateCcw className="h-4 w-4" /> Pulihkan cadangan terbaru
            </button>
          )}
        </div>
        {sedang && <p className="mt-2 flex items-center gap-2 text-[11px] text-teal-300"><Loader2 className="h-3.5 w-3.5 animate-spin" /> {sedang}</p>}
        {pesan && <p className="mt-2 text-[11px] text-cyan-300/90">{pesan}</p>}
        {galat && <p className="mt-2 whitespace-pre-line text-[11px] text-red-400">{galat}</p>}
        <p className="mt-2 text-[10.5px] leading-relaxed text-zinc-600">
          Tambalan hanya bisa menyentuh berkas <code>.ts</code>/<code>.tsx</code> biasa di dalam <code>src/</code>, maksimal 6 potong per penerapan; symlink dan berkas inti perbaikan dilindungi.
          Akses hanya dari localhost dengan token sesi. Pada server produksi, penulisan sumber nonaktif kecuali <code>SUPERAI_REPAIR_WRITE=1</code> diaktifkan sadar.
        </p>
      </div>

      {!hasil.length && !sedang && (
        <p className="mx-5 mt-4 rounded-xl border border-white/5 bg-white/[0.02] px-4 py-6 text-center text-[12px] text-zinc-500">
          Tekan „Jalankan pemeriksaan“ — biasanya selesai di bawah 5 detik tanpa memakai kuota AI.
        </p>
      )}

      {KELOMPOK.map((g) => {
        const bagian = hasil.filter((h) => h.kelompok === g.id && (!onlyFailures || h.status === 'gagal'));
        if (!bagian.length) return null;
        const buruk = bagian.filter((h) => h.status === 'gagal').length;
        return (
          <div key={g.id} className="mx-5 mt-4">
            <h3 className="mb-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              {g.label}
              {buruk > 0 && <span className="rounded-full bg-red-500/20 px-2 py-0.5 text-[10px] text-red-300">{buruk} gagal</span>}
            </h3>
            <ul className="space-y-2">
              {bagian.map((h) => (
                <li key={h.id} className={`rounded-xl border p-3 ${h.status === 'gagal' ? 'border-red-500/30 bg-red-500/[0.06]' : h.status === 'lewati' ? 'border-amber-500/25 bg-amber-500/[0.05]' : 'border-white/5 bg-white/[0.02]'}`}>
                  <div className="flex items-start gap-2">
                    <Lencana status={h.status} />
                    <div className="min-w-0 flex-1">
                      <p className="text-[12.5px] font-medium text-slate-100">
                        {h.label} <span className="text-[10px] text-zinc-500">{Math.round(h.ms)} ms</span>
                      </p>
                      <p className="mt-1 whitespace-pre-wrap break-words text-[11px] leading-relaxed text-zinc-400">{h.detail}</p>
                      {h.petunjuk && <p className="mt-1.5 text-[11px] text-teal-300/90">Saran: {h.petunjuk}</p>}
                      {h.berkas?.length ? <p className="mt-1 text-[10.5px] text-zinc-600">Berkas kandidat: {h.berkas.join(', ')}</p> : null}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        );
      })}

      {onlyFailures && hasil.length > 0 && !adaGagal && (
        <p className="mx-5 mt-4 rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-4 py-3 text-[12px] text-emerald-200">Tidak ada probe yang gagal. Semua pemeriksaan berjalan baik.</p>
      )}

      {diagnosis && (
        <div className="mx-5 mt-4 rounded-2xl border border-indigo-500/25 bg-indigo-500/[0.06] p-4">
          <h3 className="flex items-center gap-2 text-[12px] font-semibold text-indigo-200"><Sparkles className="h-4 w-4" /> Diagnosis AI</h3>
          <p className="mt-1 text-[12px] leading-relaxed text-slate-200">{diagnosis.ringkasan || '(tanpa ringkasan)'}</p>
          {diagnosis.penyebab.length > 0 && (
            <>
              <p className="mt-2 text-[10.5px] font-semibold uppercase tracking-wider text-zinc-500">Dugaan penyebab</p>
              <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-[11.5px] text-slate-300">{diagnosis.penyebab.map((p, i) => <li key={i}>{p}</li>)}</ol>
            </>
          )}
          {diagnosis.langkah.length > 0 && (
            <>
              <p className="mt-2 text-[10.5px] font-semibold uppercase tracking-wider text-zinc-500">Langkah perbaikan</p>
              <ul className="mt-1 space-y-0.5 text-[11.5px] text-slate-300">{diagnosis.langkah.map((s, i) => <li key={i}>· {s}</li>)}</ul>
            </>
          )}
          {diagnosis.berkas.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="text-[10.5px] text-zinc-500">Berkas tersangka:</span>
              {diagnosis.berkas.map((b) => (
                <button key={b} onClick={() => setPesan(`Salin ke Coder Agent untuk dibaca ulang: ${b}`)} className="rounded-lg bg-white/5 px-2 py-0.5 text-[10.5px] text-slate-300 hover:bg-white/10">
                  {b}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {(usulan.length > 0 || ditolak.length > 0) && (
        <div className="mx-5 mt-4">
          <h3 className="mb-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
            <Wrench className="h-3.5 w-3.5" /> Usulan tambalan ({usulan.length})
          </h3>
          {usulan.map((u, i) => (
            <div key={`${u.berkas}-${i}`} className="mb-3 rounded-2xl border border-emerald-500/25 bg-white/[0.02] p-3">
              <p className="text-[12px] font-semibold text-slate-100">
                {u.berkas}
                {u.baris ? <span className="ml-1 text-[10.5px] text-zinc-500">baris ±{u.baris}</span> : null}
              </p>
              {u.alasan && <p className="mt-1 text-[11px] leading-relaxed text-teal-300/90">{u.alasan}</p>}
              <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-red-950/40 p-2 text-[10.5px] leading-relaxed text-red-200">
                <span className="text-zinc-600">{u.konteks_sebelum ?? ''}</span>
                {u.potongan_lama}
                <span className="text-zinc-600">{u.konteks_sesudah ?? ''}</span>
              </pre>
              <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-emerald-950/40 p-2 text-[10.5px] leading-relaxed text-emerald-200">
                <span className="text-zinc-600">{u.konteks_sebelum ?? ''}</span>
                {u.potongan_baru}
                <span className="text-zinc-600">{u.konteks_sesudah ?? ''}</span>
              </pre>
            </div>
          ))}
          {usulan.length > 0 && (
            <button onClick={terapkan} disabled={Boolean(sedang)} className="btn btn-primary flex items-center gap-2 disabled:opacity-50">
              {sedang.startsWith('Mencadangkan') ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />} Terapkan {usulan.length} tambalan + periksa ulang
            </button>
          )}
          {ditolak.length > 0 && (
            <div className="mt-3 rounded-xl border border-amber-500/30 bg-amber-500/[0.06] p-3">
              <p className="text-[11px] font-semibold text-amber-200">Ditolak validator (tidak ada berkas yang diubah):</p>
              <ul className="mt-1 space-y-0.5 text-[11px] text-amber-100/90">{ditolak.map((d, i) => <li key={i}>· {d}</li>)}</ul>
            </div>
          )}
        </div>
      )}

      {tsc && (
        <div className={`mx-5 mt-4 rounded-2xl border p-3 ${tsc.ok ? 'border-emerald-500/30 bg-emerald-500/[0.06]' : 'border-red-500/30 bg-red-500/[0.06]'}`}>
          <p className="text-[12px] font-semibold text-slate-100">npx tsc --noEmit · {tsc.detik.toFixed(1)}s · {tsc.ok ? 'bersih' : 'ada galat'}</p>
          <pre className="mt-2 max-h-52 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-black/40 p-2 text-[10.5px] text-zinc-300">{tsc.keluaran || '(tanpa keluaran)'}</pre>
        </div>
      )}

      <div className="mx-5 mt-4 mb-6 rounded-2xl border border-white/5 bg-white/[0.02] p-3">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Catatan galat peramban ({catatan.length})</h3>
          <button onClick={bersihkanCatatan} className="ml-auto flex items-center gap-1 rounded-lg bg-white/5 px-2 py-1 text-[10.5px] text-zinc-400 hover:bg-white/10">
            <Trash2 className="h-3 w-3" /> Bersihkan
          </button>
        </div>
        {catatan.length ? (
          <ul className="mt-2 space-y-1">
            {catatan.slice(0, 15).map((c, i) => (
              <li key={i} className="text-[11px] leading-relaxed text-zinc-400">
                <span className="text-zinc-600">[{c.sumber}×{c.jumlah}]</span> {c.pesan}
                {c.lokasi ? <span className="text-zinc-600"> — {c.lokasi}</span> : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-[11px] text-zinc-600">Kosong sejak tab ini dibuka.</p>
        )}
      </div>

      <div className="mx-5 mb-6 rounded-2xl border border-white/5 bg-white/[0.02] p-3">
          <div className="flex items-center gap-2">
            <h3 className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-500"><History className="h-3.5 w-3.5" /> Riwayat perbaikan</h3>
            <button onClick={refreshHistory} className="ml-auto flex items-center gap-1 rounded-lg bg-white/5 px-2 py-1 text-[10px] text-zinc-400 hover:bg-white/10"><RefreshCw className="h-3 w-3" /> Muat ulang</button>
          </div>
          {riwayat.length ? (
          <ul className="mt-2 space-y-1.5">
            {riwayat.map((r) => (
              <li key={r.waktu} className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                <span className="text-zinc-500">{r.waktu.replace(/-/g, ' ').slice(0, 19)}</span>
                <span className="truncate">{r.berkas.join(', ')}</span>
                <span className={`rounded px-1.5 py-0.5 text-[10px] ${r.status === 'dipulihkan' ? 'bg-amber-500/15 text-amber-300' : r.status === 'aktif' ? 'bg-emerald-500/15 text-emerald-300' : 'bg-red-500/15 text-red-300'}`}>
                  {r.status === 'dipulihkan' ? 'pernah dipulihkan' : r.status === 'aktif' ? 'perbaikan tersimpan' : r.status?.replaceAll('_', ' ') ?? 'tersedia'}
                </span>
                <button onClick={() => pulihkan(r.waktu)} disabled={Boolean(sedang)} className="ml-auto rounded-lg bg-white/5 px-2 py-0.5 text-[10.5px] hover:bg-white/10 disabled:opacity-40">
                  Pulihkan titik ini
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-[11px] text-zinc-600">Belum ada cadangan perbaikan. Tombol muat ulang tetap tersedia bila riwayat kosong atau gagal dimuat.</p>
        )}
      </div>
    </section>
  );
}
