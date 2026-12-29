/**
 * Pemeriksaan kesehatan saat aplikasi mulai: penyedia AI, kuota gratis, dan penyimpanan.
 * Tujuannya mencegah kejutan kehilangan data — pengguna diberi tahu lebih awal bila
 * penyimpanan hampir penuh atau penyedia/kuota sedang bermasalah.
 */
import { fetchStatus } from './client';
import { LS_BUDGET, formatBytes, measureStorage } from './storage-meter';
import type { Settings } from './types';

export type StartupCheckKind = 'providers' | 'quota' | 'storage';

export interface StartupCheck {
  kind: StartupCheckKind;
  level: 'ok' | 'warning' | 'error';
  message: string;
}

export interface StartupReport {
  at: number;
  checks: StartupCheck[];
  /** Hanya pemeriksaan yang perlu perhatian. */
  warnings: StartupCheck[];
}

function storageProbe(): string | null {
  try {
    const key = 'superai.probe.v1';
    localStorage.setItem(key, 'ok');
    const read = localStorage.getItem(key);
    localStorage.removeItem(key);
    return read === 'ok' ? null : 'Penyimpanan perangkat tidak bisa dibaca kembali.';
  } catch (e) {
    const sebab = e instanceof Error ? e.name : 'kesalahan tidak dikenal';
    return `Penyimpanan perangkat tidak bisa ditulis (${sebab}). Data baru tidak akan tersimpan.`;
  }
}

export async function runStartupHealth(settings: Settings): Promise<StartupReport> {
  const checks: StartupCheck[] = [];

  // 1) Penyimpanan lokal.
  const probeError = storageProbe();
  let storageWarning: StartupCheck | null = null;
  if (probeError) {
    checks.push({ kind: 'storage', level: 'error', message: probeError });
  } else {
    const meter = await measureStorage();
    if (meter.level === 'kritis') {
      storageWarning = {
        kind: 'storage',
        level: 'error',
        message: `Penyimpanan hampir penuh: ${formatBytes(meter.localBytes)} dari ${formatBytes(LS_BUDGET)} (${meter.percent}%). Data baru bisa gagal tersimpan — ekspor profil lalu hapus pos terbesar di Pengaturan.`,
      };
      checks.push(storageWarning);
    } else if (meter.level === 'perhatian') {
      storageWarning = {
        kind: 'storage',
        level: 'warning',
        message: `Penyimpanan sudah ${meter.percent}% terisi (${formatBytes(meter.localBytes)} dari ${formatBytes(LS_BUDGET)}). Ekspor profil sebagai cadangan sebelum menambah proyek baru.`,
      };
      checks.push(storageWarning);
    } else {
      checks.push({ kind: 'storage', level: 'ok', message: `Penyimpanan aman (${meter.percent}% terisi).` });
    }
  }

  // 2) Penyedia AI dan 3) kuota gratis — keduanya dari /api/status.
  let status: Awaited<ReturnType<typeof fetchStatus>> | null = null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    status = await fetchStatus(settings, ctrl.signal);
  } catch {
    status = null;
  } finally {
    clearTimeout(timer);
  }

  if (!status) {
    checks.push({
      kind: 'providers',
      level: 'warning',
      message: 'Status penyedia AI tidak bisa diperiksa saat ini. Aplikasi akan mencoba penyedia saat Anda mengirim permintaan.',
    });
    checks.push({ kind: 'quota', level: 'ok', message: 'Kuota tidak bisa diperiksa karena status belum tersedia.' });
  } else {
    const active = Object.entries(status.providers ?? {}).filter(([, p]) => p.active).map(([, p]) => p.label);
    if (!active.length) {
      checks.push({
        kind: 'providers',
        level: 'warning',
        message: 'Belum ada penyedia AI yang aktif. Pilih penyedia di Pengaturan atau nyalakan Ollama/LM Studio.',
      });
    } else {
      checks.push({ kind: 'providers', level: 'ok', message: `Penyedia siap: ${active.slice(0, 3).join(', ')}.` });
    }

    const textMs = status.gate?.text ?? 0;
    const imageMs = status.gate?.image ?? 0;
    if (textMs >= 30_000 || imageMs >= 60_000) {
      checks.push({
        kind: 'quota',
        level: 'warning',
        message: `Antrean kuota gratis sedang padat (teks ${Math.ceil(textMs / 1000)}s, gambar ${Math.ceil(imageMs / 1000)}s). Tunggu atau pakai penyedia lokal/kunci sendiri.`,
      });
    } else {
      checks.push({ kind: 'quota', level: 'ok', message: 'Kuota gratis tersedia.' });
    }
  }

  return { at: Date.now(), checks, warnings: checks.filter((c) => c.level !== 'ok') };
}
