import { createTableHandles } from './tableHandles.js';
import { buildTableElement } from '../../../shared/tableCore.js';
import {
  addColumnLeft as opAddColumnLeft,
  addRowAbove as opAddRowAbove,
  applyTableBorders as opApplyBorders,
  autoFitTableContents as opAutoFitContents,
  autoFitTableWindow as opAutoFitWindow,
  cycleCellTextDirection as opCycleTextDir,
  distributeColumns as opDistributeColumns,
  distributeRows as opDistributeRows,
  insertTableCaption as opInsertCaption,
  mergeCells as opMergeCells,
  normalizeColGroupWidths,
  setCellShading as opSetCellShading,
  setCellVerticalAlign as opSetCellVerticalAlign,
  splitCell as opSplitCell,
  toggleTableGridlines as opToggleGridlines,
} from './tableOperations.js';

export function createTableTools({ wordEl, onMutate, onActiveChange }) {
  let activeTable = null;
  let activeCell = null;
  let handles = null;
  const borderPen = {
    style: 'solid',
    width: '1px',
    color: 'var(--paper-border)',
  };

  function hideMiniToolbar() {
    activeTable = null;
    activeCell = null;
    handles?.hideHandles();
    onActiveChange?.(false);
  }

  function positionMiniToolbar(table) {
    if (table) {
      handles?.positionHandles(table);
      onActiveChange?.(true);
    }
  }

  function insertTable(rows = 3, cols = 3, { includeHeader = true } = {}) {
    const table = buildTableElement(rows, cols, { includeHeader });

    const spacer = document.createElement('p');
    spacer.innerHTML = '<br>';

    wordEl.focus();
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && wordEl.contains(sel.anchorNode)) {
      const range = sel.getRangeAt(0);
      range.deleteContents();
      const frag = document.createDocumentFragment();
      frag.appendChild(table);
      frag.appendChild(spacer);
      range.insertNode(frag);
    } else {
      wordEl.appendChild(table);
      wordEl.appendChild(spacer);
    }

    const firstCell = table.querySelector('th, td');
    if (firstCell && sel) {
      const newRange = document.createRange();
      newRange.selectNodeContents(firstCell);
      newRange.collapse(false);
      sel.removeAllRanges();
      sel.addRange(newRange);
      activeTable = table;
      activeCell = firstCell;
      positionMiniToolbar(table);
    }

    onMutate?.();
  }

  function addRowBelow() {
    if (!activeTable || !activeCell) return;
    const currentRow = activeCell.closest('tr');
    if (!currentRow) return;

    const colCount = currentRow.children.length || 1;
    const newRow = document.createElement('tr');
    for (let i = 0; i < colCount; i += 1) {
      const td = document.createElement('td');
      td.innerHTML = '<br>';
      newRow.appendChild(td);
    }

    if (currentRow.parentElement?.tagName.toUpperCase() === 'THEAD') {
      let tbody = activeTable.querySelector('tbody');
      if (!tbody) {
        tbody = document.createElement('tbody');
        activeTable.appendChild(tbody);
      }
      tbody.insertBefore(newRow, tbody.firstChild);
    } else {
      currentRow.after(newRow);
    }

    positionMiniToolbar(activeTable);
    onMutate?.();
  }

  function ensureColGroup(table) {
    const firstRow = table?.querySelector('tr');
    const colCount = firstRow?.children.length || 0;
    if (!colCount) return [];

    let colgroup = table.querySelector(':scope > colgroup');
    if (!colgroup) {
      colgroup = document.createElement('colgroup');
      table.insertBefore(colgroup, table.firstChild);
    }

    if (colgroup.children.length !== colCount) {
      const widths = Array.from(firstRow.children).map(
        (c) => c.getBoundingClientRect().width || 0
      );
      const total = widths.reduce((sum, w) => sum + w, 0);
      colgroup.innerHTML = '';
      for (let i = 0; i < colCount; i += 1) {
        const col = document.createElement('col');
        const pct = total > 0 ? (widths[i] / total) * 100 : 100 / colCount;
        col.style.width = `${pct.toFixed(2)}%`;
        colgroup.appendChild(col);
      }
    }

    return Array.from(colgroup.children);
  }

  function normalizeColGroupWidths(colgroup) {
    const cols = Array.from(colgroup?.children || []);
    if (cols.length === 0) return;
    const raw = cols.map((c) => parseFloat(c.style.width) || 0);
    const total = raw.reduce((sum, w) => sum + w, 0);
    cols.forEach((c, idx) => {
      const pct = total > 0 ? (raw[idx] / total) * 100 : 100 / cols.length;
      c.style.width = `${pct.toFixed(2)}%`;
    });
  }

  function addColumnRight() {
    if (!activeTable || !activeCell) return;
    const currentRow = activeCell.closest('tr');
    if (!currentRow) return;

    const colIndex = Array.from(currentRow.children).indexOf(activeCell);
    const existingColgroup = activeTable.querySelector(':scope > colgroup');
    if (existingColgroup) {
      const newCol = document.createElement('col');
      const nextCount = existingColgroup.children.length + 1;
      newCol.style.width = `${(100 / nextCount).toFixed(2)}%`;
      const refCol = existingColgroup.children[colIndex];
      if (refCol) refCol.after(newCol);
      else existingColgroup.appendChild(newCol);
      normalizeColGroupWidths(existingColgroup);
    }

    activeTable.querySelectorAll('tr').forEach((row) => {
      const isHeader = row.parentElement?.tagName.toUpperCase() === 'THEAD';
      const cell = document.createElement(isHeader ? 'th' : 'td');
      if (isHeader) {
        cell.textContent = `Header ${row.children.length + 1}`;
      } else {
        cell.innerHTML = '<br>';
      }
      const refCell = row.children[colIndex];
      if (refCell) {
        refCell.after(cell);
      } else {
        row.appendChild(cell);
      }
    });

    positionMiniToolbar(activeTable);
    onMutate?.();
  }

  function deleteRow() {
    if (!activeTable || !activeCell) return;
    const currentRow = activeCell.closest('tr');
    if (!currentRow) return;

    const allRows = activeTable.querySelectorAll('tr');
    if (allRows.length <= 1) {
      deleteTable();
      return;
    }

    currentRow.remove();
    hideMiniToolbar();
    onMutate?.();
  }

  function deleteColumn() {
    if (!activeTable || !activeCell) return;
    const currentRow = activeCell.closest('tr');
    if (!currentRow) return;

    const colIndex = Array.from(currentRow.children).indexOf(activeCell);
    if (currentRow.children.length <= 1) {
      deleteTable();
      return;
    }

    const existingColgroup = activeTable.querySelector(':scope > colgroup');
    if (existingColgroup && existingColgroup.children[colIndex]) {
      existingColgroup.children[colIndex].remove();
      normalizeColGroupWidths(existingColgroup);
    }

    activeTable.querySelectorAll('tr').forEach((row) => {
      const target = row.children[colIndex];
      if (target) target.remove();
    });

    hideMiniToolbar();
    onMutate?.();
  }

  function deleteTable() {
    if (!activeTable) return;
    activeTable.remove();
    hideMiniToolbar();
    onMutate?.();
  }

  function handleSelectionCheck() {
    const sel = window.getSelection();
    const anchor = sel?.anchorNode;
    if (!anchor || !wordEl.contains(anchor)) {
      hideMiniToolbar();
      return;
    }
    const el = anchor.nodeType === Node.ELEMENT_NODE ? anchor : anchor.parentElement;
    const cell = el?.closest('td, th');
    const table = cell?.closest('table');

    if (table && wordEl.contains(table)) {
      activeTable = table;
      activeCell = cell;
      positionMiniToolbar(table);
    } else {
      hideMiniToolbar();
    }
  }

  function getCellFromNode(node) {
    if (!node || !wordEl.contains(node)) return null;
    const el = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    return el?.closest('th, td') || null;
  }

  function resolveCellFromBoundary(node, offset) {
    const direct = getCellFromNode(node);
    if (direct) return direct;
    if (!node || !wordEl.contains(node) || node.nodeType !== Node.ELEMENT_NODE) return null;
    const tag = node.tagName?.toUpperCase();
    if (tag === 'TR') {
      const idx = Math.max(0, Math.min(offset, node.children.length - 1));
      const child = node.children[idx];
      return child?.closest?.('th, td') || node.querySelector('th, td');
    }
    if (tag === 'THEAD' || tag === 'TBODY' || tag === 'TFOOT' || tag === 'TABLE') {
      const idx = Math.max(0, Math.min(offset, node.children.length - 1));
      const child = node.children[idx];
      return child?.querySelector?.('th, td') || node.querySelector('th, td');
    }
    return null;
  }

  function handleCellBeforeInput(event) {
    if (event.isComposing) return;
    const isInsertText = event.inputType === 'insertText' && typeof event.data === 'string';
    const isDelete =
      event.inputType === 'deleteContentBackward' ||
      event.inputType === 'deleteContentForward';
    if (!isInsertText && !isDelete) return;

    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);

    if (range.collapsed) {
      if (getCellFromNode(range.startContainer)) return;
      const rescuedCell = resolveCellFromBoundary(range.startContainer, range.startOffset);
      if (!rescuedCell) return;
      const nextRange = document.createRange();
      nextRange.selectNodeContents(rescuedCell);
      nextRange.collapse(false);
      sel.removeAllRanges();
      sel.addRange(nextRange);
      if (isInsertText) {
        event.preventDefault();
        const textNode = document.createTextNode(event.data);
        nextRange.insertNode(textNode);
        const afterRange = document.createRange();
        afterRange.setStart(textNode, textNode.length);
        afterRange.collapse(true);
        sel.removeAllRanges();
        sel.addRange(afterRange);
        activeTable = rescuedCell.closest('table');
        activeCell = rescuedCell;
        onMutate?.();
      }
      return;
    }

    const startCell = resolveCellFromBoundary(range.startContainer, range.startOffset);
    const endCell = getCellFromNode(range.endContainer);
    let targetCell = startCell || endCell;
    if (!targetCell) return;

    if (startCell && endCell && startCell !== endCell) {
      let startHasContent = true;
      if (startCell.contains(range.startContainer)) {
        const tailRange = document.createRange();
        tailRange.selectNodeContents(startCell);
        tailRange.setStart(range.startContainer, range.startOffset);
        startHasContent = tailRange.toString().length > 0;
      }

      let endHasContent = true;
      if (endCell.contains(range.endContainer)) {
        const headRange = document.createRange();
        headRange.selectNodeContents(endCell);
        headRange.setEnd(range.endContainer, range.endOffset);
        endHasContent = headRange.toString().length > 0;
      }

      if (!startHasContent && endHasContent) {
        targetCell = endCell;
      } else if (startHasContent && !endHasContent) {
        targetCell = startCell;
      } else if (startHasContent && endHasContent) {
        return;
      }
    }

    if (!targetCell.contains(range.startContainer)) {
      range.setStart(targetCell, 0);
    }
    if (!targetCell.contains(range.endContainer)) {
      range.setEnd(targetCell, targetCell.childNodes.length);
    }
    sel.removeAllRanges();
    sel.addRange(range);

    event.preventDefault();
    range.deleteContents();

    if (isInsertText) {
      const textNode = document.createTextNode(event.data);
      range.insertNode(textNode);
      const nextRange = document.createRange();
      nextRange.setStart(textNode, textNode.length);
      nextRange.collapse(true);
      sel.removeAllRanges();
      sel.addRange(nextRange);
    } else {
      if (targetCell.textContent === '' && !targetCell.querySelector('br')) {
        targetCell.appendChild(document.createElement('br'));
      }
      const nextRange = document.createRange();
      nextRange.setStart(targetCell, 0);
      nextRange.collapse(true);
      sel.removeAllRanges();
      sel.addRange(nextRange);
    }

    activeTable = targetCell.closest('table');
    activeCell = targetCell;
    onMutate?.();
  }

  let resizeState = null;

  function getContentBoxWidthPx() {
    const cs = getComputedStyle(wordEl);
    const zoom = parseFloat(getComputedStyle(wordEl.parentElement).zoom) || 1;
    const wordRect = wordEl.getBoundingClientRect();
    const padLeft = (parseFloat(cs.paddingLeft) || 0) * zoom;
    const padRight = (parseFloat(cs.paddingRight) || 0) * zoom;
    return Math.max(100, wordRect.width - padLeft - padRight);
  }

  function getBorderHit(event) {
    const cell = getCellFromNode(event.target);
    if (!cell) return null;
    const row = cell.closest('tr');
    const table = cell.closest('table');
    if (!row || !table) return null;

    const colIndex = Array.from(row.children).indexOf(cell);
    const colCount = row.children.length;
    const rect = cell.getBoundingClientRect();
    const edgePx = 5;

    if (colIndex === 0 && Math.abs(event.clientX - rect.left) <= edgePx) {
      return { kind: 'outer-left', table, colCount };
    }
    if (colIndex === colCount - 1 && Math.abs(event.clientX - rect.right) <= edgePx) {
      return { kind: 'outer-right', table, colCount };
    }
    if (colIndex < colCount - 1 && Math.abs(event.clientX - rect.right) <= edgePx) {
      return { kind: 'internal', table, leftColIndex: colIndex };
    }
    if (colIndex > 0 && Math.abs(event.clientX - rect.left) <= edgePx) {
      return { kind: 'internal', table, leftColIndex: colIndex - 1 };
    }
    if (Math.abs(event.clientY - rect.bottom) <= edgePx) {
      return { kind: 'row-bottom', table, row };
    }
    return null;
  }

  wordEl.addEventListener('mousemove', (event) => {
    if (resizeState) return;
    const hit = getBorderHit(event);
    wordEl.classList.toggle('is-table-col-resize-hover', Boolean(hit && hit.kind !== 'row-bottom'));
    wordEl.classList.toggle('is-table-row-resize-hover', Boolean(hit && hit.kind === 'row-bottom'));
  });

  wordEl.addEventListener('mousedown', (event) => {
    if (event.button !== 0) return;
    const hit = getBorderHit(event);
    if (!hit) return;

    if (hit.kind === 'row-bottom') {
      event.preventDefault();
      const zoom = parseFloat(getComputedStyle(wordEl.parentElement).zoom) || 1;
      const startHeight = hit.row.getBoundingClientRect().height / zoom;
      resizeState = {
        kind: 'row-bottom',
        table: hit.table,
        row: hit.row,
        startY: event.clientY,
        startHeight,
        zoom,
        moved: false,
      };
      document.body.classList.add('is-resizing-table-row');
      return;
    }

    const tableWidth = hit.table.getBoundingClientRect().width;
    if (!tableWidth) return;

    if (hit.kind === 'internal') {
      const cols = ensureColGroup(hit.table);
      const leftCol = cols[hit.leftColIndex];
      const rightCol = cols[hit.leftColIndex + 1];
      if (!leftCol || !rightCol) return;

      event.preventDefault();
      const startLeftPct = parseFloat(leftCol.style.width) || 100 / cols.length;
      const startRightPct = parseFloat(rightCol.style.width) || 100 / cols.length;
      const minPct = Math.max(4, (40 / tableWidth) * 100);

      resizeState = {
        kind: 'internal',
        table: hit.table,
        leftCol,
        rightCol,
        startX: event.clientX,
        tableWidth,
        startLeftPct,
        startRightPct,
        minPct,
        moved: false,
      };
      document.body.classList.add('is-resizing-table-col');
      return;
    }

    ensureColGroup(hit.table);
    event.preventDefault();
    const containerWidth = getContentBoxWidthPx();
    const zoom = parseFloat(getComputedStyle(wordEl.parentElement).zoom) || 1;
    const startMarginLeft = (parseFloat(getComputedStyle(hit.table).marginLeft) || 0) * zoom;
    const minTableWidth = Math.min(containerWidth, Math.max(80, hit.colCount * 40));

    resizeState = {
      kind: hit.kind,
      table: hit.table,
      startX: event.clientX,
      startTableWidth: tableWidth,
      startMarginLeft,
      containerWidth,
      minTableWidth,
      moved: false,
    };
    document.body.classList.add('is-resizing-table-col');
  });

  document.addEventListener('mousemove', (event) => {
    if (!resizeState) return;
    const dx = event.clientX - resizeState.startX;

    if (resizeState.kind === 'internal') {
      const deltaPct = (dx / resizeState.tableWidth) * 100;
      const combined = resizeState.startLeftPct + resizeState.startRightPct;
      const nextLeft = Math.max(
        resizeState.minPct,
        Math.min(combined - resizeState.minPct, resizeState.startLeftPct + deltaPct)
      );
      const nextRight = combined - nextLeft;

      resizeState.leftCol.style.width = `${nextLeft.toFixed(2)}%`;
      resizeState.rightCol.style.width = `${nextRight.toFixed(2)}%`;
    } else if (resizeState.kind === 'outer-left') {
      const maxShift = resizeState.startTableWidth - resizeState.minTableWidth;
      const clampedDx = Math.max(-resizeState.startMarginLeft, Math.min(maxShift, dx));
      const nextWidth = resizeState.startTableWidth - clampedDx;
      const nextMargin = resizeState.startMarginLeft + clampedDx;
      const widthPct = (nextWidth / resizeState.containerWidth) * 100;
      const marginPct = (nextMargin / resizeState.containerWidth) * 100;

      resizeState.table.style.width = `${widthPct.toFixed(2)}%`;
      resizeState.table.style.marginLeft = marginPct > 0.05 ? `${marginPct.toFixed(2)}%` : '';
    } else if (resizeState.kind === 'row-bottom') {
      const dy = (event.clientY - resizeState.startY) / resizeState.zoom;
      const nextHeight = Math.max(24, resizeState.startHeight + dy);
      resizeState.row.style.height = `${Math.round(nextHeight)}px`;
    } else if (resizeState.kind === 'outer-right') {
      const minDx = -(resizeState.startTableWidth - resizeState.minTableWidth);
      const maxDx =
        resizeState.containerWidth - resizeState.startMarginLeft - resizeState.startTableWidth;
      const clampedDx = Math.max(minDx, Math.min(maxDx, dx));
      const nextWidth = resizeState.startTableWidth + clampedDx;
      const widthPct = (nextWidth / resizeState.containerWidth) * 100;

      resizeState.table.style.width = `${widthPct.toFixed(2)}%`;
    }

    resizeState.moved = true;
    if (activeTable === resizeState.table) {
      positionMiniToolbar(resizeState.table);
    }
  });

  document.addEventListener('mouseup', () => {
    if (!resizeState) return;
    const didMove = resizeState.moved;
    resizeState = null;
    document.body.classList.remove('is-resizing-table-col', 'is-resizing-table-row');
    wordEl.classList.remove('is-table-col-resize-hover', 'is-table-row-resize-hover');
    if (didMove) {
      onMutate?.();
    }
  });

  function setActiveFromNode(node) {
    const cell = getCellFromNode(node);
    const el = node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement;
    const table =
      cell?.closest('table') ||
      (el && wordEl.contains(el) ? el.closest('table') : null) ||
      handles?.getCurrentTable?.();
    if (table && wordEl.contains(table)) {
      activeTable = table;
      activeCell = cell || table.querySelector('th, td');
      handles?.positionHandles(table);
      return true;
    }
    return false;
  }

  handles = createTableHandles({
    wordEl,
    ensureColGroup,
    getContentBoxWidthPx,
    onMutate,
    onSelectionChange: (table) => {
      if (table) {
        activeTable = table;
        onActiveChange?.(true);
      } else {
        onActiveChange?.(Boolean(activeTable));
      }
    },
  });

  function focusCell(cell) {
    if (!cell) return;
    const sel = window.getSelection();
    if (!sel) return;
    const range = document.createRange();
    range.selectNodeContents(cell);
    if (cell.textContent.trim() === '') {
      range.collapse(true);
    }
    sel.removeAllRanges();
    sel.addRange(range);
    activeTable = cell.closest('table');
    activeCell = cell;
    handles?.positionHandles(activeTable);
  }

  function handleTableKeyDown(event) {
    if ((event.key === 'Backspace' || event.key === 'Delete') && handles?.hasMultiCellSelection()) {
      const cells = handles.getSelectedCells(activeTable, null);
      if (cells.length > 0) {
        event.preventDefault();
        cells.forEach((c) => {
          c.innerHTML = '<br>';
        });
        onMutate?.();
        return;
      }
    }

    if (event.key !== 'Tab') return;
    const sel = window.getSelection();
    const cell = getCellFromNode(sel?.anchorNode);
    const table = cell?.closest('table');
    if (!cell || !table) return;

    event.preventDefault();
    handles?.clearCellSelection();
    const cells = Array.from(table.querySelectorAll('th, td'));
    const idx = cells.indexOf(cell);
    if (idx < 0) return;

    if (event.shiftKey) {
      if (idx > 0) focusCell(cells[idx - 1]);
      return;
    }

    if (idx < cells.length - 1) {
      focusCell(cells[idx + 1]);
      return;
    }

    activeTable = table;
    activeCell = cell;
    addRowBelow();
    const updatedCells = Array.from(table.querySelectorAll('th, td'));
    const firstNewCell = updatedCells[cells.length];
    if (firstNewCell) focusCell(firstNewCell);
  }

  function addRowAbove() {
    if (!activeTable || !activeCell) return;
    const row = opAddRowAbove(activeTable, activeCell, onMutate);
    const first = row?.querySelector('th, td');
    if (first) focusCell(first);
  }

  function addColumnLeft() {
    if (!activeTable || !activeCell) return;
    opAddColumnLeft(activeTable, activeCell, onMutate);
    handles?.positionHandles(activeTable);
  }

  function mergeSelectedCells() {
    if (!activeTable) return;
    const cells = handles?.getSelectedCells(activeTable, activeCell) || [];
    const merged = opMergeCells(activeTable, cells, onMutate);
    if (merged) {
      handles?.clearCellSelection();
      focusCell(merged);
    }
  }

  function splitActiveCell() {
    if (!activeTable || !activeCell) return;
    if (opSplitCell(activeTable, activeCell, onMutate)) {
      handles?.clearCellSelection();
      focusCell(activeCell);
    }
  }

  function distributeColumns() {
    if (!activeTable) return;
    opDistributeColumns(activeTable, onMutate);
    handles?.positionHandles(activeTable);
  }

  function setCellShading(color) {
    const table = activeTable || handles?.getCurrentTable?.();
    if (!table) return;
    const cells = handles?.getSelectedCells(table, activeCell) || [];
    opSetCellShading(cells, color, onMutate);
    handles?.clearCellSelection();
  }

  function setCellVerticalAlign(align) {
    const table = activeTable || handles?.getCurrentTable?.();
    if (!table) return;
    const cells = handles?.getSelectedCells(table, activeCell) || [];
    opSetCellVerticalAlign(cells, align, onMutate);
  }

  function applyBorders(preset) {
    const table = activeTable || handles?.getCurrentTable?.();
    if (!table) return;
    const cells = handles?.getSelectedCells(table, activeCell) || [];
    opApplyBorders(table, cells, preset, onMutate, borderPen);
    handles?.clearCellSelection();
  }

  function restyleVisibleBorders() {
    const table = activeTable || handles?.getCurrentTable?.();
    if (!table) return;
    const cells = handles?.getSelectedCells(table, activeCell) || [];
    opApplyBorders(table, cells, 'restyle-visible', onMutate, borderPen);
  }

  function setBorderStyle(style) {
    if (!style) return;
    borderPen.style = style;
    restyleVisibleBorders();
  }

  function setBorderWidth(width) {
    if (!width) return;
    borderPen.width = width;
    restyleVisibleBorders();
  }

  function setBorderColor(color) {
    borderPen.color = color || 'var(--paper-border)';
    restyleVisibleBorders();
  }

  function toggleGridlines() {
    const table = activeTable || handles?.getCurrentTable?.();
    if (!table) return;
    opToggleGridlines(table, onMutate);
  }

  function distributeRows() {
    if (!activeTable) return;
    opDistributeRows(activeTable, onMutate);
    handles?.positionHandles(activeTable);
  }

  function autoFitContents() {
    if (!activeTable) return;
    opAutoFitContents(activeTable, onMutate);
    handles?.positionHandles(activeTable);
  }

  function autoFitWindow() {
    if (!activeTable) return;
    opAutoFitWindow(activeTable, onMutate);
    handles?.positionHandles(activeTable);
  }

  function cycleTextDirection() {
    if (!activeTable) return;
    const cells = handles?.getSelectedCells(activeTable, activeCell) || [];
    opCycleTextDir(cells, onMutate);
  }

  function insertCaption() {
    if (!activeTable) return;
    opInsertCaption(activeTable, wordEl, onMutate);
  }

  function getSelectedCellCount() {
    if (!activeTable) return 0;
    return (handles?.getSelectedCells(activeTable, activeCell) || []).length;
  }

  function canSplitActiveCell() {
    if (!activeCell) return false;
    return (activeCell.colSpan || 1) > 1 || (activeCell.rowSpan || 1) > 1;
  }

  function applyToSelectedCells(applyFn) {
    if (!handles?.hasMultiCellSelection()) return false;
    const cells = handles.getSelectedCells(activeTable, null);
    if (cells.length === 0) return false;
    const sel = window.getSelection();
    if (!sel) return false;

    wordEl.focus({ preventScroll: true });
    cells.forEach((cell) => {
      const range = document.createRange();
      range.selectNodeContents(cell);
      sel.removeAllRanges();
      sel.addRange(range);
      applyFn(cell);
    });
    return true;
  }

  wordEl.addEventListener('keydown', handleTableKeyDown);
  wordEl.addEventListener('beforeinput', handleCellBeforeInput);
  wordEl.addEventListener('click', handleSelectionCheck);
  wordEl.addEventListener('keyup', handleSelectionCheck);

  return {
    insertTable,
    hideMiniToolbar,
    setActiveFromNode,
    addRowAbove,
    addRowBelow,
    addColumnLeft,
    addColumnRight,
    deleteRow,
    deleteColumn,
    deleteTable,
    mergeSelectedCells,
    splitActiveCell,
    distributeColumns,
    distributeRows,
    autoFitContents,
    autoFitWindow,
    cycleTextDirection,
    insertCaption,
    setCellShading,
    setCellVerticalAlign,
    applyBorders,
    getBorderPen: () => ({ ...borderPen }),
    setBorderStyle,
    setBorderWidth,
    setBorderColor,
    toggleGridlines,
    getSelectedCellCount,
    canSplitActiveCell,
    applyToSelectedCells,
    hasMultiCellSelection: () => Boolean(handles?.hasMultiCellSelection()),
  };
}
