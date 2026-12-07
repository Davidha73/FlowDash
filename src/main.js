import { invoke } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';
import { createIconPlaceholder, initIcons } from './shared/icons.js';
import { getCustomTemplates, getRecentDocuments, loadSettings, saveSettings } from './shared/settingsStore.js';
import { initWindowState } from './shared/windowState.js';
import { initFlowSelectionDrag, registerShellCloser, registerShellNavigator, sendFlowHandoff } from './shared/flowLink.js';
import { createSettingsDrawer } from './shell/settingsDrawer.js';
import { upgradeSettingsDrawerToTwoPane } from './shared/settingsNav.js';
import { createTemplateActionsController } from './shell/templateActions.js';
import { createRecentActionsController } from './shell/recentActions.js';
import { createViewManager } from './shell/viewManager.js';
import { createAppSwitcher } from './shell/appSwitcher.js';
import { initDecemberSnow } from './shell/snowOverlay.js';
import { registerChristmasSnowController } from './shared/christmasSettings.js';
import { mountWordApp } from './apps/wordflow/index.js';
import { mountNotesApp } from './apps/noteflow/index.js';
import { mountWhiteboardApp } from './apps/boardflow/index.js';
import { mountTasksApp } from './apps/taskflow/index.js';
import { collectDueTasks } from './apps/taskflow/modules/tasksStore.js';
import wordflowIcon from './assets/icons/wordflow.png';
import boardflowIcon from './assets/icons/boardflow.png';
import noteflowIcon from './assets/icons/noteflow.png';
import taskflowIcon from './assets/icons/taskflow.svg';

const APP_ICONS = {
  wordflow: wordflowIcon,
  boardflow: boardflowIcon,
  noteflow: noteflowIcon,
  taskflow: taskflowIcon,
};

const STARTER_TEMPLATES = [
  {
    app: 'wordflow',
    id: 'letter',
    title: 'Letter',
    desc: 'Formal or personal letter',
    html: '<p><strong>Your Name</strong><br>123 Street Address<br>City, Postcode</p><p>Date</p><p><strong>Recipient Name</strong><br>Company or Organisation<br>Address</p><p>Dear [Name],</p><p>Write the body of your letter here.</p><p>Sincerely,</p><p>Your Name</p>',
  },
  {
    app: 'wordflow',
    id: 'report',
    title: 'Report',
    desc: 'Title, summary & sections',
    html: '<h1>Report Title</h1><p><em>Prepared by [Your Name] • Date</em></p><h2>Executive Summary</h2><p>Summarise the key findings and purpose of this report.</p><h2>Key Details</h2><p>Add your main points, data, or analysis here.</p><h2>Next Steps</h2><ul><li>Action item 1</li><li>Action item 2</li></ul>',
  },
  {
    app: 'wordflow',
    id: 'meeting',
    title: 'Meeting Notes',
    desc: 'Agenda, attendees & actions',
    html: '<h1>Meeting Notes</h1><p><strong>Date:</strong> [Date] &nbsp;|&nbsp; <strong>Attendees:</strong> [Names]</p><h2>Agenda</h2><ul><li>Topic 1</li><li>Topic 2</li></ul><h2>Discussion &amp; Decisions</h2><p>Capture key notes and decisions here.</p><h2>Action Items</h2><ul><li>[Owner] — Task description</li></ul>',
  },
  {
    app: 'boardflow',
    id: 'brainstorm',
    title: 'Brainstorm',
    desc: 'Sticky notes & idea clusters',
    shapes: [
      { id: 't1', type: 'rect', x: 120, y: 100, w: 180, h: 140, fillColor: '#FEF08A', strokeColor: '#EAB308', strokeWidth: 1, cornerRadius: 6, shadow: 'soft', textEnabled: true, label: 'Core Idea' },
      { id: 't2', type: 'rect', x: 340, y: 100, w: 180, h: 140, fillColor: '#BFDBFE', strokeColor: '#3B82F6', strokeWidth: 1, cornerRadius: 6, shadow: 'soft', textEnabled: true, label: 'User Value' },
      { id: 't3', type: 'rect', x: 560, y: 100, w: 180, h: 140, fillColor: '#BBF7D0', strokeColor: '#22C55E', strokeWidth: 1, cornerRadius: 6, shadow: 'soft', textEnabled: true, label: 'Next Steps' },
    ],
  },
  {
    app: 'boardflow',
    id: 'flowchart',
    title: 'Flowchart',
    desc: 'Start, decision & action steps',
    shapes: [
      { id: 'f1', type: 'ellipse', x: 140, y: 120, w: 130, h: 70, fillColor: '#DBEAFE', strokeColor: '#2563EB', strokeWidth: 2, textEnabled: true, label: 'Start' },
      { id: 'f2', type: 'rect', x: 340, y: 120, w: 150, h: 70, fillColor: '#ffffff', strokeColor: '#1a1a1a', strokeWidth: 2, cornerRadius: 8, textEnabled: true, label: 'Process Step' },
      { id: 'f3', type: 'arrow', x1: 270, y1: 155, x2: 340, y2: 155, strokeColor: '#1a1a1a', strokeWidth: 2, startMarker: 'none', endMarker: 'arrow' },
    ],
  },
  {
    app: 'boardflow',
    id: 'retro',
    title: 'Retrospective',
    desc: 'Went well, improve & actions',
    shapes: [
      { id: 'r1', type: 'rect', x: 100, y: 90, w: 200, h: 60, fillColor: '#BBF7D0', strokeColor: '#16A34A', strokeWidth: 1, cornerRadius: 6, textEnabled: true, label: 'What Went Well' },
      { id: 'r2', type: 'rect', x: 330, y: 90, w: 200, h: 60, fillColor: '#FED7AA', strokeColor: '#EA580C', strokeWidth: 1, cornerRadius: 6, textEnabled: true, label: 'To Improve' },
      { id: 'r3', type: 'rect', x: 560, y: 90, w: 200, h: 60, fillColor: '#DDD6FE', strokeColor: '#7C3AED', strokeWidth: 1, cornerRadius: 6, textEnabled: true, label: 'Action Items' },
    ],
  },
];

const SVG_NS = 'http://www.w3.org/2000/svg';

function createBoardTemplatePreviewSvg(shapes) {
  if (!Array.isArray(shapes) || shapes.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  shapes.forEach((s) => {
    const sx1 = s.type === 'line' || s.type === 'arrow' ? Math.min(s.x1, s.x2) : s.x;
    const sy1 = s.type === 'line' || s.type === 'arrow' ? Math.min(s.y1, s.y2) : s.y;
    const sx2 = s.type === 'line' || s.type === 'arrow' ? Math.max(s.x1, s.x2) : s.x + (s.w || 40);
    const sy2 = s.type === 'line' || s.type === 'arrow' ? Math.max(s.y1, s.y2) : s.y + (s.h || 40);
    minX = Math.min(minX, sx1);
    minY = Math.min(minY, sy1);
    maxX = Math.max(maxX, sx2);
    maxY = Math.max(maxY, sy2);
  });
  const pad = 28;
  const vbW = Math.max(120, maxX - minX + pad * 2);
  const vbH = Math.max(90, maxY - minY + pad * 2);
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', `${minX - pad} ${minY - pad} ${vbW} ${vbH}`);
  svg.setAttribute('class', 'recent-template-thumb-svg');

  shapes.forEach((s) => {
    if (s.type === 'line' || s.type === 'arrow') {
      const line = document.createElementNS(SVG_NS, 'line');
      line.setAttribute('x1', String(s.x1));
      line.setAttribute('y1', String(s.y1));
      line.setAttribute('x2', String(s.x2));
      line.setAttribute('y2', String(s.y2));
      line.setAttribute('stroke', s.strokeColor && s.strokeColor !== 'none' ? s.strokeColor : '#64748b');
      line.setAttribute('stroke-width', String(Math.max(4, s.strokeWidth || 3)));
      svg.appendChild(line);
    } else if (s.type === 'ellipse') {
      const el = document.createElementNS(SVG_NS, 'ellipse');
      el.setAttribute('cx', String(s.x + s.w / 2));
      el.setAttribute('cy', String(s.y + s.h / 2));
      el.setAttribute('rx', String(s.w / 2));
      el.setAttribute('ry', String(s.h / 2));
      el.setAttribute('fill', s.fillColor === 'none' ? 'none' : s.fillColor || '#ffffff');
      el.setAttribute('stroke', s.strokeColor === 'none' ? 'none' : s.strokeColor || '#64748b');
      el.setAttribute('stroke-width', '4');
      svg.appendChild(el);
    } else {
      const rect = document.createElementNS(SVG_NS, 'rect');
      rect.setAttribute('x', String(s.x));
      rect.setAttribute('y', String(s.y));
      rect.setAttribute('width', String(s.w || 40));
      rect.setAttribute('height', String(s.h || 40));
      rect.setAttribute('rx', String(s.cornerRadius || 4));
      rect.setAttribute('fill', s.fillColor === 'none' ? 'none' : s.fillColor || '#ffffff');
      rect.setAttribute('stroke', s.strokeColor === 'none' ? 'none' : s.strokeColor || '#64748b');
      rect.setAttribute('stroke-width', '4');
      svg.appendChild(rect);
    }
  });
  return svg;
}

let toastTimerId = 0;
function showToast(msg, durationMs = 2200) {
  const el = document.getElementById('flow-toast');
  if (!el || !msg) return;
  el.textContent = msg;
  el.classList.add('is-visible');
  if (toastTimerId) window.clearTimeout(toastTimerId);
  toastTimerId = window.setTimeout(() => {
    el.classList.remove('is-visible');
    toastTimerId = 0;
  }, durationMs);
}

function formatDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function formatSize(bytes) {
  if (typeof bytes !== 'number' || Number.isNaN(bytes)) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getDirName(filePath) {
  const idx = Math.max(filePath.lastIndexOf('/'), filePath.lastIndexOf('\\'));
  return idx > 0 ? filePath.slice(0, idx) : '';
}

async function initApp() {
  document.title = '';
  initIcons();
  const settings = await loadSettings();
  let currentTheme = settings.theme || 'light';
  let currentFilter = settings.defaultFilter || 'all';
  let suiteIndex = { recents: { wordflow: [], boardflow: [] }, templates: { wordflow: [], boardflow: [] } };

  const colorSchemeMedia = window.matchMedia?.('(prefers-color-scheme: dark)');
  const applyTheme = (theme) => {
    currentTheme = theme === 'dark' || theme === 'system' ? theme : 'light';
    const effective =
      currentTheme === 'system' ? (colorSchemeMedia?.matches ? 'dark' : 'light') : currentTheme;
    document.documentElement.dataset.theme = effective;
    const labelEl = document.getElementById('status-theme-label');
    if (labelEl) {
      labelEl.textContent = `Theme: ${currentTheme[0].toUpperCase()}${currentTheme.slice(1)}`;
    }
  };
  applyTheme(currentTheme);
  colorSchemeMedia?.addEventListener('change', () => {
    if (currentTheme === 'system') applyTheme('system');
  });

  initWindowState(settings.window, (windowPatch) => saveSettings({ window: windowPatch }));

  let currentSnowEnabled = settings.snowEnabled !== false;
  let currentBlizzardEnabled = settings.blizzardEnabled !== false;
  let blizzardTriggerTimer = 0;

  if (new Date().getMonth() === 11) {
    document.documentElement.classList.add('is-december');
  }

  const snowController = initDecemberSnow({
    snowEnabled: currentSnowEnabled,
    blizzardEnabled: currentBlizzardEnabled,
  });
  registerChristmasSnowController(snowController);

  upgradeSettingsDrawerToTwoPane(document.getElementById('settings-drawer'), {
    heading: 'FlowSuite Preferences',
    sectionIcons: { christmas: 'snowflake' },
  });

  createSettingsDrawer({
    getTheme: () => currentTheme,
    getDefaultFilter: () => currentFilter,
    getSnowEnabled: () => currentSnowEnabled,
    getBlizzardEnabled: () => currentBlizzardEnabled,
    onThemeChange: applyTheme,
    onDefaultFilterChange: (f) => setFilter(f),
    onChristmasChange: ({ snowEnabled, blizzardEnabled }) => {
      if (typeof snowEnabled === 'boolean') {
        currentSnowEnabled = snowEnabled;
        snowController.setSnowEnabled(snowEnabled);
      }
      if (typeof blizzardEnabled === 'boolean') {
        currentBlizzardEnabled = blizzardEnabled;
        snowController.setBlizzardEnabled(blizzardEnabled);
      }
    },
    onTriggerBlizzard: () => {
      if (blizzardTriggerTimer) window.clearTimeout(blizzardTriggerTimer);
      blizzardTriggerTimer = window.setTimeout(() => {
        blizzardTriggerTimer = 0;
        snowController.triggerBlizzard();
      }, 3000);
    },
  });

  let refreshTaskRemindersOnActivate = null;

  function updateRunningAppCards(status) {
    ['wordflow', 'boardflow', 'noteflow', 'taskflow'].forEach((appKey) => {
      const running = Boolean(status?.[appKey]);
      const cardEl = document.querySelector(`.app-card[data-app="${appKey}"]`);
      cardEl?.classList.toggle('is-running', running);
      const quitBtnEl = document.getElementById(`btn-quit-${appKey}`);
      if (quitBtnEl) {
        quitBtnEl.disabled = !running;
      }
    });
    const runningCount =
      (status?.wordflow ? 1 : 0) +
      (status?.boardflow ? 1 : 0) +
      (status?.noteflow ? 1 : 0) +
      (status?.taskflow ? 1 : 0);
    const summaryEl = document.getElementById('status-suite-summary');
    if (summaryEl) {
      summaryEl.textContent =
        runningCount === 0
          ? 'Flow Suite • All views idle (low memory)'
          : `Flow Suite • ${runningCount} view${runningCount === 1 ? '' : 's'} active`;
    }
  }

  let appSwitcher = null;

  const viewManager = createViewManager({
    onViewChange: (viewKey, status) => {
      updateRunningAppCards(status);
      appSwitcher?.sync(viewKey, status);
      if (viewKey === 'dashboard') {
        refreshTaskRemindersOnActivate?.();
      }
    },
  });
  viewManager.registerView('dashboard', { el: document.getElementById('view-dashboard') });
  viewManager.registerView('wordflow', { el: document.getElementById('view-wordflow'), mount: mountWordApp });
  viewManager.registerView('noteflow', { el: document.getElementById('view-noteflow'), mount: mountNotesApp });
  viewManager.registerView('boardflow', { el: document.getElementById('view-boardflow'), mount: mountWhiteboardApp });
  viewManager.registerView('taskflow', { el: document.getElementById('view-taskflow'), mount: mountTasksApp });
  registerShellNavigator((viewKey) => viewManager.switchTo(viewKey));
  registerShellCloser((viewKey) => viewManager.closeView(viewKey));

  appSwitcher = createAppSwitcher({
    appIcons: APP_ICONS,
    onSwitch: (viewKey) => viewManager.switchTo(viewKey),
    onClose: (appKey) => quitTarget(appKey),
    getActiveView: () => viewManager.getActiveView(),
    getRunningStates: () => viewManager.getRunningStates(),
  });
  appSwitcher.sync(viewManager.getActiveView(), viewManager.getRunningStates());
  initFlowSelectionDrag({ getActiveView: () => viewManager.getActiveView() });

  async function launchTarget(target, actionPayload = null) {
    try {
      if (actionPayload) {
        await sendFlowHandoff(target, actionPayload);
      } else {
        await viewManager.switchTo(target);
      }
    } catch {
      showToast(`Could not open ${target}`);
    }
  }

  async function quitTarget(target) {
    try {
      viewManager.closeView(target);
      const label =
        target === 'wordflow'
          ? 'WordFlow'
          : target === 'boardflow'
            ? 'BoardFlow'
            : target === 'taskflow'
              ? 'TaskFlow'
              : 'NoteFlow';
      showToast(`Closed ${label} view`);
    } catch {
      showToast(`Could not close ${target}`);
    }
  }

  async function refreshRunningApps() {
    updateRunningAppCards(viewManager.getRunningStates());
  }

  let filteredRecentsCache = [];
  let filteredTemplatesCache = [];

  function setHoverHighlight(appKey) {
    document.querySelectorAll('.app-card[data-app]').forEach((card) => {
      card.classList.toggle('is-hover-highlight', Boolean(appKey && card.dataset.app === appKey));
    });
  }

  const recentActions = createRecentActionsController({
    onRemoveRecent: (doc) => {
      if (suiteIndex.recents && Array.isArray(suiteIndex.recents[doc.app])) {
        suiteIndex.recents[doc.app] = suiteIndex.recents[doc.app].filter((d) => d.path !== doc.path);
      }
    },
    onChanged: () => {
      renderSuiteLists();
      if (allRecentsModalEl?.classList.contains('is-open')) {
        setAllRecentsOpen(true);
      }
    },
  });

  function createRecentRow(doc, onBeforeOpen) {
    const row = document.createElement('div');
    row.className = 'recent-doc-row';
    row.setAttribute('role', 'listitem');

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'recent-doc-item';
    btn.title = doc.path;
    btn.addEventListener('click', () => {
      onBeforeOpen?.();
      launchTarget(doc.app, { kind: 'open-file', path: doc.path });
    });

    const info = document.createElement('span');
    info.className = 'recent-doc-info';
    const nameEl = document.createElement('span');
    nameEl.className = 'recent-doc-name';
    nameEl.textContent = doc.name || doc.path;
    const pathEl = document.createElement('span');
    pathEl.className = 'recent-doc-path';
    pathEl.textContent = getDirName(doc.path);
    info.append(nameEl, pathEl);

    const meta = document.createElement('span');
    meta.className = 'recent-doc-meta';
    const modeEl = document.createElement('span');
    modeEl.className = 'recent-doc-mode';
    modeEl.textContent =
      doc.app === 'boardflow'
        ? 'BOARD'
        : doc.app === 'noteflow'
          ? 'NOTE'
          : (doc.mode || 'DOCX').toUpperCase();
    const sizeEl = document.createElement('span');
    sizeEl.textContent = formatSize(doc.size);
    const dateEl = document.createElement('span');
    dateEl.textContent = formatDate(doc.lastOpened || doc.modifiedAt || doc.openedAt);
    meta.append(modeEl, sizeEl, dateEl);

    btn.append(info, meta);

    row.append(btn, recentActions.createRowMenu(doc));
    row.addEventListener('mouseenter', () => setHoverHighlight(doc.app));
    row.addEventListener('mouseleave', () => setHoverHighlight(null));
    return row;
  }

  const templateActions = createTemplateActionsController({
    onTemplatesChanged: () => {
      renderSuiteLists();
      if (allTemplatesModalEl?.classList.contains('is-open')) {
        setAllTemplatesOpen(true);
      }
    },
    onOpenTemplate: (tpl) => {
      if (allTemplatesModalEl?.classList.contains('is-open')) {
        setAllTemplatesOpen(false);
      }
      launchTarget(tpl.app, { kind: 'new-template', template: tpl });
    },
  });

  function createTemplateCard(tpl, onBeforeSelect) {
    const card = document.createElement('div');
    card.className = 'recent-template-card';
    card.setAttribute('role', 'button');
    card.tabIndex = 0;

    const thumb = document.createElement('div');
    thumb.className = 'recent-template-thumb';
    thumb.setAttribute('aria-hidden', 'true');
    const appMark = document.createElement('img');
    appMark.className = 'brand-mark recent-template-app-mark';
    appMark.dataset.app = tpl.app;
    appMark.src = APP_ICONS[tpl.app] || wordflowIcon;
    appMark.alt = '';
    thumb.appendChild(appMark);
    if (tpl.app === 'boardflow') {
      const svg = createBoardTemplatePreviewSvg(tpl.shapes);
      if (svg) thumb.appendChild(svg);
      else {
        thumb.classList.add('is-blank');
        thumb.appendChild(createIconPlaceholder('layout-template', 'lucide-md'));
      }
    } else if (tpl.html || tpl.content) {
      const previewDoc = document.createElement('div');
      previewDoc.className = 'recent-template-preview-doc';
      previewDoc.innerHTML = tpl.html || `<pre>${tpl.content}</pre>`;
      thumb.appendChild(previewDoc);
    } else {
      thumb.classList.add('is-blank');
      thumb.appendChild(createIconPlaceholder('file-text', 'lucide-md'));
    }

    const footerRow = document.createElement('div');
    footerRow.className = 'recent-template-footer';

    const textWrap = document.createElement('span');
    textWrap.className = 'recent-template-text';
    const titleEl = document.createElement('span');
    titleEl.className = 'recent-template-title';
    titleEl.textContent = tpl.title;
    const descEl = document.createElement('span');
    descEl.className = 'recent-template-desc';
    descEl.textContent = tpl.desc || (tpl.app === 'boardflow' ? 'BoardFlow template' : 'WordFlow template');
    textWrap.append(titleEl, descEl);

    footerRow.append(textWrap, templateActions.createCardMenu(tpl));
    card.append(thumb, footerRow);
    card.addEventListener('mouseenter', () => setHoverHighlight(tpl.app));
    card.addEventListener('mouseleave', () => setHoverHighlight(null));
    card.addEventListener('click', (event) => {
      if (event.target.closest('.recent-template-menu-wrap')) return;
      onBeforeSelect?.();
      launchTarget(tpl.app, { kind: 'new-template', template: tpl });
    });
    card.addEventListener('keydown', (event) => {
      if (event.target.closest('.recent-template-menu-wrap')) return;
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        onBeforeSelect?.();
        launchTarget(tpl.app, { kind: 'new-template', template: tpl });
      }
    });
    return card;
  }

  const allRecentsModalEl = document.getElementById('all-recents-modal');
  const allRecentsBackdropEl = document.getElementById('all-recents-modal-backdrop');
  const allRecentsListEl = document.getElementById('all-recents-list');
  const allTemplatesModalEl = document.getElementById('all-templates-modal');
  const allTemplatesBackdropEl = document.getElementById('all-templates-modal-backdrop');
  const allTemplatesGridEl = document.getElementById('all-templates-grid');

  function setAllRecentsOpen(isOpen) {
    if (!allRecentsModalEl) return;
    if (isOpen && allRecentsListEl) {
      allRecentsListEl.innerHTML = '';
      filteredRecentsCache.forEach((doc) => {
        allRecentsListEl.appendChild(createRecentRow(doc, () => setAllRecentsOpen(false)));
      });
      initIcons(allRecentsListEl);
    }
    allRecentsModalEl.classList.toggle('is-open', isOpen);
    allRecentsBackdropEl?.classList.toggle('is-open', isOpen);
    allRecentsModalEl.setAttribute('aria-hidden', String(!isOpen));
    allRecentsBackdropEl?.setAttribute('aria-hidden', String(!isOpen));
  }

  function setAllTemplatesOpen(isOpen) {
    if (!allTemplatesModalEl) return;
    if (isOpen && allTemplatesGridEl) {
      allTemplatesGridEl.innerHTML = '';
      filteredTemplatesCache.forEach((tpl) => {
        allTemplatesGridEl.appendChild(createTemplateCard(tpl, () => setAllTemplatesOpen(false)));
      });
      initIcons(allTemplatesGridEl);
    }
    allTemplatesModalEl.classList.toggle('is-open', isOpen);
    allTemplatesBackdropEl?.classList.toggle('is-open', isOpen);
    allTemplatesModalEl.setAttribute('aria-hidden', String(!isOpen));
    allTemplatesBackdropEl?.setAttribute('aria-hidden', String(!isOpen));
  }

  document.getElementById('btn-more-recents')?.addEventListener('click', () => setAllRecentsOpen(true));
  document.getElementById('btn-close-all-recents')?.addEventListener('click', () => setAllRecentsOpen(false));
  document.getElementById('btn-done-all-recents')?.addEventListener('click', () => setAllRecentsOpen(false));
  allRecentsBackdropEl?.addEventListener('click', () => setAllRecentsOpen(false));

  document.getElementById('btn-more-templates')?.addEventListener('click', () => setAllTemplatesOpen(true));
  document.getElementById('btn-close-all-templates')?.addEventListener('click', () => setAllTemplatesOpen(false));
  document.getElementById('btn-done-all-templates')?.addEventListener('click', () => setAllTemplatesOpen(false));
  allTemplatesBackdropEl?.addEventListener('click', () => setAllTemplatesOpen(false));

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (allRecentsModalEl?.classList.contains('is-open')) setAllRecentsOpen(false);
      if (allTemplatesModalEl?.classList.contains('is-open')) setAllTemplatesOpen(false);
    }
  });

  function renderSuiteLists() {
    const recentWrapEl = document.getElementById('recent-list-wrap');
    const recentsMoreRowEl = document.getElementById('recents-more-row');
    const recentsMoreBtnEl = document.getElementById('btn-more-recents');
    const countEl = document.getElementById('recent-docs-count');
    const templatesGridEl = document.getElementById('templates-grid');
    const templatesMoreRowEl = document.getElementById('templates-more-row');
    const templatesMoreBtnEl = document.getElementById('btn-more-templates');

    const storeWfRecents = getRecentDocuments('word');
    const storeBfRecents = getRecentDocuments('board');
    const wfSourceRecents = storeWfRecents.length > 0 ? storeWfRecents : (suiteIndex.recents?.wordflow || []);
    const bfSourceRecents = storeBfRecents.length > 0 ? storeBfRecents : (suiteIndex.recents?.boardflow || []);
    const wfRecents = wfSourceRecents.map((d) => ({ ...d, app: 'wordflow' }));
    const bfRecents = bfSourceRecents.map((d) => ({ ...d, app: 'boardflow' }));
    let merged = [...wfRecents, ...bfRecents];
    if (currentFilter !== 'all') {
      merged = merged.filter((item) => item.app === currentFilter);
    }
    merged.sort((a, b) => {
      const ta = new Date(a.lastOpened || a.modifiedAt || a.openedAt || 0).getTime() || 0;
      const tb = new Date(b.lastOpened || b.modifiedAt || b.openedAt || 0).getTime() || 0;
      return tb - ta;
    });
    filteredRecentsCache = merged;

    if (countEl) {
      countEl.textContent = `${merged.length} ${merged.length === 1 ? 'item' : 'items'}`;
    }

    if (recentWrapEl) {
      recentWrapEl.innerHTML = '';
      if (merged.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'recent-docs-empty';
        empty.textContent = 'No recent documents or boards yet.';
        recentWrapEl.appendChild(empty);
        if (recentsMoreRowEl) recentsMoreRowEl.hidden = true;
      } else {
        const list = document.createElement('div');
        list.className = 'recent-docs-list';
        list.setAttribute('role', 'list');
        merged.slice(0, 5).forEach((doc) => list.appendChild(createRecentRow(doc)));
        recentWrapEl.appendChild(list);
        initIcons(recentWrapEl);
        if (recentsMoreRowEl && recentsMoreBtnEl) {
          recentsMoreRowEl.hidden = false;
          recentsMoreBtnEl.textContent = merged.length > 5 ? `More… (${merged.length})` : 'More…';
        }
      }
    }

    if (templatesGridEl) {
      templatesGridEl.innerHTML = '';
      const storeWf = getCustomTemplates('word');
      const storeBf = getCustomTemplates('board');
      const wfSource = storeWf.length > 0 ? storeWf : (suiteIndex.templates?.wordflow || []);
      const bfSource = storeBf.length > 0 ? storeBf : (suiteIndex.templates?.boardflow || []);
      const wfCustom = wfSource.map((t) => ({ ...t, app: 'wordflow', isCustom: true }));
      const bfCustom = bfSource.map((t) => ({ ...t, app: 'boardflow', isCustom: true }));
      let allTemplates = [...STARTER_TEMPLATES, ...wfCustom, ...bfCustom];
      if (currentFilter !== 'all') {
        allTemplates = allTemplates.filter((t) => t.app === currentFilter);
      }
      filteredTemplatesCache = allTemplates;
      allTemplates.slice(0, 4).forEach((tpl) => {
        templatesGridEl.appendChild(createTemplateCard(tpl));
      });
      initIcons(templatesGridEl);
      if (templatesMoreRowEl && templatesMoreBtnEl) {
        templatesMoreRowEl.hidden = allTemplates.length === 0;
        templatesMoreBtnEl.textContent =
          allTemplates.length > 4 ? `More… (${allTemplates.length})` : 'More…';
      }
    }

    const titleEl = document.querySelector('.recent-docs-title');
    if (titleEl) {
      titleEl.textContent =
        currentFilter === 'wordflow'
          ? 'Recent Documents'
          : currentFilter === 'boardflow'
            ? 'Recent Boards'
            : currentFilter === 'noteflow'
              ? 'Recent Notes'
              : 'Recent Work';
    }

    const actionsEl = document.getElementById('recent-docs-actions');
    if (actionsEl) {
      actionsEl.innerHTML = '';
      if (currentFilter === 'wordflow') {
        const newSplitWrap = document.createElement('div');
        newSplitWrap.className = 'recent-new-split';

        const newDocBtn = document.createElement('button');
        newDocBtn.type = 'button';
        newDocBtn.className = 'recent-docs-action-btn is-primary recent-new-split-main';
        newDocBtn.textContent = 'New Document';
        newDocBtn.addEventListener('click', () => launchTarget('wordflow', { kind: 'new-document' }));

        const newToggleBtn = document.createElement('button');
        newToggleBtn.type = 'button';
        newToggleBtn.className = 'recent-docs-action-btn is-primary recent-new-split-toggle';
        newToggleBtn.title = 'Choose document mode';
        newToggleBtn.setAttribute('aria-label', 'Choose document mode');
        newToggleBtn.setAttribute('aria-haspopup', 'menu');
        newToggleBtn.setAttribute('aria-expanded', 'false');
        newToggleBtn.appendChild(createIconPlaceholder('chevron-down', 'lucide-xs'));

        const newModePopover = document.createElement('div');
        newModePopover.className = 'recent-new-popover';
        newModePopover.setAttribute('role', 'menu');
        newModePopover.setAttribute('aria-label', 'New document mode');

        [
          { mode: 'docx', label: '.docx (Word)' },
          { mode: 'md', label: '.md (Markdown)' },
          { mode: 'html', label: '.html (HTML)' },
          { mode: 'txt', label: '.txt (Plain Text)' },
        ].forEach(({ mode, label }) => {
          const modeItem = document.createElement('button');
          modeItem.type = 'button';
          modeItem.className = 'recent-new-menu-item';
          modeItem.setAttribute('role', 'menuitem');
          modeItem.textContent = label;
          modeItem.addEventListener('click', () => {
            newModePopover.classList.remove('is-open');
            newToggleBtn.setAttribute('aria-expanded', 'false');
            launchTarget('wordflow', { kind: 'new-document', mode });
          });
          newModePopover.appendChild(modeItem);
        });

        newToggleBtn.addEventListener('click', (event) => {
          event.stopPropagation();
          const willOpen = !newModePopover.classList.contains('is-open');
          newModePopover.classList.toggle('is-open', willOpen);
          newToggleBtn.setAttribute('aria-expanded', String(willOpen));
        });

        newSplitWrap.append(newDocBtn, newToggleBtn, newModePopover);
        actionsEl.appendChild(newSplitWrap);
      }
      if (currentFilter === 'boardflow') {
        const newBoardBtn = document.createElement('button');
        newBoardBtn.type = 'button';
        newBoardBtn.className = 'recent-docs-action-btn is-primary';
        newBoardBtn.textContent = 'New Board';
        newBoardBtn.addEventListener('click', () => launchTarget('boardflow', { kind: 'new-document' }));
        actionsEl.appendChild(newBoardBtn);
      }
      if (currentFilter === 'noteflow') {
        const newNoteBtn = document.createElement('button');
        newNoteBtn.type = 'button';
        newNoteBtn.className = 'recent-docs-action-btn is-primary';
        newNoteBtn.textContent = 'New Note';
        newNoteBtn.addEventListener('click', () => launchTarget('noteflow', { kind: 'new-document' }));
        actionsEl.appendChild(newNoteBtn);
      }
      const openBtn = document.createElement('button');
      openBtn.type = 'button';
      openBtn.className = 'recent-docs-action-btn';
      openBtn.textContent = currentFilter === 'boardflow' ? 'Open Board…' : 'Open File…';
      openBtn.addEventListener('click', () => {
        if (currentFilter === 'wordflow') {
          pickAndOpen([{ name: 'Documents', extensions: ['docx', 'md', 'html', 'htm', 'txt'] }], 'wordflow');
        } else if (currentFilter === 'boardflow') {
          pickAndOpen([{ name: 'BoardFlow Board', extensions: ['board', 'json'] }], 'boardflow');
        } else {
          pickAndOpen([{ name: 'Flow Suite Files', extensions: ['docx', 'md', 'html', 'htm', 'txt', 'board'] }]);
        }
      });
      actionsEl.appendChild(openBtn);
    }

    initIcons();
  }

  async function refreshIndex() {
    try {
      const raw = await invoke('read_flow_suite_index');
      if (raw) suiteIndex = JSON.parse(raw);
    } catch {
      // Ignore outside Tauri
    }
    renderSuiteLists();
    await refreshRunningApps();
  }

  function setFilter(nextFilter) {
    currentFilter = nextFilter;
    document.querySelectorAll('.pill-filter-btn').forEach((btn) => {
      const active = btn.dataset.filter === currentFilter;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    document.querySelectorAll('.app-card[data-app]').forEach((card) => {
      const selected = card.dataset.app === currentFilter;
      card.classList.toggle('is-selected', selected);
      card.setAttribute('aria-pressed', String(selected));
    });
    const allBtn = document.getElementById('btn-filter-all');
    if (allBtn) {
      allBtn.classList.toggle('is-active', currentFilter === 'all');
    }
    renderSuiteLists();
  }

  document.getElementById('btn-filter-all')?.addEventListener('click', () => setFilter('all'));

  document.querySelector('.dash-workspace')?.addEventListener('click', (e) => {
    if (currentFilter === 'all') return;
    if (
      e.target.closest(
        '.app-card, button, a, input, select, .recent-doc-row, .recent-template-card, .recent-new-split'
      )
    ) {
      return;
    }
    setFilter('all');
  });

  document.querySelectorAll('.pill-filter-btn').forEach((btn) => {
    btn.addEventListener('click', () => setFilter(btn.dataset.filter || 'all'));
  });

  document.querySelectorAll('.app-card[data-app]').forEach((card) => {
    const toggle = () => {
      const appKey = card.dataset.app;
      if (appKey === 'noteflow' || appKey === 'taskflow') {
        launchTarget(appKey);
        return;
      }
      setFilter(currentFilter === appKey ? 'all' : appKey);
    };
    card.addEventListener('click', toggle);
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        toggle();
      }
    });
  });

  function closeAppCardMenus() {
    document.querySelectorAll('.app-card-menu-popover.is-open').forEach((p) => p.classList.remove('is-open'));
    document.querySelectorAll('.app-card-menu-btn[aria-expanded="true"]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
  }

  document.querySelectorAll('.app-card-menu-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const wrap = btn.closest('.app-card-menu-wrap');
      const popover = wrap?.querySelector('.app-card-menu-popover');
      const willOpen = !popover?.classList.contains('is-open');
      closeAppCardMenus();
      if (willOpen && popover) {
        popover.classList.add('is-open');
        btn.setAttribute('aria-expanded', 'true');
      }
    });
  });

  document.querySelectorAll('[data-app-switch]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const target = btn.dataset.appSwitch;
      if (target) launchTarget(target);
    });
  });

  document.getElementById('btn-refresh')?.addEventListener('click', refreshIndex);
  document.getElementById('btn-quit-wordflow')?.addEventListener('click', (e) => {
    e.stopPropagation();
    closeAppCardMenus();
    quitTarget('wordflow');
  });
  document.getElementById('btn-quit-boardflow')?.addEventListener('click', (e) => {
    e.stopPropagation();
    closeAppCardMenus();
    quitTarget('boardflow');
  });
  document.getElementById('btn-quit-noteflow')?.addEventListener('click', (e) => {
    e.stopPropagation();
    closeAppCardMenus();
    quitTarget('noteflow');
  });
  document.getElementById('btn-quit-taskflow')?.addEventListener('click', (e) => {
    e.stopPropagation();
    closeAppCardMenus();
    quitTarget('taskflow');
  });

  async function pickAndOpen(filters, forcedApp = null) {
    const selected = await open({ multiple: false, filters });
    if (!selected) return;
    const path = typeof selected === 'string' ? selected : selected.path;
    if (!path) return;
    const isBoard = forcedApp === 'boardflow' || /\.board$/i.test(path);
    launchTarget(isBoard ? 'boardflow' : 'wordflow', { kind: 'open-file', path });
  }

  document.getElementById('btn-open-any')?.addEventListener('click', () =>
    pickAndOpen([{ name: 'Flow Suite Files', extensions: ['docx', 'md', 'html', 'htm', 'txt', 'board'] }])
  );

  document.addEventListener('mousedown', (event) => {
    if (!event.target.closest('.recent-new-split')) {
      document.querySelectorAll('.recent-new-popover.is-open').forEach((p) => p.classList.remove('is-open'));
      document.querySelectorAll('.recent-new-split-toggle[aria-expanded="true"]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
    }
    if (!event.target.closest('.app-card-menu-wrap')) {
      closeAppCardMenus();
    }
  });

  const firedReminderKeys = new Set();

  function formatLocalDateTimeInput(ts) {
    const d = new Date(ts);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function removeReminderBanner(noteId) {
    const stack = document.getElementById('reminder-banner-stack');
    if (!stack) return;
    stack.querySelectorAll(`.reminder-banner[data-note-id="${noteId}"]`).forEach((el) => el.remove());
    if (stack.children.length === 0) {
      stack.hidden = true;
    }
  }

  function showReminderBanner(note) {
    const stack = document.getElementById('reminder-banner-stack');
    if (!stack || !note?.id) return;
    removeReminderBanner(note.id);

    const title = note.title?.trim() || 'Untitled Note';
    const banner = document.createElement('div');
    banner.className = 'reminder-banner';
    banner.dataset.noteId = note.id;

    const info = document.createElement('div');
    info.className = 'reminder-banner-info';

    const iconWrap = document.createElement('span');
    iconWrap.className = 'reminder-banner-icon';
    iconWrap.appendChild(createIconPlaceholder('bell', 'lucide-xs'));

    const textWrap = document.createElement('div');
    textWrap.className = 'reminder-banner-text';

    const titleEl = document.createElement('span');
    titleEl.className = 'reminder-banner-title';
    titleEl.textContent = `NoteFlow Reminder: ${title}`;

    const timeEl = document.createElement('span');
    timeEl.className = 'reminder-banner-time';
    timeEl.textContent = `Scheduled for ${formatDate(note.reminderAt)}`;

    textWrap.append(titleEl, timeEl);
    info.append(iconWrap, textWrap);

    const actions = document.createElement('div');
    actions.className = 'reminder-banner-actions';

    const openBtn = document.createElement('button');
    openBtn.type = 'button';
    openBtn.className = 'reminder-banner-btn is-primary';
    openBtn.textContent = 'Open Note';
    openBtn.addEventListener('click', () => {
      removeReminderBanner(note.id);
      launchTarget('noteflow', { kind: 'open-file', path: `noteflow://${note.id}` });
    });

    const snoozeBtn = document.createElement('button');
    snoozeBtn.type = 'button';
    snoozeBtn.className = 'reminder-banner-btn';
    snoozeBtn.textContent = 'Snooze 10m';
    snoozeBtn.addEventListener('click', async () => {
      removeReminderBanner(note.id);
      const nextReminder = formatLocalDateTimeInput(Date.now() + 10 * 60 * 1000);
      try {
        await invoke('update_noteflow_reminder', {
          id: note.id,
          reminderAt: nextReminder,
          reminderFiredFor: null,
        });
        showToast('Reminder snoozed for 10 minutes');
      } catch {
        showToast('Could not snooze reminder');
      }
    });

    const dismissBtn = document.createElement('button');
    dismissBtn.type = 'button';
    dismissBtn.className = 'reminder-banner-dismiss';
    dismissBtn.title = 'Dismiss reminder';
    dismissBtn.setAttribute('aria-label', 'Dismiss reminder');
    dismissBtn.appendChild(createIconPlaceholder('x', 'lucide-xs'));
    dismissBtn.addEventListener('click', () => removeReminderBanner(note.id));

    actions.append(openBtn, snoozeBtn, dismissBtn);
    banner.append(info, actions);
    stack.appendChild(banner);
    stack.hidden = false;
    initIcons(banner);
  }

  let remindersCheckInFlight = false;
  let reminderFailures = 0;
  let nextReminderCheckAt = 0;

  async function checkNoteFlowReminders(force = false) {
    if (remindersCheckInFlight) return;
    const nowMs = Date.now();
    if (!force && nowMs < nextReminderCheckAt) return;
    remindersCheckInFlight = true;
    try {
      const rawList = await invoke('list_noteflow_notes');
      reminderFailures = 0;
      nextReminderCheckAt = Date.now() + 15000;
      const now = Date.now();
      for (const raw of rawList || []) {
        let note;
        try {
          note = JSON.parse(raw);
        } catch {
          continue;
        }
        if (!note?.id || !note.reminderAt) continue;
        const dueMs = new Date(note.reminderAt).getTime();
        if (Number.isNaN(dueMs) || dueMs > now) continue;

        const key = `${note.id}::${note.reminderAt}`;
        if (note.reminderFiredFor === note.reminderAt || firedReminderKeys.has(key)) {
          continue;
        }

        firedReminderKeys.add(key);
        showReminderBanner(note);

        const title = note.title?.trim() || 'Untitled Note';
        invoke('send_system_notification', {
          title: 'NoteFlow Reminder',
          body: title,
        }).catch(() => {});

        invoke('update_noteflow_reminder', {
          id: note.id,
          reminderAt: note.reminderAt,
          reminderFiredFor: note.reminderAt,
        }).catch(() => {});
      }
    } catch {
      reminderFailures = Math.min(reminderFailures + 1, 5);
      const backoffMs = Math.min(300000, 60000 * Math.pow(2, reminderFailures - 1));
      nextReminderCheckAt = Date.now() + backoffMs;
    } finally {
      remindersCheckInFlight = false;
    }
  }

  const dismissedTaskKeys = new Set();

  function syncTaskReminderBanners(dueItems) {
    const stack = document.getElementById('reminder-banner-stack');
    if (!stack) return;

    const activeKeys = new Set(dueItems.map((item) => `${item.projectId}::${item.taskId}`));
    stack.querySelectorAll('.reminder-banner[data-task-key]').forEach((el) => {
      if (!activeKeys.has(el.dataset.taskKey)) {
        el.remove();
      }
    });

    for (const item of dueItems) {
      const key = `${item.projectId}::${item.taskId}`;
      if (dismissedTaskKeys.has(key)) continue;
      const existing = Array.from(stack.querySelectorAll('.reminder-banner[data-task-key]')).some(
        (el) => el.dataset.taskKey === key
      );
      if (existing) continue;

      const banner = document.createElement('div');
      banner.className = 'reminder-banner';
      if (item.status === 'overdue') banner.classList.add('is-overdue');
      banner.dataset.taskKey = key;

      const info = document.createElement('div');
      info.className = 'reminder-banner-info';

      const iconWrap = document.createElement('span');
      iconWrap.className = 'reminder-banner-icon';
      iconWrap.appendChild(createIconPlaceholder('check-square', 'lucide-xs'));

      const textWrap = document.createElement('div');
      textWrap.className = 'reminder-banner-text';

      const titleEl = document.createElement('span');
      titleEl.className = 'reminder-banner-title';
      titleEl.textContent =
        item.status === 'overdue'
          ? `TaskFlow Overdue: ${item.taskTitle}`
          : `TaskFlow Due Today: ${item.taskTitle}`;

      const timeEl = document.createElement('span');
      timeEl.className = 'reminder-banner-time';
      timeEl.textContent = `${item.projectTitle} • Due ${item.dueDate}`;

      textWrap.append(titleEl, timeEl);
      info.append(iconWrap, textWrap);

      const actions = document.createElement('div');
      actions.className = 'reminder-banner-actions';

      const openBtn = document.createElement('button');
      openBtn.type = 'button';
      openBtn.className = 'reminder-banner-btn is-primary';
      openBtn.textContent = 'Open Task';
      openBtn.addEventListener('click', () => {
        launchTarget('taskflow', {
          kind: 'open-task',
          projectId: item.projectId,
          taskId: item.taskId,
        });
      });

      const dismissBtn = document.createElement('button');
      dismissBtn.type = 'button';
      dismissBtn.className = 'reminder-banner-dismiss';
      dismissBtn.title = 'Dismiss task reminder';
      dismissBtn.setAttribute('aria-label', 'Dismiss task reminder');
      dismissBtn.appendChild(createIconPlaceholder('x', 'lucide-xs'));
      dismissBtn.addEventListener('click', () => {
        dismissedTaskKeys.add(key);
        banner.remove();
        if (stack.children.length === 0) stack.hidden = true;
      });

      actions.append(openBtn, dismissBtn);
      banner.append(info, actions);
      stack.appendChild(banner);
      initIcons(banner);
    }

    stack.hidden = stack.children.length === 0;
  }

  let taskRemindersInFlight = false;
  async function checkTaskFlowReminders() {
    if (taskRemindersInFlight) return;
    taskRemindersInFlight = true;
    try {
      const rawList = await invoke('list_task_projects');
      const parsed = [];
      for (const raw of rawList || []) {
        try {
          parsed.push(JSON.parse(raw));
        } catch {
          // Ignore malformed project JSON
        }
      }
      const dueItems = collectDueTasks(parsed);
      syncTaskReminderBanners(dueItems);
    } catch {
      // Ignore outside Tauri
    } finally {
      taskRemindersInFlight = false;
    }
  }
  refreshTaskRemindersOnActivate = checkTaskFlowReminders;

  setFilter(currentFilter);
  await refreshIndex();
  await checkNoteFlowReminders(true);
  await checkTaskFlowReminders();

  window.addEventListener('focus', () => {
    refreshIndex();
    checkNoteFlowReminders(true);
    checkTaskFlowReminders();
  });
  window.setInterval(() => {
    if (document.hasFocus()) refreshRunningApps();
  }, 4000);
  window.setInterval(() => {
    checkNoteFlowReminders(false);
    checkTaskFlowReminders();
  }, 15000);
}

const SPLASH_MIN_DURATION_MS = 2000;

document.addEventListener('DOMContentLoaded', async () => {
  const startedAt = performance.now();
  try {
    await initApp();
  } finally {
    const remainingMs = SPLASH_MIN_DURATION_MS - (performance.now() - startedAt);
    if (remainingMs > 0) {
      await new Promise((resolve) => window.setTimeout(resolve, remainingMs));
    }
    invoke('close_splashscreen').catch(() => {});
  }
});
