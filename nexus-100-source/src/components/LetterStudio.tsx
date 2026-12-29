'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileText, Image as ImageIcon, Mail, Paperclip, Save, Sparkles } from 'lucide-react';
import { WorkspaceAttachmentDock, useWorkspaceAiAttachments } from '@/components/WorkspaceAttachments';
import StudioFileBar from '@/components/StudioFileBar';
import { usePromptSeed } from '@/lib/hooks';
import { useStudioUndo } from '@/lib/studio-undo';
import { postJson } from '@/lib/client';
import { studioContextRaw } from '@/lib/side-chat';
import { useStudioContext } from '@/lib/studio-context';
import { exportDocx, exportHtml, exportPdf, buildDocxBytes, buildPdfBytes, exportZip } from '@/lib/studio-export';
import { listLetterVersions, removeLetterVersion, restoreLetterVersionSafely, type LetterVersion } from '@/lib/letter-studio';
import {
  LETTER_TEMPLATES, applyLetterTone, cleanLetter, defaultLetter, letterTemplate, letterToDocxText, letterToHtml,
  loadLetter, saveLetter, type LetterDraft, type LetterKopGaris, type LetterTemplateId, type LetterTone,
} from '@/lib/letter-studio';
import type { PromptSeed, Settings } from '@/lib/types';

const safeName = (value: string) => (value || 'surat').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').replace(/[. ]+$/g, '').slice(0, 80) || 'surat';
const GAMBAR_MAKS = 60_000;

/** Baca gambar (PNG/JPG/WebP/GIF), perkecil, lalu ubah ke PNG atau JPEG agar bisa diekspor. */
async function gambarKeDataUrl(file: File, label: string, maxDim = 256): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error(`${label} tidak bisa dibaca.`));
    reader.readAsDataURL(file);
  });
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error(`Berkas gambar ${label.toLowerCase()} tidak valid.`));
    el.src = dataUrl;
  });
  const skala = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
  const w = Math.max(1, Math.round((img.width || 1) * skala));
  const h = Math.max(1, Math.round((img.height || 1) * skala));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Kanvas tidak tersedia untuk mengolah gambar.');
  ctx.drawImage(img, 0, 0, w, h);
  let hasil = canvas.toDataURL('image/png');
  if (hasil.length > GAMBAR_MAKS) {
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    hasil = canvas.toDataURL('image/jpeg', 0.85);
  }
  if (!/^data:image\/(?:png|jpeg);base64,/.test(hasil)) {
    throw new Error(`${label} tidak dapat diubah ke PNG/JPEG.`);
  }
  if (hasil.length > GAMBAR_MAKS) throw new Error(`${label} terlalu besar setelah diperkecil. Pakai gambar yang lebih sederhana.`);
  return hasil;
}

export default function LetterStudio({ profileId, settings, onQuota, seed, onSeedApplied }: {
  profileId: string;
  settings: Settings;
  onQuota: (ms: number) => void;
  seed?: PromptSeed | null;
  onSeedApplied?: () => void;
}) {
  const [draft, setDraft] = useState<LetterDraft>(() => defaultLetter());
  const [ready, setReady] = useState(false);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { attachments, errors } = useWorkspaceAiAttachments();
  const [note, setNote] = useState('');
  const [downloadMsg, setDownloadMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [logoErr, setLogoErr] = useState('');
  const [sigErr, setSigErr] = useState('');
  const [versions, setVersions] = useState<LetterVersion[]>([]);
  const [pendingRestore, setPendingRestore] = useState<LetterVersion | null>(null);
  const logoRef = useRef<HTMLInputElement>(null);
  const sigRef = useRef<HTMLInputElement>(null);
  const { pushUndo } = useStudioUndo();
  // Side chat membaca draf yang sedang diedit, bukan simpanan 500 ms yang mungkin tertinggal.
  useStudioContext('surat', () => studioContextRaw('surat', { draft }));

  useEffect(() => {
    setReady(false);
    const stored = loadLetter();
    if (stored) setDraft(stored);
    else setDraft(defaultLetter());
    setVersions(listLetterVersions());
    setReady(true);
  }, [profileId]);

  usePromptSeed(seed, (text) => setDraft((old) => ({ ...old, isi: text, updatedAt: Date.now() })), onSeedApplied);

  useEffect(() => {
    if (!ready) return;
    setSaved(false);
    const timer = setTimeout(() => {
      try {
        saveLetter(draft);
        setVersions(listLetterVersions());
        setSaved(true);
      } catch {
        setError('Surat tidak dapat disimpan di perangkat ini.');
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [draft, ready]);

  const preview = useMemo(() => letterToHtml(draft), [draft]);
  const template = useMemo(() => letterTemplate(draft.template), [draft.template]);
  const teksPreview = (isi: string) => isi.replace(/[\u200B\u200C\u200D\uFEFF]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 220) + (isi.length > 220 ? ' …' : '');
  const textAttachments = attachments.filter((item) => item.text?.trim());

  const letterInputs: Record<string, string> = {
    template: draft.template, tone: draft.tone, namaInstansi: draft.namaInstansi, alamatInstansi: draft.alamatInstansi,
    kontakInstansi: draft.kontakInstansi, kopAktif: draft.kopAktif ? '1' : '0', kopGaris: draft.kopGaris, kopLogo: draft.kopLogo, ttdLogo: draft.ttdLogo,
    nomor: draft.nomor, lampiran: draft.lampiran, perihal: draft.perihal, tanggal: draft.tanggal,
    penerima: draft.penerima, jabatanPenerima: draft.jabatanPenerima, alamatPenerima: draft.alamatPenerima,
    pembuka: draft.pembuka, isi: draft.isi, penutup: draft.penutup,
    namaPengirim: draft.namaPengirim, jabatanPengirim: draft.jabatanPengirim,
  };

  const patch = (value: Partial<LetterDraft>) => setDraft((old) => ({ ...old, ...value, updatedAt: Date.now() }));
  const pilihTemplate = (id: LetterTemplateId) => {
    const next = defaultLetter(id);
    setDraft((old) => ({ ...next, namaInstansi: old.namaInstansi, alamatInstansi: old.alamatInstansi, kontakInstansi: old.kontakInstansi, kopAktif: old.kopAktif, kopGaris: old.kopGaris, kopLogo: old.kopLogo, ttdLogo: old.ttdLogo, penerima: old.penerima, namaPengirim: old.namaPengirim }));
  };
  const pilihNada = (tone: LetterTone) => setDraft((old) => applyLetterTone(old, tone));
  const unggahLogo = async (file: File | undefined) => {
    if (!file) return;
    setLogoErr('');
    if (!/^image\/(png|jpe?g|webp|gif)$/i.test(file.type)) { setLogoErr('Logo harus berupa gambar PNG, JPG, WebP, atau GIF.'); return; }
    if (file.size > 1_500_000) { setLogoErr('Ukuran berkas logo maksimal 1,5 MB.'); return; }
    try {
      patch({ kopLogo: await gambarKeDataUrl(file, 'Logo') });
    } catch (e) {
      setLogoErr(e instanceof Error ? e.message : 'Logo gagal dimuat.');
    }
  };
  const unggahTtd = async (file: File | undefined) => {
    if (!file) return;
    setSigErr('');
    if (!/^image\/(png|jpe?g|webp|gif)$/i.test(file.type)) { setSigErr('Tanda tangan harus berupa gambar PNG, JPG, WebP, atau GIF.'); return; }
    if (file.size > 1_500_000) { setSigErr('Ukuran berkas tanda tangan maksimal 1,5 MB.'); return; }
    try {
      // WebP/GIF diubah ke PNG/JPEG agar PDF dan DOCX bisa menyisipkannya.
      patch({ ttdLogo: await gambarKeDataUrl(file, 'Tanda tangan', 320) });
    } catch (e) {
      setSigErr(e instanceof Error ? e.message : 'Tanda tangan gagal dimuat.');
    }
  };
  const hapusLogo = () => {
    const previous = draft.kopLogo;
    setLogoErr('');
    patch({ kopLogo: '' });
    pushUndo('Logo surat dihapus', () => patch({ kopLogo: previous }));
  };
  const hapusTtd = () => {
    const previous = draft.ttdLogo;
    setSigErr('');
    patch({ ttdLogo: '' });
    pushUndo('Tanda tangan dihapus', () => patch({ ttdLogo: previous }));
  };
  const masukkanLampiran = () => {
    if (!textAttachments.length) return setNote('Belum ada teks yang bisa dibaca dari lampiran.');
    const isi = textAttachments.map((item) => `Catatan dari ${item.name}:\n${item.text}`).join('\n\n');
    patch({ isi: `${draft.isi}\n\n${isi}`.slice(0, 8000) });
    setNote(`${textAttachments.length} lampiran teks dimasukkan ke isi surat.`);
  };
  const simpanManual = () => {
    try {
      // Simpan manual selalu membuat titik riwayat, walau masih dalam interval autosave.
      saveLetter(draft, { force: true });
      setVersions(listLetterVersions());
      setSaved(true);
      setError('');
    } catch {
      setError('Surat tidak dapat disimpan di perangkat ini.');
    }
  };
  const perhalusAI = async () => {
    setBusy(true); setError('');
    try {
      const result = await postJson<{ draft: LetterDraft; penyusun: 'ai' | 'lokal'; catatan: string }>('/api/letter', { draft, settings }, undefined);
      setDraft(result.draft);
      setNote(result.catatan);
    } catch (e) {
      const err = e as Error & { retryAfterMs?: number };
      if (err.retryAfterMs) onQuota(err.retryAfterMs);
      setError(`Penghalusan AI gagal: ${err.message}`);
    } finally { setBusy(false); }
  };
  const eksporDocx = async () => {
    setBusy(true); setError(''); setDownloadMsg(null);
    try {
      await exportDocx({ fileName: `${safeName(draft.perihal)}.docx`, text: letterToDocxText(draft), judul: draft.perihal, logo: draft.kopAktif ? draft.kopLogo : '', signature: draft.ttdLogo, setStatus: setDownloadMsg, successLabel: 'Surat DOCX berhasil diunduh.' });
    } finally { setBusy(false); }
  };
  const eksporPdf = async () => {
    setBusy(true); setError(''); setDownloadMsg(null);
    try {
      await exportPdf({ fileName: `${safeName(draft.perihal)}.pdf`, title: draft.perihal, sections: [{ heading: 'Isi Surat', body: letterToDocxText(draft) }], logo: draft.kopAktif ? draft.kopLogo : '', signature: draft.ttdLogo, setStatus: setDownloadMsg, successLabel: 'Surat PDF berhasil diunduh.' });
    } finally { setBusy(false); }
  };
  const eksporHtml = () => {
    setError(''); setDownloadMsg(null);
    exportHtml({ fileName: `${safeName(draft.perihal)}.html`, html: letterToHtml(draft), setStatus: setDownloadMsg, successLabel: 'Surat HTML berhasil diunduh.' });
  };
  const eksporZipMassal = async () => {
    setBusy(true); setError(''); setDownloadMsg(null);
    try {
      const base = safeName(draft.perihal);
      const docxBytes = await buildDocxBytes({ text: letterToDocxText(draft), judul: draft.perihal, logo: draft.kopAktif ? draft.kopLogo : '', signature: draft.ttdLogo });
      const pdfBytes = await buildPdfBytes({ title: draft.perihal, sections: [{ heading: 'Isi Surat', body: letterToDocxText(draft) }], logo: draft.kopAktif ? draft.kopLogo : '', signature: draft.ttdLogo });
      await exportZip({ fileName: `${base}.zip`, files: [
        { name: `${base}.docx`, data: docxBytes },
        { name: `${base}.pdf`, data: pdfBytes },
        { name: `${base}.html`, data: letterToHtml(draft) },
      ], setStatus: setDownloadMsg, successLabel: 'Ekspor massal ZIP berhasil diunduh.' });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Ekspor ZIP gagal.');
    } finally { setBusy(false); }
  };
  const mintaPulihkan = (id: string) => {
    const version = versions.find((item) => item.id === id);
    if (!version) return;
    // Belum ada yang diganti; tunggu konfirmasi pengguna.
    setPendingRestore(version);
  };
  const konfirmasiPulihkan = () => {
    if (!pendingRestore) return;
    // Draf aktif dicadangkan sebagai versi dulu; bila gagal, draf aktif tidak diubah.
    const hasil = restoreLetterVersionSafely(pendingRestore.id, draft);
    setVersions(listLetterVersions());
    setPendingRestore(null);
    if (!hasil.draft) {
      setNote(hasil.error ?? 'Pemulihan dibatalkan.');
      return;
    }
    setDraft(hasil.draft);
    setNote('Versi lama dipulihkan. Draf sebelumnya disimpan sebagai versi.');
  };

  return (
    <section className="flex h-full min-h-0 flex-col bg-[#090B10]">
      <div className="min-h-0 flex-1 overflow-y-auto p-4 md:p-5">
        <div className="mx-auto max-w-7xl">
          <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="flex items-center gap-2 text-xl font-bold text-white"><Mail className="h-5 w-5 text-cyan-300" /> Studio Surat Menyurat</h1>
              <p className="mt-1 max-w-3xl text-sm text-zinc-400">Pilih template, sesuaikan nada bahasa, lalu lihat hasilnya seperti surat sungguhan. Semua bisa diedit dan diekspor tanpa mengirim data ke layanan luar.</p>
            </div>
            <span className="chip"><Save className="mr-1 inline h-3 w-3" />{saved ? 'Tersimpan' : 'Menyimpan…'}</span>
          </header>

          <div className="mb-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
            {LETTER_TEMPLATES.map((item) => (
              <button key={item.id} onClick={() => pilihTemplate(item.id)} className={`rounded-xl border p-3 text-left transition ${draft.template === item.id ? 'border-cyan-400/60 bg-cyan-500/10' : 'border-white/10 bg-black/20 hover:border-white/20'}`}>
                <span className="block text-xs font-semibold text-zinc-100">{item.title}</span>
                <span className="mt-1 block text-[10px] leading-snug text-zinc-500">{item.description}</span>
              </button>
            ))}
          </div>

          <div className="grid gap-4 xl:grid-cols-[0.95fr_1.05fr]">
            <div className="space-y-4">
              <section className="glass rounded-2xl p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-white">Identitas surat</h2>
                  <span className="text-[10px] text-zinc-500">{template.title}</span>
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <label className="text-xs text-zinc-400">Nama instansi<input value={draft.namaInstansi} onChange={(e) => patch({ namaInstansi: e.target.value })} className="input mt-1 text-xs" /></label>
                  <label className="text-xs text-zinc-400">Nomor surat<input value={draft.nomor} onChange={(e) => patch({ nomor: e.target.value })} className="input mt-1 text-xs" /></label>
                  <label className="text-xs text-zinc-400 sm:col-span-2">Alamat instansi<input value={draft.alamatInstansi} onChange={(e) => patch({ alamatInstansi: e.target.value })} className="input mt-1 text-xs" /></label>
                  <label className="text-xs text-zinc-400 sm:col-span-2">Kontak instansi (telepon · surel · website)<input value={draft.kontakInstansi} onChange={(e) => patch({ kontakInstansi: e.target.value })} className="input mt-1 text-xs" /></label>
                  <label className="text-xs text-zinc-400">Tanggal<input value={draft.tanggal} onChange={(e) => patch({ tanggal: e.target.value })} className="input mt-1 text-xs" /></label>
                  <label className="text-xs text-zinc-400">Lampiran<input value={draft.lampiran} onChange={(e) => patch({ lampiran: e.target.value })} className="input mt-1 text-xs" /></label>
                  <label className="text-xs text-zinc-400 sm:col-span-2">Perihal<input value={draft.perihal} onChange={(e) => patch({ perihal: e.target.value })} className="input mt-1 text-xs" /></label>
                </div>
                <div className="mt-4 rounded-xl border border-white/10 bg-black/20 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex items-center gap-2 text-xs font-semibold text-zinc-200">
                      <input type="checkbox" checked={draft.kopAktif} onChange={(e) => patch({ kopAktif: e.target.checked })} className="h-4 w-4 accent-cyan-400" />
                      Tampilkan kop surat
                    </label>
                    <label className="flex items-center gap-2 text-xs text-zinc-400">Garis kop
                      <select value={draft.kopGaris} onChange={(e) => patch({ kopGaris: e.target.value as LetterKopGaris })} disabled={!draft.kopAktif} className="input !w-auto !py-1 text-[11px]">
                        <option value="ganda">Ganda</option>
                        <option value="tunggal">Tunggal</option>
                        <option value="none">Tanpa garis</option>
                      </select>
                    </label>
                  </div>
                  {draft.kopAktif && (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {draft.kopLogo ? (
                        <img src={draft.kopLogo} alt="Logo instansi" className="h-12 w-12 rounded-lg border border-white/10 bg-white object-contain p-1" />
                      ) : (
                        <span className="text-[11px] text-zinc-500">Belum ada logo. Tanpa logo, kop memakai inisial instansi.</span>
                      )}
                      <input ref={logoRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={(e) => { void unggahLogo(e.target.files?.[0]); e.target.value = ''; }} />
                      <button type="button" onClick={() => logoRef.current?.click()} className="btn btn-ghost !py-1.5 text-xs"><ImageIcon className="h-3.5 w-3.5" /> {draft.kopLogo ? 'Ganti logo' : 'Unggah logo'}</button>
                      {draft.kopLogo && <button type="button" onClick={hapusLogo} className="btn btn-ghost !py-1.5 text-xs text-rose-300">Hapus logo</button>}
                    </div>
                  )}
                  {logoErr && <p className="mt-2 text-[11px] text-rose-300">{logoErr}</p>}
                  <div className="mt-3 border-t border-white/5 pt-3">
                    <p className="text-[11px] font-semibold text-zinc-200">Tanda tangan digital (PDF, DOCX)</p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      {draft.ttdLogo ? <img src={draft.ttdLogo} alt="Tanda tangan" className="h-12 w-24 rounded border border-white/10 bg-white object-contain p-1" /> : <span className="text-[11px] text-zinc-500">Belum ada tanda tangan.</span>}
                      <input ref={sigRef} type="file" aria-label="Berkas tanda tangan" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={(e) => { void unggahTtd(e.target.files?.[0]); e.target.value = ''; }} />
                      <button type="button" onClick={() => sigRef.current?.click()} className="btn btn-ghost !py-1.5 text-xs" aria-label="Unggah tanda tangan">{draft.ttdLogo ? 'Ganti tanda tangan' : 'Unggah tanda tangan'}</button>
                      {draft.ttdLogo && <button type="button" onClick={hapusTtd} className="btn btn-ghost !py-1.5 text-xs text-rose-300" aria-label="Hapus tanda tangan">Hapus</button>}
                    </div>
                    <p className="mt-2 text-[10.5px] text-zinc-600">PNG, JPG, WebP, atau GIF; ukuran berkas maksimal 1,5 MB. WebP/GIF diubah otomatis ke PNG/JPEG. Tanda tangan tampil di pratinjau serta ekspor HTML, DOCX, dan PDF.</p>
                    {sigErr && <p className="mt-2 text-[11px] text-rose-300" role="alert">{sigErr}</p>}
                  </div>
                  <p className="mt-2 text-[10.5px] text-zinc-600">Kop surat tampil di pratinjau, ekspor HTML/DOCX/PDF, dan tersimpan di proyek surat.</p>
                </div>
              </section>

              <section className="glass rounded-2xl p-4">
                <h2 className="text-sm font-semibold text-white">Penerima & pengirim</h2>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <label className="text-xs text-zinc-400">Nama penerima<input value={draft.penerima} onChange={(e) => patch({ penerima: e.target.value })} className="input mt-1 text-xs" /></label>
                  <label className="text-xs text-zinc-400">Jabatan / instansi penerima<input value={draft.jabatanPenerima} onChange={(e) => patch({ jabatanPenerima: e.target.value })} className="input mt-1 text-xs" /></label>
                  <label className="text-xs text-zinc-400 sm:col-span-2">Alamat penerima<textarea value={draft.alamatPenerima} onChange={(e) => patch({ alamatPenerima: e.target.value })} rows={2} className="input mt-1 resize-none text-xs" /></label>
                  <label className="text-xs text-zinc-400">Nama pengirim<input value={draft.namaPengirim} onChange={(e) => patch({ namaPengirim: e.target.value })} className="input mt-1 text-xs" /></label>
                  <label className="text-xs text-zinc-400">Jabatan pengirim<input value={draft.jabatanPengirim} onChange={(e) => patch({ jabatanPengirim: e.target.value })} className="input mt-1 text-xs" /></label>
                </div>
              </section>

              <section className="glass rounded-2xl p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-white">Isi & nada bahasa</h2>
                  <div className="flex gap-1">
                    {(['formal','santai','tegas'] as LetterTone[]).map((tone) => <button key={tone} onClick={() => pilihNada(tone)} className={`rounded-lg px-2 py-1 text-[10px] capitalize ${draft.tone === tone ? 'bg-cyan-500/20 text-cyan-100' : 'bg-white/5 text-zinc-400'}`}>{tone}</button>)}
                  </div>
                </div>
                <div className="mt-3 rounded-xl border border-white/5 bg-black/20 p-2">
                  <WorkspaceAttachmentDock embedded title="Lampiran bahan surat" />
                </div>
                <label className="mt-3 block text-xs text-zinc-400">Kalimat pembuka<textarea value={draft.pembuka} onChange={(e) => patch({ pembuka: e.target.value })} rows={2} className="input mt-1 resize-none text-xs" /></label>
                <label className="mt-3 block text-xs text-zinc-400">Isi surat<textarea value={draft.isi} onChange={(e) => patch({ isi: e.target.value })} rows={10} className="input mt-1 resize-none text-xs leading-relaxed" /></label>
                <label className="mt-3 block text-xs text-zinc-400">Kalimat penutup<textarea value={draft.penutup} onChange={(e) => patch({ penutup: e.target.value })} rows={3} className="input mt-1 resize-none text-xs" /></label>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button onClick={masukkanLampiran} disabled={!textAttachments.length} className="btn btn-ghost !py-1.5 text-xs disabled:opacity-40"><Paperclip className="h-3.5 w-3.5" /> Masukkan lampiran</button>
                  <button onClick={perhalusAI} disabled={busy} className="btn !py-1.5 text-xs text-cyan-100 hover:bg-cyan-500/15 disabled:opacity-40"><Sparkles className="h-3.5 w-3.5" /> Perhalus bahasa</button>
                  <button onClick={simpanManual} className="btn btn-ghost !py-1.5 text-xs"><Save className="h-3.5 w-3.5" /> Simpan</button>
                </div>
                {errors.length > 0 && <p className="mt-2 text-[11px] text-amber-200">{errors.join(' ')}</p>}
                {note && <p className="mt-2 text-[11px] text-cyan-200">{note}</p>}
              </section>
            </div>

            <section className="glass rounded-2xl p-4" aria-label="Riwayat versi draf">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-white">Riwayat versi draf</h2>
                <button onClick={() => setVersions(listLetterVersions())} className="text-[10px] text-zinc-400 hover:text-zinc-200">Muat ulang</button>
              </div>
              <p className="mt-2 text-[10.5px] leading-relaxed text-zinc-500">
                Versi baru dibuat saat isi draf berubah, paling cepat tiap 2 menit, dan saat tombol Simpan ditekan. Maksimal 30 versi; versi tertua dibuang lebih dulu. Saat memulihkan, draf aktif dicadangkan sebagai versi lebih dulu.
              </p>
              {versions.length === 0 && <p className="mt-2 text-[11px] text-zinc-500">Belum ada versi tersimpan.</p>}
              <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto">
                {versions.map((v) => (
                  <li key={v.id} className="flex items-center justify-between gap-2 rounded-lg border border-white/5 bg-black/20 px-2 py-1.5 text-[11px]">
                    <span className="text-zinc-300">{new Date(v.at).toLocaleString('id-ID')}</span>
                    <div className="flex gap-1">
                      <button onClick={() => mintaPulihkan(v.id)} className="btn btn-ghost !py-1 text-[10px]" aria-label="Pulihkan versi">Pulihkan</button>
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(`Hapus versi ini dari riwayat draf?`)) {
                            const versiBaru = removeLetterVersion(v.id);
                            setVersions(versiBaru);
                            setNote(`Versi dihapus dari riwayat.`);
                          }
                        }}
                        className="btn btn-ghost !py-1 text-[10px] text-rose-300"
                        aria-label="Hapus versi ini setelah dikonfirmasi"
                      >Hapus</button>
                    </div>
                  </li>
                ))}
              </ul>
              {pendingRestore && (
                <div className="mt-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2">
                  <p className="text-[11px] text-amber-100">Pulihkan versi {new Date(pendingRestore.at).toLocaleString('id-ID')}? Seluruh draf saat ini akan diganti dengan versi ini. Draf sekarang disimpan sebagai versi baru terlebih dahulu.</p>
                  <div className="mt-2 flex gap-2">
                    <button onClick={konfirmasiPulihkan} className="btn btn-primary !py-1 text-[10px]">Ya, pulihkan</button>
                    <button onClick={() => setPendingRestore(null)} className="btn btn-ghost !py-1 text-[10px]">Batal</button>
                  </div>
                </div>
              )}
            </section>

            <section className="glass min-h-[620px] overflow-hidden rounded-2xl">
              <div className="flex flex-wrap items-center gap-2 border-b border-white/5 px-4 py-3">
                <FileText className="h-4 w-4 text-cyan-300" />
                <h2 className="text-sm font-semibold text-white">Pratinjau surat</h2>
                <div className="ml-auto flex flex-wrap gap-2">
                  <button onClick={eksporDocx} disabled={busy} className="btn btn-ghost !py-1.5 text-xs"><Download className="h-3.5 w-3.5" /> DOCX</button>
                  <button onClick={eksporPdf} disabled={busy} title="PDF dokumen teks; untuk tata letak surat lengkap gunakan HTML atau DOCX" className="btn btn-ghost !py-1.5 text-xs"><Download className="h-3.5 w-3.5" /> PDF</button>
                  <button onClick={eksporHtml} className="btn btn-primary !py-1.5 text-xs"><Download className="h-3.5 w-3.5" /> HTML</button>
                  <button onClick={eksporZipMassal} disabled={busy} className="btn btn-ghost !py-1.5 text-xs" aria-label="Unduh ZIP massal"><Download className="h-3.5 w-3.5" /> ZIP</button>
                </div>
              </div>
              {downloadMsg && (
                <p className={`mx-3 mt-3 text-[11px] ${downloadMsg.kind === 'ok' ? 'text-emerald-300' : 'text-rose-300'}`}>{downloadMsg.text}</p>
              )}
              {error && <p className="m-3 rounded-xl bg-rose-500/10 p-2 text-xs text-rose-200">{error}</p>}
              <iframe title="Pratinjau surat" srcDoc={preview} sandbox="" className="h-[calc(100vh-260px)] min-h-[560px] w-full bg-white" />
            </section>
          </div>

          <StudioFileBar
            studio="surat"
            title={draft.perihal || 'Studio Surat Menyurat'}
            brief={draft.perihal}
            inputs={letterInputs}
            result={preview}
            onLoad={(data) => {
              const parsed = cleanLetter({ ...(data.inputs ?? {}), id: draft.id });
              if (parsed.draft) {
                setDraft(parsed.draft);
                setNote('Proyek surat dimuat: isi, penerima, dan pengaturan ikut terisi.');
              } else if (data.brief) {
                patch({ perihal: data.brief });
              }
              setError('');
              setDownloadMsg(null);
            }}
          />
        </div>
      </div>
    </section>
  );
}
