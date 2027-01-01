/** Hub integrasi utama yang menghubungkan semua modul aplikasi.
 * Menyediakan satu titik masuk untuk koordinasi antar modul:
 * - Vault (brankas) ↔ Conversation (riwayat)
 * - Vault ↔ Offline Queue (antrean)
 * - Studio Data Bus (antar studio)
 * - Studio ↔ External Services (GitHub, Notion, dll.)
 * - Settings ↔ Vault (pengaturan sensitif)
 */

import { vaultStatus } from './secret-vault';
import { busSendResult } from './studio-data-bus';
import { vaultSave } from './vault-integration';

export interface IntegrationStatus {
  vault: 'none' | 'locked' | 'unlocked';
  busActive: boolean;
  studioConnections: number;
  lastSync: number | null;
}

/** Dapatkan status integrasi keseluruhan */
export function getIntegrationStatus(): IntegrationStatus {
  const vault = vaultStatus();
  const raw = localStorage.getItem('superai.studio-connections.v1');
  const connections = raw ? JSON.parse(raw) : [];

  return {
    vault,
    busActive: true,
    studioConnections: connections.length,
    lastSync: connections.reduce((max: number, c: any) => Math.max(max, c.lastSync || 0), 0) || null
  };
}

/** Sinkronkan hasil studio ke semua layanan yang terhubung */
export async function syncStudioEverywhere(studio: string, data: any): Promise<void> {
  if (typeof window === 'undefined') return;

  await busSendResult(studio, data);
  await vaultSave(`studio:${studio}`, data);
}

/** Cek apakah vault terbuka dan siap digunakan */
export function isVaultReady(): boolean {
  return vaultStatus() === 'unlocked';
}

/** Inisialisasi integrasi saat app dimulai */
export function initIntegration(): void {
  if (typeof window === 'undefined') return;
}
