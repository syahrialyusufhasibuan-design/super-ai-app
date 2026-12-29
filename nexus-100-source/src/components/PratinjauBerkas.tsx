'use client';

import { useEffect, useState } from 'react';
import { File, FileImage, FileSpreadsheet, FileText, Loader2, X } from 'lucide-react';
import type { HasilDokumen } from '@/lib/arsip-dokumen';

export type JenisPratinjau = 'teks' | 'gambar' | 'pdf' | 'docx' | 'xlsx';

export interface TargetPratinjau {
  folder: string;
  path: string;
  jenis: JenisPratinjau;
}

export const EKSTENSI_GAMBAR = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'ico', 'avif']);
const EKSTENSI_TEKS = new Set([
  'txt', 'md', 'markdown', 'json', 'csv', 'log', 'xml', 'html', 'htm', 'css', 'scss', 'js', 'mjs', 'cjs', 'jsx',
  'ts', 'tsx', 'yml', 'yaml', 'toml', 'ini', 'cfg', 'conf', 'sh', 'bat', 'ps1', 'py', 'c', 'h', 'cpp', 'hpp',
  'java', 'go', 'rs', 'rb', 'php', 'sql', 's', 'asm',
]);
const BATAS_TEKS = 200_000;

export function ekstensiBerkas(p: string): string {
  const titik = p.lastIndexOf('.');
  const garis = p.lastIndexOf('/');
  return titik > garis ? p.slice(titik + 1).toLowerCase() : '';
}

export function jenisPratinjau(p: string): JenisPratinjau | null {
  const ext = ekstensiBerkas(p);
  if (EKSTENSI_GAMBAR.has(ext)) return 'gambar';
  if (ext === 'pdf') return 'pdf';
  if (ext === 'docx') return 'docx';
  if (ext === 'xlsx') return 'xlsx';
  if (EKSTENSI_TEKS.has(ext)) return 'teks';
  return null;
}

export function ikonJenis(jenis: JenisPratinjau | null, kelas: string) {
  if (jenis === 'gambar') return <FileImage className={`${kelas} text-sky-400`} />;
  if (jenis === 'pdf') return <FileText className={`${kelas} text-rose-400`} />;
  if (jenis === 'docx') return <FileText className={`${kelas} text-blue-400`} />;
  if (jenis === 'xlsx') return <FileSpreadsheet className={`${kelas} text-emerald-400`} />;
  if (jenis === 'teks') return <FileText className={`${kelas} text-emerald-400`} />;
  return <File className={`${kelas} text-zinc-500`} />;
}

function urlBerkas(folder: string, p: string): string {
  return `/api/arsip-lampiran/berkas?folder=${encodeURIComponent(folder)}&path=${encodeURIComponent(p)}`;
}

export function targetPratinjau(folder: string, p: string): TargetPratinjau | null {
  const jenis = jenisPratinjau(p);
  return jenis ? { folder, path: p, jenis } : null;
}

/** Modal pratinjau isi berkas arsip: teks, gambar, PDF, Word, atau Excel. */
export function PratinjauBerkas({ target, onClose }: { target: TargetPratinjau | null; onClose: () => void }) {
  useEffect(() => {
    if (!target) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [target, onClose]);

  if (!target) return null;
  // key baru membuat state IsiPratinjau selalu bersih saat berkas lain dibuka.
  return <IsiPratinjau key={`${target.folder}/${target.path}`} target={target} onClose={onClose} />;
}

function IsiPratinjau({ target, onClose }: { target: TargetPratinjau; onClose: () => void }) {
  const perluMuat = target.jenis !== 'gambar' && target.jenis !== 'pdf';
  const [memuat, setMemuat] = useState(perluMuat);
  const [galat, setGalat] = useState('');
  const [isiTeks, setIsiTeks] = useState('');
  const [terpotong, setTerpotong] = useState(false);
  const [dokumen, setDokumen] = useState<HasilDokumen | null>(null);
  const [lembarAktif, setLembarAktif] = useState(0);

  useEffect(() => {
    if (!perluMuat) return;
    let aktif = true;
    (async () => {
      try {
        if (target.jenis === 'teks') {
          const res = await fetch(urlBerkas(target.folder, target.path), { cache: 'no-store' });
          if (!res.ok) {
            const info = (await res.json().catch(() => null)) as { error?: string } | null;
            throw new Error(info?.error || `HTTP ${res.status}`);
          }
          const teks = await res.text();
          if (!aktif) return;
          setIsiTeks(teks.slice(0, BATAS_TEKS));
          setTerpotong(teks.length > BATAS_TEKS);
        } else {
          const res = await fetch(
            `/api/arsip-lampiran/dokumen?folder=${encodeURIComponent(target.folder)}&path=${encodeURIComponent(target.path)}`,
            { cache: 'no-store' },
          );
          if (!res.ok) {
            const info = (await res.json().catch(() => null)) as { error?: string } | null;
            throw new Error(info?.error || `HTTP ${res.status}`);
          }
          const data = (await res.json()) as { dokumen?: HasilDokumen };
          if (!data.dokumen) throw new Error('Dokumen tidak dapat dibaca.');
          if (!aktif) return;
          setDokumen(data.dokumen);
        }
      } catch (e) {
        if (aktif) setGalat((e as Error).message || 'Gagal memuat pratinjau.');
      } finally {
        if (aktif) setMemuat(false);
      }
    })();
    return () => {
      aktif = false;
    };
  }, [target, perluMuat]);

  const lembarTampil = dokumen?.jenis === 'xlsx' ? (dokumen.lembar[lembarAktif] ?? dokumen.lembar[0] ?? null) : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Pratinjau ${target.path}`}
      onClick={onClose}
    >
      <div
        className={`glass flex max-h-[92vh] w-full flex-col overflow-hidden rounded-2xl ${
          target.jenis === 'pdf' || target.jenis === 'xlsx' || target.jenis === 'docx' ? 'max-w-6xl' : 'max-w-4xl'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-white/10 px-4 py-3">
          {ikonJenis(target.jenis, 'h-4 w-4 shrink-0')}
          <h3 className="min-w-0 flex-1 truncate font-mono text-xs text-zinc-200" title={`${target.folder}/${target.path}`}>
            {target.folder}/{target.path}
          </h3>
          <button type="button" onClick={onClose} className="btn btn-ghost flex items-center gap-1 text-xs" aria-label="Tutup pratinjau">
            <X className="h-3.5 w-3.5" /> Tutup
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-auto bg-black/30 p-4">
          {target.jenis === 'gambar' ? (
            <img
              src={urlBerkas(target.folder, target.path)}
              alt={target.path}
              className="mx-auto max-h-[70vh] max-w-full object-contain"
            />
          ) : target.jenis === 'pdf' ? (
            <iframe
              data-testid="pdf-frame"
              title={`Pratinjau PDF ${target.path}`}
              src={urlBerkas(target.folder, target.path)}
              className="h-[74vh] w-full rounded-lg border border-white/10 bg-white"
            />
          ) : memuat ? (
            <p className="flex items-center gap-2 text-xs text-zinc-400">
              <Loader2 className="h-4 w-4 animate-spin" /> Memuat pratinjau…
            </p>
          ) : galat ? (
            <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">{galat}</p>
          ) : target.jenis === 'teks' ? (
            <>
              <pre className="whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-zinc-200">{isiTeks}</pre>
              {terpotong && <p className="mt-3 text-[11px] text-amber-300">Pratinjau dipotong di {BATAS_TEKS.toLocaleString('id-ID')} karakter.</p>}
            </>
          ) : dokumen?.jenis === 'docx' ? (
            <div className="mx-auto max-w-4xl space-y-2 rounded-lg bg-white p-5 text-[13px] leading-relaxed text-zinc-900 shadow" data-testid="docx-preview">
              {dokumen.blok.length === 0 && <p className="text-zinc-500">Dokumen kosong.</p>}
              {dokumen.blok.map((b, i) => {
                if (b.tipe === 'judul') {
                  const kelas = b.level === 1 ? 'text-lg font-bold' : b.level === 2 ? 'text-base font-semibold' : 'text-sm font-semibold';
                  return (
                    <p key={i} className={`${kelas} text-zinc-900`}>
                      {b.teks}
                    </p>
                  );
                }
                if (b.tipe === 'daftar') {
                  return (
                    <p key={i} className="flex gap-2 pl-4">
                      <span aria-hidden>•</span>
                      <span className="whitespace-pre-wrap break-words">{b.teks}</span>
                    </p>
                  );
                }
                if (b.tipe === 'tabel') {
                  return (
                    <div key={i} className="overflow-x-auto">
                      <table className="min-w-full border-collapse text-[12px]">
                        <tbody>
                          {b.baris.map((baris, r) => (
                            <tr key={r}>
                              {baris.map((sel, c) => (
                                <td key={c} className="whitespace-pre-wrap break-words border border-zinc-300 px-1.5 py-0.5 align-top">
                                  {sel}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  );
                }
                return (
                  <p key={i} className="whitespace-pre-wrap break-words">
                    {b.teks}
                  </p>
                );
              })}
              {dokumen.terpotong && (
                <p className="text-[11px] text-amber-700">Pratinjau dipotong karena dokumen terlalu panjang.</p>
              )}
            </div>
          ) : dokumen?.jenis === 'xlsx' ? (
            <div data-testid="xlsx-preview">
              {dokumen.lembar.length > 1 && (
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {dokumen.lembar.map((l, i) => (
                    <button
                      key={`${l.nama}-${i}`}
                      type="button"
                      onClick={() => setLembarAktif(i)}
                      aria-pressed={i === lembarAktif}
                      className={`rounded-lg border px-2 py-1 text-[11px] ${
                        i === lembarAktif
                          ? 'border-emerald-300/60 bg-emerald-300/15 text-emerald-100'
                          : 'border-white/10 text-zinc-400 hover:bg-white/10'
                      }`}
                    >
                      {l.nama}
                    </button>
                  ))}
                </div>
              )}
              {lembarTampil && (
                <>
                  <p className="mb-2 text-[11px] text-zinc-400">
                    Lembar: <span className="text-zinc-200">{lembarTampil.nama}</span> · {lembarTampil.baris.length} baris
                  </p>
                  {lembarTampil.baris.length === 0 ? (
                    <p className="text-xs text-zinc-500">Lembar kosong.</p>
                  ) : (
                    <div className="overflow-auto rounded-lg border border-white/10">
                      <table className="min-w-full border-collapse font-mono text-[11px]">
                        <tbody>
                          {lembarTampil.baris.map((baris, r) => (
                            <tr key={r} className={r === 0 ? 'bg-white/10' : ''}>
                              {baris.map((sel, c) => (
                                <td key={c} className="min-w-[28px] whitespace-pre-wrap break-words border border-white/10 px-2 py-1 align-top text-zinc-200">
                                  {sel}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  {(lembarTampil.terpotong || dokumen.terpotong) && (
                    <p className="mt-2 text-[11px] text-amber-300">Pratinjau dipotong; hanya sebagian baris atau kolom yang ditampilkan.</p>
                  )}
                </>
              )}
            </div>
          ) : (
            <p className="text-xs text-zinc-500">Pratinjau tidak tersedia.</p>
          )}
        </div>
      </div>
    </div>
  );
}
