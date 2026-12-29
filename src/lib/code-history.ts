import type { WsFile } from './workfs';
import { workspaceKey } from './profiles';

export interface SnapshotChange {
  path: string;
  before: string | null;
  after: string | null;
}

export interface CoderCheckpoint {
  id: string;
  projectId: string;
  at: number;
  label: string;
  baseId: string | null;
  changes: SnapshotChange[];
}

export interface DiffLine {
  kind: 'same' | 'add' | 'remove';
  text: string;
  oldLine?: number;
  newLine?: number;
}

export interface FileDiff {
  path: string;
  status: 'added' | 'deleted' | 'changed' | 'same';
  before: string;
  after: string;
  additions: number;
  deletions: number;
  lines: DiffLine[];
}

const STORAGE_KEY = 'superai.coder.checkpoints.v1';
const MAX_PER_PROJECT = 12;
const MAX_TOTAL = 60;
const MAX_DIFF_LINES = 600;
let fallbackIdCounter = 0;

type ReadResult = { ok: true; checkpoints: CoderCheckpoint[] } | { ok: false; error: string };
type WriteResult = { ok: true } | { ok: false; error: string };
type TrimResult = { ok: true; checkpoints: CoderCheckpoint[] } | { ok: false; error: string };

function getStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  } catch {
    return null;
  }
  try {
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    return null;
  }
  return null;
}

function isQuotaError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const value = error as { name?: unknown; code?: unknown; message?: unknown };
  return (
    value.name === 'QuotaExceededError' ||
    value.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    value.code === 22 ||
    value.code === 1014 ||
    (typeof value.message === 'string' && /quota|storage.*full|penuh/i.test(value.message))
  );
}

function parseCheckpoint(value: unknown): CoderCheckpoint | null {
  if (!value || typeof value !== 'object') return null;
  const item = value as Record<string, unknown>;
  if (
    typeof item.id !== 'string' ||
    !item.id ||
    typeof item.projectId !== 'string' ||
    !item.projectId ||
    typeof item.at !== 'number' ||
    !Number.isFinite(item.at) ||
    typeof item.label !== 'string' ||
    (item.baseId !== null && typeof item.baseId !== 'string') ||
    !Array.isArray(item.changes)
  ) {
    return null;
  }
  const changes: SnapshotChange[] = [];
  for (const entry of item.changes) {
    if (!entry || typeof entry !== 'object') return null;
    const change = entry as Record<string, unknown>;
    if (
      typeof change.path !== 'string' ||
      !change.path ||
      (change.before !== null && typeof change.before !== 'string') ||
      (change.after !== null && typeof change.after !== 'string')
    ) {
      return null;
    }
    changes.push({ path: change.path, before: change.before, after: change.after });
  }
  return {
    id: item.id,
    projectId: item.projectId,
    at: item.at,
    label: item.label.slice(0, 160),
    baseId: item.baseId,
    changes,
  };
}

function readCheckpoints(): ReadResult {
  const storage = getStorage();
  if (!storage) return { ok: false, error: 'Penyimpanan browser tidak tersedia.' };
  try {
    const raw = storage.getItem(workspaceKey(STORAGE_KEY));
    if (raw === null) return { ok: true, checkpoints: [] };
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return { ok: false, error: 'Data riwayat checkpoint rusak dan tidak dapat dibaca.' };
    }
    if (!Array.isArray(parsed)) return { ok: false, error: 'Format riwayat checkpoint tidak valid.' };
    const seen = new Set<string>();
    const checkpoints: CoderCheckpoint[] = [];
    for (const value of parsed) {
      const checkpoint = parseCheckpoint(value);
      if (!checkpoint || seen.has(checkpoint.id)) continue;
      seen.add(checkpoint.id);
      checkpoints.push(checkpoint);
    }
    checkpoints.sort((a, b) => b.at - a.at);
    return { ok: true, checkpoints };
  } catch {
    return { ok: false, error: 'Riwayat checkpoint tidak dapat diakses.' };
  }
}

function writeCheckpoints(checkpoints: CoderCheckpoint[]): WriteResult {
  const storage = getStorage();
  if (!storage) return { ok: false, error: 'Penyimpanan browser tidak tersedia.' };
  try {
    const serialized = JSON.stringify(checkpoints);
    storage.setItem(workspaceKey(STORAGE_KEY), serialized);
    if (storage.getItem(workspaceKey(STORAGE_KEY)) !== serialized) {
      return { ok: false, error: 'Checkpoint tidak tersimpan; penyimpanan browser tidak menulis data.' };
    }
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: isQuotaError(error)
        ? 'Penyimpanan browser penuh; checkpoint tidak disimpan.'
        : 'Checkpoint tidak dapat disimpan ke penyimpanan browser.',
    };
  }
}

function newCheckpointId(existing: CoderCheckpoint[]): string {
  const used = new Set(existing.map((checkpoint) => checkpoint.id));
  let id = '';
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') id = crypto.randomUUID();
  } catch {
    id = '';
  }
  if (!id) {
    fallbackIdCounter += 1;
    id = `cp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${fallbackIdCounter.toString(36)}`;
  }
  if (used.has(id)) id = `${id}-${(++fallbackIdCounter).toString(36)}`;
  return id;
}

function toFileMap(files: WsFile[]): Map<string, string> | null {
  if (!Array.isArray(files)) return null;
  const map = new Map<string, string>();
  for (const file of files) {
    if (!file || typeof file.path !== 'string' || !file.path || typeof file.content !== 'string') return null;
    map.set(file.path, file.content);
  }
  return map;
}

function mapToFiles(map: Map<string, string>): WsFile[] {
  const files: WsFile[] = [];
  map.forEach((content, path) => files.push({ path, content }));
  return files;
}

function snapshotAt(projectCheckpoints: CoderCheckpoint[], targetIndex: number): Map<string, string> | null {
  if (targetIndex < 0 || targetIndex >= projectCheckpoints.length) return null;
  const chain: CoderCheckpoint[] = [];
  let index = targetIndex;
  while (index >= 0) {
    const checkpoint = projectCheckpoints[index];
    chain.push(checkpoint);
    if (checkpoint.baseId === null) break;
    const parentIndex = projectCheckpoints.findIndex((candidate, candidateIndex) => candidateIndex > index && candidate.id === checkpoint.baseId);
    if (parentIndex !== index + 1) return null;
    index = parentIndex;
  }
  if (index < 0 || index !== projectCheckpoints.length - 1) return null;
  const snapshot = new Map<string, string>();
  for (const checkpoint of chain.reverse()) {
    for (const change of checkpoint.changes) {
      const before = snapshot.has(change.path) ? snapshot.get(change.path)! : null;
      if (before !== change.before) return null;
      if (change.after === null) snapshot.delete(change.path);
      else snapshot.set(change.path, change.after);
    }
  }
  return snapshot;
}

function asBaseline(checkpoint: CoderCheckpoint, snapshot: Map<string, string>): CoderCheckpoint {
  const changes = mapToFiles(snapshot)
    .sort((a, b) => a.path.localeCompare(b.path))
    .map((file) => ({ path: file.path, before: null, after: file.content }));
  return { ...checkpoint, baseId: null, changes };
}

function oldestProjectIndex(checkpoints: CoderCheckpoint[], projectId: string): number {
  for (let index = checkpoints.length - 1; index >= 0; index -= 1) {
    if (checkpoints[index].projectId === projectId) return index;
  }
  return -1;
}

function trimCheckpoints(checkpoints: CoderCheckpoint[]): TrimResult {
  let next = checkpoints.slice();
  while (true) {
    const counts = new Map<string, number>();
    for (const checkpoint of next) counts.set(checkpoint.projectId, (counts.get(checkpoint.projectId) || 0) + 1);
    const crowdedProject = Array.from(counts).find(([, count]) => count > MAX_PER_PROJECT)?.[0];
    if (!crowdedProject) break;
    const projectCheckpoints = next.filter((checkpoint) => checkpoint.projectId === crowdedProject);
    const snapshot = snapshotAt(projectCheckpoints, projectCheckpoints.length - 2);
    if (!snapshot) return { ok: false, error: 'Riwayat checkpoint proyek tidak lengkap; riwayat lama tidak dapat dipangkas.' };
    const promoted = asBaseline(projectCheckpoints[projectCheckpoints.length - 2], snapshot);
    next = next.map((checkpoint) => (checkpoint.id === promoted.id ? promoted : checkpoint));
    next.splice(oldestProjectIndex(next, crowdedProject), 1);
  }
  while (next.length > MAX_TOTAL) {
    const removed = next[next.length - 1];
    const projectCheckpoints = next.filter((checkpoint) => checkpoint.projectId === removed.projectId);
    if (projectCheckpoints.length > 1) {
      const snapshot = snapshotAt(projectCheckpoints, projectCheckpoints.length - 2);
      if (!snapshot) return { ok: false, error: 'Riwayat checkpoint proyek tidak lengkap; riwayat lama tidak dapat dipangkas.' };
      const promoted = asBaseline(projectCheckpoints[projectCheckpoints.length - 2], snapshot);
      next = next.map((checkpoint) => (checkpoint.id === promoted.id ? promoted : checkpoint));
    }
    next.pop();
  }
  return { ok: true, checkpoints: next };
}

export function loadCheckpoints(projectId?: string): CoderCheckpoint[] {
  try {
    const result = readCheckpoints();
    if (!result.ok) return [];
    return projectId === undefined ? result.checkpoints : result.checkpoints.filter((checkpoint) => checkpoint.projectId === projectId);
  } catch {
    return [];
  }
}

export function captureCheckpoint(
  projectId: string,
  files: WsFile[],
  label: string,
): { ok: true; checkpoint: CoderCheckpoint } | { ok: false; error: string } {
  try {
    if (typeof projectId !== 'string' || !projectId.trim()) return { ok: false, error: 'ID proyek wajib diisi.' };
    if (typeof label !== 'string') return { ok: false, error: 'Label checkpoint tidak valid.' };
    const current = toFileMap(files);
    if (!current) return { ok: false, error: 'Daftar berkas tidak valid.' };
    const stored = readCheckpoints();
    if (!stored.ok) return stored;
    const projectCheckpoints = stored.checkpoints.filter((checkpoint) => checkpoint.projectId === projectId);
    const previous = projectCheckpoints.length ? snapshotAt(projectCheckpoints, 0) : new Map<string, string>();
    if (!previous) return { ok: false, error: 'Riwayat checkpoint proyek tidak lengkap; checkpoint baru tidak dapat dibandingkan.' };
    const paths = new Set<string>();
    previous.forEach((_content, path) => paths.add(path));
    current.forEach((_content, path) => paths.add(path));
    const sortedPaths: string[] = [];
    paths.forEach((path) => sortedPaths.push(path));
    sortedPaths.sort();
    const changes: SnapshotChange[] = [];
    for (const path of sortedPaths) {
      const before = previous.has(path) ? previous.get(path)! : null;
      const after = current.has(path) ? current.get(path)! : null;
      if (before !== after) changes.push({ path, before, after });
    }
    const latestAt = stored.checkpoints.reduce((latest, checkpoint) => Math.max(latest, checkpoint.at), 0);
    const checkpoint: CoderCheckpoint = {
      id: newCheckpointId(stored.checkpoints),
      projectId,
      at: Math.max(Date.now(), latestAt + 1),
      label: label.replace(/\s+/g, ' ').trim().slice(0, 160) || 'Checkpoint',
      baseId: projectCheckpoints[0]?.id || null,
      changes,
    };
    const trimmed = trimCheckpoints([checkpoint, ...stored.checkpoints].sort((a, b) => b.at - a.at));
    if (!trimmed.ok) return trimmed;
    const written = writeCheckpoints(trimmed.checkpoints);
    if (!written.ok) return written;
    return { ok: true, checkpoint };
  } catch {
    return { ok: false, error: 'Checkpoint tidak dapat dibuat.' };
  }
}

export function filesAtCheckpoint(id: string, current: WsFile[]): { files: WsFile[]; found: boolean } {
  try {
    const original = toFileMap(current);
    if (!original) return { files: [], found: false };
    const all = loadCheckpoints();
    const target = all.find((checkpoint) => checkpoint.id === id);
    if (!target) return { files: mapToFiles(original), found: false };
    const projectCheckpoints = all.filter((checkpoint) => checkpoint.projectId === target.projectId);
    const targetIndex = projectCheckpoints.findIndex((checkpoint) => checkpoint.id === id);
    if (targetIndex < 0) return { files: mapToFiles(original), found: false };
    const restored = new Map(original);
    for (let index = 0; index < targetIndex; index += 1) {
      for (const change of projectCheckpoints[index].changes) {
        if (change.before === null) restored.delete(change.path);
        else restored.set(change.path, change.before);
      }
    }
    return { files: mapToFiles(restored), found: true };
  } catch {
    return { files: [], found: false };
  }
}

function splitLines(content: string): string[] {
  return content === '' ? [] : content.split('\n');
}

function diffLines(before: string[], after: string[]): DiffLine[] {
  if (before.length === after.length && before.every((line, index) => line === after[index])) {
    return before.map((text, index) => ({ kind: 'same', text, oldLine: index + 1, newLine: index + 1 }));
  }
  let prefix = 0;
  while (prefix < before.length && prefix < after.length && before[prefix] === after[prefix]) prefix += 1;
  let suffix = 0;
  while (
    suffix < before.length - prefix &&
    suffix < after.length - prefix &&
    before[before.length - 1 - suffix] === after[after.length - 1 - suffix]
  ) {
    suffix += 1;
  }
  const lines: DiffLine[] = [];
  let oldLine = 1;
  let newLine = 1;
  for (let index = 0; index < prefix; index += 1) {
    lines.push({ kind: 'same', text: before[index], oldLine, newLine });
    oldLine += 1;
    newLine += 1;
  }
  const oldMiddleEnd = before.length - suffix;
  const newMiddleEnd = after.length - suffix;
  while (oldLine <= oldMiddleEnd) {
    lines.push({ kind: 'remove', text: before[oldLine - 1], oldLine });
    oldLine += 1;
  }
  while (newLine <= newMiddleEnd) {
    lines.push({ kind: 'add', text: after[newLine - 1], newLine });
    newLine += 1;
  }
  for (let index = 0; index < suffix; index += 1) {
    lines.push({ kind: 'same', text: before[oldMiddleEnd + index], oldLine, newLine });
    oldLine += 1;
    newLine += 1;
  }
  return lines;
}

function limitDiffLines(lines: DiffLine[]): DiffLine[] {
  if (lines.length <= MAX_DIFF_LINES) return lines;
  const headCount = 300;
  const tailCount = MAX_DIFF_LINES - headCount - 1;
  const omitted = lines.length - headCount - tailCount;
  return [
    ...lines.slice(0, headCount),
    { kind: 'same', text: `… diff dipotong: ${omitted} baris tidak ditampilkan …` },
    ...lines.slice(-tailCount),
  ];
}

export function diffFiles(before: WsFile[], after: WsFile[]): FileDiff[] {
  try {
    const beforeMap = toFileMap(before) || new Map<string, string>();
    const afterMap = toFileMap(after) || new Map<string, string>();
    const pathSet = new Set<string>();
    beforeMap.forEach((_content, path) => pathSet.add(path));
    afterMap.forEach((_content, path) => pathSet.add(path));
    const paths: string[] = [];
    pathSet.forEach((path) => paths.push(path));
    paths.sort();
    return paths.map((path) => {
      const hadBefore = beforeMap.has(path);
      const hasAfter = afterMap.has(path);
      const beforeContent = hadBefore ? beforeMap.get(path)! : '';
      const afterContent = hasAfter ? afterMap.get(path)! : '';
      const status: FileDiff['status'] = !hadBefore ? 'added' : !hasAfter ? 'deleted' : beforeContent === afterContent ? 'same' : 'changed';
      const oldLines = splitLines(beforeContent);
      const newLines = splitLines(afterContent);
      const lines = diffLines(oldLines, newLines);
      return {
        path,
        status,
        before: beforeContent,
        after: afterContent,
        additions: status === 'deleted' ? 0 : lines.filter((line) => line.kind === 'add').length,
        deletions: status === 'added' ? 0 : lines.filter((line) => line.kind === 'remove').length,
        lines: limitDiffLines(lines),
      };
    });
  } catch {
    return [];
  }
}
