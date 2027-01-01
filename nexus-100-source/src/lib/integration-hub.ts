/** Hub integrasi utama yang menghubungkan semua modul aplikasi. */

import { vaultStatus } from './secret-vault';
import { busSendResult } from './studio-data-bus';
import { vaultSave } from './vault-integration';
import { laporkanGagalSimpan } from './store';
import { emitModuleEvent } from './module-event-bus';
import { shareStudioData } from './studio-sync-hub';
import { syncStudioToExternal, processSyncQueue } from './external-service-sync';

export interface IntegrationStatus {
  vault: 'none' | 'locked' | 'unlocked';
  busActive: boolean;
  studioConnections: number;
  lastSync: number | null;
  pendingSyncs: number;
}

/** Dapatkan status integrasi keseluruhan */
export function getIntegrationStatus(): IntegrationStatus {
  const vault = vaultStatus();
  let connections: any[] = [];
  let pendingSyncs = 0;
  try {
    const raw = localStorage.getItem('superai.studio-connections.v1');
    connections = raw ? JSON.parse(raw) : [];
    const queueRaw = localStorage.getItem('superai.sync-queue.v1');
    const queue = queueRaw ? JSON.parse(queueRaw) : [];
    pendingSyncs = queue.length;
  } catch (e) {
    laporkanGagalSimpan('Status integrasi', e);
  }

  return {
    vault,
    busActive: true,
    studioConnections: connections.length,
    lastSync: connections.reduce((max: number, c: any) => Math.max(max, c.lastSync || 0), 0) || null,
    pendingSyncs
  };
}

/** Sinkronkan hasil studio ke semua layanan yang terhubung */
export async function syncStudioEverywhere(studio: string, data: any): Promise<void> {
  if (typeof window === 'undefined') return;

  try {
    await busSendResult(studio, data);
  } catch (e) {
    laporkanGagalSimpan('Sinkron studio ke bus', e);
  }

  try {
    await vaultSave(`studio:${studio}`, data);
  } catch (e) {
    laporkanGagalSimpan('Simpan vault studio', e);
  }

  try {
    emitModuleEvent('studio:result-saved', studio, { data });
  } catch {
    // Abaikan
  }
}

/** Cek apakah vault terbuka dan siap digunakan */
export function isVaultReady(): boolean {
  return vaultStatus() === 'unlocked';
}

/** Inisialisasi integrasi saat app dimulai */
export function initIntegration(): void {
  if (typeof window === 'undefined') return;

  // Proses antrean sinkronisasi yang tertunda
  processSyncQueue().catch(() => {});

  // Dengarkan event vault untuk re-sync
  if (typeof window.addEventListener === 'function') {
    window.addEventListener('superai:vault-changed', () => {
      processSyncQueue().catch(() => {});
    });
  }
}