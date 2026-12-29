'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { clearPendingOAuth, patchConnection, readPendingOAuth } from '@/lib/connections';

export default function OAuthCallbackPage() {
  const [message, setMessage] = useState('Memproses koneksi OAuth…');
  const [kind, setKind] = useState<'ok' | 'err'>('ok');

  useEffect(() => {
    let active = true;
    const selesai = (status: 'ok' | 'err', text: string, service?: string) => {
      if (!active) return;
      setKind(status);
      setMessage(text);
      if (window.opener) {
        window.opener.postMessage(
          { type: 'superai-oauth-result', ok: status === 'ok', service, message: text },
          window.location.origin,
        );
      }
    };

    const run = async () => {
      const params = new URLSearchParams(window.location.search);
      const error = params.get('error');
      const errorDesc = params.get('error_description');
      const code = params.get('code') ?? '';
      const state = params.get('state') ?? '';
      const pending = state ? readPendingOAuth(state) : undefined;
      if (error) {
        if (state) clearPendingOAuth(state);
        selesai('err', `Otorisasi ditolak: ${errorDesc || error}`, pending?.service);
        return;
      }
      if (!pending) {
        selesai('err', 'Sesi OAuth tidak ditemukan atau sudah kedaluwarsa. Tutup jendela ini lalu coba hubungkan lagi.');
        return;
      }
      if (!code) {
        clearPendingOAuth(state);
        selesai('err', 'Kode otorisasi tidak dikirim oleh layanan.', pending.service);
        return;
      }
      try {
        const res = await fetch('/api/oauth/exchange', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            service: pending.service,
            code,
            clientId: pending.clientId,
            clientSecret: pending.clientSecret,
            redirectUri: pending.redirectUri,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
          accessToken?: string;
          refreshToken?: string;
          expiresIn?: number;
          account?: string;
        };
        if (!res.ok || !data.ok || !data.accessToken) {
          selesai('err', data.error || `OAuth gagal (HTTP ${res.status}).`, pending.service);
          return;
        }
        const saved = patchConnection(
          pending.service,
          {
            token: data.accessToken,
            refreshToken: data.refreshToken || undefined,
            clientId: pending.clientId,
            clientSecret: pending.clientSecret,
            method: 'oauth',
            account: data.account || undefined,
            connectedAt: Date.now(),
            expiresAt: data.expiresIn ? Date.now() + data.expiresIn * 1000 : undefined,
          },
          pending.profileId,
        );
        clearPendingOAuth(state);
        if (!saved) {
          selesai('err', 'Akun diotorisasi, tetapi token gagal disimpan di peramban ini. Penyimpanan mungkin penuh atau diblokir.', pending.service);
          return;
        }
        const okText = `Akun ${data.account ? `${data.account} ` : ''}berhasil dihubungkan.`;
        selesai('ok', window.opener ? `${okText} Jendela ini akan menutup sendiri.` : okText, pending.service);
        if (window.opener) setTimeout(() => window.close(), 700);
      } catch (e) {
        selesai('err', e instanceof Error ? e.message : 'Gagal menghubungi server lokal.', pending.service);
      }
    };
    void run();
    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#090B10] p-6 text-slate-200">
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-white/[0.03] p-6 text-center">
        <h1 className="text-lg font-bold text-white">Koneksi layanan eksternal</h1>
        <p className={`mt-3 text-sm leading-relaxed ${kind === 'ok' ? 'text-emerald-300' : 'text-rose-300'}`}>{message}</p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          <Link
            href="/?tab=settings"
            className="rounded-xl bg-white/10 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-white/20"
          >
            Kembali ke aplikasi
          </Link>
          <button
            type="button"
            onClick={() => window.close()}
            className="rounded-xl bg-white/5 px-4 py-2 text-xs font-semibold text-slate-400 hover:bg-white/10"
          >
            Tutup jendela
          </button>
        </div>
      </div>
    </main>
  );
}
