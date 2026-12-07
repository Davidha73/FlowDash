import { invoke } from '@tauri-apps/api/core';

export const COLUMN_COLORS = ['slate', 'blue', 'emerald', 'amber', 'rose', 'violet'];
export const PRIORITY_ORDER = { urgent: 0, high: 1, medium: 2, low: 3 };
export const RECURRENCE_TYPES = ['daily', 'weekdays', 'weekly', 'monthly'];

export const PROJECT_TEMPLATES = {
  default: {
    label: 'General Kanban',
    desc: 'To Do, In Progress & Done',
    columns: [
      { title: 'To Do', color: 'slate' },
      { title: 'In Progress', color: 'blue' },
      { title: 'Done', color: 'emerald' },
    ],
  },
  software: {
    label: 'Software Dev',
    desc: 'Backlog, In Progress, Review & Done',
    columns: [
      { title: 'Backlog', color: 'slate' },
      { title: 'In Progress', color: 'blue' },
      { title: 'Review', color: 'amber' },
      { title: 'Done', color: 'emerald' },
    ],
  },
  content: {
    label: 'Content Pipeline',
    desc: 'Ideas, Drafting, Editing & Published',
    columns: [
      { title: 'Ideas', color: 'violet' },
      { title: 'Drafting', color: 'blue' },
      { title: 'Editing', color: 'amber' },
      { title: 'Published', color: 'emerald' },
    ],
  },
  goals: {
    label: 'Personal Goals',
    desc: 'Goals, Action Steps & Achieved',
    columns: [
      { title: 'Goals', color: 'blue' },
      { title: 'Action Steps', color: 'amber' },
      { title: 'Achieved', color: 'emerald' },
    ],
  },
};

let projects = [];

export function generateId(prefix = 'id') {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function formatLocalDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDueStatus(dueDate) {
  if (!dueDate || typeof dueDate !== 'string') return null;
  const clean = dueDate.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return null;
  const today = formatLocalDateKey();
  if (clean < today) return 'overdue';
  if (clean === today) return 'today';
  return 'upcoming';
}

export function formatDueDateLabel(dueDate) {
  if (!dueDate) return '';
  const parts = String(dueDate).split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return String(dueDate);
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function formatBytes(bytes) {
  if (typeof bytes !== 'number' || Number.isNaN(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function parseChecklist(markdown) {
  const lines = String(markdown || '').split(/\r?\n/);
  const items = [];
  lines.forEach((line, index) => {
    const match = line.match(/^\s*[-*]\s+\[([ xX])\]\s*(.*)$/);
    if (match) {
      items.push({
        lineIndex: index,
        checked: match[1].toLowerCase() === 'x',
        text: match[2],
      });
    }
  });
  const total = items.length;
  const done = items.filter((item) => item.checked).length;
  return { items, total, done };
}

export function toggleChecklistItem(markdown, targetLineIndex) {
  const lines = String(markdown || '').split(/\r?\n/);
  if (targetLineIndex < 0 || targetLineIndex >= lines.length) return String(markdown || '');
  const line = lines[targetLineIndex];
  if (/^\s*[-*]\s+\[[ ]\]/.test(line)) {
    lines[targetLineIndex] = line.replace(/\[ \]/, '[x]');
  } else if (/^\s*[-*]\s+\[[xX]\]/.test(line)) {
    lines[targetLineIndex] = line.replace(/\[[xX]\]/, '[ ]');
  }
  return lines.join('\n');
}

function normalizeColumn(col) {
  const rawWip = Number(col?.wipLimit);
  const wipLimit = Number.isFinite(rawWip) && rawWip >= 1 ? Math.floor(rawWip) : null;
  return {
    id: String(col?.id || generateId('col')),
    title: String(col?.title || 'Untitled').trim() || 'Untitled',
    color: COLUMN_COLORS.includes(col?.color) ? col.color : 'slate',
    minimized: Boolean(col?.minimized),
    wipLimit,
    sortBy: ['default', 'priority', 'newest', 'oldest'].includes(col?.sortBy)
      ? col.sortBy
      : 'default',
  };
}

function normalizeSuiteLink(link) {
  if (!link || !link.target) return null;
  const app = ['noteflow', 'wordflow', 'boardflow'].includes(link.app) ? link.app : 'wordflow';
  return {
    id: String(link.id || generateId('link')),
    app,
    label: String(link.label || link.target),
    target: String(link.target),
    addedAt: link.addedAt || new Date().toISOString(),
  };
}

function normalizeTask(task, fallbackColumnId) {
  return {
    id: String(task?.id || generateId('task')),
    title: String(task?.title || 'Untitled Task'),
    columnId: String(task?.columnId || fallbackColumnId || ''),
    createdAt: task?.createdAt || new Date().toISOString(),
    updatedAt: task?.updatedAt || task?.createdAt || new Date().toISOString(),
    description: String(task?.description || ''),
    priority: ['low', 'medium', 'high', 'urgent'].includes(task?.priority) ? task.priority : null,
    recurrence: RECURRENCE_TYPES.includes(task?.recurrence) ? task.recurrence : null,
    recurrenceSpawned: Boolean(task?.recurrenceSpawned),
    tags: Array.isArray(task?.tags)
      ? [...new Set(task.tags.map((t) => String(t).trim()).filter(Boolean))]
      : [],
    dueDate: typeof task?.dueDate === 'string' ? task.dueDate : '',
    attachments: Array.isArray(task?.attachments)
      ? task.attachments
          .filter((a) => a && a.filename)
          .map((a) => ({
            id: String(a.id || generateId('att')),
            name: String(a.name || a.filename),
            filename: String(a.filename),
            path: String(a.path || ''),
            size: Number(a.size || 0),
            uploadedAt: a.uploadedAt || new Date().toISOString(),
          }))
      : [],
    linkedItems: Array.isArray(task?.linkedItems)
      ? task.linkedItems.map(normalizeSuiteLink).filter(Boolean)
      : [],
  };
}

function normalizeProject(raw) {
  const columns =
    Array.isArray(raw?.columns) && raw.columns.length > 0
      ? raw.columns.map(normalizeColumn)
      : PROJECT_TEMPLATES.default.columns.map((c) => normalizeColumn(c));
  const fallbackColId = columns[0].id;
  const colIds = new Set(columns.map((c) => c.id));
  const tasks = Array.isArray(raw?.tasks)
    ? raw.tasks.map((t) => {
        const normalized = normalizeTask(t, fallbackColId);
        if (!colIds.has(normalized.columnId)) normalized.columnId = fallbackColId;
        return normalized;
      })
    : [];

  return {
    id: String(raw?.id || generateId('proj')),
    title: String(raw?.title || 'Untitled Project').trim() || 'Untitled Project',
    createdAt: raw?.createdAt || new Date().toISOString(),
    updatedAt: raw?.updatedAt || raw?.createdAt || new Date().toISOString(),
    completed: Boolean(raw?.completed),
    columns,
    tasks,
    tags: Array.isArray(raw?.tags)
      ? [...new Set(raw.tags.map((t) => String(t).trim()).filter(Boolean))]
      : [],
    linkedItems: Array.isArray(raw?.linkedItems)
      ? raw.linkedItems.map(normalizeSuiteLink).filter(Boolean)
      : [],
  };
}

export function getProjects() {
  return projects;
}

export function getProjectById(id) {
  return projects.find((p) => p.id === id) || null;
}

export function getDoneColumnId(project) {
  if (!project?.columns?.length) return null;
  const match = project.columns.find((col) =>
    /^(done|completed|achieved|published)$/i.test(col.title.trim())
  );
  return match ? match.id : project.columns[project.columns.length - 1].id;
}

export function getProjectProgress(project) {
  const total = project?.tasks?.length || 0;
  if (total === 0) return { total: 0, done: 0, percent: 0 };
  const doneColId = getDoneColumnId(project);
  const done = project.tasks.filter((t) => t.columnId === doneColId).length;
  return {
    total,
    done,
    percent: Math.round((done / total) * 100),
  };
}

export function getColumnTasksSorted(project, col, filters = null) {
  let list = (project?.tasks || []).filter((t) => t.columnId === col.id);
  if (filters) {
    list = list.filter((t) => matchesTaskFilters(t, filters));
  }
  const sortBy = col?.sortBy || 'default';
  if (sortBy === 'priority') {
    return [...list].sort((a, b) => {
      const pa = a.priority ? PRIORITY_ORDER[a.priority] ?? 9 : 9;
      const pb = b.priority ? PRIORITY_ORDER[b.priority] ?? 9 : 9;
      return pa - pb;
    });
  }
  if (sortBy === 'newest') {
    return [...list].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }
  if (sortBy === 'oldest') {
    return [...list].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
  }
  return list;
}

export function collectDueTasks(projectList = projects) {
  const today = formatLocalDateKey();
  const dueItems = [];
  for (const project of projectList || []) {
    if (!project || project.completed) continue;
    const doneColId = getDoneColumnId(project);
    for (const task of project.tasks || []) {
      if (!task?.dueDate || task.columnId === doneColId) continue;
      if (task.dueDate <= today) {
        dueItems.push({
          projectId: project.id,
          projectTitle: project.title,
          taskId: task.id,
          taskTitle: task.title,
          dueDate: task.dueDate,
          status: task.dueDate < today ? 'overdue' : 'today',
          priority: task.priority,
        });
      }
    }
  }
  return dueItems.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

export function matchesTaskFilters(task, filters = {}) {
  if (!task) return false;
  const query = String(filters.query || '').trim().toLowerCase();
  if (query) {
    const hay = `${task.title || ''} ${task.description || ''} ${(task.tags || []).join(' ')}`.toLowerCase();
    if (!hay.includes(query)) return false;
  }
  if (filters.priority && task.priority !== filters.priority) {
    return false;
  }
  if (filters.tag && !(task.tags || []).includes(filters.tag)) {
    return false;
  }
  if (filters.due === 'due') {
    const st = getDueStatus(task.dueDate);
    if (st !== 'overdue' && st !== 'today') return false;
  } else if (filters.due === 'has-date') {
    if (!task.dueDate) return false;
  }
  return true;
}

export function extractDescriptionSnippet(markdown, maxLen = 110) {
  const lines = String(markdown || '').split(/\r?\n/);
  const plainLines = [];
  for (const line of lines) {
    if (/^\s*[-*]\s+\[[ xX]\]/.test(line)) continue;
    const cleaned = line
      .replace(/^#{1,6}\s+/, '')
      .replace(/^\s*[-*+]\s+/, '')
      .replace(/^\s*\d+\.\s+/, '')
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/[`*_~>]/g, '')
      .trim();
    if (cleaned) plainLines.push(cleaned);
    if (plainLines.join(' ').length >= maxLen) break;
  }
  const joined = plainLines.join(' ').trim();
  if (!joined) return '';
  return joined.length > maxLen ? `${joined.slice(0, maxLen - 1).trimEnd()}…` : joined;
}

export function isImageAttachment(att) {
  const target = String(att?.name || att?.filename || '').toLowerCase();
  return /\.(png|jpe?g|webp|gif|svg)$/.test(target);
}

export function computeNextDueDate(currentDueDate, recurrence) {
  if (!RECURRENCE_TYPES.includes(recurrence)) return '';
  let base = new Date();
  if (typeof currentDueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(currentDueDate.trim())) {
    const [y, m, d] = currentDueDate.trim().split('-').map(Number);
    base = new Date(y, m - 1, d);
  }
  const next = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  if (recurrence === 'daily') {
    next.setDate(next.getDate() + 1);
  } else if (recurrence === 'weekdays') {
    do {
      next.setDate(next.getDate() + 1);
    } while (next.getDay() === 0 || next.getDay() === 6);
  } else if (recurrence === 'weekly') {
    next.setDate(next.getDate() + 7);
  } else if (recurrence === 'monthly') {
    const targetDay = next.getDate();
    next.setDate(1);
    next.setMonth(next.getMonth() + 1);
    const daysInMonth = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
    next.setDate(Math.min(targetDay, daysInMonth));
  }
  return formatLocalDateKey(next);
}

export function resetChecklistMarks(markdown) {
  return String(markdown || '').replace(/^(\s*[-*]\s+)\[[xX]\]/gm, '$1[ ]');
}

export function maybeSpawnRecurringTask(project, task, prevColumnId) {
  if (!project || !task || !task.recurrence || task.recurrenceSpawned) return null;
  const doneColId = getDoneColumnId(project);
  if (!doneColId || task.columnId !== doneColId || prevColumnId === doneColId) {
    return null;
  }
  const firstColId = project.columns?.[0]?.id;
  if (!firstColId) return null;

  task.recurrenceSpawned = true;
  const nextDue = computeNextDueDate(task.dueDate, task.recurrence);
  const now = new Date().toISOString();
  const spawned = normalizeTask(
    {
      id: generateId('task'),
      title: task.title,
      columnId: firstColId,
      createdAt: now,
      updatedAt: now,
      description: resetChecklistMarks(task.description),
      priority: task.priority,
      recurrence: task.recurrence,
      recurrenceSpawned: false,
      tags: Array.isArray(task.tags) ? [...task.tags] : [],
      dueDate: nextDue,
      attachments: [],
      linkedItems: Array.isArray(task.linkedItems)
        ? task.linkedItems.map((l) => ({ ...l }))
        : [],
    },
    firstColId
  );
  project.tasks.unshift(spawned);
  return spawned;
}

export async function loadAllProjects() {
  try {
    const rawList = await invoke('list_task_projects');
    const loaded = [];
    for (const raw of rawList || []) {
      try {
        loaded.push(normalizeProject(JSON.parse(raw)));
      } catch {
        // Ignore malformed project file
      }
    }
    loaded.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
    projects = loaded;
  } catch {
    // Outside Tauri runtime keep in-memory projects
  }
  return projects;
}

export async function saveProject(project) {
  if (!project) return null;
  project.updatedAt = new Date().toISOString();
  const normalized = normalizeProject(project);
  const idx = projects.findIndex((p) => p.id === normalized.id);
  if (idx >= 0) {
    projects[idx] = normalized;
  } else {
    projects.unshift(normalized);
  }
  try {
    await invoke('save_task_project', {
      id: normalized.id,
      content: JSON.stringify(normalized, null, 2),
    });
  } catch {
    // Ignore outside Tauri runtime
  }
  return normalized;
}

export async function createProject({ title, templateKey = 'default' }) {
  const tpl = PROJECT_TEMPLATES[templateKey] || PROJECT_TEMPLATES.default;
  const now = new Date().toISOString();
  const project = normalizeProject({
    id: generateId('proj'),
    title: String(title || '').trim() || 'Untitled Project',
    createdAt: now,
    updatedAt: now,
    completed: false,
    columns: tpl.columns.map((c) => ({
      id: generateId('col'),
      title: c.title,
      color: c.color,
      minimized: false,
      sortBy: 'default',
    })),
    tasks: [],
    tags: [],
    linkedItems: [],
  });
  return saveProject(project);
}

export async function deleteProject(id) {
  projects = projects.filter((p) => p.id !== id);
  try {
    await invoke('delete_task_project', { id });
  } catch {
    // Ignore outside Tauri runtime
  }
}

export async function toggleProjectCompleted(id) {
  const proj = getProjectById(id);
  if (!proj) return null;
  proj.completed = !proj.completed;
  return saveProject(proj);
}

export async function attachTaskFileFromPath(projectId, taskId, filePath, displayName) {
  const saved = await invoke('save_task_asset', {
    projectId,
    taskId,
    sourcePath: filePath,
  });
  return {
    id: generateId('att'),
    name: displayName || saved.filename,
    filename: saved.filename,
    path: saved.path,
    size: Number(saved.size || 0),
    uploadedAt: new Date().toISOString(),
  };
}

export async function attachTaskFileFromBytes(projectId, taskId, file) {
  const buf = await file.arrayBuffer();
  const bytes = Array.from(new Uint8Array(buf));
  const name = file.name || 'attachment.bin';
  const dot = name.lastIndexOf('.');
  const extension = dot >= 0 ? name.slice(dot + 1) : 'bin';
  const saved = await invoke('save_task_asset', {
    projectId,
    taskId,
    bytes,
    extension,
  });
  return {
    id: generateId('att'),
    name,
    filename: saved.filename,
    path: saved.path,
    size: Number(saved.size || file.size || 0),
    uploadedAt: new Date().toISOString(),
  };
}

export async function openTaskAttachment(filename) {
  return invoke('open_task_asset', { filename });
}

export async function deleteTaskAttachment(filename) {
  return invoke('delete_task_asset', { filename });
}
