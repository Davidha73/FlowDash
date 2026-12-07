import { invoke } from '@tauri-apps/api/core';
import { broadcastSharedSettingsChange } from './settingsSync.js';

const DEFAULTS = {
  theme: 'light',
  defaultFilter: 'all',
  snowEnabled: true,
  blizzardEnabled: true,
  defaultZoom: 100,
  zoom: 100,
  autoSaveInterval: 0,
  spellcheckEnabled: true,
  grammarEnabled: true,
  pageLayout: 'a4',
  gridEnabled: true,
  snapToGrid: false,
  gridSize: 24,
  minimapEnabled: true,
  alignGuidesEnabled: true,
  notesDir: '',
  tasksDir: '',
  taskCompactCards: false,
  taskShowTags: true,
  taskShowPreviews: true,
  fontSize: 'medium',
  recentDocuments: [],
  customTemplates: [],
  wordRecentDocuments: [],
  boardRecentDocuments: [],
  wordCustomTemplates: [],
  boardCustomTemplates: [],
  window: {
    width: 1200,
    height: 800,
    x: null,
    y: null,
    maximized: true,
  },
};

function cloneDefaults() {
  return {
    ...DEFAULTS,
    recentDocuments: [],
    customTemplates: [],
    wordRecentDocuments: [],
    boardRecentDocuments: [],
    wordCustomTemplates: [],
    boardCustomTemplates: [],
    window: { ...DEFAULTS.window },
  };
}

let cachedSettings = cloneDefaults();

export function getSettingsSnapshot() {
  return {
    ...cachedSettings,
    window: { ...DEFAULTS.window, ...(cachedSettings.window || {}) },
  };
}

export function getSettings() {
  return getSettingsSnapshot();
}

export async function loadSettings() {
  try {
    const raw = await invoke('read_settings_file');
    if (!raw || !raw.trim()) {
      cachedSettings = cloneDefaults();
      await saveSettings(cachedSettings);
      return getSettingsSnapshot();
    }
    const parsed = JSON.parse(raw);
    const valid = parsed && typeof parsed === 'object' ? parsed : {};
    cachedSettings = {
      ...cloneDefaults(),
      ...valid,
      window: {
        ...DEFAULTS.window,
        ...(valid.window && typeof valid.window === 'object' ? valid.window : {}),
      },
    };
    if (
      cachedSettings.wordRecentDocuments.length === 0 ||
      cachedSettings.boardRecentDocuments.length === 0 ||
      cachedSettings.wordCustomTemplates.length === 0 ||
      cachedSettings.boardCustomTemplates.length === 0
    ) {
      try {
        const indexRaw = await invoke('read_flow_suite_index');
        if (indexRaw) {
          const idx = JSON.parse(indexRaw);
          if (cachedSettings.wordRecentDocuments.length === 0 && Array.isArray(idx?.recents?.wordflow)) {
            cachedSettings.wordRecentDocuments = idx.recents.wordflow;
          }
          if (cachedSettings.boardRecentDocuments.length === 0 && Array.isArray(idx?.recents?.boardflow)) {
            cachedSettings.boardRecentDocuments = idx.recents.boardflow;
          }
          if (cachedSettings.wordCustomTemplates.length === 0 && Array.isArray(idx?.templates?.wordflow)) {
            cachedSettings.wordCustomTemplates = idx.templates.wordflow;
          }
          if (cachedSettings.boardCustomTemplates.length === 0 && Array.isArray(idx?.templates?.boardflow)) {
            cachedSettings.boardCustomTemplates = idx.templates.boardflow;
          }
        }
      } catch {
        // Ignore if suite index is unavailable
      }
    }
    return getSettingsSnapshot();
  } catch {
    cachedSettings = cloneDefaults();
    return getSettingsSnapshot();
  }
}

export async function saveSettings(patch) {
  cachedSettings = {
    ...cachedSettings,
    ...patch,
    window: patch?.window
      ? { ...cachedSettings.window, ...patch.window }
      : { ...cachedSettings.window },
  };
  if (patch && typeof patch === 'object') {
    broadcastSharedSettingsChange(patch);
  }
  try {
    await invoke('write_settings_file', {
      contents: JSON.stringify(cachedSettings, null, 2),
      content: JSON.stringify(cachedSettings, null, 2),
    });
  } catch {
    // Ignore outside Tauri runtime
  }
  return getSettingsSnapshot();
}

export async function updateSettings(patch) {
  return saveSettings(patch);
}

export async function saveSettingsNow(patch) {
  return saveSettings(patch);
}

export function getRecentDocuments(scope = 'word') {
  const key = scope === 'board' ? 'boardRecentDocuments' : 'wordRecentDocuments';
  const scoped = cachedSettings[key];
  if (Array.isArray(scoped) && scoped.length > 0) return scoped;
  const legacy = Array.isArray(cachedSettings.recentDocuments) ? cachedSettings.recentDocuments : [];
  if (scope === 'board') {
    return legacy.filter((d) => /\.boardflow$/i.test(d?.path || ''));
  }
  return legacy.filter((d) => {
    const p = String(d?.path || '');
    return p && !p.startsWith('noteflow://') && !/\.boardflow$/i.test(p);
  });
}

export async function addRecentDocument(entry, scope = 'word') {
  if (!entry?.path) return;
  const key = scope === 'board' ? 'boardRecentDocuments' : 'wordRecentDocuments';
  const list = getRecentDocuments(scope).filter((item) => item.path !== entry.path);
  list.unshift({ ...entry, lastOpened: new Date().toISOString() });
  await saveSettings({ [key]: list.slice(0, 20) });
}

export async function removeRecentDocument(path, scope = 'word') {
  const key = scope === 'board' ? 'boardRecentDocuments' : 'wordRecentDocuments';
  const list = getRecentDocuments(scope).filter((item) => item.path !== path);
  await saveSettings({ [key]: list });
}

export async function clearRecentDocuments(scope = 'word') {
  const key = scope === 'board' ? 'boardRecentDocuments' : 'wordRecentDocuments';
  await saveSettings({ [key]: [] });
}

export function getCustomTemplates(scope = 'word') {
  const key = scope === 'board' ? 'boardCustomTemplates' : 'wordCustomTemplates';
  return Array.isArray(cachedSettings[key]) ? cachedSettings[key] : [];
}

export async function addCustomTemplate(template, scope = 'word') {
  if (!template?.id) return;
  const key = scope === 'board' ? 'boardCustomTemplates' : 'wordCustomTemplates';
  const list = getCustomTemplates(scope).filter((t) => t.id !== template.id);
  list.unshift(template);
  await saveSettings({ [key]: list });
}

export async function removeCustomTemplate(id, scope = 'word') {
  const key = scope === 'board' ? 'boardCustomTemplates' : 'wordCustomTemplates';
  const list = getCustomTemplates(scope).filter((t) => t.id !== id);
  await saveSettings({ [key]: list });
}

export async function renameCustomTemplate(id, nextTitle, scope = 'word', nextDesc = undefined) {
  const clean = String(nextTitle || '').trim();
  if (!id || !clean) return;
  const key = scope === 'board' ? 'boardCustomTemplates' : 'wordCustomTemplates';
  const list = getCustomTemplates(scope).map((t) => {
    if (t.id !== id) return t;
    return {
      ...t,
      title: clean,
      ...(typeof nextDesc === 'string' ? { desc: nextDesc.trim() } : {}),
    };
  });
  await saveSettings({ [key]: list });
}
