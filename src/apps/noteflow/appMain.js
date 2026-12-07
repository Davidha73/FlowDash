import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { initNoteImageDrop } from './modules/noteMedia.js';
import { initNoteLinksOverlay } from './modules/noteLinksOverlay.js';
import { initCardMenuController } from './modules/cardMenu.js';
import { initNoteTableTools } from './modules/noteTable.js';
import { initTodoDuePicker, isDueDateOverdue, syncTodoOverdueStates } from './modules/todoDuePicker.js';
import { initTagAutocomplete } from './modules/tagAutocomplete.js';
import { initNoteTextFormat } from './modules/noteTextFormat.js';
import { initNoteExternalLinks } from './modules/noteExternalLinks.js';
import { initNoteImageResize } from './modules/noteImageResize.js';
import {
  isNotebookLocked,
  isNotebookProtected,
  isNotebookUnlocked,
  lockNotebookSession,
  openNotebookLockModal,
  removeNotebookPassword,
  setNotebookPassword,
  unlockNotebookWithPassword,
} from './modules/notebookLock.js';
import { addWordToDictionary, checkGrammar } from '../../shared/proofingService.js';
import { openSharedTextContextMenu } from '../../shared/contextMenu.js';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { open } from '@tauri-apps/plugin-dialog';
import { refreshIcons } from '../../shared/icons.js';
import {
  clearGrammarHighlights,
  getIssueAtPoint,
  repositionGrammarHighlights,
  updateGrammarHighlights,
} from '../../shared/grammarHighlights.js';
import { loadSettings, getSettings, updateSettings } from '../../shared/settingsStore.js';
import {
  applyFontSizeSetting,
  applyThemeSetting,
  initSettingsDrawer,
} from './modules/settingsDrawer.js';
import { closeFlowApp, returnToFlowSuite, 
  attachFlowPointerDrag,
  openSuiteDocument,

  sendFlowHandoff,
  showFlowToast,
  startFlowHandoffListener,
} from '../../shared/flowLink.js';
import {
  addNotebook,
  extractNoteSummary,
  generateNoteId,
  getAllTags,
  getBacklinksForNote,
  getNotebooksWithCounts,
  getNoteById,
  getNotes,
  loadAllNotes,
  noteToBoardFlowShapes,
  noteToPlainText,
  removeNote,
  removeNotebook,
  renameNotebook,
  reprocessNotebookNotes,
  toggleCheckItemOnNote,
  upsertNote,
} from './modules/notesStore.js';
import { startNotesSyncWatcher } from './modules/notesSyncWatcher.js';


let activeFilter = 'all';
let activeTag = null;
let activeNotebook = null;
let searchQuery = '';
let activeNoteId = null;
let noteSaveTimer = null;
let liveProofTimer = null;
let reminderPollTimer = null;
let linksOverlay = null;
let pendingDeleteNoteId = null;
let pendingDeleteNotebook = null;
let cardMenuController = null;
const firedReminderKeys = new Set();
let suiteRecentsCache = { wordflow: [], boardflow: [] };

const el = {};
function hydrateElRefs() {
  Object.assign(el, {
    switchDashBtn: document.getElementById('nf-btn-switch-flowsuite'),
    settingsBtn: document.getElementById('nf-btn-settings'),
    toggleSidebarBtn: document.getElementById('nf-btn-toggle-sidebar'),
    notebooksSidebar: document.getElementById('nf-notebooks-sidebar'),
    notebookAllBtn: document.getElementById('nf-btn-notebook-all'),
    sidebarAllCount: document.getElementById('nf-sidebar-all-count'),
    addNotebookBtn: document.getElementById('nf-btn-add-notebook'),
    newNotebookForm: document.getElementById('nf-new-notebook-form'),
    newNotebookInput: document.getElementById('nf-new-notebook-input'),
    notebooksList: document.getElementById('nf-notebooks-list'),
    searchInput: document.getElementById('nf-notes-search-input'),
    todayJournalBtn: document.getElementById('nf-btn-today-journal'),
    newNoteBtn: document.getElementById('nf-btn-new-note'),
    closeAppBtn: document.getElementById('nf-btn-close-app'),
    captureCard: document.getElementById('nf-quick-capture'),
    captureTitle: document.getElementById('nf-quick-capture-title'),
    captureBody: document.getElementById('nf-quick-capture-body'),
    quickChecklistBtn: document.getElementById('nf-btn-quick-checklist'),
    quickTodoBtn: document.getElementById('nf-btn-quick-todo'),
    quickSaveBtn: document.getElementById('nf-btn-quick-save'),
    coreFilterPills: document.getElementById('nf-core-filter-pills'),
    tagFilterPills: document.getElementById('nf-tag-filter-pills'),
    notesCountLabel: document.getElementById('nf-notes-count-label'),
    reminderBannerStack: document.getElementById('nf-reminder-banner-stack'),
    notesGrid: document.getElementById('nf-notes-grid'),
    notesSummaryView: document.getElementById('nf-notes-summary-view'),
    notesEmpty: document.getElementById('nf-notes-empty'),
    modalBackdrop: document.getElementById('nf-note-modal-backdrop'),
    noteModal: document.getElementById('nf-note-modal'),
    noteTitleInput: document.getElementById('nf-note-title-input'),
    notePinBtn: document.getElementById('nf-btn-note-pin'),
    noteReminderBtn: document.getElementById('nf-btn-note-reminder'),
    reminderPopover: document.getElementById('nf-reminder-popover'),
    reminderInput: document.getElementById('nf-note-reminder-input'),
    clearReminderBtn: document.getElementById('nf-btn-clear-reminder'),
    saveReminderBtn: document.getElementById('nf-btn-save-reminder'),
    noteSendBtn: document.getElementById('nf-btn-note-send'),
    sendAppPopover: document.getElementById('nf-send-app-popover'),
    sendWordFlowBtn: document.getElementById('nf-btn-note-send-wordflow'),
    sendBoardFlowBtn: document.getElementById('nf-btn-note-send-boardflow'),
    sendTaskFlowBtn: document.getElementById('nf-btn-note-send-taskflow'),
    deleteNoteBtn: document.getElementById('nf-btn-note-delete'),
    deleteConfirmBackdrop: document.getElementById('nf-delete-confirm-backdrop'),
    deleteConfirmTitle: document.getElementById('nf-delete-confirm-title'),
    deleteConfirmMessage: document.getElementById('nf-delete-confirm-message'),
    deleteConfirmCancelBtn: document.getElementById('nf-btn-delete-cancel'),
    deleteConfirmBtn: document.getElementById('nf-btn-delete-confirm'),
    closeNoteBtn: document.getElementById('nf-btn-note-close'),
    noteTagsList: document.getElementById('nf-note-tags-list'),
    noteNotebookSelect: document.getElementById('nf-note-notebook-select'),
    noteTagInput: document.getElementById('nf-note-tag-input'),
    noteReminderBadge: document.getElementById('nf-note-reminder-badge'),
    noteUpdatedLabel: document.getElementById('nf-note-updated-label'),
    noteToolbar: document.getElementById('nf-note-toolbar'),
    noteEditor: document.getElementById('nf-note-editor'),
    insertChecklistBtn: document.getElementById('nf-btn-insert-checklist'),
    insertTodoBtn: document.getElementById('nf-btn-insert-todo'),
    insertTableBtn: document.getElementById('nf-btn-insert-table'),
    insertImageBtn: document.getElementById('nf-btn-insert-image'),
    insertFileBtn: document.getElementById('nf-btn-insert-file'),
    insertLinkBtn: document.getElementById('nf-btn-insert-link'),
    checkWritingBtn: document.getElementById('nf-btn-check-writing'),
    linkPopover: document.getElementById('nf-link-autocomplete-popover'),
    linkPopoverList: document.getElementById('nf-link-autocomplete-list'),
    noteWritingBar: document.getElementById('nf-note-writing-bar'),
    noteLinksBar: document.getElementById('nf-note-links-bar'),
    backlinksFooter: document.getElementById('nf-note-backlinks'),
    toggleBacklinksBtn: document.getElementById('nf-btn-toggle-backlinks'),
    backlinksCountLabel: document.getElementById('nf-backlinks-count-label'),
    backlinksList: document.getElementById('nf-backlinks-list'),
  });
}

function formatRelativeTime(ts) {
  if (!ts) return '';
  const diff = Date.now() - ts;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(ts).toLocaleDateString();
}

function formatReminder(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatLocalDateTimeInput(ts) {
  const d = new Date(ts);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function removeReminderBanner(noteId) {
  if (!el.reminderBannerStack) return;
  el.reminderBannerStack
    .querySelectorAll(`.nf-reminder-banner[data-note-id="${noteId}"]`)
    .forEach((node) => node.remove());
  if (el.reminderBannerStack.children.length === 0) {
    el.reminderBannerStack.classList.add('hidden');
  }
}

function showReminderBanner(note) {
  if (!el.reminderBannerStack) return;
  removeReminderBanner(note.id);

  const title = note.title?.trim() || 'Untitled Note';
  const banner = document.createElement('div');
  banner.className = 'nf-reminder-banner';
  banner.dataset.noteId = note.id;

  const info = document.createElement('div');
  info.className = 'nf-reminder-banner-info';

  const iconWrap = document.createElement('span');
  iconWrap.className = 'nf-reminder-banner-icon';
  iconWrap.innerHTML = '<i data-lucide="bell"></i>';

  const textWrap = document.createElement('div');
  textWrap.className = 'nf-reminder-banner-text';

  const titleEl = document.createElement('span');
  titleEl.className = 'nf-reminder-banner-title';
  titleEl.textContent = `Reminder: ${title}`;

  const timeEl = document.createElement('span');
  timeEl.className = 'nf-reminder-banner-time';
  timeEl.textContent = `Scheduled for ${formatReminder(note.reminderAt)}`;

  textWrap.append(titleEl, timeEl);
  info.append(iconWrap, textWrap);

  const actions = document.createElement('div');
  actions.className = 'nf-reminder-banner-actions';

  const openBtn = document.createElement('button');
  openBtn.type = 'button';
  openBtn.className = 'nf-reminder-banner-btn is-primary';
  openBtn.textContent = 'Open';
  openBtn.addEventListener('click', () => {
    removeReminderBanner(note.id);
    if (getNoteById(note.id)) {
      openNoteModal(note.id);
    }
  });

  const snoozeBtn = document.createElement('button');
  snoozeBtn.type = 'button';
  snoozeBtn.className = 'nf-reminder-banner-btn';
  snoozeBtn.textContent = 'Snooze 10m';
  snoozeBtn.addEventListener('click', async () => {
    const current = getNoteById(note.id);
    removeReminderBanner(note.id);
    if (!current) return;
    const nextReminder = formatLocalDateTimeInput(Date.now() + 10 * 60 * 1000);
    await upsertNote({
      ...current,
      reminderAt: nextReminder,
      reminderFiredFor: null,
    });
    if (activeNoteId === current.id) {
      el.reminderInput.value = nextReminder;
      el.noteReminderBtn.classList.add('is-active');
      el.noteReminderBadge.textContent = `Reminder: ${formatReminder(nextReminder)}`;
      el.noteReminderBadge.classList.remove('hidden');
    }
    renderNotesGrid();
    showFlowToast('Snoozed for 10 minutes');
  });

  const dismissBtn = document.createElement('button');
  dismissBtn.type = 'button';
  dismissBtn.className = 'nf-reminder-banner-dismiss';
  dismissBtn.title = 'Dismiss reminder';
  dismissBtn.setAttribute('aria-label', 'Dismiss reminder');
  dismissBtn.innerHTML = '<i data-lucide="x"></i>';
  dismissBtn.addEventListener('click', () => removeReminderBanner(note.id));

  actions.append(openBtn, snoozeBtn, dismissBtn);
  banner.append(info, actions);
  el.reminderBannerStack.appendChild(banner);
  el.reminderBannerStack.classList.remove('hidden');
  refreshIcons(banner);
}

async function checkDueReminders() {
  const now = Date.now();
  for (const note of getNotes()) {
    if (!note.reminderAt || note.locked) continue;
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
    }).catch((err) => {
      console.warn('System notification failed:', err);
    });

    await upsertNote({
      ...note,
      reminderFiredFor: note.reminderAt,
    });
  }
}

function startReminderPolling() {
  if (reminderPollTimer) {
    clearInterval(reminderPollTimer);
  }
  checkDueReminders();
  reminderPollTimer = setInterval(checkDueReminders, 15000);
  window.addEventListener('focus', checkDueReminders);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getFilteredNotes() {
  const all = getNotes();
  const q = searchQuery.trim().toLowerCase();

  const filtered = all.filter((note) => {
    if (!activeNotebook && isNotebookProtected(note.notebook)) return false;
    const summary = extractNoteSummary(note);

    if (activeNotebook && (note.notebook || '') !== activeNotebook) return false;
    if (activeFilter === 'pinned' && !note.pinned) return false;
    if (activeFilter === 'reminders') {
      const hasTodoDue = summary.checkItems.some((c) => c.type === 'todo' && c.due);
      if (!note.reminderAt && !hasTodoDue) return false;
    }
    if (activeFilter === 'checklists' && summary.checkItems.length === 0) {
      return false;
    }
    if (activeTag) {
      const hasTag = (note.tags || []).some(
        (t) => t.toLowerCase() === activeTag.toLowerCase()
      );
      if (!hasTag) return false;
    }
    if (q) {
      const haystack = [
        note.title || '',
        summary.textPreview,
        summary.checkItems.map((c) => c.text).join(' '),
        (note.tags || []).join(' '),
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });

  if (
    activeNotebook === 'Journal' ||
    (activeTag && activeTag.toLowerCase() === 'journal')
  ) {
    filtered.sort((a, b) => {
      const da = a.entryDate || '';
      const db = b.entryDate || '';
      if (da !== db) return db.localeCompare(da);
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
  }

  return filtered;
}

function openNotebookUnlockFlow(notebookName, { selectAfterUnlock = false } = {}) {
  openNotebookLockModal({
    notebookName,
    mode: 'unlock',
    onUnlock: async (pw) => {
      await unlockNotebookWithPassword(notebookName, pw);
      await reprocessNotebookNotes(notebookName);
      if (selectAfterUnlock) activeNotebook = notebookName;
      renderNotebooksSidebar();
      renderTagFilters();
      renderNotesGrid();
      showFlowToast(`Unlocked "${notebookName}"`);
    },
  });
}

function handleNotebookLockButton(notebookName) {
  if (isNotebookLocked(notebookName)) {
    openNotebookUnlockFlow(notebookName, { selectAfterUnlock: true });
    return;
  }
  if (isNotebookProtected(notebookName)) {
    openNotebookLockModal({
      notebookName,
      mode: 'manage',
      onLockNow: async () => {
        if (activeNoteId) {
          const active = getNoteById(activeNoteId);
          if (active && (active.notebook || '').trim() === notebookName) {
            await closeNoteModal();
          }
        }
        lockNotebookSession(notebookName);
        await reprocessNotebookNotes(notebookName);
        if (activeNotebook === notebookName) activeNotebook = null;
        renderNotebooksSidebar();
        renderTagFilters();
        renderNotesGrid();
        showFlowToast(`Locked "${notebookName}"`);
      },
      onRemovePassword: async () => {
        removeNotebookPassword(notebookName);
        await reprocessNotebookNotes(notebookName, { rewriteDisk: true });
        renderNotebooksSidebar();
        showFlowToast(`Password removed from "${notebookName}"`);
      },
    });
    return;
  }
  openNotebookLockModal({
    notebookName,
    mode: 'set',
    onSetPassword: async (pw) => {
      await setNotebookPassword(notebookName, pw);
      await reprocessNotebookNotes(notebookName, { rewriteDisk: true });
      lockNotebookSession(notebookName);
      await reprocessNotebookNotes(notebookName);
      renderNotebooksSidebar();
      renderTagFilters();
      renderNotesGrid();
      showFlowToast(`"${notebookName}" is now password-protected`);
    },
  });
}

function renderNotebooksSidebar() {
  const allNotes = getNotes();
  el.sidebarAllCount.textContent = String(allNotes.filter((n) => !n.locked).length);
  el.notebookAllBtn.classList.toggle('is-active', activeNotebook === null);

  const notebooks = getNotebooksWithCounts();
  el.notebooksList.innerHTML = '';

  for (const nb of notebooks) {
    const isProtected = isNotebookProtected(nb.name);
    const isLocked = isNotebookLocked(nb.name);
    const row = document.createElement('button');
    row.type = 'button';
    row.className = `nf-sidebar-item${activeNotebook === nb.name ? ' is-active' : ''}`;

    const left = document.createElement('span');
    left.className = 'nf-sidebar-item-left';
    left.innerHTML = `<i data-lucide="book"></i><span>${escapeHtml(nb.name)}</span>`;

    const right = document.createElement('span');
    right.className = 'nf-sidebar-item-right';

    const count = document.createElement('span');
    count.className = 'nf-sidebar-count';
    count.textContent = String(nb.count);

    const renameBtn = document.createElement('span');
    renameBtn.className = 'nf-sidebar-rename-btn';
    renameBtn.title = `Rename "${nb.name}"`;
    renameBtn.innerHTML = '<i data-lucide="pencil"></i>';
    renameBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (isProtected || isLocked) {
        showFlowToast('Unlock this notebook before renaming it');
        return;
      }
      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'nf-sidebar-rename-input';
      input.value = nb.name;
      left.replaceChildren(input);
      input.focus();
      input.select();
      let settled = false;
      const commit = async () => {
        if (settled) return;
        settled = true;
        const nextName = input.value.trim();
        if (nextName && nextName !== nb.name) {
          await renameNotebook(nb.name, nextName);
          if (activeNotebook === nb.name) activeNotebook = nextName;
          showFlowToast('Notebook renamed');
        }
        renderNotebooksSidebar();
        renderNotesGrid();
      };
      input.addEventListener('click', (ev) => ev.stopPropagation());
      input.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') {
          ev.preventDefault();
          commit();
        } else if (ev.key === 'Escape') {
          settled = true;
          renderNotebooksSidebar();
        }
      });
      input.addEventListener('blur', commit);
    });

    const lockBtn = document.createElement('span');
    lockBtn.className = `nf-sidebar-lock-btn${isProtected ? ' is-protected' : ''}${
      isLocked ? ' is-locked' : ''
    }`;
    lockBtn.title = isLocked
      ? `Unlock "${nb.name}"`
      : isProtected
        ? `Lock / Manage "${nb.name}"`
        : `Set password for "${nb.name}"`;
    lockBtn.innerHTML = `<i data-lucide="${isProtected && !isLocked ? 'unlock' : 'lock'}"></i>`;
    lockBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      handleNotebookLockButton(nb.name);
    });

    const del = document.createElement('span');
    del.className = 'nf-sidebar-delete-btn';
    del.title = `Remove "${nb.name}"`;
    del.textContent = '×';
    del.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (isLocked) {
        showFlowToast('Unlock this notebook before removing it');
        return;
      }
      openDeleteNotebookConfirm(nb.name, nb.count);
      return;
      if (activeNotebook === nb.name) activeNotebook = null;
      // Lock entry removed atomically inside removeNotebook
      await removeNotebook(nb.name);
      renderNotebooksSidebar();
      renderNotesGrid();
    });

    right.append(renameBtn, lockBtn, count, del);
    row.append(left, right);
    row.addEventListener('click', () => {
      activeNotebook = activeNotebook === nb.name ? null : nb.name;
      renderNotebooksSidebar();
      renderNotesGrid();
    });

    el.notebooksList.appendChild(row);
  }
  refreshIcons(el.notebooksList);
}

function renderTagFilters() {
  const tags = getAllTags();
  el.tagFilterPills.innerHTML = '';
  if (tags.length === 0) {
    const empty = document.createElement('span');
    empty.className = 'nf-sidebar-tags-empty';
    empty.textContent = 'No tags yet';
    el.tagFilterPills.appendChild(empty);
    return;
  }
  for (const { tag } of tags) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `nf-sidebar-tag${activeTag === tag ? ' is-active' : ''}`;
    btn.textContent = `#${tag}`;
    btn.addEventListener('click', () => {
      activeTag = activeTag === tag ? null : tag;
      renderTagFilters();
      renderNotesGrid();
    });
    el.tagFilterPills.appendChild(btn);
  }
}

function renderSummaryView() {
  if (!el.notesSummaryView) return;
  const notes = getFilteredNotes();
  const now = Date.now();
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const tomorrowStart = new Date(todayStart);
  tomorrowStart.setDate(tomorrowStart.getDate() + 1);

  const reminderItems = [];
  const openTodos = [];
  const activeChecklists = [];

  for (const note of notes) {
    const summary = extractNoteSummary(note);
    if (note.reminderAt) {
      const dueMs = new Date(note.reminderAt).getTime();
      if (!Number.isNaN(dueMs)) {
        const status =
          dueMs <= now ? 'Overdue' : dueMs < tomorrowStart.getTime() ? 'Today' : 'Upcoming';
        reminderItems.push({ note, dueMs, status });
      }
    }
    for (const item of summary.checkItems) {
      if (item.type === 'todo' && !item.checked) {
        openTodos.push({ note, item });
      }
    }
    const checklistOnly = summary.checkItems.filter((c) => c.type === 'checklist');
    if (checklistOnly.length > 0) {
      const done = checklistOnly.filter((c) => c.checked).length;
      if (done < checklistOnly.length) {
        activeChecklists.push({ note, done, total: checklistOnly.length });
      }
    }
  }

  reminderItems.sort((a, b) => a.dueMs - b.dueMs);
  el.notesSummaryView.innerHTML = '';

  const grid = document.createElement('div');
  grid.className = 'nf-summary-grid';

  // 1. Reminders Card
  const remCard = document.createElement('section');
  remCard.className = 'nf-summary-card';
  remCard.innerHTML = `<div class="nf-summary-card-header"><h3 class="nf-summary-card-title"><i data-lucide="bell"></i><span>Reminders</span></h3><span class="nf-summary-card-count">${reminderItems.length}</span></div>`;
  const remList = document.createElement('div');
  remList.className = 'nf-summary-list';
  if (reminderItems.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'nf-summary-empty';
    empty.textContent = 'No scheduled reminders.';
    remList.appendChild(empty);
  } else {
    for (const { note, status } of reminderItems) {
      const row = document.createElement('div');
      row.className = 'nf-summary-row';
      const main = document.createElement('div');
      main.className = 'nf-summary-row-main';
      const titleBtn = document.createElement('button');
      titleBtn.type = 'button';
      titleBtn.className = 'nf-summary-row-title';
      titleBtn.textContent = note.title?.trim() || 'Untitled Note';
      titleBtn.addEventListener('click', () => openNoteModal(note.id));
      const meta = document.createElement('div');
      meta.className = 'nf-summary-row-meta';
      const badge = document.createElement('span');
      badge.className = `nf-summary-badge${status === 'Overdue' ? ' is-overdue' : ''}`;
      badge.textContent = status;
      const timeSpan = document.createElement('span');
      timeSpan.textContent = formatReminder(note.reminderAt);
      meta.append(badge, timeSpan);
      main.append(titleBtn, meta);

      const actions = document.createElement('div');
      actions.className = 'nf-summary-row-actions';
      const snoozeBtn = document.createElement('button');
      snoozeBtn.type = 'button';
      snoozeBtn.className = 'nf-summary-pill-btn';
      snoozeBtn.textContent = '+10m';
      snoozeBtn.addEventListener('click', async () => {
        const nextReminder = formatLocalDateTimeInput(Date.now() + 10 * 60 * 1000);
        await upsertNote({ ...note, reminderAt: nextReminder, reminderFiredFor: null });
        renderNotesGrid();
      });
      const clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.className = 'nf-summary-pill-btn';
      clearBtn.textContent = 'Clear';
      clearBtn.addEventListener('click', async () => {
        removeReminderBanner(note.id);
        await upsertNote({ ...note, reminderAt: null, reminderFiredFor: null });
        renderNotesGrid();
      });
      actions.append(snoozeBtn, clearBtn);
      row.append(main, actions);
      remList.appendChild(row);
    }
  }
  remCard.appendChild(remList);

  // 2. Open To-Dos Card
  const todoCard = document.createElement('section');
  todoCard.className = 'nf-summary-card';
  todoCard.innerHTML = `<div class="nf-summary-card-header"><h3 class="nf-summary-card-title"><i data-lucide="list-todo"></i><span>Open To-Dos</span></h3><span class="nf-summary-card-count">${openTodos.length}</span></div>`;
  const todoList = document.createElement('div');
  todoList.className = 'nf-summary-list';
  if (openTodos.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'nf-summary-empty';
    empty.textContent = 'All to-dos are complete.';
    todoList.appendChild(empty);
  } else {
    for (const { note, item } of openTodos) {
      const row = document.createElement('div');
      row.className = 'nf-summary-check-row';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = false;
      cb.addEventListener('change', async () => {
        await toggleCheckItemOnNote(note.id, item.index);
        renderNotesGrid();
      });
      const main = document.createElement('div');
      main.className = 'nf-summary-row-main';
      const titleBtn = document.createElement('button');
      titleBtn.type = 'button';
      titleBtn.className = 'nf-summary-row-title';
      titleBtn.textContent = item.text || 'Untitled to-do';
      titleBtn.addEventListener('click', () => openNoteModal(note.id));
      const meta = document.createElement('div');
      meta.className = 'nf-summary-row-meta';
      const overdue = !item.checked && isDueDateOverdue(item.due);
      if (overdue) meta.classList.add('is-overdue');
      meta.textContent = item.due
        ? `${note.title?.trim() || 'Untitled Note'} · ${overdue ? 'Overdue' : 'Due'} ${item.due}`
        : note.title?.trim() || 'Untitled Note';
      main.append(titleBtn, meta);
      row.append(cb, main);
      todoList.appendChild(row);
    }
  }
  todoCard.appendChild(todoList);

  // 3. Active Checklists Card
  const listCard = document.createElement('section');
  listCard.className = 'nf-summary-card';
  listCard.innerHTML = `<div class="nf-summary-card-header"><h3 class="nf-summary-card-title"><i data-lucide="check-square"></i><span>Active Lists</span></h3><span class="nf-summary-card-count">${activeChecklists.length}</span></div>`;
  const listWrap = document.createElement('div');
  listWrap.className = 'nf-summary-list';
  if (activeChecklists.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'nf-summary-empty';
    empty.textContent = 'No incomplete checklists.';
    listWrap.appendChild(empty);
  } else {
    for (const { note, done, total } of activeChecklists) {
      const row = document.createElement('div');
      row.className = 'nf-summary-row';
      const main = document.createElement('div');
      main.className = 'nf-summary-row-main';
      const titleBtn = document.createElement('button');
      titleBtn.type = 'button';
      titleBtn.className = 'nf-summary-row-title';
      titleBtn.textContent = note.title?.trim() || 'Untitled Note';
      titleBtn.addEventListener('click', () => openNoteModal(note.id));
      const meta = document.createElement('div');
      meta.className = 'nf-summary-row-meta';
      meta.textContent = `${done} of ${total} completed`;
      main.append(titleBtn, meta);
      const openBtn = document.createElement('button');
      openBtn.type = 'button';
      openBtn.className = 'nf-summary-pill-btn';
      openBtn.textContent = 'Open';
      openBtn.addEventListener('click', () => openNoteModal(note.id));
      row.append(main, openBtn);
      listWrap.appendChild(row);
    }
  }
  listCard.appendChild(listWrap);

  grid.append(remCard, todoCard, listCard);
  el.notesSummaryView.appendChild(grid);
  refreshIcons(el.notesSummaryView);
  el.notesCountLabel.textContent = `${reminderItems.length} rem · ${openTodos.length} to-do · ${activeChecklists.length} lists`;
}

function renderNotesGrid() {
  if (activeFilter === 'summary') {
    el.notesGrid.classList.add('hidden');
    el.notesEmpty.classList.add('hidden');
    el.notesSummaryView?.classList.remove('hidden');
    renderSummaryView();
    return;
  }
  el.notesSummaryView?.classList.add('hidden');
  el.notesGrid.classList.remove('hidden');

  const filtered = getFilteredNotes();
  const hideCompleted = Boolean(getSettings().hideCompletedOnCards);

  el.notesCountLabel.textContent = `${filtered.length} ${
    filtered.length === 1 ? 'note' : 'notes'
  }`;

  linksOverlay?.clear();
  el.notesGrid.innerHTML = '';
  if (filtered.length === 0) {
    el.notesEmpty.classList.remove('hidden');
    return;
  }
  el.notesEmpty.classList.add('hidden');

  for (const note of filtered) {
    const summary = extractNoteSummary(note);
    const hasOverdue = summary.checkItems.some((item) => item.type === 'todo' && !item.checked && isDueDateOverdue(item.due));
    const card = document.createElement('article');
    card.className = `nf-card${note.pinned ? ' is-pinned' : ''}${hasOverdue ? ' is-overdue' : ''}${
      note.locked ? ' is-locked' : ''
    }`;
    card.dataset.noteId = note.id;
    let suppressCardClickUntil = 0;
    attachFlowPointerDrag(
      card,
      () => {
        if (note.locked) return null;
        const text = noteToPlainText(note);
        return {
          sourceApp: 'noteflow',
          noteId: note.id,
          title: note.title?.trim() || 'Untitled Note',
          text,
          markdown: text,
          html: note.html || '',
          shapes: noteToBoardFlowShapes(note),
        };
      },
      {
        ghostMode: 'clone',
        getLabel: () => note.title?.trim() || 'Untitled Note',
        onSuppressClick: () => {
          suppressCardClickUntil = Date.now() + 160;
        },
        onMoved: async () => {
          await removeNote(note.id);
          renderNotesGrid();
        },
      }
    );

    // Header
    const header = document.createElement('div');
    header.className = 'nf-card-header';

    const titleEl = document.createElement('h3');
    titleEl.className = 'nf-card-title';
    titleEl.textContent = note.title?.trim() || 'Untitled Note';

    const pinBtn = document.createElement('button');
    pinBtn.type = 'button';
    pinBtn.className = 'nf-card-pin-btn';
    pinBtn.title = note.pinned ? 'Unpin note' : 'Pin note';
    pinBtn.innerHTML = `<i data-lucide="${note.pinned ? 'pin-off' : 'pin'}"></i>`;
    pinBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      await upsertNote({ ...note, pinned: !note.pinned });
      renderNotesGrid();
    });

    const cardActions = document.createElement('div');
    cardActions.className = 'nf-card-actions';
    cardActions.appendChild(pinBtn);
    if (cardMenuController) {
      cardActions.appendChild(cardMenuController.createCardMenu(note));
    }
    header.appendChild(titleEl);
    header.appendChild(cardActions);
    card.appendChild(header);

    // Body - literal top-down snapshot of the note's actual content
    const body = document.createElement('div');
    body.className = 'nf-card-body';

    const snapshot = document.createElement('div');
    snapshot.className = `nf-card-snapshot${hideCompleted ? ' is-hide-completed' : ''}`;
    snapshot.innerHTML = note.html || '';

    snapshot.querySelectorAll('[contenteditable]').forEach((node) => {
      node.removeAttribute('contenteditable');
    });
    snapshot.querySelectorAll('[draggable]').forEach((node) => {
      node.removeAttribute('draggable');
    });

    const checkNodes = snapshot.querySelectorAll('.nf-checklist-item, .nf-todo-item');
    checkNodes.forEach((itemEl, itemIndex) => {
      const cb = itemEl.querySelector('.nf-check-input');
      if (!cb) return;
      cb.checked = itemEl.getAttribute('data-checked') === 'true';
      cb.addEventListener('click', (e) => e.stopPropagation());
      cb.addEventListener('change', async () => {
        await toggleCheckItemOnNote(note.id, itemIndex);
        renderNotesGrid();
      });
    });

    const hasSnapshotContent =
      Boolean((snapshot.textContent || '').trim()) ||
      Boolean(snapshot.querySelector('img, table, .nf-checklist-item, .nf-todo-item, .nf-file-chip, .nf-note-link, .nf-suite-link'));

    if (note.locked) {
      const blurWrap = document.createElement('div');
      blurWrap.className = 'nf-card-locked-blur';
      blurWrap.setAttribute('aria-hidden', 'true');
      blurWrap.innerHTML =
        '<p>Protected note content is encrypted with AES-GCM.</p><p>Click this note and enter the notebook password to view.</p><p>Contents will re-lock automatically when closed.</p>';
      body.appendChild(blurWrap);
    } else if (hasSnapshotContent) {
      body.appendChild(snapshot);
    } else {
      const p = document.createElement('p');
      p.className = 'nf-card-text';
      p.textContent = 'Empty note';
      body.appendChild(p);
    }

    card.appendChild(body);

    // Footer
    const footer = document.createElement('div');
    footer.className = 'nf-card-footer';

    const badges = document.createElement('div');
    badges.className = 'nf-card-badges';

    if (note.locked) {
      const b = document.createElement('span');
      b.className = 'nf-neutral-badge';
      b.innerHTML = '<i data-lucide="lock"></i><span>Locked</span>';
      badges.appendChild(b);
    }

    if (hasOverdue) {
      const ob = document.createElement('span');
      ob.className = 'nf-badge is-overdue';
      ob.textContent = 'Overdue';
      badges.appendChild(ob);
    }

    if (note.reminderAt) {
      const b = document.createElement('span');
      b.className = 'nf-neutral-badge';
      b.innerHTML = `<i data-lucide="bell"></i><span>${escapeHtml(
        formatReminder(note.reminderAt)
      )}</span>`;
      badges.appendChild(b);
    }

    if (summary.checkItems.length > 0) {
      const done = summary.checkItems.filter((c) => c.checked).length;
      const b = document.createElement('span');
      b.className = 'nf-neutral-badge';
      b.innerHTML = `<i data-lucide="check-square"></i><span>${done}/${summary.checkItems.length}</span>`;
      badges.appendChild(b);
    }

    if (summary.linkCount > 0) {
      const b = document.createElement('span');
      b.className = 'nf-neutral-badge';
      b.innerHTML = `<i data-lucide="link-2"></i><span>${summary.linkCount}</span>`;
      badges.appendChild(b);
    }

    if (!activeNotebook && note.notebook && badges.children.length < 2) {
      const b = document.createElement('span');
      b.className = 'nf-neutral-badge';
      b.textContent = note.notebook;
      badges.appendChild(b);
    }

    if (note.tags?.length && badges.children.length < 2) {
      const b = document.createElement('span');
      b.className = 'nf-neutral-badge';
      b.textContent =
        note.tags.length > 1
          ? `#${note.tags[0]} +${note.tags.length - 1}`
          : `#${note.tags[0]}`;
      badges.appendChild(b);
    }

    const timeEl = document.createElement('span');
    timeEl.className = 'nf-card-time';
    timeEl.textContent = formatRelativeTime(note.updatedAt);

    footer.appendChild(badges);
    footer.appendChild(timeEl);
    card.appendChild(footer);

    card.addEventListener('click', () => {
      if (Date.now() < suppressCardClickUntil) return;
      if (note.locked) {
        openNotebookLockModal({
          notebookName: note.notebook,
          mode: 'unlock',
          onUnlock: async (pw) => {
            await unlockNotebookWithPassword(note.notebook, pw);
            await reprocessNotebookNotes(note.notebook);
            renderNotebooksSidebar();
            renderNotesGrid();
            openNoteModal(note.id);
          },
        });
        return;
      }
      openNoteModal(note.id, card);
    });
    el.notesGrid.appendChild(card);
  }

  refreshIcons(el.notesGrid);
}

/* ---------------- Centered Note Overlay Sheet ---------------- */

function renderModalTags(note) {
  el.noteTagsList.innerHTML = '';
  for (const tag of note.tags || []) {
    const chip = document.createElement('span');
    chip.className = 'nf-tag-chip';
    chip.textContent = `#${tag}`;
    const rm = document.createElement('button');
    rm.type = 'button';
    rm.className = 'nf-tag-remove';
    rm.textContent = '×';
    rm.addEventListener('click', async () => {
      const current = getNoteById(activeNoteId);
      if (!current) return;
      const nextTags = (current.tags || []).filter((t) => t !== tag);
      const updated = await upsertNote({ ...current, tags: nextTags });
      renderModalTags(updated);
      renderTagFilters();
      renderNotesGrid();
    });
    chip.appendChild(rm);
    el.noteTagsList.appendChild(chip);
  }
}

function renderBacklinks(noteId) {
  const refs = getBacklinksForNote(noteId);
  if (refs.length === 0) {
    el.backlinksFooter.classList.add('hidden');
    return;
  }
  el.backlinksFooter.classList.remove('hidden');
  el.backlinksCountLabel.textContent = `Referenced by ${refs.length} ${
    refs.length === 1 ? 'note' : 'notes'
  }`;
  el.backlinksList.innerHTML = '';
  for (const ref of refs) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'nf-backlink-pill';
    btn.textContent = ref.title;
    btn.addEventListener('click', () => openNoteModal(ref.id));
    el.backlinksList.appendChild(btn);
  }
}

function syncEditorCheckStates() {
  el.noteEditor
    .querySelectorAll('.nf-checklist-item, .nf-todo-item')
    .forEach((row) => {
      const cb = row.querySelector('.nf-check-input');
      if (!cb) return;
      cb.checked = row.getAttribute('data-checked') === 'true';
    });
}

function animateSheetFromCard(sourceEl) {
  if (!el.noteModal || !sourceEl) return;
  const cardRect = sourceEl.getBoundingClientRect();
  const sheetRect = el.noteModal.getBoundingClientRect();
  if (!cardRect.width || !sheetRect.width) return;

  const dx = cardRect.left + cardRect.width / 2 - (sheetRect.left + sheetRect.width / 2);
  const dy = cardRect.top + cardRect.height / 2 - (sheetRect.top + sheetRect.height / 2);
  const sx = Math.max(0.2, cardRect.width / sheetRect.width);
  const sy = Math.max(0.2, cardRect.height / sheetRect.height);

  el.modalBackdrop.animate([{ opacity: 0 }, { opacity: 1 }], {
    duration: 200,
    easing: 'ease-out',
  });

  el.noteModal.animate(
    [
      {
        transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`,
        opacity: 0.65,
      },
      {
        transform: 'translate(0px, 0px) scale(1, 1)',
        opacity: 1,
      },
    ],
    {
      duration: 240,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
    }
  );
}

async function animateSheetToCard(noteId) {
  if (!el.noteModal) return;
  const targetCard = noteId
    ? el.notesGrid.querySelector(`.nf-card[data-note-id="${noteId}"]`)
    : null;
  const sheetRect = el.noteModal.getBoundingClientRect();
  const cardRect = targetCard?.getBoundingClientRect();

  const backdropAnim = el.modalBackdrop.animate([{ opacity: 1 }, { opacity: 0 }], {
    duration: 180,
    easing: 'ease-in',
    fill: 'forwards',
  });

  let sheetAnim;
  if (cardRect && cardRect.width && sheetRect.width) {
    const dx = cardRect.left + cardRect.width / 2 - (sheetRect.left + sheetRect.width / 2);
    const dy = cardRect.top + cardRect.height / 2 - (sheetRect.top + sheetRect.height / 2);
    const sx = Math.max(0.2, cardRect.width / sheetRect.width);
    const sy = Math.max(0.2, cardRect.height / sheetRect.height);
    sheetAnim = el.noteModal.animate(
      [
        {
          transform: 'translate(0px, 0px) scale(1, 1)',
          opacity: 1,
        },
        {
          transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`,
          opacity: 0.4,
        },
      ],
      {
        duration: 190,
        easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
        fill: 'forwards',
      }
    );
  } else {
    sheetAnim = el.noteModal.animate(
      [
        { transform: 'scale(1)', opacity: 1 },
        { transform: 'scale(0.94)', opacity: 0 },
      ],
      { duration: 160, easing: 'ease-in', fill: 'forwards' }
    );
  }

  await Promise.all([backdropAnim.finished, sheetAnim.finished]).catch(() => {});
  backdropAnim.cancel();
  sheetAnim.cancel();
}

function openNoteModal(noteId, sourceEl = null) {
  const note = getNoteById(noteId);
  if (!note || note.locked) return;
  activeNoteId = note.id;

  el.noteTitleInput.value = note.title || '';
  el.noteEditor.innerHTML = note.html || '';
  syncTodoOverdueStates(el.noteEditor);
  syncEditorCheckStates();
  const hydratedNote = migrateInlineLinksToBottom(note);

  el.notePinBtn.classList.toggle('is-active', Boolean(hydratedNote.pinned));
  el.noteReminderBtn.classList.toggle('is-active', Boolean(hydratedNote.reminderAt));
  el.reminderInput.value = hydratedNote.reminderAt || '';
  if (hydratedNote.reminderAt) {
    el.noteReminderBadge.textContent = `Reminder: ${formatReminder(hydratedNote.reminderAt)}`;
    el.noteReminderBadge.classList.remove('hidden');
  } else {
    el.noteReminderBadge.classList.add('hidden');
  }
  el.noteUpdatedLabel.textContent = `Updated ${formatRelativeTime(hydratedNote.updatedAt)}`;

  el.noteTagInput.value = '';
  renderModalTags(hydratedNote);
  renderNotebookSelect(hydratedNote.notebook || '');
  renderModalLinks(hydratedNote);
  renderBacklinks(hydratedNote.id);
  el.reminderPopover.classList.add('hidden');
  el.sendAppPopover.classList.add('hidden');
  el.noteSendBtn.setAttribute('aria-expanded', 'false');
  el.linkPopover.classList.add('hidden');
  el.noteWritingBar?.classList.add('hidden');
  el.modalBackdrop.classList.remove('hidden');
  refreshIcons(el.modalBackdrop);

  const originEl =
    sourceEl || el.notesGrid.querySelector(`.nf-card[data-note-id="${note.id}"]`);
  animateSheetFromCard(originEl);
  scheduleLiveProofing(true);
  setTimeout(() => repositionGrammarHighlights(el.noteEditor), 260);
}

async function commitPendingNoteTags() {
  if (!activeNoteId) return null;
  const tokens = el.noteTagInput.value
    .split(/[\s,]+/)
    .map((t) => t.trim().replace(/^#+/, '').toLowerCase())
    .filter(Boolean);
  el.noteTagInput.value = '';
  if (tokens.length === 0) return null;

  const note = getNoteById(activeNoteId);
  if (!note) return null;
  const tags = Array.from(new Set([...(note.tags || []), ...tokens]));
  const updated = await upsertNote({ ...note, tags });
  renderModalTags(updated);
  renderTagFilters();
  renderNotesGrid();
  return updated;
}

async function flushActiveNoteSave() {
  if (!activeNoteId) return;
  if (noteSaveTimer) {
    clearTimeout(noteSaveTimer);
    noteSaveTimer = null;
  }
  if (el.noteTagInput.value.trim()) {
    await commitPendingNoteTags();
  }
  const existing = getNoteById(activeNoteId);
  if (!existing) return;

  // Sync checkbox DOM attributes before serializing HTML
  el.noteEditor
    .querySelectorAll('.nf-checklist-item, .nf-todo-item')
    .forEach((row) => {
      const cb = row.querySelector('.nf-check-input');
      if (cb) {
        row.setAttribute('data-checked', cb.checked ? 'true' : 'false');
        if (cb.checked) cb.setAttribute('checked', 'checked');
        else cb.removeAttribute('checked');
      }
    });

  const updated = await upsertNote({
    ...existing,
    title: el.noteTitleInput.value,
    html: el.noteEditor.innerHTML,
  });
  el.noteUpdatedLabel.textContent = `Updated ${formatRelativeTime(updated.updatedAt)}`;
  renderNotesGrid();
}

function scheduleLiveProofing(immediate = false) {
  if (liveProofTimer) {
    clearTimeout(liveProofTimer);
    liveProofTimer = null;
  }
  const run = async () => {
    liveProofTimer = null;
    if (!activeNoteId || el.modalBackdrop.classList.contains('hidden')) {
      clearGrammarHighlights();
      return;
    }
    const text = el.noteEditor.innerText || '';
    if (!text.trim()) {
      clearGrammarHighlights();
      return;
    }
    try {
      const issues = await checkGrammar(text);
      updateGrammarHighlights(el.noteEditor, issues);
    } catch {
      clearGrammarHighlights();
    }
  };
  if (immediate) {
    run();
  } else {
    liveProofTimer = setTimeout(run, 380);
  }
}

function scheduleActiveNoteSave() {
  if (noteSaveTimer) clearTimeout(noteSaveTimer);
  noteSaveTimer = setTimeout(flushActiveNoteSave, 260);
  scheduleLiveProofing(false);
}

async function closeNoteModal() {
  const closingId = activeNoteId;
  const closingNote = closingId ? getNoteById(closingId) : null;
  await flushActiveNoteSave();
  await animateSheetToCard(closingId);
  clearGrammarHighlights();
  activeNoteId = null;
  el.reminderPopover.classList.add('hidden');
  el.sendAppPopover.classList.add('hidden');
  el.noteSendBtn.setAttribute('aria-expanded', 'false');
  el.linkPopover.classList.add('hidden');
  el.modalBackdrop.classList.add('hidden');
  if (closingNote && isNotebookProtected(closingNote.notebook)) {
    const nb = (closingNote.notebook || '').trim();
    lockNotebookSession(nb);
    await reprocessNotebookNotes(nb);
  }
  renderNotebooksSidebar();
  renderTagFilters();
  renderNotesGrid();
}

async function openOrCreateTodayJournal() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const todayKey = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

  const existing = getNotes().find((n) => n.entryDate === todayKey);
  if (existing) {
    openNoteModal(existing.id);
    return;
  }

  addNotebook('Journal');
  const prevJournal = getNotes()
    .filter((n) => n.entryDate && n.entryDate < todayKey)
    .sort((a, b) => b.entryDate.localeCompare(a.entryDate))[0];

  const title = now.toLocaleDateString([], {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });
  const starterHtml = `<h2>Reflection</h2><p><br></p><h2>Today's Focus</h2>${buildCheckRowHtml(
    'todo',
    'Top priority for today'
  )}<p><br></p>`;

  await createAndOpenNote({
    title,
    html: starterHtml,
    tags: ['journal'],
    notebook: 'Journal',
    entryDate: todayKey,
    links: prevJournal
      ? [
          {
            kind: 'note',
            noteId: prevJournal.id,
            label: `[[${prevJournal.title?.trim() || prevJournal.entryDate}]]`,
          },
        ]
      : [],
  });
}

async function createAndOpenNote(initial = {}) {
  const created = await upsertNote({
    id: generateNoteId(),
    title: initial.title || '',
    html: initial.html || '',
    tags: initial.tags || [],
    notebook: initial.notebook !== undefined ? initial.notebook : activeNotebook || '',
    pinned: Boolean(initial.pinned),
    reminderAt: initial.reminderAt || null,
    entryDate: initial.entryDate || null,
    links: Array.isArray(initial.links) ? initial.links : [],
  });
  renderNotebooksSidebar();
  renderTagFilters();
  renderNotesGrid();
  openNoteModal(created.id);
  if (!initial.title) {
    el.noteTitleInput.focus();
  } else {
    el.noteEditor.focus();
  }
}

function renderNotebookSelect(selected) {
  el.noteNotebookSelect.innerHTML = '';
  const noneOpt = document.createElement('option');
  noneOpt.value = '';
  noneOpt.textContent = 'No Notebook';
  el.noteNotebookSelect.appendChild(noneOpt);

  for (const nb of getNotebooksWithCounts()) {
    const opt = document.createElement('option');
    opt.value = nb.name;
    opt.textContent = nb.name;
    el.noteNotebookSelect.appendChild(opt);
  }
  el.noteNotebookSelect.value = selected || '';
}

/* ---------------- Rich Content Insertion Helpers ---------------- */

function insertHtmlAtCaret(html) {
  el.noteEditor.focus();
  document.execCommand('insertHTML', false, html);
  scheduleActiveNoteSave();
}

function buildCheckRowHtml(type = 'checklist', text = '', due = '') {
  const safeText = escapeHtml(text);
  if (type === 'todo') {
    const dueAttr = due ? ` data-due="${escapeHtml(due)}"` : '';
    const dueLabel = due ? `To-Do · ${escapeHtml(due)}` : 'To-Do';
    return `<div class="nf-todo-item" data-type="todo" data-checked="false"${dueAttr}><input type="checkbox" class="nf-check-input" /><span class="nf-check-text">${safeText || 'Action item'}</span><span class="nf-todo-meta" contenteditable="false">${dueLabel}</span></div>`;
  }
  return `<div class="nf-checklist-item" data-type="checklist" data-checked="false"><input type="checkbox" class="nf-check-input" /><span class="nf-check-text">${safeText || 'Checklist item'}</span></div>`;
}

function insertCheckRow(type = 'checklist') {
  insertHtmlAtCaret(buildCheckRowHtml(type));
}

function insertTable() {
  const tableHtml = `<table>
    <thead><tr><th>Column 1</th><th>Column 2</th><th>Column 3</th></tr></thead>
    <tbody>
      <tr><td></td><td></td><td></td></tr>
      <tr><td></td><td></td><td></td></tr>
    </tbody>
  </table><p><br></p>`;
  insertHtmlAtCaret(tableHtml);
}

async function attachImageFile() {
  if (!activeNoteId) return;
  try {
    const selected = await open({
      multiple: false,
      filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }],
    });
    if (typeof selected !== 'string') return;
    const saved = await invoke('save_note_asset', {
      noteId: activeNoteId,
      sourcePath: selected,
    });
    if (!saved?.path) return;
    const assetSrc = convertFileSrc(saved.path);
    insertHtmlAtCaret(
      `<img class="nf-inline-image" src="${escapeHtml(assetSrc)}" data-asset="${escapeHtml(saved.filename || '')}" alt="" /><p><br></p>`
    );
  } catch (err) {
    console.warn('Image attach failed:', err);
    showFlowToast('Could not attach image');
  }
}

function getLinkKey(link) {
  if (!link) return '';
  if (link.kind === 'note') return `note:${link.noteId}`;
  if (link.kind === 'suite') return `suite:${link.app}:${link.path}`;
  if (link.kind === 'file') return `file:${link.path}`;
  return '';
}

function renderModalLinks(note) {
  if (!el.noteLinksBar) return;
  const links = Array.isArray(note?.links) ? note.links : [];
  el.noteLinksBar.innerHTML = '';
  if (links.length === 0) {
    el.noteLinksBar.classList.add('hidden');
    return;
  }

  const label = document.createElement('span');
  label.className = 'nf-links-bar-label';
  label.textContent = 'Linked:';
  el.noteLinksBar.appendChild(label);

  for (const link of links) {
    const pill = document.createElement('span');
    pill.className = 'nf-linked-pill';

    const openBtn = document.createElement('button');
    openBtn.type = 'button';
    openBtn.className = 'nf-linked-pill-open';
    openBtn.textContent = link.label || 'Linked document';
    openBtn.addEventListener('click', async () => {
      if (link.kind === 'note' && link.noteId && getNoteById(link.noteId)) {
        await flushActiveNoteSave();
        openNoteModal(link.noteId);
      } else if (link.kind === 'suite' && link.app && link.path) {
        openSuiteDocument(link.app, link.path);
      } else if (link.kind === 'file' && link.path) {
        showFlowToast(link.path);
      }
    });

    const rmBtn = document.createElement('button');
    rmBtn.type = 'button';
    rmBtn.className = 'nf-linked-pill-remove';
    rmBtn.title = 'Remove link';
    rmBtn.setAttribute('aria-label', 'Remove link');
    rmBtn.textContent = '×';
    rmBtn.addEventListener('click', async () => {
      const current = getNoteById(activeNoteId);
      if (!current) return;
      const targetKey = getLinkKey(link);
      const nextLinks = (current.links || []).filter((l) => getLinkKey(l) !== targetKey);
      const updated = await upsertNote({ ...current, links: nextLinks });
      renderModalLinks(updated);
      renderNotesGrid();
    });

    pill.append(openBtn, rmBtn);
    el.noteLinksBar.appendChild(pill);
  }

  el.noteLinksBar.classList.remove('hidden');
}

function migrateInlineLinksToBottom(note) {
  const inlineChips = el.noteEditor.querySelectorAll(
    '.nf-note-link, .nf-suite-link, .nf-file-chip'
  );
  if (inlineChips.length === 0) return note;

  const existing = Array.isArray(note.links) ? [...note.links] : [];
  const seen = new Set(existing.map(getLinkKey));

  inlineChips.forEach((chip) => {
    let link = null;
    if (chip.classList.contains('nf-note-link')) {
      const noteId = chip.getAttribute('data-note-id') || '';
      if (noteId) {
        link = {
          kind: 'note',
          noteId,
          label: (chip.textContent || '').trim() || '[[Note]]',
        };
      }
    } else if (chip.classList.contains('nf-suite-link')) {
      const app = chip.getAttribute('data-suite-app') || '';
      const path = chip.getAttribute('data-suite-path') || '';
      if (app && path) {
        link = {
          kind: 'suite',
          app,
          path,
          label: (chip.textContent || '').trim() || path,
        };
      }
    } else if (chip.classList.contains('nf-file-chip')) {
      const path = chip.getAttribute('data-file-path') || '';
      if (path) {
        link = {
          kind: 'file',
          path,
          label: (chip.textContent || '').trim() || path.split('/').pop() || path,
        };
      }
    }
    if (link) {
      const key = getLinkKey(link);
      if (!seen.has(key)) {
        seen.add(key);
        existing.push(link);
      }
    }
    chip.remove();
  });

  const nextHtml = el.noteEditor.innerHTML;
  const updatedLocal = { ...note, html: nextHtml, links: existing };
  upsertNote(updatedLocal).then(() => renderNotesGrid());
  return updatedLocal;
}

async function addLinkToActiveNote(link) {
  if (!activeNoteId || !link) return;
  const current = getNoteById(activeNoteId);
  if (!current) return;
  const existing = Array.isArray(current.links) ? current.links : [];
  const key = getLinkKey(link);
  if (existing.some((l) => getLinkKey(l) === key)) {
    renderModalLinks(current);
    return;
  }
  const updated = await upsertNote({
    ...current,
    links: [...existing, link],
  });
  renderModalLinks(updated);
  renderNotesGrid();
}

async function attachFileReference() {
  try {
    const selected = await open({ multiple: false });
    if (typeof selected !== 'string') return;
    const name = selected.split('/').pop() || selected;
    await addLinkToActiveNote({
      kind: 'file',
      path: selected,
      label: `📎 ${name}`,
    });
  } catch (err) {
    console.warn('File attach failed:', err);
  }
}

/* ---------------- Deep Linking ([[ Note & Suite Files) ---------------- */

async function openLinkPicker(stripTrigger = false) {
  try {
    suiteRecentsCache = await invoke('read_suite_recents');
  } catch {
    suiteRecentsCache = { wordflow: [], boardflow: [] };
  }

  el.linkPopoverList.innerHTML = '';

  const otherNotes = getNotes().filter((n) => n.id !== activeNoteId && !n.locked);
  for (const n of otherNotes.slice(0, 12)) {
    const title = n.title?.trim() || 'Untitled Note';
    const opt = document.createElement('button');
    opt.type = 'button';
    opt.className = 'nf-link-option';
    opt.innerHTML = `<span>${escapeHtml(title)}</span><span class="nf-link-option-kind">Note</span>`;
    opt.addEventListener('click', () => {
      insertDeepLinkChip(
        { kind: 'note', noteId: n.id, label: `[[${title}]]` },
        stripTrigger
      );
    });
    el.linkPopoverList.appendChild(opt);
  }

  for (const doc of (suiteRecentsCache.wordflow || []).slice(0, 8)) {
    if (!doc?.path) continue;
    const opt = document.createElement('button');
    opt.type = 'button';
    opt.className = 'nf-link-option';
    opt.innerHTML = `<span>W · ${escapeHtml(doc.name || doc.path)}</span><span class="nf-link-option-kind">WordFlow</span>`;
    opt.addEventListener('click', () => {
      insertDeepLinkChip(
        {
          kind: 'suite',
          app: 'wordflow',
          path: doc.path,
          label: `W · ${doc.name || 'Document'}`,
        },
        stripTrigger
      );
    });
    el.linkPopoverList.appendChild(opt);
  }

  for (const board of (suiteRecentsCache.boardflow || []).slice(0, 8)) {
    if (!board?.path) continue;
    const opt = document.createElement('button');
    opt.type = 'button';
    opt.className = 'nf-link-option';
    opt.innerHTML = `<span>B · ${escapeHtml(board.name || board.path)}</span><span class="nf-link-option-kind">BoardFlow</span>`;
    opt.addEventListener('click', () => {
      insertDeepLinkChip(
        {
          kind: 'suite',
          app: 'boardflow',
          path: board.path,
          label: `B · ${board.name || 'Board'}`,
        },
        stripTrigger
      );
    });
    el.linkPopoverList.appendChild(opt);
  }

  if (el.linkPopoverList.children.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'nf-link-option';
    empty.textContent = 'No other notes or Flow Suite files found yet.';
    el.linkPopoverList.appendChild(empty);
  }

  el.linkPopover.classList.remove('hidden');
}

async function insertDeepLinkChip(linkObj, stripTrigger) {
  el.linkPopover.classList.add('hidden');
  el.noteEditor.focus();
  if (stripTrigger) {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      const range = sel.getRangeAt(0);
      const node = range.startContainer;
      if (node.nodeType === Node.TEXT_NODE && range.startOffset >= 2) {
        const text = node.textContent || '';
        const before = text.slice(0, range.startOffset);
        if (before.endsWith('[[')) {
          range.setStart(node, range.startOffset - 2);
          range.deleteContents();
        }
      }
    }
  }
  await addLinkToActiveNote(linkObj);
}

/* ---------------- Event Wiring ---------------- */

function closeDeleteConfirm() {
  pendingDeleteNotebook = null;
  pendingDeleteNoteId = null;
  el.deleteConfirmBackdrop?.classList.add('hidden');
}

function openDeleteConfirm(noteId) {
  if (!noteId) return;
  const note = getNoteById(noteId);
  if (!note || note.locked) return;
  pendingDeleteNotebook = null;
  pendingDeleteNoteId = noteId;
  if (el.deleteConfirmTitle) {
    el.deleteConfirmTitle.textContent = 'Delete Note?';
  }
  const title = note.title?.trim() || 'Untitled Note';
  if (el.deleteConfirmMessage) {
    el.deleteConfirmMessage.textContent = `Are you sure you want to delete "${title}"? Any attached images for this note will also be removed.`;
  }
  el.deleteConfirmBackdrop?.classList.remove('hidden');
  el.deleteConfirmCancelBtn?.focus();
}

function openDeleteNotebookConfirm(notebookName, noteCount = 0) {
  const clean = String(notebookName || '').trim();
  if (!clean) return;
  pendingDeleteNoteId = null;
  pendingDeleteNotebook = clean;
  if (el.deleteConfirmTitle) {
    el.deleteConfirmTitle.textContent = 'Delete Notebook?';
  }
  if (el.deleteConfirmMessage) {
    el.deleteConfirmMessage.textContent =
      noteCount > 0
        ? `Delete notebook "${clean}"? Its ${noteCount} note${noteCount === 1 ? '' : 's'} will remain in All Notes.`
        : `Delete notebook "${clean}"?`;
  }
  el.deleteConfirmBackdrop?.classList.remove('hidden');
  el.deleteConfirmCancelBtn?.focus();
}

function bindEvents(settingsDrawer) {
  el.switchDashBtn.addEventListener('click', async () => {
    try {
      returnToFlowSuite();
    } catch (err) {
      showFlowToast(String(err));
    }
  });

  el.settingsBtn.addEventListener('click', () => settingsDrawer.openDrawer());

  el.toggleSidebarBtn.addEventListener('click', () => {
    const collapsed = el.notebooksSidebar.classList.toggle('is-collapsed');
    el.toggleSidebarBtn.classList.toggle('is-active', !collapsed);
    updateSettings({ sidebarOpen: !collapsed });
  });

  el.notebookAllBtn.addEventListener('click', () => {
    activeNotebook = null;
    renderNotebooksSidebar();
    renderNotesGrid();
  });

  el.addNotebookBtn.addEventListener('click', () => {
    el.newNotebookForm.classList.remove('hidden');
    el.newNotebookInput.value = '';
    el.newNotebookInput.focus();
  });

  el.newNotebookInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const name = el.newNotebookInput.value.trim();
      if (name && addNotebook(name)) {
        activeNotebook = name;
        renderNotebooksSidebar();
        renderNotesGrid();
      }
      el.newNotebookForm.classList.add('hidden');
    } else if (e.key === 'Escape') {
      el.newNotebookForm.classList.add('hidden');
    }
  });

  el.newNotebookInput.addEventListener('blur', () => {
    el.newNotebookForm.classList.add('hidden');
  });

  el.noteNotebookSelect.addEventListener('change', async () => {
    const note = getNoteById(activeNoteId);
    if (!note || note.locked) return;
    const nextNb = el.noteNotebookSelect.value || '';
    if (nextNb && isNotebookLocked(nextNb)) {
      el.noteNotebookSelect.value = note.notebook || '';
      openNotebookLockModal({
        notebookName: nextNb,
        mode: 'unlock',
        onUnlock: async (pw) => {
          await unlockNotebookWithPassword(nextNb, pw);
          await reprocessNotebookNotes(nextNb);
          await upsertNote({ ...note, notebook: nextNb });
          el.noteNotebookSelect.value = nextNb;
          renderNotebooksSidebar();
          renderNotesGrid();
          showFlowToast(`Moved note to "${nextNb}"`);
        },
      });
      return;
    }
    await upsertNote({ ...note, notebook: nextNb });
    renderNotebooksSidebar();
    renderNotesGrid();
  });

  el.searchInput.addEventListener('input', () => {
    searchQuery = el.searchInput.value;
    renderNotesGrid();
  });

  el.coreFilterPills.addEventListener('click', (e) => {
    const pill = e.target.closest('.filter-pill');
    if (!pill) return;
    activeFilter = pill.dataset.filter || 'all';
    el.coreFilterPills.querySelectorAll('.filter-pill').forEach((p) => {
      p.classList.toggle('is-active', p === pill);
    });
    renderNotesGrid();
  });

  el.todayJournalBtn?.addEventListener('click', () => openOrCreateTodayJournal());
  el.newNoteBtn.addEventListener('click', () => createAndOpenNote());
  el.closeAppBtn?.addEventListener('click', async () => {
    await flushActiveNoteSave();
    closeFlowApp('noteflow');
  });

  // Quick capture
  el.captureBody.addEventListener('focus', () => {
    el.captureTitle.classList.remove('hidden');
    el.quickSaveBtn.classList.remove('hidden');
  });

  const submitQuickCapture = async () => {
    const title = el.captureTitle.value.trim();
    const body = el.captureBody.value.trim();
    if (!title && !body) return;
    await upsertNote({
      id: generateNoteId(),
      title,
      html: body ? `<p>${escapeHtml(body)}</p>` : '',
      tags: [],
      notebook: activeNotebook || '',
      pinned: false,
    });
    el.captureTitle.value = '';
    el.captureBody.value = '';
    el.captureTitle.classList.add('hidden');
    el.quickSaveBtn.classList.add('hidden');
    renderNotebooksSidebar();
    renderTagFilters();
    renderNotesGrid();
  };

  el.quickSaveBtn.addEventListener('click', submitQuickCapture);
  el.captureBody.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      submitQuickCapture();
    }
  });

  el.quickChecklistBtn.addEventListener('click', () => {
    createAndOpenNote({
      title: el.captureTitle.value.trim(),
      html: buildCheckRowHtml('checklist', el.captureBody.value.trim()),
    });
    el.captureTitle.value = '';
    el.captureBody.value = '';
  });

  el.quickTodoBtn.addEventListener('click', () => {
    createAndOpenNote({
      title: el.captureTitle.value.trim(),
      html: buildCheckRowHtml('todo', el.captureBody.value.trim()),
    });
    el.captureTitle.value = '';
    el.captureBody.value = '';
  });

  // Note Modal Sheet
  el.noteTitleInput.addEventListener('input', scheduleActiveNoteSave);
  el.noteEditor.addEventListener('keydown', (e) => {
    if (e.key === 'Backspace') {
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0 || !sel.getRangeAt(0).collapsed) return;
      const range = sel.getRangeAt(0);
      const startEl =
        range.startContainer.nodeType === Node.ELEMENT_NODE
          ? range.startContainer
          : range.startContainer.parentElement;
      const row = startEl?.closest('.nf-checklist-item, .nf-todo-item');
      if (!row || !el.noteEditor.contains(row)) return;
      const textSpan = row.querySelector('.nf-check-text');
      const currentText = (textSpan?.textContent || '').replace(/\u200B/g, '').trim();
      if (currentText) return;

      e.preventDefault();
      const prev = row.previousElementSibling;
      if (prev && el.noteEditor.contains(prev)) {
        row.remove();
        const focusTarget = prev.querySelector('.nf-check-text') || prev;
        const nextRange = document.createRange();
        nextRange.selectNodeContents(focusTarget);
        nextRange.collapse(false);
        sel.removeAllRanges();
        sel.addRange(nextRange);
      } else {
        const pEl = document.createElement('p');
        pEl.innerHTML = '<br>';
        row.replaceWith(pEl);
        const nextRange = document.createRange();
        nextRange.setStart(pEl, 0);
        nextRange.collapse(true);
        sel.removeAllRanges();
        sel.addRange(nextRange);
      }
      scheduleActiveNoteSave();
      return;
    }

    if (e.key !== 'Enter' || e.shiftKey) return;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    const startEl =
      range.startContainer.nodeType === Node.ELEMENT_NODE
        ? range.startContainer
        : range.startContainer.parentElement;
    const row = startEl?.closest('.nf-checklist-item, .nf-todo-item');
    if (!row || !el.noteEditor.contains(row)) return;

    e.preventDefault();
    const textSpan = row.querySelector('.nf-check-text');
    const currentText = (textSpan?.textContent || '').replace(/\u200B/g, '').trim();

    if (!currentText) {
      const pEl = document.createElement('p');
      pEl.innerHTML = '<br>';
      row.replaceWith(pEl);
      const nextRange = document.createRange();
      nextRange.setStart(pEl, 0);
      nextRange.collapse(true);
      sel.removeAllRanges();
      sel.addRange(nextRange);
      scheduleActiveNoteSave();
      return;
    }

    let trailingText = '';
    if (textSpan && textSpan.contains(range.startContainer)) {
      const tailRange = document.createRange();
      tailRange.setStart(range.startContainer, range.startOffset);
      tailRange.setEnd(textSpan, textSpan.childNodes.length);
      trailingText = tailRange.toString();
      tailRange.deleteContents();
    }

    const type = row.classList.contains('nf-todo-item') ? 'todo' : 'checklist';
    const wrapper = document.createElement('div');
    wrapper.innerHTML = buildCheckRowHtml(type, trailingText);
    const newRow = wrapper.firstElementChild;
    if (!newRow) return;
    const newSpan = newRow.querySelector('.nf-check-text');
    if (newSpan && !trailingText) {
      newSpan.innerHTML = '<br>';
    }
    row.after(newRow);

    if (newSpan) {
      const nextRange = document.createRange();
      nextRange.setStart(newSpan, 0);
      nextRange.collapse(true);
      sel.removeAllRanges();
      sel.addRange(nextRange);
    }
    scheduleActiveNoteSave();
  });
  el.noteEditor.addEventListener('input', (e) => {
    scheduleActiveNoteSave();
    // Detect `[[` trigger
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      const range = sel.getRangeAt(0);
      const node = range.startContainer;
      if (node.nodeType === Node.TEXT_NODE) {
        const before = (node.textContent || '').slice(0, range.startOffset);
        if (before.endsWith('[[')) {
          openLinkPicker(true);
          return;
        }
      }
    }
    if (e.inputType === 'deleteContentBackward') {
      el.linkPopover.classList.add('hidden');
    }
  });

  // Handle checkbox clicks and deep-link clicks inside the editor
  el.noteEditor.addEventListener('click', async (e) => {
    const checkInput = e.target.closest('.nf-check-input');
    if (checkInput) {
      const row = checkInput.closest('.nf-checklist-item, .nf-todo-item');
      if (row) {
        row.setAttribute('data-checked', checkInput.checked ? 'true' : 'false');
        syncTodoOverdueStates(el.noteEditor);
        scheduleActiveNoteSave();
      }
      return;
    }

    const noteLink = e.target.closest('.nf-note-link');
    if (noteLink) {
      e.preventDefault();
      const targetId = noteLink.getAttribute('data-note-id');
      if (targetId && getNoteById(targetId)) {
        await flushActiveNoteSave();
        openNoteModal(targetId);
      }
      return;
    }

    const suiteLink = e.target.closest('.nf-suite-link');
    if (suiteLink) {
      e.preventDefault();
      const app = suiteLink.getAttribute('data-suite-app');
      const path = suiteLink.getAttribute('data-suite-path');
      if (app && path) {
        openSuiteDocument(app, path);
      }
    }
  });

  initNoteExternalLinks({
    editorEl: el.noteEditor,
    onMutate: scheduleActiveNoteSave,
  });

  initNoteImageResize({
    editorEl: el.noteEditor,
    isNoteOpen: () => Boolean(activeNoteId && !el.modalBackdrop.classList.contains('hidden')),
    onMutate: scheduleActiveNoteSave,
  });

  el.notePinBtn.addEventListener('click', async () => {
    const note = getNoteById(activeNoteId);
    if (!note || note.locked) return;
    const updated = await upsertNote({ ...note, pinned: !note.pinned });
    el.notePinBtn.classList.toggle('is-active', Boolean(updated.pinned));
    renderNotesGrid();
  });

  el.noteReminderBtn.addEventListener('click', () => {
    el.reminderPopover.classList.toggle('hidden');
  });

  el.saveReminderBtn.addEventListener('click', async () => {
    const note = getNoteById(activeNoteId);
    if (!note || note.locked) return;
    const val = el.reminderInput.value || null;
    removeReminderBanner(note.id);
    const updated = await upsertNote({
      ...note,
      reminderAt: val,
      reminderFiredFor: null,
    });
    el.noteReminderBtn.classList.toggle('is-active', Boolean(updated.reminderAt));
    if (updated.reminderAt) {
      el.noteReminderBadge.textContent = `Reminder: ${formatReminder(updated.reminderAt)}`;
      el.noteReminderBadge.classList.remove('hidden');
    } else {
      el.noteReminderBadge.classList.add('hidden');
    }
    el.reminderPopover.classList.add('hidden');
    renderNotesGrid();
    checkDueReminders();
  });

  el.clearReminderBtn.addEventListener('click', async () => {
    const note = getNoteById(activeNoteId);
    if (!note || note.locked) return;
    el.reminderInput.value = '';
    removeReminderBanner(note.id);
    await upsertNote({ ...note, reminderAt: null, reminderFiredFor: null });
    el.noteReminderBtn.classList.remove('is-active');
    el.noteReminderBadge.classList.add('hidden');
    el.reminderPopover.classList.add('hidden');
    renderNotesGrid();
  });

  const tagAutocomplete = initTagAutocomplete({
    inputEl: el.noteTagInput,
    anchorEl: el.noteTagInput.parentElement,
    getAllTags,
    getExcludedTags: () => getNoteById(activeNoteId)?.tags || [],
    onSelectTag: async (tag) => {
      el.noteTagInput.value = tag;
      await commitPendingNoteTags();
      el.noteTagInput.focus();
    },
  });

  el.noteTagInput.addEventListener('keydown', async (e) => {
    if (tagAutocomplete.handleKeydown(e)) return;
    if (e.key !== 'Enter' && e.key !== ',' && e.key !== ' ') return;
    e.preventDefault();
    tagAutocomplete.close();
    await commitPendingNoteTags();
  });

  el.noteTagInput.addEventListener('blur', async () => {
    if (el.noteTagInput.value.trim()) {
      await commitPendingNoteTags();
    }
  });

  const noteTextFormat = initNoteTextFormat({
    editorEl: el.noteEditor,
    fontFamilyEl: document.getElementById('nf-font-family'),
    fontSizeEl: document.getElementById('nf-font-size'),
    fontColorBtn: document.getElementById('nf-font-color-btn'),
    fontColorPopover: document.getElementById('nf-font-color-popover'),
    onMutate: () => scheduleActiveNoteSave(),
  });

  // Formatting toolbar
  el.noteToolbar.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-cmd]');
    if (!btn) return;
    const cmd = btn.dataset.cmd;
    const val = btn.dataset.val || null;
    el.noteEditor.focus();
    document.execCommand(cmd, false, val);
    scheduleActiveNoteSave();
  });

  el.insertChecklistBtn.addEventListener('click', () => insertCheckRow('checklist'));
  el.insertTodoBtn.addEventListener('click', () => insertCheckRow('todo'));
  initTodoDuePicker({
    editorEl: el.noteEditor,
    onMutate: () => scheduleActiveNoteSave(),
  });
  const noteTableTools = initNoteTableTools({
    editorEl: el.noteEditor,
    insertTableBtn: el.insertTableBtn,
    onMutate: () => scheduleActiveNoteSave(),
  });
  el.insertImageBtn.addEventListener('click', attachImageFile);
  initNoteImageDrop({
    editorEl: el.noteEditor,
    getActiveNoteId: () => activeNoteId,
    isNoteOpen: () => !el.modalBackdrop.classList.contains('hidden'),
    insertHtml: insertHtmlAtCaret,
    onMutate: () => scheduleActiveNoteSave(),
    onError: (msg) => showFlowToast(msg),
  });
function replaceTextInEditor(target, replacement) {
  if (!target) return false;
  const walker = document.createTreeWalker(el.noteEditor, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    const idx = (node.nodeValue || '').indexOf(target);
    if (idx !== -1) {
      node.nodeValue =
        node.nodeValue.slice(0, idx) +
        replacement +
        node.nodeValue.slice(idx + target.length);
      scheduleActiveNoteSave();
      return true;
    }
  }
  return false;
}

async function runWritingCheck() {
  if (!el.noteWritingBar) return;
  const text = (el.noteEditor.innerText || '').trim();
  if (!text) {
    el.noteWritingBar.classList.add('hidden');
    showFlowToast('Nothing to check');
    return;
  }

  let issues = [];
  try {
    issues = await checkGrammar(text);
  } catch (err) {
    showFlowToast(`Spellcheck unavailable: ${err}`);
    return;
  }

  el.noteWritingBar.innerHTML = '';
  if (!Array.isArray(issues) || issues.length === 0) {
    el.noteWritingBar.classList.add('hidden');
    showFlowToast('No spelling or grammar issues found');
    return;
  }

  const header = document.createElement('div');
  header.className = 'nf-writing-bar-header';
  const titleSpan = document.createElement('span');
  titleSpan.textContent = `${issues.length} writing ${issues.length === 1 ? 'issue' : 'issues'}`;
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'nf-writing-close';
  closeBtn.textContent = '×';
  closeBtn.addEventListener('click', () => el.noteWritingBar.classList.add('hidden'));
  header.append(titleSpan, closeBtn);

  const list = document.createElement('div');
  list.className = 'nf-writing-issues';

  for (const issue of issues.slice(0, 12)) {
    const row = document.createElement('div');
    row.className = 'nf-writing-issue';

    const msg = document.createElement('span');
    msg.className = 'nf-writing-issue-text';
    msg.textContent = `${issue.problem_text ? `"${issue.problem_text}" — ` : ''}${issue.message}`;

    const actions = document.createElement('div');
    actions.className = 'nf-writing-issue-actions';

    for (const sug of (issue.suggestions || []).slice(0, 3)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'nf-writing-suggestion';
      btn.textContent = sug;
      btn.addEventListener('click', () => {
        if (replaceTextInEditor(issue.problem_text, sug)) {
          runWritingCheck();
        }
      });
      actions.appendChild(btn);
    }

    if (issue.kind === 'Spelling' && issue.problem_text) {
      const dictBtn = document.createElement('button');
      dictBtn.type = 'button';
      dictBtn.className = 'nf-writing-add-dict';
      dictBtn.textContent = 'Add to Dictionary';
      dictBtn.addEventListener('click', async () => {
        await addWordToDictionary(issue.problem_text);
        showFlowToast(`Added "${issue.problem_text}" to dictionary`);
        runWritingCheck();
      });
      actions.appendChild(dictBtn);
    }

    row.append(msg, actions);
    list.appendChild(row);
  }

  el.noteWritingBar.append(header, list);
  el.noteWritingBar.classList.remove('hidden');
}

  el.insertFileBtn.addEventListener('click', attachFileReference);
  el.insertLinkBtn.addEventListener('click', () => openLinkPicker(false));
  el.checkWritingBtn?.addEventListener('click', runWritingCheck);

  el.noteEditor.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    openSharedTextContextMenu({
      clientX: e.clientX,
      clientY: e.clientY,
      editableEl: el.noteEditor,
      activeIssue: getIssueAtPoint(e.clientX, e.clientY),
      targetNode: e.target,
      tableTools: noteTableTools.getToolsForNode(e.target),
      onMutate: () => scheduleActiveNoteSave(),
      onRefreshProofing: () => scheduleLiveProofing(true),
      fontFamilyEl: document.getElementById('nf-font-family'),
      fontSizeEl: document.getElementById('nf-font-size'),
      onApplyFontSize: (px) => noteTextFormat.applyFontSize(px),
      features: { fontRow: true, alignment: true },
    });
  });
  window.addEventListener('resize', () => repositionGrammarHighlights(el.noteEditor));

  el.noteSendBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    el.reminderPopover.classList.add('hidden');
    const willOpen = el.sendAppPopover.classList.contains('hidden');
    el.sendAppPopover.classList.toggle('hidden', !willOpen);
    el.noteSendBtn.setAttribute('aria-expanded', String(willOpen));
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.nf-send-wrap')) {
      el.sendAppPopover.classList.add('hidden');
      el.noteSendBtn.setAttribute('aria-expanded', 'false');
    }
    if (!e.target.closest('.nf-reminder-wrap')) {
      el.reminderPopover.classList.add('hidden');
    }
  });

  el.sendWordFlowBtn.addEventListener('click', async () => {
    el.sendAppPopover.classList.add('hidden');
    el.noteSendBtn.setAttribute('aria-expanded', 'false');
    await flushActiveNoteSave();
    const note = getNoteById(activeNoteId);
    if (!note || note.locked) return;
    await sendFlowHandoff('wordflow', {
      kind: 'text',
      text: noteToPlainText(note),
      html: `<p><strong>${escapeHtml(note.title || 'NoteFlow Note')}</strong></p>${note.html}`,
      source: 'noteflow',
      timestamp: Date.now(),
    });
  });

  el.sendBoardFlowBtn.addEventListener('click', async () => {
    el.sendAppPopover.classList.add('hidden');
    el.noteSendBtn.setAttribute('aria-expanded', 'false');
    await flushActiveNoteSave();
    const note = getNoteById(activeNoteId);
    if (!note || note.locked) return;
    await sendFlowHandoff('boardflow', {
      kind: 'shapes',
      shapes: noteToBoardFlowShapes(note),
      source: 'noteflow',
      timestamp: Date.now(),
    });
  });

  el.sendTaskFlowBtn?.addEventListener('click', async () => {
    el.sendAppPopover.classList.add('hidden');
    el.noteSendBtn.setAttribute('aria-expanded', 'false');
    await flushActiveNoteSave();
    const note = getNoteById(activeNoteId);
    if (!note || note.locked) return;

    const wrapper = document.createElement('div');
    wrapper.innerHTML = note.html || '';
    const mdLines = [];
    const splitItems = [];

    const extractCheckRow = (row) => {
      const box = row.querySelector('input[type="checkbox"]');
      const checked = Boolean(box?.checked || row.classList.contains('is-checked'));
      const textEl = row.querySelector('.nf-check-text') || row;
      const text = (textEl.textContent || '').replace(/\u200B/g, '').trim();
      const due = row.dataset.due || row.querySelector('.nf-todo-due-btn')?.dataset.due || '';
      return { text, checked, dueDate: /^\d{4}-\d{2}-\d{2}$/.test(due) ? due : '' };
    };

    Array.from(wrapper.childNodes).forEach((node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        const txt = (node.nodeValue || '').trim();
        if (txt) mdLines.push(txt);
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      if (node.classList.contains('nf-checklist-item') || node.classList.contains('nf-todo-item')) {
        const item = extractCheckRow(node);
        if (item.text) {
          mdLines.push(`- [${item.checked ? 'x' : ' '}] ${item.text}`);
          splitItems.push(item);
        }
        return;
      }
      const tag = node.tagName;
      if (tag === 'UL' || tag === 'OL') {
        Array.from(node.querySelectorAll(':scope > li')).forEach((li, idx) => {
          if (li.classList.contains('nf-checklist-item') || li.classList.contains('nf-todo-item')) {
            const item = extractCheckRow(li);
            if (item.text) {
              mdLines.push(`- [${item.checked ? 'x' : ' '}] ${item.text}`);
              splitItems.push(item);
            }
          } else {
            const txt = (li.textContent || '').trim();
            if (txt) {
              mdLines.push(tag === 'OL' ? `${idx + 1}. ${txt}` : `- ${txt}`);
              splitItems.push({ text: txt, checked: false, dueDate: '' });
            }
          }
        });
        return;
      }
      const txt = (node.innerText || node.textContent || '').trim();
      if (!txt) return;
      if (tag === 'H1') mdLines.push(`# ${txt}`);
      else if (tag === 'H2') mdLines.push(`## ${txt}`);
      else if (tag === 'BLOCKQUOTE') mdLines.push(`> ${txt}`);
      else mdLines.push(txt);
    });

    const markdown = mdLines.join('\n\n') || noteToPlainText(note);
    await sendFlowHandoff('taskflow', {
      kind: 'from-noteflow',
      noteId: note.id,
      title: note.title?.trim() || 'Untitled Note',
      markdown,
      items: splitItems,
      tags: Array.isArray(note.tags) ? [...note.tags] : [],
      source: 'noteflow',
      timestamp: Date.now(),
    });
  });

  el.deleteNoteBtn.addEventListener('click', () => openDeleteConfirm(activeNoteId));

  el.deleteConfirmCancelBtn?.addEventListener('click', closeDeleteConfirm);
  el.deleteConfirmBackdrop?.addEventListener('click', (e) => {
    if (e.target === el.deleteConfirmBackdrop) closeDeleteConfirm();
  });

  el.deleteConfirmBtn?.addEventListener('click', async () => {
    const targetId = pendingDeleteNoteId;
    const notebookToDelete = pendingDeleteNotebook;
    if (notebookToDelete) {
      closeDeleteConfirm();
      if (activeNotebook === notebookToDelete) activeNotebook = null;
      await removeNotebook(notebookToDelete);
      renderNotebooksSidebar();
      renderNotesGrid();
      showFlowToast('Notebook deleted');
      return;
    }
    closeDeleteConfirm();
    if (!targetId) return;
    if (activeNoteId === targetId) {
      activeNoteId = null;
      el.modalBackdrop.classList.add('hidden');
    }
    removeReminderBanner(targetId);
    await removeNote(targetId);
    renderNotebooksSidebar();
    renderTagFilters();
    renderNotesGrid();
    showFlowToast('Note deleted');
  });

  el.closeNoteBtn.addEventListener('click', closeNoteModal);
  el.modalBackdrop.addEventListener('click', (e) => {
    if (e.target === el.modalBackdrop) closeNoteModal();
  });

  el.toggleBacklinksBtn.addEventListener('click', () => {
    el.backlinksList.classList.toggle('hidden');
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!el.linkPopover.classList.contains('hidden')) {
        el.linkPopover.classList.add('hidden');
        return;
      }
      if (el.deleteConfirmBackdrop && !el.deleteConfirmBackdrop.classList.contains('hidden')) {
        closeDeleteConfirm();
        return;
      }
      if (!el.modalBackdrop.classList.contains('hidden')) {
        closeNoteModal();
      }
    }
  });
}

async function init() {
  hydrateElRefs();
  const settings = await loadSettings();
  applyThemeSetting(settings.theme);
  applyFontSizeSetting(settings.fontSize);
  
  const settingsDrawer = initSettingsDrawer({
    onChange: async ({ reloadNotes } = {}) => {
      if (reloadNotes) {
        await loadAllNotes();
        renderTagFilters();
      }
      renderNotesGrid();
    },
  });

  const sidebarOpen = settings.sidebarOpen !== false;
  el.notebooksSidebar.classList.toggle('is-collapsed', !sidebarOpen);
  el.toggleSidebarBtn.classList.toggle('is-active', sidebarOpen);

  bindEvents(settingsDrawer);
  cardMenuController = initCardMenuController({
    onCopy: async (note) => {
      if (!note || note.locked) return;
      try {
        const baseTitle = note.title?.trim() || 'Untitled Note';
        await upsertNote({
          id: generateNoteId(),
          title: `Copy of ${baseTitle}`,
          html: note.html || '',
          tags: Array.isArray(note.tags) ? [...note.tags] : [],
          notebook: note.notebook || '',
          pinned: false,
          reminderAt: null,
          reminderFiredFor: null,
          links: Array.isArray(note.links) ? note.links.map((l) => ({ ...l })) : [],
        });
        renderNotebooksSidebar();
        renderTagFilters();
        renderNotesGrid();
        showFlowToast('Note duplicated');
      } catch {
        showFlowToast('Could not copy note');
      }
    },
    onDelete: (note) => openDeleteConfirm(note?.id),
  });
  linksOverlay = initNoteLinksOverlay({
    gridEl: el.notesGrid,
    getNoteById,
    getBacklinksForNote,
    isEnabled: () => getSettings().showNoteLinkLines !== false,
  });
  await invoke('get_notes_assets_dir').catch(() => {});
  await loadAllNotes();
  renderNotebooksSidebar();
  renderTagFilters();
  renderNotesGrid();
  refreshIcons();
  startReminderPolling();
  startNotesSyncWatcher({
    getNotes,
    loadAllNotes,
    isPaused: () => noteSaveTimer !== null,
    onNotesChanged: () => {
      renderNotebooksSidebar();
      renderTagFilters();
      renderNotesGrid();
      if (activeNoteId && !noteSaveTimer) {
        const active = getNoteById(activeNoteId);
        if (active && !active.locked) {
          if (el.noteTitleInput.value !== (active.title || '')) {
            el.noteTitleInput.value = active.title || '';
          }
          const nextHtml = active.html || '';
          if (el.noteEditor.innerHTML !== nextHtml) {
            el.noteEditor.innerHTML = nextHtml;
            syncTodoOverdueStates(el.noteEditor);
            syncEditorCheckStates();
          }
        }
      }
    },
  });

  startFlowHandoffListener(async (payload) => {
    if (!payload) return;
    if (payload.kind === 'new-document') {
      await createAndOpenNote();
      return;
    }
    if (payload.kind === 'open-file' && typeof payload.path === 'string') {
      const id = payload.path.replace(/^noteflow:\/\//, '');
      if (getNoteById(id)) {
        openNoteModal(id);
      }
      return;
    }
    if ((payload.kind === 'text' && payload.text) || (payload.kind === 'image' && payload.src)) {
      const isImg = payload.kind === 'image';
      const safeSrc = isImg ? String(payload.src).replace(/"/g, '&quot;') : '';
      const snippetHtml = isImg
        ? `<p><img src="${safeSrc}" alt="" /></p>`
        : payload.html || `<p>${escapeHtml(payload.text).replace(/\n/g, '<br>')}</p>`;
      const availableNotes = getNotes().filter((n) => !n.locked);
      if (availableNotes.length > 0) {
        const existing = document.getElementById('nf-drop-dest-backdrop');
        existing?.remove();

        const backdrop = document.createElement('div');
        backdrop.id = 'nf-drop-dest-backdrop';
        backdrop.className = 'nf-drop-dest-backdrop';

        const modal = document.createElement('div');
        modal.className = 'nf-drop-dest-modal';
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.setAttribute('aria-label', 'Add to NoteFlow');

        const header = document.createElement('div');
        header.className = 'nf-drop-dest-header';
        const titleEl = document.createElement('h3');
        titleEl.className = 'nf-drop-dest-title';
        titleEl.textContent = 'Add to NoteFlow';
        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'nf-drop-dest-close';
        closeBtn.setAttribute('aria-label', 'Close');
        closeBtn.textContent = '×';
        header.append(titleEl, closeBtn);

        const body = document.createElement('div');
        body.className = 'nf-drop-dest-body';
        const previewEl = document.createElement('div');
        previewEl.className = 'nf-drop-dest-preview';
        previewEl.textContent = isImg ? `Image: ${payload.title || 'Dropped Image'}` : payload.text.slice(0, 180);

        const labelEl = document.createElement('label');
        labelEl.className = 'nf-drop-dest-label';
        labelEl.textContent = 'Add to an existing note or create a new note:';

        const selectEl = document.createElement('select');
        selectEl.className = 'nf-drop-dest-select';
        availableNotes.forEach((n) => {
          const opt = document.createElement('option');
          opt.value = n.id;
          opt.textContent = n.title?.trim() || 'Untitled Note';
          selectEl.appendChild(opt);
        });
        body.append(previewEl, labelEl, selectEl);

        const footer = document.createElement('div');
        footer.className = 'nf-drop-dest-footer';
        const newBtn = document.createElement('button');
        newBtn.type = 'button';
        newBtn.className = 'nf-drop-dest-btn';
        newBtn.textContent = 'Create New Note';

        const appendBtn = document.createElement('button');
        appendBtn.type = 'button';
        appendBtn.className = 'nf-drop-dest-btn is-primary';
        appendBtn.textContent = 'Add to Selected Note';
        footer.append(newBtn, appendBtn);

        modal.append(header, body, footer);
        backdrop.appendChild(modal);
        document.getElementById('view-noteflow')?.appendChild(backdrop);

        const closePrompt = () => backdrop.remove();
        closeBtn.addEventListener('click', closePrompt);
        backdrop.addEventListener('click', (e) => {
          if (e.target === backdrop) closePrompt();
        });

        newBtn.addEventListener('click', async () => {
          closePrompt();
          await createAndOpenNote({
            title: payload.title || (isImg ? 'Image Note' : 'New Note'),
            html: snippetHtml,
          });
        });

        appendBtn.addEventListener('click', async () => {
          const targetNote = getNoteById(selectEl.value);
          closePrompt();
          if (!targetNote) return;
          await upsertNote({
            ...targetNote,
            html: `${targetNote.html || ''}${snippetHtml}`,
            updatedAt: new Date().toISOString(),
          });
          renderNotesGrid();
          openNoteModal(targetNote.id);
        });
        return;
      }
      await createAndOpenNote({
        title: payload.title || (isImg ? 'Image Note' : 'New Note'),
        html: snippetHtml,
      });
      return;
    }
    if (payload.kind === 'shapes' && Array.isArray(payload.shapes)) {
      const text = payload.shapes
        .map((s) => (s.text || '').trim())
        .filter(Boolean)
        .join('\n\n');
      await createAndOpenNote({
        title: 'From BoardFlow',
        html: text ? `<p>${escapeHtml(text).replace(/\n/g, '<br>')}</p>` : '',
      });
    }
  });
}

export { init as initApp };
