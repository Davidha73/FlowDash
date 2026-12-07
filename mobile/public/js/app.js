import {
  getAllNotes,
  getNote,
  putNote,
  removeNote,
  getQueue,
  enqueueMutation,
} from './db.js';
import { apiFetch, pushNotebooksMeta, syncWithServer, getAuthToken, setAuthToken } from './sync.js';
import { renderTagFilterBar, createNoteCard } from './cardView.js';
import { syncRichCheckboxes, wireRichEditor, renderEditorTags } from './editor.js';
import { renderSidebarDrawer } from './sidebar.js';
import { initMobileImageResize } from './imageResize.js';
import {
  decryptNoteWithSessionKey,
  encryptPayloadIfProtected,
  isNotebookProtected,
  isNoteLocked,
  isProtectedNotebookNote,
  lockNotebookSession,
  removeNotebookPassword,
  setNotebookPassword,
  unlockNoteWithPassword,
} from './notebookLock.js';

const THEME_KEY = 'noteflow_theme';
const NOTEBOOKS_KEY = 'noteflow_notebooks';

const els = {
  homeView: document.getElementById('homeView'),
  editorView: document.getElementById('editorView'),
  menuBtn: document.getElementById('menuBtn'),
  drawerBackdrop: document.getElementById('drawerBackdrop'),
  sidebarDrawer: document.getElementById('sidebarDrawer'),
  closeDrawerBtn: document.getElementById('closeDrawerBtn'),
  drawerBody: document.getElementById('drawerBody'),
  tagFilterBar: document.getElementById('tagFilterBar'),
  pinnedSection: document.getElementById('pinnedSection'),
  pinnedGrid: document.getElementById('pinnedGrid'),
  homePageTitle: document.getElementById('homePageTitle'),
  homePageCount: document.getElementById('homePageCount'),
  otherHeading: document.getElementById('otherHeading'),
  notesGrid: document.getElementById('notesGrid'),
  emptyState: document.getElementById('emptyState'),
  searchInput: document.getElementById('searchInput'),
  noteTitleInput: document.getElementById('noteTitleInput'),
  editorTimestamp: document.getElementById('editorTimestamp'),
  editorUndoBtn: document.getElementById('editorUndoBtn'),
  editorDoneBtn: document.getElementById('editorDoneBtn'),
  editorMenuWrap: document.getElementById('editorMenuWrap'),
  editorMenuBtn: document.getElementById('editorMenuBtn'),
  editorMenuPopover: document.getElementById('editorMenuPopover'),
  pinToggleBtn: document.getElementById('pinToggleBtn'),
  pinToggleLabel: document.getElementById('pinToggleLabel'),
  editorMetaBar: document.getElementById('editorMetaBar'),
  editorTagsList: document.getElementById('editorTagsList'),
  tagAddInput: document.getElementById('tagAddInput'),
  notebookInput: document.getElementById('notebookInput'),
  formatToolbarWrap: document.getElementById('formatToolbarWrap'),
  formatToolbar: document.getElementById('formatToolbar'),
  editorImageInput: document.getElementById('editorImageInput'),
  richEditor: document.getElementById('richEditor'),
  plainEditor: document.getElementById('plainEditor'),
  newNoteBtn: document.getElementById('newNoteBtn'),
  deleteNoteBtn: document.getElementById('deleteNoteBtn'),
  backBtn: document.getElementById('backBtn'),
  conflictBanner: document.getElementById('conflictBanner'),
  keepMineBtn: document.getElementById('keepMineBtn'),
  takeServerBtn: document.getElementById('takeServerBtn'),
  settingsBtn: document.getElementById('settingsBtn'),
  settingsDialog: document.getElementById('settingsDialog'),
  settingsForm: document.getElementById('settingsForm'),
  closeSettingsBtn: document.getElementById('closeSettingsBtn'),
  themeSegmented: document.getElementById('themeSegmented'),
  tokenInput: document.getElementById('tokenInput'),
  toggleTokenVisBtn: document.getElementById('toggleTokenVisBtn'),
  confirmDeleteDialog: document.getElementById('confirmDeleteDialog'),
  confirmDeleteForm: document.getElementById('confirmDeleteForm'),
  confirmDeleteTitle: document.getElementById('confirmDeleteTitle'),
  confirmDeleteMessage: document.getElementById('confirmDeleteMessage'),
  cancelDeleteBtn: document.getElementById('cancelDeleteBtn'),
  newNotebookDialog: document.getElementById('newNotebookDialog'),
  newNotebookForm: document.getElementById('newNotebookForm'),
  newNotebookTitle: document.getElementById('newNotebookTitle'),
  newNotebookNameInput: document.getElementById('newNotebookNameInput'),
  cancelNewNotebookBtn: document.getElementById('cancelNewNotebookBtn'),
  submitNewNotebookBtn: document.getElementById('submitNewNotebookBtn'),
  unlockNoteDialog: document.getElementById('unlockNoteDialog'),
  unlockNoteForm: document.getElementById('unlockNoteForm'),
  unlockNoteTitle: document.getElementById('unlockNoteTitle'),
  unlockNoteDesc: document.getElementById('unlockNoteDesc'),
  unlockNotePassword: document.getElementById('unlockNotePassword'),
  unlockNoteError: document.getElementById('unlockNoteError'),
  cancelUnlockNoteBtn: document.getElementById('cancelUnlockNoteBtn'),
  notebookLockDialog: document.getElementById('notebookLockDialog'),
  notebookLockForm: document.getElementById('notebookLockForm'),
  notebookLockTitle: document.getElementById('notebookLockTitle'),
  notebookLockDesc: document.getElementById('notebookLockDesc'),
  notebookLockPassWrap: document.getElementById('notebookLockPassWrap'),
  notebookLockConfirmWrap: document.getElementById('notebookLockConfirmWrap'),
  notebookLockPassword: document.getElementById('notebookLockPassword'),
  notebookLockConfirm: document.getElementById('notebookLockConfirm'),
  notebookLockError: document.getElementById('notebookLockError'),
  cancelNotebookLockBtn: document.getElementById('cancelNotebookLockBtn'),
  submitNotebookLockBtn: document.getElementById('submitNotebookLockBtn'),
};

let activePath = null;
let activePinned = false;
let activeTags = [];
let activeNavFilter = { type: 'all', value: '' };
let notesCache = [];
let saveTimer = null;
let isSyncing = false;
let isEditorDirty = false;
let pendingDeletePath = null;
let pendingDeleteNotebook = null;
let pendingRenameNotebook = null;
let pendingUnlockNote = null;
let pendingLockNotebook = null;

function getSavedTheme() {
  return localStorage.getItem(THEME_KEY) || 'system';
}

function applyTheme(theme) {
  if (theme === 'light' || theme === 'dark') {
    document.documentElement.dataset.theme = theme;
  } else {
    delete document.documentElement.dataset.theme;
  }
}

function setDrawerOpen(open) {
  els.sidebarDrawer.classList.toggle('is-open', open);
  els.drawerBackdrop.classList.toggle('is-hidden', !open);
}

function isJsonPath(notePath) {
  return Boolean(notePath && notePath.toLowerCase().endsWith('.json'));
}

function setBadge() {}

function showEditor(show) {
  els.homeView.classList.toggle('is-hidden', show);
  els.editorView.classList.toggle('is-hidden', !show);
  els.menuBtn.classList.toggle('is-hidden', show);
  els.backBtn.classList.toggle('is-hidden', !show);
  els.newNoteBtn.classList.toggle('is-hidden', show);
  els.settingsBtn.classList.toggle('is-hidden', show);
  els.editorUndoBtn.classList.toggle('is-hidden', !show);
  els.editorMenuWrap.classList.toggle('is-hidden', !show);
  els.editorDoneBtn.classList.add('is-hidden');
  els.editorMenuPopover.classList.add('is-hidden');
  if (!show && els.formatToolbarWrap) {
    els.formatToolbarWrap.classList.remove('is-keyboard-open');
    els.formatToolbarWrap.style.top = '';
    els.formatToolbarWrap.style.bottom = '';
  }
  if (show) setDrawerOpen(false);
}

function formatEditorTimestamp(ms) {
  const date = new Date(ms || Date.now());
  const datePart = date.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const timePart = date.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
  return `${datePart} at ${timePart}`;
}

function syncEditorPinUI() {
  els.pinToggleBtn.classList.toggle('is-pinned', activePinned);
  els.pinToggleLabel.textContent = activePinned ? 'Unpin Note' : 'Pin Note';
}

function getCustomNotebooks() {
  try {
    const raw = localStorage.getItem(NOTEBOOKS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    const list = Array.isArray(parsed) ? [...parsed] : [];
    const locksRaw = localStorage.getItem('noteflow_mobile_locks');
    const locks = locksRaw ? JSON.parse(locksRaw) : {};
    if (locks && typeof locks === 'object') {
      for (const name of Object.keys(locks)) {
        const clean = String(name || '').trim();
        if (clean && !list.includes(clean)) list.push(clean);
      }
    }
    return list;
  } catch {
    return [];
  }
}

function addCustomNotebook(name) {
  const clean = String(name || '').trim();
  if (!clean) return;
  const current = getCustomNotebooks();
  if (!current.includes(clean)) {
    current.push(clean);
    localStorage.setItem(NOTEBOOKS_KEY, JSON.stringify(current));
  }
}

function removeCustomNotebook(name) {
  const clean = String(name || '').trim();
  if (!clean) return;
  const current = getCustomNotebooks().filter((n) => n !== clean);
  localStorage.setItem(NOTEBOOKS_KEY, JSON.stringify(current));
}

function renderGrid() {
  renderSidebarDrawer(
    els.drawerBody,
    notesCache,
    activeNavFilter,
    (nextFilter) => {
      activeNavFilter = nextFilter;
      setDrawerOpen(false);
      renderGrid();
    },
    {
      customNotebooks: getCustomNotebooks(),
      isNotebookProtected,
      onToggleNotebookLock: (nbName) => {
        openNotebookLockDialogFor(nbName);
      },
      onRenameNotebook: (nbName) => {
        openRenameNotebookDialog(nbName);
      },
      onDeleteNotebook: (nbName) => {
        openDeleteNotebookConfirmation(nbName);
      },
      onAddNotebook: () => {
        pendingRenameNotebook = null;
        if (els.newNotebookTitle) els.newNotebookTitle.textContent = 'New Notebook';
        if (els.submitNewNotebookBtn) els.submitNewNotebookBtn.textContent = 'Create';
        els.newNotebookNameInput.value = '';
        els.newNotebookDialog.showModal();
        els.newNotebookNameInput.focus();
      },
    }
  );

  const activeTagChip = activeNavFilter.type === 'tag' ? activeNavFilter.value : '';
  renderTagFilterBar(els.tagFilterBar, notesCache, activeTagChip, (tag) => {
    activeNavFilter = tag ? { type: 'tag', value: tag } : { type: 'all', value: '' };
    renderGrid();
  });

  const query = els.searchInput.value.trim().toLowerCase();
  const filtered = notesCache.filter((n) => {
    if (
      (activeNavFilter.type === 'all' || activeNavFilter.type === 'pinned') &&
      isProtectedNotebookNote(n)
    ) {
      return false;
    }
    if (activeNavFilter.type === 'pinned' && !n.pinned) return false;
    if (activeNavFilter.type === 'notebook' && (n.notebook || '').trim() !== activeNavFilter.value) {
      return false;
    }
    if (activeNavFilter.type === 'tag' && !(n.tags || []).includes(activeNavFilter.value)) {
      return false;
    }
    if (!query) return true;
    return (
      (n.title || '').toLowerCase().includes(query) ||
      n.path.toLowerCase().includes(query) ||
      (n.content || '').toLowerCase().includes(query) ||
      (n.tags || []).some((t) => t.toLowerCase().includes(query))
    );
  });

  const pinnedNotes = filtered.filter((n) => n.pinned);
  const otherNotes = filtered.filter((n) => !n.pinned);

  els.pinnedGrid.replaceChildren();
  els.notesGrid.replaceChildren();

  const cardHandlers = {
    onOpen: openNote,
    onTogglePin: async (note) => {
      await saveNoteMutation(note.path, {
        ...note,
        pinned: !note.pinned,
      });
      await runSync();
    },
    onToggleCheck: async (note, updatedHtml) => {
      await saveNoteMutation(note.path, {
        ...note,
        html: updatedHtml,
      });
      await runSync();
    },
    onDuplicate: async (note) => {
      await duplicateNote(note);
    },
    onDelete: (note) => {
      openDeleteConfirmation(note);
    },
  };

  for (const note of pinnedNotes) {
    els.pinnedGrid.appendChild(createNoteCard(note, cardHandlers));
  }
  for (const note of otherNotes) {
    els.notesGrid.appendChild(createNoteCard(note, cardHandlers));
  }

  els.pinnedSection.classList.toggle('is-hidden', pinnedNotes.length === 0);
  els.otherHeading.classList.toggle('is-hidden', pinnedNotes.length === 0 || otherNotes.length === 0);
  els.emptyState.classList.toggle('is-hidden', filtered.length > 0);

  if (els.homePageTitle) {
    if (activeNavFilter.type === 'pinned') {
      els.homePageTitle.textContent = 'Pinned';
    } else if (activeNavFilter.type === 'notebook') {
      els.homePageTitle.textContent = activeNavFilter.value;
    } else if (activeNavFilter.type === 'tag') {
      els.homePageTitle.textContent = `#${activeNavFilter.value}`;
    } else {
      els.homePageTitle.textContent = 'All Notes';
    }
  }
  if (els.homePageCount) {
    const count = filtered.length;
    els.homePageCount.textContent = count === 1 ? '1 Note' : `${count} Notes`;
  }
}

async function refreshFromDb() {
  notesCache = await getAllNotes();
  for (const note of notesCache) {
    if (note.notebook) addCustomNotebook(note.notebook);
  }
  notesCache.sort((a, b) => {
    if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
    return (b.mtimeMs || 0) - (a.mtimeMs || 0);
  });
  renderGrid();

  if (activePath) {
    const current = notesCache.find((n) => n.path === activePath);
    if (current) {
      els.conflictBanner.classList.toggle('is-hidden', !current.conflictServerNote);
      if (!isEditorDirty && !current.dirty && !current.encrypted && isJsonPath(current.path)) {
        if (els.noteTitleInput.value !== (current.title || '')) {
          els.noteTitleInput.value = current.title || '';
        }
        const nextHtml = current.html || '';
        if (els.richEditor.innerHTML !== nextHtml) {
          els.richEditor.innerHTML = nextHtml;
          syncRichCheckboxes(els.richEditor);
        }
      }
    }
  }
}

async function openNote(notePath, decryptedOverride = null) {
  const rawNote = await getNote(notePath);
  if (!rawNote) return;

  if (isNoteLocked(rawNote) && !decryptedOverride) {
    pendingUnlockNote = rawNote;
    els.unlockNoteTitle.textContent = `Unlock "${rawNote.title || 'Note'}"`;
    els.unlockNoteDesc.textContent = rawNote.notebook
      ? `Enter password for "${rawNote.notebook}" to view this note.`
      : 'Enter password to view this note.';
    els.unlockNotePassword.value = '';
    els.unlockNoteError.classList.add('is-hidden');
    els.unlockNoteDialog.showModal();
    els.unlockNotePassword.focus();
    return;
  }

  let resolvedOverride = decryptedOverride;
  if (rawNote.encrypted && !resolvedOverride && !isNoteLocked(rawNote)) {
    try {
      resolvedOverride = await decryptNoteWithSessionKey(rawNote);
    } catch {
      resolvedOverride = null;
    }
  }

  if (rawNote.encrypted && !resolvedOverride) {
    lockNotebookSession(rawNote.notebook || '');
    pendingUnlockNote = rawNote;
    els.unlockNoteTitle.textContent = `Unlock "${rawNote.title || 'Note'}"`;
    els.unlockNoteDesc.textContent = rawNote.notebook
      ? `Enter password for "${rawNote.notebook}" to view this note.`
      : 'Enter password to view this note.';
    els.unlockNotePassword.value = '';
    els.unlockNoteError.classList.add('is-hidden');
    els.unlockNoteDialog.showModal();
    els.unlockNotePassword.focus();
    return;
  }

  const note = resolvedOverride ? { ...rawNote, ...resolvedOverride } : rawNote;
  activePath = note.path;
  activePinned = Boolean(note.pinned);
  activeTags = [...(note.tags || [])];
  isEditorDirty = false;

  const jsonNote = isJsonPath(note.path);
  els.editorTimestamp.textContent = formatEditorTimestamp(note.mtimeMs);
  els.editorMetaBar.classList.toggle('is-hidden', !jsonNote);
  els.formatToolbarWrap.classList.toggle('is-hidden', !jsonNote);
  els.richEditor.classList.toggle('is-hidden', !jsonNote);
  els.plainEditor.classList.toggle('is-hidden', jsonNote);
  els.pinToggleBtn.classList.toggle('is-hidden', !jsonNote);
  syncEditorPinUI();

  if (jsonNote) {
    els.noteTitleInput.placeholder = 'Note title';
    els.noteTitleInput.value = note.title || '';
    els.notebookInput.value = note.notebook || '';
    if (note.html) {
      els.richEditor.innerHTML = note.html;
    } else if (note.content) {
      els.richEditor.replaceChildren(
        ...note.content.split('\n').map((line) => {
          const p = document.createElement('p');
          p.textContent = line;
          return p;
        })
      );
    } else {
      els.richEditor.innerHTML = '';
    }
    syncRichCheckboxes(els.richEditor);
    renderEditorTags(els.editorTagsList, activeTags, removeTag);
  } else {
    els.noteTitleInput.placeholder = 'folder/note.md';
    els.noteTitleInput.value = note.path;
    els.plainEditor.value = note.content || '';
  }

  els.conflictBanner.classList.toggle('is-hidden', !note.conflictServerNote);
  showEditor(true);
}

async function saveNoteMutation(targetPath, noteData, forceOverwrite = false) {
  const existing = await getNote(targetPath);
  const expectedMtime = forceOverwrite ? null : existing?.mtimeMs ?? null;
  const jsonNote = isJsonPath(targetPath);

  const record = {
    path: targetPath,
    title: noteData.title || (jsonNote ? 'Untitled Note' : targetPath),
    format: jsonNote ? 'noteflow-json' : 'text',
    pinned: Boolean(noteData.pinned),
    tags: Array.isArray(noteData.tags) ? noteData.tags : [],
    notebook: noteData.notebook || '',
    html: noteData.html !== undefined ? noteData.html : (existing?.html || ''),
    content: noteData.content ?? '',
    encrypted: Boolean(existing?.encrypted),
    salt: existing?.salt || '',
    iv: existing?.iv || '',
    ct: existing?.ct || '',
    mtimeMs: existing?.mtimeMs || Date.now(),
    dirty: true,
    conflictServerNote: null,
  };

  const storedRecord = jsonNote ? await encryptPayloadIfProtected(record) : record;
  await putNote(storedRecord);
  await enqueueMutation({
    path: targetPath,
    title: storedRecord.title,
    pinned: storedRecord.pinned,
    tags: storedRecord.tags,
    notebook: storedRecord.notebook,
    html: jsonNote ? storedRecord.html : undefined,
    content: storedRecord.content,
    encrypted: Boolean(storedRecord.encrypted),
    salt: storedRecord.salt || '',
    iv: storedRecord.iv || '',
    ct: storedRecord.ct || '',
    action: 'save',
    expectedMtime,
  });

  setBadge('pending', 'Pending');
  await refreshFromDb();
}

async function queueCurrentNoteSave(forceOverwrite = false) {
  if (!activePath) return;
  const jsonNote = isJsonPath(activePath);

  if (jsonNote) {
    await saveNoteMutation(
      activePath,
      {
        title: els.noteTitleInput.value.trim() || 'Untitled Note',
        pinned: activePinned,
        tags: activeTags,
        notebook: els.notebookInput.value.trim(),
        html: els.richEditor.innerHTML,
        content: els.richEditor.innerText || '',
      },
      forceOverwrite
    );
    return;
  }

  const rawPath = els.noteTitleInput.value.trim() || `note-${Date.now()}.md`;
  const targetPath =
    rawPath.endsWith('.md') || rawPath.endsWith('.txt') || rawPath.endsWith('.json')
      ? rawPath
      : `${rawPath}.md`;
  els.noteTitleInput.value = targetPath;

  if (activePath !== targetPath) {
    await removeNote(activePath);
    await enqueueMutation({ path: activePath, action: 'delete' });
    activePath = targetPath;
  }

  await saveNoteMutation(
    targetPath,
    {
      title: targetPath,
      content: els.plainEditor.value,
    },
    forceOverwrite
  );
}

async function runSync() {
  if (isSyncing) return;
  if (!navigator.onLine) {
    setBadge('offline', 'Offline');
    return;
  }

  isSyncing = true;
  setBadge('syncing', 'Syncing...');
  try {
    const result = await syncWithServer();
    await refreshFromDb();
    if (result.status === 'conflict') {
      setBadge('conflict', 'Conflict');
    } else if (result.status === 'offline') {
      setBadge('offline', 'Offline');
    } else {
      const queue = await getQueue();
      setBadge(queue.length ? 'pending' : 'synced', queue.length ? 'Pending' : 'Synced');
    }
  } catch {
    setBadge('error', 'Sync error');
  } finally {
    isSyncing = false;
  }
}

async function duplicateNote(note) {
  const jsonNote = isJsonPath(note.path);
  const rand = Math.random().toString(36).slice(2, 7);
  let targetPath;
  if (jsonNote) {
    targetPath = `note_${Date.now()}_${rand}.json`;
  } else {
    const dotIdx = note.path.lastIndexOf('.');
    const base = dotIdx > 0 ? note.path.slice(0, dotIdx) : note.path;
    const ext = dotIdx > 0 ? note.path.slice(dotIdx) : '.md';
    targetPath = `${base} (Copy ${rand})${ext}`;
  }

  const baseTitle = note.title || (jsonNote ? 'Untitled Note' : note.path);
  await saveNoteMutation(
    targetPath,
    {
      title: `${baseTitle} (Copy)`,
      pinned: false,
      tags: [...(note.tags || [])],
      notebook: note.notebook || '',
      html: jsonNote ? (note.html || '') : undefined,
      content: note.content || '',
    },
    true
  );
  await runSync();
}

function openDeleteConfirmation(note) {
  pendingDeleteNotebook = null;
  pendingDeletePath = note.path;
  const label = note.title || note.path;
  if (els.confirmDeleteTitle) els.confirmDeleteTitle.textContent = 'Delete Note?';
  els.confirmDeleteMessage.textContent = `Delete "${label}"? This cannot be undone.`;
  els.confirmDeleteDialog.showModal();
}

function openDeleteNotebookConfirmation(nbName) {
  const clean = String(nbName || '').trim();
  if (!clean) return;
  const hasEncrypted = notesCache.some((n) => (n.notebook || '').trim() === clean && n.encrypted);
  if (hasEncrypted || isNotebookProtected(clean)) {
    openNotebookLockDialogFor(clean);
    els.notebookLockDesc.textContent = 'Unlock this notebook before deleting it.';
    return;
  }
  pendingDeletePath = null;
  pendingDeleteNotebook = clean;
  const count = notesCache.filter((n) => (n.notebook || '').trim() === clean).length;
  if (els.confirmDeleteTitle) els.confirmDeleteTitle.textContent = 'Delete Notebook?';
  els.confirmDeleteMessage.textContent =
    count > 0
      ? `Delete notebook "${clean}"? Its ${count} note${count === 1 ? '' : 's'} will remain in All Notes.`
      : `Delete notebook "${clean}"?`;
  els.confirmDeleteDialog.showModal();
}

async function deleteNotebookByName(nbName) {
  const clean = String(nbName || '').trim();
  if (!clean) return;
  removeCustomNotebook(clean);
  const matching = notesCache.filter((n) => (n.notebook || '').trim() === clean);
  for (const note of matching) {
    await saveNoteMutation(note.path, { ...note, notebook: '' }, true);
  }
  if (activeNavFilter.type === 'notebook' && activeNavFilter.value === clean) {
    activeNavFilter = { type: 'all', value: '' };
  }
  await refreshFromDb();
  await pushNotebooksMeta();
  await runSync();
}

function openRenameNotebookDialog(nbName) {
  const clean = String(nbName || '').trim();
  if (!clean) return;
  const hasEncrypted = notesCache.some((n) => (n.notebook || '').trim() === clean && n.encrypted);
  if (hasEncrypted || isNotebookProtected(clean)) {
    openNotebookLockDialogFor(clean);
    els.notebookLockDesc.textContent = 'Unlock this notebook before renaming it.';
    return;
  }
  pendingRenameNotebook = clean;
  if (els.newNotebookTitle) els.newNotebookTitle.textContent = 'Rename Notebook';
  if (els.submitNewNotebookBtn) els.submitNewNotebookBtn.textContent = 'Rename';
  els.newNotebookNameInput.value = clean;
  els.newNotebookDialog.showModal();
  els.newNotebookNameInput.focus();
  els.newNotebookNameInput.select();
}

async function renameNotebookByName(oldName, newName) {
  const cleanOld = String(oldName || '').trim();
  const cleanNew = String(newName || '').trim();
  if (!cleanOld || !cleanNew || cleanOld === cleanNew) return;
  const current = getCustomNotebooks().filter((n) => n !== cleanOld);
  if (!current.some((n) => n.toLowerCase() === cleanNew.toLowerCase())) {
    current.push(cleanNew);
  }
  localStorage.setItem(NOTEBOOKS_KEY, JSON.stringify(current));
  const matching = notesCache.filter((n) => (n.notebook || '').trim() === cleanOld);
  for (const note of matching) {
    await saveNoteMutation(note.path, { ...note, notebook: cleanNew }, true);
  }
  if (activeNavFilter.type === 'notebook' && activeNavFilter.value === cleanOld) {
    activeNavFilter = { type: 'notebook', value: cleanNew };
  }
  await refreshFromDb();
  await pushNotebooksMeta();
  await runSync();
}

async function deleteNoteByPath(targetPath) {
  if (!targetPath) return;
  if (activePath === targetPath) {
    activePath = null;
    showEditor(false);
  }
  await removeNote(targetPath);
  await enqueueMutation({ path: targetPath, action: 'delete' });
  await refreshFromDb();
  await runSync();
}

function scheduleSaveAndSync() {
  isEditorDirty = true;
  setBadge('pending', 'Pending');
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    await queueCurrentNoteSave();
    isEditorDirty = false;
    await runSync();
  }, 500);
}

function removeTag(tagToRemove) {
  activeTags = activeTags.filter((t) => t !== tagToRemove);
  renderEditorTags(els.editorTagsList, activeTags, removeTag);
  scheduleSaveAndSync();
}

wireRichEditor({
  richEditor: els.richEditor,
  toolbar: els.formatToolbar,
  imageInput: els.editorImageInput,
  onContentChange: scheduleSaveAndSync,
});

initMobileImageResize({
  editorEl: els.richEditor,
  isEditorOpen: () => !els.editorView.classList.contains('is-hidden'),
  onHideKeyboard: () => {
    els.editorDoneBtn.classList.add('is-hidden');
    resetKeyboardToolbarPosition();
  },
  onContentChange: scheduleSaveAndSync,
});

els.editorUndoBtn.addEventListener('click', () => {
  els.richEditor.focus();
  document.execCommand('undo');
  scheduleSaveAndSync();
});

els.editorDoneBtn.addEventListener('click', () => {
  if (document.activeElement instanceof HTMLElement) {
    document.activeElement.blur();
  }
  els.editorDoneBtn.classList.add('is-hidden');
  resetKeyboardToolbarPosition();
});

function resetKeyboardToolbarPosition() {
  if (!els.formatToolbarWrap) return;
  els.formatToolbarWrap.classList.remove('is-keyboard-open');
  els.formatToolbarWrap.style.top = '';
  els.formatToolbarWrap.style.bottom = '';
}

function updateKeyboardToolbar() {
  if (!window.visualViewport || !els.formatToolbarWrap) return;
  if (els.editorView.classList.contains('is-hidden')) return;
  const vv = window.visualViewport;
  const layoutHeight = document.documentElement.clientHeight || window.innerHeight;
  const keyboardVisible = layoutHeight - vv.height > 80 || vv.offsetTop > 0;
  if (keyboardVisible || els.formatToolbarWrap.classList.contains('is-keyboard-open')) {
    if (keyboardVisible) {
      els.formatToolbarWrap.classList.add('is-keyboard-open');
    }
    const wrapHeight = els.formatToolbarWrap.offsetHeight || 52;
    const topPos = Math.max(0, vv.offsetTop + vv.height - wrapHeight);
    els.formatToolbarWrap.style.top = `${topPos}px`;
    els.formatToolbarWrap.style.bottom = 'auto';
  } else {
    els.formatToolbarWrap.style.top = '';
    els.formatToolbarWrap.style.bottom = '';
  }
}

[els.richEditor, els.noteTitleInput, els.plainEditor].forEach((el) => {
  el.addEventListener('focus', () => {
    if (!els.editorView.classList.contains('is-hidden')) {
      els.editorDoneBtn.classList.remove('is-hidden');
      els.formatToolbarWrap.classList.add('is-keyboard-open');
      updateKeyboardToolbar();
      requestAnimationFrame(updateKeyboardToolbar);
      setTimeout(updateKeyboardToolbar, 80);
      setTimeout(updateKeyboardToolbar, 250);
    }
  });
  el.addEventListener('blur', () => {
    setTimeout(() => {
      const active = document.activeElement;
      const stillInEditor =
        active === els.richEditor ||
        active === els.noteTitleInput ||
        active === els.plainEditor;
      if (!stillInEditor) {
        resetKeyboardToolbarPosition();
      }
    }, 120);
  });
});

if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', updateKeyboardToolbar);
  window.visualViewport.addEventListener('scroll', updateKeyboardToolbar);
}

els.plainEditor.addEventListener('input', scheduleSaveAndSync);
els.noteTitleInput.addEventListener('input', scheduleSaveAndSync);
els.notebookInput.addEventListener('input', scheduleSaveAndSync);
els.searchInput.addEventListener('input', renderGrid);

els.editorMenuBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  els.editorMenuPopover.classList.toggle('is-hidden');
});

document.addEventListener('click', () => {
  els.editorMenuPopover.classList.add('is-hidden');
});

els.pinToggleBtn.addEventListener('click', () => {
  activePinned = !activePinned;
  syncEditorPinUI();
  els.editorMenuPopover.classList.add('is-hidden');
  scheduleSaveAndSync();
});

els.tagAddInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ',') {
    e.preventDefault();
    const val = els.tagAddInput.value.replace(/,/g, '').trim();
    if (val && !activeTags.includes(val)) {
      activeTags.push(val);
      renderEditorTags(els.editorTagsList, activeTags, removeTag);
      scheduleSaveAndSync();
    }
    els.tagAddInput.value = '';
  }
});

els.newNoteBtn.addEventListener('click', async () => {
  const rand = Math.random().toString(36).slice(2, 7);
  activePath = `note_${Date.now()}_${rand}.json`;
  activePinned = false;
  activeTags = [];

  els.editorTimestamp.textContent = formatEditorTimestamp(Date.now());
  els.editorMetaBar.classList.remove('is-hidden');
  els.formatToolbarWrap.classList.remove('is-hidden');
  els.richEditor.classList.remove('is-hidden');
  els.plainEditor.classList.add('is-hidden');
  els.pinToggleBtn.classList.remove('is-hidden');
  syncEditorPinUI();
  els.noteTitleInput.placeholder = 'Note title';
  els.noteTitleInput.value = 'Untitled Note';
  els.notebookInput.value = activeNavFilter.type === 'notebook' ? activeNavFilter.value : '';
  els.richEditor.innerHTML = '';
  renderEditorTags(els.editorTagsList, activeTags, removeTag);
  els.conflictBanner.classList.add('is-hidden');

  showEditor(true);
  await queueCurrentNoteSave();
  els.richEditor.focus();
});

els.deleteNoteBtn.addEventListener('click', () => {
  if (!activePath) return;
  els.editorMenuPopover.classList.add('is-hidden');
  openDeleteConfirmation({
    path: activePath,
    title: els.noteTitleInput.value.trim() || activePath,
  });
});

els.backBtn.addEventListener('click', async () => {
  clearTimeout(saveTimer);
  const closingPath = activePath;
  const shouldSave = isEditorDirty;
  isEditorDirty = false;
  if (shouldSave) {
    await queueCurrentNoteSave();
  }
  const closedNote = closingPath ? await getNote(closingPath) : null;
  activePath = null;
  showEditor(false);
  if (closedNote && isProtectedNotebookNote(closedNote)) {
    lockNotebookSession(closedNote.notebook);
    renderGrid();
  }
  if (shouldSave) {
    await runSync();
  }
});

els.keepMineBtn.addEventListener('click', async () => {
  await queueCurrentNoteSave(true);
  els.conflictBanner.classList.add('is-hidden');
  await runSync();
});

els.takeServerBtn.addEventListener('click', async () => {
  if (!activePath) return;
  const local = await getNote(activePath);
  if (!local?.conflictServerNote) return;
  const s = local.conflictServerNote;
  await putNote({
    path: s.path,
    title: s.title,
    format: s.format,
    pinned: Boolean(s.pinned),
    tags: s.tags || [],
    notebook: s.notebook || '',
    html: s.html || '',
    content: s.content,
    mtimeMs: s.mtimeMs,
    dirty: false,
    conflictServerNote: null,
  });
  await openNote(s.path);
  await refreshFromDb();
  setBadge('synced', 'Synced');
});

els.menuBtn.addEventListener('click', () => setDrawerOpen(true));
els.closeDrawerBtn.addEventListener('click', () => setDrawerOpen(false));
els.drawerBackdrop.addEventListener('click', () => setDrawerOpen(false));

let pendingThemeChoice = 'system';

function syncThemeSegmentedUI(theme) {
  pendingThemeChoice = theme;
  els.themeSegmented.querySelectorAll('.theme-seg-btn').forEach((btn) => {
    const isSelected = btn.dataset.themeChoice === theme;
    btn.classList.toggle('is-active', isSelected);
    btn.setAttribute('aria-checked', String(isSelected));
  });
}

els.themeSegmented.addEventListener('click', (e) => {
  const btn = e.target.closest('.theme-seg-btn');
  if (!btn) return;
  syncThemeSegmentedUI(btn.dataset.themeChoice);
});

els.toggleTokenVisBtn.addEventListener('click', () => {
  const isHidden = els.tokenInput.type === 'password';
  els.tokenInput.type = isHidden ? 'text' : 'password';
  const icon = els.toggleTokenVisBtn.querySelector('.material-symbols-outlined');
  if (icon) icon.textContent = isHidden ? 'visibility_off' : 'visibility';
  els.toggleTokenVisBtn.setAttribute('aria-label', isHidden ? 'Hide token' : 'Show token');
});

els.settingsBtn.addEventListener('click', () => {
  syncThemeSegmentedUI(getSavedTheme());
  els.tokenInput.type = 'password';
  const icon = els.toggleTokenVisBtn.querySelector('.material-symbols-outlined');
  if (icon) icon.textContent = 'visibility';
  els.tokenInput.value = getAuthToken();
  els.settingsDialog.showModal();
});

els.settingsDialog.addEventListener('click', (e) => {
  if (e.target === els.settingsDialog) {
    els.settingsDialog.close();
  }
});

els.closeSettingsBtn.addEventListener('click', () => {
  els.settingsDialog.close();
});

els.settingsForm.addEventListener('submit', () => {
  const theme = pendingThemeChoice;
  localStorage.setItem(THEME_KEY, theme);
  applyTheme(theme);
  setAuthToken(els.tokenInput.value);
  runSync();
});

els.cancelDeleteBtn.addEventListener('click', () => {
  pendingDeletePath = null;
  pendingDeleteNotebook = null;
  els.confirmDeleteDialog.close();
});

els.confirmDeleteForm.addEventListener('submit', async () => {
  const toDelete = pendingDeletePath;
  const notebookToDelete = pendingDeleteNotebook;
  pendingDeletePath = null;
  pendingDeleteNotebook = null;
  if (toDelete) {
    await deleteNoteByPath(toDelete);
  } else if (notebookToDelete) {
    await deleteNotebookByName(notebookToDelete);
  }
});

els.cancelNewNotebookBtn.addEventListener('click', () => {
  pendingRenameNotebook = null;
  els.newNotebookDialog.close();
});

els.newNotebookDialog.addEventListener('click', (e) => {
  if (e.target === els.newNotebookDialog) {
    pendingRenameNotebook = null;
    els.newNotebookDialog.close();
  }
});

els.newNotebookForm.addEventListener('submit', async () => {
  const name = els.newNotebookNameInput.value.trim();
  const renameTarget = pendingRenameNotebook;
  pendingRenameNotebook = null;
  if (!name) return;
  if (renameTarget) {
    await renameNotebookByName(renameTarget, name);
    return;
  }
  addCustomNotebook(name);
  activeNavFilter = { type: 'notebook', value: name };
  setDrawerOpen(false);
  renderGrid();
  pushNotebooksMeta();
});

els.cancelUnlockNoteBtn.addEventListener('click', () => {
  pendingUnlockNote = null;
  els.unlockNoteDialog.close();
});

els.unlockNoteDialog.addEventListener('click', (e) => {
  if (e.target === els.unlockNoteDialog) {
    pendingUnlockNote = null;
    els.unlockNoteDialog.close();
  }
});

els.unlockNoteForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!pendingUnlockNote) return;
  const pw = els.unlockNotePassword.value;
  els.unlockNoteError.classList.add('is-hidden');
  try {
    let target = pendingUnlockNote;
    if (navigator.onLine) {
      try {
        const res = await apiFetch(`/api/notes?path=${encodeURIComponent(target.path)}`);
        if (res.ok) {
          const fresh = await res.json();
          if (fresh?.encrypted && fresh?.iv && fresh?.ct) {
            target = {
              ...target,
              title: fresh.title,
              pinned: Boolean(fresh.pinned),
              notebook: fresh.notebook || '',
              encrypted: true,
              salt: fresh.salt || '',
              iv: fresh.iv || '',
              ct: fresh.ct || '',
              mtimeMs: fresh.mtimeMs,
              dirty: false,
              conflictServerNote: null,
            };
            await putNote(target);
            pendingUnlockNote = target;
          }
        }
      } catch {
        // Fallback to cached note when offline or unreachable
      }
    }
    const { decrypted } = await unlockNoteWithPassword(target, pw);
    pendingUnlockNote = null;
    els.unlockNoteDialog.close();
    await openNote(target.path, decrypted || {});
  } catch (err) {
    els.unlockNoteError.textContent = err?.message || 'Incorrect password';
    els.unlockNoteError.classList.remove('is-hidden');
    els.unlockNotePassword.focus();
  }
});

function openNotebookLockDialogFor(nbName) {
  const hasEncrypted = notesCache.some((n) => (n.notebook || '').trim() === nbName && n.encrypted);
  const protectedNow = hasEncrypted || isNotebookProtected(nbName);
  pendingLockNotebook = { name: nbName, mode: protectedNow ? 'remove' : 'set' };
  els.notebookLockError.classList.add('is-hidden');
  els.notebookLockPassword.value = '';
  els.notebookLockConfirm.value = '';

  if (protectedNow) {
    els.notebookLockTitle.textContent = `Remove Lock: ${nbName}`;
    els.notebookLockDesc.textContent = 'Enter the password to decrypt and unlock this notebook.';
    els.notebookLockPassWrap.classList.remove('is-hidden');
    els.notebookLockConfirmWrap.classList.add('is-hidden');
    els.submitNotebookLockBtn.textContent = 'Remove Lock';
  } else {
    els.notebookLockTitle.textContent = `Lock "${nbName}"`;
    els.notebookLockDesc.textContent = 'Set a password to encrypt notes in this notebook.';
    els.notebookLockPassWrap.classList.remove('is-hidden');
    els.notebookLockConfirmWrap.classList.remove('is-hidden');
    els.submitNotebookLockBtn.textContent = 'Lock Notebook';
  }
  els.notebookLockDialog.showModal();
  els.notebookLockPassword.focus();
}

els.cancelNotebookLockBtn.addEventListener('click', () => {
  pendingLockNotebook = null;
  els.notebookLockDialog.close();
});

els.notebookLockDialog.addEventListener('click', (e) => {
  if (e.target === els.notebookLockDialog) {
    pendingLockNotebook = null;
    els.notebookLockDialog.close();
  }
});

els.notebookLockForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!pendingLockNotebook) return;
  const { name, mode } = pendingLockNotebook;
  const pw = els.notebookLockPassword.value;
  els.notebookLockError.classList.add('is-hidden');

  if (!pw) {
    els.notebookLockError.textContent = 'Please enter a password.';
    els.notebookLockError.classList.remove('is-hidden');
    return;
  }

  try {
    if (mode === 'set') {
      if (pw !== els.notebookLockConfirm.value) {
        els.notebookLockError.textContent = 'Passwords do not match.';
        els.notebookLockError.classList.remove('is-hidden');
        return;
      }
      await setNotebookPassword(name, pw);
      const matching = notesCache.filter((n) => (n.notebook || '').trim() === name && !n.encrypted);
      for (const note of matching) {
        await saveNoteMutation(note.path, note, true);
      }
      lockNotebookSession(name);
    } else {
      const matching = notesCache.filter((n) => (n.notebook || '').trim() === name);
      const decryptedItems = [];
      for (const note of matching) {
        if (note.encrypted) {
          const { decrypted } = await unlockNoteWithPassword(note, pw);
          decryptedItems.push({ note, decrypted: decrypted || {} });
        } else {
          await unlockNoteWithPassword({ notebook: name }, pw);
        }
      }
      removeNotebookPassword(name);
      for (const { note, decrypted } of decryptedItems) {
        await saveNoteMutation(note.path, { ...note, ...decrypted, encrypted: false }, true);
      }
    }
    pendingLockNotebook = null;
    els.notebookLockDialog.close();
    renderGrid();
    await pushNotebooksMeta();
    await runSync();
  } catch (err) {
    els.notebookLockError.textContent = err?.message || 'Operation failed';
    els.notebookLockError.classList.remove('is-hidden');
    els.notebookLockPassword.focus();
  }
});

window.addEventListener('online', runSync);
window.addEventListener('offline', () => setBadge('offline', 'Offline'));
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    runSync();
  }
});

setInterval(() => {
  if (document.visibilityState === 'visible' && navigator.onLine) {
    runSync();
  }
}, 5000);

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}

(async function init() {
  applyTheme(getSavedTheme());
  await refreshFromDb();
  await runSync();
  if (typeof EventSource !== 'undefined') {
    try {
      const token = getAuthToken();
      const url = token ? `/api/events?token=${encodeURIComponent(token)}` : '/api/events';
      const es = new EventSource(url);
      es.addEventListener('notes-changed', () => {
        if (navigator.onLine) runSync();
      });
    } catch {
      // Ignore SSE errors
    }
  }
})();
