import { invoke } from '@tauri-apps/api/core';
import { getSettings, saveSettingsNow, updateSettings } from '../../../shared/settingsStore.js';
import {
  decryptNoteFromRecord,
  encryptNoteForStorage,
  isNotebookProtected,
  lockNotebookSession,
} from './notebookLock.js';

let notes = [];

export function generateNoteId() {
  return `note_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function getNotes() {
  return notes;
}

export function getNoteById(id) {
  return notes.find((n) => n.id === id) || null;
}

export function getNotebooksWithCounts() {
  const configured = Array.isArray(getSettings().notebooks)
    ? getSettings().notebooks
    : [];
  const map = new Map();
  for (const name of configured) {
    const clean = String(name || '').trim();
    if (clean) map.set(clean, 0);
  }
  for (const note of notes) {
    const nb = (note.notebook || '').trim();
    if (nb) {
      map.set(nb, (map.get(nb) || 0) + 1);
    }
  }
  return Array.from(map.entries()).map(([name, count]) => ({ name, count }));
}

export function addNotebook(name) {
  const clean = String(name || '').trim();
  if (!clean) return false;
  const current = Array.isArray(getSettings().notebooks)
    ? getSettings().notebooks
    : [];
  if (current.some((n) => n.toLowerCase() === clean.toLowerCase())) {
    return false;
  }
  updateSettings({ notebooks: [...current, clean] });
  persistSharedNotebooksMeta();
  return true;
}

export async function persistSharedNotebooksMeta(explicitUpdatedAt = null) {
  try {
    const updatedAt = Number(explicitUpdatedAt) || Date.now();
    updateSettings({ notebooksUpdatedAt: updatedAt });
    const s = getSettings();
    const payload = {
      notebooks: Array.isArray(s.notebooks) ? s.notebooks : [],
      lockedNotebooks:
        s.lockedNotebooks && typeof s.lockedNotebooks === 'object' ? s.lockedNotebooks : {},
      updatedAt,
    };
    await invoke('write_notebooks_meta', { content: JSON.stringify(payload, null, 2) });
    notifyServerSyncPing();
  } catch {
    // Ignore when running outside Tauri
  }
}

function notifyServerSyncPing() {
  for (const base of REMOTE_ENDPOINTS) {
    fetch(`${base}/api/sync-ping`, {
      method: 'POST',
      signal: AbortSignal.timeout(1500),
    }).catch(() => {});
  }
}

async function syncNotebooksMetaOnLoad() {
  try {
    const raw = await invoke('read_notebooks_meta');
    const local = getSettings();
    const localNotebooks = Array.isArray(local.notebooks) ? local.notebooks : [];
    const localLocks =
      local.lockedNotebooks && typeof local.lockedNotebooks === 'object'
        ? local.lockedNotebooks
        : {};
    if (!raw) {
      if (localNotebooks.length > 0 || Object.keys(localLocks).length > 0) {
        await persistSharedNotebooksMeta();
      }
      return;
    }
    const parsed = JSON.parse(raw);
    const remoteUpdatedAt = Number(parsed?.updatedAt) || 0;
    const localUpdatedAt = Number(local.notebooksUpdatedAt) || 0;
    const remoteNotebooks = Array.isArray(parsed?.notebooks) ? parsed.notebooks : [];
    const remoteLocks =
      parsed?.lockedNotebooks && typeof parsed.lockedNotebooks === 'object'
        ? parsed.lockedNotebooks
        : {};
    if (localUpdatedAt > remoteUpdatedAt) {
      await persistSharedNotebooksMeta(localUpdatedAt);
      return;
    }
    if (
      remoteUpdatedAt > localUpdatedAt ||
      (localUpdatedAt === 0 &&
        (remoteNotebooks.length > 0 || Object.keys(remoteLocks).length > 0))
    ) {
      updateSettings({
        notebooks: remoteNotebooks,
        lockedNotebooks: remoteLocks,
        notebooksUpdatedAt: remoteUpdatedAt,
      });
    }
  } catch {
    // Ignore malformed or unavailable shared notebooks meta
  }
}

export async function renameNotebook(oldName, newName) {
  const cleanOld = String(oldName || '').trim();
  const cleanNew = String(newName || '').trim();
  if (!cleanOld || !cleanNew || cleanOld === cleanNew) return false;
  const s = getSettings();
  const current = Array.isArray(s.notebooks) ? s.notebooks : [];
  const nextNotebooks = current.filter((n) => n !== cleanOld);
  if (!nextNotebooks.some((n) => n.toLowerCase() === cleanNew.toLowerCase())) {
    nextNotebooks.push(cleanNew);
  }
  updateSettings({ notebooks: nextNotebooks });
  await persistSharedNotebooksMeta();
  for (const note of notes) {
    if ((note.notebook || '').trim() === cleanOld) {
      await upsertNote({ ...note, notebook: cleanNew });
    }
  }
  return true;
}

export async function removeNotebook(name) {
  const clean = String(name || '').trim();
  const s = getSettings();
  const current = Array.isArray(s.notebooks) ? s.notebooks : [];
  const nextLocks =
    s.lockedNotebooks && typeof s.lockedNotebooks === 'object' ? { ...s.lockedNotebooks } : {};
  delete nextLocks[clean];
  lockNotebookSession(clean);
  updateSettings({
    notebooks: current.filter((n) => n !== clean),
    lockedNotebooks: nextLocks,
  });
  await persistSharedNotebooksMeta();
  for (const note of notes) {
    if ((note.notebook || '').trim() === clean) {
      await upsertNote({ ...note, notebook: '' });
    }
  }
}

export function getAllTags() {
  const counts = new Map();
  for (const note of notes) {
    if (note.locked) continue;
    for (const tag of note.tags || []) {
      const clean = tag.trim().toLowerCase();
      if (!clean) continue;
      counts.set(clean, (counts.get(clean) || 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([tag, count]) => ({ tag, count }));
}

function sortNotes() {
  notes.sort((a, b) => {
    if (Boolean(a.pinned) !== Boolean(b.pinned)) {
      return a.pinned ? -1 : 1;
    }
    return (b.updatedAt || 0) - (a.updatedAt || 0);
  });
}

const REMOTE_ENDPOINTS = [
  'http://192.168.0.87:3457',
  'https://home-server.taila38573.ts.net',
];

async function fetchRawNotesFromServer() {
  for (const base of REMOTE_ENDPOINTS) {
    try {
      const res = await fetch(`${base}/api/notes?raw=1`, {
        signal: AbortSignal.timeout(2000),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.rawNotes)) {
          return data.rawNotes;
        }
      }
    } catch {
      // Try next endpoint
    }
  }
  return null;
}

export async function loadAllNotes() {
  try {
    await syncNotebooksMetaOnLoad();
    const remoteRaw = await fetchRawNotesFromServer();
    const rawList = remoteRaw !== null ? remoteRaw : await invoke('list_notes');
    const parsed = [];
    for (const raw of rawList) {
      try {
        const obj = JSON.parse(raw);
        if (obj && obj.id) {
          parsed.push(await decryptNoteFromRecord(obj));
        }
      } catch {
        // Ignore malformed note file
      }
    }
    notes = parsed;

    if (notes.length === 0) {
      const starter = {
        id: generateNoteId(),
        title: 'Welcome to NoteFlow',
        html: `<p>Capture quick thoughts, checklists, to-dos, tables, and links across the Flow Suite.</p>
<div class="nf-checklist-item" data-type="checklist" data-checked="false"><input type="checkbox" class="nf-check-input" /><span class="nf-check-text">Tick items directly from the card grid</span></div>
<div class="nf-todo-item" data-type="todo" data-checked="false" data-priority="medium"><input type="checkbox" class="nf-check-input" /><span class="nf-check-text">Type [[ to link another note or WordFlow / BoardFlow file</span><span class="nf-todo-meta" contenteditable="false">To-Do</span></div>`,
        tags: ['welcome'],
        notebook: '',
        pinned: true,
        reminderAt: null,
        reminderFiredFor: null,
        entryDate: null,
        links: [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      notes.push(starter);
      await invoke('save_note', {
        id: starter.id,
        content: JSON.stringify(starter, null, 2),
      });
    }

    sortNotes();
    return notes;
  } catch (err) {
    console.warn('Failed to load notes:', err);
    return notes;
  }
}

export async function upsertNote(note) {
  if (note?.locked) {
    return note;
  }
  const now = Date.now();
  const normalized = {
    id: note.id || generateNoteId(),
    title: note.title ?? '',
    html: note.html ?? '',
    tags: Array.isArray(note.tags) ? note.tags : [],
    notebook: typeof note.notebook === 'string' ? note.notebook.trim() : '',
    pinned: Boolean(note.pinned),
    reminderAt: note.reminderAt || null,
    reminderFiredFor: note.reminderFiredFor || null,
    entryDate: note.entryDate || null,
    links: Array.isArray(note.links) ? note.links : [],
    encrypted: isNotebookProtected(note.notebook),
    locked: false,
    createdAt: note.createdAt || now,
    updatedAt: now,
  };

  const payloadToSave = await encryptNoteForStorage(normalized);
  if (payloadToSave.encrypted) {
    normalized.iv = payloadToSave.iv;
    normalized.ct = payloadToSave.ct;
  } else {
    delete normalized.iv;
    delete normalized.ct;
  }

  const idx = notes.findIndex((n) => n.id === normalized.id);
  if (idx >= 0) {
    notes[idx] = normalized;
  } else {
    notes.unshift(normalized);
  }
  sortNotes();

  await invoke('save_note', {
    id: normalized.id,
    content: JSON.stringify(payloadToSave, null, 2),
  });
  notifyServerSyncPing();

  return normalized;
}

export async function reprocessNotebookNotes(notebookName, { rewriteDisk = false } = {}) {
  const clean = String(notebookName || '').trim();
  if (!clean) return;
  for (let i = 0; i < notes.length; i++) {
    const note = notes[i];
    if ((note.notebook || '').trim() !== clean) continue;
    if (rewriteDisk) {
      await upsertNote(note);
    } else {
      notes[i] = await decryptNoteFromRecord(note);
    }
  }
  sortNotes();
}

export async function removeNote(id) {
  notes = notes.filter((n) => n.id !== id);
  await invoke('delete_note', { id });
  notifyServerSyncPing();
}

export function extractNoteSummary(note) {
  const container = document.createElement('div');
  container.innerHTML = note.html || '';

  const checkNodes = Array.from(
    container.querySelectorAll('.nf-checklist-item, .nf-todo-item')
  );
  const checkItems = checkNodes.map((el, index) => {
    const input = el.querySelector('.nf-check-input');
    const clone = el.cloneNode(true);
    clone.querySelectorAll('.nf-check-input, .nf-todo-meta').forEach((n) => n.remove());
    const itemText = (clone.textContent || '').replace(/\s+/g, ' ').trim();
    const due = el.getAttribute('data-due') || '';
    const checked =
      el.getAttribute('data-checked') === 'true' || Boolean(input?.checked);
    return {
      index,
      type: el.classList.contains('nf-todo-item') ? 'todo' : 'checklist',
      text: itemText,
      checked,
      due,
    };
  });

  const firstImgEl = container.querySelector('img.nf-inline-image');
  const attachments = Array.from(container.querySelectorAll('img.nf-inline-image')).map(
    (img) => img.getAttribute('src')
  );
  let imageBeforeContent = true;
  if (firstImgEl) {
    const walker = document.createTreeWalker(
      container,
      NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT
    );
    let node;
    while ((node = walker.nextNode())) {
      if (node === firstImgEl) {
        imageBeforeContent = true;
        break;
      }
      if (node.nodeType === Node.ELEMENT_NODE) {
        if (
          node.classList.contains('nf-checklist-item') ||
          node.classList.contains('nf-todo-item')
        ) {
          imageBeforeContent = false;
          break;
        }
      } else if (
        node.nodeType === Node.TEXT_NODE &&
        node.nodeValue?.trim() &&
        !node.parentElement?.closest('.nf-todo-meta, .nf-file-chip')
      ) {
        imageBeforeContent = false;
        break;
      }
    }
  }
  const fileAttachments = container.querySelectorAll('.nf-file-chip').length;
  const inlineLinkCount = container.querySelectorAll('.nf-note-link, .nf-suite-link').length;
  const storedLinkCount = Array.isArray(note.links) ? note.links.length : 0;
  const linkCount = inlineLinkCount + storedLinkCount;

  // Clone without checklist/todo nodes to get clean prose preview
  const proseClone = container.cloneNode(true);
  proseClone
    .querySelectorAll('.nf-checklist-item, .nf-todo-item, .nf-file-chip')
    .forEach((el) => el.remove());
  const textPreview = (proseClone.textContent || '')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    checkItems,
    textPreview,
    firstImage: attachments[0] || null,
    imageBeforeContent,
    attachmentCount: attachments.length + fileAttachments,
    linkCount,
  };
}

export async function toggleCheckItemOnNote(noteId, itemIndex) {
  const note = getNoteById(noteId);
  if (!note) return null;

  const container = document.createElement('div');
  container.innerHTML = note.html || '';
  const checkNodes = container.querySelectorAll('.nf-checklist-item, .nf-todo-item');
  const target = checkNodes[itemIndex];
  if (!target) return null;

  const current = target.getAttribute('data-checked') === 'true';
  const next = !current;
  target.setAttribute('data-checked', next ? 'true' : 'false');
  const input = target.querySelector('.nf-check-input');
  if (input) {
    if (next) input.setAttribute('checked', 'checked');
    else input.removeAttribute('checked');
  }

  return upsertNote({
    ...note,
    html: container.innerHTML,
  });
}

export function getBacklinksForNote(noteId) {
  if (!noteId) return [];
  const results = [];
  for (const other of notes) {
    if (other.id === noteId || other.locked) continue;
    const hasInline = (other.html || '').includes(`data-note-id="${noteId}"`);
    const hasStored = Array.isArray(other.links)
      ? other.links.some((l) => l.kind === 'note' && l.noteId === noteId)
      : false;
    if (hasInline || hasStored) {
      results.push({
        id: other.id,
        title: other.title?.trim() || 'Untitled Note',
        updatedAt: other.updatedAt,
      });
    }
  }
  return results;
}

export function noteToPlainText(note) {
  const container = document.createElement('div');
  container.innerHTML = note.html || '';
  const lines = [];
  if (note.title?.trim()) {
    lines.push(note.title.trim());
    lines.push('');
  }
  for (const child of container.children) {
    if (
      child.classList.contains('nf-checklist-item') ||
      child.classList.contains('nf-todo-item')
    ) {
      const checked = child.getAttribute('data-checked') === 'true';
      const txt = child.querySelector('.nf-check-text')?.textContent?.trim() || '';
      lines.push(`${checked ? '[x]' : '[ ]'} ${txt}`);
    } else {
      const txt = child.textContent?.trim();
      if (txt) lines.push(txt);
    }
  }
  if (lines.length === 0) {
    const raw = (container.textContent || '').trim();
    if (raw) lines.push(raw);
  }
  return lines.join('\n');
}

export function noteToBoardFlowShapes(note) {
  const plain = noteToPlainText(note);
  const title = note.title?.trim() || 'NoteFlow Card';
  const body = plain.startsWith(title)
    ? plain.slice(title.length).trim()
    : plain;
  const display = body ? `${title}\n\n${body.slice(0, 420)}` : title;
  return [
    {
      type: 'rounded',
      x: 0,
      y: 0,
      w: 280,
      h: Math.min(280, Math.max(120, 80 + Math.ceil(display.length / 32) * 20)),
      text: display,
      fill: '#f4f4f5',
      stroke: '#3f3f46',
      textColor: '#18181b',
      fontSize: 13,
      fontFamily: 'Inter, system-ui, sans-serif',
      strokeWidth: 1.5,
    },
  ];
}
