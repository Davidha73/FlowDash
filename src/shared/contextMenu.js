import { createIconPlaceholder, initIcons } from './icons.js';
import { addWordToDictionary, checkWordSpelling } from './proofingService.js';
import { renderColorPickerContent, STANDARD_COLORS } from './colorPicker.js';

const WORD_CHAR_RE = /[A-Za-z0-9_]/;
let sharedMenuEl = null;

function ensureMenuEl() {
  if (sharedMenuEl) return sharedMenuEl;
  sharedMenuEl = document.createElement('div');
  sharedMenuEl.className = 'editor-context-menu';
  sharedMenuEl.setAttribute('role', 'toolbar');
  sharedMenuEl.setAttribute('aria-label', 'Editor context menu');
  document.body.appendChild(sharedMenuEl);

  document.addEventListener('mousedown', (event) => {
    if (sharedMenuEl && !sharedMenuEl.contains(event.target)) {
      closeSharedTextContextMenu();
    }
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      closeSharedTextContextMenu();
    }
  });
  return sharedMenuEl;
}

export function closeSharedTextContextMenu() {
  if (!sharedMenuEl) return;
  sharedMenuEl.classList.remove('is-open');
  sharedMenuEl.innerHTML = '';
}

export function createContextMenuDragHandle(menuEl, { boundsEl = null } = {}) {
  const handle = document.createElement('button');
  handle.type = 'button';
  handle.className = 'context-menu-drag-handle';
  handle.title = 'Drag to move';
  handle.setAttribute('aria-label', 'Drag to move menu');
  handle.appendChild(createIconPlaceholder('grip-vertical', 'lucide-xs'));

  handle.addEventListener('mousedown', (event) => {
    if (event.button !== 0 || !menuEl) return;
    event.preventDefault();
    event.stopPropagation();
    const rect = menuEl.getBoundingClientRect();
    const offsetX = event.clientX - rect.left;
    const offsetY = event.clientY - rect.top;
    handle.classList.add('is-dragging');

    const onMove = (moveEvent) => {
      if (boundsEl) {
        const bounds = boundsEl.getBoundingClientRect();
        const maxLeft = Math.max(8, bounds.width - rect.width - 8);
        const maxTop = Math.max(8, bounds.height - rect.height - 8);
        const nextLeft = Math.max(8, Math.min(moveEvent.clientX - bounds.left - offsetX, maxLeft));
        const nextTop = Math.max(8, Math.min(moveEvent.clientY - bounds.top - offsetY, maxTop));
        menuEl.style.left = `${nextLeft}px`;
        menuEl.style.top = `${nextTop}px`;
      } else {
        const nextLeft = Math.max(8, Math.min(moveEvent.clientX - offsetX, window.innerWidth - rect.width - 8));
        const nextTop = Math.max(8, Math.min(moveEvent.clientY - offsetY, window.innerHeight - rect.height - 8));
        menuEl.style.left = `${nextLeft}px`;
        menuEl.style.top = `${nextTop}px`;
      }
    };

    const onUp = () => {
      handle.classList.remove('is-dragging');
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };

    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  });

  return handle;
}

function getCaretRangeFromPoint(x, y) {
  if (document.caretRangeFromPoint) {
    return document.caretRangeFromPoint(x, y);
  }
  if (document.caretPositionFromPoint) {
    const pos = document.caretPositionFromPoint(x, y);
    if (!pos) return null;
    const range = document.createRange();
    range.setStart(pos.offsetNode, pos.offset);
    range.collapse(true);
    return range;
  }
  return null;
}

export function getWordAtPoint(editableEl, clientX, clientY) {
  const caret = getCaretRangeFromPoint(clientX, clientY);
  if (!caret || !editableEl.contains(caret.startContainer)) return null;
  const node = caret.startContainer;
  if (node.nodeType !== Node.TEXT_NODE) return null;
  const text = node.nodeValue || '';
  let start = Math.min(caret.startOffset, text.length);
  let end = start;
  while (start > 0 && WORD_CHAR_RE.test(text[start - 1])) start -= 1;
  while (end < text.length && WORD_CHAR_RE.test(text[end])) end += 1;
  const word = text.slice(start, end);
  if (!word) return null;
  const range = document.createRange();
  range.setStart(node, start);
  range.setEnd(node, end);
  return { word, range };
}

function restoreRange(editableEl, range) {
  editableEl.focus({ preventScroll: true });
  if (!range || !editableEl.contains(range.commonAncestorContainer)) return;
  const sel = window.getSelection();
  if (!sel) return;
  sel.removeAllRanges();
  sel.addRange(range);
}

/**
 * Opens the unified WordFlow-style icon context menu for any contenteditable surface.
 * Callers can toggle sections via `features` and supply optional font selects or proofing hooks.
 */
export function openSharedTextContextMenu({
  clientX,
  clientY,
  editableEl,
  fontFamilyEl = null,
  fontSizeEl = null,
  activeIssue = null,
  targetNode = null,
  tableTools = null,
  onMutate,
  onRefreshProofing,
  onApplyFontFamily = null,
  onApplyFontSize = null,
  features = {},
} = {}) {
  if (!editableEl) return;
  const opts = {
    clipboard: true,
    spelling: true,
    formatting: true,
    alignment: true,
    fontRow: true,
    ...features,
  };

  const menu = ensureMenuEl();
  closeSharedTextContextMenu();

  const sel = window.getSelection();
  const savedRange = sel && sel.rangeCount > 0 ? sel.getRangeAt(0).cloneRange() : null;
  const hasSelection = Boolean(savedRange && !savedRange.collapsed);
  const wordInfo = opts.spelling ? getWordAtPoint(editableEl, clientX, clientY) : null;

  const targetWord = activeIssue?.issue?.problem_text || wordInfo?.word || '';
  const targetRange = activeIssue?.range || wordInfo?.range || null;
  const issueSuggestions = Array.isArray(activeIssue?.issue?.suggestions)
    ? activeIssue.issue.suggestions
    : [];
  const isFlaggedSpelling = activeIssue?.issue?.kind === 'Spelling';

  const createRow = () => {
    const row = document.createElement('div');
    row.className = 'context-menu-row';
    if (menu.children.length === 0) {
      row.appendChild(createContextMenuDragHandle(menu));
    }
    menu.appendChild(row);
    return row;
  };

  const addSep = (row) => {
    const sep = document.createElement('span');
    sep.className = 'context-menu-sep';
    sep.setAttribute('aria-hidden', 'true');
    row.appendChild(sep);
  };

  const addIconBtn = (row, { icon, title, disabled = false, onSelect }) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'context-menu-icon-btn';
    btn.title = title;
    btn.setAttribute('aria-label', title);
    btn.disabled = disabled;
    btn.appendChild(createIconPlaceholder(icon, 'lucide-sm'));
    btn.addEventListener('mousedown', (ev) => ev.preventDefault());
    btn.addEventListener('click', () => {
      closeSharedTextContextMenu();
      onSelect?.();
    });
    row.appendChild(btn);
  };

  const execFormat = (cmd, val = null) => {
    restoreRange(editableEl, savedRange);
    document.execCommand(cmd, false, val);
    onMutate?.();
    onRefreshProofing?.();
  };

  // Row 1: Clipboard & Spelling
  if (opts.clipboard || (opts.spelling && targetWord && targetRange)) {
    const row1 = createRow();
    if (opts.clipboard) {
      addIconBtn(row1, {
        icon: 'scissors',
        title: 'Cut',
        disabled: !hasSelection,
        onSelect: () => {
          restoreRange(editableEl, savedRange);
          document.execCommand('cut');
          onMutate?.();
          onRefreshProofing?.();
        },
      });
      addIconBtn(row1, {
        icon: 'copy',
        title: 'Copy',
        disabled: !hasSelection,
        onSelect: () => {
          restoreRange(editableEl, savedRange);
          document.execCommand('copy');
        },
      });
      addIconBtn(row1, {
        icon: 'clipboard-paste',
        title: 'Paste',
        onSelect: async () => {
          restoreRange(editableEl, savedRange);
          try {
            const text = await navigator.clipboard.readText();
            if (text) {
              document.execCommand('insertText', false, text);
              onMutate?.();
              onRefreshProofing?.();
            }
          } catch {
            document.execCommand('paste');
          }
        },
      });
    }

    if (opts.spelling && targetWord && targetRange) {
      if (opts.clipboard) addSep(row1);
      const wrap = document.createElement('div');
      wrap.className = 'context-menu-submenu-wrap';
      const spellBtn = document.createElement('button');
      spellBtn.type = 'button';
      spellBtn.className = 'context-menu-icon-btn context-menu-spelling-btn';
      spellBtn.title = `Spelling (${targetWord})`;
      spellBtn.setAttribute('aria-label', `Spelling suggestions for ${targetWord}`);
      spellBtn.appendChild(createIconPlaceholder('sparkles', 'lucide-sm'));
      const spellLabel = document.createElement('span');
      spellLabel.textContent = 'Spelling';
      spellBtn.appendChild(spellLabel);
      spellBtn.appendChild(createIconPlaceholder('chevron-down', 'lucide-xs'));

      const popover = document.createElement('div');
      popover.className = 'context-menu-submenu-popover';
      popover.setAttribute('role', 'menu');
      const loading = document.createElement('div');
      loading.className = 'context-menu-spelling-status';
      loading.textContent = 'Checking…';
      popover.appendChild(loading);

      spellBtn.addEventListener('mousedown', (ev) => ev.preventDefault());
      spellBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        wrap.classList.toggle('is-open');
      });

      wrap.append(spellBtn, popover);
      row1.appendChild(wrap);

      checkWordSpelling(targetWord)
        .catch(() => [])
        .then((spellSuggestions) => {
          if (!menu.classList.contains('is-open')) return;
          popover.innerHTML = '';
          const merged = Array.from(
            new Set([
              ...issueSuggestions,
              ...(Array.isArray(spellSuggestions) ? spellSuggestions : []),
            ])
          );
          if (merged.length === 0 && !activeIssue) {
            const ok = document.createElement('div');
            ok.className = 'context-menu-spelling-status';
            ok.textContent = 'No spelling issues';
            popover.appendChild(ok);
            return;
          }
          spellBtn.classList.add('has-suggestions');
          for (const sug of merged.slice(0, 5)) {
            const item = document.createElement('button');
            item.type = 'button';
            item.className = 'context-menu-spelling-item';
            item.setAttribute('role', 'menuitem');
            item.textContent = sug;
            item.addEventListener('mousedown', (ev) => ev.preventDefault());
            item.addEventListener('click', () => {
              restoreRange(editableEl, targetRange);
              document.execCommand('insertText', false, sug);
              onMutate?.();
              onRefreshProofing?.();
              closeSharedTextContextMenu();
            });
            popover.appendChild(item);
          }
          if (isFlaggedSpelling || merged.length > 0) {
            const addBtn = document.createElement('button');
            addBtn.type = 'button';
            addBtn.className = 'context-menu-spelling-item is-secondary';
            addBtn.setAttribute('role', 'menuitem');
            addBtn.textContent = `Add "${targetWord}"`;
            addBtn.addEventListener('mousedown', (ev) => ev.preventDefault());
            addBtn.addEventListener('click', async () => {
              await addWordToDictionary(targetWord).catch(() => {});
              onRefreshProofing?.();
              closeSharedTextContextMenu();
            });
            popover.appendChild(addBtn);
          }
        });
    }
  }

  // Row 2: Formatting & Alignment
  if (opts.formatting || opts.alignment) {
    const row2 = createRow();
    if (opts.formatting) {
      addIconBtn(row2, { icon: 'bold', title: 'Bold', onSelect: () => execFormat('bold') });
      addIconBtn(row2, { icon: 'italic', title: 'Italic', onSelect: () => execFormat('italic') });
      addIconBtn(row2, { icon: 'underline', title: 'Underline', onSelect: () => execFormat('underline') });
      addIconBtn(row2, { icon: 'strikethrough', title: 'Strikethrough', onSelect: () => execFormat('strikeThrough') });
    }
    if (opts.formatting && opts.alignment) addSep(row2);
    if (opts.alignment) {
      addIconBtn(row2, { icon: 'text-align-start', title: 'Align Left', onSelect: () => execFormat('justifyLeft') });
      addIconBtn(row2, { icon: 'text-align-center', title: 'Align Center', onSelect: () => execFormat('justifyCenter') });
      addIconBtn(row2, { icon: 'text-align-end', title: 'Align Right', onSelect: () => execFormat('justifyRight') });
    }
    if (opts.formatting) {
      addSep(row2);
      addIconBtn(row2, { icon: 'remove-formatting', title: 'Clear Formatting', onSelect: () => execFormat('removeFormat') });
    }
  }

  // Row 3: Font Family & Font Size
  if (opts.fontRow && (fontFamilyEl || fontSizeEl)) {
    const row3 = createRow();
    row3.classList.add('context-menu-font-row');
    if (fontFamilyEl) {
      const fontSelect = document.createElement('select');
      fontSelect.className = 'context-menu-select context-menu-select-font';
      fontSelect.setAttribute('aria-label', 'Font Family');
      fontSelect.title = 'Font Family';
      Array.from(fontFamilyEl.options).forEach((opt) => {
        fontSelect.appendChild(opt.cloneNode(true));
      });
      fontSelect.value = fontFamilyEl.value;
      fontSelect.addEventListener('change', () => {
        if (onApplyFontFamily) {
          onApplyFontFamily(fontSelect.value);
        } else {
          fontFamilyEl.value = fontSelect.value;
          fontFamilyEl.dispatchEvent(new Event('change', { bubbles: true }));
        }
        closeSharedTextContextMenu();
        editableEl.focus({ preventScroll: true });
      });
      row3.appendChild(fontSelect);
    }
    if (fontSizeEl) {
      const sizeSelect = document.createElement('select');
      sizeSelect.className = 'context-menu-select context-menu-select-size';
      sizeSelect.setAttribute('aria-label', 'Font Size');
      sizeSelect.title = 'Font Size';
      Array.from(fontSizeEl.options).forEach((opt) => {
        sizeSelect.appendChild(opt.cloneNode(true));
      });
      sizeSelect.value = fontSizeEl.value;
      sizeSelect.addEventListener('change', () => {
        if (onApplyFontSize) {
          onApplyFontSize(sizeSelect.value);
        } else {
          fontSizeEl.value = sizeSelect.value;
          fontSizeEl.dispatchEvent(new Event('change', { bubbles: true }));
        }
        closeSharedTextContextMenu();
        editableEl.focus({ preventScroll: true });
      });
      row3.appendChild(sizeSelect);
    }
  }

  // Row 4: Table toolbar (WordFlow-style) when inside a table
  const anchorEl =
    targetNode?.nodeType === Node.ELEMENT_NODE
      ? targetNode
      : targetNode?.parentElement ||
        (savedRange?.startContainer?.nodeType === Node.ELEMENT_NODE
          ? savedRange.startContainer
          : savedRange?.startContainer?.parentElement);
  const inTable = Boolean(tableTools && anchorEl?.closest?.('table'));
  if (inTable) {
    const tableRow = createRow();
    tableRow.classList.add('context-menu-table-row');

    const addTableSubmenu = (icon, title, items, { danger = false } = {}) => {
      const wrap = document.createElement('div');
      wrap.className = 'context-menu-submenu-wrap';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `context-menu-icon-btn has-submenu${danger ? ' is-danger' : ''}`;
      btn.title = title;
      btn.setAttribute('aria-label', title);
      btn.setAttribute('aria-haspopup', 'menu');
      btn.setAttribute('aria-expanded', 'false');
      btn.appendChild(createIconPlaceholder(icon, 'lucide-xs'));
      btn.appendChild(createIconPlaceholder('chevron-down', 'context-menu-submenu-caret'));

      const popover = document.createElement('div');
      popover.className = 'context-menu-spelling-popover';
      popover.setAttribute('role', 'menu');
      items.forEach((entry) => {
        if (entry.divider) {
          const div = document.createElement('div');
          div.className = 'context-menu-popover-divider';
          popover.appendChild(div);
          return;
        }
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'context-menu-spelling-item context-menu-submenu-item';
        item.setAttribute('role', 'menuitem');
        if (entry.icon) item.appendChild(createIconPlaceholder(entry.icon, 'lucide-xs'));
        const span = document.createElement('span');
        span.textContent = entry.label;
        item.appendChild(span);
        item.addEventListener('click', (e) => {
          e.stopPropagation();
          closeSharedTextContextMenu();
          entry.action?.();
        });
        popover.appendChild(item);
      });

      btn.addEventListener('mousedown', (e) => e.preventDefault());
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        menu.querySelectorAll('.context-menu-spelling-popover.is-open, .context-menu-color-popover.is-open').forEach((p) => {
          if (p !== popover) p.classList.remove('is-open');
        });
        const open = popover.classList.toggle('is-open');
        btn.setAttribute('aria-expanded', String(open));
      });
      wrap.append(btn, popover);
      tableRow.appendChild(wrap);
    };

    addTableSubmenu('plus', 'Insert Rows & Columns', [
      { icon: 'between-horizontal-start', label: 'Insert Row Above', action: () => tableTools.addRowAbove?.() },
      { icon: 'between-horizontal-end', label: 'Insert Row Below', action: () => tableTools.addRowBelow?.() },
      { icon: 'between-vertical-start', label: 'Insert Column Left', action: () => tableTools.addColumnLeft?.() },
      { icon: 'between-vertical-end', label: 'Insert Column Right', action: () => tableTools.addColumnRight?.() },
    ]);

    addTableSubmenu(
      'trash-2',
      'Delete',
      [
        { icon: 'rows-3', label: 'Delete Row', action: () => tableTools.deleteRow?.() },
        { icon: 'columns-3', label: 'Delete Column', action: () => tableTools.deleteColumn?.() },
        { divider: true },
        { icon: 'trash-2', label: 'Delete Table', action: () => tableTools.deleteTable?.() },
      ],
      { danger: true }
    );

    addTableSubmenu('fold-vertical', 'Cell Alignment', [
      { icon: 'arrow-up-to-line', label: 'Align Top', action: () => tableTools.setCellVerticalAlign?.('top') },
      { icon: 'fold-vertical', label: 'Align Middle', action: () => tableTools.setCellVerticalAlign?.('middle') },
      { icon: 'arrow-down-to-line', label: 'Align Bottom', action: () => tableTools.setCellVerticalAlign?.('bottom') },
    ]);

    addSep(tableRow);

    addTableSubmenu('grid-2x2', 'Table Borders', [
      { icon: 'arrow-down-to-line', label: 'Bottom Border', action: () => tableTools.applyBorders?.('bottom') },
      { icon: 'arrow-up-to-line', label: 'Top Border', action: () => tableTools.applyBorders?.('top') },
      { icon: 'indent-decrease', label: 'Left Border', action: () => tableTools.applyBorders?.('left') },
      { icon: 'indent-increase', label: 'Right Border', action: () => tableTools.applyBorders?.('right') },
      { divider: true },
      { icon: 'square', label: 'No Border', action: () => tableTools.applyBorders?.('none') },
      { icon: 'grid-2x2', label: 'All Borders', action: () => tableTools.applyBorders?.('all') },
      { icon: 'box-select', label: 'Outside Borders', action: () => tableTools.applyBorders?.('outside') },
      { icon: 'plus', label: 'Inside Borders', action: () => tableTools.applyBorders?.('inside') },
      { divider: true },
      { icon: 'table', label: 'View Gridlines', action: () => tableTools.toggleGridlines?.() },
    ]);

    // Cell Shading using shared colorPicker
    const shadeWrap = document.createElement('div');
    shadeWrap.className = 'context-menu-submenu-wrap';
    const shadeBtn = document.createElement('button');
    shadeBtn.type = 'button';
    shadeBtn.className = 'context-menu-icon-btn has-submenu';
    shadeBtn.title = 'Cell Shading';
    shadeBtn.setAttribute('aria-label', 'Cell Shading');
    shadeBtn.setAttribute('aria-haspopup', 'true');
    shadeBtn.setAttribute('aria-expanded', 'false');
    shadeBtn.appendChild(createIconPlaceholder('paint-bucket', 'lucide-xs'));
    shadeBtn.appendChild(createIconPlaceholder('chevron-down', 'context-menu-submenu-caret'));

    const shadePopover = document.createElement('div');
    shadePopover.className = 'context-menu-color-popover is-standard-palette';
    renderColorPickerContent(shadePopover, {
      swatches: STANDARD_COLORS,
      noneLabel: 'No Fill',
      sectionLabel: 'Cell Shading',
      onPick: (hex) => tableTools.setCellShading?.(hex),
      onClose: () => closeSharedTextContextMenu(),
    });
    shadeBtn.addEventListener('mousedown', (e) => e.preventDefault());
    shadeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      menu.querySelectorAll('.context-menu-spelling-popover.is-open, .context-menu-color-popover.is-open').forEach((p) => {
        if (p !== shadePopover) p.classList.remove('is-open');
      });
      const open = shadePopover.classList.toggle('is-open');
      shadeBtn.setAttribute('aria-expanded', String(open));
    });
    shadeWrap.append(shadeBtn, shadePopover);
    tableRow.appendChild(shadeWrap);
  }

  initIcons(menu);
  menu.classList.add('is-open');
  const rect = menu.getBoundingClientRect();
  const left = Math.max(8, Math.min(clientX, window.innerWidth - rect.width - 8));
  const top = Math.max(8, Math.min(clientY, window.innerHeight - rect.height - 8));
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
}
