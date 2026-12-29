/**
 * Pengiriman email kode lisensi Pro lewat Resend HTTP API (tanpa SDK).
 * Atur RESEND_API_KEY dan LICENSE_FROM_EMAIL di .env.local server.
 * Bila kunci belum ada, pengiriman gagal dengan pesan jelas dan kode tetap aman di riwayat
 * transaksi server (bisa dikirim ulang lewat endpoint admin).
 */
import type { LicenseEmailInput, LicenseEmailResult } from './payment';

const RESEND_ENDPOINT = 'https://api.resend.com/emails';

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

export function resendConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

export function licenseEmailFrom(): string {
  return process.env.LICENSE_FROM_EMAIL?.trim() || 'SuperAI Studio <onboarding@resend.dev>';
}

function formatRupiah(amount: number): string {
  return `Rp${Math.max(0, Math.round(amount)).toLocaleString('id-ID')}`;
}

export function licenseEmailText(input: LicenseEmailInput): string {
  return [
    `Halo ${input.name || 'Pelanggan Pro'},`,
    '',
    'Pembayaran Anda untuk SuperAI Studio Pro sudah kami terima.',
    `Order ID   : ${input.orderId}`,
    `Nominal    : ${formatRupiah(input.amount)}`,
    `Berlaku s.d.: ${input.expiresAt} (23:59 UTC)`,
    '',
    'Kode lisensi Pro Anda:',
    input.code,
    '',
    'Cara mengaktifkan:',
    '1. Buka SuperAI Studio, lalu masuk ke Pengaturan → Paket Gratis & Pro.',
    '2. Tempel kode lisensi di kolom yang tersedia.',
    '3. Tekan "Aktifkan lisensi Pro".',
    '',
    'Simpan email ini dan jangan bagikan kode lisensi ke orang lain.',
    'Jika kode tidak berfungsi, balas email ini dengan menyertakan Order ID di atas.',
    '',
    'Salam,',
    'SuperAI Studio',
  ].join('\n');
}

export function licenseEmailHtml(input: LicenseEmailInput): string {
  const name = escapeHtml(input.name || 'Pelanggan Pro');
  const order = escapeHtml(input.orderId);
  const code = escapeHtml(input.code);
  const expires = escapeHtml(input.expiresAt);
  return `<!doctype html><html lang="id"><body style="margin:0;background:#f1f5f9;font-family:system-ui,-apple-system,'Segoe UI',Arial,sans-serif;color:#0f172a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #cbd5e1;border-radius:16px;padding:28px">
<tr><td>
<h1 style="margin:0 0 8px;font-size:22px;line-height:1.25">Lisensi Pro SuperAI Studio</h1>
<p style="margin:0 0 16px;font-size:15px;line-height:1.6">Halo ${name}, pembayaran Anda sudah kami terima. Terima kasih sudah mendukung pengembangan SuperAI Studio.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;line-height:1.6;margin:0 0 16px">
<tr><td style="color:#475569;padding:2px 0">Order ID</td><td style="text-align:right;font-weight:600">${order}</td></tr>
<tr><td style="color:#475569;padding:2px 0">Nominal</td><td style="text-align:right;font-weight:600">${escapeHtml(formatRupiah(input.amount))}</td></tr>
<tr><td style="color:#475569;padding:2px 0">Berlaku sampai</td><td style="text-align:right;font-weight:600">${expires} (23:59 UTC)</td></tr>
</table>
<div style="background:#0f172a;color:#ffffff;border-radius:12px;padding:16px;text-align:center;margin:0 0 18px">
<div style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#94a3b8;margin-bottom:6px">Kode lisensi Pro</div>
<code style="font-family:ui-monospace,Consolas,monospace;font-size:14px;word-break:break-all;line-height:1.6">${code}</code>
</div>
<h2 style="font-size:15px;margin:0 0 6px">Cara mengaktifkan</h2>
<ol style="margin:0 0 16px;padding-left:20px;font-size:14px;line-height:1.7">
<li>Buka SuperAI Studio, lalu masuk ke <b>Pengaturan → Paket Gratis &amp; Pro</b>.</li>
<li>Tempel kode lisensi di kolom yang tersedia.</li>
<li>Tekan <b>Aktifkan lisensi Pro</b>.</li>
</ol>
<p style="margin:0 0 8px;font-size:13px;line-height:1.6;color:#475569">Kuota AI Pro 500 permintaan/hari dan ekspor Word/PDF langsung terbuka setelah aktivasi.</p>
<p style="margin:0;font-size:12px;line-height:1.6;color:#64748b">Simpan email ini dan jangan bagikan kode lisensi. Jika kode tidak berfungsi, balas email ini dengan menyertakan Order ID di atas.</p>
</td></tr></table>
<p style="margin:12px 0 0;font-size:11px;color:#94a3b8">Email otomatis dari SuperAI Studio.</p>
</td></tr></table></body></html>`;
}

export async function sendLicenseEmail(
  input: LicenseEmailInput,
  fetchImpl: typeof fetch = fetch,
): Promise<LicenseEmailResult> {
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) {
    return { ok: false, error: 'RESEND_API_KEY belum diatur di server; email lisensi tidak terkirim.' };
  }
  const to = input.to.trim();
  if (!to) return { ok: false, error: 'Email pembeli kosong.' };
  try {
    const res = await fetchImpl(RESEND_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: licenseEmailFrom(),
        to: [to],
        subject: `Kode Lisensi Pro SuperAI Studio — ${input.orderId}`,
        text: licenseEmailText(input),
        html: licenseEmailHtml(input),
      }),
      signal: AbortSignal.timeout(15_000),
    });
    const data = (await res.json().catch(() => ({}))) as { id?: unknown; message?: unknown; error?: unknown };
    if (!res.ok) {
      const detail = typeof data.message === 'string' ? data.message : typeof data.error === 'string' ? data.error : `HTTP ${res.status}`;
      return { ok: false, error: `Resend menolak email: ${detail}`.slice(0, 300) };
    }
    return { ok: true, messageId: typeof data.id === 'string' ? data.id : '' };
  } catch (e) {
    const err = e as Error;
    return { ok: false, error: `Email gagal dikirim: ${err.message || 'galat jaringan'}`.slice(0, 300) };
  }
}
