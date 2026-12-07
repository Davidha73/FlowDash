import { createIconPlaceholder } from '../shared/icons.js';
import { createModalController } from '../shared/modalService.js';
import {
  addCustomTemplate,
  removeCustomTemplate,
  renameCustomTemplate,
} from '../shared/settingsStore.js';

/**
 * Attaches the 3-dots action menu (Save As…, Rename, Delete) to a template card
 * and manages the Rename and Delete confirmation modals.
 */
export function createTemplateActionsController({ onTemplatesChanged, onOpenTemplate } = {}) {
  const renameModalEl = document.getElementById('template-rename-modal');
  const renameBackdropEl = document.getElementById('template-rename-modal-backdrop');
  const renameInputEl = document.getElementById('template-rename-input');
  const renameDescInputEl = document.getElementById('template-rename-desc-input');
  const renameConfirmBtn = document.getElementById('btn-confirm-template-rename');

  const deleteModalEl = document.getElementById('template-delete-modal');
  const deleteBackdropEl = document.getElementById('template-delete-modal-backdrop');
  const deleteMsgEl = document.getElementById('template-delete-modal-message');
  const deleteConfirmBtn = document.getElementById('btn-confirm-template-delete');

  let pendingTemplate = null;

  const renameModal = createModalController({
    modalEl: renameModalEl,
    backdropEl: renameBackdropEl,
    closeEls: [
      document.getElementById('btn-close-template-rename'),
      document.getElementById('btn-cancel-template-rename'),
    ],
    onOpen: () => {
      if (renameInputEl && pendingTemplate) {
        renameInputEl.value = pendingTemplate.title || '';
        if (renameDescInputEl) {
          renameDescInputEl.value = pendingTemplate.desc || '';
        }
        window.setTimeout(() => {
          renameInputEl.focus();
          renameInputEl.select();
        }, 20);
      }
    },
  });

  const deleteModal = createModalController({
    modalEl: deleteModalEl,
    backdropEl: deleteBackdropEl,
    closeEls: [
      document.getElementById('btn-close-template-delete'),
      document.getElementById('btn-cancel-template-delete'),
    ],
  });

  function closeAllMenus() {
    document.querySelectorAll('.recent-template-menu-wrap.is-open').forEach((wrap) => {
      wrap.classList.remove('is-open');
      wrap.querySelector('.recent-template-menu-btn')?.setAttribute('aria-expanded', 'false');
    });
  }

  document.addEventListener('click', (event) => {
    if (!event.target.closest('.recent-template-menu-wrap')) {
      closeAllMenus();
    }
  });

  async function handleConfirmRename() {
    const tpl = pendingTemplate;
    const nextTitle = renameInputEl?.value?.trim();
    if (!tpl || !nextTitle) return;
    const nextDesc = renameDescInputEl ? renameDescInputEl.value.trim() : undefined;
    const scope = tpl.app === 'boardflow' ? 'board' : 'word';
    await renameCustomTemplate(tpl.id, nextTitle, scope, nextDesc);
    renameModal.close();
    pendingTemplate = null;
    onTemplatesChanged?.();
  }

  renameConfirmBtn?.addEventListener('click', handleConfirmRename);
  renameInputEl?.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      handleConfirmRename();
    }
  });
  renameDescInputEl?.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      handleConfirmRename();
    }
  });

  deleteConfirmBtn?.addEventListener('click', async () => {
    const tpl = pendingTemplate;
    if (!tpl) return;
    const scope = tpl.app === 'boardflow' ? 'board' : 'word';
    await removeCustomTemplate(tpl.id, scope);
    deleteModal.close();
    pendingTemplate = null;
    onTemplatesChanged?.();
  });

  async function saveTemplateAs(tpl) {
    const scope = tpl.app === 'boardflow' ? 'board' : 'word';
    const copy = {
      ...tpl,
      id: `tpl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: `${tpl.title || 'Untitled'} (Copy)`,
      isCustom: true,
    };
    await addCustomTemplate(copy, scope);
    onTemplatesChanged?.();
    onOpenTemplate?.(copy);
  }

  function createMenuItem(iconName, label, { disabled = false, danger = false, title = '', onClick } = {}) {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = `recent-template-menu-item${danger ? ' is-danger' : ''}`;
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

  function createCardMenu(tpl) {
    const wrap = document.createElement('div');
    wrap.className = 'recent-template-menu-wrap';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'recent-template-menu-btn';
    btn.title = 'Template options';
    btn.setAttribute('aria-label', `${tpl.title} options`);
    btn.setAttribute('aria-haspopup', 'menu');
    btn.setAttribute('aria-expanded', 'false');
    btn.appendChild(createIconPlaceholder('ellipsis-vertical', 'lucide-xs'));

    const popover = document.createElement('div');
    popover.className = 'recent-template-menu-popover';
    popover.setAttribute('role', 'menu');

    const isCustom = Boolean(tpl.isCustom);
    const builtInTip = isCustom ? '' : 'Built-in template (use Save As… to copy)';

    popover.append(
      createMenuItem('copy', 'Save As…', {
        onClick: () => saveTemplateAs(tpl),
      }),
      createMenuItem('pencil', 'Rename', {
        disabled: !isCustom,
        title: builtInTip,
        onClick: () => {
          pendingTemplate = tpl;
          renameModal.open();
        },
      }),
      createMenuItem('trash-2', 'Delete', {
        disabled: !isCustom,
        danger: true,
        title: builtInTip,
        onClick: () => {
          pendingTemplate = tpl;
          if (deleteMsgEl) {
            deleteMsgEl.textContent = `Delete template "${tpl.title}"? This cannot be undone.`;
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
        wrap.classList.add('is-open');
        btn.setAttribute('aria-expanded', 'true');
      }
    });

    wrap.append(btn, popover);
    return wrap;
  }

  return { createCardMenu, closeAllMenus };
}
