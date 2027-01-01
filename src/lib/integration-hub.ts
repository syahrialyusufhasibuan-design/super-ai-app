/** Hub integrasi utama yang menghubungkan semua modul aplikasi.
 * Menyediakan satu titik masuk untuk koordinasi antar modul:
 * - Vault (brankas) ↔ Conversation (riwayat)
 * - Vault ↔ Offline Queue (antrean)
 * - Studio Data Bus (antar studio)
 * - Studio ↔ External Services (GitHub, Notion, dll.)
 * - Settings ↔ Vault (pengaturan sensitif)
 */

import { vaultStatus } from './secret-vault';
import { busSend, busSendResult, busGetLatest } from './studio-data-bus';
import { saveStudioConnection, syncStudioToService } from './studio-connection-bridge';
import { vaultSave, vaultRead } from './vault-integration';

export interface IntegrationStatus {
  vault: 'none' | 'locked' | 'unlocked';
  busActive: boolean;
  studioConnections: number;
  lastSync: number | null;
}

/** Dapatkan status integrasi keseluruhan */
export function getIntegrationStatus(): IntegrationStatus {
  const vault = vaultStatus();
  const connections = JSON.parse(
    localStorage.getItem('superai.studio-connections.v1') || '[]'
  ) as any[];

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

  // 1. Kirim ke bus data (untuk studio lain)
  await busSendResult(studio, data);

  // 2. Simpan ke vault (enkripsi sensitif)
  await vaultSave(`studio:${studio}`, data);

  // 3. Sinkronkan ke layanan eksternal yang terhubung
  // (Akan diimplementasikan sesuai koneksi aktif)
}

/** Cek apakah vault terbuka dan siap digunakan */
export function isVaultReady(): boolean {
  return vaultStatus() === 'unlocked';
}

/** Inisialisasi integrasi saat app dimulai */
export function initIntegration(): void {
  if (typeof window === 'undefined') return;

  // Log status integrasi
  const status = getIntegrationStatus();
  console.log('[Integration Hub] Status:', status);

  // Event listener untuk perubahan vault
  if (typeof window.addEventListener === 'function') {
    window.addEventListener('superai:vault-changed', () => {
      const newStatus = getIntegrationStatus();
      console.log('[Integration Hub] Vault changed:', newStatus);
    });
  }
}
