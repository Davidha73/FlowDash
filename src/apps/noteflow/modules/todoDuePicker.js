/**
 * Clickable due-date popover and overdue-state helper for NoteFlow .nf-todo-meta badges.
 */
export function isDueDateOverdue(dueStr) {
  if (!dueStr || !/^\d{4}-\d{2}-\d{2}$/.test(dueStr)) return false;
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  return dueStr < today;
}

export function syncTodoOverdueStates(editorEl) {
  if (!editorEl) return;
  editorEl.querySelectorAll('.nf-todo-item').forEach((row) => {
    const due = row.getAttribute('data-due') || '';
    const checked = row.getAttribute('data-checked') === 'true';
    row.classList.toggle('is-overdue', !checked && isDueDateOverdue(due));
  });
}

export function initTodoDuePicker({ editorEl, onMutate } = {}) {
  if (!editorEl) return { close: () => {} };

  let activeRow = null;
  let activeBadge = null;

  const popover = document.createElement('div');
  popover.className = 'nf-popover nf-todo-due-popover hidden';

  const label = document.createElement('label');
  label.className = 'nf-popover-label';
  label.textContent = 'To-Do due date';

  const dateInput = document.createElement('input');
  dateInput.type = 'date';
  dateInput.className = 'nf-todo-due-input';

  const actions = document.createElement('div');
  actions.className = 'nf-popover-actions';

  const clearBtn = document.createElement('button');
  clearBtn.type = 'button';
  clearBtn.className = 'btn-ghost';
  clearBtn.textContent = 'Clear';

  const saveBtn = document.createElement('button');
  saveBtn.type = 'button';
  saveBtn.className = 'btn-primary-sm';
  saveBtn.textContent = 'Set';

  actions.append(clearBtn, saveBtn);
  popover.append(label, dateInput, actions);
  (editorEl.closest('.app-notes') || document.body).appendChild(popover);

  function close() {
    popover.classList.add('hidden');
    activeRow = null;
    activeBadge = null;
  }

  function applyDue(due) {
    if (!activeRow || !activeBadge) return;
    const clean = (due || '').trim();
    if (clean) {
      activeRow.setAttribute('data-due', clean);
      activeBadge.textContent = `To-Do · ${clean}`;
    } else {
      activeRow.removeAttribute('data-due');
      activeBadge.textContent = 'To-Do';
    }
    syncTodoOverdueStates(editorEl);
    onMutate?.();
    close();
  }

  clearBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    applyDue('');
  });

  saveBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    applyDue(dateInput.value);
  });

  dateInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      applyDue(dateInput.value);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      close();
    }
  });

  editorEl.addEventListener('click', (e) => {
    const badge = e.target.closest('.nf-todo-meta');
    if (!badge || !editorEl.contains(badge)) return;
    const row = badge.closest('.nf-todo-item');
    if (!row) return;
    e.preventDefault();
    e.stopPropagation();

    activeRow = row;
    activeBadge = badge;
    const currentDue = row.getAttribute('data-due') || '';
    dateInput.value = /^\d{4}-\d{2}-\d{2}$/.test(currentDue) ? currentDue : '';

    popover.classList.remove('hidden');
    const rect = badge.getBoundingClientRect();
    const popRect = popover.getBoundingClientRect();
    const bounds = (editorEl.closest('.nf-note-sheet') || editorEl).getBoundingClientRect();
    const pad = 12;
    const minLeft = bounds.left + pad;
    const maxLeft = Math.max(minLeft, bounds.right - popRect.width - pad);
    const left = Math.max(minLeft, Math.min(rect.right - popRect.width, maxLeft));

    let top = rect.bottom + 6;
    if (top + popRect.height + pad > bounds.bottom) {
      top = Math.max(bounds.top + pad, rect.top - popRect.height - 6);
    }
    popover.style.setProperty('--nf-due-left', `${Math.round(left)}px`);
    popover.style.setProperty('--nf-due-top', `${Math.round(top)}px`);
    dateInput.focus();
  });

  document.addEventListener('click', (e) => {
    if (!popover.classList.contains('hidden') && !popover.contains(e.target) && !e.target.closest('.nf-todo-meta')) {
      close();
    }
  });

  return { close };
}
