import { createIconPlaceholder, refreshIcons } from '../../../shared/icons.js';
import {
  PROJECT_TEMPLATES,
  createProject,
  getDueStatus,
  getProjectProgress,
  getProjects,
  saveProject,
  toggleProjectCompleted,
} from './tasksStore.js';

export function initDashboardView({
  onOpenProject,
  onOpenTask,
  onOpenSuiteLink,
  onConfirmDeleteProject,
  onProjectsChanged,
}) {
  const openGrid = document.getElementById('tf-open-projects-grid');
  const completedSection = document.getElementById('tf-completed-projects-section');
  const completedGrid = document.getElementById('tf-completed-projects-grid');
  const openEmpty = document.getElementById('tf-open-projects-empty');
  const openCountLabel = document.getElementById('tf-open-projects-count');
  const completedCountLabel = document.getElementById('tf-completed-projects-count');

  const searchInput = document.getElementById('tf-global-search-input');
  const searchResults = document.getElementById('tf-global-search-results');

  const newProjBackdrop = document.getElementById('tf-new-project-backdrop');
  const newProjTitleInput = document.getElementById('tf-new-project-title');
  const newProjTemplatesWrap = document.getElementById('tf-new-project-templates');
  const newProjCancelBtn = document.getElementById('tf-btn-cancel-new-project');
  const newProjCloseBtn = document.getElementById('tf-btn-close-new-project');
  const newProjCreateBtn = document.getElementById('tf-btn-confirm-new-project');

  const renameBackdrop = document.getElementById('tf-rename-project-backdrop');
  const renameInput = document.getElementById('tf-rename-project-input');
  const renameCancelBtn = document.getElementById('tf-btn-cancel-rename-project');
  const renameCloseBtn = document.getElementById('tf-btn-close-rename-project');
  const renameConfirmBtn = document.getElementById('tf-btn-confirm-rename-project');

  let selectedTemplateKey = 'default';
  let renamingProjectId = null;

  function renderTemplateCards() {
    if (!newProjTemplatesWrap) return;
    newProjTemplatesWrap.innerHTML = '';
    Object.entries(PROJECT_TEMPLATES).forEach(([key, tpl]) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'tf-template-option';
      if (key === selectedTemplateKey) card.classList.add('is-selected');

      const title = document.createElement('span');
      title.className = 'tf-template-option-title';
      title.textContent = tpl.label;

      const desc = document.createElement('span');
      desc.className = 'tf-template-option-desc';
      desc.textContent = tpl.desc;

      card.append(title, desc);
      card.addEventListener('click', () => {
        selectedTemplateKey = key;
        renderTemplateCards();
      });
      newProjTemplatesWrap.appendChild(card);
    });
  }

  function openNewProjectModal() {
    selectedTemplateKey = 'default';
    if (newProjTitleInput) newProjTitleInput.value = '';
    renderTemplateCards();
    newProjBackdrop?.classList.remove('hidden');
    newProjTitleInput?.focus();
    refreshIcons(newProjBackdrop);
  }

  function closeNewProjectModal() {
    newProjBackdrop?.classList.add('hidden');
  }

  async function submitNewProject() {
    const title = String(newProjTitleInput?.value || '').trim();
    if (!title) {
      newProjTitleInput?.focus();
      return;
    }
    const created = await createProject({ title, templateKey: selectedTemplateKey });
    closeNewProjectModal();
    onProjectsChanged?.();
    if (created) onOpenProject?.(created.id);
  }

  function openRenameModal(project) {
    if (!project) return;
    renamingProjectId = project.id;
    if (renameInput) renameInput.value = project.title || '';
    renameBackdrop?.classList.remove('hidden');
    renameInput?.focus();
    renameInput?.select();
    refreshIcons(renameBackdrop);
  }

  function closeRenameModal() {
    renameBackdrop?.classList.add('hidden');
    renamingProjectId = null;
  }

  async function submitRenameProject() {
    const nextTitle = String(renameInput?.value || '').trim();
    if (!nextTitle || !renamingProjectId) {
      renameInput?.focus();
      return;
    }
    const proj = getProjects().find((p) => p.id === renamingProjectId);
    if (proj) {
      proj.title = nextTitle;
      await saveProject(proj);
      onProjectsChanged?.();
    }
    closeRenameModal();
  }

  function createProjectCard(project) {
    const card = document.createElement('article');
    card.className = 'tf-project-card';
    if (project.completed) card.classList.add('is-completed');

    const progress = getProjectProgress(project);
    const overdueCount = (project.tasks || []).filter((t) => {
      const st = getDueStatus(t.dueDate);
      return st === 'overdue';
    }).length;
    const linksCount = (project.linkedItems || []).length;

    const head = document.createElement('div');
    head.className = 'tf-project-card-head';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'tf-project-card-title-wrap';
    const titleEl = document.createElement('h3');
    titleEl.className = 'tf-project-card-title';
    titleEl.textContent = project.title;
    titleWrap.appendChild(titleEl);

    const actions = document.createElement('div');
    actions.className = 'tf-project-card-actions';

    const renameBtn = document.createElement('button');
    renameBtn.type = 'button';
    renameBtn.className = 'icon-btn tf-card-icon-btn';
    renameBtn.title = 'Rename project';
    renameBtn.setAttribute('aria-label', 'Rename project');
    renameBtn.appendChild(createIconPlaceholder('pencil'));
    renameBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      openRenameModal(project);
    });

    const completeBtn = document.createElement('button');
    completeBtn.type = 'button';
    completeBtn.className = 'icon-btn tf-card-icon-btn';
    completeBtn.title = project.completed ? 'Reopen project' : 'Mark project completed';
    completeBtn.setAttribute(
      'aria-label',
      project.completed ? 'Reopen project' : 'Mark project completed'
    );
    completeBtn.appendChild(createIconPlaceholder(project.completed ? 'rotate-ccw' : 'archive'));
    completeBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      await toggleProjectCompleted(project.id);
      onProjectsChanged?.();
    });

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'icon-btn tf-card-icon-btn danger-hover';
    deleteBtn.title = 'Delete project';
    deleteBtn.setAttribute('aria-label', 'Delete project');
    deleteBtn.appendChild(createIconPlaceholder('trash-2'));
    deleteBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      onConfirmDeleteProject?.(project);
    });

    actions.append(renameBtn, completeBtn, deleteBtn);
    head.append(titleWrap, actions);

    const progressRow = document.createElement('div');
    progressRow.className = 'tf-project-progress-row';

    const progressEl = document.createElement('progress');
    progressEl.className = 'tf-progress';
    progressEl.max = 100;
    progressEl.value = progress.percent;

    const progressText = document.createElement('span');
    progressText.className = 'tf-project-progress-label';
    progressText.textContent =
      progress.total === 0 ? 'No tasks yet' : `${progress.done}/${progress.total} done (${progress.percent}%)`;

    progressRow.append(progressEl, progressText);

    const metaRow = document.createElement('div');
    metaRow.className = 'tf-project-meta-row';

    const colPill = document.createElement('span');
    colPill.className = 'tf-meta-pill';
    colPill.textContent = `${project.columns.length} columns`;
    metaRow.appendChild(colPill);

    if (overdueCount > 0 && !project.completed) {
      const overduePill = document.createElement('span');
      overduePill.className = 'tf-meta-pill is-overdue';
      overduePill.textContent = `${overdueCount} overdue`;
      metaRow.appendChild(overduePill);
    }

    if (linksCount > 0) {
      const linkPill = document.createElement('span');
      linkPill.className = 'tf-meta-pill';
      linkPill.textContent = `${linksCount} suite link${linksCount === 1 ? '' : 's'}`;
      metaRow.appendChild(linkPill);
    }

    card.append(head, progressRow, metaRow);
    card.addEventListener('click', () => onOpenProject?.(project.id));
    return card;
  }

  function render() {
    const all = getProjects();
    const openList = all.filter((p) => !p.completed);
    const completedList = all.filter((p) => p.completed);

    if (openCountLabel) openCountLabel.textContent = String(openList.length);
    if (completedCountLabel) completedCountLabel.textContent = String(completedList.length);

    if (openGrid) {
      openGrid.innerHTML = '';
      openList.forEach((p) => openGrid.appendChild(createProjectCard(p)));
      refreshIcons(openGrid);
    }
    if (openEmpty) {
      openEmpty.classList.toggle('hidden', openList.length > 0);
    }

    if (completedGrid && completedSection) {
      completedGrid.innerHTML = '';
      completedList.forEach((p) => completedGrid.appendChild(createProjectCard(p)));
      completedSection.classList.toggle('hidden', completedList.length === 0);
      refreshIcons(completedGrid);
    }
  }

  function renderGlobalSearch() {
    if (!searchResults || !searchInput) return;
    const query = searchInput.value.trim().toLowerCase();
    if (!query) {
      searchResults.classList.add('hidden');
      searchResults.innerHTML = '';
      return;
    }

    const matches = [];
    for (const proj of getProjects()) {
      if (proj.title.toLowerCase().includes(query)) {
        matches.push({ kind: 'project', project: proj, label: proj.title, sub: 'Project' });
      }
      for (const task of proj.tasks || []) {
        const hay = `${task.title} ${task.description || ''} ${(task.tags || []).join(' ')}`.toLowerCase();
        if (hay.includes(query)) {
          matches.push({
            kind: 'task',
            project: proj,
            task,
            label: task.title,
            sub: `Task in ${proj.title}`,
          });
        }
      }
      for (const link of proj.linkedItems || []) {
        if (String(link.label || '').toLowerCase().includes(query)) {
          matches.push({
            kind: 'link',
            project: proj,
            link,
            label: link.label,
            sub: `${link.app} link in ${proj.title}`,
          });
        }
      }
    }

    searchResults.innerHTML = '';
    if (matches.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'tf-search-empty';
      empty.textContent = 'No matching projects, tasks, or links.';
      searchResults.appendChild(empty);
    } else {
      matches.slice(0, 12).forEach((hit) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'tf-search-hit';
        const iconName =
          hit.kind === 'project' ? 'folder-kanban' : hit.kind === 'link' ? 'link-2' : 'check-square';
        const icon = createIconPlaceholder(iconName, 'tf-search-hit-icon');
        const text = document.createElement('div');
        text.className = 'tf-search-hit-text';
        const title = document.createElement('span');
        title.className = 'tf-search-hit-title';
        title.textContent = hit.label;
        const sub = document.createElement('span');
        sub.className = 'tf-search-hit-sub';
        sub.textContent = hit.sub;
        text.append(title, sub);
        btn.append(icon, text);
        btn.addEventListener('click', () => {
          searchResults.classList.add('hidden');
          searchInput.value = '';
          if (hit.kind === 'project') {
            onOpenProject?.(hit.project.id);
          } else if (hit.kind === 'task') {
            onOpenTask?.(hit.project.id, hit.task.id);
          } else if (hit.kind === 'link') {
            onOpenSuiteLink?.(hit.link);
          }
        });
        searchResults.appendChild(btn);
      });
      refreshIcons(searchResults);
    }
    searchResults.classList.remove('hidden');
  }

  searchInput?.addEventListener('input', renderGlobalSearch);
  searchInput?.addEventListener('focus', () => {
    if (searchInput.value.trim()) renderGlobalSearch();
  });

  newProjCancelBtn?.addEventListener('click', closeNewProjectModal);
  newProjCloseBtn?.addEventListener('click', closeNewProjectModal);
  newProjBackdrop?.addEventListener('click', (e) => {
    if (e.target === newProjBackdrop) closeNewProjectModal();
  });
  newProjCreateBtn?.addEventListener('click', submitNewProject);
  newProjTitleInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      submitNewProject();
    }
  });

  renameCancelBtn?.addEventListener('click', closeRenameModal);
  renameCloseBtn?.addEventListener('click', closeRenameModal);
  renameBackdrop?.addEventListener('click', (e) => {
    if (e.target === renameBackdrop) closeRenameModal();
  });
  renameConfirmBtn?.addEventListener('click', submitRenameProject);
  renameInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      submitRenameProject();
    }
  });

  function hideSearchDropdown() {
    searchResults?.classList.add('hidden');
  }

  return {
    render,
    openNewProjectModal,
    closeNewProjectModal,
    openRenameModal,
    closeRenameModal,
    hideSearchDropdown,
    isModalOpen: () =>
      Boolean(
        (newProjBackdrop && !newProjBackdrop.classList.contains('hidden')) ||
          (renameBackdrop && !renameBackdrop.classList.contains('hidden'))
      ),
  };
}
