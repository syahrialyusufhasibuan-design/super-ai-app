'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle, Archive, Check, ChevronDown, ChevronRight, Copy, Download, Eye, FileJson, FilePlus, FileText, Folder, FolderPlus,
  HardDrive, Loader2, Move, Pencil, Plus, Save, Search, Trash2, Upload, X,
} from 'lucide-react';
import { buildZip } from '@/lib/file-zip';
import type { ZipEntry } from '@/lib/artifact-zip';
import { filesFromDataTransfer } from '@/lib/attachments';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import CsvTableEditor from '@/components/CsvTableEditor';
import {
  MAX_EDITABLE_TEXT_BYTES, MAX_WORKSPACE_BYTES, MAX_WORKSPACE_ENTRIES, baseName, copyWorkspaceEntry, createWorkspaceFile,
  createWorkspaceFolder, deleteWorkspaceEntry, emptyWorkspace, entryBlob, getWorkspaceEntry, importWorkspaceFiles,
  isEditableEntry, joinPath, listWorkspaceChildren, moveWorkspaceEntry, normalizeWorkspacePath, parentPath,
  renameWorkspaceBatch, renameWorkspaceEntry, searchWorkspaceEntries, updateWorkspaceFileContent, workspaceStats,
  type FileWorkspace, type ImportedWorkspaceFile, type WorkspaceEntry,
} from '@/lib/file-workspace';
import { deleteFileWorkspace, loadFileWorkspace, saveFileWorkspace } from '@/lib/file-workspace-store';
import { formatBytes } from '@/lib/storage-meter';
import { usePromptSeed } from '@/lib/hooks';
import { useStudioUndo } from '@/lib/studio-undo';
import { useStudioSendResult } from '@/components/SendToServiceBar';
import type { PromptSeed } from '@/lib/types';
import { kantorKeBaris, kantorKeTeks } from '@/lib/office-doc';
import { pdfToText } from '@/lib/pdf-text';
import { forge, matrixToCsv, TARGETS } from '@/lib/file-forge';

type SaveState = 'loading' | 'saving' | 'saved' | 'error';
type DialogState = { kind: 'folder' | 'file' | 'rename' | 'move' | 'delete' | 'clear' | 'batch'; path?: string; value: string };

function safeFilename(name: string): string {
  return (name || 'workspace').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').replace(/[. ]+$/g, '').slice(0, 80) || 'workspace';
}

const OFFICE_TEXT_EXT = new Set(['docx', 'odt', 'rtf', 'doc', 'pptx', 'odp', 'ppt']);
const OFFICE_SHEET_EXT = new Set(['xlsx', 'ods', 'xls']);

/** Nama unik di folder yang sama supaya hasil ekstraksi tidak menimpa berkas lain. */
function freeWorkspaceName(entries: WorkspaceEntry[], parent: string, rawName: string): string {
  const base = baseName(rawName);
  const dot = base.lastIndexOf('.');
  const stem = dot > 0 ? base.slice(0, dot) : base;
  const tail = dot > 0 ? base.slice(dot) : '';
  const parentKey = parent.toLocaleLowerCase('id-ID');
  const taken = new Set(
    entries.filter((entry) => parentPath(entry.path).toLocaleLowerCase('id-ID') === parentKey).map((entry) => entry.name.toLocaleLowerCase('id-ID')),
  );
  let name = base;
  let i = 2;
  while (taken.has(name.toLocaleLowerCase('id-ID'))) {
    name = `${stem}-${i}${tail}`;
    i += 1;
  }
  return name;
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function droppedFiles(dataTransfer: DataTransfer): Promise<ImportedWorkspaceFile[]> {
  return (await filesFromDataTransfer(dataTransfer)).map((file) => ({ file }));
}

export default function FileEditorStudio({ profileId, seed, onSeedApplied }: { profileId: string; seed?: PromptSeed | null; onSeedApplied?: () => void }) {
  const [panduan, setPanduan] = useState('');
  usePromptSeed(seed, setPanduan, onSeedApplied);
  const [workspace, setWorkspace] = useState<FileWorkspace>(() => emptyWorkspace());
  const [ready, setReady] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>('loading');
  const [selectedPath, setSelectedPath] = useState('');
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(['']));
  const [query, setQuery] = useState('');
  const [notice, setNotice] = useState('');
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const { pushUndo } = useStudioUndo();
  const [batchScope, setBatchScope] = useState('');
  const [batchForm, setBatchForm] = useState({ find: '', replace: '', prefix: '', suffix: '', useRegex: false, caseSensitive: false });
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [dragDepth, setDragDepth] = useState(0);
  const [previewUrl, setPreviewUrl] = useState('');
  const [editorMode, setEditorMode] = useState<'write' | 'preview'>('write');
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [replaceQuery, setReplaceQuery] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [useRegex, setUseRegex] = useState(false);
  const [matchIndex, setMatchIndex] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const saveRevision = useRef(0);
  const editorRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (folderInputRef.current) folderInputRef.current.setAttribute('webkitdirectory', '');
  }, []);

  useEffect(() => {
    setEditorMode('write');
  }, [selectedPath]);

  useEffect(() => {
    let active = true;
    setReady(false);
    setSaveState('loading');
    setSelectedPath('');
    setQuery('');
    setNotice('');
    loadFileWorkspace(profileId)
      .then((loaded) => {
        if (!active) return;
        setWorkspace(loaded ?? emptyWorkspace());
        setExpanded(new Set(['']));
        setSaveState('saved');
        setReady(true);
      })
      .catch((error) => {
        if (!active) return;
        setNotice(`Workspace belum dapat dimuat: ${(error as Error).message}`);
        setSaveState('error');
        setReady(true);
      });
    return () => { active = false; };
  }, [profileId]);

  const saveNow = useCallback(async () => {
    if (!ready) return;
    const revision = ++saveRevision.current;
    setSaveState('saving');
    try {
      await saveFileWorkspace(profileId, workspace);
      if (revision === saveRevision.current) setSaveState('saved');
    } catch (error) {
      if (revision === saveRevision.current) {
        setSaveState('error');
        setNotice(`Gagal menyimpan workspace: ${(error as Error).message}`);
      }
    }
  }, [profileId, ready, workspace]);

  useEffect(() => {
    if (!ready) return;
    setSaveState('saving');
    const timer = setTimeout(() => { void saveNow(); }, 700);
    return () => clearTimeout(timer);
  }, [ready, saveNow, workspace]);

  const stats = useMemo(() => workspaceStats(workspace), [workspace]);
  const selectedEntry = useMemo(() => getWorkspaceEntry(workspace.entries, selectedPath), [workspace.entries, selectedPath]);
  const searchResults = useMemo(() => searchWorkspaceEntries(workspace.entries, query), [workspace.entries, query]);
  const folders = useMemo(() => workspace.entries.filter((entry) => entry.kind === 'folder').sort((a, b) => a.path.localeCompare(b.path, 'id-ID')), [workspace.entries]);

  useStudioSendResult({
    studio: 'fileeditor',
    title: selectedEntry?.name || workspace.name || 'Studio File & Folder',
    brief: panduan.slice(0, 4000),
    fileName: selectedEntry?.name || `${workspace.name || 'workspace'}.md`,
    mime: 'text/plain',
    content: selectedEntry?.kind === 'file' && typeof selectedEntry.content === 'string'
      ? selectedEntry.content
      : workspace.entries.map((entry) => `${entry.kind} ${entry.path} (${entry.size} B)`).join('\n'),
  });

  useEffect(() => {
    if (!selectedEntry || selectedEntry.kind !== 'file' || typeof selectedEntry.content === 'string') {
      setPreviewUrl('');
      return;
    }
    const blob = entryBlob(selectedEntry);
    if (!blob || !/^(image|audio|video)\//.test(selectedEntry.mime)) {
      setPreviewUrl('');
      return;
    }
    const url = URL.createObjectURL(blob);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedEntry]);

  const apply = useCallback((next: FileWorkspace, select?: string) => {
    setWorkspace(next);
    if (select !== undefined) setSelectedPath(select);
  }, []);

  const selectedExtension = selectedEntry ? (baseName(selectedEntry.name).includes('.') ? baseName(selectedEntry.name).split('.').pop()!.toLowerCase() : '') : '';
  const isCsv = selectedExtension === 'csv' || selectedExtension === 'tsv';
  const isExtractable = OFFICE_TEXT_EXT.has(selectedExtension) || OFFICE_SHEET_EXT.has(selectedExtension) || selectedExtension === 'pdf';
  const isMarkdown = selectedExtension === 'md' || selectedExtension === 'markdown';
  const isHtml = selectedExtension === 'html' || selectedExtension === 'htm';
  const isJson = selectedExtension === 'json';
  const findResult = useMemo(() => {
    const content = selectedEntry?.content;
    if (!findOpen || !findQuery || typeof content !== 'string') return { matches: [] as { start: number; end: number }[], error: '' };
    try {
      const source = useRegex ? findQuery : findQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(source, `${caseSensitive ? '' : 'i'}g`);
      const matches = Array.from(content.matchAll(regex)).slice(0, 1000).map((match) => ({ start: match.index ?? 0, end: (match.index ?? 0) + match[0].length }));
      return { matches, error: '' };
    } catch (error) {
      return { matches: [] as { start: number; end: number }[], error: `Pola regex tidak valid: ${(error as Error).message}` };
    }
  }, [caseSensitive, findOpen, findQuery, selectedEntry?.content, useRegex]);
  const updateContent = (content: string) => {
    if (!selectedEntry) return;
    try {
      apply(updateWorkspaceFileContent(workspace, selectedEntry.path, content), selectedEntry.path);
    } catch (error) {
      setNotice((error as Error).message);
    }
  };
  const formatJson = () => {
    if (!selectedEntry || typeof selectedEntry.content !== 'string') return;
    try {
      updateContent(JSON.stringify(JSON.parse(selectedEntry.content), null, 2));
      setNotice('JSON diformat dengan indentasi 2 spasi.');
    } catch (error) {
      setNotice(`JSON belum valid: ${(error as Error).message}`);
    }
  };
  const validateJson = () => {
    if (!selectedEntry || typeof selectedEntry.content !== 'string') return;
    try {
      JSON.parse(selectedEntry.content);
      setNotice('JSON valid.');
    } catch (error) {
      setNotice(`JSON belum valid: ${(error as Error).message}`);
    }
  };

  useEffect(() => { setMatchIndex(0); }, [findQuery, selectedPath, selectedEntry?.content]);

  const pilihKecocokan = (index: number) => {
    const match = findResult.matches[index];
    if (!match) return;
    setMatchIndex(index);
    requestAnimationFrame(() => {
      editorRef.current?.focus();
      editorRef.current?.setSelectionRange(match.start, match.end);
    });
  };
  const kecocokanBerikutnya = () => {
    if (!findResult.matches.length) return;
    pilihKecocokan((matchIndex + 1) % findResult.matches.length);
  };
  const gantiSekarang = () => {
    const match = findResult.matches[matchIndex] ?? findResult.matches[0];
    if (!match || !selectedEntry || typeof selectedEntry.content !== 'string') return;
    updateContent(`${selectedEntry.content.slice(0, match.start)}${replaceQuery}${selectedEntry.content.slice(match.end)}`);
    setNotice('Satu kecocokan diganti.');
  };
  const gantiSemua = () => {
    if (!findResult.matches.length || !selectedEntry || typeof selectedEntry.content !== 'string') return;
    try {
      const source = useRegex ? findQuery : findQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(source, `${caseSensitive ? '' : 'i'}g`);
      const content = useRegex
        ? selectedEntry.content.replace(regex, replaceQuery)
        : selectedEntry.content.replace(regex, () => replaceQuery);
      updateContent(content);
      setNotice(`${findResult.matches.length >= 1000 ? 'Minimal 1.000' : findResult.matches.length} kecocokan diganti.`);
    } catch (error) {
      setNotice(`Penggantian gagal: ${(error as Error).message}`);
    }
  };

  const toggleFolder = (path: string) => {
    setSelectedPath(path);
    setExpanded((previous) => {
      const next = new Set(previous);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const activeParent = selectedEntry?.kind === 'folder' ? selectedEntry.path : selectedEntry ? parentPath(selectedEntry.path) : '';

  const openCreate = (kind: 'folder' | 'file') => {
    setDialog({ kind, value: kind === 'folder' ? 'Folder Baru' : 'catatan.txt' });
  };

  const openBatchRename = () => {
    setBatchScope(activeParent);
    setBatchForm({ find: '', replace: '', prefix: '', suffix: '', useRegex: false, caseSensitive: false });
    setDialog({ kind: 'batch', value: '' });
  };

  /** Pratinjau ganti nama massal dihitung langsung tanpa mengubah workspace. */
  const batchPreview = useMemo(() => {
    if (dialog?.kind !== 'batch') return null;
    try {
      const result = renameWorkspaceBatch(workspace, { scopePath: batchScope, ...batchForm });
      return { changes: result.changes, skipped: result.skipped, error: '' };
    } catch (error) {
      return { changes: [], skipped: [], error: (error as Error).message };
    }
  }, [dialog?.kind, workspace, batchScope, batchForm]);

  /** Duplikat berkas atau folder beserta isinya, lalu pilih salinannya. */
  const duplikat = (entry: WorkspaceEntry) => {
    try {
      const next = copyWorkspaceEntry(workspace, entry.path);
      const salinan = next.entries.find((item) => !workspace.entries.some((old) => old.path === item.path) && parentPath(item.path) === parentPath(entry.path));
      if (salinan) {
        setExpanded((previous) => new Set([...Array.from(previous), parentPath(salinan.path)]));
        apply(next, salinan.path);
        setNotice(`Salinan dibuat: “${salinan.name}”.`);
      } else {
        apply(next, entry.path);
      }
      setDialog(null);
    } catch (error) {
      setNotice((error as Error).message);
    }
  };

  const submitDialog = async () => {
    if (!dialog) return;
    try {
      if (dialog.kind === 'folder') {
        const next = createWorkspaceFolder(workspace, activeParent, dialog.value);
        const path = joinPath(normalizeWorkspacePath(activeParent), dialog.value.trim());
        setExpanded((previous) => new Set([...Array.from(previous), normalizeWorkspacePath(activeParent), path]));
        apply(next, path);
      } else if (dialog.kind === 'file') {
        const next = createWorkspaceFile(workspace, activeParent, dialog.value, '');
        const path = joinPath(normalizeWorkspacePath(activeParent), dialog.value.trim());
        setExpanded((previous) => new Set([...Array.from(previous), normalizeWorkspacePath(activeParent)]));
        apply(next, path);
      } else if (dialog.kind === 'rename' && dialog.path) {
        const entry = getWorkspaceEntry(workspace.entries, dialog.path);
        if (!entry) throw new Error('Entri tidak ditemukan.');
        const next = renameWorkspaceEntry(workspace, dialog.path, dialog.value);
        apply(next, joinPath(parentPath(entry.path), dialog.value.trim()));
      } else if (dialog.kind === 'move' && dialog.path) {
        const entry = getWorkspaceEntry(workspace.entries, dialog.path);
        if (!entry) throw new Error('Entri tidak ditemukan.');
        const next = moveWorkspaceEntry(workspace, dialog.path, dialog.value);
        apply(next, joinPath(normalizeWorkspacePath(dialog.value), entry.name));
        setExpanded((previous) => new Set([...Array.from(previous), normalizeWorkspacePath(dialog.value)]));
      } else if (dialog.kind === 'delete' && dialog.path) {
        const entry = getWorkspaceEntry(workspace.entries, dialog.path);
        if (!entry) throw new Error('Entri tidak ditemukan.');
        const previous = workspace;
        const previousSelected = selectedPath;
        const previousExpanded = new Set(expanded);
        const next = deleteWorkspaceEntry(workspace, entry.path);
        apply(next, parentPath(entry.path));
        setNotice(`“${entry.name}” dihapus.`);
        pushUndo(`“${entry.name}” dihapus`, () => {
          apply(previous, previousSelected);
          setExpanded(previousExpanded);
          setNotice(`“${entry.name}” dikembalikan.`);
          // Pulihkan langsung ke penyimpanan, jangan menunggu debounce.
          setSaveState('saving');
          void saveFileWorkspace(profileId, previous)
            .then(() => setSaveState('saved'))
            .catch((error) => {
              setSaveState('error');
              setNotice(`Gagal menyimpan workspace: ${(error as Error).message}`);
            });
        });
      } else if (dialog.kind === 'batch') {
        const result = renameWorkspaceBatch(workspace, { scopePath: batchScope, ...batchForm });
        if (!result.changes.length) throw new Error('Belum ada nama berkas yang berubah. Isi kata yang dicari, awalan, atau akhiran lebih dulu.');
        apply(result.workspace, selectedPath);
        setNotice(`${result.changes.length} berkas diganti namanya${result.skipped.length ? ` · ${result.skipped.length} dilewati karena bentrok atau tidak valid` : ''}.`);
      } else if (dialog.kind === 'clear') {
        const previous = workspace;
        const previousSelected = selectedPath;
        const previousExpanded = new Set(expanded);
        await deleteFileWorkspace(profileId);
        apply(emptyWorkspace(workspace.name), '');
        setExpanded(new Set(['']));
        setNotice('Workspace dikosongkan.');
        setSaveState('saved');
        pushUndo('Workspace file dikosongkan', () => {
          apply(previous, previousSelected);
          setExpanded(previousExpanded);
          setNotice('Workspace dikembalikan.');
          // Pulihkan langsung ke penyimpanan, jangan menunggu debounce.
          setSaveState('saving');
          void saveFileWorkspace(profileId, previous)
            .then(() => setSaveState('saved'))
            .catch((error) => {
              setSaveState('error');
              setNotice(`Gagal menyimpan workspace: ${(error as Error).message}`);
            });
        });
      }
      setDialog(null);
    } catch (error) {
      setNotice((error as Error).message);
    }
  };

  const remove = (entry: WorkspaceEntry) => {
    setDialog({ kind: 'delete', path: entry.path, value: entry.name });
  };

  const importFiles = async (files: ImportedWorkspaceFile[]) => {
    if (!files.length || importing) return;
    setImporting(true);
    setNotice('');
    try {
      const before = new Set(workspace.entries.map((entry) => entry.path));
      const result = await importWorkspaceFiles(workspace, files);
      apply(result.workspace);
      const firstNew = result.workspace.entries.find((entry) => !before.has(entry.path) && entry.kind === 'file');
      if (firstNew) {
        setSelectedPath(firstNew.path);
        const parents = firstNew.path.split('/').slice(0, -1);
        setExpanded((previous) => new Set([...Array.from(previous), ...parents.map((_, index) => parents.slice(0, index + 1).join('/'))]));
      }
      const summary = `${result.imported} berkas diimpor${result.replaced ? `, ${result.replaced} diperbarui` : ''}.`;
      setNotice(result.problems.length ? `${summary} ${result.problems.join(' ')}` : summary);
    } catch (error) {
      setNotice(`Impor gagal: ${(error as Error).message}`);
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
      if (folderInputRef.current) folderInputRef.current.value = '';
    }
  };

  const exportZip = async () => {
    const files = workspace.entries.filter((entry) => entry.kind === 'file');
    if (!files.length) {
      setNotice('Workspace masih kosong. Tambahkan berkas sebelum mengekspor ZIP.');
      return;
    }
    setExporting(true);
    try {
      const entries: ZipEntry[] = [];
      for (const entry of files) {
        const blob = entryBlob(entry);
        if (!blob) continue;
        entries.push({ path: entry.path, data: new Uint8Array(await blob.arrayBuffer()) });
      }
      const bytes = await buildZip(entries);
      downloadBlob(new Blob([bytes as unknown as BlobPart], { type: 'application/zip' }), `${safeFilename(workspace.name)}.zip`);
      setNotice(`ZIP berisi ${entries.length} berkas dengan struktur folder asal.`);
    } catch (error) {
      setNotice(`Ekspor ZIP gagal: ${(error as Error).message}`);
    } finally {
      setExporting(false);
    }
  };

  const downloadEntry = (entry: WorkspaceEntry) => {
    const blob = entryBlob(entry);
    if (!blob) return;
    downloadBlob(blob, entry.name);
  };

  /** Word/Excel/PowerPoint/PDF dibaca di perangkat lalu dijadikan berkas teks/tabel baru yang bisa disunting. */
  const suntingSebagaiTeks = async () => {
    if (!selectedEntry || selectedEntry.kind !== 'file' || typeof selectedEntry.content === 'string') return;
    const blob = entryBlob(selectedEntry);
    if (!blob) {
      setNotice('Isi berkas tidak tersedia di perangkat ini.');
      return;
    }
    const parent = parentPath(selectedEntry.path);
    const base = selectedEntry.name.replace(/\.[^.]+$/, '') || 'berkas';
    setNotice('Membaca isi berkas di perangkat…');
    try {
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const openFolders = (path: string) =>
        setExpanded((previous) => new Set([...Array.from(previous), ...path.split('/').slice(0, -1).map((_, i, all) => all.slice(0, i + 1).join('/'))]));
      if (OFFICE_SHEET_EXT.has(selectedExtension)) {
        const sheets = await kantorKeBaris(bytes, selectedEntry.name);
        const berisi = sheets.filter((sheet) => sheet.rows.length > 0);
        if (!berisi.length) throw new Error('Lembar kerja ini tidak memuat sel yang berisi data.');
        let next = workspace;
        let first = '';
        for (const sheet of berisi) {
          const aman = (sheet.nama || 'lembar').replace(/[\\/:*?"<>|]+/g, '-').slice(0, 40);
          const name = freeWorkspaceName(next.entries, parent, `${base}-${aman}.csv`);
          next = createWorkspaceFile(next, parent, name, matrixToCsv(sheet.rows));
          if (!first) first = joinPath(parent, name);
        }
        apply(next, first);
        openFolders(first);
        setNotice(`${selectedEntry.name} dibaca jadi ${berisi.length} tabel CSV yang bisa disunting. Berkas asli tetap utuh; ekspor lagi ke Excel lewat tombol Excel.`);
        return;
      }
      let content = '';
      let targetName = `${base}.md`;
      let info = '';
      if (selectedExtension === 'pdf') {
        content = await pdfToText(bytes);
        if (!content.trim()) throw new Error('PDF ini tidak punya teks yang bisa dibaca (mungkin hasil pindai gambar).');
        targetName = `${base}.txt`;
        info = 'teks PDF berhasil diambil';
      } else {
        const hasil = await kantorKeTeks(bytes, selectedEntry.name, true);
        content = hasil.teks;
        if (!content.trim()) throw new Error('Dokumen ini tidak memuat teks yang bisa diambil.');
        info = hasil.catatan;
      }
      const name = freeWorkspaceName(workspace.entries, parent, targetName);
      const next = createWorkspaceFile(workspace, parent, name, content);
      apply(next, joinPath(parent, name));
      openFolders(joinPath(parent, name));
      setNotice(`${selectedEntry.name} sekarang bisa disunting sebagai ${name} (${info}). Berkas asli tidak diubah.`);
    } catch (error) {
      setNotice(`Belum bisa dijadikan teks yang disunting: ${(error as Error).message}`);
    }
  };

  /** Isi yang sudah disunting bisa langsung diekspor jadi Word, PDF, atau Excel. */
  const eksporTeks = async (targetId: 'docx' | 'pdf' | 'xlsx') => {
    if (!selectedEntry || typeof selectedEntry.content !== 'string') return;
    try {
      setNotice('Menyusun berkas ekspor…');
      const tabel = isCsv || selectedExtension === 'json';
      const source = tabel
        ? new File([selectedEntry.content], selectedExtension === 'json' ? 'data.json' : 'tabel.csv', { type: selectedExtension === 'json' ? 'application/json' : 'text/csv' })
        : new File([selectedEntry.content], 'dokumen.md', { type: 'text/markdown' });
      const daftar = selectedExtension === 'json' ? TARGETS.json : selectedExtension === 'html' || selectedExtension === 'htm' ? TARGETS.html : tabel ? TARGETS.csv : TARGETS.markdown;
      const target = daftar.find((item) => item.id === targetId) ?? TARGETS.markdown.find((item) => item.id === targetId);
      if (!target) throw new Error('Format itu tidak tersedia untuk berkas ini.');
      const hasil = await forge(source, target);
      downloadBlob(hasil.blob, hasil.name);
      setNotice(`${selectedEntry.name} diekspor ke ${hasil.name} · ${hasil.note}`);
    } catch (error) {
      setNotice(`Ekspor gagal: ${(error as Error).message}`);
    }
  };

  const renderTree = (parent: string, depth: number): React.ReactNode => listWorkspaceChildren(workspace.entries, parent).map((entry) => {
    const open = expanded.has(entry.path);
    const selected = selectedPath === entry.path;
    return (
      <div key={entry.path}>
        <div
          className={`group flex items-center gap-1 rounded-lg pr-1 text-xs transition ${selected ? 'bg-indigo-500/20 text-white' : 'text-zinc-400 hover:bg-white/5 hover:text-zinc-200'}`}
          style={{ paddingLeft: `${8 + depth * 14}px` }}
        >
          <button
            className="flex min-w-0 flex-1 items-center gap-1.5 py-2 text-left"
            onClick={() => entry.kind === 'folder' ? toggleFolder(entry.path) : setSelectedPath(entry.path)}
            title={entry.path}
          >
            {entry.kind === 'folder' ? (
              <>
                {open ? <ChevronDown className="h-3.5 w-3.5 shrink-0" /> : <ChevronRight className="h-3.5 w-3.5 shrink-0" />}
                <Folder className="h-4 w-4 shrink-0 text-cyan-300/80" />
              </>
            ) : <FileText className="ml-5 h-4 w-4 shrink-0 text-zinc-500" />}
            <span className="truncate">{entry.name}</span>
          </button>
          <div className="flex shrink-0 opacity-0 transition group-hover:opacity-100 group-focus-within:opacity-100">
            <button onClick={() => duplikat(entry)} className="rounded p-1 hover:bg-white/10" title={`Duplikat ${entry.name}`}>
              <Copy className="h-3 w-3" />
            </button>
            <button onClick={() => setDialog({ kind: 'rename', path: entry.path, value: entry.name })} className="rounded p-1 hover:bg-white/10" title={`Ganti nama ${entry.name}`}>
              <Pencil className="h-3 w-3" />
            </button>
            <button onClick={() => remove(entry)} className="rounded p-1 hover:bg-rose-500/15 hover:text-rose-300" title={`Hapus ${entry.name}`}>
              <Trash2 className="h-3 w-3" />
            </button>
          </div>
        </div>
        {entry.kind === 'folder' && open && renderTree(entry.path, depth + 1)}
      </div>
    );
  });

  const saveLabel = saveState === 'loading' ? 'Memuat workspace' : saveState === 'saving' ? 'Menyimpan…' : saveState === 'error' ? 'Gagal menyimpan' : 'Tersimpan di perangkat';

  return (
    <section
      className="relative flex h-full min-h-0 flex-col bg-[#090B10]"
      onDragEnter={(event) => { event.preventDefault(); setDragDepth((value) => value + 1); }}
      onDragOver={(event) => event.preventDefault()}
      onDragLeave={(event) => { event.preventDefault(); setDragDepth((value) => Math.max(0, value - 1)); }}
      onDrop={async (event) => {
        event.preventDefault();
        setDragDepth(0);
        try {
          await importFiles(await droppedFiles(event.dataTransfer));
        } catch (error) {
          setNotice(`Folder tidak dapat dibaca: ${(error as Error).message}`);
        }
      }}
    >
      <header className="shrink-0 border-b border-white/5 bg-[#0B0E17]/80 px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <Folder className="h-5 w-5 text-cyan-300" />
            <div>
              <h1 className="text-lg font-bold text-white">Studio File &amp; Folder</h1>
              <p className="text-[11px] text-zinc-500">Workspace virtual lokal · file asal tidak ditimpa</p>
            </div>
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <span className={`chip ${saveState === 'error' ? '!border-rose-500/40 !text-rose-300' : saveState === 'saving' || saveState === 'loading' ? '!border-amber-500/30 !text-amber-200' : '!border-emerald-500/30 !text-emerald-300'}`}>
              {saveState === 'saving' || saveState === 'loading' ? <Loader2 className="mr-1 inline h-3 w-3 animate-spin" /> : saveState === 'saved' ? <Check className="mr-1 inline h-3 w-3" /> : <AlertTriangle className="mr-1 inline h-3 w-3" />}
              {saveLabel}
            </span>
            <button onClick={() => fileInputRef.current?.click()} className="btn btn-ghost !py-1.5 text-xs" disabled={!ready || importing}>
              <Upload className="h-3.5 w-3.5" /> Impor file
            </button>
            <button onClick={() => folderInputRef.current?.click()} className="btn btn-ghost !py-1.5 text-xs" disabled={!ready || importing}>
              <FolderPlus className="h-3.5 w-3.5" /> Impor folder
            </button>
            <button onClick={exportZip} className="btn btn-primary !py-1.5 text-xs" disabled={!ready || exporting}>
              {exporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Archive className="h-3.5 w-3.5" />} Ekspor ZIP
            </button>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-zinc-500">
          <input
            value={workspace.name}
            onChange={(event) => setWorkspace((previous) => ({ ...previous, name: event.target.value.slice(0, 80), updatedAt: Date.now() }))}
            onBlur={() => { if (!workspace.name.trim()) setWorkspace((previous) => ({ ...previous, name: 'Workspace Saya', updatedAt: Date.now() })); }}
            className="input !w-auto !py-1 text-xs font-semibold text-zinc-200"
            aria-label="Nama workspace"
          />
          <span>{stats.files} berkas</span><span>·</span><span>{stats.folders} folder</span><span>·</span><span>{formatBytes(stats.bytes)}</span>
          <span>·</span><span>{stats.editable} bisa disunting</span>
          <span className="ml-auto hidden sm:inline">Batas {MAX_WORKSPACE_ENTRIES} entri · {formatBytes(MAX_WORKSPACE_BYTES)} · teks {formatBytes(MAX_EDITABLE_TEXT_BYTES)}</span>
        </div>
        {notice && (
          <div className="mt-2 flex items-start gap-2 rounded-xl border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-[11px] leading-relaxed text-amber-100">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span className="min-w-0 flex-1">{notice}</span>
            <button onClick={() => setNotice('')} className="shrink-0 rounded p-0.5 hover:bg-white/10" title="Tutup pesan"><X className="h-3.5 w-3.5" /></button>
          </div>
        )}
        {panduan && (
          <div className="mt-2 flex items-start gap-2 rounded-xl border border-cyan-500/20 bg-cyan-500/10 px-3 py-2 text-[11px] leading-relaxed text-cyan-100">
            <Pencil className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span className="min-w-0 flex-1 whitespace-pre-line"><span className="font-semibold">Permintaan modul katalog:</span>{'\n'}{panduan}</span>
            <button onClick={() => setPanduan('')} className="shrink-0 rounded p-0.5 hover:bg-white/10" title="Tutup panduan modul"><X className="h-3.5 w-3.5" /></button>
          </div>
        )}
      </header>

      <input ref={fileInputRef} type="file" multiple className="hidden" onChange={(event) => { void importFiles(Array.from(event.target.files ?? [], (file) => ({ file }))); }} />
      <input ref={folderInputRef} type="file" multiple className="hidden" onChange={(event) => { void importFiles(Array.from(event.target.files ?? [], (file) => ({ file }))); }} />

      <div className="grid min-h-0 flex-1 gap-3 overflow-y-auto p-3 lg:grid-cols-[300px_minmax(0,1fr)] lg:overflow-hidden">
        <aside className="flex min-h-[280px] flex-col overflow-hidden rounded-2xl border border-white/5 bg-[#0F141E] lg:min-h-0">
          <div className="flex items-center gap-2 border-b border-white/5 p-3">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-zinc-600" />
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Cari path…" className="input !py-1.5 pl-8 text-xs" />
            </div>
            <button onClick={() => openCreate('folder')} className="btn btn-ghost !px-2 !py-1.5" title="Folder baru"><FolderPlus className="h-4 w-4" /></button>
            <button onClick={() => openCreate('file')} className="btn btn-ghost !px-2 !py-1.5" title="Berkas teks baru"><FilePlus className="h-4 w-4" /></button>
            <button onClick={openBatchRename} className="btn btn-ghost !px-2 !py-1.5" title="Ganti nama banyak berkas sekaligus"><Pencil className="h-4 w-4" /></button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-2">
            {!ready ? (
              <div className="flex h-full items-center justify-center gap-2 text-xs text-zinc-500"><Loader2 className="h-4 w-4 animate-spin" /> Memuat workspace…</div>
            ) : query.trim() ? (
              <div className="space-y-1">
                {searchResults.map((entry) => (
                  <button key={entry.path} onClick={() => setSelectedPath(entry.path)} className={`flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-xs ${selectedPath === entry.path ? 'bg-indigo-500/20 text-white' : 'text-zinc-400 hover:bg-white/5'}`}>
                    {entry.kind === 'folder' ? <Folder className="h-4 w-4 shrink-0 text-cyan-300" /> : <FileText className="h-4 w-4 shrink-0 text-zinc-500" />}
                    <span className="truncate" title={entry.path}>{entry.path}</span>
                  </button>
                ))}
                {!searchResults.length && <p className="p-4 text-center text-xs text-zinc-600">Tidak ada path yang cocok.</p>}
              </div>
            ) : (
              <>
                <button onClick={() => setSelectedPath('')} className={`mb-1 flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-xs ${!selectedPath ? 'bg-indigo-500/20 text-white' : 'text-zinc-300 hover:bg-white/5'}`}>
                  <HardDrive className="h-4 w-4 text-cyan-300" /><span className="truncate">{workspace.name}</span>
                </button>
                {renderTree('', 0)}
                {!workspace.entries.length && (
                  <div className="m-2 rounded-xl border border-dashed border-white/10 p-4 text-center">
                    <Folder className="mx-auto mb-2 h-7 w-7 text-zinc-700" />
                    <p className="text-xs text-zinc-400">Workspace masih kosong.</p>
                    <p className="mt-1 text-[10px] leading-relaxed text-zinc-600">Impor file/folder atau buat berkas teks baru. Folder yang dijatuhkan ke panel ini ikut dibaca rekursif.</p>
                  </div>
                )}
              </>
            )}
          </div>
          <div className="flex items-center gap-1 border-t border-white/5 p-2">
            <button onClick={() => openCreate('folder')} className="btn btn-ghost flex-1 !py-1.5 text-[11px]"><Plus className="h-3.5 w-3.5" /> Folder</button>
            <button onClick={() => openCreate('file')} className="btn btn-ghost flex-1 !py-1.5 text-[11px]"><Plus className="h-3.5 w-3.5" /> Teks</button>
            <button onClick={() => setDialog({ kind: 'clear', value: '' })} className="btn !px-2 !py-1.5 text-rose-300 hover:bg-rose-500/10" title="Kosongkan workspace"><Trash2 className="h-3.5 w-3.5" /></button>
          </div>
        </aside>

        <main className="flex min-h-[420px] flex-col overflow-hidden rounded-2xl border border-white/5 bg-[#0F141E] lg:min-h-0">
          {!selectedEntry ? (
            <div className="flex h-full flex-col items-center justify-center p-8 text-center">
              <div className="rounded-2xl border border-white/5 bg-white/[0.02] p-5">
                <Folder className="mx-auto mb-3 h-10 w-10 text-cyan-300/70" />
                <h2 className="text-base font-semibold text-white">Pilih berkas untuk mulai menyunting</h2>
                <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-zinc-500">
                  Berkas teks dapat diedit langsung. Gambar, audio, video, PDF, dan Office tetap bisa dipratinjau atau diunduh, tetapi isi binernya tidak diubah seolah-olah teks.
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  <button onClick={() => fileInputRef.current?.click()} className="btn btn-ghost !py-1.5 text-xs"><Upload className="h-3.5 w-3.5" /> Pilih file</button>
                  <button onClick={() => folderInputRef.current?.click()} className="btn btn-ghost !py-1.5 text-xs"><FolderPlus className="h-3.5 w-3.5" /> Pilih folder</button>
                  <button onClick={() => openCreate('file')} className="btn btn-primary !py-1.5 text-xs"><FilePlus className="h-3.5 w-3.5" /> Buat teks</button>
                </div>
              </div>
            </div>
          ) : selectedEntry.kind === 'folder' ? (
            <div className="flex h-full flex-col">
              <div className="flex flex-wrap items-center gap-2 border-b border-white/5 px-4 py-3">
                <Folder className="h-5 w-5 text-cyan-300" />
                <div className="min-w-0">
                  <h2 className="truncate text-sm font-semibold text-white">{selectedEntry.name}</h2>
                  <p className="truncate text-[10px] text-zinc-600">{selectedEntry.path || '/'}</p>
                </div>
                <div className="ml-auto flex gap-2">
                  <button onClick={() => openCreate('file')} className="btn btn-ghost !py-1.5 text-xs"><FilePlus className="h-3.5 w-3.5" /> Berkas</button>
                  <button onClick={() => openCreate('folder')} className="btn btn-ghost !py-1.5 text-xs"><FolderPlus className="h-3.5 w-3.5" /> Folder</button>
                  <button onClick={() => setDialog({ kind: 'move', path: selectedEntry.path, value: parentPath(selectedEntry.path) })} className="btn btn-ghost !py-1.5 text-xs"><Move className="h-3.5 w-3.5" /> Pindah</button>
                  <button onClick={() => setDialog({ kind: 'rename', path: selectedEntry.path, value: selectedEntry.name })} className="btn btn-ghost !py-1.5 text-xs"><Pencil className="h-3.5 w-3.5" /> Ganti nama</button>
                </div>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto p-4">
                {listWorkspaceChildren(workspace.entries, selectedEntry.path).map((entry) => (
                  <button key={entry.path} onClick={() => setSelectedPath(entry.path)} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm hover:bg-white/5">
                    {entry.kind === 'folder' ? <Folder className="h-4 w-4 text-cyan-300" /> : <FileText className="h-4 w-4 text-zinc-500" />}
                    <span className="min-w-0 flex-1 truncate text-zinc-200">{entry.name}</span>
                    <span className="text-[10px] text-zinc-600">{entry.kind === 'file' ? formatBytes(entry.size) : 'folder'}</span>
                  </button>
                ))}
                {!listWorkspaceChildren(workspace.entries, selectedEntry.path).length && <p className="p-6 text-center text-xs text-zinc-600">Folder ini kosong.</p>}
              </div>
            </div>
          ) : isEditableEntry(selectedEntry) ? (
            <>
              <div className="flex flex-wrap items-center gap-2 border-b border-white/5 px-4 py-3">
                <FileText className="h-5 w-5 text-cyan-300" />
                <div className="min-w-0">
                  <h2 className="truncate text-sm font-semibold text-white">{selectedEntry.name}</h2>
                  <p className="truncate text-[10px] text-zinc-600">{selectedEntry.path}</p>
                </div>
                <span className="chip !py-0.5 !text-[10px]">{isCsv ? 'tabel' : isMarkdown || isHtml ? 'teks + pratinjau' : isJson ? 'JSON' : 'teks'} · {formatBytes(selectedEntry.size)}</span>
                <div className="flex flex-wrap items-center gap-1">
                  <span className="text-[10px] uppercase tracking-wider text-zinc-500">Ekspor</span>
                  {(['docx', 'pdf', 'xlsx'] as const).map((id) => (
                    <button
                      key={id}
                      onClick={() => void eksporTeks(id)}
                      className="btn btn-ghost !px-2 !py-1 text-[10px]"
                      title={`Unduh isi yang sudah disunting sebagai ${id === 'docx' ? 'Word' : id === 'pdf' ? 'PDF' : 'Excel'}`}
                    >
                      <Download className="h-3 w-3" /> {id === 'docx' ? 'Word' : id === 'pdf' ? 'PDF' : 'Excel'}
                    </button>
                  ))}
                </div>
                <div className="ml-auto flex flex-wrap gap-2">
                  {(isMarkdown || isHtml) && (
                    <>
                      <button onClick={() => setEditorMode('write')} className={`btn !px-2 !py-1.5 text-[10px] ${editorMode === 'write' ? 'bg-cyan-500/20 text-cyan-100' : 'btn-ghost'}`}>Teks</button>
                      <button onClick={() => setEditorMode('preview')} className={`btn !px-2 !py-1.5 text-[10px] ${editorMode === 'preview' ? 'bg-cyan-500/20 text-cyan-100' : 'btn-ghost'}`}><Eye className="h-3 w-3" /> Pratinjau</button>
                    </>
                  )}
                  {isJson && (
                    <>
                      <button onClick={formatJson} className="btn btn-ghost !px-2 !py-1.5 text-[10px]"><FileJson className="h-3 w-3" /> Format</button>
                      <button onClick={validateJson} className="btn btn-ghost !px-2 !py-1.5 text-[10px]"><Check className="h-3 w-3" /> Validasi</button>
                    </>
                  )}
                  {!isCsv && <button onClick={() => setFindOpen((open) => !open)} className={`btn !px-2 !py-1.5 text-[10px] ${findOpen ? 'bg-cyan-500/20 text-cyan-100' : 'btn-ghost'}`}><Search className="h-3 w-3" /> Cari</button>}
                  <button onClick={() => setDialog({ kind: 'move', path: selectedEntry.path, value: parentPath(selectedEntry.path) })} className="btn btn-ghost !px-2 !py-1.5" title="Pindahkan berkas"><Move className="h-3.5 w-3.5" /></button>
                  <button onClick={() => duplikat(selectedEntry)} className="btn btn-ghost !px-2 !py-1.5" title="Duplikat berkas atau folder"><Copy className="h-3.5 w-3.5" /></button>
                  <button onClick={() => setDialog({ kind: 'rename', path: selectedEntry.path, value: selectedEntry.name })} className="btn btn-ghost !px-2 !py-1.5" title="Ganti nama"><Pencil className="h-3.5 w-3.5" /></button>
                  <button onClick={() => downloadEntry(selectedEntry)} className="btn btn-ghost !px-2 !py-1.5" title="Unduh berkas"><Download className="h-3.5 w-3.5" /></button>
                  <button onClick={saveNow} className="btn btn-primary !py-1.5 text-xs"><Save className="h-3.5 w-3.5" /> Simpan</button>
                </div>
              </div>
              {findOpen && !isCsv && editorMode === 'write' && (
                <div className="border-b border-white/5 bg-[#0b1019] px-3 py-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <input value={findQuery} onChange={(e) => setFindQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') kecocokanBerikutnya(); if (e.key === 'Escape') setFindOpen(false); }} placeholder="Cari teks…" className="input !w-auto min-w-[160px] flex-1 !py-1.5 text-xs" aria-label="Teks yang dicari" />
                    <span className="text-[10px] text-zinc-500">{findResult.error || (findResult.matches.length ? `${matchIndex + 1}/${findResult.matches.length >= 1000 ? '1000+' : findResult.matches.length}` : '0 cocok')}</span>
                    <button onClick={kecocokanBerikutnya} disabled={!findResult.matches.length} className="btn btn-ghost !px-2 !py-1 text-[10px] disabled:opacity-35">Berikutnya</button>
                    <button onClick={() => setFindOpen(false)} className="rounded p-1 text-zinc-500 hover:bg-white/10" title="Tutup cari"><X className="h-3.5 w-3.5" /></button>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <input value={replaceQuery} onChange={(e) => setReplaceQuery(e.target.value)} placeholder="Ganti dengan…" className="input !w-auto min-w-[160px] flex-1 !py-1.5 text-xs" aria-label="Teks pengganti" />
                    <button onClick={gantiSekarang} disabled={!findResult.matches.length} className="btn btn-ghost !px-2 !py-1 text-[10px] disabled:opacity-35">Ganti ini</button>
                    <button onClick={gantiSemua} disabled={!findResult.matches.length} className="btn btn-ghost !px-2 !py-1 text-[10px] disabled:opacity-35">Ganti semua</button>
                    <label className="flex items-center gap-1 text-[10px] text-zinc-500"><input type="checkbox" checked={caseSensitive} onChange={(e) => setCaseSensitive(e.target.checked)} className="accent-cyan-400" /> Aa</label>
                    <label className="flex items-center gap-1 text-[10px] text-zinc-500"><input type="checkbox" checked={useRegex} onChange={(e) => setUseRegex(e.target.checked)} className="accent-cyan-400" /> Regex</label>
                  </div>
                  {findResult.error && <p className="mt-1 text-[10px] text-rose-300">{findResult.error}</p>}
                </div>
              )}
              {isCsv ? (
                <CsvTableEditor key={selectedEntry.path} content={selectedEntry.content} onChange={updateContent} delimiter={selectedExtension === 'tsv' ? '\t' : ','} />
              ) : editorMode === 'preview' && isMarkdown ? (
                <div className="md min-h-0 flex-1 overflow-y-auto bg-[#070A10] px-5 py-4">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{selectedEntry.content}</ReactMarkdown>
                </div>
              ) : editorMode === 'preview' && isHtml ? (
                <iframe title={`Pratinjau ${selectedEntry.name}`} srcDoc={selectedEntry.content} sandbox="" className="min-h-0 flex-1 w-full bg-white" />
              ) : (
                <textarea
                  ref={editorRef}
                  value={selectedEntry.content}
                  onChange={(event) => updateContent(event.target.value)}
                  onKeyDown={(event) => {
                    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
                      event.preventDefault();
                      setFindOpen(true);
                    }
                    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
                      event.preventDefault();
                      void saveNow();
                    }
                    if (event.key === 'Tab') {
                      event.preventDefault();
                      const target = event.currentTarget;
                      const start = target.selectionStart;
                      const end = target.selectionEnd;
                      const content = `${selectedEntry.content.slice(0, start)}  ${selectedEntry.content.slice(end)}`;
                      updateContent(content);
                      requestAnimationFrame(() => editorRef.current?.setSelectionRange(start + 2, start + 2));
                    }
                  }}
                  className="min-h-0 flex-1 resize-none bg-[#070A10] px-4 py-3 font-mono text-[13px] leading-6 text-zinc-200 outline-none"
                  spellCheck={false}
                  wrap="off"
                  aria-label={`Editor ${selectedEntry.name}`}
                />
              )}
              <div className="flex items-center gap-3 border-t border-white/5 px-4 py-2 text-[10px] text-zinc-600">
                <span>{selectedEntry.content.split('\n').length} baris</span><span>{selectedEntry.content.length} karakter</span><span>{formatBytes(selectedEntry.size)}</span>
                <span className="ml-auto">{isCsv ? 'Klik sel untuk mengedit · tambah/hapus baris dan kolom' : 'Ctrl+S menyimpan · Tab memasukkan 2 spasi'}</span>
              </div>
            </>
          ) : (
            <div className="flex h-full flex-col">
              <div className="flex flex-wrap items-center gap-2 border-b border-white/5 px-4 py-3">
                <FileText className="h-5 w-5 text-zinc-400" />
                <div className="min-w-0">
                  <h2 className="truncate text-sm font-semibold text-white">{selectedEntry.name}</h2>
                  <p className="truncate text-[10px] text-zinc-600">{selectedEntry.path}</p>
                </div>
                <span className="chip !py-0.5 !text-[10px]">biner · {formatBytes(selectedEntry.size)}</span>
                {isExtractable && (
                  <button
                    onClick={() => void suntingSebagaiTeks()}
                    className="btn btn-primary !py-1.5 text-xs"
                    title="Ambil teks atau tabel dari berkas ini menjadi berkas baru yang bisa disunting"
                  >
                    <Pencil className="h-3.5 w-3.5" /> Sunting sebagai teks
                  </button>
                )}
                <div className="ml-auto flex gap-2">
                  <button onClick={() => setDialog({ kind: 'move', path: selectedEntry.path, value: parentPath(selectedEntry.path) })} className="btn btn-ghost !px-2 !py-1.5" title="Pindahkan berkas"><Move className="h-3.5 w-3.5" /></button>
                  <button onClick={() => duplikat(selectedEntry)} className="btn btn-ghost !px-2 !py-1.5" title="Duplikat berkas atau folder"><Copy className="h-3.5 w-3.5" /></button>
                  <button onClick={() => setDialog({ kind: 'rename', path: selectedEntry.path, value: selectedEntry.name })} className="btn btn-ghost !px-2 !py-1.5" title="Ganti nama"><Pencil className="h-3.5 w-3.5" /></button>
                  <button onClick={() => downloadEntry(selectedEntry)} className="btn btn-primary !py-1.5 text-xs"><Download className="h-3.5 w-3.5" /> Unduh</button>
                </div>
              </div>
              <div className="flex min-h-0 flex-1 items-center justify-center overflow-y-auto p-6">
                {previewUrl && selectedEntry.mime.startsWith('image/') && <img src={previewUrl} alt={selectedEntry.name} className="max-h-full max-w-full rounded-xl object-contain" />}
                {previewUrl && selectedEntry.mime.startsWith('audio/') && <audio src={previewUrl} controls className="w-full max-w-xl" />}
                {previewUrl && selectedEntry.mime.startsWith('video/') && <video src={previewUrl} controls className="max-h-full max-w-full rounded-xl" />}
                {!previewUrl && (
                  <div className="max-w-md text-center">
                    <FileText className="mx-auto mb-3 h-12 w-12 text-zinc-700" />
                    <h3 className="text-sm font-semibold text-zinc-200">
                      {isExtractable ? 'Berkas ini bisa diubah jadi teks yang disunting' : 'Berkas biner tidak disunting sebagai teks'}
                    </h3>
                    <p className="mt-2 text-xs leading-relaxed text-zinc-500">
                      {isExtractable
                        ? 'Tekan “Sunting sebagai teks” di atas: isi Word/PowerPoint/PDF diambil jadi teks, isi Excel jadi tabel CSV yang bisa diedit. Berkas asli tidak diubah, dan hasil suntingan bisa diekspor lagi ke Word, PDF, atau Excel.'
                        : 'Ukuran, nama, folder, dan unduhan tetap bisa dikelola. Dokumen Word/Excel/PowerPoint/PDF bisa diubah jadi teks lewat tombol “Sunting sebagai teks”; foto disunting di Studio Edit Foto.'}
                    </p>
                    <p className="mt-3 font-mono text-[10px] text-zinc-600">{selectedEntry.mime || 'application/octet-stream'}</p>
                  </div>
                )}
              </div>
            </div>
          )}
        </main>
      </div>

      {dragDepth > 0 && (
        <div className="pointer-events-none absolute inset-3 z-20 flex items-center justify-center rounded-2xl border-2 border-dashed border-cyan-400/70 bg-[#07111a]/90">
          <div className="rounded-2xl bg-[#0F141E] px-6 py-5 text-center shadow-2xl">
            <Upload className="mx-auto mb-2 h-8 w-8 text-cyan-300" />
            <p className="text-sm font-semibold text-white">Jatuhkan file atau folder di sini</p>
            <p className="mt-1 text-xs text-zinc-500">Struktur folder dibaca rekursif dan digabungkan ke workspace.</p>
          </div>
        </div>
      )}

      {dialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setDialog(null); }}>
          <div className={`w-full ${dialog.kind === 'batch' ? 'max-w-lg' : 'max-w-md'} rounded-2xl border border-white/10 bg-[#101620] p-5 shadow-2xl`}>
            <div className="mb-3 flex items-center gap-2">
              {dialog.kind === 'delete' || dialog.kind === 'clear' ? <Trash2 className="h-5 w-5 text-rose-300" /> : dialog.kind === 'folder' ? <FolderPlus className="h-5 w-5 text-cyan-300" /> : dialog.kind === 'file' ? <FilePlus className="h-5 w-5 text-cyan-300" /> : dialog.kind === 'move' ? <Move className="h-5 w-5 text-cyan-300" /> : <Pencil className="h-5 w-5 text-cyan-300" />}
              <h3 className="text-base font-semibold text-white">{dialog.kind === 'folder' ? 'Buat folder' : dialog.kind === 'file' ? 'Buat berkas teks' : dialog.kind === 'move' ? 'Pindahkan entri' : dialog.kind === 'delete' ? 'Hapus entri' : dialog.kind === 'clear' ? 'Kosongkan workspace' : dialog.kind === 'batch' ? 'Ganti nama massal' : 'Ganti nama'}</h3>
              <button onClick={() => setDialog(null)} className="ml-auto rounded p-1 text-zinc-500 hover:bg-white/10"><X className="h-4 w-4" /></button>
            </div>
            {dialog.kind === 'batch' ? (
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-[11px] text-zinc-400">Cari teks
                    <input value={batchForm.find} onChange={(event) => setBatchForm({ ...batchForm, find: event.target.value })} className="input mt-1 !py-1.5 text-xs" placeholder="mis. IMG_" aria-label="Cari teks pada nama" />
                  </label>
                  <label className="text-[11px] text-zinc-400">Ganti dengan
                    <input value={batchForm.replace} onChange={(event) => setBatchForm({ ...batchForm, replace: event.target.value })} className="input mt-1 !py-1.5 text-xs" placeholder="mis. Foto-" aria-label="Ganti dengan" />
                  </label>
                  <label className="text-[11px] text-zinc-400">Awalan
                    <input value={batchForm.prefix} onChange={(event) => setBatchForm({ ...batchForm, prefix: event.target.value })} className="input mt-1 !py-1.5 text-xs" placeholder="mis. 2026-" aria-label="Awalan nama" />
                  </label>
                  <label className="text-[11px] text-zinc-400">Akhiran (sebelum ekstensi)
                    <input value={batchForm.suffix} onChange={(event) => setBatchForm({ ...batchForm, suffix: event.target.value })} className="input mt-1 !py-1.5 text-xs" placeholder="mis. -final" aria-label="Akhiran nama" />
                  </label>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-400">
                  <label className="flex items-center gap-1.5"><input type="checkbox" checked={batchForm.useRegex} onChange={(event) => setBatchForm({ ...batchForm, useRegex: event.target.checked })} className="accent-cyan-400" /> Pakai regex</label>
                  <label className="flex items-center gap-1.5"><input type="checkbox" checked={batchForm.caseSensitive} onChange={(event) => setBatchForm({ ...batchForm, caseSensitive: event.target.checked })} className="accent-cyan-400" /> Bedakan huruf besar/kecil</label>
                </div>
                <label className="block text-[11px] text-zinc-400">Berlaku untuk
                  <select value={batchScope} onChange={(event) => setBatchScope(event.target.value)} className="input mt-1 !py-1.5 text-xs" aria-label="Cakupan folder">
                    <option value="">Semua folder di workspace</option>
                    {folders.map((entry) => <option key={entry.path} value={entry.path}>Folder {entry.path} dan subfoldernya</option>)}
                  </select>
                </label>
                {batchPreview?.error && <p className="rounded-lg border border-rose-500/25 bg-rose-500/10 px-2.5 py-2 text-[11px] text-rose-200">{batchPreview.error}</p>}
                {batchPreview && !batchPreview.error && (
                  <div className="rounded-xl border border-white/10 bg-black/25 p-2.5 text-[11px]">
                    {batchPreview.changes.length ? (
                      <>
                        <p className="font-semibold text-cyan-200">{batchPreview.changes.length} berkas akan diganti namanya:</p>
                        <ul className="mt-1.5 max-h-36 space-y-1 overflow-y-auto text-zinc-400">
                          {batchPreview.changes.slice(0, 30).map((change) => (
                            <li key={change.from} className="truncate">{change.from} → <span className="text-zinc-200">{change.to}</span></li>
                          ))}
                        </ul>
                        {batchPreview.changes.length > 30 && <p className="mt-1 text-[10px] text-zinc-600">dan {batchPreview.changes.length - 30} lainnya…</p>}
                      </>
                    ) : (
                      <p className="text-zinc-500">Belum ada berkas yang namanya berubah. Isi kata yang dicari, awalan, atau akhiran.</p>
                    )}
                    {batchPreview.skipped.length > 0 && (
                      <p className="mt-1.5 text-amber-300/85">{batchPreview.skipped.length} dilewati: {batchPreview.skipped.slice(0, 3).join(' · ')}</p>
                    )}
                  </div>
                )}
              </div>
            ) : dialog.kind === 'move' ? (
              <select value={dialog.value} onChange={(event) => setDialog({ ...dialog, value: event.target.value })} className="input text-sm" aria-label="Folder tujuan">
                <option value="">Root workspace</option>
                {folders.filter((entry) => entry.path !== dialog.path).map((entry) => <option key={entry.path} value={entry.path}>{entry.path}</option>)}
              </select>
            ) : dialog.kind === 'delete' || dialog.kind === 'clear' ? (
              <p className="rounded-xl border border-rose-500/20 bg-rose-500/10 px-3 py-3 text-sm leading-relaxed text-rose-100">
                {dialog.kind === 'clear'
                  ? 'Seluruh berkas dan folder dalam workspace ini akan dihapus dari perangkat. Ekspor ZIP dahulu bila masih diperlukan.'
                  : `“${dialog.value}” akan dihapus${getWorkspaceEntry(workspace.entries, dialog.path ?? '')?.kind === 'folder' ? ' beserta seluruh isinya' : ''}. Tindakan ini bisa dibatalkan lewat tombol Undo sesaat setelah dihapus.`}
              </p>
            ) : (
              <input
                autoFocus
                value={dialog.value}
                onChange={(event) => setDialog({ ...dialog, value: event.target.value })}
                onKeyDown={(event) => { if (event.key === 'Enter') void submitDialog(); if (event.key === 'Escape') setDialog(null); }}
                className="input text-sm"
                aria-label={dialog.kind === 'rename' ? 'Nama baru' : 'Nama entri'}
              />
            )}
            <p className="mt-2 text-[11px] leading-relaxed text-zinc-500">
              {dialog.kind === 'file' ? 'Berkas baru adalah teks kosong dan langsung bisa disunting.' : dialog.kind === 'move' ? 'Seluruh isi ikut berpindah bila entrinya folder.' : dialog.kind === 'delete' || dialog.kind === 'clear' ? 'Data uji maupun data pribadi harus diekspor sebelum dihapus.' : 'Gunakan nama yang aman untuk Windows dan ZIP.'}
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setDialog(null)} className="btn btn-ghost !py-1.5 text-xs">Batal</button>
              <button
                onClick={() => void submitDialog()}
                disabled={dialog.kind === 'batch' && (!batchPreview || batchPreview.error !== '' || batchPreview.changes.length === 0)}
                className={`btn !py-1.5 text-xs disabled:opacity-40 ${dialog.kind === 'delete' || dialog.kind === 'clear' ? 'bg-rose-600 text-white hover:bg-rose-500' : 'btn-primary'}`}
              >
                {dialog.kind === 'rename' ? 'Simpan nama' : dialog.kind === 'move' ? 'Pindahkan' : dialog.kind === 'delete' ? 'Hapus' : dialog.kind === 'clear' ? 'Kosongkan' : dialog.kind === 'batch' ? `Ganti nama ${batchPreview?.changes.length ?? 0} berkas` : 'Buat'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
