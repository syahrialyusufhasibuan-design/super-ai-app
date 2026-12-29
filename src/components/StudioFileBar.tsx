'use client';

import { useRef, useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { downloadReport, safeFileName } from '@/lib/file-io';
import { parseStudioFile, serializeStudioFile, type StudioFile } from '@/lib/studio-file';
import SendToServiceBar from './SendToServiceBar';

interface Props {
  studio: string;
  title: string;
  brief?: string;
  /** Nilai input studio (tone, platform, kanal, audiens, format, durasi, CTA, warna, nama bisnis). */
  inputs?: Record<string, string>;
  result: string;
  onLoad: (data: StudioFile) => void;
}

/** Tombol simpan/muat berkas proyek studio (JSON kecil & terstruktur, termasuk input). */
export default function StudioFileBar({ studio, title, brief, inputs, result, onLoad }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const simpan = () => {
    if (!result) return;
    try {
      const data = serializeStudioFile({ studio, title, brief, inputs, result });
      downloadReport(
        `${safeFileName(brief || title, studio)}-${studio}.json`,
        data,
        'application/json',
        setMsg,
        'Berkas proyek disimpan.',
      );
    } catch (e) {
      setMsg({
        kind: 'err',
        text: e instanceof Error ? e.message : 'Gagal menyimpan berkas.',
      });
    }
  };

  const muat = async (file: File | undefined) => {
    if (!file) return;
    try {
      onLoad(parseStudioFile(await file.text(), studio));
      setMsg({ kind: 'ok', text: 'Berkas proyek dimuat: brief, pengaturan, dan hasil ikut terisi.' });
    } catch (e) {
      setMsg({ kind: 'err', text: e instanceof Error ? e.message : 'Gagal memuat berkas.' });
    }
  };

  const isHtml = /^\s*(?:<!doctype\s+html|<html)/i.test(result);

  return (
    <>
    <div className="mt-3 border-t border-white/5 pt-3">
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => {
            void muat(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <button type="button" onClick={simpan} disabled={!result} className="btn btn-ghost text-xs disabled:opacity-50">
          <Download className="h-3.5 w-3.5" /> Simpan proyek (.json)
        </button>
        <button type="button" onClick={() => fileRef.current?.click()} className="btn btn-ghost text-xs">
          <Upload className="h-3.5 w-3.5" /> Muat proyek (.json)
        </button>
        <span className="text-[10.5px] text-zinc-600">Menyimpan brief, pengaturan, dan hasil.</span>
      </div>
      {msg && (
        <p className={`mt-2 text-[11px] ${msg.kind === 'ok' ? 'text-emerald-300' : 'text-rose-300'}`}>{msg.text}</p>
      )}
    </div>
    <SendToServiceBar
      studio={studio}
      title={title}
      brief={brief}
      fileName={`${safeFileName(brief || title, studio)}-${studio}.${isHtml ? 'html' : 'md'}`}
      mime={isHtml ? 'text/html' : 'text/markdown'}
      content={result}
    />
    </>
  );
}
