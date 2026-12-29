'use client';

import { useCallback, useEffect, useState } from 'react';
import { Check, ChevronDown, ExternalLink, Link2, PlugZap, Trash2, X } from 'lucide-react';
import {
  CONNECTION_DEFS,
  type ConnectionId,
  type ConnectionRecord,
  type ConnectionsMap,
  beginOAuth,
  clearConnection,
  connectionSummary,
  isConnectionReady,
  loadConnections,
  oauthRedirectUri,
  patchConnection,
} from '@/lib/connections';

interface Fields {
  clientId: string;
  clientSecret: string;
  token: string;
  webhookUrl: string;
  link: string;
  label: string;
}

const EMPTY_FIELDS: Fields = {
  clientId: '',
  clientSecret: '',
  token: '',
  webhookUrl: '',
  link: '',
  label: '',
};

type Note = { kind: 'ok' | 'err'; text: string };

function fieldsFromRecord(rec?: ConnectionRecord): Fields {
  return {
    clientId: rec?.clientId ?? '',
    clientSecret: rec?.clientSecret ?? '',
    token: rec?.token ?? '',
    webhookUrl: rec?.webhookUrl ?? '',
    link: rec?.link ?? '',
    label: rec?.label ?? rec?.account ?? '',
  };
}

export default function ConnectionsPanel({ profileId }: { profileId?: string }) {
  const [connections, setConnections] = useState<ConnectionsMap>({});
  const [fields, setFields] = useState<Record<ConnectionId, Fields>>(() => {
    const out = {} as Record<ConnectionId, Fields>;
    for (const def of CONNECTION_DEFS) out[def.id] = { ...EMPTY_FIELDS };
    return out;
  });
  const [expanded, setExpanded] = useState<ConnectionId | null>(null);
  const [note, setNote] = useState<Note | null>(null);

  const refresh = useCallback(() => {
    const loaded = loadConnections(profileId);
    setConnections(loaded);
    const next = {} as Record<ConnectionId, Fields>;
    for (const def of CONNECTION_DEFS) next[def.id] = fieldsFromRecord(loaded[def.id]);
    setFields(next);
  }, [profileId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Pesan dari jendela OAuth (popup) setelah otorisasi selesai atau gagal.
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as { type?: string; ok?: boolean; message?: string } | null;
      if (!data || data.type !== 'superai-oauth-result') return;
      refresh();
      setNote({
        kind: data.ok ? 'ok' : 'err',
        text: data.message || (data.ok ? 'Akun berhasil dihubungkan.' : 'Koneksi OAuth gagal.'),
      });
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [refresh]);

  const updateField = (id: ConnectionId, key: keyof Fields, value: string) => {
    setFields((prev) => ({ ...prev, [id]: { ...prev[id], [key]: value } }));
  };

  const save = (id: ConnectionId, patch: Partial<ConnectionRecord>, okText: string) => {
    const saved = patchConnection(id, { ...patch, connectedAt: Date.now() }, profileId);
    refresh();
    setNote(
      saved
        ? { kind: 'ok', text: okText }
        : { kind: 'err', text: 'Gagal menyimpan: penyimpanan peramban penuh atau diblokir.' },
    );
  };

  const startOAuth = (id: ConnectionId) => {
    const def = CONNECTION_DEFS.find((d) => d.id === id);
    if (!def?.oauth) return;
    const f = fields[id];
    setNote(null);
    try {
      const url = beginOAuth(id, f.clientId, f.clientSecret, profileId);
      const popup = window.open(url, 'superai-oauth', 'width=640,height=720,scrollbars=yes,resizable=yes');
      if (!popup) window.location.href = url;
      setNote({ kind: 'ok', text: `Jendela otorisasi ${def.name} dibuka. Selesaikan login, lalu kembali ke aplikasi ini.` });
    } catch (e) {
      setNote({ kind: 'err', text: e instanceof Error ? e.message : 'Gagal memulai OAuth.' });
    }
  };

  const saveToken = (id: ConnectionId) => {
    const f = fields[id];
    if (!f.token.trim()) return setNote({ kind: 'err', text: 'Isi token/API key terlebih dahulu.' });
    save(
      id,
      { token: f.token.trim(), label: f.label.trim() || undefined, method: 'token' },
      'Token tersimpan di perangkat ini.',
    );
  };

  const saveWebhook = (id: ConnectionId) => {
    const f = fields[id];
    if (!f.webhookUrl.trim()) return setNote({ kind: 'err', text: 'Isi URL webhook terlebih dahulu.' });
    save(id, { webhookUrl: f.webhookUrl.trim(), method: 'webhook' }, 'Webhook tersimpan di perangkat ini.');
  };

  const testWebhook = async (id: ConnectionId) => {
    const f = fields[id];
    const url = f.webhookUrl.trim();
    if (!url) return setNote({ kind: 'err', text: 'Isi URL webhook terlebih dahulu.' });
    setNote(null);
    try {
      const res = await fetch('/api/connections/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          service: 'webhook',
          connection: { webhookUrl: url, method: 'webhook' },
          studio: 'test',
          title: 'Uji webhook SuperAI Studio',
          brief: 'Pengujian koneksi webhook',
          fileName: 'uji-webhook.md',
          mime: 'text/markdown',
          content: '# Uji webhook\nPayload uji dari SuperAI Studio.',
        }),
      });
      if (res.ok) {
        setNote({ kind: 'ok', text: 'Webhook OK (HTTP ' + res.status + '): endpoint menerima payload.' });
      } else {
        setNote({ kind: 'err', text: 'Webhook gagal (HTTP ' + res.status + '): endpoint menolak payload.' });
      }
    } catch (e) {
      setNote({ kind: 'err', text: 'Webhook gagal: ' + (e instanceof Error ? e.message : 'tidak dapat menghubungi endpoint.') });
    }
  };

  const saveLink = (id: ConnectionId) => {
    const f = fields[id];
    if (!f.link.trim()) return setNote({ kind: 'err', text: 'Isi tautan terlebih dahulu.' });
    save(id, { link: f.link.trim(), label: f.label.trim() || undefined }, 'Tautan layanan tersimpan.');
  };

  const disconnect = (id: ConnectionId) => {
    if (!window.confirm('Putuskan koneksi layanan ini dari profil aktif?')) return;
    const saved = clearConnection(id, profileId);
    refresh();
    setNote(
      saved
        ? { kind: 'ok', text: 'Koneksi diputuskan.' }
        : { kind: 'err', text: 'Gagal memutus koneksi: penyimpanan peramban penuh atau diblokir.' },
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
            <PlugZap className="h-4 w-4 text-cyan-300" /> Koneksi layanan eksternal
          </h3>
          <p className="mt-1 text-[11px] leading-relaxed text-zinc-500">
            Hubungkan GitHub, Notion, Slack, Google Drive/Workspace, atau webhook. Kredensial disimpan di profil aktif browser ini
            dan dipakai oleh semua studio untuk menyimpan/mengirim hasil.
          </p>
        </div>
        {note && (
          <button
            type="button"
            onClick={() => setNote(null)}
            className="rounded p-1 text-zinc-500 hover:bg-white/10 hover:text-zinc-300"
            title="Tutup pesan"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {note && (
        <p className={`rounded-xl px-3 py-2 text-[11px] ${note.kind === 'ok' ? 'bg-emerald-500/10 text-emerald-300' : 'bg-rose-500/10 text-rose-300'}`}>
          {note.text}
        </p>
      )}

      <div className="grid gap-2">
        {CONNECTION_DEFS.map((def) => {
          const rec = connections[def.id];
          const ready = isConnectionReady(rec);
          const isOpen = expanded === def.id;
          const f = fields[def.id] ?? EMPTY_FIELDS;
          return (
            <div key={def.id} className="rounded-2xl border border-white/10 bg-white/[0.02] p-3">
              <button
                type="button"
                onClick={() => setExpanded(isOpen ? null : def.id)}
                className="flex w-full items-start gap-3 text-left"
              >
                <span className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${ready ? 'bg-emerald-400' : 'bg-zinc-600'}`} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-zinc-100">{def.name}</span>
                  <span className="block text-[11px] text-zinc-500">{def.description}</span>
                  <span className={`mt-1 block text-[11px] ${ready ? 'text-emerald-300/90' : 'text-zinc-600'}`}>
                    {connectionSummary(rec)}
                  </span>
                </span>
                <ChevronDown className={`h-4 w-4 shrink-0 text-zinc-500 transition ${isOpen ? 'rotate-180' : ''}`} />
              </button>

              {isOpen && (
                <div className="mt-3 space-y-3 border-t border-white/10 pt-3">
                  {def.id === 'google-drive' && (
                    <div className="space-y-1.5 rounded-xl border border-sky-500/20 bg-sky-500/5 p-3 text-[11px] leading-relaxed text-zinc-300">
                      <div className="text-xs font-semibold text-sky-200">Checklist Google Drive (bila OAuth belum siap)</div>
                      <ol className="list-decimal space-y-1 pl-4">
                        <li>Buka Google Cloud Console → APIs &amp; Services → Credentials, lalu aktifkan Google Drive API.</li>
                        <li>Buat OAuth client ID jenis Web application.</li>
                        <li>Tambahkan Redirect URI: <span className="font-mono text-zinc-100">{oauthRedirectUri()}</span></li>
                        <li>Salin Client ID dan Client Secret ke kolom di bawah, lalu tekan Hubungkan via OAuth.</li>
                        <li>Belum ada kredensial? Pakai tombol <strong>Unduh untuk Drive</strong> di bar Kirim hasil studio, lalu unggah berkasnya lewat drive.google.com → Baru → Unggah berkas.</li>
                      </ol>
                    </div>
                  )}
                  {def.oauth && (
                    <div className="space-y-2 rounded-xl border border-white/10 bg-black/20 p-3">
                      <div className="text-xs font-semibold text-zinc-200">OAuth resmi</div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        <label className="block text-xs text-zinc-400">
                          Client ID
                          <input
                            value={f.clientId}
                            onChange={(e) => updateField(def.id, 'clientId', e.target.value)}
                            placeholder="Client ID dari konsol layanan"
                            className="input mt-1 font-mono text-xs"
                            spellCheck={false}
                          />
                        </label>
                        <label className="block text-xs text-zinc-400">
                          Client Secret
                          <input
                            type="password"
                            value={f.clientSecret}
                            onChange={(e) => updateField(def.id, 'clientSecret', e.target.value)}
                            placeholder="Client Secret"
                            className="input mt-1 font-mono text-xs"
                            spellCheck={false}
                          />
                        </label>
                      </div>
                      <button
                        type="button"
                        onClick={() => startOAuth(def.id)}
                        disabled={!f.clientId.trim() || !f.clientSecret.trim()}
                        className="btn btn-ghost text-xs disabled:opacity-50"
                      >
                        <ExternalLink className="h-3.5 w-3.5" /> Hubungkan via OAuth
                      </button>
                      <p className="text-[10.5px] text-zinc-600">
                        Redirect URI yang harus didaftarkan: <span className="font-mono">{oauthRedirectUri()}</span>
                      </p>
                    </div>
                  )}

                  {def.supportsToken !== false && def.tokenLabel && (
                    <div className="space-y-2 rounded-xl border border-white/10 bg-black/20 p-3">
                      <div className="text-xs font-semibold text-zinc-200">Token / API key</div>
                      <label className="block text-xs text-zinc-400">
                        {def.tokenLabel}
                        <input
                          type="password"
                          value={f.token}
                          onChange={(e) => updateField(def.id, 'token', e.target.value)}
                          placeholder={def.tokenPlaceholder}
                          className="input mt-1 font-mono text-xs"
                          spellCheck={false}
                        />
                      </label>
                      <label className="block text-xs text-zinc-400">
                        Nama akun/label (opsional)
                        <input
                          value={f.label}
                          onChange={(e) => updateField(def.id, 'label', e.target.value)}
                          placeholder="mis. akun GitHub utama"
                          className="input mt-1 text-xs"
                        />
                      </label>
                      <div className="flex flex-wrap items-center gap-2">
                        <button type="button" onClick={() => saveToken(def.id)} disabled={!f.token.trim()} className="btn btn-ghost text-xs disabled:opacity-50">
                          <Check className="h-3.5 w-3.5" /> Simpan token
                        </button>
                        {def.tokenUrl && (
                          <a href={def.tokenUrl} target="_blank" rel="noopener noreferrer" className="btn btn-ghost text-xs">
                            <ExternalLink className="h-3.5 w-3.5" /> Buat token
                          </a>
                        )}
                      </div>
                    </div>
                  )}

                  {def.supportsWebhook && (
                    <div className="space-y-2 rounded-xl border border-white/10 bg-black/20 p-3">
                      <div className="text-xs font-semibold text-zinc-200">Webhook / HTTP API</div>
                      <label className="block text-xs text-zinc-400">
                        URL webhook
                        <input
                          value={f.webhookUrl}
                          onChange={(e) => updateField(def.id, 'webhookUrl', e.target.value)}
                          placeholder={def.webhookPlaceholder || 'https://...'}
                          className="input mt-1 font-mono text-xs"
                          spellCheck={false}
                        />
                      </label>
                      <button type="button" onClick={() => saveWebhook(def.id)} disabled={!f.webhookUrl.trim()} className="btn btn-ghost text-xs disabled:opacity-50">
                        <Check className="h-3.5 w-3.5" /> Simpan webhook
                      </button>
                      <button type="button" onClick={() => testWebhook(def.id)} disabled={!f.webhookUrl.trim()} className="btn btn-ghost text-xs disabled:opacity-50">
                        <Check className="h-3.5 w-3.5" /> Uji webhook
                      </button>
                    </div>
                  )}

                  {def.id !== 'webhook' && (
                    <div className="space-y-2 rounded-xl border border-white/10 bg-black/20 p-3">
                      <div className="text-xs font-semibold text-zinc-200">Tautan layanan (opsional)</div>
                      <label className="block text-xs text-zinc-400">
                        URL
                        <input
                          value={f.link}
                          onChange={(e) => updateField(def.id, 'link', e.target.value)}
                          placeholder="https://..."
                          className="input mt-1 font-mono text-xs"
                          spellCheck={false}
                        />
                      </label>
                      <button type="button" onClick={() => saveLink(def.id)} disabled={!f.link.trim()} className="btn btn-ghost text-xs disabled:opacity-50">
                        <Link2 className="h-3.5 w-3.5" /> Simpan tautan
                      </button>
                    </div>
                  )}

                  {ready && (
                    <button
                      type="button"
                      onClick={() => disconnect(def.id)}
                      className="btn text-xs text-rose-300 hover:bg-rose-500/10"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Putuskan koneksi
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
