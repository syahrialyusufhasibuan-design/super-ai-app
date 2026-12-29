export type WorkspaceEntryKind = 'file' | 'folder';

export interface WorkspaceEntry {
  path: string;
  name: string;
  kind: WorkspaceEntryKind;
  mime: string;
  size: number;
  modifiedAt: number;
  content?: string;
  blob?: Blob;
}

export interface FileWorkspace {
  v: 1;
  name: string;
  entries: WorkspaceEntry[];
  updatedAt: number;
}

export interface ImportedWorkspaceFile {
  file: File;
  path?: string;
}

export interface ImportWorkspaceResult {
  workspace: FileWorkspace;
  imported: number;
  replaced: number;
  problems: string[];
}

export const MAX_WORKSPACE_ENTRIES = 500;
export const MAX_WORKSPACE_BYTES = 50 * 1024 * 1024;
export const MAX_WORKSPACE_FILE_BYTES = 12 * 1024 * 1024;
export const MAX_EDITABLE_TEXT_BYTES = 2 * 1024 * 1024;

const TEXT_EXTENSIONS = new Set([
  'txt', 'text', 'md', 'markdown', 'rst', 'csv', 'tsv', 'json', 'jsonl', 'xml', 'html', 'htm', 'css', 'scss', 'less',
  'js', 'jsx', 'mjs', 'cjs', 'ts', 'tsx', 'vue', 'svelte', 'py', 'pyw', 'java', 'kt', 'kts', 'c', 'h', 'cpp', 'hpp',
  'cc', 'cs', 'go', 'rs', 'php', 'rb', 'lua', 'swift', 'dart', 'sh', 'bash', 'zsh', 'bat', 'cmd', 'ps1', 'sql',
  'yaml', 'yml', 'toml', 'ini', 'cfg', 'conf', 'env', 'log', 'srt', 'vtt', 'svg', 'rtf', 'gitignore', 'editorconfig',
]);

const MIME_BY_EXTENSION: Record<string, string> = {
  txt: 'text/plain', text: 'text/plain', md: 'text/markdown', markdown: 'text/markdown', csv: 'text/csv', tsv: 'text/tab-separated-values',
  json: 'application/json', jsonl: 'application/x-ndjson', xml: 'application/xml', html: 'text/html', htm: 'text/html', css: 'text/css',
  js: 'text/javascript', jsx: 'text/javascript', ts: 'text/typescript', tsx: 'text/typescript', py: 'text/x-python', sql: 'application/sql',
  yaml: 'text/yaml', yml: 'text/yaml', svg: 'image/svg+xml', rtf: 'application/rtf', pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg',
  gif: 'image/gif', webp: 'image/webp', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', mp4: 'video/mp4', webm: 'video/webm',
  zip: 'application/zip', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

const RESERVED_WINDOWS_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i;

export function emptyWorkspace(name = 'Workspace Saya'): FileWorkspace {
  return { v: 1, name: name.trim().slice(0, 80) || 'Workspace Saya', entries: [], updatedAt: Date.now() };
}

export function pathKey(path: string): string {
  return path.toLocaleLowerCase('id-ID');
}

export function parentPath(path: string): string {
  const index = path.lastIndexOf('/');
  return index < 0 ? '' : path.slice(0, index);
}

export function baseName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1);
}

export function joinPath(parent: string, name: string): string {
  return parent ? `${parent}/${name}` : name;
}

export function validateEntryName(raw: string): string {
  const name = String(raw ?? '').trim();
  if (!name) throw new Error('Nama tidak boleh kosong.');
  if (name.length > 160) throw new Error('Nama maksimal 160 karakter.');
  if (name === '.' || name === '..') throw new Error('Nama “.” atau “..” tidak boleh dipakai.');
  if (/[<>:"/\\|?*\u0000-\u001f]/.test(name)) throw new Error('Nama mengandung karakter yang tidak aman untuk Windows.');
  if (/[. ]$/.test(name)) throw new Error('Nama tidak boleh diakhiri titik atau spasi.');
  if (RESERVED_WINDOWS_NAMES.test(name)) throw new Error('Nama tersebut dicadangkan untuk perangkat Windows.');
  return name;
}

export function normalizeWorkspacePath(raw: string): string {
  const parts = String(raw ?? '').replace(/\\/g, '/').split('/').filter((part) => part && part !== '.');
  if (!parts.length) return '';
  if (parts.some((part) => part === '..')) throw new Error('Path tidak boleh keluar dari workspace.');
  const clean = parts.map(validateEntryName);
  const path = clean.join('/');
  if (path.length > 1024) throw new Error('Path terlalu panjang (maksimal 1024 karakter).');
  return path;
}

export function getWorkspaceEntry(entries: WorkspaceEntry[], path: string): WorkspaceEntry | undefined {
  const key = pathKey(path);
  return entries.find((entry) => pathKey(entry.path) === key);
}

export function isEditableEntry(entry: WorkspaceEntry | undefined): entry is WorkspaceEntry & { content: string } {
  return Boolean(entry && entry.kind === 'file' && typeof entry.content === 'string');
}

export function entryBlob(entry: WorkspaceEntry): Blob | null {
  if (entry.kind !== 'file') return null;
  if (typeof entry.content === 'string') return new Blob([entry.content], { type: entry.mime || 'text/plain' });
  return entry.blob ?? null;
}

export function workspaceBytes(entries: WorkspaceEntry[]): number {
  return entries.reduce((total, entry) => total + (entry.kind === 'file' ? entry.size : 0), 0);
}

export function workspaceStats(workspace: FileWorkspace) {
  const files = workspace.entries.filter((entry) => entry.kind === 'file');
  return {
    files: files.length,
    folders: workspace.entries.length - files.length,
    bytes: workspaceBytes(workspace.entries),
    editable: files.filter((entry) => typeof entry.content === 'string').length,
  };
}

export function sortWorkspaceEntries(entries: WorkspaceEntry[]): WorkspaceEntry[] {
  return [...entries].sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1;
    return a.name.localeCompare(b.name, 'id-ID', { numeric: true, sensitivity: 'base' });
  });
}

export function listWorkspaceChildren(entries: WorkspaceEntry[], parent: string): WorkspaceEntry[] {
  return sortWorkspaceEntries(entries.filter((entry) => parentPath(entry.path) === parent));
}

function touch(workspace: FileWorkspace, entries = workspace.entries): FileWorkspace {
  return { ...workspace, entries, updatedAt: Date.now() };
}

function assertParent(entries: WorkspaceEntry[], parent: string): void {
  if (!parent) return;
  const folder = getWorkspaceEntry(entries, parent);
  if (!folder || folder.kind !== 'folder') throw new Error('Folder induk tidak ditemukan.');
}

function ensureFolder(entries: WorkspaceEntry[], folderPath: string, now: number): void {
  if (!folderPath) return;
  let current = '';
  for (const segment of normalizeWorkspacePath(folderPath).split('/')) {
    current = joinPath(current, segment);
    const existing = getWorkspaceEntry(entries, current);
    if (existing) {
      if (existing.kind !== 'folder') throw new Error(`“${current}” sudah dipakai sebagai berkas.`);
      continue;
    }
    entries.push({ path: current, name: segment, kind: 'folder', mime: '', size: 0, modifiedAt: now });
  }
}

export function createWorkspaceFolder(workspace: FileWorkspace, parent: string, rawName: string): FileWorkspace {
  const parentClean = normalizeWorkspacePath(parent);
  assertParent(workspace.entries, parentClean);
  const name = validateEntryName(rawName);
  const path = joinPath(parentClean, name);
  if (getWorkspaceEntry(workspace.entries, path)) throw new Error('Nama sudah dipakai di folder ini.');
  if (workspace.entries.length >= MAX_WORKSPACE_ENTRIES) throw new Error(`Workspace mencapai batas ${MAX_WORKSPACE_ENTRIES} entri.`);
  const now = Date.now();
  return touch(workspace, [...workspace.entries, { path, name, kind: 'folder', mime: '', size: 0, modifiedAt: now }]);
}

export function guessMime(name: string, fallback = ''): string {
  const extension = baseName(name).includes('.') ? baseName(name).split('.').pop()!.toLowerCase() : '';
  return MIME_BY_EXTENSION[extension] || fallback || 'application/octet-stream';
}

export function createWorkspaceFile(workspace: FileWorkspace, parent: string, rawName: string, content = ''): FileWorkspace {
  const parentClean = normalizeWorkspacePath(parent);
  assertParent(workspace.entries, parentClean);
  const name = validateEntryName(rawName);
  const path = joinPath(parentClean, name);
  if (getWorkspaceEntry(workspace.entries, path)) throw new Error('Nama sudah dipakai di folder ini.');
  if (workspace.entries.length >= MAX_WORKSPACE_ENTRIES) throw new Error(`Workspace mencapai batas ${MAX_WORKSPACE_ENTRIES} entri.`);
  const size = new TextEncoder().encode(content).length;
  if (size > MAX_EDITABLE_TEXT_BYTES) throw new Error('Berkas teks baru melebihi batas 2 MB.');
  const extension = name.includes('.') ? name.split('.').pop()!.toLowerCase() : '';
  const guessed = guessMime(name, 'text/plain');
  const mime = TEXT_EXTENSIONS.has(extension) || guessed.startsWith('text/') || guessed.includes('json') || guessed.includes('xml') ? guessed : 'text/plain';
  const now = Date.now();
  return touch(workspace, [...workspace.entries, { path, name, kind: 'file', mime, size, modifiedAt: now, content }]);
}

export function updateWorkspaceFileContent(workspace: FileWorkspace, path: string, content: string): FileWorkspace {
  const entry = getWorkspaceEntry(workspace.entries, path);
  if (!entry || entry.kind !== 'file') throw new Error('Berkas tidak ditemukan.');
  const size = new TextEncoder().encode(content).length;
  if (size > MAX_EDITABLE_TEXT_BYTES) throw new Error('Isi teks melebihi batas 2 MB untuk penyuntingan.');
  const now = Date.now();
  return touch(workspace, workspace.entries.map((item) => item.path === entry.path ? { ...item, content, size, modifiedAt: now, blob: undefined } : item));
}

export function renameWorkspaceEntry(workspace: FileWorkspace, path: string, rawName: string): FileWorkspace {
  const currentPath = normalizeWorkspacePath(path);
  const entry = getWorkspaceEntry(workspace.entries, currentPath);
  if (!entry) throw new Error('Entri tidak ditemukan.');
  const name = validateEntryName(rawName);
  if (name === entry.name) return workspace;
  const parent = parentPath(entry.path);
  const nextPath = joinPath(parent, name);
  const currentKey = pathKey(currentPath);
  const nextKey = pathKey(nextPath);
  const collision = workspace.entries.find((item) => {
    const key = pathKey(item.path);
    if (key === currentKey || (entry.kind === 'folder' && key.startsWith(`${currentKey}/`))) return false;
    return key === nextKey || (entry.kind === 'folder' && key.startsWith(`${nextKey}/`));
  });
  if (collision) throw new Error('Nama tujuan sudah dipakai.');
  const now = Date.now();
  const entries = workspace.entries.map((item) => {
    if (item.path === entry.path) return { ...item, path: nextPath, name, modifiedAt: now };
    if (entry.kind === 'folder' && pathKey(item.path).startsWith(`${currentKey}/`)) {
      return { ...item, path: `${nextPath}${item.path.slice(entry.path.length)}`, modifiedAt: now };
    }
    return item;
  });
  return touch(workspace, entries);
}

export function moveWorkspaceEntry(workspace: FileWorkspace, path: string, rawParent: string): FileWorkspace {
  const currentPath = normalizeWorkspacePath(path);
  const entry = getWorkspaceEntry(workspace.entries, currentPath);
  if (!entry) throw new Error('Entri tidak ditemukan.');
  const parent = normalizeWorkspacePath(rawParent);
  assertParent(workspace.entries, parent);
  if (parent === parentPath(entry.path)) return workspace;
  if (entry.kind === 'folder' && (parent === currentPath || pathKey(parent).startsWith(`${pathKey(currentPath)}/`))) {
    throw new Error('Folder tidak bisa dipindahkan ke dalam dirinya sendiri.');
  }
  const nextPath = joinPath(parent, entry.name);
  const nextKey = pathKey(nextPath);
  if (workspace.entries.some((item) => pathKey(item.path) === nextKey)) throw new Error('Nama sudah dipakai di folder tujuan.');
  const currentKey = pathKey(currentPath);
  const now = Date.now();
  const entries = workspace.entries.map((item) => {
    if (item.path === entry.path) return { ...item, path: nextPath, modifiedAt: now };
    if (entry.kind === 'folder' && pathKey(item.path).startsWith(`${currentKey}/`)) {
      return { ...item, path: `${nextPath}${item.path.slice(entry.path.length)}`, modifiedAt: now };
    }
    return item;
  });
  return touch(workspace, entries);
}

function splitFileName(name: string): [string, string] {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
}

/** Salin berkas atau folder (beserta isinya) ke folder yang sama atau tujuan lain dengan nama unik “(salinan)”. */
export function copyWorkspaceEntry(workspace: FileWorkspace, path: string, rawParent?: string): FileWorkspace {
  const sourcePath = normalizeWorkspacePath(path);
  const entry = getWorkspaceEntry(workspace.entries, sourcePath);
  if (!entry) throw new Error('Entri tidak ditemukan.');
  const targetParent = rawParent === undefined ? parentPath(entry.path) : normalizeWorkspacePath(rawParent);
  assertParent(workspace.entries, targetParent);
  if (entry.kind === 'folder' && (pathKey(targetParent) === pathKey(entry.path) || pathKey(targetParent).startsWith(`${pathKey(entry.path)}/`))) {
    throw new Error('Folder tidak bisa disalin ke dalam dirinya sendiri.');
  }
  const sourceKey = pathKey(entry.path);
  const subtree = entry.kind === 'folder'
    ? workspace.entries.filter((item) => pathKey(item.path) === sourceKey || pathKey(item.path).startsWith(`${sourceKey}/`))
    : [entry];
  if (workspace.entries.length + subtree.length > MAX_WORKSPACE_ENTRIES) {
    throw new Error(`Menyalin melebihi batas ${MAX_WORKSPACE_ENTRIES} entri.`);
  }
  if (workspaceBytes(workspace.entries) + workspaceBytes(subtree) > MAX_WORKSPACE_BYTES) {
    throw new Error('Menyalin melebihi batas total 50 MB.');
  }
  const parentKey = pathKey(targetParent);
  const taken = new Set(
    workspace.entries.filter((item) => pathKey(parentPath(item.path)) === parentKey).map((item) => pathKey(item.name)),
  );
  const [stem, ext] = splitFileName(entry.name);
  let candidate = `${stem} (salinan)${ext}`;
  let i = 2;
  while (taken.has(pathKey(candidate))) {
    candidate = `${stem} (salinan ${i})${ext}`;
    i += 1;
  }
  const rootPath = joinPath(targetParent, candidate);
  const now = Date.now();
  const copies = subtree.map((item) => ({
    ...item,
    path: `${rootPath}${item.path.slice(entry.path.length)}`,
    name: item.path === entry.path ? candidate : item.name,
    modifiedAt: now,
  }));
  return touch(workspace, [...workspace.entries, ...copies]);
}

export interface BatchRenameOptions {
  /** Batasi ke satu folder beserta subfoldernya; kosong berarti seluruh workspace. */
  scopePath?: string;
  find?: string;
  replace?: string;
  prefix?: string;
  suffix?: string;
  useRegex?: boolean;
  caseSensitive?: boolean;
}

export interface BatchRenameResult {
  workspace: FileWorkspace;
  changes: { from: string; to: string }[];
  skipped: string[];
}

/** Ganti nama banyak berkas sekaligus: cari-ganti teks, awalan, dan akhiran sebelum ekstensi. */
export function renameWorkspaceBatch(workspace: FileWorkspace, options: BatchRenameOptions): BatchRenameResult {
  const scope = options.scopePath ? normalizeWorkspacePath(options.scopePath) : '';
  const scopePrefix = scope ? `${pathKey(scope)}/` : '';
  const find = options.find ?? '';
  const replace = options.replace ?? '';
  const prefix = options.prefix ?? '';
  const suffix = options.suffix ?? '';
  if (!find && !prefix && !suffix) return { workspace, changes: [], skipped: [] };
  let pattern: RegExp | null = null;
  if (find) {
    const source = options.useRegex ? find : find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    try {
      pattern = new RegExp(source, options.caseSensitive ? 'g' : 'gi');
    } catch {
      throw new Error('Pola pencarian regex tidak valid. Periksa tanda kurung atau simbolnya.');
    }
  }
  const targets = workspace.entries.filter((entry) => entry.kind === 'file' && (!scope || pathKey(entry.path).startsWith(scopePrefix)));
  if (!targets.length) return { workspace, changes: [], skipped: [] };
  const targetKeys = new Set(targets.map((entry) => pathKey(entry.path)));
  const taken = new Set(workspace.entries.map((entry) => pathKey(entry.path)).filter((key) => !targetKeys.has(key)));
  const renames = new Map<string, { path: string; name: string }>();
  const changes: { from: string; to: string }[] = [];
  const skipped: string[] = [];
  for (const entry of [...targets].sort((a, b) => a.path.localeCompare(b.path, 'id-ID'))) {
    const [stem, ext] = splitFileName(entry.name);
    let nextStem = stem;
    if (pattern) nextStem = nextStem.replace(pattern, replace);
    nextStem = `${prefix}${nextStem}${suffix}`.trim();
    const nextName = `${nextStem}${ext}`;
    if (!nextStem || nextName === entry.name) continue;
    try {
      validateEntryName(nextName);
    } catch (error) {
      skipped.push(`${entry.name}: ${(error as Error).message}`);
      continue;
    }
    const nextPath = joinPath(parentPath(entry.path), nextName);
    const nextKey = pathKey(nextPath);
    if (nextKey === pathKey(entry.path)) continue;
    if (taken.has(nextKey)) {
      skipped.push(`${entry.name}: nama tujuan sudah dipakai (${nextName})`);
      continue;
    }
    taken.add(nextKey);
    renames.set(pathKey(entry.path), { path: nextPath, name: nextName });
    changes.push({ from: entry.path, to: nextPath });
  }
  if (!renames.size) return { workspace, changes, skipped };
  const now = Date.now();
  const entries = workspace.entries.map((entry) => {
    const change = renames.get(pathKey(entry.path));
    return change ? { ...entry, path: change.path, name: change.name, modifiedAt: now } : entry;
  });
  return { workspace: touch(workspace, entries), changes, skipped };
}

export function deleteWorkspaceEntry(workspace: FileWorkspace, path: string): FileWorkspace {
  const currentPath = normalizeWorkspacePath(path);
  const entry = getWorkspaceEntry(workspace.entries, currentPath);
  if (!entry) return workspace;
  const key = pathKey(currentPath);
  const entries = workspace.entries.filter((item) => {
    const itemKey = pathKey(item.path);
    return itemKey !== key && !(entry.kind === 'folder' && itemKey.startsWith(`${key}/`));
  });
  return touch(workspace, entries);
}

function textCandidate(file: File, path: string): boolean {
  const mime = (file.type || guessMime(path)).toLowerCase();
  if (mime.startsWith('text/') || mime.includes('json') || mime.includes('xml') || mime.includes('javascript')) return true;
  const name = baseName(path).toLowerCase();
  if (name === '.gitignore' || name === '.env' || name === '.editorconfig') return true;
  const extension = name.includes('.') ? name.split('.').pop()! : '';
  return TEXT_EXTENSIONS.has(extension);
}

async function readWorkspaceFile(file: File, path: string): Promise<Pick<WorkspaceEntry, 'content' | 'blob'>> {
  if (textCandidate(file, path) && file.size <= MAX_EDITABLE_TEXT_BYTES) {
    const content = await file.text();
    if (!content.includes('\u0000')) return { content };
  }
  return { blob: file.slice(0, file.size, file.type || guessMime(path)) };
}

export async function importWorkspaceFiles(workspace: FileWorkspace, files: ImportedWorkspaceFile[]): Promise<ImportWorkspaceResult> {
  const entries = [...workspace.entries];
  const problems: string[] = [];
  let imported = 0;
  let replaced = 0;
  const now = Date.now();
  const addProblem = (message: string) => {
    if (problems.length < 20) problems.push(message);
  };

  for (const item of files) {
    const startLength = entries.length;
    try {
      const relative = (item.file as File & { webkitRelativePath?: string }).webkitRelativePath;
      const path = normalizeWorkspacePath(item.path || relative || item.file.name);
      if (!path) throw new Error('Path berkas kosong.');
      if (item.file.size > MAX_WORKSPACE_FILE_BYTES) throw new Error(`melebihi batas ${Math.round(MAX_WORKSPACE_FILE_BYTES / 1024 / 1024)} MB per berkas`);
      const parent = parentPath(path);
      const existing = getWorkspaceEntry(entries, path);
      if (existing?.kind === 'folder') throw new Error('path sudah dipakai folder');
      ensureFolder(entries, parent, now);
      const nextFileCount = entries.filter((entry) => entry.kind === 'file').length + (existing ? 0 : 1);
      const nextBytes = workspaceBytes(entries) - (existing?.kind === 'file' ? existing.size : 0) + item.file.size;
      if (entries.length >= MAX_WORKSPACE_ENTRIES || nextFileCount > MAX_WORKSPACE_ENTRIES) throw new Error(`workspace mencapai batas ${MAX_WORKSPACE_ENTRIES} entri`);
      if (nextBytes > MAX_WORKSPACE_BYTES) throw new Error('workspace mencapai batas total 50 MB');
      const data = await readWorkspaceFile(item.file, path);
      const entry: WorkspaceEntry = {
        path,
        name: baseName(path),
        kind: 'file',
        mime: item.file.type || guessMime(path),
        size: item.file.size,
        modifiedAt: item.file.lastModified || now,
        ...data,
      };
      if (existing) {
        entries[entries.findIndex((candidate) => candidate.path === existing.path)] = entry;
        replaced += 1;
      } else {
        entries.push(entry);
        imported += 1;
      }
    } catch (error) {
      entries.splice(startLength);
      addProblem(`${item.file.name}: ${(error as Error).message}`);
    }
  }

  return { workspace: touch(workspace, entries), imported, replaced, problems };
}

export function searchWorkspaceEntries(entries: WorkspaceEntry[], query: string): WorkspaceEntry[] {
  const needle = query.trim().toLocaleLowerCase('id-ID');
  if (!needle) return [];
  return entries.filter((entry) => entry.path.toLocaleLowerCase('id-ID').includes(needle));
}

export function sanitizeWorkspace(value: unknown): FileWorkspace | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Partial<FileWorkspace>;
  if (raw.v !== 1 || !Array.isArray(raw.entries)) return null;
  const entries: WorkspaceEntry[] = [];
  const seen = new Set<string>();
  for (const item of raw.entries) {
    if (!item || typeof item.path !== 'string' || (item.kind !== 'file' && item.kind !== 'folder')) continue;
    try {
      const path = normalizeWorkspacePath(item.path);
      const key = pathKey(path);
      if (!path || seen.has(key)) continue;
      seen.add(key);
      const name = baseName(path);
      entries.push({
        path,
        name,
        kind: item.kind,
        mime: typeof item.mime === 'string' ? item.mime : '',
        size: item.kind === 'file' ? Math.max(0, Number(item.size) || 0) : 0,
        modifiedAt: Number(item.modifiedAt) || Date.now(),
        ...(item.kind === 'file' && typeof item.content === 'string' ? { content: item.content } : {}),
        ...(item.kind === 'file' && typeof Blob !== 'undefined' && item.blob instanceof Blob ? { blob: item.blob } : {}),
      });
    } catch {
      /* entri rusak dilewati tanpa membatalkan workspace lain */
    }
  }
  return {
    v: 1,
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 80) : 'Workspace Saya',
    entries: entries.slice(0, MAX_WORKSPACE_ENTRIES),
    updatedAt: Number(raw.updatedAt) || Date.now(),
  };
}
