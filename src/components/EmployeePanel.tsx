'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Briefcase,
  Check,
  Clock,
  ListChecks,
  Play,
  Save,
  Settings,
  ShieldCheck,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import {
  EMPLOYEE_CATEGORIES,
  allEmployeeRoles,
  SAFETY_RULES,
  cadenceLabel,
  categoryLabel,
  employeeTaskPrompt,
  formatDuration,
  loadEmployeeState,
  notifyEmployeeChange,
  roleById,
  routineDue,
  routineKey,
  saveEmployeeState,
  serviceName,
  suggestRoleId,
  syncEmployeeToAgentMemory,
  type EmployeeCategory,
  type EmployeeId,
  type EmployeeRole,
  type EmployeeRoutine,
  type EmployeeState,
} from '@/lib/employees';
import type { EmployeeMemoryField } from '@/lib/employees-catalog';

import {
  addCustomRole,
  isCustomRoleId,
  loadCustomRoles,
  removeCustomRole,
  updateCustomRole,
} from '@/lib/custom-roles.mjs';
import { Trash2 } from 'lucide-react';
import { isConnectionReady, loadConnections, type ConnectionsMap } from '@/lib/connections';
import type { WorkspaceTab } from '@/lib/router';
import { TAB_LABEL, TAB_SEQUENCE } from '@/lib/router';
import type { ModeId } from '@/lib/types';


interface Props {
  profileId?: string;
  onOpenChat: (text: string, mode?: ModeId) => void;
  onOpenStudio: (tab: WorkspaceTab) => void;
  onDeleteRole: (id: EmployeeId, nextRoleId: EmployeeId) => void;
}

type Note = { kind: 'ok' | 'err'; text: string };

type DeleteRoleConfirmProps = {
  roleId: EmployeeId;
  roleName: string;
  onDelete: (id: EmployeeId) => void;
};

function DeleteRoleConfirm({ roleId, roleName, onDelete }: DeleteRoleConfirmProps) {
  const [ask, setAsk] = useState(false);
  if (!ask) {
    return (
      <button
        type="button"
        onClick={() => setAsk(true)}
        className="btn-ghost !py-1 text-[11px] text-rose-300 hover:text-rose-200"
      >
        <Trash2 className="h-3.5 w-3.5" /> Hapus
      </button>
    );
  }
  return (
    <div className="mt-3 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3">
      <p className="text-xs text-rose-200">
        Hapus peran kustom <span className="font-medium">{roleName}</span>?
        Tindakan ini tidak bisa dibatalkan dan data peran ini akan hilang dari penyimpanan lokal.
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => {
            setAsk(false);
            onDelete(roleId);
          }}
          className="btn bg-rose-600 text-white hover:bg-rose-500 text-xs"
        >
          Ya, hapus peran
        </button>
        <button
          type="button"
          onClick={() => setAsk(false)}
          className="btn btn-ghost text-xs"
        >
          Batal
        </button>
      </div>
    </div>
  );
}

function buildDraftsForRoles(roles: readonly EmployeeRole[], baseMemory: EmployeeState['memory']): Record<EmployeeId, Record<string, string>> {
  const next: Record<EmployeeId, Record<string, string>> = {} as Record<EmployeeId, Record<string, string>>;
  for (const r of roles) {
    const rid: EmployeeId = r.id as EmployeeId;
    if (!next[rid]) next[rid] = {} as Record<string, string>;
    const fields = r.memoryFields ?? [];
    for (const f of fields) {
      next[rid][f.key] = baseMemory[rid]?.[f.key] ?? '';
    }
  }
  return next;
}

export default function EmployeePanel({ profileId, onOpenChat, onOpenStudio, onDeleteRole: onDeleteRoleProp }: Props) {
  const [state, setState] = useState<EmployeeState>(() => loadEmployeeState(profileId));
  const [roleId, setRoleId] = useState<EmployeeId>(() => loadEmployeeState(profileId).activeId ?? 'admin');
  const [drafts, setDrafts] = useState<Record<EmployeeId, Record<string, string>>>(() => buildDraftsForRoles(allEmployeeRoles(profileId), loadEmployeeState(profileId).memory));
  const [customRev, setCustomRev] = useState(0);
  const [connections, setConnections] = useState<ConnectionsMap>({});
  const [note, setNote] = useState<Note | null>(null);
  const [now, setNow] = useState(Date.now());
  const [roleFilter, setRoleFilter] = useState<'semua' | EmployeeCategory>('semua');
  const [roleQuery, setRoleQuery] = useState('');
  const [customTask, setCustomTask] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Gabungkan peran bawaan dengan peran buatan pengguna. customRev memicu hitung ulang setelah tambah/hapus.
  const allRoles = useMemo(() => {
    void customRev; // pemicu hitung ulang setelah peran pengguna ditambah atau dihapus
    return allEmployeeRoles(profileId);
  }, [profileId, customRev]);

  const refresh = useCallback(
    (keepRole: boolean) => {
      const st = loadEmployeeState(profileId);
      setState(st);
      if (!keepRole) setRoleId(st.activeId ?? 'admin');
      setDrafts(buildDraftsForRoles(allEmployeeRoles(profileId), st.memory));
      setConnections(loadConnections(profileId));
    },
    [profileId],
  );

  useEffect(() => {
    refresh(false);
    const onEvent = () => refresh(true);
    window.addEventListener('superai:employee', onEvent);
    window.addEventListener('superai:profile', onEvent);
    window.addEventListener('storage', onEvent);
    return () => {
      window.removeEventListener('superai:employee', onEvent);
      window.removeEventListener('superai:profile', onEvent);
      window.removeEventListener('storage', onEvent);
    };
  }, [refresh]);

  useEffect(() => {
    if (!state.task) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [state.task]);

  // Tutup dan kosongkan form edit peran setiap kali peran terpilih berganti,
  // agar nilai form selalu sesuai dengan peran yang sedang dipilih.
  useEffect(() => {
    setShowEditForm(false);
    setEditName('');
    setEditTitle('');
    setEditCategory('umum');
    setEditJob('');
    setEditStudios('');
    setEditMemoryFields('');
    setEditRoutines('');
  }, [roleId]);

  const role = roleById(roleId, profileId);
  const isActive = state.activeId === role.id;
  const saran = customTask.trim() ? suggestRoleId(customTask, profileId) : null;
  const filteredRoles = useMemo(() => {
    const q = roleQuery.trim().toLowerCase();
    return allRoles.filter((r) => {
      if (roleFilter !== 'semua' && r.category !== roleFilter) return false;
      if (!q) return true;
      return `${r.name} ${r.title} ${r.job} ${(r.keywords ?? []).join(' ')}`.toLowerCase().includes(q);
    });
  }, [roleFilter, roleQuery, allRoles]);

  const persist = (next: EmployeeState): boolean => {
    const saved = saveEmployeeState(next, profileId);
    if (!saved) {
      setNote({ kind: 'err', text: 'Gagal menyimpan: penyimpanan peramban penuh atau diblokir.' });
      return false;
    }
    setState(next);
    notifyEmployeeChange();
    return true;
  };

  const toggleActive = (target: EmployeeRole) => {
    const next: EmployeeState = { ...state, activeId: state.activeId === target.id ? undefined : target.id };
    if (!persist(next)) return;
    setRoleId(target.id);
    setNote({
      kind: 'ok',
      text: next.activeId
        ? `${target.title} aktif. Chat kini memakai aturan dan memori peran ini.`
        : 'Karyawan AI dinonaktifkan. Chat kembali memakai mode biasa.',
    });
  };

  const setField = (key: string, value: string) => {
    const rid = role.id;
    setDrafts((prev) => ({ ...prev, [rid]: { ...prev[rid], [key]: value } }));
  };

  const saveMemory = () => {
    const rid = role.id;
    const values = drafts[rid] ?? {};
    const clean: Record<string, string> = {};
    for (const f of role.memoryFields) {
      const value = (values[f.key] ?? '').trim();
      if (value) clean[f.key] = value.slice(0, 1000);
    }
    const next: EmployeeState = { ...state, memory: { ...state.memory, [rid]: clean } };
    if (!persist(next)) return;
    const synced = syncEmployeeToAgentMemory(role, clean);
    setNote(
      synced
        ? { kind: 'ok', text: `Memori ${role.name} tersimpan dan disalin ke memori agen.` }
        : { kind: 'ok', text: `Memori ${role.name} tersimpan, tetapi gagal menyalin ke memori agen.` },
    );
  };

  const runRoutine = (routine: EmployeeRoutine) => {
    const rid = role.id;
    const now = Date.now();
    const next: EmployeeState = {
      ...state,
      activeId: rid,
      routines: { ...state.routines, [routineKey(rid, routine.id)]: now },
      routineHistory: [...(state.routineHistory ?? []), { roleId: rid, routineId: routine.id, at: now }].slice(-50),
    };
    if (!persist(next)) return;
    setNote({ kind: 'ok', text: `Rutinitas "${routine.title}" dibuka di Chat sebagai draf. Periksa dulu sebelum dipakai.` });
    onOpenChat(routine.prompt, 'agent');
  };

  const startTask = (title: string, target: EmployeeRole = role) => {
    const bersih = title.trim().slice(0, 2000);
    if (!bersih) {
      setNote({ kind: 'err', text: 'Tulis tugas yang ingin dikerjakan lebih dulu.' });
      return;
    }
    const targetId = target.id;
    const next: EmployeeState = { ...state, activeId: targetId, task: { roleId: targetId, title: bersih.slice(0, 300), startedAt: Date.now() } };
    if (!persist(next)) return;
    setRoleId(target.id);
    setNote({ kind: 'ok', text: `${target.title} mulai mengerjakan tugas. Hasil tampil di Chat sebagai draf.` });
    onOpenChat(employeeTaskPrompt(target, bersih), 'agent');
  };

  const mulaiTugasBebas = (otomatis: boolean) => {
    const teks = customTask.trim();
    if (!teks) {
      setNote({ kind: 'err', text: 'Tulis tugas yang ingin dikerjakan lebih dulu.' });
      return;
    }
    const target = otomatis && saran ? saran.role : role;
    startTask(teks, target);
    setCustomTask('');
  };

  const finishTask = () => {
    const task = state.task;
    if (!task) return;
    const finishedAt = Date.now();
    const next: EmployeeState = {
      ...state,
      task: undefined,
      taskLog: [...state.taskLog, { roleId: task.roleId, title: task.title, startedAt: task.startedAt, finishedAt }].slice(-20),
    };
    if (!persist(next)) return;
    setNote({ kind: 'ok', text: `Tugas selesai dalam ${formatDuration(finishedAt - task.startedAt)}. Catat waktunya sebagai pembanding.` });
  };

  const openSettings = () => window.dispatchEvent(new Event('superai:settings'));

  const dueCount = allRoles.reduce(
    (sum, r) => sum + r.routines.filter((rt) => routineDue(rt.cadence, state.routines[routineKey(r.id, rt.id)])).length,
    0,
  );

    // Custom role creation
  const [showCreateForm, setShowCreateForm] = useState(false);
  // Custom role editing
  const [showEditForm, setShowEditForm] = useState(false);
  const [editName, setEditName] = useState('');
  const [editTitle, setEditTitle] = useState('');
  const [editCategory, setEditCategory] = useState<EmployeeCategory>('umum');
  const [editJob, setEditJob] = useState('');
  const [editStudios, setEditStudios] = useState('');
  const [editMemoryFields, setEditMemoryFields] = useState('');
  const [editRoutines, setEditRoutines] = useState('');
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleTitle, setNewRoleTitle] = useState('');
  const [newRoleCategory, setNewRoleCategory] = useState<EmployeeCategory>('umum');
  const [newRoleJob, setNewRoleJob] = useState('');
  const [newRoleDeliverables, setNewRoleDeliverables] = useState('');
  const [newRoleStudios, setNewRoleStudios] = useState('');
  const [newRoleMemoryFields, setNewRoleMemoryFields] = useState('');
  const [newRoleStarterTasks, setNewRoleStarterTasks] = useState('');
  const [newRoleKeywords, setNewRoleKeywords] = useState('');
  const [newRoleRoutines, setNewRoleRoutines] = useState('');

  const handleCreateRole = () => {
    if (!newRoleName.trim() || !newRoleTitle.trim() || !newRoleJob.trim()) {
      setNote({ kind: 'err', text: 'Nama, judul, dan pekerjaan wajib diisi.' });
      return;
    }
    const memoryFields: EmployeeMemoryField[] = newRoleMemoryFields
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const parts = line.split(':');
        const key = parts[0]?.trim().toLowerCase().replace(/\s+/g, '_') || 'field';
        const label = parts[0]?.trim() || 'Field';
        const example = parts.slice(1).join(':').trim() || '';
        return { key, label, example };
      });

    const studiosValid: { tab: WorkspaceTab; label: string }[] = [];
    const seenStudios = new Set<string>();
    for (const item of newRoleStudios.split(',')) {
      const raw = item.trim();
      if (!raw || seenStudios.has(raw.toLowerCase())) continue;
      const candidate = TAB_SEQUENCE.find((t) => t.toLowerCase() === raw.toLowerCase());
      if (candidate) {
        seenStudios.add(raw.toLowerCase());
        studiosValid.push({ tab: candidate, label: TAB_LABEL[candidate] ?? candidate });
      }
    }
    const customRole = addCustomRole({
      name: newRoleName.trim(),
      title: newRoleTitle.trim(),
      category: newRoleCategory,
      job: newRoleJob.trim(),
      keywords: newRoleKeywords.split(',').map((k) => k.trim()).filter(Boolean),
      deliverables: newRoleDeliverables.split('\n').map((d) => d.trim()).filter(Boolean),
      askWhen: [],
      dont: [],
      studios: studiosValid,
      services: [],
      memoryFields,
      starterTasks: newRoleStarterTasks.split('\n').map((t) => t.trim()).filter(Boolean),
      routines: newRoleRoutines.split('\n').map((r) => r.trim()).filter(Boolean),
    }, profileId);

    // Reset form
    setNewRoleName('');
    setNewRoleTitle('');
    setNewRoleJob('');
    setNewRoleDeliverables('');
    setNewRoleStudios('');
    setNewRoleMemoryFields('');
    setNewRoleStarterTasks('');
    setNewRoleKeywords('');
    setNewRoleRoutines('');
    setShowCreateForm(false);

    // Tampilkan peran baru tanpa perlu muat ulang halaman.
    setCustomRev((v) => v + 1);
    setDrafts((prev) => {
      const rid = customRole.id as EmployeeId;
      const next = { ...prev };
      if (!next[rid]) next[rid] = {} as Record<string, string>;
      for (const f of (customRole.memoryFields ?? [])) {
        next[rid][f.key] = '';
      }
      return next;
    });
    setRoleId(customRole.id as EmployeeId);

    setNote({ kind: 'ok', text: `Peran ${customRole.title} berhasil dibuat dan ditambahkan.` });
  };

  const openEditForm = () => {
    if (!isCustomRoleId(role.id)) return;
    setEditName(role.name);
    setEditTitle(role.title);
    setEditCategory(role.category);
    setEditJob(role.job);
    setEditStudios(role.studios.map((s) => s.tab).join(', '));
    setEditMemoryFields(role.memoryFields.map((f) => `${f.label}: ${f.example}`).join('\n'));
    setEditRoutines(role.routines.map((r) => r.title).join('\n'));
    setShowEditForm(true);
  };

  const handleEditRole = () => {
    if (!isCustomRoleId(role.id)) return;
    if (!editName.trim() || !editTitle.trim() || !editJob.trim()) {
      setNote({ kind: 'err', text: 'Nama, judul, dan pekerjaan wajib diisi.' });
      return;
    }
    const studiosValid: { tab: WorkspaceTab; label: string }[] = [];
    const seenStudios = new Set<string>();
    for (const item of editStudios.split(',')) {
      const raw = item.trim();
      if (!raw || seenStudios.has(raw.toLowerCase())) continue;
      const candidate = TAB_SEQUENCE.find((t) => t.toLowerCase() === raw.toLowerCase());
      if (candidate) {
        seenStudios.add(raw.toLowerCase());
        studiosValid.push({ tab: candidate, label: TAB_LABEL[candidate] ?? candidate });
      }
    }
    const memoryFields = editMemoryFields
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const parts = line.split(':');
        const key = parts[0]?.trim().toLowerCase().replace(/\s+/g, '_') || 'field';
        const label = parts[0]?.trim() || 'Field';
        const example = parts.slice(1).join(':').trim() || '';
        return { key, label, example };
      });
    const updated = updateCustomRole(
      role.id,
      {
        name: editName.trim(),
        title: editTitle.trim(),
        category: editCategory,
        job: editJob.trim(),
        studios: studiosValid,
        memoryFields,
        routines: editRoutines.split('\n').map((r) => r.trim()).filter(Boolean),
      },
      profileId,
    );
    if (!updated) {
      setNote({ kind: 'err', text: 'Gagal menyimpan perubahan peran.' });
      return;
    }
    setShowEditForm(false);
    setCustomRev((v) => v + 1);
    setNote({ kind: 'ok', text: `Peran ${updated.title} berhasil diperbarui.` });
  };

  const getNextRoleId = useCallback(
    (deletedId: EmployeeId): EmployeeId => {
      const candidates: EmployeeRole[] = allEmployeeRoles(profileId);
      if (candidates.some((r) => r.id === 'admin')) return 'admin';
      const next = candidates.find((r) => r.id !== deletedId);
      return next?.id ?? 'serbaguna';
    },
    [profileId],
  );

  const handleDeleteRole = useCallback(
    (id: EmployeeId) => {
      if (!isCustomRoleId(id)) return;
      removeCustomRole(id, profileId);
      const nextId = getNextRoleId(id);
      setState((prev) => {
        const memory = { ...prev.memory };
        delete memory[id];
        const next = {
          ...prev,
          memory,
          activeId: prev.activeId === id ? nextId : prev.activeId,
          task: prev.task?.roleId === id ? undefined : prev.task,
        };
        saveEmployeeState(next, profileId);
        notifyEmployeeChange();
        return next;
      });
      setCustomRev((v) => v + 1);
      setRoleId(nextId);
      onDeleteRoleProp(id, nextId);
    },
    [profileId, getNextRoleId, onDeleteRoleProp],
  );

  const ROLE_TEMPLATES = [
    {
      label: 'Admin pajak',
      values: {
        name: 'Admin Pajak',
        title: 'Pajak & Laporan',
        category: 'bisnis',
        job: 'Menyiapkan laporan pajak bulanan dan rekap anggaran.',
        studios: 'doc, data, tabel',
        memoryFields: 'NPWP: 00.000.000.0-000.000\nPeriode: Januari 2026',
        routines: 'Rekap pajak harian\nLaporan pajak mingguan',
      },
    },
    {
      label: 'Kasir',
      values: {
        name: 'Kasir',
        title: 'Kasir & Penjualan',
        category: 'bisnis',
        job: 'Mencatat transaksi, stok, dan rekap penjualan harian.',
        studios: 'tabel, data, doc',
        memoryFields: 'Nama usaha: Kedai Kopi Nias\nJam operasional: 08.00-20.00',
        routines: 'Rekap penjualan harian\nStok mingguan',
      },
    },
    {
      label: 'Guru',
      values: {
        name: 'Guru',
        title: 'Guru & Pelatihan',
        category: 'profesional',
        job: 'Menyusun materi, kuis, dan rubrik penilaian.',
        studios: 'doc, slide, notes',
        memoryFields: 'Mata pelajaran: Literasi digital\nPeserta: Pemilik warung',
        routines: 'Rencana pembelajaran harian\nEvaluasi mingguan',
      },
    },
  ];

  const applyTemplate = (values: { name: string; title: string; category: EmployeeCategory; job: string; studios: string; memoryFields: string; routines: string }) => {
    setNewRoleName(values.name);
    setNewRoleTitle(values.title);
    setNewRoleCategory(values.category);
    setNewRoleJob(values.job);
    setNewRoleStudios(values.studios);
    setNewRoleMemoryFields(values.memoryFields);
    setNewRoleRoutines(values.routines);
    setShowCreateForm(true);
  };

  const handleExportRoles = () => {
    const roles = loadCustomRoles(profileId);
    if (!roles.length) {
      setNote({ kind: 'err', text: 'Belum ada peran kustom untuk diekspor.' });
      return;
    }
    const blob = new Blob([JSON.stringify(roles, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `karyawan-ai-peran-${profileId || 'utama'}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setNote({ kind: 'ok', text: `${roles.length} peran kustom diekspor.` });
  };

  const handleImportRoles = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target?.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      if (!Array.isArray(data)) throw new Error('format');
      let count = 0;
      for (const item of data) {
        if (!item || typeof item !== 'object') continue;
        addCustomRole(item, profileId);
        count += 1;
      }
      if (!count) throw new Error('empty');
      setCustomRev((v) => v + 1);
      setDrafts((prev) => {
        const next = { ...prev };
        for (const r of loadCustomRoles(profileId)) {
          const rid = r.id as EmployeeId;
          if (!next[rid]) next[rid] = {} as Record<string, string>;
        }
        return next;
      });
      setNote({ kind: 'ok', text: `${count} peran kustom diimpor.` });
    } catch {
      setNote({ kind: 'err', text: 'File JSON tidak valid atau kosong.' });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleCopyRole = () => {
    if (isCustomRoleId(role.id)) return;
    const copied = addCustomRole(
      {
        name: `${role.name} (salinan)`,
        title: role.title,
        category: role.category,
        job: role.job,
        keywords: role.keywords,
        deliverables: role.deliverables,
        askWhen: role.askWhen,
        dont: role.dont,
        studios: role.studios,
        services: role.services,
        memoryFields: role.memoryFields,
        starterTasks: role.starterTasks,
        routines: role.routines,
      },
      profileId,
    );
    setCustomRev((v) => v + 1);
    setDrafts((prev) => {
      const next = { ...prev };
      const rid = copied.id as EmployeeId;
      if (!next[rid]) next[rid] = {};
      for (const f of copied.memoryFields ?? []) next[rid][f.key] = '';
      return next;
    });
    setRoleId(copied.id as EmployeeId);
    setNote({ kind: 'ok', text: `Peran ${copied.title} disalin sebagai peran kustom.` });
  };

  return (
    <section className="flex h-full min-h-0 flex-col overflow-hidden bg-[#090B10]">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-white/5 px-5 py-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-white">
            <Briefcase className="h-5 w-5 text-cyan-400" /> Karyawan AI
          </h2>
          <p className="mt-1 text-[11px] leading-relaxed text-zinc-500">
            {allRoles.length} peran lintas bidang siap kerja — umum, bisnis, teknologi, kreatif, dan profesional. Beri tugas bebas atau pilih peran, atur memori, lalu mulai.
          </p>
        </div>
        {note && (
          <div className="flex items-start gap-2">
            <p className={`max-w-md rounded-xl px-3 py-2 text-[11px] ${note.kind === 'ok' ? 'bg-emerald-500/10 text-emerald-300' : 'bg-rose-500/10 text-rose-300'}`}>
              {note.text}
            </p>
            <button type="button" onClick={() => setNote(null)} className="rounded p-1 text-zinc-500 hover:bg-white/10 hover:text-zinc-300" title="Tutup pesan">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </header>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        <div className="glass rounded-2xl p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-white">Pilih peran</span>
            <span className="text-[11px] text-zinc-500">{filteredRoles.length} dari {allRoles.length} peran</span>
            <input
              value={roleQuery}
              onChange={(e) => setRoleQuery(e.target.value)}
              placeholder="Cari peran, mis. keuangan, kontrak, video…"
              className="input ml-auto !w-auto min-w-[180px] !py-1.5 text-xs"
              aria-label="Cari peran karyawan"
            />
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setRoleFilter('semua')}
              className={`rounded-full border px-2.5 py-1 text-[10.5px] transition ${roleFilter === 'semua' ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-200' : 'border-white/10 text-zinc-400 hover:bg-white/5'}`}
            >
              Semua
            </button>
            {EMPLOYEE_CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setRoleFilter(c.id)}
                className={`rounded-full border px-2.5 py-1 text-[10.5px] transition ${roleFilter === c.id ? 'border-cyan-400/50 bg-cyan-500/15 text-cyan-200' : 'border-white/10 text-zinc-400 hover:bg-white/5'}`}
              >
                {c.label}
              </button>
            ))}
          </div>
          <div className="mt-2.5 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {filteredRoles.map((r) => {
              const selected = r.id === role.id;
              const active = state.activeId === r.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setRoleId(r.id)}
                  className={`rounded-2xl border p-3 text-left transition ${
                    selected ? 'border-cyan-500/40 bg-cyan-500/10' : 'border-white/10 bg-white/[0.02] hover:bg-white/5'
                  }`}
                >
                  <span className="flex items-center gap-2 text-sm font-semibold text-white">
                    {r.name}
                    {active && (
                      <span className="ml-auto rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-300">aktif</span>
                    )}
                  </span>
                  <span className="mt-0.5 block text-[10.5px] text-cyan-300/80">{r.title}</span>
                  <span className="mt-1 block text-[10.5px] leading-relaxed text-zinc-500">{r.job}</span>
                </button>
              );
            })}
            {filteredRoles.length === 0 && (
              <p className="col-span-full py-3 text-center text-[11px] text-zinc-500">Tidak ada peran yang cocok. Coba kata lain atau pilih Semua.</p>
            )}
          </div>

        </div>

        {/* Form buat peran baru */}
        <div className="glass rounded-2xl p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold text-white">
              <Sparkles className="h-4 w-4 text-cyan-300" /> Buat peran Karyawan AI sendiri
            </h3>
            <button
              type="button"
              onClick={() => setShowCreateForm(!showCreateForm)}
              className="btn btn-ghost !py-1 text-[11px]"
            >
              {showCreateForm ? 'Batal' : 'Tambah peran baru'}
            </button>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
            <span className="text-zinc-500">Template awal:</span>
            {ROLE_TEMPLATES.map((t) => (
              <button
                key={t.label}
                type="button"
                onClick={() => applyTemplate(t.values as any)}
                className="btn btn-ghost !py-1 text-[11px]"
              >
                {t.label}
              </button>
            ))}
            <span className="ml-auto flex flex-wrap gap-2">
              <button type="button" onClick={handleExportRoles} className="btn btn-ghost !py-1 text-[11px]">
                Ekspor JSON
              </button>
              <button type="button" onClick={() => fileInputRef.current?.click()} className="btn btn-ghost !py-1 text-[11px]">
                Impor JSON
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json"
                className="hidden"
                onChange={handleImportRoles}
              />
            </span>
          </div>
          {showCreateForm && (
            <div className="mt-3 grid gap-3 text-xs">
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="block text-zinc-400">
                  Nama peran
                  <input value={newRoleName} onChange={(e) => setNewRoleName(e.target.value)} placeholder="Mis. Asisten Keuangan" className="input mt-1 text-xs" />
                </label>
                <label className="block text-zinc-400">
                  Judul (tampilan)
                  <input value={newRoleTitle} onChange={(e) => setNewRoleTitle(e.target.value)} placeholder="Mis. Keuangan & Anggaran" className="input mt-1 text-xs" />
                </label>
              </div>
              <label className="block text-zinc-400">
                Kategori
                <select value={newRoleCategory} onChange={(e) => setNewRoleCategory(e.target.value as EmployeeCategory)} className="input mt-1 text-xs">
                  {EMPLOYEE_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>{c.label}</option>
                  ))}
                </select>
              </label>
              <label className="block text-zinc-400">
                Pekerjaan (job)
                <textarea value={newRoleJob} onChange={(e) => setNewRoleJob(e.target.value)} placeholder="Mis. Membantu mengatur anggaran, laporan keuangan, dan analisis biaya." rows={2} className="input mt-1 resize-y text-xs" />
              </label>
              <label className="block text-zinc-400">
                Hasil akhir (satu per baris)
                <textarea value={newRoleDeliverables} onChange={(e) => setNewRoleDeliverables(e.target.value)} placeholder="Mis. Laporan keuangan bulanan&#10;Anggaran proyek" rows={3} className="input mt-1 resize-y text-xs" />
              </label>
              <label className="block text-zinc-400">
                Studio (pisahkan dengan koma)
                <textarea
                  value={newRoleStudios}
                  onChange={(e) => setNewRoleStudios(e.target.value)}
                  rows={2}
                  placeholder="web, doc, tabel, video, surat… (pisahkan dengan koma; hanya nama tab yang dikenal)"
                  className="input mt-1 text-xs resize-y"
                  aria-label="Daftar studio (pisahkan dengan koma, hanya nama tab dari WorkspaceTab yang dikenal)"
                />
                <div className="-mb-1 flex flex-wrap gap-1 text-[10px] text-zinc-600">
                  {TAB_SEQUENCE.slice(0, 28).map((tab) => (
                    <span key={tab} className="rounded-full border border-white/5 bg-white/5 px-1.5 py-0.5 text-zinc-400">{tab}</span>
                  ))}
                </div>
              </label>
              <label className="block text-zinc-400">
                Memori (satu per baris, format: label: contoh)
                <textarea value={newRoleMemoryFields} onChange={(e) => setNewRoleMemoryFields(e.target.value)} placeholder="Mis. anggaran: Rp500 juta&#10;periode: Januari 2026" rows={3} className="input mt-1 resize-y text-xs" />
              </label>
              <label className="block text-zinc-400">
                Tugas awal (satu per baris)
                <textarea value={newRoleStarterTasks} onChange={(e) => setNewRoleStarterTasks(e.target.value)} placeholder="Mis. Susun anggaran Q1&#10;Buat laporan bulanan" rows={3} className="input mt-1 resize-y text-xs" />
              </label>
              <label className="block text-zinc-400">
                Kata kunci (pisahkan dengan koma)
                <input value={newRoleKeywords} onChange={(e) => setNewRoleKeywords(e.target.value)} placeholder="Mis. anggaran, biaya, laporan keuangan" className="input mt-1 text-xs" />
              </label>
              <label className="block text-zinc-400">
                Rutinitas (satu per baris; biarkan kosong jika tidak ada)
                <textarea value={newRoleRoutines} onChange={(e) => setNewRoleRoutines(e.target.value)} placeholder="Rencana kerja harian&#10;Laporan mingguan" rows={3} className="input mt-1 resize-y text-xs" />
              </label>
              <button type="button" onClick={handleCreateRole} className="btn btn-primary !py-1.5 text-xs">
                <Save className="h-3.5 w-3.5" /> Simpan peran baru
              </button>
            </div>
          )}
        </div>

        {showEditForm && isCustomRoleId(role.id) && (
          <div className="glass rounded-2xl p-4">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold text-white">
              <Settings className="h-4 w-4 text-cyan-300" /> Edit peran kustom
            </h3>
            <div className="mt-3 grid gap-3 text-xs">
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="block text-zinc-400">
                  Nama peran
                  <input value={editName} onChange={(e) => setEditName(e.target.value)} className="input mt-1 text-xs" />
                </label>
                <label className="block text-zinc-400">
                  Judul (tampilan)
                  <input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} className="input mt-1 text-xs" />
                </label>
              </div>
              <label className="block text-zinc-400">
                Kategori
                <select value={editCategory} onChange={(e) => setEditCategory(e.target.value as EmployeeCategory)} className="input mt-1 text-xs">
                  {EMPLOYEE_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>{c.label}</option>
                  ))}
                </select>
              </label>
              <label className="block text-zinc-400">
                Pekerjaan (tugas)
                <textarea value={editJob} onChange={(e) => setEditJob(e.target.value)} rows={2} className="input mt-1 resize-y text-xs" />
              </label>
              <label className="block text-zinc-400">
                Studio (pisahkan dengan koma)
                <input value={editStudios} onChange={(e) => setEditStudios(e.target.value)} className="input mt-1 text-xs" />
              </label>
              <label className="block text-zinc-400">
                Memori (satu per baris, format: label: contoh)
                <textarea value={editMemoryFields} onChange={(e) => setEditMemoryFields(e.target.value)} rows={3} className="input mt-1 resize-y text-xs" />
              </label>
              <label className="block text-zinc-400">
                Rutinitas (satu per baris)
                <textarea value={editRoutines} onChange={(e) => setEditRoutines(e.target.value)} rows={3} className="input mt-1 resize-y text-xs" />
              </label>
              <div className="flex gap-2">
                <button type="button" onClick={handleEditRole} className="btn btn-primary !py-1.5 text-xs">
                  <Save className="h-3.5 w-3.5" /> Simpan perubahan
                </button>
                <button type="button" onClick={() => setShowEditForm(false)} className="btn btn-ghost !py-1.5 text-xs">
                  Batal
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="glass rounded-2xl p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-white">
                {role.title} <span className="text-zinc-500">· {role.name}</span>
                <span className="rounded-full bg-white/5 px-2 py-0.5 text-[10px] font-medium text-zinc-400">{categoryLabel(role.category)}</span>
              </h3>
              <p className="mt-1 text-[11px] text-zinc-500">{role.job}</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => toggleActive(role)}
                className={`btn text-xs ${isActive ? 'bg-emerald-600 text-white hover:bg-emerald-500' : 'btn-ghost'}`}
              >
                <Check className="h-3.5 w-3.5" /> {isActive ? 'Aktif untuk Chat' : 'Jadikan karyawan aktif'}
              </button>
                            {isCustomRoleId(role.id) ? (
                <>
                  <button
                    type="button"
                    onClick={() => (showEditForm ? setShowEditForm(false) : openEditForm())}
                    className="btn btn-ghost !py-1 text-[11px] text-cyan-300 hover:text-cyan-200"
                  >
                    <Settings className="h-3.5 w-3.5" /> {showEditForm ? 'Tutup edit' : 'Edit peran'}
                  </button>
                  <DeleteRoleConfirm
                    roleId={role.id}
                    roleName={role.name}
                    onDelete={handleDeleteRole}
                  />
                </>
              ) : (
                <button
                  type="button"
                  onClick={handleCopyRole}
                  className="btn btn-ghost !py-1 text-[11px] text-cyan-300 hover:text-cyan-200"
                >
                  <Sparkles className="h-3.5 w-3.5" /> Salin sebagai peran kustom
                </button>
              )}
            </div>
          </div>

          <div className="mt-4 grid gap-3 text-[11px] leading-relaxed md:grid-cols-2">
            <div className="rounded-xl border border-white/10 bg-black/20 p-3">
              <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                <ListChecks className="h-3.5 w-3.5" /> Hasil akhir
              </div>
              <ul className="list-disc space-y-1 pl-4 text-zinc-400">
                {role.deliverables.map((d) => (
                  <li key={d}>{d}</li>
                ))}
              </ul>
            </div>
            <div className="rounded-xl border border-white/10 bg-black/20 p-3">
              <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                <AlertTriangle className="h-3.5 w-3.5" /> Kapan harus bertanya
              </div>
              <ul className="list-disc space-y-1 pl-4 text-zinc-400">
                {role.askWhen.map((d) => (
                  <li key={d}>{d}</li>
                ))}
              </ul>
            </div>
            <div className="rounded-xl border border-white/10 bg-black/20 p-3">
              <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-rose-300">
                <X className="h-3.5 w-3.5" /> Jangan dilakukan
              </div>
              <ul className="list-disc space-y-1 pl-4 text-zinc-400">
                {role.dont.map((d) => (
                  <li key={d}>{d}</li>
                ))}
              </ul>
            </div>
            <div className="rounded-xl border border-white/10 bg-black/20 p-3">
              <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-cyan-300">
                <ShieldCheck className="h-3.5 w-3.5" /> Batas aman
              </div>
              <ul className="list-disc space-y-1 pl-4 text-zinc-400">
                {SAFETY_RULES.map((d) => (
                  <li key={d}>{d}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        <div className="glass rounded-2xl p-4">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-white">
            <Sparkles className="h-4 w-4 text-cyan-300" /> Kerjakan tugas apa saja
          </h3>
          <p className="mt-1 text-[11px] text-zinc-500">
            Tulis tugas bebas dengan bahasa sehari-hari. Peran <b>Serba Guna</b> siap memecah pekerjaan; atau biarkan aplikasi memilih peran paling cocok dari kata kunci tugas.
          </p>
          <textarea
            value={customTask}
            onChange={(e) => setCustomTask(e.target.value)}
            rows={2}
            placeholder="Mis. buat laporan keuangan bulanan, draf kontrak sewa, rencana konten 7 hari, atau naskah video pendek…"
            className="input mt-2 min-h-[64px] resize-y text-xs"
            aria-label="Tugas bebas karyawan AI"
          />
          {saran && (
            <div className="mt-2 rounded-xl border border-cyan-500/20 bg-cyan-500/[0.05] px-3 py-2 text-[11px] text-zinc-300">
              <div>
                Peran disarankan: <span className="font-semibold text-cyan-200">{saran.role.title}</span> ({saran.role.name})
                {saran.confidence > 0 ? ` · keyakinan ${Math.round(saran.confidence * 100)}%` : ''}
              </div>
              <div className="mt-0.5 text-[10.5px] text-zinc-500">{saran.reason}</div>
            </div>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => mulaiTugasBebas(true)}
              disabled={!customTask.trim()}
              className="btn btn-primary !py-1.5 text-xs disabled:opacity-40"
            >
              <Sparkles className="h-3.5 w-3.5" /> Pilih peran otomatis & mulai
            </button>
            <button
              type="button"
              onClick={() => mulaiTugasBebas(false)}
              disabled={!customTask.trim()}
              className="btn btn-ghost !py-1.5 text-xs disabled:opacity-40"
            >
              <Play className="h-3.5 w-3.5" /> Mulai sebagai {role.name}
            </button>
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <div className="glass rounded-2xl p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-white">
                <Wrench className="h-4 w-4 text-cyan-300" /> Alat & akses
              </h3>
              <button type="button" onClick={openSettings} className="btn btn-ghost !py-1 text-[11px]">
                <Settings className="h-3.5 w-3.5" /> Kelola koneksi
              </button>
            </div>
            <p className="mt-1 text-[11px] text-zinc-500">
              Beri akses bertahap: mulai dari baca, lalu draft, baru tindakan setelah disetujui. Pengiriman ke layanan luar selalu lewat tombol yang Anda tekan sendiri.
            </p>
            <div className="mt-3 text-[11px] font-semibold text-zinc-300">Studio</div>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {role.studios.map((s) => (
                <button key={s.tab} type="button" onClick={() => onOpenStudio(s.tab)} className="btn btn-ghost !py-1 text-[11px]">
                  <Sparkles className="h-3 w-3" /> {s.label}
                </button>
              ))}
            </div>
            <div className="mt-3 text-[11px] font-semibold text-zinc-300">Layanan eksternal</div>
            <ul className="mt-1.5 space-y-1">
              {role.services.map((id) => {
                const ready = isConnectionReady(connections[id]);
                return (
                  <li key={id} className="flex items-center gap-2 text-[11px]">
                    <span className={`h-2 w-2 rounded-full ${ready ? 'bg-emerald-400' : 'bg-zinc-600'}`} />
                    <span className={ready ? 'text-emerald-300/90' : 'text-zinc-500'}>{serviceName(id)}</span>
                    <span className="text-zinc-600">· {ready ? 'terhubung' : 'belum terhubung'}</span>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="glass rounded-2xl p-4">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold text-white">
              <Clock className="h-4 w-4 text-amber-300" /> Mulai dari satu tugas
            </h3>
            <p className="mt-1 text-[11px] text-zinc-500">
              Pilih satu pekerjaan yang paling sering dan memakan waktu. Waktu mulai dicatat otomatis; tekan &ldquo;Tandai selesai&rdquo; setelah pekerjaan itu beres.
            </p>

            {state.task ? (
              <div className="mt-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3">
                <div className="text-xs font-medium text-amber-200">{state.task.title}</div>
                <div className="mt-1 text-[11px] text-zinc-400">
                  Sedang berjalan · {formatDuration(now - state.task.startedAt)}
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button type="button" onClick={finishTask} className="btn btn-primary !py-1 text-[11px]">
                    <Check className="h-3 w-3" /> Tandai selesai
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenChat(employeeTaskPrompt(roleById(state.task!.roleId, profileId), state.task!.title), 'agent')}
                    className="btn btn-ghost !py-1 text-[11px]"
                  >
                    <Play className="h-3 w-3" /> Buka lagi di Chat
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-3 space-y-1.5">
                {role.starterTasks.map((t) => (
                  <div key={t} className="flex items-start justify-between gap-2 rounded-xl border border-white/10 bg-black/20 p-2.5">
                    <span className="text-[11px] leading-relaxed text-zinc-300">{t}</span>
                    <button type="button" onClick={() => startTask(t)} className="btn btn-ghost shrink-0 !py-1 text-[11px]">
                      <Play className="h-3 w-3" /> Mulai
                    </button>
                  </div>
                ))}
              </div>
            )}

            {state.taskLog.length > 0 && (
              <div className="mt-3">
                <div className="text-[11px] font-semibold text-zinc-300">Catatan waktu</div>
                <ul className="mt-1 space-y-1">
                  {state.taskLog
                    .slice(-5)
                    .reverse()
                    .map((t, i) => (
                      <li key={`${t.startedAt}-${i}`} className="flex items-center justify-between gap-2 text-[11px] text-zinc-500">
                        <span className="truncate">{t.title}</span>
                        <span className="shrink-0 text-zinc-400">{formatDuration(t.finishedAt - t.startedAt)}</span>
                      </li>
                    ))}
                </ul>
              </div>
            )}
          </div>
        </div>

        <div className="glass rounded-2xl p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold text-white">
              <BookOpen className="h-4 w-4 text-indigo-300" /> Memori awal {role.name}
            </h3>
            <button type="button" onClick={saveMemory} className="btn btn-primary !py-1 text-[11px]">
              <Save className="h-3 w-3" /> Simpan memori
            </button>
          </div>
          <p className="mt-1 text-[11px] text-zinc-500">
            Semakin jelas contohnya, semakin sedikit perbaikan. Memori yang disimpan juga disalin ke memori agen.
          </p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {role.memoryFields.map((f) => (
              <label key={f.key} className="block text-xs text-zinc-400">
                {f.label}
                <input
                  value={drafts[role.id]?.[f.key] ?? ''}
                  onChange={(e) => setField(f.key, e.target.value)}
                  placeholder={f.example}
                  className="input mt-1 text-xs"
                />
              </label>
            ))}
          </div>
        </div>

        <div className="glass rounded-2xl p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold text-white">
              <ListChecks className="h-4 w-4 text-cyan-300" /> Rutinitas {role.name}
            </h3>
            {dueCount > 0 && (
              <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-300">
                {dueCount} jatuh tempo
              </span>
            )}
          </div>
          <p className="mt-1 text-[11px] text-zinc-500">
            Rutinitas membuka Chat dengan draf tugas. Tanda &ldquo;jatuh tempo&rdquo; muncul saat aplikasi dibuka; tidak ada yang berjalan di latar belakang.
          </p>
          <div className="mt-3 space-y-2">
            {role.routines.map((rt) => {
              const lastRun = state.routines[routineKey(role.id, rt.id)];
              const due = routineDue(rt.cadence, lastRun);
              return (
                <div key={rt.id} className="rounded-xl border border-white/10 bg-black/20 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-medium text-zinc-100">{rt.title}</span>
                    <span className="rounded-full bg-white/5 px-2 py-0.5 text-[10px] text-zinc-400">{cadenceLabel(rt.cadence)}</span>
                    {due && (
                      <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-300">jatuh tempo</span>
                    )}
                    <button type="button" onClick={() => runRoutine(rt)} className="btn btn-ghost ml-auto !py-1 text-[11px]">
                      <Play className="h-3 w-3" /> Jalankan di Chat
                    </button>
                  </div>
                  <p className="mt-1 text-[11px] text-zinc-500">{rt.description}</p>
                  {lastRun && (
                    <p className="mt-1 text-[10.5px] text-zinc-600">
                      Terakhir dijalankan: {new Date(lastRun).toLocaleString('id-ID')}
                    </p>
                  )}
                  {rt.steps && rt.steps.length > 0 && (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {rt.steps.map((s, i) => (
                        <span key={`${s.tab}-${i}`} className="flex items-center gap-1.5">
                          {i > 0 && <span className="text-zinc-600">→</span>}
                          <button type="button" onClick={() => onOpenStudio(s.tab)} className="btn btn-ghost !py-1 text-[11px]">
                            {s.label}
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {(state.routineHistory ?? []).length > 0 && (
            <div className="mt-3 rounded-xl border border-white/10 bg-black/20 p-3">
              <div className="text-[11px] font-semibold text-zinc-300">Riwayat eksekusi rutinitas</div>
              <ul className="mt-1 space-y-1">
                {(state.routineHistory ?? [])
                  .slice(-5)
                  .reverse()
                  .map((r, i) => {
                    const rRole = roleById(r.roleId, profileId);
                    const rRoutine = rRole.routines.find((x) => x.id === r.routineId);
                    return (
                      <li key={`${r.at}-${i}`} className="flex items-center justify-between gap-2 text-[11px] text-zinc-500">
                        <span className="truncate">
                          {rRole.name} · {rRoutine?.title ?? r.routineId}
                        </span>
                        <span className="shrink-0 text-zinc-400">{new Date(r.at).toLocaleString('id-ID')}</span>
                      </li>
                    );
                  })}
              </ul>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
