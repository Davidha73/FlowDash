/**
 * Contextual Table toolbar group inside the main formatting bar.
 * Appears whenever a table cell, border, row/column, or table handle is active.
 */

import { createIconPlaceholder, initIcons } from '../../../shared/icons.js';
import { renderColorPickerContent, STANDARD_COLORS } from './colorPicker.js';

export function renderBorderPenPanel(container, { tableTools, onClose } = {}) {
  if (!container) return;
  container.innerHTML = '';

  const pen = tableTools.getBorderPen?.() || {
    style: 'solid',
    width: '1px',
    color: 'var(--paper-border)',
  };

  const styleSection = document.createElement('div');
  styleSection.className = 'shape-border-section shape-effects-first';
  const styleLbl = document.createElement('span');
  styleLbl.className = 'shape-border-label';
  styleLbl.textContent = 'Line Style';
  const styleOpts = document.createElement('div');
  styleOpts.className = 'shape-border-options';
  [
    ['solid', 'Solid'],
    ['dashed', 'Dashed'],
    ['dotted', 'Dotted'],
    ['double', 'Double'],
  ].forEach(([val, label]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = pen.style === val ? 'shape-opt-btn is-active' : 'shape-opt-btn';
    b.textContent = label;
    b.addEventListener('mousedown', (e) => e.preventDefault());
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      styleOpts.querySelectorAll('.shape-opt-btn').forEach((btn) => btn.classList.remove('is-active'));
      b.classList.add('is-active');
      tableTools.setBorderStyle?.(val);
    });
    styleOpts.appendChild(b);
  });
  styleSection.append(styleLbl, styleOpts);
  container.appendChild(styleSection);

  const widthSection = document.createElement('div');
  widthSection.className = 'shape-border-section';
  const widthLbl = document.createElement('span');
  widthLbl.className = 'shape-border-label';
  widthLbl.textContent = 'Line Weight';
  const widthOpts = document.createElement('div');
  widthOpts.className = 'shape-border-options';
  ['1px', '2px', '3px', '4px', '6px'].forEach((w) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = pen.width === w ? 'shape-opt-btn is-active' : 'shape-opt-btn';
    b.textContent = w;
    b.addEventListener('mousedown', (e) => e.preventDefault());
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      widthOpts.querySelectorAll('.shape-opt-btn').forEach((btn) => btn.classList.remove('is-active'));
      b.classList.add('is-active');
      tableTools.setBorderWidth?.(w);
    });
    widthOpts.appendChild(b);
  });
  widthSection.append(widthLbl, widthOpts);
  container.appendChild(widthSection);

  const colorSection = document.createElement('div');
  colorSection.className = 'shape-border-section';
  const colorHost = document.createElement('div');
  renderColorPickerContent(colorHost, {
    swatches: STANDARD_COLORS,
    noneLabel: 'Default Colour',
    sectionLabel: 'Line Colour',
    defaultCustomColor: pen.color?.startsWith('#') ? pen.color : '#1a1a1a',
    onPick: (hex) => tableTools.setBorderColor?.(hex),
    onClose,
  });
  colorSection.appendChild(colorHost);
  container.appendChild(colorSection);
}

export function createTableToolbar({ tableTools, getMode }) {
  const groupEl = document.getElementById('wf-table-context-toolbar');
  if (!groupEl) {
    return {
      setActive: () => {},
      refreshState: () => {},
      closePopovers: () => {},
    };
  }

  let mergeItemEl = null;
  let splitItemEl = null;

  function closePopovers() {
    groupEl.querySelectorAll('.table-tb-popover.is-open').forEach((p) => {
      p.classList.remove('is-open');
    });
    groupEl.querySelectorAll('.table-tb-trigger[aria-expanded="true"]').forEach((b) => {
      b.setAttribute('aria-expanded', 'false');
    });
  }

  function addSubmenu({ icon, title, danger = false, items = [] }) {
    const wrap = document.createElement('div');
    wrap.className = 'table-tb-wrap';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = danger ? 'fmt-btn table-tb-trigger is-danger' : 'fmt-btn table-tb-trigger';
    btn.title = title;
    btn.setAttribute('aria-label', title);
    btn.setAttribute('aria-haspopup', 'menu');
    btn.setAttribute('aria-expanded', 'false');
    btn.appendChild(createIconPlaceholder(icon, 'lucide-sm'));
    btn.appendChild(createIconPlaceholder('chevron-down', 'lucide-xs'));

    const popover = document.createElement('div');
    popover.className = 'table-tb-popover context-menu-spelling-popover context-menu-border-popover';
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
      if (entry.icon) {
        item.appendChild(createIconPlaceholder(entry.icon, 'lucide-xs'));
      }
      const textSpan = document.createElement('span');
      textSpan.textContent = entry.label;
      item.appendChild(textSpan);
      if (entry.key === 'merge') mergeItemEl = item;
      if (entry.key === 'split') splitItemEl = item;

      item.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!item.disabled) {
          closePopovers();
          entry.action?.();
          refreshState();
        }
      });
      popover.appendChild(item);
    });

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (btn.disabled) return;
      const willOpen = !popover.classList.contains('is-open');
      closePopovers();
      if (willOpen) refreshState();
      popover.classList.toggle('is-open', willOpen);
      btn.setAttribute('aria-expanded', String(willOpen));
    });

    wrap.append(btn, popover);
    groupEl.appendChild(wrap);
  }

  function addShadingSubmenu() {
    const wrap = document.createElement('div');
    wrap.className = 'table-tb-wrap';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'fmt-btn table-tb-trigger';
    btn.title = 'Cell Shading';
    btn.setAttribute('aria-label', 'Cell Shading');
    btn.setAttribute('aria-haspopup', 'menu');
    btn.setAttribute('aria-expanded', 'false');
    btn.appendChild(createIconPlaceholder('paint-bucket', 'lucide-sm'));
    btn.appendChild(createIconPlaceholder('chevron-down', 'lucide-xs'));

    const popover = document.createElement('div');
    popover.className = 'table-tb-popover context-menu-color-popover is-standard-palette';
    popover.setAttribute('role', 'menu');

    renderColorPickerContent(popover, {
      swatches: STANDARD_COLORS,
      noneLabel: 'No Fill',
      onPick: (hex) => tableTools.setCellShading(hex),
      onClose: closePopovers,
    });

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (btn.disabled) return;
      const willOpen = !popover.classList.contains('is-open');
      closePopovers();
      popover.classList.toggle('is-open', willOpen);
      btn.setAttribute('aria-expanded', String(willOpen));
    });

    wrap.append(btn, popover);
    groupEl.appendChild(wrap);
  }

  function addBorderPenSubmenu() {
    const wrap = document.createElement('div');
    wrap.className = 'table-tb-wrap';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'fmt-btn table-tb-trigger';
    btn.title = 'Border Line Style, Weight & Colour';
    btn.setAttribute('aria-label', 'Border Line Style, Weight and Colour');
    btn.setAttribute('aria-haspopup', 'menu');
    btn.setAttribute('aria-expanded', 'false');
    btn.appendChild(createIconPlaceholder('sliders-horizontal', 'lucide-sm'));
    btn.appendChild(createIconPlaceholder('chevron-down', 'lucide-xs'));

    const popover = document.createElement('div');
    popover.className = 'table-tb-popover context-menu-color-popover is-standard-palette';
    popover.setAttribute('role', 'menu');

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (btn.disabled) return;
      const willOpen = !popover.classList.contains('is-open');
      closePopovers();
      if (willOpen) {
        renderBorderPenPanel(popover, { tableTools, onClose: closePopovers });
      }
      popover.classList.toggle('is-open', willOpen);
      btn.setAttribute('aria-expanded', String(willOpen));
    });

    wrap.append(btn, popover);
    groupEl.appendChild(wrap);
  }

  function build() {
    addSubmenu({
      icon: 'plus',
      title: 'Insert Rows & Columns',
      items: [
        { icon: 'between-horizontal-start', label: 'Insert Row Above', action: () => tableTools.addRowAbove() },
        { icon: 'between-horizontal-end', label: 'Insert Row Below', action: () => tableTools.addRowBelow() },
        { icon: 'between-vertical-start', label: 'Insert Column Left', action: () => tableTools.addColumnLeft() },
        { icon: 'between-vertical-end', label: 'Insert Column Right', action: () => tableTools.addColumnRight() },
      ],
    });

    addSubmenu({
      icon: 'trash-2',
      title: 'Delete',
      danger: true,
      items: [
        { icon: 'rows-3', label: 'Delete Row', action: () => tableTools.deleteRow() },
        { icon: 'columns-3', label: 'Delete Column', action: () => tableTools.deleteColumn() },
        { divider: true },
        { icon: 'trash-2', label: 'Delete Table', action: () => tableTools.deleteTable() },
      ],
    });

    addSubmenu({
      icon: 'table-cells-merge',
      title: 'Layout & Size',
      items: [
        { key: 'merge', icon: 'table-cells-merge', label: 'Merge Cells', action: () => tableTools.mergeSelectedCells() },
        { key: 'split', icon: 'table-cells-split', label: 'Split Cell', action: () => tableTools.splitActiveCell() },
        { divider: true },
        { icon: 'arrow-left-right', label: 'Distribute Columns Evenly', action: () => tableTools.distributeColumns() },
        { icon: 'arrow-up-down', label: 'Distribute Rows Evenly', action: () => tableTools.distributeRows() },
        { divider: true },
        { icon: 'shrink', label: 'AutoFit Contents', action: () => tableTools.autoFitContents() },
        { icon: 'expand', label: 'AutoFit Window', action: () => tableTools.autoFitWindow() },
      ],
    });

    addSubmenu({
      icon: 'fold-vertical',
      title: 'Cell Alignment & Text',
      items: [
        { icon: 'arrow-up-to-line', label: 'Align Top', action: () => tableTools.setCellVerticalAlign('top') },
        { icon: 'fold-vertical', label: 'Align Middle', action: () => tableTools.setCellVerticalAlign('middle') },
        { icon: 'arrow-down-to-line', label: 'Align Bottom', action: () => tableTools.setCellVerticalAlign('bottom') },
        { divider: true },
        { icon: 'rotate-cw', label: 'Cycle Text Direction', action: () => tableTools.cycleTextDirection() },
        { icon: 'captions', label: 'Insert Table Caption', action: () => tableTools.insertCaption() },
      ],
    });

    addSubmenu({
      icon: 'grid-2x2',
      title: 'Table Borders',
      items: [
        { icon: 'arrow-down-to-line', label: 'Bottom Border', action: () => tableTools.applyBorders('bottom') },
        { icon: 'arrow-up-to-line', label: 'Top Border', action: () => tableTools.applyBorders('top') },
        { icon: 'indent-decrease', label: 'Left Border', action: () => tableTools.applyBorders('left') },
        { icon: 'indent-increase', label: 'Right Border', action: () => tableTools.applyBorders('right') },
        { divider: true },
        { icon: 'square', label: 'No Border', action: () => tableTools.applyBorders('none') },
        { icon: 'grid-2x2', label: 'All Borders', action: () => tableTools.applyBorders('all') },
        { icon: 'box-select', label: 'Outside Borders', action: () => tableTools.applyBorders('outside') },
        { icon: 'plus', label: 'Inside Borders', action: () => tableTools.applyBorders('inside') },
        { icon: 'minus', label: 'Inside Horizontal', action: () => tableTools.applyBorders('inside-h') },
        { icon: 'columns-2', label: 'Inside Vertical', action: () => tableTools.applyBorders('inside-v') },
        { divider: true },
        { icon: 'table', label: 'View Gridlines', action: () => tableTools.toggleGridlines() },
      ],
    });

    addBorderPenSubmenu();
    addShadingSubmenu();
    initIcons(groupEl);
  }

  function refreshState() {
    if (mergeItemEl) {
      mergeItemEl.disabled = (tableTools.getSelectedCellCount?.() || 0) < 2;
    }
    if (splitItemEl) {
      splitItemEl.disabled = !Boolean(tableTools.canSplitActiveCell?.());
    }
  }

  function setActive(active) {
    const show = Boolean(active) && (!getMode || getMode() === 'docx');
    groupEl.classList.toggle('is-table-hidden', !show);
    if (show) {
      refreshState();
    } else {
      closePopovers();
    }
  }

  groupEl.addEventListener('mousedown', (e) => {
    if (e.target.tagName !== 'INPUT') {
      e.preventDefault();
    }
  });

  document.addEventListener('mousedown', (e) => {
    if (!groupEl.contains(e.target)) {
      closePopovers();
    }
  });

  build();

  return {
    setActive,
    refreshState,
    closePopovers,
  };
}
