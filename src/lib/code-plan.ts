export type PlanItemStatus = 'todo' | 'doing' | 'done';

export interface CoderPlanItem {
  id: string;
  title: string;
  status: PlanItemStatus;
  note?: string;
}

export interface CoderPlan {
  goal: string;
  items: CoderPlanItem[];
  acceptance: string[];
  createdAt: number;
  updatedAt: number;
}

const MAX_ITEMS = 20;
const MAX_ACCEPTANCE = 12;
const MAX_GOAL = 500;
const MAX_TITLE = 240;
const MAX_NOTE = 1_200;
const MAX_ACCEPTANCE_TEXT = 300;
let fallbackIdCounter = 0;

function cleanText(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, maxLength) : '';
}

function titleKey(value: string): string {
  return value.normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
}

function cleanAcceptance(values: unknown): string[] {
  if (!Array.isArray(values)) return [];
  return values
    .map((value) => cleanText(value, MAX_ACCEPTANCE_TEXT))
    .filter(Boolean)
    .slice(0, MAX_ACCEPTANCE);
}

function newItemId(used: Set<string>): string {
  let id = '';
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') id = crypto.randomUUID();
  } catch {
    id = '';
  }
  if (!id) {
    fallbackIdCounter += 1;
    id = `plan-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${fallbackIdCounter.toString(36)}`;
  }
  if (used.has(id)) id = `${id}-${(++fallbackIdCounter).toString(36)}`;
  used.add(id);
  return id;
}

function statusRank(status: PlanItemStatus): number {
  return status === 'done' ? 2 : status === 'doing' ? 1 : 0;
}

function strongerStatus(a: PlanItemStatus, b: PlanItemStatus): PlanItemStatus {
  return statusRank(a) >= statusRank(b) ? a : b;
}

function validStatus(value: unknown): PlanItemStatus {
  return value === 'done' || value === 'doing' || value === 'todo' ? value : 'todo';
}

function currentItems(current: CoderPlan | null | undefined): Map<string, CoderPlanItem> {
  const items = new Map<string, CoderPlanItem>();
  if (!current || !Array.isArray(current.items)) return items;
  for (const value of current.items) {
    if (!value || typeof value !== 'object') continue;
    const title = cleanText(value.title, MAX_TITLE);
    if (!title) continue;
    const key = titleKey(title);
    const previous = items.get(key);
    const item: CoderPlanItem = {
      id: typeof value.id === 'string' && value.id ? value.id : '',
      title,
      status: strongerStatus(previous?.status || 'todo', validStatus(value.status)),
    };
    const note = cleanText(value.note, MAX_NOTE);
    if (previous?.note) item.note = previous.note;
    else if (note) item.note = note;
    items.set(key, item);
  }
  return items;
}

export function makePlan(goal: string, acceptance?: string[]): CoderPlan {
  const now = Date.now();
  return {
    goal: cleanText(goal, MAX_GOAL),
    items: [],
    acceptance: cleanAcceptance(acceptance),
    createdAt: now,
    updatedAt: now,
  };
}

export function parsePlan(body: string, current?: CoderPlan | null): CoderPlan | null {
  if (typeof body !== 'string') return null;
  const marker = /@@plan\s*:/i.exec(body);
  const source = marker ? body.slice(marker.index + marker[0].length) : body;
  const existing = currentItems(current);
  const usedIds = new Set(Array.from(existing.values(), (item) => item.id).filter(Boolean));
  const parsed = new Map<string, CoderPlanItem>();
  const acceptance: string[] = [];
  let incomingGoal = '';
  const now = Date.now();

  for (const rawLine of source.split(/\r\n|\n|\r/)) {
    const line = rawLine.trim();
    const goalMatch = /^(?:GOAL|TUJUAN)\s*:\s*(.*)$/i.exec(line);
    if (goalMatch) {
      const goal = cleanText(goalMatch[1], MAX_GOAL);
      if (goal) incomingGoal = goal;
      continue;
    }
    const acceptanceMatch = /^(?:ACCEPT|KRITERIA)\s*:\s*(.*)$/i.exec(line);
    if (acceptanceMatch) {
      const criterion = cleanText(acceptanceMatch[1], MAX_ACCEPTANCE_TEXT);
      if (criterion && acceptance.length < MAX_ACCEPTANCE) acceptance.push(criterion);
      continue;
    }
    const itemMatch = /^-\s*\[([ xX~-])\]\s*(.+)$/.exec(line);
    if (!itemMatch) continue;
    const title = cleanText(itemMatch[2], MAX_TITLE);
    if (!title) continue;
    const key = titleKey(title);
    if (parsed.size >= MAX_ITEMS && !parsed.has(key)) continue;
    const marker = itemMatch[1];
    const incomingStatus: PlanItemStatus = marker === 'x' || marker === 'X' ? 'done' : marker === '~' || marker === '-' ? 'doing' : 'todo';
    const old = existing.get(key);
    const duplicate = parsed.get(key);
    const id = old?.id || duplicate?.id || newItemId(usedIds);
    const status = strongerStatus(strongerStatus(old?.status || 'todo', duplicate?.status || 'todo'), incomingStatus);
    const item: CoderPlanItem = { id, title: duplicate?.title || title, status };
    const note = old?.note || duplicate?.note;
    if (note) item.note = note;
    parsed.set(key, item);
  }

  if (!parsed.size) return null;
  const createdAt = current && typeof current.createdAt === 'number' && Number.isFinite(current.createdAt) ? current.createdAt : now;
  return {
    goal: incomingGoal || cleanText(current?.goal, MAX_GOAL),
    items: Array.from(parsed.values()),
    acceptance: acceptance.length ? acceptance : cleanAcceptance(current?.acceptance),
    createdAt,
    updatedAt: now,
  };
}

export function planProgress(plan: CoderPlan | null): { done: number; total: number; percent: number } {
  const items = plan && Array.isArray(plan.items) ? plan.items : [];
  const total = items.length;
  const done = items.filter((item) => item?.status === 'done').length;
  return { done, total, percent: total ? Math.round((done / total) * 100) : 0 };
}

export function planBrief(plan: CoderPlan | null): string {
  if (!plan) return 'RENCANA: belum ada. Jangan mengklaim item selesai tanpa bukti.';
  const items = Array.isArray(plan.items) ? plan.items.slice(0, MAX_ITEMS) : [];
  const progress = planProgress(plan);
  const lines = [
    'RENCANA KERJA',
    `Tujuan: ${cleanText(plan.goal, 300) || '(belum ditentukan)'}`,
    `Progress tercatat: ${progress.done}/${progress.total} selesai (${progress.percent}%).`,
  ];
  if (!items.length) lines.push('Belum ada item checklist.');
  for (const item of items) {
    const status = validStatus(item?.status);
    const marker = status === 'done' ? 'x' : status === 'doing' ? '~' : ' ';
    const label = status === 'done' ? 'ditandai selesai' : status === 'doing' ? 'sedang dikerjakan' : 'belum dikerjakan';
    const title = cleanText(item?.title, 180) || '(tanpa judul)';
    const note = cleanText(item?.note, 160);
    lines.push(`- [${marker}] ${title} — ${label}${note ? `; catatan: ${note}` : ''}`);
  }
  const acceptance = cleanAcceptance(plan.acceptance);
  if (acceptance.length) {
    lines.push('Kriteria penerimaan:');
    for (const criterion of acceptance) lines.push(`- ${criterion}`);
  }
  lines.push('Verifikasi bukti sebelum menyatakan pekerjaan selesai.');
  return lines.join('\n');
}
