/**
 * Modular 3-dot context menu for collapsed NoteFlow cards.
 */
export function initCardMenuController({ onCopy, onDelete } = {}) {
  let openWrap = null;

  function closeAll() {
    if (!openWrap) return;
    const card = openWrap.closest('.nf-card');
    card?.classList.remove('is-menu-open');
    openWrap.querySelector('.nf-card-menu-popover')?.classList.add('hidden');
    openWrap.querySelector('.nf-card-menu-btn')?.setAttribute('aria-expanded', 'false');
    openWrap = null;
  }

  document.addEventListener('click', (e) => {
    if (openWrap && !openWrap.contains(e.target)) {
      closeAll();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && openWrap) {
      closeAll();
    }
  });

  function createCardMenu(note) {
    const wrap = document.createElement('div');
    wrap.className = 'nf-card-menu-wrap';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'nf-card-menu-btn';
    btn.title = 'Note actions';
    btn.setAttribute('aria-label', 'Note actions');
    btn.setAttribute('aria-haspopup', 'menu');
    btn.setAttribute('aria-expanded', 'false');
    btn.innerHTML = '<i data-lucide="ellipsis-vertical"></i>';

    const popover = document.createElement('div');
    popover.className = 'nf-card-menu-popover hidden';
    popover.setAttribute('role', 'menu');

    const copyItem = document.createElement('button');
    copyItem.type = 'button';
    copyItem.className = 'nf-card-menu-item';
    copyItem.setAttribute('role', 'menuitem');
    copyItem.innerHTML = '<i data-lucide="copy"></i><span>Copy Note</span>';
    copyItem.addEventListener('click', (e) => {
      e.stopPropagation();
      closeAll();
      onCopy?.(note);
    });

    const deleteItem = document.createElement('button');
    deleteItem.type = 'button';
    deleteItem.className = 'nf-card-menu-item is-danger';
    deleteItem.setAttribute('role', 'menuitem');
    deleteItem.innerHTML = '<i data-lucide="trash-2"></i><span>Delete Note</span>';
    deleteItem.addEventListener('click', (e) => {
      e.stopPropagation();
      closeAll();
      onDelete?.(note);
    });

    popover.append(copyItem, deleteItem);

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = popover.classList.contains('hidden');
      closeAll();
      if (willOpen) {
        popover.classList.remove('hidden');
        btn.setAttribute('aria-expanded', 'true');
        wrap.closest('.nf-card')?.classList.add('is-menu-open');
        openWrap = wrap;
      }
    });

    wrap.append(btn, popover);
    return wrap;
  }

  return {
    createCardMenu,
    closeAll,
  };
}
