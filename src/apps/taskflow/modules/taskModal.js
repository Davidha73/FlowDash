import { open } from '@tauri-apps/plugin-dialog';
import { createIconPlaceholder, refreshIcons } from '../../../shared/icons.js';
import { showFlowToast } from '../../../shared/flowLink.js';
import { applyMarkdownFormat, renderTaskMarkdown } from './markdownRender.js';
import { getLinkAppLabel, openSuiteLink } from './suiteLinksPicker.js';
import {
  attachTaskFileFromBytes,
  attachTaskFileFromPath,
  deleteTaskAttachment,
  formatBytes,
  maybeSpawnRecurringTask,
  openTaskAttachment,
  parseChecklist,
  saveProject,
  toggleChecklistItem,
} from './tasksStore.js';

export function initTaskModal({
  getProjectById,
  onOpenSuiteLinkPicker,
  onConfirmDeleteTask,
  onProjectMutated,
}) {
  const backdrop = document.getElementById('tf-task-modal-backdrop');
  const dialog = document.getElementById('tf-task-modal');
  const titleInput = document.getElementById('tf-task-title-input');
  const colSelect = document.getElementById('tf-task-col-select');
  const prioSelect = document.getElementById('tf-task-priority-select');
  const dueInput = document.getElementById('tf-task-due-input');
  const clearDueBtn = document.getElementById('tf-btn-clear-due');
  const recurrenceSelect = document.getElementById('tf-task-recurrence-select');
  const fullscreenBtn = document.getElementById('tf-btn-task-fullscreen');
  const deleteBtn = document.getElementById('tf-btn-task-delete');
  const closeBtn = document.getElementById('tf-btn-task-close');

  const modeWriteBtn = document.getElementById('tf-btn-desc-write');
  const modePreviewBtn = document.getElementById('tf-btn-desc-preview');
  const toolbarEl = document.getElementById('tf-md-toolbar');
  const descTextarea = document.getElementById('tf-task-desc-input');
  const descPreview = document.getElementById('tf-task-desc-preview');
  const checklistBar = document.getElementById('tf-task-checklist-bar');
  const checklistProgress = document.getElementById('tf-task-checklist-progress');
  const checklistLabel = document.getElementById('tf-task-checklist-label');

  const tagsListEl = document.getElementById('tf-task-tags-list');
  const newTagInput = document.getElementById('tf-task-new-tag-input');
  const addTagBtn = document.getElementById('tf-btn-task-add-tag');

  const attachDropzone = document.getElementById('tf-task-attach-dropzone');
  const attachBrowseBtn = document.getElementById('tf-btn-task-attach-file');
  const attachListEl = document.getElementById('tf-task-attachments-list');

  const addLinkBtn = document.getElementById('tf-btn-task-add-link');
  const linksListEl = document.getElementById('tf-task-links-list');
  const saveStatusEl = document.getElementById('tf-task-save-status');
  const doneBtn = document.getElementById('tf-btn-task-done');

  let activeProjectId = null;
  let activeTaskId = null;
  let descMode = 'write';
  let saveTimer = null;

  function getActiveRefs() {
    if (!activeProjectId || !activeTaskId) return { project: null, task: null };
    const project = getProjectById?.(activeProjectId) || null;
    const task = project?.tasks?.find((t) => t.id === activeTaskId) || null;
    return { project, task };
  }

  async function persistNow() {
    if (saveTimer) {
      window.clearTimeout(saveTimer);
      saveTimer = null;
    }
    const { project, task } = getActiveRefs();
    if (!project || !task) return;
    task.updatedAt = new Date().toISOString();
    await saveProject(project);
    if (saveStatusEl) saveStatusEl.textContent = 'All changes saved';
    onProjectMutated?.();
  }

  function scheduleSave() {
    if (saveStatusEl) saveStatusEl.textContent = 'Saving…';
    if (saveTimer) window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => {
      saveTimer = null;
      persistNow();
    }, 350);
  }

  function renderChecklistHeader(description) {
    const stats = parseChecklist(description);
    if (!checklistBar || !checklistProgress || !checklistLabel) return;
    if (stats.total === 0) {
      checklistBar.classList.add('hidden');
      return;
    }
    checklistBar.classList.remove('hidden');
    checklistProgress.max = stats.total;
    checklistProgress.value = stats.done;
    checklistLabel.textContent = `${stats.done} of ${stats.total} checklist items completed`;
  }

  function renderPreview() {
    const { task } = getActiveRefs();
    if (!descPreview || !task) return;
    descPreview.innerHTML = renderTaskMarkdown(task.description);
    descPreview.querySelectorAll('.tf-md-checkbox').forEach((box) => {
      box.addEventListener('change', async () => {
        const lineIdx = Number(box.dataset.checklistLine);
        if (Number.isNaN(lineIdx)) return;
        task.description = toggleChecklistItem(task.description, lineIdx);
        if (descTextarea) descTextarea.value = task.description;
        renderChecklistHeader(task.description);
        renderPreview();
        await persistNow();
      });
    });
  }

  function setDescMode(nextMode) {
    descMode = nextMode === 'preview' ? 'preview' : 'write';
    modeWriteBtn?.classList.toggle('is-active', descMode === 'write');
    modePreviewBtn?.classList.toggle('is-active', descMode === 'preview');
    toolbarEl?.classList.toggle('hidden', descMode === 'preview');
    descTextarea?.classList.toggle('hidden', descMode === 'preview');
    descPreview?.classList.toggle('hidden', descMode === 'write');
    if (descMode === 'preview') {
      renderPreview();
    }
  }

  function renderTags() {
    const { project, task } = getActiveRefs();
    if (!tagsListEl || !project || !task) return;
    tagsListEl.innerHTML = '';

    const allTags = [...new Set([...(project.tags || []), ...(task.tags || [])])];
    if (allTags.length === 0) {
      const hint = document.createElement('span');
      hint.className = 'tf-muted-hint';
      hint.textContent = 'No project tags yet.';
      tagsListEl.appendChild(hint);
      return;
    }

    allTags.forEach((tag) => {
      const active = (task.tags || []).includes(tag);
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'tf-tag-toggle';
      if (active) chip.classList.add('is-active');
      chip.textContent = tag;
      chip.addEventListener('click', async () => {
        if (!Array.isArray(task.tags)) task.tags = [];
        if (task.tags.includes(tag)) {
          task.tags = task.tags.filter((t) => t !== tag);
        } else {
          task.tags.push(tag);
        }
        renderTags();
        await persistNow();
      });
      tagsListEl.appendChild(chip);
    });
  }

  function renderAttachments() {
    const { task } = getActiveRefs();
    if (!attachListEl || !task) return;
    attachListEl.innerHTML = '';

    const list = task.attachments || [];
    if (list.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'tf-muted-hint';
      empty.textContent = 'No local attachments.';
      attachListEl.appendChild(empty);
      return;
    }

    list.forEach((att) => {
      const row = document.createElement('div');
      row.className = 'tf-attachment-row';

      const openBtn = document.createElement('button');
      openBtn.type = 'button';
      openBtn.className = 'tf-attachment-open';
      openBtn.appendChild(createIconPlaceholder('file-text'));

      const nameEl = document.createElement('span');
      nameEl.className = 'tf-attachment-name';
      nameEl.textContent = att.name || att.filename;

      const sizeEl = document.createElement('span');
      sizeEl.className = 'tf-attachment-size';
      sizeEl.textContent = formatBytes(att.size);

      openBtn.append(nameEl, sizeEl);
      openBtn.addEventListener('click', async () => {
        try {
          await openTaskAttachment(att.filename);
        } catch (err) {
          showFlowToast(err?.message || 'Could not open attachment');
        }
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'tf-mini-icon-btn is-danger';
      delBtn.title = 'Remove attachment';
      delBtn.setAttribute('aria-label', 'Remove attachment');
      delBtn.appendChild(createIconPlaceholder('trash-2'));
      delBtn.addEventListener('click', async () => {
        try {
          await deleteTaskAttachment(att.filename);
        } catch {
          // Ignore missing file on disk
        }
        task.attachments = (task.attachments || []).filter((a) => a.id !== att.id);
        renderAttachments();
        await persistNow();
      });

      row.append(openBtn, delBtn);
      attachListEl.appendChild(row);
    });
    refreshIcons(attachListEl);
  }

  function renderLinks() {
    const { task } = getActiveRefs();
    if (!linksListEl || !task) return;
    linksListEl.innerHTML = '';

    const links = task.linkedItems || [];
    if (links.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'tf-muted-hint';
      empty.textContent = 'No linked NoteFlow notes or WordFlow/BoardFlow documents.';
      linksListEl.appendChild(empty);
      return;
    }

    links.forEach((link) => {
      const row = document.createElement('div');
      row.className = 'tf-suite-link-row';

      const openBtn = document.createElement('button');
      openBtn.type = 'button';
      openBtn.className = 'tf-suite-link-open';
      const badge = document.createElement('span');
      badge.className = `tf-suite-app-pill is-${link.app}`;
      badge.textContent = getLinkAppLabel(link.app);
      const label = document.createElement('span');
      label.className = 'tf-suite-link-label';
      label.textContent = link.label;
      openBtn.append(badge, label, createIconPlaceholder('external-link'));
      openBtn.addEventListener('click', () => openSuiteLink(link));

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'tf-mini-icon-btn is-danger';
      removeBtn.title = 'Remove link';
      removeBtn.setAttribute('aria-label', 'Remove link');
      removeBtn.appendChild(createIconPlaceholder('x'));
      removeBtn.addEventListener('click', async () => {
        task.linkedItems = (task.linkedItems || []).filter((l) => l.id !== link.id);
        renderLinks();
        await persistNow();
      });

      row.append(openBtn, removeBtn);
      linksListEl.appendChild(row);
    });
    refreshIcons(linksListEl);
  }

  function openTask(projectId, taskId) {
    activeProjectId = projectId;
    activeTaskId = taskId;
    const { project, task } = getActiveRefs();
    if (!project || !task) return;

    if (titleInput) titleInput.value = task.title || '';
    if (colSelect) {
      colSelect.innerHTML = '';
      project.columns.forEach((col) => {
        const opt = document.createElement('option');
        opt.value = col.id;
        opt.textContent = col.title;
        colSelect.appendChild(opt);
      });
      colSelect.value = task.columnId;
    }
    if (prioSelect) prioSelect.value = task.priority || '';
    if (dueInput) dueInput.value = task.dueDate || '';
    if (recurrenceSelect) recurrenceSelect.value = task.recurrence || '';
    if (descTextarea) descTextarea.value = task.description || '';
    if (saveStatusEl) saveStatusEl.textContent = 'All changes saved';

    renderChecklistHeader(task.description);
    renderTags();
    renderAttachments();
    renderLinks();
    setDescMode(task.description?.trim() ? 'preview' : 'write');

    backdrop?.classList.remove('hidden');
    refreshIcons(backdrop);
  }

  async function close() {
    if (!backdrop || backdrop.classList.contains('hidden')) return;
    if (saveTimer) {
      await persistNow();
    }
    backdrop.classList.add('hidden');
    dialog?.classList.remove('is-fullscreen');
    activeProjectId = null;
    activeTaskId = null;
  }

  titleInput?.addEventListener('input', () => {
    const { task } = getActiveRefs();
    if (!task) return;
    task.title = titleInput.value.trim() || 'Untitled Task';
    scheduleSave();
  });

  colSelect?.addEventListener('change', async () => {
    const { project, task } = getActiveRefs();
    if (!project || !task) return;
    const prevColId = task.columnId;
    task.columnId = colSelect.value;
    const spawned = maybeSpawnRecurringTask(project, task, prevColId);
    await persistNow();
    if (spawned) {
      showFlowToast(`Next occurrence scheduled for ${spawned.dueDate}`);
    }
  });

  recurrenceSelect?.addEventListener('change', async () => {
    const { task } = getActiveRefs();
    if (!task) return;
    task.recurrence = recurrenceSelect.value || null;
    task.recurrenceSpawned = false;
    await persistNow();
  });

  prioSelect?.addEventListener('change', async () => {
    const { task } = getActiveRefs();
    if (!task) return;
    task.priority = prioSelect.value || null;
    await persistNow();
  });

  dueInput?.addEventListener('change', async () => {
    const { task } = getActiveRefs();
    if (!task) return;
    task.dueDate = dueInput.value || '';
    await persistNow();
  });

  clearDueBtn?.addEventListener('click', async () => {
    const { task } = getActiveRefs();
    if (!task) return;
    task.dueDate = '';
    if (dueInput) dueInput.value = '';
    await persistNow();
  });

  descTextarea?.addEventListener('input', () => {
    const { task } = getActiveRefs();
    if (!task) return;
    task.description = descTextarea.value;
    renderChecklistHeader(task.description);
    scheduleSave();
  });

  descTextarea?.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    const key = e.key.toLowerCase();
    if (key === 'b') {
      e.preventDefault();
      applyMarkdownFormat(descTextarea, 'bold');
    } else if (key === 'i') {
      e.preventDefault();
      applyMarkdownFormat(descTextarea, 'italic');
    }
  });

  toolbarEl?.querySelectorAll('[data-md-fmt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      applyMarkdownFormat(descTextarea, btn.dataset.mdFmt);
    });
  });

  modeWriteBtn?.addEventListener('click', () => setDescMode('write'));
  modePreviewBtn?.addEventListener('click', () => setDescMode('preview'));

  async function addNewProjectTag() {
    const { project, task } = getActiveRefs();
    const raw = String(newTagInput?.value || '').trim();
    if (!project || !task || !raw) return;
    if (!Array.isArray(project.tags)) project.tags = [];
    if (!project.tags.includes(raw)) project.tags.push(raw);
    if (!Array.isArray(task.tags)) task.tags = [];
    if (!task.tags.includes(raw)) task.tags.push(raw);
    if (newTagInput) newTagInput.value = '';
    renderTags();
    await persistNow();
  }

  addTagBtn?.addEventListener('click', addNewProjectTag);
  newTagInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addNewProjectTag();
    }
  });

  attachBrowseBtn?.addEventListener('click', async () => {
    const { project, task } = getActiveRefs();
    if (!project || !task) return;
    try {
      const selected = await open({ multiple: true, title: 'Attach Files to Task' });
      if (!selected) return;
      const paths = Array.isArray(selected) ? selected : [selected];
      for (const item of paths) {
        const filePath = typeof item === 'string' ? item : item?.path;
        if (!filePath) continue;
        const name = filePath.split(/[\\/]/).pop() || 'attachment';
        const att = await attachTaskFileFromPath(project.id, task.id, filePath, name);
        if (!Array.isArray(task.attachments)) task.attachments = [];
        task.attachments.push(att);
      }
      renderAttachments();
      await persistNow();
    } catch {
      showFlowToast('Could not attach file');
    }
  });

  attachDropzone?.addEventListener('dragover', (e) => {
    e.preventDefault();
    attachDropzone.classList.add('is-dragover');
  });

  attachDropzone?.addEventListener('dragleave', () => {
    attachDropzone.classList.remove('is-dragover');
  });

  attachDropzone?.addEventListener('drop', async (e) => {
    e.preventDefault();
    attachDropzone.classList.remove('is-dragover');
    const { project, task } = getActiveRefs();
    const files = Array.from(e.dataTransfer?.files || []);
    if (!project || !task || files.length === 0) return;
    try {
      for (const file of files) {
        const att = await attachTaskFileFromBytes(project.id, task.id, file);
        if (!Array.isArray(task.attachments)) task.attachments = [];
        task.attachments.push(att);
      }
      renderAttachments();
      await persistNow();
    } catch {
      showFlowToast('Could not save dropped attachment');
    }
  });

  addLinkBtn?.addEventListener('click', () => {
    const { task } = getActiveRefs();
    if (!task) return;
    onOpenSuiteLinkPicker?.(async (link) => {
      if (!Array.isArray(task.linkedItems)) task.linkedItems = [];
      if (!task.linkedItems.some((l) => l.target === link.target)) {
        task.linkedItems.push(link);
        renderLinks();
        await persistNow();
      }
    });
  });

  fullscreenBtn?.addEventListener('click', () => {
    dialog?.classList.toggle('is-fullscreen');
  });

  deleteBtn?.addEventListener('click', () => {
    const { project, task } = getActiveRefs();
    if (!project || !task) return;
    onConfirmDeleteTask?.(project, task);
  });

  closeBtn?.addEventListener('click', close);
  doneBtn?.addEventListener('click', close);
  backdrop?.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });

  return {
    openTask,
    close,
    getActiveTaskId: () => activeTaskId,
    isOpen: () => Boolean(backdrop && !backdrop.classList.contains('hidden')),
  };
}
