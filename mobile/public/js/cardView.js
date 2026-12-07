function sanitizeHtmlFragment(html) {
  const tpl = document.createElement('template');
  tpl.innerHTML = html || '';
  tpl.content.querySelectorAll('script, style, iframe, object').forEach((el) => el.remove());
  tpl.content.querySelectorAll('*').forEach((el) => {
    for (const attr of [...el.attributes]) {
      if (attr.name.startsWith('on')) {
        el.removeAttribute(attr.name);
      }
    }
  });
  return tpl.content;
}

function syncCheckboxAttributes(container) {
  container.querySelectorAll('.nf-check-input').forEach((cb) => {
    const item = cb.closest('[data-type="checklist"], [data-type="todo"]');
    if (cb.checked) {
      cb.setAttribute('checked', '');
      if (item) item.setAttribute('data-checked', 'true');
    } else {
      cb.removeAttribute('checked');
      if (item) item.setAttribute('data-checked', 'false');
    }
  });
}

export function renderTagFilterBar(barEl, notes, activeTag, onSelectTag) {
  const tagSet = new Set();
  for (const n of notes) {
    if (Array.isArray(n.tags)) {
      n.tags.forEach((t) => tagSet.add(t));
    }
  }

  barEl.replaceChildren();
  const tags = ['All', ...[...tagSet].sort((a, b) => a.localeCompare(b))];
  if (tags.length <= 1) return;

  for (const tag of tags) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tag-chip';
    if ((tag === 'All' && !activeTag) || tag === activeTag) {
      btn.classList.add('is-active');
    }
    btn.textContent = tag === 'All' ? 'All' : `#${tag}`;
    btn.addEventListener('click', () => onSelectTag(tag === 'All' ? '' : tag));
    barEl.appendChild(btn);
  }
}

let menuCloseListenerBound = false;

function closeAllCardMenus() {
  document.querySelectorAll('.card-menu-popover:not(.is-hidden)').forEach((pop) => {
    pop.classList.add('is-hidden');
  });
  document.querySelectorAll('.note-card.is-menu-open').forEach((c) => {
    c.classList.remove('is-menu-open');
  });
}

function ensureMenuCloseListener() {
  if (menuCloseListenerBound) return;
  menuCloseListenerBound = true;
  document.addEventListener('click', () => {
    closeAllCardMenus();
  });
}

function createMaterialIcon(name, className = '') {
  const icon = document.createElement('span');
  icon.className = className ? `material-symbols-outlined ${className}` : 'material-symbols-outlined';
  icon.setAttribute('aria-hidden', 'true');
  icon.textContent = name;
  return icon;
}

export function createNoteCard(note, { onOpen, onTogglePin, onToggleCheck, onDuplicate, onDelete }) {
  ensureMenuCloseListener();
  const isLocked = Boolean(note.encrypted);
  const card = document.createElement('article');
  card.className = 'note-card';
  if (note.pinned) card.classList.add('is-pinned');
  if (isLocked) card.classList.add('is-locked');

  const header = document.createElement('div');
  header.className = 'card-header';

  const title = document.createElement('h3');
  title.className = 'card-title';
  title.textContent = note.title || note.path;

  const actions = document.createElement('div');
  actions.className = 'card-actions';

  const pinBtn = document.createElement('button');
  pinBtn.type = 'button';
  pinBtn.className = 'card-pin-btn';
  if (note.pinned) pinBtn.classList.add('is-pinned');
  pinBtn.appendChild(createMaterialIcon('push_pin'));
  pinBtn.setAttribute('aria-label', note.pinned ? 'Unpin note' : 'Pin note');
  pinBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    onTogglePin(note);
  });

  const menuWrap = document.createElement('div');
  menuWrap.className = 'card-menu-wrap';

  const menuBtn = document.createElement('button');
  menuBtn.type = 'button';
  menuBtn.className = 'card-menu-btn';
  menuBtn.appendChild(createMaterialIcon('more_vert'));
  menuBtn.setAttribute('aria-label', 'Note options');

  const popover = document.createElement('div');
  popover.className = 'card-menu-popover is-hidden';
  popover.setAttribute('role', 'menu');

  const duplicateBtn = document.createElement('button');
  duplicateBtn.type = 'button';
  duplicateBtn.className = 'card-menu-item';
  duplicateBtn.setAttribute('role', 'menuitem');
  duplicateBtn.textContent = 'Duplicate Note';
  duplicateBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    closeAllCardMenus();
    onDuplicate?.(note);
  });

  const deleteBtn = document.createElement('button');
  deleteBtn.type = 'button';
  deleteBtn.className = 'card-menu-item is-danger';
  deleteBtn.setAttribute('role', 'menuitem');
  deleteBtn.textContent = 'Delete Note';
  deleteBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    closeAllCardMenus();
    onDelete?.(note);
  });

  popover.append(duplicateBtn, deleteBtn);

  menuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const isCurrentlyHidden = popover.classList.contains('is-hidden');
    closeAllCardMenus();
    if (isCurrentlyHidden) {
      popover.classList.remove('is-hidden');
      card.classList.add('is-menu-open');
    }
  });

  menuWrap.append(menuBtn, popover);
  actions.append(pinBtn, menuWrap);
  header.append(title, actions);

  const body = document.createElement('div');
  body.className = 'card-body';

  if (isLocked) {
    const blur = document.createElement('p');
    blur.className = 'card-locked-blur';
    blur.setAttribute('aria-hidden', 'true');
    blur.textContent = 'Protected note content is encrypted with AES-GCM.';
    body.appendChild(blur);
  } else if (note.html) {
    body.appendChild(sanitizeHtmlFragment(note.html));
    body.querySelectorAll('.nf-check-input').forEach((cb) => {
      const item = cb.closest('[data-checked]');
      cb.checked = item?.getAttribute('data-checked') === 'true' || cb.hasAttribute('checked');
      cb.addEventListener('click', (e) => e.stopPropagation());
      cb.addEventListener('change', (e) => {
        e.stopPropagation();
        syncCheckboxAttributes(body);
        onToggleCheck(note, body.innerHTML);
      });
    });
  } else {
    const p = document.createElement('p');
    p.textContent = (note.content || '').slice(0, 220);
    body.appendChild(p);
  }

  const footer = document.createElement('div');
  footer.className = 'card-footer';

  const tagsWrap = document.createElement('div');
  tagsWrap.className = 'card-tags';
  if (isLocked) {
    const lockPill = document.createElement('span');
    lockPill.className = 'notebook-pill';
    lockPill.append(createMaterialIcon('lock', 'pill-icon'), document.createTextNode('Locked'));
    tagsWrap.appendChild(lockPill);
  }
  const notebookName = (note.notebook || '').trim();
  if (notebookName) {
    const nbPill = document.createElement('span');
    nbPill.className = 'notebook-pill';
    nbPill.append(createMaterialIcon('book', 'pill-icon'), document.createTextNode(notebookName));
    tagsWrap.appendChild(nbPill);
  }
  for (const tag of note.tags || []) {
    const pill = document.createElement('span');
    pill.className = 'tag-pill';
    pill.textContent = `#${tag}`;
    tagsWrap.appendChild(pill);
  }

  const meta = document.createElement('span');
  meta.className = 'card-meta';
  const dateStr = note.mtimeMs
    ? new Date(note.mtimeMs).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
    : 'Draft';
  meta.textContent = note.dirty ? `${dateStr} • Pending` : dateStr;

  footer.append(tagsWrap, meta);
  card.append(header, body, footer);
  card.addEventListener('click', () => onOpen(note.path));
  return card;
}
