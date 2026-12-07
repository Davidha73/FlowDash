import { convertFileSrc } from '@tauri-apps/api/core';
import { createIconPlaceholder, refreshIcons } from '../../../shared/icons.js';
import { notifyFlowPointerMove, showFlowToast, tryFlowPointerDrop } from '../../../shared/flowLink.js';
import { getSettings } from '../../../shared/settingsStore.js';
import {
  COLUMN_COLORS,
  extractDescriptionSnippet,
  formatDueDateLabel,
  generateId,
  getColumnTasksSorted,
  getDueStatus,
  isImageAttachment,
  maybeSpawnRecurringTask,
  parseChecklist,
  saveProject,
} from './tasksStore.js';

const RECURRENCE_LABELS = {
  daily: 'Daily',
  weekdays: 'Weekdays',
  weekly: 'Weekly',
  monthly: 'Monthly',
};

export function initKanbanView({
  getActiveProject,
  getFilters,
  onOpenTask,
  onConfirmDeleteTask,
  onConfirmDeleteColumn,
  onProjectMutated,
}) {
  const boardEl = document.getElementById('tf-kanban-board');

  let draggedTaskId = null;
  let justDroppedTaskId = null;
  let suppressClickUntil = 0;
  let kbdSelectedTaskId = null;
  let activeSortPopoverColId = null;

  function clearDropIndicators() {
    boardEl
      ?.querySelectorAll('.is-drop-target, .is-drop-after')
      .forEach((el) => el.classList.remove('is-drop-target', 'is-drop-after'));
  }

  function startPointerDrag(project, taskId, card, startEvent) {
    const startX = startEvent.clientX;
    const startY = startEvent.clientY;
    const startedWithAlt = startEvent.altKey;
    let isActive = false;
    let ghost = null;
    let offsetX = 0;
    let offsetY = 0;
    let originRect = null;

    const appRoot = boardEl?.closest('.app-tasks');

    const cleanup = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      draggedTaskId = null;
      card.classList.remove('is-dragging');
      delete card.dataset.dropColor;
      if (ghost) {
        ghost.remove();
        ghost = null;
      }
      boardEl?.classList.remove('is-dragging-card');
      appRoot?.classList.remove('is-dragging-card');
      clearDropIndicators();
    };

    const getDropTarget = (clientX, clientY) => {
      const hit = document.elementFromPoint(clientX, clientY);
      let targetCol = hit?.closest('.tf-kanban-col') || null;
      if (!targetCol && boardEl && hit?.closest('.tf-kanban-board')) {
        const cols = boardEl.querySelectorAll('.tf-kanban-col');
        for (const colEl of cols) {
          const rect = colEl.getBoundingClientRect();
          if (clientX >= rect.left && clientX <= rect.right) {
            targetCol = colEl;
            break;
          }
        }
      }
      const targetCard = hit?.closest('.tf-task-card') || null;
      const validCard = targetCard && targetCard.dataset.taskId !== taskId ? targetCard : null;
      let isAfter = false;
      if (validCard) {
        const rect = validCard.getBoundingClientRect();
        isAfter = clientY > rect.top + rect.height / 2;
      }
      return { targetCol, targetCard: validCard, isAfter };
    };

    const onPointerMove = (moveEvent) => {
      if (!isActive) {
        if (Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) < 6) return;
        isActive = true;
        draggedTaskId = taskId;
        const rect = card.getBoundingClientRect();
        originRect = rect;
        offsetX = startX - rect.left;
        offsetY = startY - rect.top;

        ghost = card.cloneNode(true);
        ghost.classList.remove('is-kbd-selected');
        ghost.classList.add('tf-task-card-ghost');
        ghost.style.setProperty('--tf-drag-w', `${Math.round(rect.width)}px`);
        (boardEl?.closest('.app-tasks') || document.body).appendChild(ghost);

        window.getSelection()?.removeAllRanges();
        card.classList.add('is-dragging');
        boardEl?.classList.add('is-dragging-card');
        appRoot?.classList.add('is-dragging-card');
      }
      if (ghost) {
        ghost.style.setProperty('--tf-drag-x', `${Math.round(moveEvent.clientX - offsetX)}px`);
        ghost.style.setProperty('--tf-drag-y', `${Math.round(moveEvent.clientY - offsetY)}px`);
      }
      clearDropIndicators();
      const { targetCol, targetCard, isAfter } = getDropTarget(
        moveEvent.clientX,
        moveEvent.clientY
      );
      if (targetCol) {
        targetCol.classList.add('is-drop-target');
        if (targetCol.dataset.columnColor) {
          card.dataset.dropColor = targetCol.dataset.columnColor;
          if (ghost) ghost.dataset.dropColor = targetCol.dataset.columnColor;
        }
      } else {
        delete card.dataset.dropColor;
        if (ghost) delete ghost.dataset.dropColor;
      }
      if (targetCard) {
        targetCard.classList.add(isAfter ? 'is-drop-after' : 'is-drop-target');
      }
      if (startedWithAlt || moveEvent.altKey) {
        notifyFlowPointerMove(moveEvent.clientX, moveEvent.clientY, ghost?.getBoundingClientRect() || null);
      }
    };

    const onPointerUp = async (upEvent) => {
      const wasActive = isActive;
      const dropInfo = wasActive ? getDropTarget(upEvent.clientX, upEvent.clientY) : null;
      let ghostEl = null;
      if (wasActive && ghost) {
        const gRect = ghost.getBoundingClientRect();
        const host = document.createElement('div');
        host.className = 'flow-drag-ghost-host app-tasks';
        host.style.left = `${Math.round(gRect.left)}px`;
        host.style.top = `${Math.round(gRect.top)}px`;
        const cloned = ghost.cloneNode(true);
        cloned.classList.remove('tf-task-card-ghost');
        cloned.classList.add('flow-drag-ghost-card');
        cloned.style.width = `${Math.round(gRect.width)}px`;
        host.appendChild(cloned);
        ghostEl = host;
      }
      cleanup();
      if (!wasActive) return;

      suppressClickUntil = Date.now() + 140;
      const draggedTask = project.tasks.find((t) => t.id === taskId);
      if (draggedTask && (startedWithAlt || upEvent.altKey)) {
        const lines = [draggedTask.title || 'Untitled Task'];
        if (draggedTask.description) lines.push(draggedTask.description);
        const text = lines.join('\n\n');
        if (ghostEl) document.body.appendChild(ghostEl);
        const ghostRect = ghostEl?.getBoundingClientRect() || null;
        const droppedOnApp = await tryFlowPointerDrop(
          upEvent.clientX,
          upEvent.clientY,
          {
            sourceApp: 'taskflow',
            taskId: draggedTask.id,
            projectId: project.id,
            title: draggedTask.title || 'Untitled Task',
            text,
            markdown: text,
          },
          { ghostEl, ghostRect }
        );
        if (droppedOnApp) {
          if ((startedWithAlt || upEvent.altKey) && !(upEvent.ctrlKey || upEvent.metaKey)) {
            project.tasks = project.tasks.filter((t) => t.id !== draggedTask.id);
            await saveProject(project);
            onProjectMutated?.();
          }
          return;
        }
      }

      const targetColId = dropInfo?.targetCol?.dataset?.columnId;
      if (!targetColId) {
        if (ghostEl && originRect) {
          if (ghostEl.parentElement !== document.body) document.body.appendChild(ghostEl);
          void ghostEl.offsetWidth;
          ghostEl.classList.add('flow-drag-ghost-return');
          requestAnimationFrame(() => {
            ghostEl.style.left = `${Math.round(originRect.left)}px`;
            ghostEl.style.top = `${Math.round(originRect.top)}px`;
            ghostEl.style.transform = 'scale(1) rotate(0deg)';
            ghostEl.style.opacity = '0.2';
          });
          window.setTimeout(() => ghostEl.remove(), 510);
        } else {
          ghostEl?.remove();
        }
        return;
      }
      ghostEl?.remove();

      if (dropInfo.targetCard) {
        const targetTaskId = dropInfo.targetCard.dataset.taskId;
        const colTasks = project.tasks.filter(
          (t) => t.columnId === targetColId && t.id !== taskId
        );
        let targetIdx = colTasks.findIndex((t) => t.id === targetTaskId);
        if (targetIdx >= 0 && dropInfo.isAfter) targetIdx += 1;
        await moveTaskToColumn(project, taskId, targetColId, targetIdx >= 0 ? targetIdx : null);
      } else {
        await moveTaskToColumn(project, taskId, targetColId);
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
  }

  function closeSortPopovers() {
    activeSortPopoverColId = null;
    boardEl?.querySelectorAll('.tf-col-sort-popover').forEach((p) => p.classList.add('hidden'));
  }

  async function moveTaskToColumn(project, taskId, targetColId, targetIndex = null) {
    const task = project.tasks.find((t) => t.id === taskId);
    if (!task) return;
    const prevColId = task.columnId;
    task.columnId = targetColId;
    task.updatedAt = new Date().toISOString();

    if (targetIndex !== null) {
      const others = project.tasks.filter((t) => t.id !== taskId);
      const colTasks = others.filter((t) => t.columnId === targetColId);
      const nonColTasks = others.filter((t) => t.columnId !== targetColId);
      const clamped = Math.max(0, Math.min(targetIndex, colTasks.length));
      colTasks.splice(clamped, 0, task);
      project.tasks = [...nonColTasks, ...colTasks];
    }

    const spawned = maybeSpawnRecurringTask(project, task, prevColId);
    await saveProject(project);
    if (spawned) {
      showFlowToast(`Next occurrence scheduled for ${spawned.dueDate}`);
    }
    justDroppedTaskId = taskId;
    onProjectMutated?.();
  }

  async function shiftTaskColumn(project, taskId, delta) {
    const task = project.tasks.find((t) => t.id === taskId);
    if (!task) return;
    const colIdx = project.columns.findIndex((c) => c.id === task.columnId);
    const nextIdx = colIdx + delta;
    if (colIdx < 0 || nextIdx < 0 || nextIdx >= project.columns.length) return;
    await moveTaskToColumn(project, taskId, project.columns[nextIdx].id);
  }

  function createTaskCard(project, task, colIndex, totalCols) {
    const card = document.createElement('article');
    card.className = 'tf-task-card';
    card.dataset.taskId = task.id;
    if (kbdSelectedTaskId === task.id) card.classList.add('is-kbd-selected');

    const topRow = document.createElement('div');
    topRow.className = 'tf-task-card-top';

    if (task.priority) {
      const prio = document.createElement('span');
      prio.className = `tf-priority-badge tf-priority-${task.priority}`;
      prio.textContent = task.priority;
      topRow.appendChild(prio);
    }

    const hoverActions = document.createElement('div');
    hoverActions.className = 'tf-task-card-hover-actions';

    if (colIndex > 0) {
      const leftBtn = document.createElement('button');
      leftBtn.type = 'button';
      leftBtn.className = 'tf-mini-icon-btn';
      leftBtn.title = 'Move to previous column';
      leftBtn.setAttribute('aria-label', 'Move to previous column');
      leftBtn.appendChild(createIconPlaceholder('arrow-left'));
      leftBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        shiftTaskColumn(project, task.id, -1);
      });
      hoverActions.appendChild(leftBtn);
    }

    if (colIndex < totalCols - 1) {
      const rightBtn = document.createElement('button');
      rightBtn.type = 'button';
      rightBtn.className = 'tf-mini-icon-btn';
      rightBtn.title = 'Move to next column';
      rightBtn.setAttribute('aria-label', 'Move to next column');
      rightBtn.appendChild(createIconPlaceholder('arrow-right'));
      rightBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        shiftTaskColumn(project, task.id, 1);
      });
      hoverActions.appendChild(rightBtn);
    }

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'tf-mini-icon-btn is-danger';
    delBtn.title = 'Delete task';
    delBtn.setAttribute('aria-label', 'Delete task');
    delBtn.appendChild(createIconPlaceholder('trash-2'));
    delBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      onConfirmDeleteTask?.(project, task);
    });
    hoverActions.appendChild(delBtn);

    topRow.appendChild(hoverActions);

    const titleEl = document.createElement('div');
    titleEl.className = 'tf-task-card-title';
    titleEl.textContent = task.title;

    card.append(topRow, titleEl);
    if (justDroppedTaskId === task.id) {
      card.classList.add('is-just-dropped');
      justDroppedTaskId = null;
      card.addEventListener(
        'animationend',
        () => card.classList.remove('is-just-dropped'),
        { once: true }
      );
    }

    const showPreviews = getSettings().taskShowPreviews !== false;
    if (showPreviews) {
      const firstImage = (task.attachments || []).find((a) => isImageAttachment(a) && a.path);
      if (firstImage) {
        const cover = document.createElement('div');
        cover.className = 'tf-task-card-cover';
        const img = document.createElement('img');
        img.src = convertFileSrc(firstImage.path);
        img.alt = '';
        img.loading = 'lazy';
        img.addEventListener('error', () => cover.remove());
        cover.appendChild(img);
        card.appendChild(cover);
      }

      const snippet = extractDescriptionSnippet(task.description);
      if (snippet) {
        const snippetEl = document.createElement('p');
        snippetEl.className = 'tf-task-card-snippet';
        snippetEl.textContent = snippet;
        card.appendChild(snippetEl);
      }
    }

    const checklist = parseChecklist(task.description);
    if (checklist.total > 0) {
      const checkWrap = document.createElement('div');
      checkWrap.className = 'tf-task-checklist-summary';

      const prog = document.createElement('progress');
      prog.className = 'tf-progress is-sm';
      prog.max = checklist.total;
      prog.value = checklist.done;

      const label = document.createElement('span');
      label.className = 'tf-task-checklist-count';
      label.textContent = `${checklist.done}/${checklist.total}`;

      checkWrap.append(prog, label);
      card.appendChild(checkWrap);
    }

    if (Array.isArray(task.tags) && task.tags.length > 0) {
      const tagsRow = document.createElement('div');
      tagsRow.className = 'tf-task-tags-row';
      task.tags.forEach((tag) => {
        const chip = document.createElement('span');
        chip.className = 'tf-tag-chip';
        chip.textContent = tag;
        tagsRow.appendChild(chip);
      });
      card.appendChild(tagsRow);
    }

    const dueStatus = getDueStatus(task.dueDate);
    const attCount = (task.attachments || []).length;
    const linkCount = (task.linkedItems || []).length;

    if (dueStatus || task.recurrence || attCount > 0 || linkCount > 0) {
      const footer = document.createElement('div');
      footer.className = 'tf-task-card-footer';

      if (dueStatus) {
        const duePill = document.createElement('span');
        duePill.className = `tf-due-badge tf-due-${dueStatus}`;
        duePill.appendChild(createIconPlaceholder('clock'));
        const txt = document.createElement('span');
        txt.textContent =
          dueStatus === 'today' ? 'Today' : formatDueDateLabel(task.dueDate);
        duePill.appendChild(txt);
        footer.appendChild(duePill);
      }

      if (task.recurrence) {
        const recPill = document.createElement('span');
        recPill.className = 'tf-card-count-badge tf-repeat-badge';
        recPill.appendChild(createIconPlaceholder('repeat'));
        const recTxt = document.createElement('span');
        recTxt.textContent = RECURRENCE_LABELS[task.recurrence] || 'Repeat';
        recPill.appendChild(recTxt);
        footer.appendChild(recPill);
      }

      if (attCount > 0) {
        const attPill = document.createElement('span');
        attPill.className = 'tf-card-count-badge';
        attPill.appendChild(createIconPlaceholder('paperclip'));
        const num = document.createElement('span');
        num.textContent = String(attCount);
        attPill.appendChild(num);
        footer.appendChild(attPill);
      }

      if (linkCount > 0) {
        const linkPill = document.createElement('span');
        linkPill.className = 'tf-card-count-badge';
        linkPill.appendChild(createIconPlaceholder('link-2'));
        const num = document.createElement('span');
        num.textContent = String(linkCount);
        linkPill.appendChild(num);
        footer.appendChild(linkPill);
      }

      card.appendChild(footer);
    }

    card.addEventListener('click', () => {
      if (Date.now() < suppressClickUntil) return;
      kbdSelectedTaskId = task.id;
      onOpenTask?.(project.id, task.id);
    });

    card.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      if (e.target.closest('button, input, a')) return;
      e.preventDefault();
      startPointerDrag(project, task.id, card, e);
    });

    return card;
  }

  function createColumnElement(project, col, colIndex) {
    const colEl = document.createElement('section');
    colEl.className = `tf-kanban-col tf-col-${col.color || 'slate'}`;
    if (col.minimized) colEl.classList.add('is-minimized');
    colEl.dataset.columnId = col.id;
    colEl.dataset.columnColor = col.color || 'slate';

    const filters = getFilters?.() || null;
    const sortedTasks = getColumnTasksSorted(project, col, filters);
    const totalColCount = (project.tasks || []).filter((t) => t.columnId === col.id).length;
    const wipLimit = col.wipLimit > 0 ? col.wipLimit : null;
    const isAtWip = wipLimit !== null && totalColCount === wipLimit;
    const isOverWip = wipLimit !== null && totalColCount > wipLimit;
    if (isAtWip) colEl.classList.add('is-at-wip');
    if (isOverWip) colEl.classList.add('is-over-wip');

    const countLabel = wipLimit ? `${totalColCount}/${wipLimit}` : String(sortedTasks.length);

    if (col.minimized) {
      const strip = document.createElement('div');
      strip.className = 'tf-col-minimized-strip';

      const expandBtn = document.createElement('button');
      expandBtn.type = 'button';
      expandBtn.className = 'icon-btn';
      expandBtn.title = `Expand ${col.title}`;
      expandBtn.setAttribute('aria-label', `Expand ${col.title}`);
      expandBtn.appendChild(createIconPlaceholder('maximize-2'));
      expandBtn.addEventListener('click', async () => {
        col.minimized = false;
        await saveProject(project);
        onProjectMutated?.();
      });

      const countBadge = document.createElement('span');
      countBadge.className = 'tf-col-count';
      if (isAtWip) countBadge.classList.add('is-at-wip');
      if (isOverWip) countBadge.classList.add('is-over-wip');
      countBadge.textContent = countLabel;

      const vTitle = document.createElement('span');
      vTitle.className = 'tf-col-minimized-title';
      vTitle.textContent = col.title;

      strip.append(expandBtn, countBadge, vTitle);
      colEl.appendChild(strip);
    } else {
      const header = document.createElement('div');
      header.className = 'tf-col-header';

      const left = document.createElement('div');
      left.className = 'tf-col-header-left';

      const dot = document.createElement('button');
      dot.type = 'button';
      dot.className = 'tf-col-color-dot';
      dot.title = 'Cycle column color';
      dot.setAttribute('aria-label', 'Cycle column color');
      dot.addEventListener('click', async () => {
        const curIdx = COLUMN_COLORS.indexOf(col.color);
        col.color = COLUMN_COLORS[(curIdx + 1) % COLUMN_COLORS.length];
        await saveProject(project);
        onProjectMutated?.();
      });

      const titleInput = document.createElement('input');
      titleInput.type = 'text';
      titleInput.className = 'tf-col-title-input';
      titleInput.value = col.title;
      titleInput.setAttribute('aria-label', 'Column title');
      titleInput.addEventListener('change', async () => {
        const next = titleInput.value.trim();
        if (next && next !== col.title) {
          col.title = next;
          await saveProject(project);
          onProjectMutated?.();
        } else {
          titleInput.value = col.title;
        }
      });
      titleInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') titleInput.blur();
      });

      const countBadge = document.createElement('span');
      countBadge.className = 'tf-col-count';
      if (isAtWip) countBadge.classList.add('is-at-wip');
      if (isOverWip) countBadge.classList.add('is-over-wip');
      countBadge.textContent = countLabel;
      if (wipLimit) {
        countBadge.title = isOverWip
          ? `Over WIP limit (${totalColCount} of ${wipLimit})`
          : `WIP limit: ${totalColCount} of ${wipLimit}`;
      }

      left.append(dot, titleInput, countBadge);

      const right = document.createElement('div');
      right.className = 'tf-col-header-actions';

      const sortWrap = document.createElement('div');
      sortWrap.className = 'tf-col-sort-wrap';

      const sortBtn = document.createElement('button');
      sortBtn.type = 'button';
      sortBtn.className = 'tf-mini-icon-btn';
      sortBtn.title = 'Sort column tasks';
      sortBtn.setAttribute('aria-label', 'Sort column tasks');
      sortBtn.appendChild(createIconPlaceholder('arrow-up-down'));

      const sortPopover = document.createElement('div');
      sortPopover.className = 'tf-col-sort-popover';
      if (activeSortPopoverColId !== col.id) sortPopover.classList.add('hidden');

      [
        { key: 'default', label: 'Manual order' },
        { key: 'priority', label: 'Priority' },
        { key: 'newest', label: 'Newest first' },
        { key: 'oldest', label: 'Oldest first' },
      ].forEach((opt) => {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'tf-col-sort-item';
        if ((col.sortBy || 'default') === opt.key) item.classList.add('is-active');
        item.textContent = opt.label;
        item.addEventListener('click', async (e) => {
          e.stopPropagation();
          col.sortBy = opt.key;
          closeSortPopovers();
          await saveProject(project);
          onProjectMutated?.();
        });
        sortPopover.appendChild(item);
      });

      const wipDivider = document.createElement('div');
      wipDivider.className = 'tf-col-popover-divider';
      const wipHeader = document.createElement('div');
      wipHeader.className = 'tf-col-popover-label';
      wipHeader.textContent = 'WIP Limit';
      const wipRow = document.createElement('div');
      wipRow.className = 'tf-col-wip-row';
      [null, 2, 3, 5, 8].forEach((lim) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'tf-col-wip-btn';
        if ((col.wipLimit || null) === lim) btn.classList.add('is-active');
        btn.textContent = lim === null ? '∞' : String(lim);
        btn.title = lim === null ? 'No WIP limit' : `Limit to ${lim} tasks`;
        btn.addEventListener('click', async (e) => {
          e.stopPropagation();
          col.wipLimit = lim;
          closeSortPopovers();
          await saveProject(project);
          onProjectMutated?.();
        });
        wipRow.appendChild(btn);
      });
      sortPopover.append(wipDivider, wipHeader, wipRow);

      sortBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const nextOpen = activeSortPopoverColId !== col.id;
        closeSortPopovers();
        if (nextOpen) {
          activeSortPopoverColId = col.id;
          sortPopover.classList.remove('hidden');
        }
      });

      sortWrap.append(sortBtn, sortPopover);

      const minBtn = document.createElement('button');
      minBtn.type = 'button';
      minBtn.className = 'tf-mini-icon-btn';
      minBtn.title = 'Minimize column';
      minBtn.setAttribute('aria-label', 'Minimize column');
      minBtn.appendChild(createIconPlaceholder('minimize-2'));
      minBtn.addEventListener('click', async () => {
        col.minimized = true;
        await saveProject(project);
        onProjectMutated?.();
      });

      right.append(sortWrap, minBtn);

      if (project.columns.length > 1) {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'tf-mini-icon-btn is-danger';
        delBtn.title = 'Delete column';
        delBtn.setAttribute('aria-label', 'Delete column');
        delBtn.appendChild(createIconPlaceholder('trash-2'));
        delBtn.addEventListener('click', () => onConfirmDeleteColumn?.(project, col));
        right.appendChild(delBtn);
      }

      header.append(left, right);

      const listEl = document.createElement('div');
      listEl.className = 'tf-col-tasks';
      sortedTasks.forEach((task) => {
        listEl.appendChild(createTaskCard(project, task, colIndex, project.columns.length));
      });

      const addRow = document.createElement('form');
      addRow.className = 'tf-quick-add-form';
      const addInput = document.createElement('input');
      addInput.type = 'text';
      addInput.className = 'tf-quick-add-input';
      addInput.placeholder = '+ Add task…';
      addInput.setAttribute('aria-label', `Add task to ${col.title}`);
      addRow.appendChild(addInput);
      addRow.addEventListener('submit', async (e) => {
        e.preventDefault();
        const title = addInput.value.trim();
        if (!title) return;
        const now = new Date().toISOString();
        project.tasks.push({
          id: generateId('task'),
          title,
          columnId: col.id,
          createdAt: now,
          updatedAt: now,
          description: '',
          priority: null,
          tags: [],
          dueDate: '',
          attachments: [],
          linkedItems: [],
        });
        addInput.value = '';
        await saveProject(project);
        onProjectMutated?.();
      });

      colEl.append(header, listEl, addRow);
    }

    return colEl;
  }

  function render() {
    if (!boardEl) return;
    const project = getActiveProject?.();
    boardEl.innerHTML = '';
    if (!project) return;

    project.columns.forEach((col, idx) => {
      boardEl.appendChild(createColumnElement(project, col, idx));
    });

    const addColWrap = document.createElement('div');
    addColWrap.className = 'tf-add-col-wrap';

    const addColBtn = document.createElement('button');
    addColBtn.type = 'button';
    addColBtn.className = 'tf-add-col-btn';
    addColBtn.appendChild(createIconPlaceholder('plus'));
    const addColLabel = document.createElement('span');
    addColLabel.textContent = 'Add Column';
    addColBtn.appendChild(addColLabel);

    const addColForm = document.createElement('form');
    addColForm.className = 'tf-add-col-form hidden';
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'tf-add-col-input';
    input.placeholder = 'Column title…';
    const actions = document.createElement('div');
    actions.className = 'tf-add-col-actions';
    const confirmBtn = document.createElement('button');
    confirmBtn.type = 'submit';
    confirmBtn.className = 'btn-primary-sm';
    confirmBtn.textContent = 'Add';
    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'btn-ghost';
    cancelBtn.textContent = 'Cancel';
    actions.append(confirmBtn, cancelBtn);
    addColForm.append(input, actions);

    addColBtn.addEventListener('click', () => {
      addColBtn.classList.add('hidden');
      addColForm.classList.remove('hidden');
      input.focus();
    });

    cancelBtn.addEventListener('click', () => {
      addColForm.classList.add('hidden');
      addColBtn.classList.remove('hidden');
      input.value = '';
    });

    addColForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const title = input.value.trim();
      if (!title) return;
      project.columns.push({
        id: generateId('col'),
        title,
        color: COLUMN_COLORS[project.columns.length % COLUMN_COLORS.length],
        minimized: false,
        sortBy: 'default',
      });
      await saveProject(project);
      onProjectMutated?.();
    });

    addColWrap.append(addColBtn, addColForm);
    boardEl.appendChild(addColWrap);
    refreshIcons(boardEl);
  }

  function handleKeyDown(e) {
    const project = getActiveProject?.();
    if (!project || !boardEl || boardEl.classList.contains('hidden')) return;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (e.key === 'Escape' && kbdSelectedTaskId) {
      kbdSelectedTaskId = null;
      render();
      return;
    }

    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter'].includes(e.key)) {
      return;
    }

    const visibleCols = project.columns.filter((c) => !c.minimized);
    if (visibleCols.length === 0) return;

    if (e.key === 'Enter' && kbdSelectedTaskId) {
      e.preventDefault();
      onOpenTask?.(project.id, kbdSelectedTaskId);
      return;
    }

    e.preventDefault();
    let curColIdx = 0;
    let curTaskIdx = -1;

    if (kbdSelectedTaskId) {
      for (let ci = 0; ci < visibleCols.length; ci += 1) {
        const list = getColumnTasksSorted(project, visibleCols[ci]);
        const ti = list.findIndex((t) => t.id === kbdSelectedTaskId);
        if (ti >= 0) {
          curColIdx = ci;
          curTaskIdx = ti;
          break;
        }
      }
    }

    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const list = getColumnTasksSorted(project, visibleCols[curColIdx]);
      if (list.length === 0) return;
      const nextIdx =
        curTaskIdx < 0
          ? 0
          : e.key === 'ArrowDown'
            ? (curTaskIdx + 1) % list.length
            : (curTaskIdx - 1 + list.length) % list.length;
      kbdSelectedTaskId = list[nextIdx].id;
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      const step = e.key === 'ArrowRight' ? 1 : -1;
      for (let offset = 1; offset <= visibleCols.length; offset += 1) {
        const nextColIdx = (curColIdx + step * offset + visibleCols.length) % visibleCols.length;
        const list = getColumnTasksSorted(project, visibleCols[nextColIdx]);
        if (list.length > 0) {
          const clamped = Math.min(Math.max(curTaskIdx, 0), list.length - 1);
          kbdSelectedTaskId = list[clamped].id;
          break;
        }
      }
    }

    render();
    boardEl.querySelector('.tf-task-card.is-kbd-selected')?.scrollIntoView({ block: 'nearest' });
  }

  return {
    render,
    handleKeyDown,
    closeSortPopovers,
  };
}
