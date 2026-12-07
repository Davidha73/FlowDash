import { createIconPlaceholder, refreshIcons } from '../../../shared/icons.js';
import { formatLocalDateKey, generateId, matchesTaskFilters, saveProject } from './tasksStore.js';

export function initCalendarView({ getActiveProject, getFilters, onOpenTask, onProjectMutated }) {
  const monthLabelEl = document.getElementById('tf-cal-month-label');
  const prevBtn = document.getElementById('tf-cal-prev');
  const todayBtn = document.getElementById('tf-cal-today');
  const nextBtn = document.getElementById('tf-cal-next');
  const gridEl = document.getElementById('tf-calendar-grid');

  const quickBackdrop = document.getElementById('tf-cal-quick-backdrop');
  const quickDateLabel = document.getElementById('tf-cal-quick-date-label');
  const quickTitleInput = document.getElementById('tf-cal-quick-title');
  const quickColSelect = document.getElementById('tf-cal-quick-col');
  const quickCancelBtn = document.getElementById('tf-btn-cancel-cal-quick');
  const quickCloseBtn = document.getElementById('tf-btn-close-cal-quick');
  const quickSaveBtn = document.getElementById('tf-btn-confirm-cal-quick');

  let viewYear = new Date().getFullYear();
  let viewMonth = new Date().getMonth();
  let pendingDateKey = '';

  function openQuickCreate(dateKey) {
    const project = getActiveProject?.();
    if (!project || !project.columns.length) return;
    pendingDateKey = dateKey;
    if (quickDateLabel) quickDateLabel.textContent = `Due ${dateKey}`;
    if (quickTitleInput) quickTitleInput.value = '';
    if (quickColSelect) {
      quickColSelect.innerHTML = '';
      project.columns.forEach((col) => {
        const opt = document.createElement('option');
        opt.value = col.id;
        opt.textContent = col.title;
        quickColSelect.appendChild(opt);
      });
    }
    quickBackdrop?.classList.remove('hidden');
    quickTitleInput?.focus();
    refreshIcons(quickBackdrop);
  }

  function closeQuickCreate() {
    quickBackdrop?.classList.add('hidden');
    pendingDateKey = '';
  }

  async function submitQuickCreate() {
    const project = getActiveProject?.();
    const title = String(quickTitleInput?.value || '').trim();
    if (!project || !title || !pendingDateKey) {
      quickTitleInput?.focus();
      return;
    }
    const colId = quickColSelect?.value || project.columns[0].id;
    const now = new Date().toISOString();
    project.tasks.push({
      id: generateId('task'),
      title,
      columnId: colId,
      createdAt: now,
      updatedAt: now,
      description: '',
      priority: null,
      tags: [],
      dueDate: pendingDateKey,
      attachments: [],
      linkedItems: [],
    });
    await saveProject(project);
    closeQuickCreate();
    onProjectMutated?.();
  }

  function render() {
    if (!gridEl) return;
    const project = getActiveProject?.();
    gridEl.innerHTML = '';
    if (!project) return;

    const firstOfMonth = new Date(viewYear, viewMonth, 1);
    if (monthLabelEl) {
      monthLabelEl.textContent = firstOfMonth.toLocaleDateString(undefined, {
        month: 'long',
        year: 'numeric',
      });
    }

    const startOffset = firstOfMonth.getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;
    const todayKey = formatLocalDateKey();

    const filters = getFilters?.() || null;
    const tasksByDate = new Map();
    for (const task of project.tasks || []) {
      if (!task.dueDate) continue;
      if (filters && !matchesTaskFilters(task, filters)) continue;
      const list = tasksByDate.get(task.dueDate) || [];
      list.push(task);
      tasksByDate.set(task.dueDate, list);
    }

    for (let cellIdx = 0; cellIdx < totalCells; cellIdx += 1) {
      const cellDate = new Date(viewYear, viewMonth, 1 - startOffset + cellIdx);
      const isCurrentMonth = cellDate.getMonth() === viewMonth;
      const dateKey = formatLocalDateKey(cellDate);

      const cellEl = document.createElement('div');
      cellEl.className = 'tf-cal-cell';
      if (!isCurrentMonth) cellEl.classList.add('is-muted');
      if (dateKey === todayKey) cellEl.classList.add('is-today');

      const cellHead = document.createElement('div');
      cellHead.className = 'tf-cal-cell-head';

      const dayNum = document.createElement('span');
      dayNum.className = 'tf-cal-day-num';
      dayNum.textContent = String(cellDate.getDate());

      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.className = 'tf-cal-add-btn';
      addBtn.title = `Add task on ${dateKey}`;
      addBtn.setAttribute('aria-label', `Add task on ${dateKey}`);
      addBtn.appendChild(createIconPlaceholder('plus'));
      addBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        openQuickCreate(dateKey);
      });

      cellHead.append(dayNum, addBtn);

      const eventsWrap = document.createElement('div');
      eventsWrap.className = 'tf-cal-events';
      const dayTasks = tasksByDate.get(dateKey) || [];
      dayTasks.forEach((task) => {
        const pill = document.createElement('button');
        pill.type = 'button';
        pill.className = 'tf-cal-event-pill';
        if (task.priority) pill.classList.add(`tf-priority-${task.priority}`);
        pill.textContent = task.title;
        pill.title = task.title;
        pill.addEventListener('click', (e) => {
          e.stopPropagation();
          onOpenTask?.(project.id, task.id);
        });
        eventsWrap.appendChild(pill);
      });

      cellEl.append(cellHead, eventsWrap);
      cellEl.addEventListener('click', () => openQuickCreate(dateKey));
      gridEl.appendChild(cellEl);
    }

    refreshIcons(gridEl);
  }

  prevBtn?.addEventListener('click', () => {
    viewMonth -= 1;
    if (viewMonth < 0) {
      viewMonth = 11;
      viewYear -= 1;
    }
    render();
  });

  nextBtn?.addEventListener('click', () => {
    viewMonth += 1;
    if (viewMonth > 11) {
      viewMonth = 0;
      viewYear += 1;
    }
    render();
  });

  todayBtn?.addEventListener('click', () => {
    const now = new Date();
    viewYear = now.getFullYear();
    viewMonth = now.getMonth();
    render();
  });

  quickCancelBtn?.addEventListener('click', closeQuickCreate);
  quickCloseBtn?.addEventListener('click', closeQuickCreate);
  quickBackdrop?.addEventListener('click', (e) => {
    if (e.target === quickBackdrop) closeQuickCreate();
  });
  quickSaveBtn?.addEventListener('click', submitQuickCreate);
  quickTitleInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      submitQuickCreate();
    }
  });

  return {
    render,
    closeQuickCreate,
    isQuickCreateOpen: () => Boolean(quickBackdrop && !quickBackdrop.classList.contains('hidden')),
  };
}
