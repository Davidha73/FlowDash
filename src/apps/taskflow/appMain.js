import { getSettings, loadSettings, saveSettings } from '../../shared/settingsStore.js';
import { applyGlobalTheme, onSharedSettingsChange } from '../../shared/settingsSync.js';
import { createIconPlaceholder, refreshIcons } from '../../shared/icons.js';
import {
  closeFlowApp,
  returnToFlowSuite,
  showFlowToast,
  startFlowHandoffListener,
} from '../../shared/flowLink.js';
import {
  createProject,
  deleteProject,
  deleteTaskAttachment,
  generateId,
  getProjectById,
  getProjectProgress,
  getProjects,
  loadAllProjects,
  saveProject,
} from './modules/tasksStore.js';
import { initSuiteLinksPicker, openSuiteLink } from './modules/suiteLinksPicker.js';
import { initDashboardView } from './modules/dashboardView.js';
import { initKanbanView } from './modules/kanbanView.js';
import { initCalendarView } from './modules/calendarView.js';
import { initTaskModal } from './modules/taskModal.js';
import { initSettingsDrawer } from './modules/settingsDrawer.js';

export async function initApp() {
  const shell = document.getElementById('tf-app-shell');
  const sidebar = document.getElementById('tf-sidebar');
  const toggleSidebarBtn = document.getElementById('tf-btn-toggle-sidebar');
  const switchDashBtn = document.getElementById('tf-btn-switch-flowsuite');
  const settingsBtn = document.getElementById('tf-btn-settings');
  const closeAppBtn = document.getElementById('tf-btn-close-app');

  const backDashBtn = document.getElementById('tf-btn-back-dashboard');
  const newProjBtn = document.getElementById('tf-btn-new-project');
  const emptyNewProjBtn = document.getElementById('tf-btn-empty-new-project');

  const navDashBtn = document.getElementById('tf-btn-nav-dashboard');
  const totalCountEl = document.getElementById('tf-sidebar-total-count');
  const sidebarProjViews = document.getElementById('tf-sidebar-project-views');
  const sidebarProjName = document.getElementById('tf-sidebar-active-proj-name');
  const subpageBoardBtn = document.getElementById('tf-btn-subpage-board');
  const subpageCalendarBtn = document.getElementById('tf-btn-subpage-calendar');
  const sidebarOpenList = document.getElementById('tf-sidebar-open-projects');
  const sidebarCompletedHeading = document.getElementById('tf-sidebar-completed-heading');
  const sidebarCompletedList = document.getElementById('tf-sidebar-completed-projects');
  const sidebarProjLinks = document.getElementById('tf-sidebar-project-links');
  const addProjectLinkBtn = document.getElementById('tf-btn-project-add-link');

  const dashboardSection = document.getElementById('tf-dashboard-view');
  const workspaceSection = document.getElementById('tf-workspace-view');
  const workspaceTitle = document.getElementById('tf-workspace-project-title');
  const workspaceStats = document.getElementById('tf-workspace-project-stats');
  const tabBoardBtn = document.getElementById('tf-tab-board');
  const tabCalendarBtn = document.getElementById('tf-tab-calendar');
  const filterQueryInput = document.getElementById('tf-filter-query');
  const filterPriorityBtn = document.getElementById('tf-filter-priority-btn');
  const filterPriorityLabel = document.getElementById('tf-filter-priority-label');
  const filterPriorityMenu = document.getElementById('tf-filter-priority-menu');
  const filterTagBtn = document.getElementById('tf-filter-tag-btn');
  const filterTagLabel = document.getElementById('tf-filter-tag-label');
  const filterTagMenu = document.getElementById('tf-filter-tag-menu');
  const filterDueBtn = document.getElementById('tf-filter-due-btn');
  const filterDueLabel = document.getElementById('tf-filter-due-label');
  const filterDueMenu = document.getElementById('tf-filter-due-menu');
  const clearFiltersBtn = document.getElementById('tf-btn-clear-filters');
  const kanbanBoardEl = document.getElementById('tf-kanban-board');
  const calendarViewEl = document.getElementById('tf-calendar-view');

  const confirmBackdrop = document.getElementById('tf-confirm-backdrop');
  const confirmTitle = document.getElementById('tf-confirm-title');
  const confirmMessage = document.getElementById('tf-confirm-message');
  const confirmCancelBtn = document.getElementById('tf-btn-confirm-cancel');
  const confirmOkBtn = document.getElementById('tf-btn-confirm-ok');

  const importBackdrop = document.getElementById('tf-import-note-backdrop');
  const importNoteTitleEl = document.getElementById('tf-import-note-title');
  const importProjSelect = document.getElementById('tf-import-project-select');
  const importColSelect = document.getElementById('tf-import-column-select');
  const importSplitLabel = document.getElementById('tf-import-split-label');
  const importSplitTitle = document.getElementById('tf-import-split-title');
  const importCloseBtn = document.getElementById('tf-btn-close-import-note');
  const importCancelBtn = document.getElementById('tf-btn-cancel-import-note');
  const importConfirmBtn = document.getElementById('tf-btn-confirm-import-note');

  let pendingImportPayload = null;

  let activeProjectId = null;
  let activeSubPage = 'board';
  let pendingConfirmAction = null;
  const boardFilters = {
    query: '',
    priority: '',
    tag: '',
    due: 'all',
  };

  const settings = await loadSettings();
  applyGlobalTheme(settings.theme);

  function applyBoardPreferences() {
    const s = getSettings();
    shell?.classList.toggle('is-compact-cards', Boolean(s.taskCompactCards));
    shell?.classList.toggle('is-hide-tags', s.taskShowTags === false);
  }
  applyBoardPreferences();

  const sidebarOpen = settings.sidebarOpen !== false;
  sidebar?.classList.toggle('is-collapsed', !sidebarOpen);
  toggleSidebarBtn?.classList.toggle('is-active', sidebarOpen);

  function closeFilterPopovers() {
    document
      .querySelectorAll('#tf-board-filter-bar .tf-filter-popover')
      .forEach((m) => m.classList.add('hidden'));
    document
      .querySelectorAll('#tf-board-filter-bar .tf-filter-pill-btn')
      .forEach((b) => b.setAttribute('aria-expanded', 'false'));
  }

  function syncFilterButtons() {
    const prioLabels = { urgent: 'Urgent', high: 'High', medium: 'Medium', low: 'Low' };
    if (filterPriorityLabel) {
      filterPriorityLabel.textContent = prioLabels[boardFilters.priority] || 'Priority';
    }
    filterPriorityBtn?.classList.toggle('is-active', Boolean(boardFilters.priority));
    filterPriorityMenu?.querySelectorAll('.tf-filter-option').forEach((opt) => {
      opt.classList.toggle('is-active', (opt.dataset.filterValue || '') === boardFilters.priority);
    });

    if (filterTagLabel) {
      filterTagLabel.textContent = boardFilters.tag ? `#${boardFilters.tag}` : 'Tag';
    }
    filterTagBtn?.classList.toggle('is-active', Boolean(boardFilters.tag));
    filterTagMenu?.querySelectorAll('.tf-filter-option').forEach((opt) => {
      opt.classList.toggle('is-active', (opt.dataset.filterValue || '') === boardFilters.tag);
    });

    const dueLabels = { due: 'Overdue & Today', 'has-date': 'Has Due Date' };
    if (filterDueLabel) {
      filterDueLabel.textContent = dueLabels[boardFilters.due] || 'Due Date';
    }
    filterDueBtn?.classList.toggle('is-active', boardFilters.due !== 'all');
    filterDueMenu?.querySelectorAll('.tf-filter-option').forEach((opt) => {
      opt.classList.toggle('is-active', (opt.dataset.filterValue || 'all') === boardFilters.due);
    });
  }

  function openConfirm({ title, message, onConfirm }) {
    pendingConfirmAction = onConfirm;
    if (confirmTitle) confirmTitle.textContent = title || 'Confirm Delete';
    if (confirmMessage) confirmMessage.textContent = message || 'Are you sure?';
    confirmBackdrop?.classList.remove('hidden');
  }

  function closeConfirm() {
    pendingConfirmAction = null;
    confirmBackdrop?.classList.add('hidden');
  }

  confirmCancelBtn?.addEventListener('click', closeConfirm);
  confirmBackdrop?.addEventListener('click', (e) => {
    if (e.target === confirmBackdrop) closeConfirm();
  });
  confirmOkBtn?.addEventListener('click', async () => {
    const action = pendingConfirmAction;
    closeConfirm();
    if (action) await action();
  });

  const suiteLinksPicker = initSuiteLinksPicker();

  const taskModal = initTaskModal({
    getProjectById,
    onOpenSuiteLinkPicker: (cb) => suiteLinksPicker.openPicker(cb),
    onConfirmDeleteTask: (project, task) => {
      openConfirm({
        title: 'Delete Task?',
        message: `Delete "${task.title}"? Any local attachments on this task will also be removed.`,
        onConfirm: async () => {
          for (const att of task.attachments || []) {
            await deleteTaskAttachment(att.filename).catch(() => {});
          }
          project.tasks = project.tasks.filter((t) => t.id !== task.id);
          await saveProject(project);
          if (taskModal.getActiveTaskId() === task.id) {
            await taskModal.close();
          }
          renderAll();
        },
      });
    },
    onProjectMutated: () => renderAll(),
  });

  const dashboardView = initDashboardView({
    onOpenProject: (projectId) => openProject(projectId),
    onOpenTask: (projectId, taskId) => openProjectAndTask(projectId, taskId),
    onOpenSuiteLink: (link) => openSuiteLink(link),
    onConfirmDeleteProject: (project) => {
      openConfirm({
        title: 'Delete Project?',
        message: `Delete "${project.title}" and all ${project.tasks.length} tasks? This cannot be undone.`,
        onConfirm: async () => {
          await deleteProject(project.id);
          if (activeProjectId === project.id) {
            activeProjectId = null;
          }
          renderAll();
        },
      });
    },
    onProjectsChanged: () => renderAll(),
  });

  const kanbanView = initKanbanView({
    getActiveProject: () => (activeProjectId ? getProjectById(activeProjectId) : null),
    getFilters: () => boardFilters,
    onOpenTask: (projectId, taskId) => taskModal.openTask(projectId, taskId),
    onConfirmDeleteTask: (project, task) => {
      openConfirm({
        title: 'Delete Task?',
        message: `Delete "${task.title}"?`,
        onConfirm: async () => {
          for (const att of task.attachments || []) {
            await deleteTaskAttachment(att.filename).catch(() => {});
          }
          project.tasks = project.tasks.filter((t) => t.id !== task.id);
          await saveProject(project);
          renderAll();
        },
      });
    },
    onConfirmDeleteColumn: (project, col) => {
      const count = project.tasks.filter((t) => t.columnId === col.id).length;
      openConfirm({
        title: 'Delete Column?',
        message:
          count > 0
            ? `Delete "${col.title}" and its ${count} task${count === 1 ? '' : 's'}?`
            : `Delete column "${col.title}"?`,
        onConfirm: async () => {
          project.columns = project.columns.filter((c) => c.id !== col.id);
          project.tasks = project.tasks.filter((t) => t.columnId !== col.id);
          await saveProject(project);
          renderAll();
        },
      });
    },
    onProjectMutated: () => renderAll(),
  });

  const calendarView = initCalendarView({
    getActiveProject: () => (activeProjectId ? getProjectById(activeProjectId) : null),
    getFilters: () => boardFilters,
    onOpenTask: (projectId, taskId) => taskModal.openTask(projectId, taskId),
    onProjectMutated: () => renderAll(),
  });

  const settingsDrawer = initSettingsDrawer({
    getActiveProject: () => (activeProjectId ? getProjectById(activeProjectId) : null),
    onChange: async ({ reloadProjects } = {}) => {
      applyBoardPreferences();
      if (reloadProjects) {
        await loadAllProjects();
        if (activeProjectId && !getProjectById(activeProjectId)) {
          activeProjectId = null;
        }
      }
      renderAll();
    },
  });

  function renderSidebar() {
    const all = getProjects();
    const openProjects = all.filter((p) => !p.completed);
    const completedProjects = all.filter((p) => p.completed);

    if (totalCountEl) totalCountEl.textContent = String(all.length);
    navDashBtn?.classList.toggle('is-active', !activeProjectId);

    const activeProj = activeProjectId ? getProjectById(activeProjectId) : null;
    sidebarProjViews?.classList.toggle('hidden', !activeProj);
    if (activeProj) {
      if (sidebarProjName) sidebarProjName.textContent = activeProj.title;
      subpageBoardBtn?.classList.toggle('is-active', activeSubPage === 'board');
      subpageCalendarBtn?.classList.toggle('is-active', activeSubPage === 'calendar');

      if (sidebarProjLinks) {
        sidebarProjLinks.innerHTML = '';
        const links = activeProj.linkedItems || [];
        if (links.length === 0) {
          const hint = document.createElement('div');
          hint.className = 'tf-sidebar-empty-hint';
          hint.textContent = 'No linked notes or docs';
          sidebarProjLinks.appendChild(hint);
        } else {
          links.forEach((link) => {
            const row = document.createElement('div');
            row.className = 'tf-sidebar-link-row';
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'tf-sidebar-link-btn';
            btn.title = `${link.app}: ${link.label}`;
            btn.appendChild(createIconPlaceholder(link.app === 'noteflow' ? 'sticky-note' : 'file-text'));
            const lbl = document.createElement('span');
            lbl.textContent = link.label;
            btn.appendChild(lbl);
            btn.addEventListener('click', () => openSuiteLink(link));

            const delBtn = document.createElement('button');
            delBtn.type = 'button';
            delBtn.className = 'tf-mini-icon-btn is-danger';
            delBtn.title = 'Unlink';
            delBtn.appendChild(createIconPlaceholder('x'));
            delBtn.addEventListener('click', async () => {
              activeProj.linkedItems = (activeProj.linkedItems || []).filter((l) => l.id !== link.id);
              await saveProject(activeProj);
              renderSidebar();
            });

            row.append(btn, delBtn);
            sidebarProjLinks.appendChild(row);
          });
          refreshIcons(sidebarProjLinks);
        }
      }
    }

    function fillProjectNav(container, list) {
      if (!container) return;
      container.innerHTML = '';
      list.forEach((proj) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'tf-sidebar-item';
        if (proj.id === activeProjectId) btn.classList.add('is-active');

        const left = document.createElement('span');
        left.className = 'tf-sidebar-item-left';
        left.appendChild(createIconPlaceholder('folder-kanban'));
        const name = document.createElement('span');
        name.textContent = proj.title;
        left.appendChild(name);

        const count = document.createElement('span');
        count.className = 'tf-sidebar-count';
        count.textContent = String((proj.tasks || []).length);

        btn.append(left, count);
        btn.addEventListener('click', () => openProject(proj.id));
        container.appendChild(btn);
      });
      refreshIcons(container);
    }

    fillProjectNav(sidebarOpenList, openProjects);
    fillProjectNav(sidebarCompletedList, completedProjects);
    sidebarCompletedHeading?.classList.toggle('hidden', completedProjects.length === 0);
  }

  function renderWorkspace() {
    const activeProj = activeProjectId ? getProjectById(activeProjectId) : null;
    if (!activeProj) {
      activeProjectId = null;
      dashboardSection?.classList.remove('hidden');
      workspaceSection?.classList.add('hidden');
      backDashBtn?.classList.add('hidden');
      dashboardView.render();
      return;
    }

    dashboardSection?.classList.add('hidden');
    workspaceSection?.classList.remove('hidden');
    backDashBtn?.classList.remove('hidden');

    if (workspaceTitle) workspaceTitle.textContent = activeProj.title;
    if (workspaceStats) {
      const prog = getProjectProgress(activeProj);
      workspaceStats.textContent = `${prog.done}/${prog.total} done`;
    }

    if (filterTagMenu) {
      const prevTag = boardFilters.tag;
      filterTagMenu.innerHTML = '';

      const allOpt = document.createElement('button');
      allOpt.type = 'button';
      allOpt.className = 'tf-filter-option';
      allOpt.dataset.filterValue = '';
      allOpt.setAttribute('role', 'menuitem');
      allOpt.textContent = 'All Tags';
      filterTagMenu.appendChild(allOpt);

      (activeProj.tags || []).forEach((tag) => {
        const opt = document.createElement('button');
        opt.type = 'button';
        opt.className = 'tf-filter-option';
        opt.dataset.filterValue = tag;
        opt.setAttribute('role', 'menuitem');
        opt.textContent = `#${tag}`;
        filterTagMenu.appendChild(opt);
      });

      if (!prevTag || !(activeProj.tags || []).includes(prevTag)) {
        boardFilters.tag = '';
      }
    }

    syncFilterButtons();

    const hasFilters = Boolean(
      boardFilters.query || boardFilters.priority || boardFilters.tag || boardFilters.due !== 'all'
    );
    clearFiltersBtn?.classList.toggle('hidden', !hasFilters);

    const isBoard = activeSubPage === 'board';
    tabBoardBtn?.classList.toggle('is-active', isBoard);
    tabBoardBtn?.setAttribute('aria-selected', String(isBoard));
    tabCalendarBtn?.classList.toggle('is-active', !isBoard);
    tabCalendarBtn?.setAttribute('aria-selected', String(!isBoard));

    kanbanBoardEl?.classList.toggle('hidden', !isBoard);
    calendarViewEl?.classList.toggle('hidden', isBoard);

    if (isBoard) {
      kanbanView.render();
    } else {
      calendarView.render();
    }
  }

  function renderAll() {
    renderSidebar();
    renderWorkspace();
  }

  function openProject(projectId) {
    if (!getProjectById(projectId)) return;
    activeProjectId = projectId;
    renderAll();
  }

  function openProjectAndTask(projectId, taskId) {
    const proj = getProjectById(projectId);
    if (!proj) {
      showFlowToast('Project not found');
      return;
    }
    activeProjectId = projectId;
    activeSubPage = 'board';
    renderAll();
    if (proj.tasks.some((t) => t.id === taskId)) {
      taskModal.openTask(projectId, taskId);
    }
  }

  function showDashboard() {
    activeProjectId = null;
    renderAll();
  }

  function setSubPage(subPage) {
    activeSubPage = subPage === 'calendar' ? 'calendar' : 'board';
    renderAll();
  }

  switchDashBtn?.addEventListener('click', () => returnToFlowSuite());
  closeAppBtn?.addEventListener('click', () => closeFlowApp('taskflow'));
  settingsBtn?.addEventListener('click', () => settingsDrawer.openDrawer());

  toggleSidebarBtn?.addEventListener('click', () => {
    const nextOpen = sidebar?.classList.contains('is-collapsed');
    sidebar?.classList.toggle('is-collapsed', !nextOpen);
    toggleSidebarBtn.classList.toggle('is-active', Boolean(nextOpen));
    saveSettings({ sidebarOpen: Boolean(nextOpen) });
  });

  navDashBtn?.addEventListener('click', showDashboard);
  backDashBtn?.addEventListener('click', showDashboard);
  newProjBtn?.addEventListener('click', () => dashboardView.openNewProjectModal());
  emptyNewProjBtn?.addEventListener('click', () => dashboardView.openNewProjectModal());

  subpageBoardBtn?.addEventListener('click', () => setSubPage('board'));
  subpageCalendarBtn?.addEventListener('click', () => setSubPage('calendar'));
  tabBoardBtn?.addEventListener('click', () => setSubPage('board'));
  tabCalendarBtn?.addEventListener('click', () => setSubPage('calendar'));

  function bindFilterDropdown(btn, menu, onSelect) {
    btn?.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = menu?.classList.contains('hidden');
      closeFilterPopovers();
      if (willOpen && menu) {
        menu.classList.remove('hidden');
        btn.setAttribute('aria-expanded', 'true');
      }
    });
    menu?.addEventListener('click', (e) => {
      const opt = e.target.closest('.tf-filter-option');
      if (!opt) return;
      e.stopPropagation();
      onSelect(opt.dataset.filterValue || '');
      closeFilterPopovers();
      renderWorkspace();
    });
  }

  filterQueryInput?.addEventListener('input', () => {
    boardFilters.query = filterQueryInput.value;
    renderWorkspace();
  });
  bindFilterDropdown(filterPriorityBtn, filterPriorityMenu, (val) => {
    boardFilters.priority = val;
  });
  bindFilterDropdown(filterTagBtn, filterTagMenu, (val) => {
    boardFilters.tag = val;
  });
  bindFilterDropdown(filterDueBtn, filterDueMenu, (val) => {
    boardFilters.due = val || 'all';
  });
  clearFiltersBtn?.addEventListener('click', () => {
    boardFilters.query = '';
    boardFilters.priority = '';
    boardFilters.tag = '';
    boardFilters.due = 'all';
    if (filterQueryInput) filterQueryInput.value = '';
    closeFilterPopovers();
    renderWorkspace();
  });

  addProjectLinkBtn?.addEventListener('click', () => {
    const proj = activeProjectId ? getProjectById(activeProjectId) : null;
    if (!proj) return;
    suiteLinksPicker.openPicker(async (link) => {
      if (!Array.isArray(proj.linkedItems)) proj.linkedItems = [];
      if (!proj.linkedItems.some((l) => l.target === link.target)) {
        proj.linkedItems.push(link);
        await saveProject(proj);
        renderAll();
      }
    });
  });

  const onDocumentMouseDown = (e) => {
    if (!e.target.closest('.tf-search-wrap')) {
      dashboardView.hideSearchDropdown();
    }
    if (!e.target.closest('.tf-col-sort-wrap')) {
      kanbanView.closeSortPopovers();
    }
    if (!e.target.closest('.tf-filter-dropdown')) {
      closeFilterPopovers();
    }
  };

  function syncImportColumns() {
    if (!importColSelect || !importProjSelect) return;
    importColSelect.innerHTML = '';
    const projId = importProjSelect.value;
    if (projId === '__new__') {
      ['To Do', 'In Progress', 'Done'].forEach((title, idx) => {
        const opt = document.createElement('option');
        opt.value = String(idx);
        opt.textContent = title;
        importColSelect.appendChild(opt);
      });
      return;
    }
    const proj = getProjectById(projId);
    (proj?.columns || []).forEach((col) => {
      const opt = document.createElement('option');
      opt.value = col.id;
      opt.textContent = col.title;
      importColSelect.appendChild(opt);
    });

    const taskSelect = document.getElementById('tf-import-task-select');
    const appendRadio = importBackdrop?.querySelector('input[name="tf-import-mode"][value="append"]');
    const appendLabel = document.getElementById('tf-import-append-label');
    const tasks = proj?.tasks || [];
    if (taskSelect) {
      taskSelect.innerHTML = '';
      tasks.forEach((t) => {
        const opt = document.createElement('option');
        opt.value = t.id;
        opt.textContent = t.title || 'Untitled Task';
        taskSelect.appendChild(opt);
      });
    }
    const canAppend = projId !== '__new__' && tasks.length > 0;
    if (appendRadio) {
      appendRadio.disabled = !canAppend;
      if (!canAppend && appendRadio.checked) {
        const singleRadio = importBackdrop?.querySelector('input[name="tf-import-mode"][value="single"]');
        if (singleRadio) singleRadio.checked = true;
      }
    }
    appendLabel?.classList.toggle('is-disabled', !canAppend);
    syncImportTaskVisibility();
  }

  function syncImportTaskVisibility() {
    const mode =
      importBackdrop?.querySelector('input[name="tf-import-mode"]:checked')?.value || 'single';
    const taskWrap = document.getElementById('tf-import-existing-task-wrap');
    taskWrap?.classList.toggle('hidden', mode !== 'append');
    if (importConfirmBtn) {
      importConfirmBtn.textContent = mode === 'append' ? 'Add to Task' : 'Create Task(s)';
    }
  }

  function openImportNoteModal(payload) {
    pendingImportPayload = payload;
    if (importNoteTitleEl) {
      importNoteTitleEl.textContent = `Note: ${payload.title || 'Untitled Note'}`;
    }
    const openProjects = getProjects().filter((p) => !p.completed);
    if (importProjSelect) {
      importProjSelect.innerHTML = '';
      openProjects.forEach((p) => {
        const opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = p.title;
        importProjSelect.appendChild(opt);
      });
      const newOpt = document.createElement('option');
      newOpt.value = '__new__';
      newOpt.textContent = `+ Create new project "${payload.title || 'Imported Note'}"`;
      importProjSelect.appendChild(newOpt);

      if (activeProjectId && openProjects.some((p) => p.id === activeProjectId)) {
        importProjSelect.value = activeProjectId;
      } else if (openProjects.length > 0) {
        importProjSelect.value = openProjects[0].id;
      } else {
        importProjSelect.value = '__new__';
      }
    }
    syncImportColumns();

    const itemCount = Array.isArray(payload.items) ? payload.items.length : 0;
    const singleRadio = importBackdrop?.querySelector('input[name="tf-import-mode"][value="single"]');
    const splitRadio = importBackdrop?.querySelector('input[name="tf-import-mode"][value="split"]');
    if (singleRadio) singleRadio.checked = true;
    if (splitRadio) splitRadio.disabled = itemCount === 0;
    importSplitLabel?.classList.toggle('is-disabled', itemCount === 0);
    if (importSplitTitle) {
      importSplitTitle.textContent =
        itemCount > 0
          ? `Split into ${itemCount} separate task${itemCount === 1 ? '' : 's'}`
          : 'Split list items (no list items detected)';
    }

    importBackdrop?.classList.remove('hidden');
    refreshIcons(importBackdrop);
  }

  function closeImportNoteModal() {
    pendingImportPayload = null;
    importBackdrop?.classList.add('hidden');
  }

  importProjSelect?.addEventListener('change', syncImportColumns);
  importBackdrop?.querySelectorAll('input[name="tf-import-mode"]').forEach((r) => {
    r.addEventListener('change', syncImportTaskVisibility);
  });
  importCloseBtn?.addEventListener('click', closeImportNoteModal);
  importCancelBtn?.addEventListener('click', closeImportNoteModal);
  importBackdrop?.addEventListener('click', (e) => {
    if (e.target === importBackdrop) closeImportNoteModal();
  });

  importConfirmBtn?.addEventListener('click', async () => {
    const payload = pendingImportPayload;
    if (!payload) return;
    let targetProj =
      importProjSelect?.value === '__new__'
        ? await createProject({ title: payload.title || 'Imported Note', templateKey: 'default' })
        : getProjectById(importProjSelect?.value);
    if (!targetProj) return;

    let targetColId = targetProj.columns[0]?.id;
    if (importProjSelect?.value === '__new__') {
      const idx = Number(importColSelect?.value || 0);
      targetColId = targetProj.columns[idx]?.id || targetColId;
    } else if (importColSelect?.value) {
      targetColId = importColSelect.value;
    }

    const mode =
      importBackdrop?.querySelector('input[name="tf-import-mode"]:checked')?.value || 'single';
    const tags = Array.isArray(payload.tags) ? payload.tags.filter(Boolean) : [];
    tags.forEach((tag) => {
      if (!targetProj.tags.includes(tag)) targetProj.tags.push(tag);
    });

    const noteLink = payload.noteId
      ? [
          {
            id: generateId('link'),
            app: 'noteflow',
            label: payload.title || 'Untitled Note',
            target: `noteflow://${payload.noteId}`,
            addedAt: new Date().toISOString(),
          },
        ]
      : [];

    const now = new Date().toISOString();
    let createdTaskId = null;

    if (mode === 'append') {
      const taskSelect = document.getElementById('tf-import-task-select');
      const targetTask = targetProj.tasks.find((t) => t.id === taskSelect?.value);
      if (!targetTask) return;
      const addition = (payload.markdown || payload.text || payload.title || '').trim();
      if (addition) {
        targetTask.description = targetTask.description
          ? `${targetTask.description}\n\n${addition}`
          : addition;
      }
      targetTask.updatedAt = now;
      await saveProject(targetProj);
      closeImportNoteModal();
      openProjectAndTask(targetProj.id, targetTask.id);
      return;
    }

    if (mode === 'split' && Array.isArray(payload.items) && payload.items.length > 0) {
      payload.items.forEach((item) => {
        const taskId = generateId('task');
        if (!createdTaskId) createdTaskId = taskId;
        targetProj.tasks.push({
          id: taskId,
          title: item.text,
          columnId: targetColId,
          createdAt: now,
          updatedAt: now,
          description: '',
          priority: null,
          recurrence: null,
          recurrenceSpawned: false,
          tags: [...tags],
          dueDate: item.dueDate || '',
          attachments: [],
          linkedItems: noteLink.map((l) => ({ ...l, id: generateId('link') })),
        });
      });
      await saveProject(targetProj);
      closeImportNoteModal();
      openProject(targetProj.id);
      showFlowToast(`Created ${payload.items.length} tasks from NoteFlow`);
    } else {
      const taskId = generateId('task');
      createdTaskId = taskId;
      targetProj.tasks.push({
        id: taskId,
        title: payload.title || 'Untitled Note',
        columnId: targetColId,
        createdAt: now,
        updatedAt: now,
        description: payload.markdown || '',
        priority: null,
        recurrence: null,
        recurrenceSpawned: false,
        tags: [...tags],
        dueDate: '',
        attachments: [],
        linkedItems: noteLink,
      });
      await saveProject(targetProj);
      closeImportNoteModal();
      openProjectAndTask(targetProj.id, createdTaskId);
      showFlowToast('Created task from NoteFlow note');
    }
  });

  const onDocumentKeyDown = (e) => {
    if (e.key === 'Escape') {
      if (importBackdrop && !importBackdrop.classList.contains('hidden')) {
        closeImportNoteModal();
        return;
      }
      if (confirmBackdrop && !confirmBackdrop.classList.contains('hidden')) {
        closeConfirm();
        return;
      }
      if (suiteLinksPicker.isOpen()) {
        suiteLinksPicker.closePicker();
        return;
      }
      if (settingsDrawer.isOpen()) {
        settingsDrawer.closeDrawer();
        return;
      }
      if (calendarView.isQuickCreateOpen()) {
        calendarView.closeQuickCreate();
        return;
      }
      if (dashboardView.isModalOpen()) {
        dashboardView.closeNewProjectModal();
        dashboardView.closeRenameModal();
        return;
      }
      if (taskModal.isOpen()) {
        taskModal.close();
        return;
      }
    }
    kanbanView.handleKeyDown(e);
  };

  document.addEventListener('mousedown', onDocumentMouseDown);
  document.addEventListener('keydown', onDocumentKeyDown);

  const unsubscribeSettings = onSharedSettingsChange((patch) => {
    if (patch?.theme) applyGlobalTheme(patch.theme);
  });

  await loadAllProjects();
  renderAll();
  refreshIcons(shell);

  const stopHandoff = startFlowHandoffListener('taskflow', async (payload) => {
    if (!payload) return;
    if (payload.kind === 'new-project') {
      showDashboard();
      dashboardView.openNewProjectModal();
      return;
    }
    if (payload.kind === 'open-project' && payload.projectId) {
      await loadAllProjects();
      openProject(payload.projectId);
      return;
    }
    if (payload.kind === 'open-task' && payload.projectId && payload.taskId) {
      await loadAllProjects();
      openProjectAndTask(payload.projectId, payload.taskId);
      return;
    }
    if (payload.kind === 'from-noteflow') {
      await loadAllProjects();
      openImportNoteModal(payload);
    }
  });

  return {
    onActivate: async () => {
      await loadAllProjects();
      renderAll();
    },
    cleanup: () => {
      document.removeEventListener('mousedown', onDocumentMouseDown);
      document.removeEventListener('keydown', onDocumentKeyDown);
      unsubscribeSettings();
      stopHandoff();
    },
  };
}
