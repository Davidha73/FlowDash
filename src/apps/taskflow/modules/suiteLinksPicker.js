import { invoke } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';
import { getRecentDocuments } from '../../../shared/settingsStore.js';
import { sendFlowHandoff, showFlowToast } from '../../../shared/flowLink.js';
import { createIconPlaceholder, refreshIcons } from '../../../shared/icons.js';
import { generateId } from './tasksStore.js';

export async function openSuiteLink(link) {
  if (!link?.app || !link?.target) {
    showFlowToast('Invalid FlowSuite link');
    return;
  }
  try {
    await sendFlowHandoff(link.app, {
      kind: 'open-file',
      path: link.target,
      source: 'taskflow',
      timestamp: Date.now(),
    });
  } catch {
    showFlowToast(`Could not open in ${link.app}`);
  }
}

export function getLinkAppLabel(app) {
  if (app === 'noteflow') return 'NoteFlow';
  if (app === 'boardflow') return 'BoardFlow';
  return 'WordFlow';
}

export function initSuiteLinksPicker() {
  const backdrop = document.getElementById('tf-suite-link-backdrop');
  const closeBtn = document.getElementById('tf-btn-close-suite-link');
  const searchInput = document.getElementById('tf-suite-link-search');
  const tabBtns = Array.from(document.querySelectorAll('.tf-picker-tab'));
  const listEl = document.getElementById('tf-suite-link-list');
  const browseBtn = document.getElementById('tf-btn-browse-suite-file');

  let activeTab = 'noteflow';
  let onSelectCallback = null;
  let cachedNotes = [];

  async function loadNotesList() {
    try {
      const rawNotes = await invoke('list_notes');
      const parsed = [];
      for (const raw of rawNotes || []) {
        try {
          const note = JSON.parse(raw);
          if (note?.id) parsed.push(note);
        } catch {
          // Ignore malformed note
        }
      }
      parsed.sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
      cachedNotes = parsed;
    } catch {
      cachedNotes = [];
    }
  }

  function renderList() {
    if (!listEl) return;
    listEl.innerHTML = '';
    const q = String(searchInput?.value || '').trim().toLowerCase();

    if (activeTab === 'noteflow') {
      const filtered = cachedNotes.filter((n) => {
        if (!q) return true;
        const title = String(n.title || '').toLowerCase();
        const nb = String(n.notebook || '').toLowerCase();
        const tags = Array.isArray(n.tags) ? n.tags.join(' ').toLowerCase() : '';
        return title.includes(q) || nb.includes(q) || tags.includes(q);
      });

      if (filtered.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'tf-picker-empty';
        empty.textContent = q ? 'No matching NoteFlow notes found.' : 'No NoteFlow notes available.';
        listEl.appendChild(empty);
        return;
      }

      filtered.forEach((note) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'tf-picker-item';
        const icon = createIconPlaceholder('sticky-note', 'tf-picker-icon');
        const info = document.createElement('div');
        info.className = 'tf-picker-item-info';

        const title = document.createElement('span');
        title.className = 'tf-picker-item-title';
        title.textContent = note.title?.trim() || 'Untitled Note';

        const meta = document.createElement('span');
        meta.className = 'tf-picker-item-meta';
        const parts = [];
        if (note.notebook) parts.push(note.notebook);
        if (Array.isArray(note.tags) && note.tags.length > 0) {
          parts.push(note.tags.map((t) => `#${t}`).join(' '));
        }
        meta.textContent = parts.join(' • ') || 'NoteFlow Note';

        info.append(title, meta);
        btn.append(icon, info);
        btn.addEventListener('click', () => {
          onSelectCallback?.({
            id: generateId('link'),
            app: 'noteflow',
            label: note.title?.trim() || 'Untitled Note',
            target: `noteflow://${note.id}`,
            addedAt: new Date().toISOString(),
          });
          closePicker();
        });
        listEl.appendChild(btn);
      });
    } else {
      const wordDocs = getRecentDocuments('word').map((d) => ({ ...d, app: 'wordflow' }));
      const boardDocs = getRecentDocuments('board').map((d) => ({ ...d, app: 'boardflow' }));
      const combined = [...wordDocs, ...boardDocs].filter((doc) => {
        if (!q) return true;
        return (
          String(doc.name || '').toLowerCase().includes(q) ||
          String(doc.path || '').toLowerCase().includes(q)
        );
      });

      if (combined.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'tf-picker-empty';
        empty.textContent = q
          ? 'No matching recent WordFlow or BoardFlow files.'
          : 'No recent documents yet. Use Browse File below to attach any file.';
        listEl.appendChild(empty);
        return;
      }

      combined.forEach((doc) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'tf-picker-item';
        const icon = createIconPlaceholder(
          doc.app === 'boardflow' ? 'layout-template' : 'file-text',
          'tf-picker-icon'
        );
        const info = document.createElement('div');
        info.className = 'tf-picker-item-info';

        const title = document.createElement('span');
        title.className = 'tf-picker-item-title';
        title.textContent = doc.name || doc.path;

        const meta = document.createElement('span');
        meta.className = 'tf-picker-item-meta';
        meta.textContent = `${getLinkAppLabel(doc.app)} • ${doc.path}`;

        info.append(title, meta);
        btn.append(icon, info);
        btn.addEventListener('click', () => {
          const fallbackName = doc.path.split(/[\\/]/).pop() || doc.path;
          onSelectCallback?.({
            id: generateId('link'),
            app: doc.app,
            label: doc.name || fallbackName,
            target: doc.path,
            addedAt: new Date().toISOString(),
          });
          closePicker();
        });
        listEl.appendChild(btn);
      });
    }

    refreshIcons(listEl);
  }

  function setTab(nextTab) {
    activeTab = nextTab;
    tabBtns.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.pickerTab === nextTab);
    });
    if (browseBtn) {
      browseBtn.classList.toggle('hidden', nextTab === 'noteflow');
    }
    renderList();
  }

  async function openPicker(onSelect) {
    onSelectCallback = onSelect;
    if (searchInput) searchInput.value = '';
    backdrop?.classList.remove('hidden');
    await loadNotesList();
    setTab('noteflow');
    searchInput?.focus();
    refreshIcons(backdrop);
  }

  function closePicker() {
    backdrop?.classList.add('hidden');
    onSelectCallback = null;
  }

  tabBtns.forEach((btn) => {
    btn.addEventListener('click', () => setTab(btn.dataset.pickerTab || 'noteflow'));
  });

  searchInput?.addEventListener('input', renderList);
  closeBtn?.addEventListener('click', closePicker);
  backdrop?.addEventListener('click', (e) => {
    if (e.target === backdrop) closePicker();
  });

  browseBtn?.addEventListener('click', async () => {
    try {
      const selected = await open({
        multiple: false,
        title: 'Link WordFlow or BoardFlow Document',
        filters: [
          {
            name: 'FlowSuite Documents',
            extensions: ['docx', 'md', 'html', 'htm', 'txt', 'board'],
          },
        ],
      });
      const filePath = typeof selected === 'string' ? selected : selected?.path;
      if (!filePath) return;
      const app = /\.board$/i.test(filePath) ? 'boardflow' : 'wordflow';
      const label = filePath.split(/[\\/]/).pop() || filePath;
      onSelectCallback?.({
        id: generateId('link'),
        app,
        label,
        target: filePath,
        addedAt: new Date().toISOString(),
      });
      closePicker();
    } catch {
      // Cancelled
    }
  });

  return {
    openPicker,
    closePicker,
    isOpen: () => Boolean(backdrop && !backdrop.classList.contains('hidden')),
  };
}
