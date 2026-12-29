'use client';

/**
 * PdfStudio — perkakas PDF ala iLovePDF, tapi semuanya jalan di perangkat.
 * Tidak ada unggah-unggah: berkas dibaca lewat File API, diolah pdf-lib/canvas,
 * dan hasilnya ditawarkan sebagai unduhan. Alat dipilih dari kartu, seperti di iLovePDF.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useWorkspaceAttachments, WorkspaceAttachmentDock } from '@/components/WorkspaceAttachments';
import { useStudioSendResult } from '@/components/SendToServiceBar';
import { attachmentName, filesFromDataTransfer } from '@/lib/attachments';
import { usePromptSeed } from '@/lib/hooks';
import { useStudioUndo } from '@/lib/studio-undo';
import type { PromptSeed } from '@/lib/types';
import {
  Combine,
  Download,
  FileCog,
  FileDown,
  FileStack,
  FolderOpen,
  Gauge,
  Hash,
  Image as ImageIcon,
  Images,
  Loader2,
  Paperclip,
  RotateCw,
  Scissors,
  Sparkles,
  Stamp,
  Trash2,
  Upload,
} from 'lucide-react';
import { detectKind, forge, TARGETS, type TargetDef } from '@/lib/file-forge';
import { download } from '@/lib/store';
import {
  ekstrakGambarPdf,
  gabungPdf,
  infoPdf,
  kompakPdf,
  nomorHalaman,
  putarPdf,
  ringkasPdf,
  pisahPdf,
  watermarkPdf,
  type ModePisah,
  type PdfHasil,
  type PosisiNomor,
  type PosisiWatermark,
} from '@/lib/pdf-tools';

type AlatId = 'kompres' | 'gabung' | 'pisah' | 'ke-word' | 'ke-pdf' | 'putar' | 'nomor' | 'wm' | 'gambar' | 'periksa';

interface Alat {
  id: AlatId;
  label: string;
  desc: string;
  icon: typeof Sparkles;
  warna: string;
  terima: string;
  multi: boolean;
  judul: string;
  tombol: string;
}

const ALAT: Alat[] = [
  {
    id: 'kompres',
    label: 'Kompres PDF',
    desc: 'Turunkan resolusi gambar di dalam PDF + padatkan stream teks. Berkas tidak di-render ulang, jadi teks tetap bisa disalin.',
    icon: FileDown,
    warna: 'from-rose-500/25 to-rose-500/5',
    terima: '.pdf,application/pdf',
    multi: true,
    judul: 'Kompres file PDF',
    tombol: 'Pilih file PDF',
  },
  {
    id: 'gabung',
    label: 'Gabungkan PDF',
    desc: 'Urutkan beberapa PDF jadi satu berkas. Halaman dipindah apa adanya, termasuk font dan gambarnya.',
    icon: Combine,
    warna: 'from-sky-500/25 to-sky-500/5',
    terima: '.pdf,application/pdf',
    multi: true,
    judul: 'Gabungkan file PDF',
    tombol: 'Pilih file PDF',
  },
  {
    id: 'pisah',
    label: 'Pisahkan PDF',
    desc: 'Satu PDF jadi banyak berkas per halaman, per kelompok halaman, atau ambil/buang halaman tertentu.',
    icon: Scissors,
    warna: 'from-amber-500/25 to-amber-500/5',
    terima: '.pdf,application/pdf',
    multi: false,
    judul: 'Pisahkan file PDF',
    tombol: 'Pilih file PDF',
  },
  {
    id: 'ke-word',
    label: 'PDF → Word / Teks',
    desc: 'Ekstrak teks PDF (termasuk font subset hasil cetak browser) lalu tulis jadi DOCX, Markdown, atau teks polos.',
    icon: FileStack,
    warna: 'from-emerald-500/25 to-emerald-500/5',
    terima: '.pdf,application/pdf',
    multi: true,
    judul: 'Ubah PDF jadi dokumen lain',
    tombol: 'Pilih file PDF',
  },
  {
    id: 'ke-pdf',
    label: 'Dokumen → PDF',
    desc: 'Word, ODT, RTF, Excel, CSV, JSON, Markdown, HTML, teks, dan foto diubah jadi PDF siap cetak.',
    icon: ImageIcon,
    warna: 'from-violet-500/25 to-violet-500/5',
    terima: '',
    multi: true,
    judul: 'Bikin PDF dari berkas lain',
    tombol: 'Pilih berkas',
  },
  {
    id: 'putar',
    label: 'Putar halaman',
    desc: 'Putar semua halaman 90°/180°/270°. Rotasi ditulis sebagai /Rotate, jadi isi halaman tidak berubah sama sekali.',
    icon: RotateCw,
    warna: 'from-cyan-500/25 to-cyan-500/5',
    terima: '.pdf,application/pdf',
    multi: true,
    judul: 'Putar halaman PDF',
    tombol: 'Pilih file PDF',
  },
  {
    id: 'nomor',
    label: 'Nomor halaman',
    desc: 'Cetak {n}, {total}, atau {nama} ke tiap halaman. Posisi dihitung terhadap halaman yang sudah dirotasi.',
    icon: Hash,
    warna: 'from-lime-500/25 to-lime-500/5',
    terima: '.pdf,application/pdf',
    multi: true,
    judul: 'Beri nomor halaman',
    tombol: 'Pilih file PDF',
  },
  {
    id: 'wm',
    label: 'Watermark teks',
    desc: 'Tulis "DRAFT", "RAHASIA", atau nama dinas di tiap halaman — miring atau lurus, transparansi diatur.',
    icon: Stamp,
    warna: 'from-fuchsia-500/25 to-fuchsia-500/5',
    terima: '.pdf,application/pdf',
    multi: true,
    judul: 'Tambah watermark teks',
    tombol: 'Pilih file PDF',
  },
  {
    id: 'gambar',
    label: 'Ekstrak gambar PDF',
    desc: 'Ambil foto yang tertanam di PDF sebagai berkas JPEG/PNG, tanpa men-screenshot halaman.',
    icon: Images,
    warna: 'from-orange-500/25 to-orange-500/5',
    terima: '.pdf,application/pdf',
    multi: false,
    judul: 'Keluarkan gambar dari PDF',
    tombol: 'Pilih file PDF',
  },
  {
    id: 'periksa',
    label: 'Periksa PDF',
    desc: 'Jumlah halaman, ukuran halaman, versi PDF, judul, dan 1.200 karakter teks pertama — untuk memastikan isinya benar.',
    icon: Gauge,
    warna: 'from-slate-500/25 to-slate-500/5',
    terima: '.pdf,application/pdf',
    multi: false,
    judul: 'Periksa isi PDF',
    tombol: 'Pilih file PDF',
  },
];

const MB = 1024 * 1024;
const ukuran = (n: number) => (n > MB ? `${(n / MB).toFixed(2)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

interface Berkas {
  id: string;
  file: File;
  path: string;
  halaman: number | null;
  info: string;
}

interface SumberBerkas {
  file: File;
  path: string;
}

const menerimaBerkas = (file: File, alat: Alat): boolean => {
  const jenis = alat.terima.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (!jenis.length) return true;
  const nama = file.name.toLowerCase();
  const mime = file.type.toLowerCase();
  return jenis.some((j) => j.startsWith('.') ? nama.endsWith(j) : j.endsWith('/*') ? mime.startsWith(j.slice(0, -1)) : mime === j);
};

const kunciBerkas = (file: File, path: string) => `${(path || file.webkitRelativePath || file.name).replace(/\\/g, '/').toLowerCase()}\u0000${file.size}`;

const berkasBaru = (file: File, path = file.webkitRelativePath || file.name): Berkas => ({
  id: `${path}-${file.size}-${Math.random().toString(36).slice(2, 7)}`,
  file,
  path,
  halaman: null,
  info: '',
});

const idHasil = (h: PdfHasil): PdfHasil & { id: string } => ({ ...h, id: `${h.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` });

const POSISI_NOMOR: PosisiNomor[] = ['bawah-tengah', 'bawah-kanan', 'bawah-kiri', 'atas-tengah', 'atas-kanan', 'atas-kiri'];
const POSISI_WM: PosisiWatermark[] = ['miring-tengah', 'tengah', 'atas', 'bawah'];

export default function PdfStudio({ seed, onSeedApplied }: { seed?: PromptSeed | null; onSeedApplied?: () => void }) {
  usePromptSeed(
    seed,
    (t) => setPesan(`Permintaan dari dasbor: ${t}. Pilih berkas PDF-nya lebih dulu, lalu tekan perkakas yang cocok.`),
    onSeedApplied,
  );
  const [alatId, setAlatId] = useState<AlatId>('kompres');
  const { pushUndo } = useStudioUndo();
  const [berkas, setBerkas] = useState<Berkas[]>([]);
  const [busy, setBusy] = useState('');
  const [pesan, setPesan] = useState('');
  const [galat, setGalat] = useState('');
  const [hasil, setHasil] = useState<(PdfHasil & { id: string })[]>([]);
  const [cek, setCek] = useState<{ nama: string; teks: string; info: string } | null>(null);
  const { attachments } = useWorkspaceAttachments();
  const [o, setO] = useState({
    kualitas: 0.72,
    maksSisi: 1600,
    padatkan: true,
    modePisah: 'halaman' as ModePisah,
    rentang: '1-3, 4-8',
    derajat: 90 as 90 | 180 | 270,
    tujuan: 'docx' as 'docx' | 'txt' | 'md',
    formatNomor: 'Halaman {n} dari {total}',
    posisiNomor: 'bawah-tengah' as PosisiNomor,
    mulaiDari: 1,
    ukuranNomor: 10,
    wmTeks: 'DRAFT',
    wmPosisi: 'miring-tengah' as PosisiWatermark,
    wmUkuran: 64,
    wmOpacity: 0.18,
  });
  const inputRef = useRef<HTMLInputElement>(null);
  const folderRef = useRef<HTMLInputElement | null>(null);

  const alat = useMemo(() => ALAT.find((a) => a.id === alatId) || ALAT[0], [alatId]);
  const bolehBanyak = alat.multi;

  useStudioSendResult({
    studio: 'pdf',
    title: `PDF Studio — ${alat.label}`,
    brief: pesan.slice(0, 4000),
    fileName: 'pdf-studio-hasil.md',
    mime: 'text/markdown',
    content: hasil.length
      ? hasil.map((h) => `${h.name} — ${ukuran(h.blob.size)}${h.note ? ` — ${h.note}` : ''}`).join('\n')
      : cek
        ? `Periksa PDF: ${cek.nama}\n${cek.info}\n\n${cek.teks}`
        : '',
  });

  const tambahBerkas = async (sumber: SumberBerkas[] | FileList | File[] | null) => {
    if (!sumber?.length) return;
    const daftar: SumberBerkas[] = Array.isArray(sumber)
      ? sumber.map((item) => item instanceof File ? { file: item, path: item.webkitRelativePath || item.name } : item)
      : Array.from(sumber, (file) => ({ file, path: file.webkitRelativePath || file.name }));
    const cocok = daftar.filter((item) => menerimaBerkas(item.file, alat));
    const sisa = bolehBanyak ? Math.max(0, 40 - berkas.length) : 1;
    const kandidat = cocok.slice(0, sisa);
    const dasar = bolehBanyak ? berkas : [];
    const terpakai = new Set(dasar.map((b) => kunciBerkas(b.file, b.path)));
    const masuk: Berkas[] = [];
    let duplikat = 0;
    for (const item of kandidat) {
      const path = item.path || item.file.webkitRelativePath || item.file.name;
      const kunci = kunciBerkas(item.file, path);
      if (terpakai.has(kunci)) {
        duplikat++;
        continue;
      }
      terpakai.add(kunci);
      masuk.push(berkasBaru(item.file, path));
    }
    setBerkas([...dasar, ...masuk]);
    const dilewati = daftar.length - cocok.length + duplikat + (cocok.length - kandidat.length);
    setPesan(masuk.length ? `${masuk.length} berkas ditambahkan${dilewati ? `, ${dilewati} dilewati karena format, duplikat path+ukuran, atau batas alat` : ''}.` : 'Tidak ada berkas yang ditambahkan; periksa format, duplikat path+ukuran, atau batas alat.');
    setGalat('');
    setCek(null);
    // Jumlah halaman dibaca duluan supaya layarnya seperti iLovePDF: tiap berkas punya badge halaman.
    for (const b of masuk) {
      if (!/\.pdf$/i.test(b.file.name) && b.file.type !== 'application/pdf') continue;
      try {
        const i = await infoPdf(b.file, b.file.name);
        setBerkas((prev) => prev.map((x) => (x.id === b.id ? { ...x, halaman: i.halaman, info: `${i.ukuran} · PDF ${i.versi}${i.judul ? ` · "${i.judul.slice(0, 40)}"` : ''}` } : x)));
      } catch (e) {
        setBerkas((prev) => prev.map((x) => (x.id === b.id ? { ...x, info: `GAGAL: ${(e as Error).message}` } : x)));
      }
    }
  };

  const pakaiLampiranWorkspace = () => {
    if (!attachments.length) return;
    const cocok = attachments.filter((item) => menerimaBerkas(item.file, alat));
    if (!cocok.length) {
      setPesan('');
      setGalat(`Tidak ada lampiran workspace yang cocok dengan alat "${alat.label}".`);
      return;
    }
    void tambahBerkas(cocok.map((item) => ({ file: item.file, path: attachmentName(item) })));
  };

  const geser = (index: number, arah: -1 | 1) => {
    setBerkas((prev) => {
      const next = prev.slice();
      const j = index + arah;
      if (j < 0 || j >= next.length) return prev;
      const t = next[index];
      next[index] = next[j];
      next[j] = t;
      return next;
    });
  };

  const buangBerkas = (id: string) => {
    const previous = berkas;
    const previousCek = cek;
    setBerkas((prev) => prev.filter((b) => b.id !== id));
    pushUndo('Berkas dikeluarkan', () => {
      setBerkas(previous);
      setCek(previousCek);
    });
  };

  const kosongkanMasukan = () => {
    const previous = berkas;
    const previousCek = cek;
    const previousPesan = pesan;
    setBerkas([]);
    setCek(null);
    setPesan('');
    pushUndo('Masukan PDF dikosongkan', () => {
      setBerkas(previous);
      setCek(previousCek);
      setPesan(previousPesan);
    });
  };

  const kosongkanHasil = () => {
    const previous = hasil;
    setHasil([]);
    pushUndo('Hasil PDF dikosongkan', () => setHasil(previous));
  };

  const pushHasil = (daftar: PdfHasil[]) => setHasil((prev) => [...daftar.map(idHasil), ...prev].slice(0, 40));

  const targetPdf = (file: File): TargetDef => {
    const kind = detectKind(file);
    const t = TARGETS[kind].find((x) => x.id === 'pdf');
    if (!t) throw new Error(`${file.name} (${kind}) tidak punya jalur ke PDF. Bongkar arsipnya dulu, isinya yang bisa diubah.`);
    return t;
  };

  const jalankan = async () => {
    if (!berkas.length || busy) return;
    setGalat('');
    setPesan('');
    setCek(null);
    setBusy(alatId);
    // Satu berkas gagal tidak boleh membatalkan sisanya; kegagalannya dirangkum di bawah.
    const riuh: string[] = [];
    const satu = async (b: Berkas, fn: () => Promise<void>) => {
      try {
        await fn();
      } catch (e) {
        riuh.push(`${b.file.name}: ${(e as Error).message}`);
      }
    };
    try {
      if (alatId === 'kompres') {
        let hemat = 0;
        let awal = 0;
        for (const b of berkas) {
          await satu(b, async () => {
            const r = await kompakPdf(b.file, { kualitas: o.kualitas, maksSisi: o.maksSisi, padatkanTeks: o.padatkan }, b.file.name);
            pushHasil([r]);
            awal += b.file.size;
            hemat += r.blob.size;
          });
        }
        if (awal) setPesan(`${berkas.length - riuh.length} PDF dikompres: ${ukuran(awal)} → ${ukuran(hemat)} (${Math.max(0, Math.round((1 - hemat / awal) * 100))}% hemat total).`);
      } else if (alatId === 'gabung') {
        const r = await gabungPdf(berkas.map((b) => b.file));
        pushHasil([r]);
        setPesan(r.note);
      } else if (alatId === 'pisah') {
        const b = berkas[0];
        const daftar = await pisahPdf(b.file, o.modePisah, o.rentang, b.file.name);
        pushHasil(daftar);
        setPesan(`${daftar.length} berkas hasil dari ${b.file.name} (${o.modePisah === 'halaman' ? 'satu berkas per halaman' : o.modePisah === 'kelompok' ? 'per kelompok halaman' : o.modePisah === 'ambil' ? 'halaman terpilih saja' : 'halaman terpilih dibuang'}) · rentang "${o.rentang}".`);
      } else if (alatId === 'ke-word') {
        let beres = 0;
        for (const b of berkas) {
          await satu(b, async () => {
            const t = TARGETS.pdf.find((x) => x.id === (o.tujuan === 'txt' ? 'pdftxt' : o.tujuan));
            if (!t) throw new Error('Target ekstrak PDF tidak terdaftar.');
            const r = await forge(b.file, t, {});
            pushHasil([{ name: r.name, blob: r.blob, note: r.note }]);
            beres++;
          });
        }
        if (beres) setPesan(`${beres} PDF diekstrak jadi ${o.tujuan.toUpperCase()}. Hasil bisa diunduh atau dipakai lagi di tab Artefak.`);
      } else if (alatId === 'ke-pdf') {
        let beres = 0;
        for (const b of berkas) {
          await satu(b, async () => {
            const t = targetPdf(b.file);
            const r = await forge(b.file, t, {});
            pushHasil([{ name: r.name, blob: r.blob, note: r.note }]);
            beres++;
          });
        }
        if (beres) setPesan(`${beres} berkas dijadikan PDF.`);
      } else if (alatId === 'putar') {
        let beres = 0;
        for (const b of berkas) {
          await satu(b, async () => {
            const r = await putarPdf(b.file, o.derajat, b.file.name);
            pushHasil([r]);
            beres++;
          });
        }
        if (beres) setPesan(`${beres} PDF diputar ${o.derajat}° searah jarum jam.`);
      } else if (alatId === 'nomor') {
        let catatan = '';
        let beres = 0;
        for (const b of berkas) {
          await satu(b, async () => {
            const r = await nomorHalaman(b.file, { posisi: o.posisiNomor, format: o.formatNomor, mulaiDari: o.mulaiDari, ukuran: o.ukuranNomor }, b.file.name);
            pushHasil([r]);
            catatan = r.note;
            beres++;
          });
        }
        if (beres) setPesan(catatan);
      } else if (alatId === 'wm') {
        let beres = 0;
        for (const b of berkas) {
          await satu(b, async () => {
            const r = await watermarkPdf(b.file, { teks: o.wmTeks, posisi: o.wmPosisi, ukuran: o.wmUkuran, opacity: o.wmOpacity }, b.file.name);
            pushHasil([r]);
            beres++;
          });
        }
        if (beres) setPesan(`Watermark "${o.wmTeks}" dipasang di ${beres} PDF.`);
      } else if (alatId === 'gambar') {
        const b = berkas[0];
        const r = await ekstrakGambarPdf(b.file, b.file.name);
        pushHasil(r.hasil);
        setPesan(`${b.file.name}: ${r.catatan}`);
      } else if (alatId === 'periksa') {
        const b = berkas[0];
        const r = await ringkasPdf(b.file, b.file.name);
        setCek({
          nama: b.file.name,
          info: `${r.info.halaman} halaman · ${ukuran(r.info.byte)} · halaman ${r.info.ukuran} · PDF ${r.info.versi}${r.info.judul ? ` · judul "${r.info.judul}"` : ''}${r.info.penulis ? ` · penulis "${r.info.penulis}"` : ''}`,
          teks: r.teks || '(tidak ada teks yang terbaca — kemungkinan PDF hasil pindai/vektor)',
        });
        setPesan(r.teks ? 'Teks terbaca dari PDF.' : 'PDF ini tidak menyumbang teks yang terbaca — kemungkinan hasil pindai. Pakai "Ekstrak gambar PDF" untuk melihat isinya.');
      }
      if (riuh.length) setGalat(riuh.join(' · '));
    } catch (e) {
      setGalat((e as Error).message || 'Perkakas gagal dijalankan.');
    } finally {
      setBusy('');
    }
  };

  const pakaiHasil = (h: PdfHasil & { id: string }) => {
    const file = new File([h.blob], h.name, { type: h.blob.type || 'application/octet-stream' });
    setBerkas([berkasBaru(file)]);
    setPesan(`${h.name} dipakai sebagai masukan alat "${alat.label}".`);
  };

  const alatTercatat = useRef(alatId);
  useEffect(() => {
    // Efek ini dipasang saat tab pertama kali dibuka juga. Kalau tidak ditahan, ia langsung
    // menimpa pesan yang baru saja ditulis prompt dasbor. Reset hanya untuk perpindahan alat.
    if (alatTercatat.current === alatId) return;
    alatTercatat.current = alatId;
    setPesan('');
    setGalat('');
    setCek(null);
    // Tiap alat punya daftarnya sendiri, seperti halaman iLovePDF — supaya berkas tidak menumpuk
    // dari alat sebelumnya lalu ikut diolah tanpa sengaja.
    setBerkas([]);
  }, [alatId]);

  const opsi = () => {
    if (alatId === 'kompres') {
      return (
        <div className="flex flex-wrap items-end gap-4">
          <label className="text-[11px] text-zinc-400">
            Kualitas gambar {Math.round(o.kualitas * 100)}%
            <input type="range" min={0.4} max={0.92} step={0.02} value={o.kualitas} onChange={(e) => setO({ ...o, kualitas: Number(e.target.value) })} className="mt-1 block w-40 accent-rose-400" />
            <span className="block text-[10px] text-zinc-600">makin kecil makin hemat, tapi foto mulai pecah di bawah 60%</span>
          </label>
          <label className="text-[11px] text-zinc-400">
            Sisi terpanjang
            <input type="number" min={400} max={3000} step={100} value={o.maksSisi} onChange={(e) => setO({ ...o, maksSisi: Math.max(400, Math.min(3000, Number(e.target.value) || 1600)) })} className="input mt-1 block w-24 !py-1 text-[11px]" />
            <span className="block text-[10px] text-zinc-600">1600px cukup untuk cetak A4 200 dpi</span>
          </label>
          <label className="flex items-center gap-2 text-[11px] text-zinc-400">
            <input type="checkbox" checked={o.padatkan} onChange={(e) => setO({ ...o, padatkan: e.target.checked })} />
            bungkus stream teks dengan FlateDecode
          </label>
        </div>
      );
    }
    if (alatId === 'pisah') {
      return (
        <div className="flex flex-wrap items-end gap-4">
          <label className="text-[11px] text-zinc-400">
            Cara pisah
            <select value={o.modePisah} onChange={(e) => setO({ ...o, modePisah: e.target.value as ModePisah })} className="input mt-1 block !py-1 text-[11px]">
              <option value="halaman">Satu berkas per halaman</option>
              <option value="kelompok">Tiap kelompok halaman → 1 berkas</option>
              <option value="ambil">Ambil halaman terpilih saja</option>
              <option value="buang">Buang halaman terpilih</option>
            </select>
          </label>
          {o.modePisah !== 'halaman' && (
            <label className="text-[11px] text-zinc-400">
              Halaman
              <input value={o.rentang} onChange={(e) => setO({ ...o, rentang: e.target.value })} className="input mt-1 block w-56 !py-1 text-[11px]" placeholder="1-3, 5, 7-9" />
            </label>
          )}
          <p className="text-[11px] text-zinc-600">Contoh: <code className="text-zinc-400">1-3, 4-8</code> untuk kelompok, atau <code className="text-zinc-400">2, 5</code> untuk ambil/buang.</p>
        </div>
      );
    }
    if (alatId === 'putar') {
      return (
        <div className="flex flex-wrap items-center gap-2">
          {[90, 180, 270].map((d) => (
            <button key={d} onClick={() => setO({ ...o, derajat: d as 90 | 180 | 270 })} className={`rounded-full px-3 py-1 text-[11px] ${o.derajat === d ? 'bg-cyan-500/25 text-cyan-100 ring-1 ring-cyan-400/40' : 'bg-white/5 text-zinc-400'}`}>
              {d}° searah jarum
            </button>
          ))}
        </div>
      );
    }
    if (alatId === 'nomor') {
      return (
        <div className="flex flex-wrap items-end gap-4">
          <label className="text-[11px] text-zinc-400">
            Format
            <input value={o.formatNomor} onChange={(e) => setO({ ...o, formatNomor: e.target.value })} className="input mt-1 block w-56 !py-1 text-[11px]" placeholder="{n} / {total}" />
            <span className="block text-[10px] text-zinc-600">{`{n} nomor halaman, {total} jumlah halaman, {nama} nama berkas`}</span>
          </label>
          <label className="text-[11px] text-zinc-400">
            Posisi
            <select value={o.posisiNomor} onChange={(e) => setO({ ...o, posisiNomor: e.target.value as PosisiNomor })} className="input mt-1 block !py-1 text-[11px]">
              {POSISI_NOMOR.map((p) => (
                <option key={p} value={p}>{p.replace('-', ' ')}</option>
              ))}
            </select>
          </label>
          <label className="text-[11px] text-zinc-400">
            Mulai dari
            <input type="number" min={0} max={9999} value={o.mulaiDari} onChange={(e) => setO({ ...o, mulaiDari: Number(e.target.value) || 1 })} className="input mt-1 block w-20 !py-1 text-[11px]" />
          </label>
          <label className="text-[11px] text-zinc-400">
            Ukuran huruf
            <input type="number" min={6} max={24} value={o.ukuranNomor} onChange={(e) => setO({ ...o, ukuranNomor: Number(e.target.value) || 10 })} className="input mt-1 block w-20 !py-1 text-[11px]" />
          </label>
        </div>
      );
    }
    if (alatId === 'wm') {
      return (
        <div className="flex flex-wrap items-end gap-4">
          <label className="text-[11px] text-zinc-400">
            Teks watermark
            <input value={o.wmTeks} onChange={(e) => setO({ ...o, wmTeks: e.target.value })} className="input mt-1 block w-56 !py-1 text-[11px]" placeholder="DRAFT / RAHASIA / Dinas Sosial" />
          </label>
          <label className="text-[11px] text-zinc-400">
            Posisi
            <select value={o.wmPosisi} onChange={(e) => setO({ ...o, wmPosisi: e.target.value as PosisiWatermark })} className="input mt-1 block !py-1 text-[11px]">
              {POSISI_WM.map((p) => (
                <option key={p} value={p}>{p.replace('-', ' ')}</option>
              ))}
            </select>
          </label>
          <label className="text-[11px] text-zinc-400">
            Ukuran {o.wmUkuran}pt
            <input type="range" min={16} max={140} value={o.wmUkuran} onChange={(e) => setO({ ...o, wmUkuran: Number(e.target.value) })} className="mt-1 block w-32 accent-fuchsia-400" />
          </label>
          <label className="text-[11px] text-zinc-400">
            Transparansi {Math.round(o.wmOpacity * 100)}%
            <input type="range" min={0.05} max={0.9} step={0.05} value={o.wmOpacity} onChange={(e) => setO({ ...o, wmOpacity: Number(e.target.value) })} className="mt-1 block w-32 accent-fuchsia-400" />
          </label>
        </div>
      );
    }
    if (alatId === 'ke-word') {
      return (
        <div className="flex flex-wrap items-center gap-2">
          {(['docx', 'txt', 'md'] as const).map((t) => (
            <button key={t} onClick={() => setO({ ...o, tujuan: t })} className={`rounded-full px-3 py-1 text-[11px] ${o.tujuan === t ? 'bg-emerald-500/25 text-emerald-100 ring-1 ring-emerald-400/40' : 'bg-white/5 text-zinc-400'}`}>
              {t === 'docx' ? 'Word (DOCX)' : t === 'txt' ? 'Teks polos' : 'Markdown'}
            </button>
          ))}
        </div>
      );
    }
    if (alatId === 'gabung') {
      return <p className="text-[11px] text-zinc-600">Urutan di daftar di atas = urutan halaman. Pakai panah ↑↓ untuk memindah berkas sebelum digabung.</p>;
    }
    return null;
  };

  return (
    <section className="flex h-full min-h-0 flex-col overflow-y-auto bg-[#090B10]">
      <WorkspaceAttachmentDock inline title="Lampiran PDF Studio" />
      <header className="border-b border-white/5 px-5 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <FileCog className="h-5 w-5 text-rose-400" />
          <h2 className="text-base font-semibold text-slate-100">PDF Studio</h2>
          <span className="rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] text-rose-200 ring-1 ring-rose-500/30">tanpa unggah · tanpa kunci</span>
          <p className="ml-auto text-[11px] text-zinc-500">{berkas.length} berkas siap · {hasil.length} hasil</p>
        </div>
        <p className="mt-1 text-[11px] leading-relaxed text-zinc-500">
          Perkakas PDF yang biasa dipakai sehari-hari — kompres, gabung, pisah, ubah, putar, nomor halaman, watermark, ekstrak gambar —
          dikerjakan pdf-lib di dalam browser. Berkas tidak dikirim ke server mana pun.
        </p>
      </header>

      <div className="grid gap-3 px-5 py-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {ALAT.map((a) => {
          const Icon = a.icon;
          const aktif = a.id === alatId;
          return (
            <button
              key={a.id}
              onClick={() => setAlatId(a.id)}
              className={`group rounded-2xl border bg-gradient-to-br ${a.warna} px-3 py-3 text-left transition ${
                aktif ? 'border-white/25 ring-1 ring-white/20' : 'border-white/5 hover:border-white/15'
              }`}
            >
              <span className="flex items-center gap-2">
                <Icon className={`h-4 w-4 ${aktif ? 'text-white' : 'text-zinc-400 group-hover:text-zinc-200'}`} />
                <span className="text-[12.5px] font-semibold text-slate-100">{a.label}</span>
              </span>
              <span className="mt-1.5 block text-[10.5px] leading-snug text-zinc-400">{a.desc}</span>
            </button>
          );
        })}
      </div>

      <div className="mx-5 mb-5 rounded-2xl border border-white/10 bg-[#0B0E17] p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-semibold text-slate-100">{alat.judul}</h3>
          <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] text-zinc-500">{alat.multi ? 'boleh banyak berkas' : 'satu berkas'}</span>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <button
              onClick={() => folderRef.current?.click()}
              disabled={Boolean(busy)}
              className="btn btn-ghost !py-2 text-xs disabled:opacity-40"
              title="Pilih satu folder dan saring berkasnya menurut alat ini"
            >
              <FolderOpen className="h-4 w-4" /> Pilih folder
            </button>
            <button
              onClick={pakaiLampiranWorkspace}
              disabled={Boolean(busy) || !attachments.length}
              className="btn btn-ghost !py-2 text-xs disabled:opacity-40"
              title={attachments.length ? `${attachments.length} lampiran tersedia di panel Lampiran Studio` : 'Belum ada lampiran di panel Lampiran Studio'}
            >
              <Paperclip className="h-4 w-4" /> Pakai lampiran workspace
            </button>
            <button
              onClick={() => inputRef.current?.click()}
              disabled={Boolean(busy)}
              className="flex items-center gap-2 rounded-xl bg-rose-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-rose-900/40 transition hover:bg-rose-500 disabled:opacity-40"
            >
              <Upload className="h-4 w-4" /> {alat.tombol}
            </button>
          </div>
          <input
            ref={inputRef}
            type="file"
            multiple={alat.multi}
            accept={alat.terima || undefined}
            className="hidden"
            onChange={(e) => {
              void tambahBerkas(e.target.files);
              e.target.value = '';
            }}
          />
          <input
            ref={(node) => {
              folderRef.current = node;
              node?.setAttribute('webkitdirectory', '');
              node?.setAttribute('directory', '');
            }}
            type="file"
            multiple
            accept={alat.terima || undefined}
            className="hidden"
            aria-label="Pilih folder berkas untuk alat PDF"
            onChange={(e) => {
              void tambahBerkas(e.target.files);
              e.target.value = '';
            }}
          />
        </div>

        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            void filesFromDataTransfer(e.dataTransfer)
              .then((files) => tambahBerkas(files))
              .catch((err) => setGalat(`Folder gagal dibaca: ${err instanceof Error ? err.message : String(err)}`));
          }}
          className="mt-3 rounded-xl border border-dashed border-white/10 px-3 py-5 text-center text-[12px] text-zinc-500"
        >
          atau jatuhkan {alatId === 'ke-pdf' ? 'berkas atau folder' : 'PDF'} di sini
          {alatId === 'ke-pdf' && <span className="mt-1 block text-[10.5px] text-zinc-600">.docx .odt .rtf .xlsx .csv .json .md .html .txt .png .jpg .webp</span>}
        </div>

        <div className="mt-3">{opsi()}</div>

        {berkas.length > 0 && (
          <ul className="mt-3 space-y-1.5">
            {berkas.map((b, i) => (
              <li key={b.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-white/5 bg-[#0F141E] px-3 py-2">
                {alat.multi && (
                  <span className="flex gap-1">
                    <button onClick={() => geser(i, -1)} disabled={i === 0} className="rounded bg-white/5 px-1.5 text-[11px] text-zinc-400 disabled:opacity-30" title="Naikkan urutan">↑</button>
                    <button onClick={() => geser(i, 1)} disabled={i === berkas.length - 1} className="rounded bg-white/5 px-1.5 text-[11px] text-zinc-400 disabled:opacity-30" title="Turunkan urutan">↓</button>
                  </span>
                )}
                <span className="max-w-[280px] truncate text-[12.5px] text-slate-100" title={b.path}>{b.path}</span>
                {b.halaman !== null && <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] text-rose-200">{b.halaman} hal.</span>}
                <span className="text-[11px] text-zinc-600">{ukuran(b.file.size)}</span>
                {b.info && <span className="min-w-0 flex-1 truncate text-[10.5px] text-zinc-500">{b.info}</span>}
                <button onClick={() => buangBerkas(b.id)} className="ml-auto rounded-lg p-1 text-zinc-500 hover:bg-red-500/20 hover:text-red-300" title="Keluarkan">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            onClick={jalankan}
            disabled={!berkas.length || Boolean(busy)}
            className="btn btn-primary flex items-center gap-2 disabled:opacity-40"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {alat.label}{busy ? '…' : ''}
          </button>
          {berkas.length > 0 && (
            <button onClick={kosongkanMasukan} className="btn btn-ghost !py-1.5 text-[11px]">
              Kosongkan masukan
            </button>
          )}
          <span className="text-[11px] text-zinc-600">Hasil tidak otomatis diunduh — pilih berkasnya di daftar Hasil.</span>
        </div>

        {galat && <p className="mt-2 text-xs text-red-400">{galat}</p>}
        {pesan && <p className="mt-2 text-xs text-cyan-300/90">{pesan}</p>}

        {cek && (
          <div className="mt-3 rounded-xl border border-white/10 bg-[#0F141E] p-3">
            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Isi {cek.nama}</h4>
            <p className="mt-1 text-[11px] text-slate-200">{cek.info}</p>
            <pre className="mt-2 max-h-56 overflow-auto whitespace-pre-wrap rounded-lg bg-black/40 p-2 text-[11px] leading-relaxed text-zinc-300">{cek.teks}</pre>
          </div>
        )}
      </div>

      {hasil.length > 0 && (
        <div className="mx-5 mb-6">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Hasil ({hasil.length})</h4>
            <button onClick={() => hasil.forEach((h, i) => setTimeout(() => download(h.name, h.blob, h.blob.type), i * 400))} className="btn btn-primary !py-1 text-[11px]">
              Unduh semua
            </button>
            <button onClick={kosongkanHasil} className="btn btn-ghost !py-1 text-[11px]">Kosongkan hasil</button>
          </div>
          <ul className="mt-2 space-y-1.5">
            {hasil.map((h) => (
              <li key={h.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-white/5 bg-[#0F141E] px-3 py-2">
                <span className="min-w-0 max-w-[300px] flex-1 truncate text-[12.5px] text-slate-100">{h.name}</span>
                <span className="text-[11px] text-zinc-600">{ukuran(h.blob.size)}</span>
                <span className="hidden min-w-0 flex-1 truncate text-[10.5px] text-zinc-500 lg:inline">{h.note}</span>
                <button onClick={() => pakaiHasil(h)} className="btn btn-ghost !py-1 text-[11px]" title="Jadikan masukan alat yang sedang dipilih">Pakai lagi</button>
                <button onClick={() => download(h.name, h.blob, h.blob.type)} className="btn btn-ghost !py-1 text-[11px]">
                  <Download className="h-3.5 w-3.5" /> Unduh
                </button>
                <p className="w-full text-[10px] text-zinc-600 lg:hidden">{h.note}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
