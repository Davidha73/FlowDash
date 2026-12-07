import { invoke } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';
import { getSettings, saveSettingsNow, updateSettings } from '../../../shared/settingsStore.js';
import { applyGlobalTheme } from '../../../shared/settingsSync.js';
import { createIconPlaceholder, refreshIcons } from '../../../shared/icons.js';
import { attachChristmasSettingsToOverlay } from '../../../shared/christmasSettings.js';
import { COLUMN_COLORS, saveProject } from './tasksStore.js';

export function initSettingsDrawer({ getActiveProject, onChange } = {}) {
  const overlay = document.getElementById('tf-settings-overlay');
  const closeBtn = document.getElementById('tf-btn-close-settings');
  const doneBtn = document.getElementById('tf-btn-settings-done');
  attachChristmasSettingsToOverlay(overlay, {
    prefix: 'tf',
    closeOverlay: () => closeBtn?.click(),
  });
  const navItems = Array.from(document.querySelectorAll('#tf-settings-overlay .settings-nav-item'));
  const sections = Array.from(document.querySelectorAll('#tf-settings-overlay .settings-section'));
  const projectNavItem = document.getElementById('tf-settings-nav-project');

  const themeBtns = Array.from(document.querySelectorAll('[data-tf-theme]'));
  const compactToggle = document.getElementById('tf-setting-compact-cards');
  const showTagsToggle = document.getElementById('tf-setting-show-tags');
  const showPreviewsToggle = document.getElementById('tf-setting-show-previews');

  const colsEditorEl = document.getElementById('tf-settings-columns-list');
  const tagsEditorEl = document.getElementById('tf-settings-tags-list');
  const newTagInput = document.getElementById('tf-settings-new-tag-input');
  const addTagBtn = document.getElementById('tf-settings-add-tag-btn');

  const tasksDirValue = document.getElementById('tf-setting-tasks-dir');
  const changeDirBtn = document.getElementById('tf-btn-change-tasks-dir');
  const resetDirBtn = document.getElementById('tf-btn-reset-tasks-dir');

  function activateSection(sectionName) {
    navItems.forEach((n) => n.classList.toggle('is-active', n.dataset.section === sectionName));
    sections.forEach((sec) =>
      sec.classList.toggle('is-active', sec.id === `tf-settings-section-${sectionName}`)
    );
  }

  function renderProjectSetup() {
    const project = getActiveProject?.();
    if (!project) return;

    if (colsEditorEl) {
      colsEditorEl.innerHTML = '';
      project.columns.forEach((col, idx) => {
        const row = document.createElement('div');
        row.className = 'tf-settings-col-row';

        const titleInput = document.createElement('input');
        titleInput.type = 'text';
        titleInput.className = 'tf-settings-col-input';
        titleInput.value = col.title;
        titleInput.addEventListener('change', async () => {
          const next = titleInput.value.trim();
          if (next) {
            col.title = next;
            await saveProject(project);
            onChange?.();
          } else {
            titleInput.value = col.title;
          }
        });

        const colorSelect = document.createElement('select');
        colorSelect.className = 'tf-settings-col-select';
        COLUMN_COLORS.forEach((c) => {
          const opt = document.createElement('option');
          opt.value = c;
          opt.textContent = c[0].toUpperCase() + c.slice(1);
          colorSelect.appendChild(opt);
        });
        colorSelect.value = col.color || 'slate';
        colorSelect.addEventListener('change', async () => {
          col.color = colorSelect.value;
          await saveProject(project);
          onChange?.();
        });

        const upBtn = document.createElement('button');
        upBtn.type = 'button';
        upBtn.className = 'tf-mini-icon-btn';
        upBtn.disabled = idx === 0;
        upBtn.title = 'Move column left';
        upBtn.appendChild(createIconPlaceholder('arrow-left'));
        upBtn.addEventListener('click', async () => {
          if (idx <= 0) return;
          const [moved] = project.columns.splice(idx, 1);
          project.columns.splice(idx - 1, 0, moved);
          await saveProject(project);
          renderProjectSetup();
          onChange?.();
        });

        const downBtn = document.createElement('button');
        downBtn.type = 'button';
        downBtn.className = 'tf-mini-icon-btn';
        downBtn.disabled = idx === project.columns.length - 1;
        downBtn.title = 'Move column right';
        downBtn.appendChild(createIconPlaceholder('arrow-right'));
        downBtn.addEventListener('click', async () => {
          if (idx >= project.columns.length - 1) return;
          const [moved] = project.columns.splice(idx, 1);
          project.columns.splice(idx + 1, 0, moved);
          await saveProject(project);
          renderProjectSetup();
          onChange?.();
        });

        const wipInput = document.createElement('input');
        wipInput.type = 'number';
        wipInput.min = '0';
        wipInput.max = '99';
        wipInput.className = 'tf-settings-col-wip';
        wipInput.placeholder = 'WIP ∞';
        wipInput.title = 'WIP limit (0 or blank for unlimited)';
        wipInput.value = col.wipLimit > 0 ? String(col.wipLimit) : '';
        wipInput.addEventListener('change', async () => {
          const parsed = Number(wipInput.value);
          col.wipLimit = Number.isFinite(parsed) && parsed >= 1 ? Math.floor(parsed) : null;
          wipInput.value = col.wipLimit ? String(col.wipLimit) : '';
          await saveProject(project);
          onChange?.();
        });

        row.append(titleInput, colorSelect, wipInput, upBtn, downBtn);
        colsEditorEl.appendChild(row);
      });
      refreshIcons(colsEditorEl);
    }

    if (tagsEditorEl) {
      tagsEditorEl.innerHTML = '';
      const tags = project.tags || [];
      if (tags.length === 0) {
        const empty = document.createElement('span');
        empty.className = 'tf-muted-hint';
        empty.textContent = 'No project tags defined.';
        tagsEditorEl.appendChild(empty);
      } else {
        tags.forEach((tag) => {
          const pill = document.createElement('span');
          pill.className = 'tf-settings-tag-pill';
          const text = document.createElement('span');
          text.textContent = tag;
          const del = document.createElement('button');
          del.type = 'button';
          del.className = 'tf-mini-icon-btn';
          del.title = `Remove tag ${tag}`;
          del.appendChild(createIconPlaceholder('x'));
          del.addEventListener('click', async () => {
            project.tags = project.tags.filter((t) => t !== tag);
            project.tasks.forEach((t) => {
              if (Array.isArray(t.tags)) t.tags = t.tags.filter((x) => x !== tag);
            });
            await saveProject(project);
            renderProjectSetup();
            onChange?.();
          });
          pill.append(text, del);
          tagsEditorEl.appendChild(pill);
        });
        refreshIcons(tagsEditorEl);
      }
    }
  }

  async function syncUI() {
    const s = getSettings();
    themeBtns.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.tfTheme === s.theme);
    });
    if (compactToggle) compactToggle.checked = Boolean(s.taskCompactCards);
    if (showTagsToggle) showTagsToggle.checked = s.taskShowTags !== false;
    if (showPreviewsToggle) showPreviewsToggle.checked = s.taskShowPreviews !== false;

    const activeProject = getActiveProject?.();
    if (projectNavItem) {
      projectNavItem.classList.toggle('hidden', !activeProject);
    }
    if (!activeProject && projectNavItem?.classList.contains('is-active')) {
      activateSection('appearance');
    }
    if (activeProject) {
      renderProjectSetup();
    }

    if (tasksDirValue) {
      try {
        const dir = await invoke('get_tasks_dir');
        tasksDirValue.textContent = dir;
        tasksDirValue.title = dir;
      } catch {
        tasksDirValue.textContent = s.tasksDir || 'Default FlowSuite TaskFlow Folder';
      }
    }
  }

  async function openDrawer() {
    await syncUI();
    overlay?.classList.remove('hidden');
    refreshIcons(overlay);
  }

  function closeDrawer() {
    overlay?.classList.add('hidden');
  }

  navItems.forEach((item) => {
    item.addEventListener('click', () => activateSection(item.dataset.section || 'appearance'));
  });

  themeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const theme = btn.dataset.tfTheme || 'light';
      updateSettings({ theme });
      applyGlobalTheme(theme);
      syncUI();
    });
  });

  compactToggle?.addEventListener('change', () => {
    updateSettings({ taskCompactCards: compactToggle.checked });
    onChange?.();
  });

  showTagsToggle?.addEventListener('change', () => {
    updateSettings({ taskShowTags: showTagsToggle.checked });
    onChange?.();
  });

  showPreviewsToggle?.addEventListener('change', () => {
    updateSettings({ taskShowPreviews: showPreviewsToggle.checked });
    onChange?.();
  });

  async function addProjectTag() {
    const project = getActiveProject?.();
    const val = String(newTagInput?.value || '').trim();
    if (!project || !val) return;
    if (!Array.isArray(project.tags)) project.tags = [];
    if (!project.tags.includes(val)) {
      project.tags.push(val);
      await saveProject(project);
      renderProjectSetup();
      onChange?.();
    }
    if (newTagInput) newTagInput.value = '';
  }

  addTagBtn?.addEventListener('click', addProjectTag);
  newTagInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addProjectTag();
    }
  });

  changeDirBtn?.addEventListener('click', async () => {
    try {
      const selected = await open({
        directory: true,
        multiple: false,
        title: 'Choose TaskFlow Projects Folder',
      });
      if (typeof selected === 'string' && selected.trim()) {
        updateSettings({ tasksDir: selected.trim() });
        await saveSettingsNow();
        await syncUI();
        onChange?.({ reloadProjects: true });
      }
    } catch {
      // Cancelled
    }
  });

  resetDirBtn?.addEventListener('click', async () => {
    updateSettings({ tasksDir: '' });
    await saveSettingsNow();
    await syncUI();
    onChange?.({ reloadProjects: true });
  });

  closeBtn?.addEventListener('click', closeDrawer);
  doneBtn?.addEventListener('click', closeDrawer);
  overlay?.addEventListener('click', (e) => {
    if (e.target === overlay) closeDrawer();
  });

  return {
    openDrawer,
    closeDrawer,
    isOpen: () => Boolean(overlay && !overlay.classList.contains('hidden')),
  };
}
