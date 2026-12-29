'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Download,
  Eye,
  Loader2,
  NotebookPen,
  Pencil,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import Markdown from './Markdown';
import { forge, TARGETS } from '@/lib/file-forge';
import { downloadReport } from '@/lib/file-io';
import { loadNotes, saveNotes, type Note } from '@/lib/note-studio';
import { studioContextRaw } from '@/lib/side-chat';
import { useStudioContext } from '@/lib/studio-context';
import { usePromptSeed } from '@/lib/hooks';
import AttachmentUseButton from '@/components/AttachmentUseButton';
import { useWorkspaceAttachments, WorkspaceAttachmentDock } from '@/components/WorkspaceAttachments';
import StudioFileBar from '@/components/StudioFileBar';
import { useStudioUndo } from '@/lib/studio-undo';
import type { PromptSeed } from '@/lib/types';

const CONTOH = `# Catatan Rapat Warga

**Tanggal:** tulis tanggal di sini
**Peserta:** tulis nama yang hadir

## Yang dibahas
- [ ] Poin pertama
- [ ] Poin kedua

## Keputusan
1. Tulis keputusan yang disepakati.
2. Tulis siapa yang mengerjakan dan kapan batasnya.

## Tindak lanjut
- [ ] Bagikan hasil rapat ke grup warga
`;

const judulDari = (content: string, fallback: string): string => {
  const baris = content.split('\n').map((line) => line.replace(/^#+\s*/, '').trim()).find(Boolean);
  return (baris || fallback).slice(0, 70);
};

export default function NoteStudio({
  seed,
  onSeedApplied,
}: {
  seed?: PromptSeed | null;
  onSeedApplied?: () => void;
}) {
  const buatBaru = (content = CONTOH): Note => ({
    id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: judulDari(content, 'Catatan baru'),
    content,
    updatedAt: Date.now(),
  });
  const [notes, setNotes] = useState<Note[]>(() => {
    const list = loadNotes();
    if (list.length) return list;
    const first = buatBaru(CONTOH);
    saveNotes([first]);
    return [first];
  });
  const [activeId, setActiveId] = useState(() => notes[0]?.id ?? '');
  const [mode, setMode] = useState<'tulis' | 'pratinjau'>('tulis');
  const [copied, setCopied] = useState(false);
  const [note, setNote] = useState('');
  const [saved, setSaved] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [downloadMsg, setDownloadMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const { attachments } = useWorkspaceAttachments();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const notesRef = useRef(notes);
  const { pushUndo } = useStudioUndo();

  const aktif = useMemo(() => notes.find((n) => n.id === activeId) ?? notes[0], [notes, activeId]);
  // Side chat membaca catatan yang sedang diedit, bukan simpanan 400 ms yang mungkin tertinggal.
  useStudioContext('notes', () => studioContextRaw('notes', { note: aktif ? { title: aktif.title, content: aktif.content } : undefined }));

  // Perubahan yang belum sempat melewati debounce tetap ditulis saat pindah tab atau menutup studio.
  useEffect(() => {
    notesRef.current = notes;
  }, [notes]);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
    saveNotes(notesRef.current);
  }, []);

  const ubah = (patch: Partial<Pick<Note, 'title' | 'content'>>) => {
    if (!aktif) return;
    const next = notes.map((n) =>
      n.id === aktif.id ? { ...n, ...patch, title: patch.title ?? judulDari(patch.content ?? n.content, n.title), updatedAt: Date.now() } : n,
    );
    setNotes(next);
    setSaved('saving');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      saveNotes(next);
      setSaved('saved');
    }, 400);
  };

  const pulihkanCatatan = (sebelum: { id: string; title: string; content: string }) => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    const next = notesRef.current.map((n) =>
      n.id === sebelum.id ? { ...n, title: sebelum.title, content: sebelum.content, updatedAt: Date.now() } : n,
    );
    notesRef.current = next;
    setNotes(next);
    saveNotes(next);
    setSaved('saved');
  };

  usePromptSeed(
    seed,
    (t) => {
      if (!aktif) return;
      setMode('tulis');
      ubah({ content: `${aktif.content}\n\n---\nPermintaan dari dasbor: ${t}\n` });
    },
    onSeedApplied,
  );

  const tambah = () => {
    const baru = buatBaru('# Catatan baru\n\nTulis di sini…\n');
    const next = [baru, ...notes];
    setNotes(next);
    setActiveId(baru.id);
    setMode('tulis');
    saveNotes(next);
    setNote('Catatan baru dibuat. Judulnya mengikuti baris pertama.');
  };

  const hapus = (id: string) => {
    const sebelum = notes;
    const aktifSebelum = aktif?.id ?? id;
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    const sisa = notes.filter((n) => n.id !== id);
    const next = sisa.length ? sisa : [buatBaru(CONTOH)];
    notesRef.current = next;
    setNotes(next);
    setActiveId(next[0].id);
    saveNotes(next);
    setSaved('saved');
    setNote('Catatan dihapus. Satu catatan selalu disisakan agar tidak kosong.');
    pushUndo('Catatan dihapus', () => {
      notesRef.current = sebelum;
      setNotes(sebelum);
      setActiveId(aktifSebelum);
      saveNotes(sebelum);
      setSaved('saved');
    });
  };

  const pakaiLampiran = () => {
    const teks = attachments
      .filter((item) => typeof item.text === 'string' && item.text.trim())
      .map((item) => `\n\n---\nSumber: ${item.path || item.file.name}\n\n${item.text}`)
      .join('');
    if (!teks || !aktif) return setNote('Belum ada lampiran teks. Tekan tombol Lampiran di atas untuk menambah berkas.');
    const sebelum = { id: aktif.id, title: aktif.title, content: aktif.content };
    ubah({ content: `${aktif.content}${teks}` });
    setNote('Isi lampiran ditambahkan ke catatan ini.');
    pushUndo('Lampiran ditambahkan ke catatan', () => pulihkanCatatan(sebelum));
  };

  const salin = () => {
    if (!aktif) return;
    navigator.clipboard
      ?.writeText(aktif.content)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1400);
      })
      .catch(() => setNote('Browser menolak akses papan klip — blok teks lalu salin manual.'));
  };

  const unduh = async (jenis: 'md' | 'txt' | 'html' | 'docx' | 'pdf') => {
    if (!aktif) return;
    const aman = (aktif.title || 'catatan').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'catatan';
    setDownloadMsg(null);
    try {
      if (jenis === 'md') return downloadReport(`${aman}.md`, aktif.content, 'text/markdown;charset=utf-8', setDownloadMsg, 'Catatan berhasil diunduh.');
      if (jenis === 'txt') return downloadReport(`${aman}.txt`, aktif.content.replace(/[#>*`_\-]/g, ''), 'text/plain;charset=utf-8', setDownloadMsg, 'Catatan berhasil diunduh.');
      const target = TARGETS.markdown.find((t) => t.id === jenis);
      if (!target) throw new Error('Format itu belum tersedia.');
      const hasil = await forge(new File([aktif.content], `${aman}.md`, { type: 'text/markdown' }), target);
      const bytes = new Uint8Array(await hasil.blob.arrayBuffer());
      downloadReport(hasil.name, bytes, hasil.blob.type || 'application/octet-stream', setDownloadMsg, 'Catatan berhasil diunduh.');
    } catch (e) {
      setDownloadMsg({ kind: 'err', text: `Gagal menyiapkan berkas: ${(e as Error).message}` });
    }
  };

  return (
    <section className="flex h-full min-h-0 flex-col overflow-y-auto bg-[#090B10] p-5">
      <WorkspaceAttachmentDock inline title="Lampiran Studio Catatan" />
      <header className="mb-4">
        <h2 className="flex items-center gap-2 text-xl font-bold text-white">
          <NotebookPen className="h-5 w-5 text-amber-300" /> Studio Catatan
        </h2>
        <p className="mt-1 max-w-3xl text-sm text-zinc-400">
          Catatan dan notulen rapat yang tersimpan otomatis di perangkat. Tulis dengan Markdown sederhana, lihat pratinjaunya, lalu ekspor
          jadi Markdown, TXT, HTML, Word, atau PDF.
        </p>
      </header>

      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
        <aside className="glass flex min-h-[200px] flex-col rounded-2xl p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold text-white">Daftar catatan ({notes.length})</span>
            <button onClick={tambah} className="btn btn-primary !px-2 !py-1 text-[10px]">
              <Plus className="h-3 w-3" /> Baru
            </button>
          </div>
          <div className="min-h-0 flex-1 space-y-1 overflow-y-auto">
            {notes.map((n) => (
              <div
                key={n.id}
                className={`group flex items-center gap-1 rounded-xl px-2 py-1.5 text-xs ${n.id === aktif?.id ? 'bg-white/10 text-white' : 'text-zinc-400 hover:bg-white/5'}`}
              >
                <button onClick={() => { setActiveId(n.id); setNote(''); }} className="min-w-0 flex-1 text-left">
                  <span className="block truncate">{n.title}</span>
                  <span className="block text-[10px] text-zinc-600">{new Date(n.updatedAt).toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' })}</span>
                </button>
                <button onClick={() => hapus(n.id)} title="Hapus catatan ini" className="rounded p-1 text-zinc-600 opacity-0 transition hover:bg-white/10 hover:text-rose-300 group-hover:opacity-100">
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <AttachmentUseButton onlyText onUse={() => pakaiLampiran()} />
            <span className="text-[10px] text-zinc-600">{attachments.length} lampiran tersedia</span>
          </div>
        </aside>

        <div className="glass flex min-h-[300px] flex-col rounded-2xl p-3">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <input
              value={aktif?.title ?? ''}
              onChange={(e) => ubah({ title: e.target.value })}
              placeholder="Judul catatan…"
              className="input min-w-[180px] flex-1 !py-1.5 text-sm font-semibold"
              aria-label="Judul catatan"
            />
            <div className="flex overflow-hidden rounded-lg border border-white/10 text-[11px]">
              <button onClick={() => setMode('tulis')} className={`flex items-center gap-1 px-2.5 py-1.5 ${mode === 'tulis' ? 'bg-white/15 text-white' : 'text-zinc-400 hover:bg-white/5'}`}>
                <Pencil className="h-3 w-3" /> Tulis
              </button>
              <button onClick={() => setMode('pratinjau')} className={`flex items-center gap-1 px-2.5 py-1.5 ${mode === 'pratinjau' ? 'bg-white/15 text-white' : 'text-zinc-400 hover:bg-white/5'}`}>
                <Eye className="h-3 w-3" /> Pratinjau
              </button>
            </div>
            <button onClick={salin} className="btn btn-ghost !px-2 !py-1 text-[11px]" title="Salin isi catatan">
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Save className="h-3.5 w-3.5" />} Salin
            </button>
            <span className="flex items-center gap-1 text-[10px] text-zinc-500">
              {saved === 'saving' ? <><Loader2 className="h-3 w-3 animate-spin" /> Menyimpan…</> : saved === 'saved' ? <><Check className="h-3 w-3 text-emerald-400" /> Tersimpan</> : 'Simpan otomatis'}
            </span>
          </div>

          {mode === 'tulis' ? (
            <textarea
              value={aktif?.content ?? ''}
              onChange={(e) => ubah({ content: e.target.value })}
              placeholder="Tulis catatan atau notulen di sini…"
              className="input min-h-[280px] flex-1 resize-none font-mono text-[13px] leading-6"
              aria-label="Isi catatan"
            />
          ) : (
            <div className="md min-h-[280px] flex-1 overflow-y-auto rounded-xl border border-white/5 bg-black/25 p-4 text-sm leading-relaxed">
              <Markdown text={aktif?.content ?? ''} />
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] uppercase tracking-wider text-zinc-500">Unduh</span>
            {([
              ['md', 'Markdown'],
              ['txt', 'TXT'],
              ['html', 'HTML'],
              ['docx', 'Word'],
              ['pdf', 'PDF'],
            ] as const).map(([id, label]) => (
              <button key={id} onClick={() => void unduh(id)} disabled={!aktif?.content.trim()} className="btn btn-ghost !px-2 !py-1 text-[10px] disabled:opacity-40">
                <Download className="h-3 w-3" /> {label}
              </button>
            ))}
            <span className="ml-auto text-[10px] text-zinc-600">{(aktif?.content ?? '').length.toLocaleString('id-ID')} karakter</span>
          </div>
        </div>
      </div>

      {note && <p className="mt-3 text-xs text-teal-200">{note}</p>}
      {downloadMsg && (
        <p className={`mt-2 text-[11px] ${downloadMsg.kind === 'ok' ? 'text-emerald-300' : 'text-rose-300'}`}>{downloadMsg.text}</p>
      )}
      <StudioFileBar
        studio="notes"
        title={aktif?.title || 'Studio Catatan'}
        brief={aktif?.title}
        inputs={{ title: aktif?.title ?? '' }}
        result={aktif?.content ?? ''}
        onLoad={(data) => {
          if (!aktif) return;
          const title = data.inputs?.title || data.brief || judulDari(data.result, 'Catatan dari berkas');
          const next = notes.map((n) =>
            n.id === aktif.id ? { ...n, title, content: data.result, updatedAt: Date.now() } : n,
          );
          setNotes(next);
          saveNotes(next);
          setMode('tulis');
          setDownloadMsg(null);
        }}
      />
      <p className="mt-2 text-[10.5px] leading-relaxed text-zinc-600">
        Catatan disimpan di perangkat ini untuk profil aktif. Gunakan Markdown sederhana: # judul, ## subjudul, - daftar, - [ ] centang, **tebal**.
      </p>
    </section>
  );
}
