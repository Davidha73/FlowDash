import { invoke } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';
import { getSettings, saveSettingsNow, updateSettings } from '../../../shared/settingsStore.js';
import { refreshIcons } from '../../../shared/icons.js';
import { attachChristmasSettingsToOverlay } from '../../../shared/christmasSettings.js';

let onSettingsChangedCallback = null;

export function applyThemeSetting(theme) {
  const effective = theme || 'system';
  if (effective === 'system') {
    const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)')?.matches;
    document.documentElement.setAttribute('data-theme', prefersDark ? 'dark' : 'light');
  } else {
    document.documentElement.setAttribute('data-theme', effective);
  }
}

export function applyFontSizeSetting(size) {
  document.documentElement.setAttribute('data-font-size', size || 'medium');
}

export function initSettingsDrawer({ onChange } = {}) {
  onSettingsChangedCallback = onChange || null;

  const overlay = document.getElementById('nf-settings-overlay');
  const closeBtn = document.getElementById('nf-btn-close-settings');
  const doneBtn = document.getElementById('nf-btn-settings-done');
  attachChristmasSettingsToOverlay(overlay, {
    prefix: 'nf',
    closeOverlay: () => closeBtn?.click(),
  });
  const navItems = Array.from(overlay?.querySelectorAll('.settings-nav-item') || []);
  const sections = Array.from(overlay?.querySelectorAll('.settings-section') || []);

  const themeBtns = Array.from(overlay?.querySelectorAll('[data-setting-theme]') || []);
  const fontBtns = Array.from(overlay?.querySelectorAll('[data-setting-font]') || []);
  const hideCompletedToggle = document.getElementById('nf-setting-hide-completed');
  const showLinkLinesToggle = document.getElementById('nf-setting-show-link-lines');
  const notesDirValue = document.getElementById('nf-setting-notes-dir');
  const changeNotesDirBtn = document.getElementById('nf-btn-change-notes-dir');
  const resetNotesDirBtn = document.getElementById('nf-btn-reset-notes-dir');

  const syncUI = async () => {
    const s = getSettings();
    themeBtns.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.settingTheme === s.theme);
    });
    fontBtns.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.settingFont === s.fontSize);
    });
    if (hideCompletedToggle) {
      hideCompletedToggle.checked = Boolean(s.hideCompletedOnCards);
    }
    if (showLinkLinesToggle) {
      showLinkLinesToggle.checked = s.showNoteLinkLines !== false;
    }
    if (notesDirValue) {
      try {
        const dir = await invoke('get_notes_dir');
        notesDirValue.textContent = dir;
        notesDirValue.title = dir;
      } catch {
        notesDirValue.textContent = s.notesDir || 'Default FlowSuite Notes Folder';
      }
    }
  };

  const openDrawer = async () => {
    await syncUI();
    overlay.classList.remove('hidden');
    refreshIcons(overlay);
  };

  const closeDrawer = () => {
    overlay.classList.add('hidden');
  };

  navItems.forEach((item) => {
    item.addEventListener('click', () => {
      const target = item.dataset.section;
      navItems.forEach((n) => n.classList.toggle('is-active', n === item));
      sections.forEach((sec) =>
        sec.classList.toggle('is-active', sec.id === `nf-settings-section-${target}`)
      );
    });
  });

  themeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const theme = btn.dataset.settingTheme;
      updateSettings({ theme });
      applyThemeSetting(theme);
      syncUI();
    });
  });

  fontBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const fontSize = btn.dataset.settingFont;
      updateSettings({ fontSize });
      applyFontSizeSetting(fontSize);
      syncUI();
    });
  });

  hideCompletedToggle?.addEventListener('change', () => {
    updateSettings({ hideCompletedOnCards: hideCompletedToggle.checked });
    onSettingsChangedCallback?.();
  });

  showLinkLinesToggle?.addEventListener('change', () => {
    updateSettings({ showNoteLinkLines: showLinkLinesToggle.checked });
    onSettingsChangedCallback?.();
  });

  changeNotesDirBtn?.addEventListener('click', async () => {
    try {
      const selected = await open({
        directory: true,
        multiple: false,
        title: 'Choose NoteFlow Library Folder',
      });
      if (typeof selected === 'string' && selected.trim()) {
        updateSettings({ notesDir: selected.trim() });
        await saveSettingsNow();
        await syncUI();
        onSettingsChangedCallback?.({ reloadNotes: true });
      }
    } catch (err) {
      console.warn('Folder selection cancelled or failed:', err);
    }
  });

  resetNotesDirBtn?.addEventListener('click', async () => {
    updateSettings({ notesDir: '' });
    await saveSettingsNow();
    await syncUI();
    onSettingsChangedCallback?.({ reloadNotes: true });
  });

  closeBtn?.addEventListener('click', closeDrawer);
  doneBtn?.addEventListener('click', closeDrawer);
  overlay?.addEventListener('click', (e) => {
    if (e.target === overlay) closeDrawer();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !overlay.classList.contains('hidden')) {
      closeDrawer();
    }
  });

  return { openDrawer, closeDrawer };
}
