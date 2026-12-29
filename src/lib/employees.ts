/**
 * Karyawan AI: katalog peran (lihat employees-catalog.ts), penyimpanan per profil,
 * memori awal, aturan kerja, dan rutinitas.
 * Semua data disimpan di localStorage per profil (kunci `superai.karyawan.v1`).
 * Memori karyawan juga bisa disalin ke memori agen (`superai.agent.memory.v1`)
 * supaya ikut terbaca di Chat dan Pengaturan.
 */
import { workspaceKey } from './profiles';
import { loadAgentMemory, saveAgentMemory, withMemoryIndex, withMemoryTopic } from './nexus';
import { CONNECTION_BY_ID, type ConnectionId } from './connections';
import {
  allEmployeeRoles,
  employeeSystemPrompt,
  roleById,
  type EmployeeId,
  type EmployeeRole,
} from './employees-catalog';
import {
  loadCustomRoles,
  saveCustomRoles,
  addCustomRole,
  removeCustomRole,
  isCustomRoleId,
} from './custom-roles.mjs';

export * from './employees-catalog';

export {
  loadCustomRoles,
  saveCustomRoles,
  addCustomRole,
  removeCustomRole,
  isCustomRoleId,
} from './custom-roles.mjs';

/* ── Penyimpanan ──────────────────────────────────────────────────────── */

export const EMPLOYEE_STORE_KEY = 'superai.karyawan.v1';

export interface TaskLogEntry {
  roleId: EmployeeId;
  title: string;
  startedAt: number;
  finishedAt: number;
}

export interface EmployeeState {
  version: 1;
  activeId?: EmployeeId;
  memory: Partial<Record<EmployeeId, Record<string, string>>>;
  /** Waktu terakhir rutinitas dijalankan, kunci `${roleId}/${routineId}`. */
  routines: Record<string, number>;
  /** Riwayat eksekusi rutinitas (terbaru di akhir), dibatasi 50 entri. */
  routineHistory?: { roleId: EmployeeId; routineId: string; at: number }[];
  task?: { roleId: EmployeeId; title: string; startedAt: number };
  taskLog: TaskLogEntry[];
}

const emptyState = (): EmployeeState => ({ version: 1, memory: {}, routines: {}, routineHistory: [], taskLog: [] });

export function loadEmployeeState(profileId?: string): EmployeeState {
  if (typeof window === 'undefined') return emptyState();
  try {
    const raw = localStorage.getItem(workspaceKey(EMPLOYEE_STORE_KEY, profileId));
    if (!raw) return emptyState();
    const data = JSON.parse(raw) as Partial<EmployeeState>;
    const roles = allEmployeeRoles(profileId);
    const known = (id: unknown): id is EmployeeId => typeof id === 'string' && roles.some((r) => r.id === id);
    const memory: EmployeeState['memory'] = {};
    if (data.memory && typeof data.memory === 'object') {
      for (const role of roles) {
        const src = data.memory[role.id];
        if (!src || typeof src !== 'object') continue;
        const clean: Record<string, string> = {};
        for (const field of role.memoryFields) {
          const value = (src as Record<string, unknown>)[field.key];
          if (typeof value === 'string' && value.trim()) clean[field.key] = value.slice(0, 1000);
        }
        if (Object.keys(clean).length) memory[role.id] = clean;
      }
    }
    const routines: Record<string, number> = {};
    if (data.routines && typeof data.routines === 'object') {
      for (const [key, value] of Object.entries(data.routines)) {
        if (typeof value === 'number' && Number.isFinite(value)) routines[key] = value;
      }
    }
    const task =
      data.task && known(data.task.roleId) && typeof data.task.title === 'string' && typeof data.task.startedAt === 'number'
        ? { roleId: data.task.roleId, title: data.task.title.slice(0, 300), startedAt: data.task.startedAt }
        : undefined;
    const taskLog: TaskLogEntry[] = Array.isArray(data.taskLog)
      ? data.taskLog
          .filter(
            (t): t is TaskLogEntry =>
              Boolean(t) && known(t.roleId) && typeof t.title === 'string' && typeof t.startedAt === 'number' && typeof t.finishedAt === 'number',
          )
          .map((t) => ({ roleId: t.roleId, title: t.title.slice(0, 300), startedAt: t.startedAt, finishedAt: t.finishedAt }))
          .slice(-20)
      : [];
    const routineHistory = Array.isArray(data.routineHistory)
      ? data.routineHistory
          .filter(
            (r): r is { roleId: EmployeeId; routineId: string; at: number } =>
              Boolean(r) &&
              known(r.roleId) &&
              typeof r.routineId === 'string' &&
              typeof r.at === 'number' &&
              Number.isFinite(r.at),
          )
          .map((r) => ({ roleId: r.roleId, routineId: r.routineId.slice(0, 120), at: r.at }))
          .slice(-50)
      : [];
    return {
      version: 1,
      activeId: known(data.activeId) ? data.activeId : undefined,
      memory,
      routines,
      routineHistory,
      task,
      taskLog,
    };
  } catch {
    return emptyState();
  }
}

export function saveEmployeeState(state: EmployeeState, profileId?: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    localStorage.setItem(workspaceKey(EMPLOYEE_STORE_KEY, profileId), JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

/** Beri tahu panel lain bahwa karyawan aktif atau memori berubah. */
export function notifyEmployeeChange(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('superai:employee'));
}

/* ── Prompt karyawan ──────────────────────────────────────────────────── */

export function activeEmployeePrompt(profileId?: string): string {
  const state = loadEmployeeState(profileId);
  if (!state.activeId) return '';
  const role = roleById(state.activeId, profileId);
  return employeeSystemPrompt(role, state.memory[role.id] ?? {});
}

/** Salin memori karyawan ke memori agen (topik + indeks) agar terbaca di Chat dan Pengaturan. */
export function syncEmployeeToAgentMemory(role: EmployeeRole, values: Record<string, string>): boolean {
  const filled = role.memoryFields
    .map((f) => ({ label: f.label, value: (values[f.key] ?? '').trim() }))
    .filter((m) => m.value);
  if (!filled.length) return true;
  let memory = loadAgentMemory();
  const content = [`Karyawan AI: ${role.title} (${role.name})`, ...filled.map((m) => `- ${m.label}: ${m.value}`)].join('\n');
  memory = withMemoryTopic(memory, `Karyawan ${role.name}`, content);
  const indexLine = `Karyawan AI: ${role.title}; memori di topik "Karyawan ${role.name}".`;
  const baseIndex = memory.index
    .split('\n')
    .filter((line) => !line.startsWith('Karyawan AI:'))
    .join('\n')
    .trim();
  memory = withMemoryIndex(memory, baseIndex ? `${baseIndex}\n${indexLine}` : indexLine);
  return saveAgentMemory(memory);
}

/* ── Rutinitas ────────────────────────────────────────────────────────── */

export function routineKey(roleId: EmployeeId, routineId: string): string {
  return `${roleId}/${routineId}`;
}

export function routineDue(cadence: 'harian' | 'mingguan' | 'manual', lastRunAt?: number): boolean {
  if (cadence === 'manual') return false;
  if (!lastRunAt) return true;
  if (cadence === 'harian') return new Date(lastRunAt).toDateString() !== new Date().toDateString();
  return Date.now() - lastRunAt > 6.5 * 24 * 60 * 60 * 1000;
}

export function cadenceLabel(cadence: 'harian' | 'mingguan' | 'manual'): string {
  if (cadence === 'harian') return 'Harian';
  if (cadence === 'mingguan') return 'Mingguan';
  return 'Saat dibutuhkan';
}

export function serviceName(id: ConnectionId): string {
  return CONNECTION_BY_ID[id]?.name ?? id;
}

export function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  const min = Math.floor(totalSec / 60);
  if (min < 1) return `${totalSec} detik`;
  if (min < 60) return `${min} menit`;
  const jam = Math.floor(min / 60);
  return `${jam} jam ${min % 60} menit`;
}
