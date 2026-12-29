'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Archive, Crown, FileText, Loader2, Save, Search, ShieldCheck } from 'lucide-react';
import type { PlanId } from '@/lib/types';
import { PratinjauBerkas, ikonJenis, jenisPratinjau, targetPratinjau, type TargetPratinjau } from '@/components/PratinjauBerkas';
import { pasangPenjagaKeluar } from '@/lib/admin-guard';

type AksiKonfirmasi = 'muat' | 'tab' | 'tutup';

interface KonfirmasiKeluar {
  aksi: AksiKonfirmasi;
  lanjut: () => void;
  batal: () => void;
}

function pesanKonfirmasi(aksi: AksiKonfirmasi, berkas: string): string {
  const nama = berkas || 'berkas ini';
  if (aksi === 'tab') return `Berkas ${nama} punya perubahan yang belum disimpan. Pindah tab akan membuang perubahan itu.`;
  if (aksi === 'tutup') return `Berkas ${nama} punya perubahan yang belum disimpan. Menutup panel akan membuang perubahan itu.`;
  return `Berkas ${nama} punya perubahan yang belum disimpan. Memuat berkas lain akan membuang perubahan itu.`;
}

interface HasilCari {
  folder: string;
  path: string;
  baris: number;
  cuplikan: string;
}

interface Props {
  plan?: PlanId;
  proExpiresAt?: string;
  onActivatePro?: (lisensi: { code: string; exp: string; sub: string }) => void;
}

/** Panel admin: Pro pemilik, pencarian isi lintas arsip, dan penyunting berkas situs Tiens. */
export default function AdminPanel({ plan = 'free', proExpiresAt = '', onActivatePro }: Props) {
  const [kata, setKata] = useState('');
  const [hasilArsip, setHasilArsip] = useState<HasilCari[]>([]);
  const [memuatArsip, setMemuatArsip] = useState(false);
  const [pratinjau, setPratinjau] = useState<TargetPratinjau | null>(null);
  const [ringkasan, setRingkasan] = useState<{ server: boolean; katalog: number; arsip: number; berkasArsip: number } | null>(null);

  const [files, setFiles] = useState<string[]>([]);
  const [fileAktif, setFileAktif] = useState('');
  const [isiFile, setIsiFile] = useState('');
  const [asliFile, setAsliFile] = useState('');
  const [kunci, setKunci] = useState('');
  const [terbuka, setTerbuka] = useState(false);
  const [membukaPanel, setMembukaPanel] = useState(false);
  const [galatPanel, setGalatPanel] = useState('');
  const [memuatDaftar, setMemuatDaftar] = useState(false);
  const [memuatFile, setMemuatFile] = useState(false);
  const [menyimpan, setMenyimpan] = useState(false);
  const [pesanTiens, setPesanTiens] = useState('');
  const [galatTiens, setGalatTiens] = useState('');
  const [konfirmasi, setKonfirmasi] = useState<KonfirmasiKeluar | null>(null);
  const [mengaktifkanPro, setMengaktifkanPro] = useState(false);
  const [pesanPro, setPesanPro] = useState('');
  const [galatPro, setGalatPro] = useState('');

  // Berkas aktif dianggap berubah bila isi editor berbeda dari isi yang dimuat/simpan terakhir.
  const kotor = terbuka && Boolean(fileAktif) && isiFile !== asliFile;

  // Selama ada perubahan belum disimpan, pindah tab ditahan oleh penjaga ini.
  useEffect(() => {
    if (!kotor) return;
    const lepas = pasangPenjagaKeluar(
      () =>
        new Promise<boolean>((resolve) => {
          setKonfirmasi({
            aksi: 'tab',
            lanjut: () => {
              setKonfirmasi(null);
              resolve(true);
            },
            batal: () => {
              setKonfirmasi(null);
              resolve(false);
            },
          });
        }),
    );
    return lepas;
  }, [kotor, fileAktif]);

  // Menutup atau memuat ulang tab peramban juga minta konfirmasi.
  useEffect(() => {
    if (!kotor) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [kotor]);

  useEffect(() => {
    if (!terbuka) return;
    let aktif = true;
    (async () => {
      try {
        const [resStatus, resArsip] = await Promise.all([
          fetch('/api/status', { cache: 'no-store' }),
          fetch('/api/arsip-lampiran', { cache: 'no-store' }),
        ]);
        const status = (await resStatus.json().catch(() => null)) as { probe?: { catalog?: { count?: number } } } | null;
        const arsipData = (await resArsip.json().catch(() => null)) as { arsip?: { totalBerkas?: number }[] } | null;
        if (!aktif) return;
        const arsip = Array.isArray(arsipData?.arsip) ? arsipData.arsip : [];
        setRingkasan({
          server: resStatus.ok,
          katalog: status?.probe?.catalog?.count ?? 0,
          arsip: arsip.length,
          berkasArsip: arsip.reduce((n, a) => n + (a.totalBerkas ?? 0), 0),
        });
      } catch {
        if (aktif) setRingkasan({ server: false, katalog: 0, arsip: 0, berkasArsip: 0 });
      }
    })();
    return () => {
      aktif = false;
    };
  }, [terbuka]);

  useEffect(() => {
    if (!terbuka) return;
    const q = kata.trim();
    if (!q) {
      setHasilArsip([]);
      setMemuatArsip(false);
      return;
    }
    let batal = false;
    setMemuatArsip(true);
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/admin/cari?q=${encodeURIComponent(q)}`, {
          cache: 'no-store',
          headers: { 'x-tiens-admin-key': kunci.trim() },
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as { hasil?: HasilCari[] };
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
  }, [kata, terbuka, kunci]);

  const headerKunci = (): Record<string, string> | undefined => {
    const k = kunci.trim();
    return k ? { 'x-tiens-admin-key': k } : undefined;
  };

  const bukaPratinjau = (folder: string, berkasPath: string) => setPratinjau(targetPratinjau(folder, berkasPath));

  const muatFile = async (rel: string) => {
    if (!rel) return;
    setFileAktif(rel);
    setMemuatFile(true);
    setGalatTiens('');
    setPesanTiens('');
    try {
      const res = await fetch(`/api/tiens-admin?path=${encodeURIComponent(rel)}`, {
        cache: 'no-store',
        headers: headerKunci(),
      });
      const data = (await res.json().catch(() => null)) as { content?: string; error?: string } | null;
      if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      const isi = data?.content ?? '';
      setIsiFile(isi);
      setAsliFile(isi);
    } catch (e) {
      setGalatTiens((e as Error).message || 'Gagal memuat berkas Tiens.');
      setIsiFile('');
      setAsliFile('');
    } finally {
      setMemuatFile(false);
    }
  };

  const bukaDaftar = async () => {
    const k = kunci.trim();
    if (!k || memuatDaftar) return;
    setMemuatDaftar(true);
    setGalatTiens('');
    setPesanTiens('');
    try {
      const res = await fetch('/api/tiens-admin?list=files', {
        cache: 'no-store',
        headers: { 'x-tiens-admin-key': k },
      });
      const data = (await res.json().catch(() => null)) as { files?: string[]; error?: string } | null;
      if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      const daftar = Array.isArray(data?.files) ? data.files : [];
      setFiles(daftar);
      if (daftar.length) {
        const awal = daftar.includes('index.html') ? 'index.html' : daftar[0];
        await muatFile(awal);
      } else {
        setFileAktif('');
        setIsiFile('');
        setAsliFile('');
      }
    } catch (e) {
      setFiles([]);
      setFileAktif('');
      setIsiFile('');
      setAsliFile('');
      setGalatTiens((e as Error).message || 'Gagal memuat daftar berkas Tiens.');
    } finally {
      setMemuatDaftar(false);
    }
  };

  const bukaPanel = async () => {
    const k = kunci.trim();
    if (!k || membukaPanel) return;
    setMembukaPanel(true);
    setGalatPanel('');
    try {
      const res = await fetch('/api/tiens-admin?verify=1', {
        cache: 'no-store',
        headers: { 'x-tiens-admin-key': k },
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      setTerbuka(true);
      // Satu kunci untuk seluruh panel: daftar berkas Tiens langsung dimuat memakai kunci yang sama.
      await bukaDaftar();
    } catch (e) {
      setGalatPanel((e as Error).message || 'Kunci admin tidak valid.');
    } finally {
      setMembukaPanel(false);
    }
  };

  const mintaKonfirmasi = (aksi: AksiKonfirmasi, lanjut: () => void) => {
    if (!kotor) {
      lanjut();
      return;
    }
    setKonfirmasi({
      aksi,
      lanjut: () => {
        setKonfirmasi(null);
        lanjut();
      },
      batal: () => setKonfirmasi(null),
    });
  };

  const pilihBerkas = (rel: string) => {
    if (!rel || rel === fileAktif) return;
    mintaKonfirmasi('muat', () => void muatFile(rel));
  };

  const muatUlangBerkas = () => {
    if (!fileAktif) return;
    mintaKonfirmasi('muat', () => void muatFile(fileAktif));
  };

  const bukaDaftarAman = () => {
    mintaKonfirmasi('muat', () => void bukaDaftar());
  };

  const tutupPanel = () => {
    setTerbuka(false);
    setKunci('');
    setFiles([]);
    setFileAktif('');
    setIsiFile('');
    setAsliFile('');
    setPesanTiens('');
    setGalatTiens('');
    setGalatPanel('');
    setKata('');
    setHasilArsip([]);
    setKonfirmasi(null);
    setPesanPro('');
    setGalatPro('');
  };

  const aktifkanProPemilik = async () => {
    const k = kunci.trim();
    if (!k || mengaktifkanPro) return;
    setMengaktifkanPro(true);
    setPesanPro('');
    setGalatPro('');
    try {
      const res = await fetch('/api/admin/pro', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-tiens-admin-key': k },
        body: JSON.stringify({ name: 'Pemilik SuperAI Studio', months: 120 }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        code?: string;
        error?: string;
        payload?: { sub?: string; exp?: string };
      } | null;
      if (!res.ok || !data?.ok || !data.code || !data.payload?.exp) {
        throw new Error(data?.error || `HTTP ${res.status}`);
      }
      onActivatePro?.({ code: data.code, exp: data.payload.exp, sub: data.payload.sub || 'Pemilik SuperAI Studio' });
      setPesanPro(`Pro aktif untuk ${data.payload.sub || 'pemilik'} sampai ${data.payload.exp}. Kuota AI 500/hari dan ekspor Word/PDF sudah terbuka di perangkat ini.`);
    } catch (e) {
      setGalatPro((e as Error).message || 'Aktivasi Pro pemilik gagal.');
    } finally {
      setMengaktifkanPro(false);
    }
  };

  const mintaTutupPanel = () => mintaKonfirmasi('tutup', tutupPanel);

  const simpanFile = async () => {
    if (!fileAktif || menyimpan) return;
    setMenyimpan(true);
    setGalatTiens('');
    setPesanTiens('');
    try {
      const res = await fetch('/api/tiens-admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headerKunci() },
        body: JSON.stringify({ path: fileAktif, content: isiFile }),
      });
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
      setAsliFile(isiFile);
      setPesanTiens(`Berkas ${fileAktif} disimpan ke situs Tiens.`);
    } catch (e) {
      setGalatTiens((e as Error).message || 'Gagal menyimpan berkas Tiens.');
    } finally {
      setMenyimpan(false);
    }
  };

  return (
    <section className="flex h-full min-h-0 flex-col bg-[#090B10]">
      <header className="border-b border-white/5 px-5 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="flex items-center gap-2 text-lg font-bold text-white">
            <ShieldCheck className="h-5 w-5 text-amber-300" /> Panel Admin SuperAI Studio
          </h2>
          {terbuka && (
            <button type="button" onClick={mintaTutupPanel} className="btn btn-ghost ml-auto !py-1.5 text-xs">
              Tutup panel
            </button>
          )}
        </div>
        <p className="mt-1 text-[11px] leading-relaxed text-zinc-500">
          Khusus pemilik aplikasi: aktifkan paket Pro di perangkat ini, lihat ringkasan sistem, cari isi arsip, dan sunting berkas situs Tiens.
        </p>
      </header>

      {!terbuka ? (
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          <article className="glass max-w-md rounded-2xl p-4">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <ShieldCheck className="h-4 w-4 text-amber-300" /> Kunci Admin Diperlukan
            </h3>
            <p className="mt-1 text-[11px] leading-relaxed text-zinc-500">
              Masukkan kunci admin (TIENS_ADMIN_KEY) milik server. Kunci yang sama membuka seluruh panel: paket Pro pemilik, pencarian arsip, dan Admin Situs Tiens. Kunci tidak disimpan di perangkat.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <input
                type="password"
                value={kunci}
                onChange={(e) => setKunci(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void bukaPanel();
                }}
                placeholder="Kunci admin (TIENS_ADMIN_KEY)"
                aria-label="Kunci admin Tiens"
                className="min-w-[220px] flex-1 rounded-lg border border-white/10 bg-black/30 px-3 py-1.5 text-xs text-zinc-200"
              />
              <button
                type="button"
                onClick={() => void bukaPanel()}
                disabled={!kunci.trim() || membukaPanel}
                className="btn btn-primary !py-1.5 text-xs disabled:opacity-40"
              >
                {membukaPanel ? 'Memeriksa…' : 'Buka Panel Admin'}
              </button>
            </div>
            {galatPanel && <p role="alert" className="mt-2 rounded-lg border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-100">{galatPanel}</p>}
          </article>
        </div>
      ) : (
      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-4">
        <article className="glass rounded-2xl p-4">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
            <ShieldCheck className="h-4 w-4 text-amber-300" /> Status SuperAI Studio
          </h3>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <p className="text-[10px] uppercase tracking-wide text-zinc-500">Server</p>
              <p className="mt-0.5 text-sm font-semibold text-white">{ringkasan ? (ringkasan.server ? 'Aktif' : 'Gagal') : 'Memeriksa…'}</p>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <p className="text-[10px] uppercase tracking-wide text-zinc-500">Katalog</p>
              <p className="mt-0.5 text-sm font-semibold text-white">{ringkasan ? ringkasan.katalog.toLocaleString('id-ID') : '—'}</p>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <p className="text-[10px] uppercase tracking-wide text-zinc-500">Arsip Lampiran</p>
              <p className="mt-0.5 text-sm font-semibold text-white">{ringkasan ? `${ringkasan.arsip} folder · ${ringkasan.berkasArsip.toLocaleString('id-ID')} berkas` : '—'}</p>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <p className="text-[10px] uppercase tracking-wide text-zinc-500">Berkas Situs Tiens</p>
              <p className="mt-0.5 text-sm font-semibold text-white">{files.length.toLocaleString('id-ID')}</p>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2 text-[11px]">
            <Link href="/?tab=health" className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-1.5 text-zinc-300 hover:bg-white/10">Periksa &amp; Perbaiki</Link>
            <Link href="/?tab=settings" className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-1.5 text-zinc-300 hover:bg-white/10">Pengaturan</Link>
          </div>
        </article>

        <article className="glass rounded-2xl p-4" data-testid="admin-pro-pemilik">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
            <Crown className="h-4 w-4 text-amber-300" /> Paket Pro Pemilik
          </h3>
          <p className="mt-1 text-[11px] leading-relaxed text-zinc-500">
            Tombol ini hanya untuk pemilik aplikasi yang sudah memasukkan kunci admin. Server menerbitkan lisensi Pro bertanda tangan, lalu menyimpannya di perangkat ini. Pengunjung lain tetap memakai paket Gratis sampai punya kode lisensi sendiri.
          </p>
          <p className="mt-2 text-xs text-zinc-300">
            Status sekarang: {plan === 'pro' ? `Pro${proExpiresAt ? ` sampai ${proExpiresAt}` : ''}` : 'Gratis'}
          </p>
          <button
            type="button"
            onClick={() => void aktifkanProPemilik()}
            disabled={mengaktifkanPro}
            className="btn mt-3 !py-1.5 text-xs text-amber-100 hover:bg-amber-500/15 disabled:opacity-40"
          >
            {mengaktifkanPro ? 'Menerbitkan lisensi…' : plan === 'pro' ? 'Perpanjang Pro pemilik' : 'Aktifkan Pro untuk pemilik'}
          </button>
          {pesanPro && <p className="mt-2 rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-100">{pesanPro}</p>}
          {galatPro && <p role="alert" className="mt-2 rounded-lg border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-100">{galatPro}</p>}
        </article>

        <article className="glass rounded-2xl p-4">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
            <Archive className="h-4 w-4 text-amber-300" /> Pencarian Isi Semua Arsip
          </h3>
          <p className="mt-1 text-[11px] text-zinc-500">Pencarian ini memakai kunci admin yang sama.</p>
          <div className="relative mt-3">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
            <input
              value={kata}
              onChange={(e) => setKata(e.target.value)}
              placeholder="Cari di semua arsip…"
              aria-label="Cari di semua arsip"
              className="input w-full pl-8 text-xs"
            />
          </div>
          {memuatArsip && (
            <p className="mt-2 flex items-center gap-2 text-[11px] text-zinc-500">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Mencari…
            </p>
          )}
          {kata.trim() && !memuatArsip && (
            <p className="mt-2 text-[11px] text-zinc-500">{hasilArsip.length} berkas cocok</p>
          )}
          {hasilArsip.length > 0 && (
            <ul className="mt-2 max-h-[45vh] space-y-1 overflow-y-auto font-mono text-[11px] text-zinc-300">
              {hasilArsip.map((h, idx) => {
                const jenis = jenisPratinjau(h.path);
                const isi = (
                  <>
                    <span className="flex items-center gap-2">
                      {ikonJenis(jenis, 'h-3 w-3 shrink-0')}
                      <span className="shrink-0 text-amber-300">{h.folder}/</span>
                      <span className="min-w-0 flex-1 truncate">{h.path}</span>
                      <span className="shrink-0 text-zinc-500">baris {h.baris}</span>
                    </span>
                    <span className="line-clamp-2 text-[10px] text-zinc-500">{h.cuplikan}</span>
                  </>
                );
                return (
                  <li key={`${h.folder}-${h.path}-${idx}`} title={`${h.folder}/${h.path}`}>
                    {jenis ? (
                      <button
                        type="button"
                        onClick={() => bukaPratinjau(h.folder, h.path)}
                        className="group flex w-full flex-col gap-0.5 rounded px-1.5 py-1 text-left hover:bg-white/10"
                        aria-label={`Pratinjau ${h.path}`}
                      >
                        {isi}
                      </button>
                    ) : (
                      <div className="flex flex-col gap-0.5 rounded px-1.5 py-1">{isi}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {kata.trim() && !memuatArsip && hasilArsip.length === 0 && (
            <p className="mt-2 text-[11px] text-zinc-500">Tidak ada berkas yang cocok.</p>
          )}
        </article>

        <article className="glass rounded-2xl p-4">
          <h3 className="flex flex-wrap items-center gap-2 text-sm font-semibold text-white">
            <FileText className="h-4 w-4 text-amber-300" /> Admin Situs Tiens
            {kotor && (
              <span
                data-testid="admin-dirty-badge"
                className="ml-auto rounded-full border border-amber-400/40 bg-amber-400/15 px-2 py-0.5 text-[10px] font-medium text-amber-200"
              >
                Belum disimpan
              </span>
            )}
          </h3>
          <p className="mt-1 text-[11px] text-zinc-500">
            Sunting berkas HTML, CSS, JavaScript, JSON, dan teks lain di folder tiens-website/. Bagian ini memakai kunci admin yang sama dari gerbang di atas; daftar berkas dimuat otomatis setelah gerbang lolos. Kunci tidak disimpan di perangkat.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={bukaDaftarAman}
              disabled={memuatDaftar}
              className="btn btn-ghost !py-1.5 text-xs disabled:opacity-40"
            >
              {memuatDaftar ? 'Memuat…' : 'Muat ulang daftar'}
            </button>
          </div>
          {pesanTiens && <p role="status" className="mt-2 rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-100">{pesanTiens}</p>}
          {galatTiens && <p role="alert" className="mt-2 rounded-lg border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-100">{galatTiens}</p>}
          {files.length === 0 && !galatTiens && memuatDaftar && (
            <p className="mt-2 flex items-center gap-2 text-[11px] text-zinc-500">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Memuat daftar berkas…
            </p>
          )}
          {files.length === 0 && !galatTiens && !memuatDaftar && (
            <p className="mt-2 text-[11px] text-zinc-600">Belum ada berkas yang dimuat. Tekan &quot;Muat ulang daftar&quot;.</p>
          )}
          {files.length > 0 && (
            <>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <select
                  value={fileAktif}
                  onChange={(e) => pilihBerkas(e.target.value)}
                  aria-label="Pilih berkas situs Tiens"
                  className="min-w-[220px] flex-1 rounded-lg border border-white/10 bg-black/30 px-3 py-1.5 text-xs text-zinc-200"
                >
                  {files.map((f) => (
                    <option key={f} value={f}>{f}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={muatUlangBerkas}
                  disabled={!fileAktif || memuatFile}
                  className="btn btn-ghost !py-1.5 text-xs"
                >
                  {memuatFile ? 'Memuat…' : 'Muat'}
                </button>
                <button
                  type="button"
                  onClick={() => void simpanFile()}
                  disabled={!fileAktif || menyimpan || isiFile === asliFile}
                  className="btn btn-primary flex items-center gap-1.5 !py-1.5 text-xs disabled:opacity-40"
                >
                  {menyimpan ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                  Simpan ke situs
                </button>
              </div>
              <div className={/\.html?$/i.test(fileAktif) ? 'mt-3 grid gap-3 lg:grid-cols-2' : 'mt-3'}>
                <textarea
                  value={isiFile}
                  onChange={(e) => setIsiFile(e.target.value)}
                  aria-label="Isi berkas situs Tiens"
                  spellCheck={false}
                  className="min-h-[320px] w-full resize-y rounded-lg border border-white/10 bg-[#070A10] px-3 py-2 font-mono text-[12px] leading-5 text-zinc-200 outline-none"
                />
                {/\.html?$/i.test(fileAktif) && (
                  <div className="flex min-h-[320px] flex-col overflow-hidden rounded-lg border border-white/10 bg-white">
                    <div className="border-b border-zinc-200 px-3 py-2 text-[10px] text-zinc-600">
                      Pratinjau halaman · {fileAktif}
                    </div>
                    <iframe
                      title="Pratinjau halaman Tiens admin"
                      srcDoc={isiFile}
                      sandbox="allow-scripts"
                      className="min-h-0 w-full flex-1 bg-white"
                    />
                  </div>
                )}
              </div>
            </>
          )}
        </article>
      </div>
      )}

      <PratinjauBerkas target={pratinjau} onClose={() => setPratinjau(null)} />

      {konfirmasi && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Perubahan belum disimpan"
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4"
        >
          <div className="glass w-full max-w-md rounded-2xl p-4">
            <h3 className="text-sm font-semibold text-white">Perubahan belum disimpan</h3>
            <p className="mt-2 text-xs leading-relaxed text-zinc-300">
              {pesanKonfirmasi(konfirmasi.aksi, fileAktif)}
            </p>
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button type="button" onClick={konfirmasi.batal} className="btn btn-ghost text-xs">
                Batal
              </button>
              <button type="button" onClick={konfirmasi.lanjut} className="btn btn-primary text-xs">
                Lanjutkan tanpa menyimpan
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
