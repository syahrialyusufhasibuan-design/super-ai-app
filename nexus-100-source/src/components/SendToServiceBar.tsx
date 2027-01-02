'use client';

import { createContext, useContext, useEffect, useMemo, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { Download, Loader2, Send, Settings } from 'lucide-react';
import { connectedConnections, loadConnections, type ConnectionId } from '@/lib/connections';
import { download } from '@/lib/store';
import { busSendResult } from '@/lib/studio-data-bus';
import { getScopeAttachments } from '@/lib/bus-attachments';

export interface SendToServiceProps {
  studio: string;
  title?: string;
  brief?: string;
  fileName?: string;
  mime?: string;
  content?: string;
  /** Tanpa garis atas dan margin, untuk bar global di kaki ruang kerja. */
  bare?: boolean;
}

interface ConnectedItem {
  id: ConnectionId;
  name: string;
}

/** Kirim hasil studio ke layanan eksternal yang sudah terhubung (GitHub, Notion, Slack, Google, webhook). */
export default function SendToServiceBar({ studio, title, brief, fileName, mime, content, bare = false }: SendToServiceProps) {
  const judul = title?.trim() || 'Hasil studio';
  const isi = content ?? '';
  const mimeAkhir = mime?.trim() || 'text/markdown';
  const namaAkhir = fileName?.trim() || `${studio.replace(/[^\w.-]+/g, '-') || 'studio'}-hasil.${mimeAkhir === 'text/html' ? 'html' : 'md'}`;
  const [items, setItems] = useState<ConnectedItem[]>([]);
  const [selected, setSelected] = useState<ConnectionId | ''>('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string; url?: string } | null>(null);

  useEffect(() => {
    const refresh = () => {
      const list = connectedConnections().map(({ def }) => ({ id: def.id, name: def.name }));
      setItems(list);
      setSelected((prev) => (prev && list.some((item) => item.id === prev) ? prev : (list[0]?.id ?? '')));
    };
    refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('storage', refresh);
    window.addEventListener('superai:profile', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      window.removeEventListener('storage', refresh);
      window.removeEventListener('superai:profile', refresh);
    };
  }, []);

  // Pesan lama tidak boleh terbawa saat hasil studio berganti.
  useEffect(() => {
    setMsg(null);
  }, [studio, isi]);

  const openSettings = () => {
    window.dispatchEvent(new Event('superai:settings'));
  };

  const kirim = async () => {
    if (!selected || !isi.trim() || busy) return;
    setBusy(true);
    setMsg(null);
    try {
      const connection = loadConnections()[selected];
      if (!connection) throw new Error('Koneksi layanan tidak ditemukan. Hubungkan ulang lewat Pengaturan → Koneksi layanan.');
      const res = await fetch('/api/connections/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ service: selected, connection, studio, title: judul, brief, fileName: namaAkhir, mime: mimeAkhir, content: isi }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string; url?: string; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || (res.ok ? 'Balasan server tidak sah.' : `Server menolak permintaan (HTTP ${res.status}).`));
      }
      setMsg({ kind: 'ok', text: data.message ?? 'Hasil terkirim.', url: data.url });
    } catch (e) {
      const text = e instanceof TypeError
        ? 'Tidak dapat menghubungi server. Periksa koneksi jaringan lalu coba lagi.'
        : e instanceof Error && e.message ? e.message : 'Gagal mengirim.';
      setMsg({ kind: 'err', text });
    } finally {
      setBusy(false);
    }
  };

  const unduhUntukDrive = () => {
    if (!isi.trim() || busy) return;
    download(namaAkhir, isi, mimeAkhir === 'text/html' ? 'text/html;charset=utf-8' : 'text/markdown;charset=utf-8');
    setMsg({
      kind: 'ok',
      text: `Berkas ${namaAkhir} diunduh. Langkah unggah ke Google Drive: buka drive.google.com → klik Baru → Unggah berkas → pilih berkas tadi (atau seret ke jendela Drive).`,
    });
  };

  const wrapperClass = bare ? '' : 'mt-3 border-t border-white/5 pt-3';

  return (
    <div className={wrapperClass}>
      <div className="flex flex-wrap items-center gap-2">
        {items.length ? (
          <>
            <select
              value={selected}
              onChange={(e) => {
                setSelected(e.target.value as ConnectionId);
                setMsg(null);
              }}
              disabled={busy}
              aria-label="Pilih layanan eksternal"
              className="input !w-auto !py-1.5 text-xs"
            >
              {items.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={kirim}
              disabled={!selected || busy || !isi.trim()}
              title={!isi.trim() ? 'Belum ada hasil untuk dikirim.' : undefined}
              className="btn btn-primary text-xs disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              {busy ? 'Mengirim…' : 'Kirim ke layanan'}
            </button>
            <button type="button" onClick={openSettings} className="btn btn-ghost text-xs">
              <Settings className="h-3.5 w-3.5" /> Kelola koneksi
            </button>
          </>
        ) : (
          <>
            <button type="button" onClick={openSettings} className="btn btn-ghost text-xs">
              <Settings className="h-3.5 w-3.5" /> Hubungkan layanan eksternal
            </button>
            <span className="text-[10.5px] text-zinc-600">
              Hubungkan GitHub, Notion, Slack, Google, atau webhook agar hasil bisa dikirim langsung dari studio ini.
            </span>
          </>
        )}
        <button
          type="button"
          onClick={unduhUntukDrive}
          disabled={busy || !isi.trim()}
          title={!isi.trim() ? 'Belum ada hasil untuk diunduh.' : 'Unduh berkas hasil untuk diunggah manual ke Google Drive'}
          className="btn btn-ghost text-xs disabled:opacity-50"
        >
          <Download className="h-3.5 w-3.5" /> Unduh untuk Drive
        </button>
      </div>
      {msg && (
        <p role={msg.kind === 'ok' ? 'status' : 'alert'} className={`mt-2 text-[11px] ${msg.kind === 'ok' ? 'text-emerald-300' : 'text-rose-300'}`}>
          {msg.text}
          {msg.url && (
            <>
              {' '}
              <a href={msg.url} target="_blank" rel="noopener noreferrer" className="underline">
                Buka hasil
              </a>
            </>
          )}
        </p>
      )}
    </div>
  );
}

export interface StudioSendReport {
  studio: string;
  title?: string;
  brief?: string;
  fileName?: string;
  mime?: string;
  content: string;
}

interface StudioSendValue {
  report: StudioSendReport | null;
  setReport: Dispatch<SetStateAction<StudioSendReport | null>>;
}

const StudioSendContext = createContext<StudioSendValue | null>(null);

/** Satu laporan hasil aktif untuk bar kirim-ke-layanan di kaki ruang kerja. */
export function StudioSendProvider({ children }: { children: ReactNode }) {
  const [report, setReport] = useState<StudioSendReport | null>(null);
  const value = useMemo(() => ({ report, setReport }), [report]);
  return <StudioSendContext.Provider value={value}>{children}</StudioSendContext.Provider>;
}

/** Daftarkan hasil studio yang sedang tampil agar bisa dikirim ke layanan eksternal. */
export function useStudioSendResult({ studio, title = '', brief = '', fileName = '', mime = '', content }: StudioSendReport) {
  const setReport = useContext(StudioSendContext)?.setReport;
  useEffect(() => {
    if (!setReport) return;
    const next = { studio, title, brief, fileName, mime, content };
    setReport(next);
    return () => setReport((prev) => (prev === next ? null : prev));
  }, [setReport, studio, title, brief, fileName, mime, content]);

  // Bagikan hasil aktif studio ke bus antar studio saat runtime.
  useEffect(() => {
    if (!content || !content.trim()) return;
    void busSendResult(studio, content, { attachments: getScopeAttachments(studio) }).catch(() => {});
  }, [studio, content]);
}

/** Bar kirim-ke-layanan global; tampil hanya untuk studio yang mendaftarkan hasilnya. */
export function StudioSendBar() {
  const ctx = useContext(StudioSendContext);
  if (!ctx?.report) return null;
  return (
    <div className="border-t border-white/5 bg-[#0d111a]/95 px-4 py-2 print:hidden">
      <SendToServiceBar {...ctx.report} bare />
    </div>
  );
}
