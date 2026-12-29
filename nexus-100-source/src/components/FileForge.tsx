'use client';

/**
 * File Forge — kompres, bongkar, sunting, ubah format, dengan AI sebagai opsi.
 *
 * Urutan kerja di layar ini sengaja mengikuti alur kerja berkas:
 *   pilih berkas → (opsional) AI merapikan isinya → simpan jadi berkas sumber → ubah ke format mana pun.
 * Semua konversi dan kompresi jalan di perangkat; yang keluar dari perangkat hanya teks yang
 * memang diminta untuk diolah model (itu pun bisa dilewati sama sekali).
 */
import { useMemo, useRef, useState } from 'react';
import { useWorkspaceAttachments } from '@/components/WorkspaceAttachments';
import { filesFromDataTransfer } from '@/lib/attachments';
import {
  Archive,
  ArchiveRestore,
  ArrowRight,
  FileCog,
  FilePen,
  FolderOpen,
  Loader2,
  Paperclip,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { streamChat } from '@/lib/client';
import {
  detectKind,
  editedFile,
  EXT_KIND,
  forge,
  GRUP_LABEL,
  isTextish,
  packFiles,
  TARGETS,
  unpackFile,
  type ForgeKind,
  type ForgeResult,
  type Grup,
  type TargetDef,
} from '@/lib/file-forge';
import { download } from '@/lib/store';
import { useSettings } from '@/lib/hooks';
import { useStudioUndo } from '@/lib/studio-undo';

const KIND_LABEL: Record<ForgeKind, string> = {
  image: 'Gambar',
  markdown: 'Markdown',
  html: 'HTML',
  text: 'Teks',
  json: 'JSON',
  csv: 'CSV',
  srt: 'Subtitle SRT',
  vtt: 'Subtitle VTT',
  audio: 'Audio',
  pdf: 'PDF',
  word: 'Dokumen kata',
  rtf: 'RTF',
  sheet: 'Lembar kerja',
  slides: 'Presentasi',
  archive: 'Arsip',
  unknown: 'Belum dikenal',
};

/** Kategori tampil berurutan supaya daftar target tidak acak-acakan. */
const URUT_GRUP: Grup[] = ['dokumen', 'data', 'gambar', 'audio', 'teks', 'subtitle', 'arsip', 'kompres', 'sisip'];

/** Perintah siap pakai untuk panel AI. Isinya instruksi, bukan penjelasan. */
const AI_ASK: { id: string; label: string; instr: string }[] = [
  {
    id: 'id',
    label: 'Terjemahkan ke Indonesia',
    instr: 'Terjemahkan seluruh isi ke Bahasa Indonesia yang benar dan formal. Pertahankan jumlah baris, heading, daftar, dan struktur tabel.',
  },
  {
    id: 'en',
    label: 'Terjemahkan ke Inggris',
    instr: 'Translate the whole content into clear English. Keep every heading, list, table, and line structure exactly as in the source.',
  },
  {
    id: 'ringkas',
    label: 'Ringkas',
    instr: 'Ringkas isi dokumen menjadi catatan padat berbahasa Indonesia: judul bagian lalu butir-butir penting saja. Tahan minimal 60% informasi angka dan nama.',
  },
  {
    id: 'rapi',
    label: 'Rapikan bahasa & tanda baca',
    instr: 'Perbaiki ejaan, tanda baca, huruf besar-kecil, dan spasi tanpa mengubah makna maupun urutan isi.',
  },
  {
    id: 'csv',
    label: 'Jadikan tabel CSV',
    instr: 'Ubah seluruh data menjadi CSV RFC 4180 murni: baris pertama header, koma sebagai pemisah, nilai berisi koma diberi tanda kutip ganda. Tanpa kalimat penjelasan.',
  },
  {
    id: 'json',
    label: 'Jadikan JSON',
    instr: 'Ubah seluruh data menjadi satu array JSON berisi objek dengan kunci yang konsisten. Hanya JSON, tanpa pagar markdown dan tanpa komentar.',
  },
  {
    id: 'md',
    label: 'Jadikan Markdown terstruktur',
    instr: 'Susun ulang isi menjadi Markdown rapi: # untuk judul dokumen, ## untuk bagian, daftar pakai -, tabel pakai pipe bila ada datanya.',
  },
  {
    id: 'surat',
    label: 'Susun jadi surat dinas',
    instr: 'Susun ulang isi menjadi surat dinas Bahasa Indonesia (kop ringkas, nomor, perihal, alamat, badan, penutup, tempat-tanggal, tanda tangan) memakai Markdown. Jangan mengarang nama, NIP, atau nomor surat bila tidak ada di sumber.',
  },
  {
    id: 'kode',
    label: 'Perbaiki kode',
    instr: 'Perbaiki bug, nama variabel, dan format kode pada sumber berikut. Pertahankan bahasa pemrograman, perilaku, dan komentar penting. Balas hanya kode hasil perbaikan.',
  },
];

const AWAL_AI =
  'Kamu adalah mesin pengubah isi berkas. Keluaranmu akan ditulis apa adanya ke sebuah berkas, ' +
  'jadi balas HANYA dengan isi berkas hasil, tanpa pembuka, tanpa penjelasan, dan tanpa pagar markdown.';

/** Target untuk ubah massal: tiap tombol berlaku untuk semua berkas terpilih, yang gagal dilaporkan per berkas. */
const MASSAL: TargetDef[] = [
  { id: 'zip', label: 'ZIP', ext: 'zip', mime: 'application/zip', grup: 'kompres' },
  { id: 'gz', label: 'GZIP', ext: 'gz', mime: 'application/gzip', grup: 'kompres' },
  { id: 'docx', label: 'DOCX', ext: 'docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', grup: 'dokumen' },
  { id: 'pdf', label: 'PDF', ext: 'pdf', mime: 'application/pdf', grup: 'dokumen' },
  { id: 'txt', label: 'TXT', ext: 'txt', mime: 'text/plain', grup: 'teks' },
  { id: 'md', label: 'MD', ext: 'md', mime: 'text/markdown', grup: 'teks' },
  { id: 'json', label: 'JSON', ext: 'json', mime: 'application/json', grup: 'data' },
];

const MAX_AI = 24000;
const MB = 1024 * 1024;
const size = (n: number) => (n > MB ? `${(n / MB).toFixed(2)} MB` : `${Math.round(n / 1024)} KB`);
const isArchiveName = (n: string) => /\.(zip|tar|gz|tgz)$/i.test(n);
const tanpaExt = (n: string) => (n.includes('.') ? n.slice(0, n.lastIndexOf('.')) : n);

interface Picked {
  id: string;
  file: File;
  path: string;
  kind: ForgeKind;
  target: TargetDef;
}

interface SumberBerkas {
  file: File;
  path: string;
}

type Hasil = ForgeResult & { id: string };

const pathBerkas = (file: File) => file.webkitRelativePath || file.name;
const kunciBerkas = (file: File, path: string) => `${(path || pathBerkas(file)).replace(/\\/g, '/').toLowerCase()}\u0000${file.size}\u0000${file.lastModified}`;
const pathGantiNama = (path: string, nama: string) => {
  const bersih = (path || nama).replace(/\\/g, '/');
  const pemisah = bersih.lastIndexOf('/');
  return pemisah >= 0 ? `${bersih.slice(0, pemisah + 1)}${nama}` : nama;
};

const baru = (file: File, path = pathBerkas(file)): Picked => {
  const kind = detectKind(file);
  return {
    id: `${path}-${file.size}-${Math.random().toString(36).slice(2, 7)}`,
    file,
    path,
    kind,
    target: TARGETS[kind][0],
  };
};

const idHasil = (r: ForgeResult): Hasil => ({
  ...r,
  id: `${r.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
});

export default function FileForge() {
  const { settings } = useSettings();
  const { attachments } = useWorkspaceAttachments();
  const [items, setItems] = useState<Picked[]>([]);
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [out, setOut] = useState<Hasil[]>([]);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const [quality, setQuality] = useState(0.82);
  const [maxWidth, setMaxWidth] = useState(1600);
  const [edit, setEdit] = useState<{ id: string; name: string; isi: string; asli: number; dari: string } | null>(null);
  const [ai, setAi] = useState({ ask: AI_ASK[0].id, extra: '' });
  const [aiBusy, setAiBusy] = useState(false);
  const [aiOut, setAiOut] = useState('');
  const [aiNote, setAiNote] = useState('');
  const { pushUndo } = useStudioUndo();
  const inputRef = useRef<HTMLInputElement>(null);
  const folderRef = useRef<HTMLInputElement | null>(null);

  const kosongkanHasil = () => {
    const previous = out;
    setOut([]);
    pushUndo('Hasil konversi dikosongkan', () => setOut(previous));
  };

  const keluarkanItem = (it: Picked) => {
    const previousItems = items;
    const previousPicked = picked;
    const previousEdit = edit;
    setItems((prev) => prev.filter((x) => x.id !== it.id));
    setPicked((prev) => {
      const n = { ...prev };
      delete n[it.id];
      return n;
    });
    if (edit?.id === it.id) setEdit(null);
    pushUndo('Berkas dikeluarkan dari daftar', () => {
      setItems(previousItems);
      setPicked(previousPicked);
      setEdit(previousEdit);
    });
  };

  const terpilih = useMemo(() => items.filter((i) => picked[i.id]), [items, picked]);
  const adaGambar = items.some((i) => i.kind === 'image');

  const pushHasil = (r: ForgeResult[]) => {
    setOut((prev) => [...r.map(idHasil), ...prev].slice(0, 40));
  };

  const addSumber = (sumber: SumberBerkas[]) => {
    if (!sumber.length) return;
    const sisa = Math.max(0, 24 - items.length);
    const kandidat = sumber.slice(0, sisa);
    const terpakai = new Set(items.map((item) => kunciBerkas(item.file, item.path)));
    const masuk: Picked[] = [];
    let duplikat = 0;
    for (const item of kandidat) {
      const path = item.path || pathBerkas(item.file);
      const kunci = kunciBerkas(item.file, path);
      if (terpakai.has(kunci)) {
        duplikat++;
        continue;
      }
      terpakai.add(kunci);
      masuk.push(baru(item.file, path));
    }
    setItems([...items, ...masuk]);
    const dilewati = duplikat + sumber.length - kandidat.length;
    setMsg(`${masuk.length} berkas ditambahkan${dilewati ? `, ${dilewati} dilewati karena duplikat path+ukuran+waktu atau batas 24 berkas` : ''}.`);
  };

  const addFiles = (list: FileList | File[] | null) => {
    if (!list?.length) return;
    addSumber(Array.from(list, (file) => ({ file, path: pathBerkas(file) })));
  };

  const pakaiLampiranWorkspace = () => {
    if (!attachments.length) return;
    addSumber(attachments.map((item) => ({ file: item.file, path: item.path || pathBerkas(item.file) })));
  };

  const catatanBongkar = (nama: string, r: { hasil: ForgeResult[]; catatan: string; masalah: string[] }) =>
    `Bongkar ${nama}: ${r.catatan}${r.masalah.length ? ` · catatan: ${r.masalah.join('; ')}` : ''}`;

  const run = async (it: Picked, target: TargetDef) => {
    setBusy(it.id);
    setMsg('');
    try {
      if (target.id === 'extract') {
        const r = await unpackFile(it.file);
        pushHasil(r.hasil);
        setMsg(catatanBongkar(it.file.name, r));
        return;
      }
      const r = await forge(it.file, target, { quality, maxWidth });
      pushHasil([r]);
      setItems((prev) => prev.map((x) => (x.id === it.id ? { ...x, target } : x)));
      setMsg(`${it.file.name} → ${r.name} · ${r.note}`);
    } catch (e) {
      setMsg(`Gagal memproses ${it.file.name}: ${(e as Error).message}`);
    } finally {
      setBusy('');
    }
  };

  const runAll = async (target: TargetDef) => {
    const daftar = terpilih.length ? terpilih : items;
    if (!daftar.length) return;
    setBusy('massal');
    setMsg('');
    const gagal: string[] = [];
    let selesai = 0;
    for (const it of daftar) {
      try {
        const r = await forge(it.file, target, { quality, maxWidth });
        pushHasil([r]);
        selesai++;
      } catch (e) {
        gagal.push(`${it.file.name}: ${(e as Error).message.split(' — ')[0]}`);
      }
    }
    setBusy('');
    setMsg(
      `Ubah massal ke ${target.label}: ${selesai} berkas jadi${gagal.length ? `, ${gagal.length} gagal (${gagal.slice(0, 3).join('; ')})` : ''}.`,
    );
  };

  const packSelected = async () => {
    if (!terpilih.length) return;
    setBusy('zip');
    setMsg('');
    try {
      const nama = `pilihan-${new Date().toISOString().slice(0, 10)}.zip`;
      const r = await packFiles(terpilih.map((i) => i.file), nama);
      pushHasil([r]);
      setMsg(`${r.note} · masuk ${nama}`);
    } catch (e) {
      setMsg(`Zip gagal: ${(e as Error).message}`);
    } finally {
      setBusy('');
    }
  };

  const bongkarHasil = async (h: Hasil) => {
    setBusy(h.id);
    setMsg('');
    try {
      const r = await unpackFile(new File([h.blob], h.name, { type: h.blob.type }));
      pushHasil(r.hasil);
      setMsg(catatanBongkar(h.name, r));
    } catch (e) {
      setMsg(`Bongkar ${h.name} gagal: ${(e as Error).message}`);
    } finally {
      setBusy('');
    }
  };

  /** Hasil konversi dijadikan berkas sumber baru: rantai konversi tanpa unduh-ulang. */
  const jadikanSumber = (h: Hasil) => {
    const file = new File([h.blob], h.name, { type: h.blob.type || 'application/octet-stream' });
    const it = baru(file);
    setItems((prev) => [it, ...prev.filter((x) => kunciBerkas(x.file, x.path) !== kunciBerkas(file, it.path))]);
    setMsg(`${h.name} masuk daftar sumber sebagai ${KIND_LABEL[it.kind]} · ${size(file.size)}. Pilih target berikutnya di baris itu.`);
  };

  /** Isi yang bisa dikirim ke editor/AI: teks langsung, atau hasil ekstrak untuk berkas tertutup. */
  const isiSumber = async (it: Picked): Promise<{ teks: string; nama: string; dari: string }> => {
    if (isTextish(it.kind)) return { teks: await it.file.text(), nama: it.file.name, dari: 'isi teks berkas' };
    const t = TARGETS[it.kind].find((x) => x.id === 'pdftxt') || TARGETS[it.kind].find((x) => x.id === 'txt');
    if (!t) throw new Error('Berkas jenis ini tidak punya jalur ekstrak teks. Bongkar arsipnya lebih dulu, isinya yang bisa disunting.');
    const r = await forge(it.file, t, {});
    return { teks: await r.blob.text(), nama: `${tanpaExt(it.file.name)}.${t.ext}`, dari: `hasil ekstrak (${r.note})` };
  };

  const bukaEditor = async (it: Picked) => {
    setBusy(it.id);
    setMsg('');
    try {
      const s = await isiSumber(it);
      setEdit({ id: it.id, name: s.nama, isi: s.teks, asli: it.file.size, dari: s.dari });
      setAiOut('');
      setAiNote('');
    } catch (e) {
      setMsg(`${it.file.name}: ${(e as Error).message}`);
    } finally {
      setBusy('');
    }
  };

  const simpanSuntingan = () => {
    if (!edit) return;
    const it = items.find((x) => x.id === edit.id);
    if (!it) return setEdit(null);
    const ekst = (edit.name.split('.').pop() || '').toLowerCase();
    const kindBaru = EXT_KIND[ekst];
    if (kindBaru && !isTextish(kindBaru)) {
      const label = TARGETS[kindBaru].find((t) => t.ext === ekst)?.label;
      setMsg(
        `Nama .${ekst} adalah format terkompres — jangan disimpan dari editor. Simpan sebagai .txt atau .md, lalu ${
          label ? `pakai tombol ${label}` : 'pakai tombol ubah format'
        } di baris berkas ini.`,
      );
      return;
    }
    const file = editedFile(it.file, edit.isi, edit.name);
    const kind = detectKind(file);
    const path = pathGantiNama(it.path, file.name);
    setItems((prev) => prev.map((x) => (x.id === it.id ? { ...x, file, path, kind, target: TARGETS[kind][0] } : x)));
    setMsg(
      `${it.file.name} disunting: ${size(it.file.size)} → ${size(file.size)} · ${edit.isi.split('\n').length} baris. Tombol ubah format di baris ini memakai isi hasil suntingan.`,
    );
    setEdit(null);
  };

  const jalankanAI = async () => {
    if (!edit || aiBusy) return;
    const sumber = edit.isi;
    if (!sumber.trim()) {
      setAiNote('Isi berkas kosong — tidak ada yang bisa dikirim ke model.');
      return;
    }
    const pilihan = AI_ASK.find((a) => a.id === ai.ask);
    const instr = (ai.extra.trim() || (pilihan ? pilihan.instr : '')).trim();
    if (!instr) return;
    const potong = sumber.length > MAX_AI;
    const isi = potong ? sumber.slice(0, MAX_AI) : sumber;
    setAiBusy(true);
    setAiOut('');
    setAiNote('');
    let acc = '';
    let fail = '';
    try {
      await streamChat(
        {
          messages: [
            {
              role: 'user',
              content: `${AWAL_AI}\n\nPERINTAH:\n${instr}\n\nISI BERKAS${potong ? ` (dipotong ${MAX_AI} karakter pertama)` : ''}:\n${isi}`,
            },
          ],
          mode: 'agent',
          settings: { ...settings, maxTokens: Math.max(settings.maxTokens || 0, 3600) },
        },
        {
          onDelta: (c) => {
            acc += c;
            setAiOut(acc);
          },
          onError: (message) => {
            fail = message;
          },
          onDone: () => {},
        },
        AbortSignal.timeout(180000),
      );
      if (fail) throw new Error(fail);
      const bersih = acc.replace(/^```[a-z]*\s*/i, '').replace(/```\s*$/, '').trim();
      setAiOut(bersih);
      setAiNote(
        bersih.length
          ? `${bersih.length} karakter hasil model dari ${isi.length} karakter isi berkas${potong ? ' (input dipotong)' : ''}. Periksa, lalu pakai.`
          : 'Model membalas kosong — coba instruksi lain atau ganti model di Pengaturan.',
      );
    } catch (e) {
      setAiOut('');
      setAiNote(`AI gagal: ${(e as Error).message}`);
    } finally {
      setAiBusy(false);
    }
  };

  const pakaiHasilAI = () => {
    if (!edit || !aiOut.trim()) return;
    // Preset pembentuk tabel/data ikut mengganti ekstensi supaya format tujuannya benar.
    const saran = ai.extra.trim() ? '' : ({ csv: 'csv', json: 'json', md: 'md' } as Record<string, string>)[ai.ask] || '';
    setEdit({ ...edit, isi: aiOut, name: saran ? `${tanpaExt(edit.name)}.${saran}` : edit.name });
    setAiOut('');
    setAiNote('');
    setMsg('Hasil AI dipakai sebagai isi berkas. Simpan suntingan, lalu pilih format tujuan di baris berkas itu.');
  };

  const downloadAll = () => {
    out.forEach((o, i) => setTimeout(() => download(o.name, o.blob, o.blob.type), i * 400));
  };

  const chip = (it: Picked, t: TargetDef) => (
    <button
      key={t.id}
      disabled={Boolean(busy)}
      onClick={() => run(it, t)}
      title={t.label}
      className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] transition disabled:opacity-40 ${
        it.target.id === t.id && it.target.grup === t.grup
          ? 'bg-amber-500/20 text-amber-200 ring-1 ring-amber-500/40'
          : 'bg-white/5 text-zinc-400 hover:bg-white/10 hover:text-slate-200'
      }`}
    >
      {busy === it.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <ArrowRight className="h-3 w-3" />}
      {t.label}
    </button>
  );

  return (
    <div className="rounded-2xl border border-white/5 bg-[#0B0E17] p-4">
      <div className="flex flex-wrap items-center gap-2">
        <FileCog className="h-4 w-4 text-amber-400" />
        <h3 className="text-sm font-semibold text-slate-100">File Forge · ubah &amp; kompres berkas apa pun</h3>
        <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] text-zinc-500">kompres-bongkar-ubah murni di perangkat</span>
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <button onClick={() => folderRef.current?.click()} className="btn btn-ghost flex items-center gap-1.5 !py-1.5 text-xs">
            <FolderOpen className="h-3.5 w-3.5" /> Pilih folder
          </button>
          <button
            onClick={pakaiLampiranWorkspace}
            disabled={!attachments.length}
            className="btn btn-ghost flex items-center gap-1.5 !py-1.5 text-xs disabled:opacity-40"
            title={attachments.length ? `${attachments.length} lampiran tersedia di panel Lampiran Studio` : 'Belum ada lampiran di panel Lampiran Studio'}
          >
            <Paperclip className="h-3.5 w-3.5" /> Pakai lampiran workspace
          </button>
          <button onClick={() => inputRef.current?.click()} className="btn btn-ghost flex items-center gap-1.5 !py-1.5 text-xs">
            <Upload className="h-3.5 w-3.5" /> Pilih berkas
          </button>
        </div>
        <input
          ref={inputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => {
            addFiles(e.target.files);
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
          className="hidden"
          aria-label="Pilih folder berkas untuk File Forge"
          onChange={(e) => {
            addFiles(e.target.files);
            e.target.value = '';
          }}
        />
      </div>
      <p className="mt-1 text-[11px] leading-relaxed text-zinc-500">
        <strong className="text-zinc-400">Ubah format:</strong> Word/ODT/RTF ⇄ Teks/Markdown/PDF · Excel/ODS ⇄ CSV/JSON/XLSX ·
        PPTX/ODP ⇄ Teks/PPTX · Gambar PNG/JPEG/WebP + PDF foto · Audio → WAV · PDF → teks (termasuk font subset hasil
        cetakan browser) · JSON ⇄ CSV · SRT ⇄ VTT. <strong className="text-zinc-400">Kompres:</strong> ZIP/GZIP untuk semua
        tipe, ZIP massal untuk banyak berkas. <strong className="text-zinc-400">Bongkar:</strong> .zip .tar .tar.gz .gz
        dengan pemeriksaan CRC. <strong className="text-zinc-400">AI (opsional):</strong> rapikan, terjemahkan, ringkas,
        atau jadikan CSV/JSON — hanya isi teks yang dikirim ke model, sisanya tetap di perangkat.
      </p>

      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void filesFromDataTransfer(e.dataTransfer)
            .then((files) => addFiles(files))
            .catch((err) => setMsg(`Folder gagal dibaca: ${err instanceof Error ? err.message : String(err)}`));
        }}
        className="mt-3 rounded-xl border border-dashed border-white/10 px-3 py-4 text-center text-[12px] text-zinc-500"
      >
        Letakkan berkas atau folder di sini, atau pakai tombol <strong>Pilih berkas</strong> / <strong>Pilih folder</strong>.
      </div>

      {items.length > 0 && (
        <div className="mt-3 space-y-2 rounded-xl bg-white/5 px-3 py-2">
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-[11px] text-zinc-400">
              <input
                type="checkbox"
                checked={terpilih.length === items.length && items.length > 0}
                onChange={(e) => {
                  const next: Record<string, boolean> = {};
                  if (e.target.checked) items.forEach((i) => (next[i.id] = true));
                  setPicked(next);
                }}
              />
              pilih semua
            </label>
            <span className="text-[11px] text-zinc-500">{terpilih.length} dari {items.length} berkas terpilih</span>
            <button onClick={packSelected} disabled={busy === 'zip' || !terpilih.length} className="btn btn-primary flex items-center gap-1.5 !py-1.5 text-[11px] disabled:opacity-40">
              {busy === 'zip' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Archive className="h-3.5 w-3.5" />}
              Jadikan ZIP (deflate)
            </button>
            {adaGambar && (
              <>
                <label className="ml-auto flex items-center gap-1.5 text-[11px] text-zinc-400">
                  Kualitas {Math.round(quality * 100)}%
                  <input type="range" min={0.4} max={0.95} step={0.01} value={quality} onChange={(e) => setQuality(Number(e.target.value))} className="w-24 accent-amber-400" />
                </label>
                <label className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                  Lebar maks
                  <input
                    type="number"
                    min={160}
                    max={4096}
                    step={40}
                    value={maxWidth}
                    onChange={(e) => setMaxWidth(Math.max(160, Math.min(4096, Number(e.target.value) || 1600)))}
                    className="input w-20 !py-1 text-[11px]"
                  />
                  px
                </label>
              </>
            )}
          </div>
          {terpilih.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5 border-t border-white/5 pt-2">
              <span className="text-[10px] uppercase tracking-wider text-zinc-600">Ubah massal {terpilih.length} berkas</span>
              {MASSAL.map((t) => (
                <button
                  key={t.id}
                  disabled={Boolean(busy)}
                  onClick={() => runAll(t)}
                  className="flex items-center gap-1 rounded-full bg-indigo-500/15 px-2.5 py-1 text-[11px] text-indigo-200 ring-1 ring-indigo-500/30 transition hover:bg-indigo-500/25 disabled:opacity-40"
                >
                  {busy === 'massal' ? <Loader2 className="h-3 w-3 animate-spin" /> : <ArrowRight className="h-3 w-3" />}
                  Semua → {t.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {items.length > 0 && (
        <ul className="mt-3 space-y-2">
          {items.map((it) => {
            const grupOlehTarget: Partial<Record<Grup, TargetDef[]>> = {};
            TARGETS[it.kind].forEach((t) => {
              (grupOlehTarget[t.grup] = grupOlehTarget[t.grup] || []).push(t);
            });
            const grup = URUT_GRUP.filter((g) => (grupOlehTarget[g] || []).length);
            return (
              <li key={it.id} className="rounded-xl border border-white/5 bg-[#0F141E] px-3 py-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="checkbox"
                    checked={Boolean(picked[it.id])}
                    onChange={(e) => setPicked((prev) => ({ ...prev, [it.id]: e.target.checked }))}
                  />
                  <span className="max-w-[260px] truncate text-sm text-slate-100" title={it.path}>{it.path}</span>
                  <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] uppercase text-zinc-500">{KIND_LABEL[it.kind]}</span>
                  <span className="text-[11px] text-zinc-600">{size(it.file.size)}</span>
                  <button
                    disabled={Boolean(busy)}
                    onClick={() => bukaEditor(it)}
                    className="ml-auto flex items-center gap-1 rounded-full bg-sky-500/15 px-2.5 py-1 text-[11px] text-sky-200 ring-1 ring-sky-500/30 transition hover:bg-sky-500/25 disabled:opacity-40"
                    title={isTextish(it.kind) ? 'Sunting isi berkas ini' : 'Ekstrak teks dulu, lalu sunting hasilnya'}
                  >
                    {busy === it.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <FilePen className="h-3 w-3" />} Ubah isi + AI
                  </button>
                  <button
                    onClick={() => keluarkanItem(it)}
                    className="rounded-lg p-1 text-zinc-500 hover:bg-red-500/20 hover:text-red-300"
                    title="Keluarkan dari daftar"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="mt-2 space-y-1.5">
                  {grup.map((g) => (
                    <div key={g} className="flex items-start gap-2">
                      <span className="w-[92px] shrink-0 pt-1 text-right text-[10px] uppercase leading-tight tracking-wider text-zinc-600">
                        {GRUP_LABEL[g]}
                      </span>
                      <div className="flex flex-wrap gap-1.5">{(grupOlehTarget[g] || []).map((t) => chip(it, t))}</div>
                    </div>
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {edit && (
        <div className="mt-3 rounded-xl border border-sky-500/30 bg-[#0B1420] p-3">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-sky-300">Sunting isi berkas</h4>
            <span className="text-[10px] text-zinc-500">{edit.dari}</span>
            <input
              value={edit.name}
              onChange={(e) => setEdit({ ...edit, name: e.target.value })}
              className="input ml-auto !py-1 text-[11px]"
              style={{ width: 240 }}
              placeholder="Nama berkas"
            />
            <span className="text-[11px] text-zinc-500">{size(new Blob([edit.isi]).size)} dari {size(edit.asli)}</span>
          </div>
          <textarea
            value={edit.isi}
            onChange={(e) => setEdit({ ...edit, isi: e.target.value })}
            rows={10}
            spellCheck={false}
            className="input mt-2 w-full resize-y font-mono text-[11.5px] leading-relaxed"
          />

          <div className="mt-3 rounded-lg border border-violet-500/25 bg-violet-500/5 p-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 text-violet-300" />
              <h5 className="text-[11px] font-semibold uppercase tracking-wider text-violet-300">AI ubah isi berkas (opsional)</h5>
              <select
                value={ai.ask}
                onChange={(e) => setAi({ ...ai, ask: e.target.value })}
                className="input !py-1 text-[11px]"
                style={{ width: 240 }}
              >
                {AI_ASK.map((a) => (
                  <option key={a.id} value={a.id}>{a.label}</option>
                ))}
              </select>
              <button onClick={jalankanAI} disabled={aiBusy || Boolean(busy)} className="btn btn-primary flex items-center gap-1.5 !py-1.5 text-[11px] disabled:opacity-40">
                {aiBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                {aiBusy ? 'Memproses…' : 'Jalankan pada isi di atas'}
              </button>
            </div>
            <input
              value={ai.extra}
              onChange={(e) => setAi({ ...ai, extra: e.target.value })}
              placeholder="atau instruksi sendiri, contoh: ubah nama kabupaten jadi huruf kapital, hapus baris kosong"
              className="input mt-2 w-full !py-1.5 text-[11px]"
            />
            {aiNote && <p className="mt-2 text-[11px] text-violet-200/90">{aiNote}</p>}
            {aiOut && (
              <>
                <textarea
                  value={aiOut}
                  readOnly
                  rows={8}
                  spellCheck={false}
                  className="input mt-2 w-full resize-y bg-[#0d1117] font-mono text-[11.5px] leading-relaxed text-violet-100"
                />
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <button onClick={pakaiHasilAI} disabled={aiBusy} className="btn btn-primary !py-1.5 text-[11px] disabled:opacity-40">Pakai hasil ini</button>
                  <button onClick={() => { setAiOut(''); setAiNote(''); }} className="btn btn-ghost !py-1.5 text-[11px]">Buang</button>
                  <button
                    onClick={() => download(`${tanpaExt(edit.name)}-ai.md`, new Blob([aiOut], { type: 'text/markdown' }), 'text/markdown')}
                    className="btn btn-ghost !py-1.5 text-[11px]"
                  >
                    Unduh hasil AI
                  </button>
                  <span className="text-[11px] text-zinc-500">Hasil belum mengubah berkas — pilih Pakai lalu Simpan suntingan.</span>
                </div>
              </>
            )}
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button onClick={simpanSuntingan} className="btn btn-primary !py-1.5 text-[11px]">Simpan suntingan</button>
            <button onClick={() => setEdit(null)} className="btn btn-ghost !py-1.5 text-[11px]">Tutup</button>
            <p className="text-[11px] text-zinc-500">
              Simpan mengganti berkas di daftar atas nama baru; tombol ubah format di baris itu langsung memakai isi hasil suntingan.
            </p>
          </div>
        </div>
      )}

      {msg && <p className="mt-2 text-[11px] text-cyan-300/90">{msg}</p>}

      {out.length > 0 && (
        <div className="mt-4">
          <div className="flex items-center gap-2">
            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Hasil ({out.length})</h4>
            <button onClick={downloadAll} className="btn btn-primary !py-1 text-[11px]">Unduh semua</button>
            <button onClick={kosongkanHasil} className="btn btn-ghost !py-1 text-[11px]">Kosongkan hasil</button>
          </div>
          <ul className="mt-2 space-y-1.5">
            {out.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-white/5 bg-[#0F141E] px-3 py-2">
                <span className="min-w-0 max-w-[280px] flex-1 truncate text-sm text-slate-100">{o.name}</span>
                <span className="hidden text-[11px] text-zinc-500 lg:inline">{o.note}</span>
                <span className="text-[11px] text-zinc-600">{size(o.blob.size)}</span>
                {isArchiveName(o.name) && (
                  <button onClick={() => bongkarHasil(o)} disabled={Boolean(busy)} className="btn btn-ghost flex !py-1 items-center gap-1 text-[11px] disabled:opacity-40">
                    {busy === o.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <ArchiveRestore className="h-3 w-3" />} Bongkar
                  </button>
                )}
                <button onClick={() => jadikanSumber(o)} disabled={Boolean(busy)} className="btn btn-ghost !py-1 text-[11px]" title="Jadikan berkas sumber supaya bisa dikonversi lagi">
                  Lanjutkan
                </button>
                <button onClick={() => download(o.name, o.blob, o.blob.type)} className="btn btn-ghost !py-1 text-[11px]">Unduh</button>
                <p className="w-full text-[10px] text-zinc-600 lg:hidden">{o.note}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
