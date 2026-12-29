'use client';

import { useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { postJson } from '@/lib/client';
import { LABEL_AKSI_TIENS_AI, type AksiTiensAi, type ResponsAiTiens } from '@/lib/tiens-ai';
import type { Settings } from '@/lib/types';

const STORAGE_KEY = 'tiens_base_url';
const CACHE_KEY = 'tiens_cached_html';
const STATUS_KEY = 'tiens_last_status';
const CHECK_TIMEOUT_MS = 8000;
const CACHE_MAX = 200_000;

const ENV_URL = (process.env.NEXT_PUBLIC_TIENS_BASE_URL || '').trim().replace(/\/$/, '');
const DEFAULT_URL = ENV_URL || '/api/tiens';

type CheckStatus = 'idle' | 'checking' | 'ok' | 'offline' | 'error';

const readCache = (): string => {
  try { return localStorage.getItem(CACHE_KEY) || ''; } catch { return ''; }
};
const writeCache = (html: string): string => {
  const value = html.slice(0, CACHE_MAX);
  try {
    localStorage.setItem(CACHE_KEY, value);
    return value;
  } catch {
    try {
      const small = html.slice(0, 50_000);
      localStorage.setItem(CACHE_KEY, small);
      return small;
    } catch {
      return '';
    }
  }
};
const writeStatus = (msg: string) => {
  try { localStorage.setItem(STATUS_KEY, msg); } catch { /* noop */ }
};

export default function TiensStudio({ settings, onQuota }: { settings: Settings; onQuota: (ms: number) => void }) {
  const [baseUrl, setBaseUrl] = useState(DEFAULT_URL);
  const [baseInput, setBaseInput] = useState(DEFAULT_URL);
  const [status, setStatus] = useState<CheckStatus>('idle');
  const [statusMsg, setStatusMsg] = useState('');
  const [cached, setCached] = useState('');

  const [pages, setPages] = useState<string[]>([]);
  const [selectedPage, setSelectedPage] = useState('index.html');
  const [pageContent, setPageContent] = useState('');
  const [editedContent, setEditedContent] = useState('');
  const [loadingPages, setLoadingPages] = useState(false);
  const [loadingPage, setLoadingPage] = useState(false);
  const [editorMode, setEditorMode] = useState<'preview' | 'edit'>('preview');
  const [pageMsg, setPageMsg] = useState('');
  const [folderError, setFolderError] = useState('');

  const [aiInstruksi, setAiInstruksi] = useState('');
  const [aiSibuk, setAiSibuk] = useState(false);
  const [aiPesan, setAiPesan] = useState('');
  const [aiButuhIzin, setAiButuhIzin] = useState<{ aksi: AksiTiensAi; pesan: string } | null>(null);
  const [aiKunci, setAiKunci] = useState('');

  const isLocal = !baseUrl.startsWith('http');

  useEffect(() => {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      const clean = stored.trim().replace(/\/$/, '');
      setBaseUrl(clean);
      setBaseInput(clean);
    } else if (DEFAULT_URL) {
      localStorage.setItem(STORAGE_KEY, DEFAULT_URL);
    }
    setCached(readCache());
    try { setStatusMsg(localStorage.getItem(STATUS_KEY) || ''); } catch { /* noop */ }
  }, []);

  const checkSeq = useRef(0);
  const checkConnection = async (url: string) => {
    const seq = ++checkSeq.current;
    setStatus('checking');
    setStatusMsg('Memeriksa koneksi…');
    const target = url.startsWith('http') ? url : `${window.location.origin}${url}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), CHECK_TIMEOUT_MS);
    try {
      // Fetch biasa: kode status HTTP bisa dibaca, tidak seperti mode no-cors (respons opaque).
      const res = await fetch(target, { method: 'GET', cache: 'no-store', signal: controller.signal });
      if (seq !== checkSeq.current) return;
      if (!res.ok) {
        let msg = `Gagal: HTTP ${res.status}${res.statusText ? ` ${res.statusText}` : ''}`;
        try {
          const data = await res.json();
          if (data && typeof data.error === 'string') msg = data.error;
        } catch { /* biarkan pesan bawaan */ }
        setStatus('error');
        setStatusMsg(msg);
        writeStatus(msg);
        const saved = readCache();
        if (saved) setCached(saved);
        return;
      }
      setStatus('ok');
      setStatusMsg('Tersambung');
      writeStatus('Tersambung');
      const html = await res.text().catch(() => '');
      if (seq !== checkSeq.current) return;
      if (html && /<html[\s>]|<!doctype html/i.test(html)) {
        const stored = writeCache(html);
        if (stored) setCached(stored);
      }
    } catch (err) {
      if (seq !== checkSeq.current) return;
      const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
      const msg = offline
        ? 'Luring: menggunakan data tersimpan'
        : `Tidak dapat menjangkau situs${err instanceof Error && err.name === 'AbortError' ? ' (waktu habis)' : ''}`;
      setStatus(offline ? 'offline' : 'error');
      setStatusMsg(msg);
      writeStatus(msg);
      const saved = readCache();
      if (saved) setCached(saved);
    } finally {
      clearTimeout(timer);
    }
  };

  useEffect(() => {
    if (baseUrl) void checkConnection(baseUrl);
  }, [baseUrl]);

  useEffect(() => {
    const onOffline = () => {
      checkSeq.current += 1;
      const msg = 'Luring: menggunakan data tersimpan';
      setStatus('offline');
      setStatusMsg(msg);
      writeStatus(msg);
      const saved = readCache();
      if (saved) setCached(saved);
    };
    const onOnline = () => {
      if (baseUrl) void checkConnection(baseUrl);
    };
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, [baseUrl]);

  const saveUrl = () => {
    const clean = baseInput.trim().replace(/\/$/, '');
    if (!clean) return;
    try { localStorage.setItem(STORAGE_KEY, clean); } catch { /* noop */ }
    if (clean === baseUrl) void checkConnection(clean);
    else setBaseUrl(clean);
  };

  // Muat daftar halaman dari situs yang dilayani lokal.
  useEffect(() => {
    if (!isLocal || !baseUrl) {
      setPages([]);
      return;
    }
    let active = true;
    setLoadingPages(true);
    setFolderError('');
    const target = `${window.location.origin}${baseUrl}?list=pages`;
    fetch(target)
      .then(async (r) => {
        if (!r.ok) {
          let msg = `Gagal memuat daftar halaman (HTTP ${r.status}).`;
          try {
            const data = await r.json();
            if (data && typeof data.error === 'string') msg = data.error;
          } catch { /* biarkan pesan bawaan */ }
          throw new Error(msg);
        }
        return r.json();
      })
      .then((data) => {
        if (!active) return;
        const list = Array.isArray(data) ? data.filter((x) => typeof x === 'string') : [];
        setPages(list);
        if (list.length && !list.includes(selectedPage)) {
          setSelectedPage(list.includes('index.html') ? 'index.html' : list[0]);
        }
      })
      .catch((err) => {
        if (!active) return;
        setPages([]);
        setFolderError(
          err instanceof TypeError
            ? 'Tidak dapat menghubungi server untuk memuat halaman situs Tiens.'
            : (err as Error).message || 'Gagal memuat daftar halaman situs Tiens.',
        );
      })
      .finally(() => {
        if (active) setLoadingPages(false);
      });
    return () => { active = false; };
  }, [baseUrl, isLocal, selectedPage]);

  const loadPage = async (page: string) => {
    if (!page) return;
    setSelectedPage(page);
    setLoadingPage(true);
    setPageMsg('');
    setAiPesan('');
    setAiButuhIzin(null);
    setAiKunci('');
    try {
      const target = isLocal
        ? `${window.location.origin}${baseUrl}/${page}`
        : `${baseUrl.replace(/\/$/, '')}/${page}`;
      const res = await fetch(target);
      if (!res.ok) {
        let msg = `HTTP ${res.status}`;
        try {
          const data = await res.json();
          if (data && typeof data.error === 'string') msg = data.error;
        } catch { /* biarkan pesan bawaan */ }
        throw new Error(msg);
      }
      const text = await res.text();
      let initial = text;
      try {
        const savedMap = JSON.parse(localStorage.getItem('tiens_edited_pages') || '{}');
        if (savedMap && typeof savedMap[page] === 'string') initial = savedMap[page];
      } catch { /* noop */ }
      setPageContent(text);
      setEditedContent(initial);
    } catch (err) {
      setPageMsg(`Gagal memuat halaman: ${(err as Error).message}`);
      setPageContent('');
      setEditedContent('');
    } finally {
      setLoadingPage(false);
    }
  };

  // Muat halaman awal saat daftar tersedia.
  useEffect(() => {
    if (isLocal && pages.length && !pageContent && !loadingPage) {
      void loadPage(selectedPage || pages[0]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pages, isLocal]);

  const downloadEdited = () => {
    if (!editedContent) return;
    const blob = new Blob([editedContent], { type: 'text/html; charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = selectedPage || 'halaman.html';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setPageMsg('Berkas HTML yang disunting diunduh ke perangkat.');
  };

  const saveEdited = () => {
    try {
      const savedMap = JSON.parse(localStorage.getItem('tiens_edited_pages') || '{}');
      const next = (savedMap && typeof savedMap === 'object') ? savedMap : {};
      next[selectedPage] = editedContent;
      localStorage.setItem('tiens_edited_pages', JSON.stringify(next));
      setPageMsg('Halaman disimpan di perangkat.');
    } catch {
      setPageMsg('Gagal menyimpan halaman di perangkat.');
    }
  };

  const resetEdited = () => {
    setEditedContent(pageContent);
    setPageMsg('Isi editor dikembalikan ke versi asli.');
  };

  const tanganiResponsAi = (data: ResponsAiTiens) => {
    if (data.ok && typeof data.html === 'string') {
      setEditedContent(data.html);
      setAiButuhIzin(null);
      setAiKunci('');
      setAiPesan(`${data.ringkasan || 'Teks halaman diperbarui.'} Perubahan hanya ada di editor; belum disimpan atau ditulis ke situs.`);
      return;
    }
    if (data.butuhIzin) {
      const pesan = data.error || 'Aksi ini butuh izin admin.';
      if (data.diizinkan) {
        setAiButuhIzin(null);
        setAiPesan(pesan);
      } else {
        setAiButuhIzin({ aksi: data.butuhIzin, pesan });
      }
      return;
    }
    setAiPesan(data.error || 'AI tidak mengubah halaman.');
  };

  const mintaEditTeksAi = async (kunci?: string) => {
    if (aiSibuk) return;
    const instruksi = aiInstruksi.trim();
    if (!instruksi) { setAiPesan('Tulis instruksi edit teks dulu.'); return; }
    if (!editedContent) { setAiPesan('Muat halaman dulu sebelum memakai AI.'); return; }
    setAiSibuk(true);
    setAiPesan('');
    try {
      const hasil = await postJson<ResponsAiTiens>(
        '/api/tiens-ai',
        { halaman: selectedPage, html: editedContent, instruksi, settings },
        undefined,
        120_000,
        kunci ? { 'x-tiens-admin-key': kunci } : undefined,
      );
      tanganiResponsAi(hasil);
    } catch (e) {
      const err = e as Error & { retryAfterMs?: number; data?: ResponsAiTiens };
      if (err.retryAfterMs) onQuota(err.retryAfterMs);
      if (err.data && (err.data.butuhIzin || err.data.error)) tanganiResponsAi(err.data);
      else setAiPesan(err.message || 'Permintaan AI gagal.');
    } finally {
      setAiSibuk(false);
    }
  };

  return (
    <section className="flex h-full min-h-0 flex-col bg-[#090B10]">
      <header className="border-b border-white/5 px-5 py-3">
        <h2 className="text-lg font-bold text-white">Studio Website Tiens</h2>
        <p className="mt-1 text-[11px] leading-relaxed text-zinc-500">
          Peluncur situs Tiens eksternal. Atur URL dasar, lalu buka situsnya. Untuk situs yang dilayani lokal, halaman dapat dilihat dan disunting.
        </p>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto p-4 space-y-4">
        <div className="space-y-2">
          <label className="text-xs text-zinc-300">URL dasar situs Tiens</label>
          <div className="flex gap-2">
            <input
              value={baseInput}
              onChange={(e) => setBaseInput(e.target.value)}
              placeholder="https://contoh.com/tiens"
              className="flex-1 rounded-lg border border-white/10 bg-black/30 px-3 py-1.5 text-xs text-zinc-200"
              aria-label="URL dasar situs Tiens"
            />
            <button type="button" onClick={saveUrl} className="btn btn-primary !py-1.5 text-xs">
              Simpan URL
            </button>
          </div>
          <div className="flex items-center gap-2 text-[11px]">
            <span className={`h-2 w-2 rounded-full ${status === 'ok' ? 'bg-emerald-400' : status === 'offline' ? 'bg-rose-400' : status === 'error' ? 'bg-amber-400' : 'bg-zinc-500'}`} />
            <span className="text-zinc-400">{status === 'checking' ? 'Memeriksa koneksi…' : statusMsg || 'Belum diperiksa'}</span>
          </div>
          {baseUrl && !(isLocal && folderError) && (
            <a href={`${baseUrl}/`} target="_blank" rel="noopener noreferrer" className="text-xs text-cyan-300">
              Buka website Tiens
            </a>
          )}
        </div>
        {(status === 'offline' || status === 'error') && cached && (
          <div className="space-y-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-[11px] text-amber-200">
            <p>
              {status === 'offline'
                ? 'Mode luring: menampilkan HTML tersimpan dari peramban.'
                : 'Situs gagal dimuat: menampilkan HTML tersimpan dari peramban.'}
            </p>
            <iframe
              title="Pratinjau HTML tersimpan Tiens"
              srcDoc={cached}
              sandbox=""
              className="h-64 w-full rounded border border-white/10 bg-white"
            />
          </div>
        )}

        {/* Penyunting halaman untuk situs yang dilayani lokal */}
        <div className="rounded-xl border border-white/5 bg-[#0F141E] p-3 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-white">Halaman situs Tiens</h3>
            {loadingPages && <span className="text-[10px] text-zinc-500">Memuat daftar…</span>}
          </div>
          {!isLocal && (
            <p className="text-[11px] text-zinc-500">
              Penyunting hanya tersedia untuk situs yang dilayani lokal (/api/tiens). Atur URL dasar ke jalur lokal untuk melihat dan menyunting halaman.
            </p>
          )}
          {isLocal && folderError && (
            <div role="alert" className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-100">
              <p className="font-medium text-amber-200">Situs Tiens lokal belum tersedia</p>
              <p className="mt-1 leading-relaxed">{folderError}</p>
              <p className="mt-1 leading-relaxed text-amber-200/80">
                Penyunting halaman nonaktif sampai folder situs tersedia di server. Setelah situs dipulihkan, muat ulang halaman ini.
              </p>
            </div>
          )}
          {isLocal && !folderError && !loadingPages && pages.length === 0 && (
            <p className="text-[11px] text-amber-200/90">
              Folder tiens-website/ belum berisi halaman HTML.
            </p>
          )}
          {isLocal && !folderError && pages.length > 0 && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={selectedPage}
                  onChange={(e) => void loadPage(e.target.value)}
                  aria-label="Pilih halaman website Tiens"
                  className="flex-1 min-w-[180px] rounded-lg border border-white/10 bg-black/30 px-3 py-1.5 text-xs text-zinc-200"
                >
                  {pages.length === 0 && <option value="">(tidak ada halaman)</option>}
                  {pages.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => void loadPage(selectedPage)}
                  disabled={loadingPage || !selectedPage}
                  className="btn btn-ghost !py-1.5 text-xs"
                >
                  {loadingPage ? 'Memuat…' : 'Muat halaman'}
                </button>
                <button
                  type="button"
                  onClick={() => setEditorMode(editorMode === 'preview' ? 'edit' : 'preview')}
                  className="btn btn-ghost !py-1.5 text-xs"
                >
                  {editorMode === 'preview' ? 'Sunting' : 'Pratinjau'}
                </button>
                <button
                  type="button"
                  onClick={saveEdited}
                  disabled={!editedContent}
                  className="btn btn-ghost !py-1.5 text-xs"
                >
                  Simpan
                </button>
                <button
                  type="button"
                  onClick={resetEdited}
                  className="btn btn-ghost !py-1.5 text-xs"
                >
                  Kembalikan
                </button>
                <button
                  type="button"
                  onClick={downloadEdited}
                  disabled={!editedContent}
                  className="btn btn-primary !py-1.5 text-xs"
                >
                  Unduh HTML
                </button>
              </div>
              {pageMsg && (
                <div className="rounded-lg border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-100">
                  {pageMsg}
                </div>
              )}
              <div className="space-y-2 rounded-xl border border-white/10 bg-black/20 p-3">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-3.5 w-3.5 text-cyan-300" />
                  <h4 className="text-xs font-semibold text-zinc-100">AI edit teks halaman aktif</h4>
                </div>
                <p className="text-[10.5px] leading-relaxed text-zinc-500">
                  AI hanya mengubah teks pada halaman aktif ({selectedPage}) di editor. AI tidak menambah blok, tidak mengubah halaman lain, dan tidak menulis ke situs tanpa izin admin.
                </p>
                <div className="flex flex-wrap gap-2">
                  <input
                    value={aiInstruksi}
                    onChange={(e) => setAiInstruksi(e.target.value)}
                    placeholder="Contoh: Perhalus kalimat judul dan deskripsi produk"
                    aria-label="Instruksi edit teks AI"
                    className="min-w-[200px] flex-1 rounded-lg border border-white/10 bg-black/30 px-3 py-1.5 text-xs text-zinc-200"
                    disabled={aiSibuk}
                  />
                  <button
                    type="button"
                    onClick={() => void mintaEditTeksAi()}
                    disabled={aiSibuk || !aiInstruksi.trim() || !editedContent}
                    className="btn btn-primary !py-1.5 text-xs disabled:opacity-40"
                  >
                    {aiSibuk ? 'Memproses…' : 'Edit teks dengan AI'}
                  </button>
                </div>
                {aiPesan && (
                  <p role="status" className="rounded-lg border border-cyan-500/20 bg-cyan-500/10 px-3 py-2 text-[11px] text-cyan-100">
                    {aiPesan}
                  </p>
                )}
                {aiButuhIzin && (
                  <div role="alert" className="space-y-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-100">
                    <p className="font-medium text-amber-200">Perlu izin admin untuk {LABEL_AKSI_TIENS_AI[aiButuhIzin.aksi]}</p>
                    <p className="leading-relaxed">{aiButuhIzin.pesan}</p>
                    <div className="flex flex-wrap gap-2">
                      <input
                        type="password"
                        value={aiKunci}
                        onChange={(e) => setAiKunci(e.target.value)}
                        placeholder="Kunci izin admin (TIENS_ADMIN_KEY)"
                        aria-label="Kunci izin admin"
                        className="min-w-[180px] flex-1 rounded-lg border border-white/10 bg-black/30 px-3 py-1.5 text-xs text-zinc-200"
                        disabled={aiSibuk}
                      />
                      <button
                        type="button"
                        onClick={() => void mintaEditTeksAi(aiKunci)}
                        disabled={aiSibuk || !aiKunci.trim()}
                        className="btn btn-ghost !py-1.5 text-xs disabled:opacity-40"
                      >
                        Kirim izin admin
                      </button>
                      <button
                        type="button"
                        onClick={() => { setAiButuhIzin(null); setAiKunci(''); }}
                        className="btn btn-ghost !py-1.5 text-xs"
                      >
                        Batal
                      </button>
                    </div>
                  </div>
                )}
              </div>
              <div className="grid min-h-[320px] gap-3 lg:grid-cols-2">
                <div className="flex min-h-[320px] flex-col overflow-hidden rounded-lg border border-white/5 bg-[#070A10]">
                  <div className="border-b border-white/5 px-3 py-2 text-[10px] text-zinc-500">
                    {editorMode === 'edit' ? 'Editor HTML' : 'Sumber HTML'} · {selectedPage}
                  </div>
                  <textarea
                    value={editedContent}
                    onChange={(e) => setEditedContent(e.target.value)}
                    aria-label="Editor HTML halaman Tiens"
                    className="min-h-0 flex-1 resize-none bg-[#070A10] px-3 py-2 font-mono text-[12px] leading-5 text-zinc-200 outline-none"
                    spellCheck={false}
                  />
                </div>
                <div className="flex min-h-[320px] flex-col overflow-hidden rounded-lg border border-white/5 bg-white">
                  <div className="border-b border-zinc-200 px-3 py-2 text-[10px] text-zinc-600">
                    Pratinjau halaman
                  </div>
                  <iframe
                    title="Pratinjau halaman Tiens"
                    srcDoc={editedContent || pageContent}
                    sandbox="allow-scripts"
                    className="min-h-0 flex-1 w-full bg-white"
                  />
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}