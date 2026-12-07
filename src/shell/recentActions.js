import { invoke } from '@tauri-apps/api/core';
import { createIconPlaceholder } from '../shared/icons.js';
import { createModalController } from '../shared/modalService.js';
import { showFlowToast } from '../shared/flowLink.js';
import { removeRecentDocument } from '../shared/settingsStore.js';

/**
 * Attaches the 3-dots action menu (Show in Folder, Delete) to a recent-item row
 * and manages the Delete confirmation modal.
 */
export function createRecentActionsController({ onRemoveRecent, onChanged } = {}) {
  const deleteModalEl = document.getElementById('recent-delete-modal');
  const deleteBackdropEl = document.getElementById('recent-delete-modal-backdrop');
  const deleteMsgEl = document.getElementById('recent-delete-modal-message');
  const deleteConfirmBtn = document.getElementById('btn-confirm-recent-delete');

  let pendingDoc = null;

  const deleteModal = createModalController({
    modalEl: deleteModalEl,
    backdropEl: deleteBackdropEl,
    closeEls: [
      document.getElementById('btn-close-recent-delete'),
      document.getElementById('btn-cancel-recent-delete'),
    ],
  });

  function closeAllMenus() {
    document.querySelectorAll('.recent-doc-menu-wrap.is-open').forEach((wrap) => {
      wrap.classList.remove('is-open', 'is-up');
      wrap.querySelector('.recent-doc-menu-btn')?.setAttribute('aria-expanded', 'false');
    });
  }

  document.addEventListener('click', (event) => {
    if (!event.target.closest('.recent-doc-menu-wrap')) {
      closeAllMenus();
    }
  });

  deleteConfirmBtn?.addEventListener('click', async () => {
    const doc = pendingDoc;
    if (!doc) return;
    const scope = doc.app === 'boardflow' ? 'board' : doc.app === 'noteflow' ? 'note' : 'word';
    if (scope !== 'note') {
      await removeRecentDocument(doc.path, scope);
    }
    await onRemoveRecent?.(doc);
    deleteModal.close();
    pendingDoc = null;
    onChanged?.();
  });

  function createMenuItem(iconName, label, { disabled = false, danger = false, title = '', onClick } = {}) {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = `recent-doc-menu-item-btn${danger ? ' is-danger' : ''}`;
    item.setAttribute('role', 'menuitem');
    item.disabled = disabled;
    if (title) item.title = title;
    item.appendChild(createIconPlaceholder(iconName, 'lucide-xs'));
    const span = document.createElement('span');
    span.textContent = label;
    item.appendChild(span);
    item.addEventListener('click', (event) => {
      event.stopPropagation();
      closeAllMenus();
      onClick?.();
    });
    return item;
  }

  function createRowMenu(doc) {
    const wrap = document.createElement('div');
    wrap.className = 'recent-doc-menu-wrap';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'recent-doc-menu-btn';
    btn.title = 'Recent item options';
    btn.setAttribute('aria-label', `${doc.name || doc.path} options`);
    btn.setAttribute('aria-haspopup', 'menu');
    btn.setAttribute('aria-expanded', 'false');
    btn.appendChild(createIconPlaceholder('ellipsis-vertical', 'lucide-xs'));

    const popover = document.createElement('div');
    popover.className = 'recent-doc-menu-popover';
    popover.setAttribute('role', 'menu');

    const isVirtualNote = String(doc.path || '').startsWith('noteflow://');

    popover.append(
      createMenuItem('folder-search', 'Show in Folder', {
        title: 'Show in Folder',
        onClick: async () => {
          try {
            let targetPath = doc.path;
            if (isVirtualNote) {
              const noteId = String(doc.path).replace(/^noteflow:\/\//, '');
              const notesDir = await invoke('get_notes_dir');
              const sep = notesDir.includes('\\') ? '\\' : '/';
              targetPath = `${notesDir.replace(/[\\/]+$/, '')}${sep}${noteId}.json`;
            }
            await invoke('show_in_explorer', { path: targetPath });
          } catch {
            showFlowToast('File not found on disk');
          }
        },
      }),
      createMenuItem('trash-2', 'Delete', {
        danger: true,
        onClick: () => {
          pendingDoc = doc;
          if (deleteMsgEl) {
            deleteMsgEl.textContent = `Remove "${doc.name || doc.path}" from Recent Work?`;
          }
          deleteModal.open();
        },
      })
    );

    btn.addEventListener('click', (event) => {
      event.stopPropagation();
      const willOpen = !wrap.classList.contains('is-open');
      closeAllMenus();
      if (willOpen) {
        const container = wrap.closest('.all-templates-modal-body, #recent-list-wrap');
        const boundsBottom = container ? container.getBoundingClientRect().bottom : window.innerHeight;
        const btnRect = btn.getBoundingClientRect();
        wrap.classList.toggle('is-up', boundsBottom - btnRect.bottom < 100);
        wrap.classList.add('is-open');
        btn.setAttribute('aria-expanded', 'true');
      }
    });

    wrap.append(btn, popover);
    return wrap;
  }

  return { createRowMenu, closeAllMenus };
}
