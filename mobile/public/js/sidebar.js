let drawerMenuCloseBound = false;

function closeAllDrawerMenus() {
  document.querySelectorAll('.drawer-menu-popover:not(.is-hidden)').forEach((pop) => {
    pop.classList.add('is-hidden');
  });
  document.querySelectorAll('.drawer-item.is-menu-open').forEach((row) => {
    row.classList.remove('is-menu-open');
  });
}

function ensureDrawerMenuCloseListener() {
  if (drawerMenuCloseBound) return;
  drawerMenuCloseBound = true;
  document.addEventListener('click', () => {
    closeAllDrawerMenus();
  });
}

function createDrawerMenuItem(iconName, text, onClick, isDanger = false) {
  const row = document.createElement('span');
  row.className = `card-menu-item${isDanger ? ' is-danger' : ''}`;
  row.setAttribute('role', 'menuitem');
  const icon = document.createElement('span');
  icon.className = 'material-symbols-outlined';
  icon.setAttribute('aria-hidden', 'true');
  icon.textContent = iconName;
  row.append(icon, document.createTextNode(text));
  row.addEventListener('click', (e) => {
    e.stopPropagation();
    closeAllDrawerMenus();
    onClick();
  });
  return row;
}

function createDrawerSection(title, items, activeFilter, onSelect, action = null) {
  ensureDrawerMenuCloseListener();
  const section = document.createElement('div');
  const headingRow = document.createElement('div');
  headingRow.className = 'drawer-section-header';

  const heading = document.createElement('h3');
  heading.className = 'drawer-section-title';
  heading.textContent = title;
  headingRow.appendChild(heading);

  if (action) {
    const actionBtn = document.createElement('button');
    actionBtn.type = 'button';
    actionBtn.className = 'drawer-section-action';
    actionBtn.setAttribute('aria-label', action.label);
    const icon = document.createElement('span');
    icon.className = 'material-symbols-outlined';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = action.icon;
    actionBtn.appendChild(icon);
    actionBtn.addEventListener('click', action.onClick);
    headingRow.appendChild(actionBtn);
  }

  section.appendChild(headingRow);

  if (items.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'drawer-empty';
    empty.textContent = 'None yet';
    section.appendChild(empty);
    return section;
  }

  const list = document.createElement('div');
  list.className = 'drawer-list';

  for (const item of items) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'drawer-item';
    if (
      activeFilter.type === item.filter.type &&
      activeFilter.value === item.filter.value
    ) {
      btn.classList.add('is-active');
    }

    const label = document.createElement('span');
    label.className = 'drawer-item-label';
    if (item.icon) {
      const icon = document.createElement('span');
      icon.className = 'material-symbols-outlined drawer-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = item.icon;
      label.appendChild(icon);
    }
    label.appendChild(document.createTextNode(item.label));

    const right = document.createElement('span');
    right.className = 'drawer-item-right';

    if (item.isProtected) {
      const lockBadge = document.createElement('span');
      lockBadge.className = 'drawer-lock-badge';
      lockBadge.setAttribute('aria-label', 'Password protected');
      const lockIcon = document.createElement('span');
      lockIcon.className = 'material-symbols-outlined';
      lockIcon.setAttribute('aria-hidden', 'true');
      lockIcon.textContent = 'lock';
      lockBadge.appendChild(lockIcon);
      right.appendChild(lockBadge);
    }

    const count = document.createElement('span');
    count.className = 'drawer-count';
    count.textContent = String(item.count);
    right.appendChild(count);

    if (item.onRenameClick || item.onLockClick || item.onDeleteClick) {
      const menuWrap = document.createElement('span');
      menuWrap.className = 'drawer-menu-wrap';

      const menuBtn = document.createElement('span');
      menuBtn.className = 'drawer-menu-btn';
      menuBtn.setAttribute('role', 'button');
      menuBtn.setAttribute('aria-label', `Options for ${item.label}`);
      const moreIcon = document.createElement('span');
      moreIcon.className = 'material-symbols-outlined';
      moreIcon.setAttribute('aria-hidden', 'true');
      moreIcon.textContent = 'more_vert';
      menuBtn.appendChild(moreIcon);

      const popover = document.createElement('span');
      popover.className = 'card-menu-popover drawer-menu-popover is-hidden';
      popover.setAttribute('role', 'menu');

      if (item.onRenameClick) {
        popover.appendChild(createDrawerMenuItem('edit', 'Rename', item.onRenameClick));
      }
      if (item.onLockClick) {
        popover.appendChild(
          createDrawerMenuItem(
            item.isProtected ? 'lock_open' : 'lock',
            item.isProtected ? 'Remove Lock' : 'Lock',
            item.onLockClick
          )
        );
      }
      if (item.onDeleteClick) {
        popover.appendChild(createDrawerMenuItem('delete', 'Delete', item.onDeleteClick, true));
      }

      menuBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const wasHidden = popover.classList.contains('is-hidden');
        closeAllDrawerMenus();
        if (wasHidden) {
          popover.classList.remove('is-hidden');
          btn.classList.add('is-menu-open');
        }
      });

      menuWrap.append(menuBtn, popover);
      right.appendChild(menuWrap);
    }

    btn.append(label, right);
    btn.addEventListener('click', () => onSelect(item.filter));
    list.appendChild(btn);
  }

  section.appendChild(list);
  return section;
}

export function renderSidebarDrawer(
  bodyEl,
  notes,
  activeFilter,
  onSelectFilter,
  { customNotebooks = [], onAddNotebook, onRenameNotebook, onDeleteNotebook, isNotebookProtected, onToggleNotebookLock } = {}
) {
  const pinnedCount = notes.filter((n) => n.pinned).length;
  const notebooks = new Map();
  const tags = new Map();

  for (const nb of customNotebooks) {
    const clean = String(nb || '').trim();
    if (clean) notebooks.set(clean, 0);
  }

  for (const note of notes) {
    const nb = (note.notebook || '').trim();
    if (nb) {
      notebooks.set(nb, (notebooks.get(nb) || 0) + 1);
    }
    for (const t of note.tags || []) {
      const clean = String(t).trim();
      if (clean) {
        tags.set(clean, (tags.get(clean) || 0) + 1);
      }
    }
  }

  const views = [
    { icon: 'notes', label: 'All Notes', count: notes.length, filter: { type: 'all', value: '' } },
    { icon: 'push_pin', label: 'Pinned', count: pinnedCount, filter: { type: 'pinned', value: '' } },
  ];

  const notebookItems = [...notebooks.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([name, count]) => {
      const hasEncrypted = notes.some((n) => (n.notebook || '').trim() === name && n.encrypted);
      const isProtected = hasEncrypted || Boolean(isNotebookProtected?.(name));
      return {
        icon: 'book',
        label: name,
        count,
        isProtected,
        onRenameClick: onRenameNotebook ? () => onRenameNotebook(name) : null,
        onLockClick: onToggleNotebookLock ? () => onToggleNotebookLock(name) : null,
        onDeleteClick: onDeleteNotebook ? () => onDeleteNotebook(name) : null,
        filter: { type: 'notebook', value: name },
      };
    });

  const tagItems = [...tags.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([tag, count]) => ({
      label: `#${tag}`,
      count,
      filter: { type: 'tag', value: tag },
    }));

  bodyEl.replaceChildren(
    createDrawerSection('Views', views, activeFilter, onSelectFilter),
    createDrawerSection(
      'Notebooks',
      notebookItems,
      activeFilter,
      onSelectFilter,
      onAddNotebook ? { icon: 'add', label: 'Add notebook', onClick: onAddNotebook } : null
    ),
    createDrawerSection('Tags', tagItems, activeFilter, onSelectFilter)
  );
}
