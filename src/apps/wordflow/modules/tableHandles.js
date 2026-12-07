/**
 * Word-style table corner handles (top-left select handle, bottom-right resize grip)
 * and rectangular multi-cell drag selection.
 */

import { getTableGrid } from './tableOperations.js';

export function createTableHandles({
  wordEl,
  ensureColGroup,
  getContentBoxWidthPx,
  onMutate,
  onSelectionChange,
}) {
  const workspaceEl = document.getElementById('wf-workspace');
  let currentTable = null;
  let selectedCells = [];
  let dragSelectAnchor = null;
  let cornerResizeState = null;

  const selectHandle = document.createElement('button');
  selectHandle.type = 'button';
  selectHandle.className = 'table-corner-handle table-select-handle';
  selectHandle.title = 'Select entire table';
  selectHandle.setAttribute('aria-label', 'Select entire table');
  selectHandle.textContent = '✥';

  const resizeHandle = document.createElement('div');
  resizeHandle.className = 'table-corner-handle table-resize-handle';
  resizeHandle.title = 'Drag to resize table';
  resizeHandle.setAttribute('aria-label', 'Resize table');

  const colSelectHandle = document.createElement('button');
  colSelectHandle.type = 'button';
  colSelectHandle.className = 'table-axis-select-handle table-col-select-handle';
  colSelectHandle.title = 'Select column';
  colSelectHandle.setAttribute('aria-label', 'Select column');
  colSelectHandle.textContent = '↓';

  const rowSelectHandle = document.createElement('button');
  rowSelectHandle.type = 'button';
  rowSelectHandle.className = 'table-axis-select-handle table-row-select-handle';
  rowSelectHandle.title = 'Select row';
  rowSelectHandle.setAttribute('aria-label', 'Select row');
  rowSelectHandle.textContent = '→';

  let hoveredColTarget = null;
  let hoveredRowTarget = null;
  let tableDragState = null;
  let suppressNextSelectClick = false;

  const docContainerEl = wordEl.parentElement;
  const guideXEl = document.createElement('div');
  guideXEl.className = 'shape-align-guide-x';
  guideXEl.style.display = 'none';
  const guideYEl = document.createElement('div');
  guideYEl.className = 'shape-align-guide-y';
  guideYEl.style.display = 'none';
  if (docContainerEl) {
    docContainerEl.appendChild(guideXEl);
    docContainerEl.appendChild(guideYEl);
  }

  function hideAlignGuides() {
    guideXEl.style.display = 'none';
    guideYEl.style.display = 'none';
  }

  function snapTablePosition(rawX, rawY, tableWidth, tableHeight, wordWidth) {
    const cs = getComputedStyle(wordEl);
    const padLeft = parseFloat(cs.paddingLeft) || 96;
    const padRight = parseFloat(cs.paddingRight) || 96;
    const padTop = parseFloat(cs.paddingTop) || 96;
    const padBottom = parseFloat(cs.paddingBottom) || 96;
    const rootCs = getComputedStyle(document.documentElement);
    const pageHeight = parseFloat(rootCs.getPropertyValue('--page-height')) || 1123;
    const pageGap = parseFloat(rootCs.getPropertyValue('--page-gap')) || 24;
    const stride = pageHeight + pageGap;

    const pageIndex = Math.max(0, Math.floor((rawY + tableHeight / 2) / stride));
    const pageTop = pageIndex * stride;
    const threshold = 6;

    const xTargets = [
      padLeft,
      wordWidth / 2,
      wordWidth - padRight,
    ];
    const xAnchors = [
      { offset: 0, val: rawX },
      { offset: tableWidth / 2, val: rawX + tableWidth / 2 },
      { offset: tableWidth, val: rawX + tableWidth },
    ];
    let bestX = rawX;
    let bestXDist = threshold + 1;
    let guideXPos = null;
    for (const target of xTargets) {
      for (const anchor of xAnchors) {
        const dist = Math.abs(anchor.val - target);
        if (dist < bestXDist) {
          bestXDist = dist;
          bestX = target - anchor.offset;
          guideXPos = target;
        }
      }
    }

    const yTargets = [
      pageTop + 12,
      pageTop + padTop,
      pageTop + pageHeight / 2,
      pageTop + pageHeight - padBottom,
      pageTop + pageHeight - 14,
    ];
    const yAnchors = [
      { offset: 0, val: rawY },
      { offset: tableHeight / 2, val: rawY + tableHeight / 2 },
      { offset: tableHeight, val: rawY + tableHeight },
    ];
    let bestY = rawY;
    let bestYDist = threshold + 1;
    let guideYPos = null;
    for (const target of yTargets) {
      for (const anchor of yAnchors) {
        const dist = Math.abs(anchor.val - target);
        if (dist < bestYDist) {
          bestYDist = dist;
          bestY = target - anchor.offset;
          guideYPos = target;
        }
      }
    }

    return {
      x: bestX,
      y: bestY,
      guideXPos,
      guideYPos,
      pageTop,
      pageHeight,
    };
  }

  if (workspaceEl) {
    workspaceEl.appendChild(selectHandle);
    workspaceEl.appendChild(resizeHandle);
    workspaceEl.appendChild(colSelectHandle);
    workspaceEl.appendChild(rowSelectHandle);
  }

  function hideAxisHandles() {
    hoveredColTarget = null;
    hoveredRowTarget = null;
    colSelectHandle.classList.remove('is-visible');
    rowSelectHandle.classList.remove('is-visible');
  }

  function hideHandles() {
    currentTable = null;
    selectHandle.classList.remove('is-visible');
    resizeHandle.classList.remove('is-visible');
    hideAxisHandles();
  }

  function positionHandles(table) {
    if (!workspaceEl || !table || !wordEl.contains(table)) {
      hideHandles();
      return;
    }
    currentTable = table;
    const tRect = table.getBoundingClientRect();
    const wRect = workspaceEl.getBoundingClientRect();

    const left = tRect.left - wRect.left + workspaceEl.scrollLeft;
    const top = tRect.top - wRect.top + workspaceEl.scrollTop;
    const right = tRect.right - wRect.left + workspaceEl.scrollLeft;
    const bottom = tRect.bottom - wRect.top + workspaceEl.scrollTop;

    selectHandle.style.left = `${Math.max(2, left - 18)}px`;
    selectHandle.style.top = `${Math.max(2, top - 18)}px`;
    selectHandle.classList.add('is-visible');

    resizeHandle.style.left = `${right - 5}px`;
    resizeHandle.style.top = `${bottom - 5}px`;
    resizeHandle.classList.add('is-visible');
  }

  function clearCellSelection() {
    wordEl.querySelectorAll('.is-table-cell-selected').forEach((cell) => {
      cell.classList.remove('is-table-cell-selected');
    });
    selectedCells = [];
  }

  function selectCellRect(table, cellA, cellB) {
    clearCellSelection();
    if (!table || !cellA || !cellB) return;
    const { grid, positions } = getTableGrid(table);
    const posA = positions.get(cellA);
    const posB = positions.get(cellB);
    if (!posA || !posB) return;

    const minR = Math.min(posA.row, posB.row);
    const maxR = Math.max(posA.row + posA.rowSpan - 1, posB.row + posB.rowSpan - 1);
    const minC = Math.min(posA.col, posB.col);
    const maxC = Math.max(posA.col + posA.colSpan - 1, posB.col + posB.colSpan - 1);

    const seen = new Set();
    for (let r = minR; r <= maxR; r += 1) {
      for (let c = minC; c <= maxC; c += 1) {
        const cell = grid[r]?.[c];
        if (cell && !seen.has(cell)) {
          seen.add(cell);
          cell.classList.add('is-table-cell-selected');
        }
      }
    }
    selectedCells = Array.from(seen);
    onSelectionChange?.(table);
  }

  function selectWholeTable(table) {
    if (!table) return;
    clearCellSelection();
    const cells = Array.from(table.querySelectorAll('th, td'));
    cells.forEach((c) => c.classList.add('is-table-cell-selected'));
    selectedCells = cells;

    const sel = window.getSelection();
    if (sel && cells.length > 0) {
      const range = document.createRange();
      range.selectNodeContents(table);
      sel.removeAllRanges();
      sel.addRange(range);
    }
    positionHandles(table);
    onSelectionChange?.(table);
  }

  function selectColumn(table, colIndex) {
    if (!table) return;
    clearCellSelection();
    const { grid } = getTableGrid(table);
    const seen = new Set();
    grid.forEach((row) => {
      const cell = row?.[colIndex];
      if (cell && !seen.has(cell)) {
        seen.add(cell);
        cell.classList.add('is-table-cell-selected');
      }
    });
    selectedCells = Array.from(seen);
    positionHandles(table);
    onSelectionChange?.(table);
  }

  function selectRow(table, rowIndex) {
    if (!table) return;
    clearCellSelection();
    const { grid } = getTableGrid(table);
    const seen = new Set();
    (grid[rowIndex] || []).forEach((cell) => {
      if (cell && !seen.has(cell)) {
        seen.add(cell);
        cell.classList.add('is-table-cell-selected');
      }
    });
    selectedCells = Array.from(seen);
    positionHandles(table);
    onSelectionChange?.(table);
  }

  function getSelectedCells(table, fallbackCell = null) {
    if (selectedCells.length > 0 && (!table || selectedCells.every((c) => table.contains(c)))) {
      return selectedCells;
    }
    return fallbackCell ? [fallbackCell] : [];
  }

  function hasMultiCellSelection(table) {
    return selectedCells.length > 0 && (!table || selectedCells.every((c) => table.contains(c)));
  }

  colSelectHandle.addEventListener('mousedown', (e) => {
    e.preventDefault();
    e.stopPropagation();
  });

  colSelectHandle.addEventListener('click', (e) => {
    e.stopPropagation();
    if (hoveredColTarget) {
      wordEl.focus({ preventScroll: true });
      selectColumn(hoveredColTarget.table, hoveredColTarget.colIndex);
    }
  });

  rowSelectHandle.addEventListener('mousedown', (e) => {
    e.preventDefault();
    e.stopPropagation();
  });

  rowSelectHandle.addEventListener('click', (e) => {
    e.stopPropagation();
    if (hoveredRowTarget) {
      wordEl.focus({ preventScroll: true });
      selectRow(hoveredRowTarget.table, hoveredRowTarget.rowIndex);
    }
  });

  selectHandle.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || !currentTable) return;
    e.preventDefault();
    e.stopPropagation();
    const zoom = parseFloat(getComputedStyle(wordEl.parentElement).zoom) || 1;
    const wordRect = wordEl.getBoundingClientRect();
    const tRect = currentTable.getBoundingClientRect();
    tableDragState = {
      table: currentTable,
      startX: e.clientX,
      startY: e.clientY,
      startLeft: (tRect.left - wordRect.left) / zoom,
      startTop: (tRect.top - wordRect.top) / zoom,
      tableWidth: tRect.width / zoom,
      tableHeight: tRect.height / zoom,
      wordWidth: wordRect.width / zoom,
      zoom,
      dragging: false,
    };
  });

  selectHandle.addEventListener('click', (e) => {
    e.stopPropagation();
    if (suppressNextSelectClick) {
      suppressNextSelectClick = false;
      return;
    }
    if (currentTable) {
      wordEl.focus({ preventScroll: true });
      selectWholeTable(currentTable);
    }
  });

  resizeHandle.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || !currentTable) return;
    e.preventDefault();
    e.stopPropagation();

    ensureColGroup?.(currentTable);
    const tRect = currentTable.getBoundingClientRect();
    const containerWidth = getContentBoxWidthPx();
    const zoom = parseFloat(getComputedStyle(wordEl.parentElement).zoom) || 1;
    const startMarginLeft = (parseFloat(getComputedStyle(currentTable).marginLeft) || 0) * zoom;
    const rows = Array.from(currentTable.querySelectorAll('tr'));
    const startRowHeights = rows.map((tr) => tr.getBoundingClientRect().height / zoom);
    const totalStartHeight = startRowHeights.reduce((s, h) => s + h, 0) || 1;

    cornerResizeState = {
      table: currentTable,
      startX: e.clientX,
      startY: e.clientY,
      startWidth: tRect.width,
      startMarginLeft,
      containerWidth,
      rows,
      startRowHeights,
      totalStartHeight,
      zoom,
      moved: false,
    };
    document.body.classList.add('is-resizing-table-corner');
  });

  document.addEventListener('mousemove', (e) => {
    if (tableDragState) {
      const dx = e.clientX - tableDragState.startX;
      const dy = e.clientY - tableDragState.startY;
      if (!tableDragState.dragging && Math.hypot(dx, dy) > 4) {
        tableDragState.dragging = true;
        document.body.classList.add('is-dragging-table');
        const t = tableDragState.table;
        if (t.dataset.tableFloating !== 'true') {
          t.dataset.tableFloating = 'true';
          t.style.position = 'absolute';
          t.style.margin = '0';
          t.style.width = `${Math.round(tableDragState.tableWidth)}px`;
        }
      }
      if (!tableDragState.dragging) return;

      const maxX = Math.max(8, tableDragState.wordWidth - tableDragState.tableWidth - 8);
      const rawX = Math.max(8, Math.min(maxX, tableDragState.startLeft + dx / tableDragState.zoom));
      const rawY = Math.max(8, tableDragState.startTop + dy / tableDragState.zoom);

      if (e.altKey) {
        hideAlignGuides();
        tableDragState.table.style.left = `${Math.round(rawX)}px`;
        tableDragState.table.style.top = `${Math.round(rawY)}px`;
      } else {
        const snapped = snapTablePosition(
          rawX,
          rawY,
          tableDragState.tableWidth,
          tableDragState.tableHeight,
          tableDragState.wordWidth
        );
        const clampedX = Math.max(8, Math.min(maxX, snapped.x));
        const clampedY = Math.max(8, snapped.y);
        tableDragState.table.style.left = `${Math.round(clampedX)}px`;
        tableDragState.table.style.top = `${Math.round(clampedY)}px`;

        if (snapped.guideXPos !== null) {
          guideXEl.style.left = `${snapped.guideXPos}px`;
          guideXEl.style.top = `${snapped.pageTop}px`;
          guideXEl.style.height = `${snapped.pageHeight}px`;
          guideXEl.style.display = 'block';
        } else {
          guideXEl.style.display = 'none';
        }

        if (snapped.guideYPos !== null) {
          guideYEl.style.left = '0px';
          guideYEl.style.top = `${snapped.guideYPos}px`;
          guideYEl.style.width = `${tableDragState.wordWidth}px`;
          guideYEl.style.display = 'block';
        } else {
          guideYEl.style.display = 'none';
        }
      }
      positionHandles(tableDragState.table);
      return;
    }

    if (cornerResizeState) {
      const dx = e.clientX - cornerResizeState.startX;
      const dy = (e.clientY - cornerResizeState.startY) / cornerResizeState.zoom;

      const maxW = cornerResizeState.containerWidth - cornerResizeState.startMarginLeft;
      const nextW = Math.max(80, Math.min(maxW, cornerResizeState.startWidth + dx));
      const widthPct = (nextW / cornerResizeState.containerWidth) * 100;
      cornerResizeState.table.style.width = `${widthPct.toFixed(2)}%`;

      const scaleY = Math.max(
        0.35,
        (cornerResizeState.totalStartHeight + dy) / cornerResizeState.totalStartHeight
      );
      cornerResizeState.rows.forEach((tr, i) => {
        const h = Math.max(24, Math.round(cornerResizeState.startRowHeights[i] * scaleY));
        tr.style.height = `${h}px`;
      });

      cornerResizeState.moved = true;
      positionHandles(cornerResizeState.table);
      return;
    }

    if (dragSelectAnchor) {
      const el = e.target?.nodeType === Node.ELEMENT_NODE ? e.target : e.target?.parentElement;
      const hoverCell = el?.closest?.('th, td');
      if (hoverCell && dragSelectAnchor.table.contains(hoverCell)) {
        if (hoverCell !== dragSelectAnchor.cell) {
          selectCellRect(dragSelectAnchor.table, dragSelectAnchor.cell, hoverCell);
        } else if (selectedCells.length > 0) {
          clearCellSelection();
        }
      }
    }
  });

  document.addEventListener('mouseup', () => {
    if (tableDragState) {
      const state = tableDragState;
      tableDragState = null;
      document.body.classList.remove('is-dragging-table');
      hideAlignGuides();

      if (state.dragging) {
        suppressNextSelectClick = true;
        positionHandles(state.table);
        onMutate?.();
      }
    }

    if (cornerResizeState) {
      const didMove = cornerResizeState.moved;
      cornerResizeState = null;
      document.body.classList.remove('is-resizing-table-corner');
      if (didMove) onMutate?.();
    }
    dragSelectAnchor = null;
  });

  wordEl.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    const el = e.target?.nodeType === Node.ELEMENT_NODE ? e.target : e.target?.parentElement;
    const cell = el?.closest?.('th, td');
    const table = cell?.closest?.('table');
    if (table && wordEl.contains(table)) {
      if (!e.shiftKey) {
        clearCellSelection();
      }
      dragSelectAnchor = { table, cell };
      positionHandles(table);
    } else {
      clearCellSelection();
      hideHandles();
    }
  });

  function updateAxisHover(e) {
    if (!workspaceEl || cornerResizeState || dragSelectAnchor) return;
    const wRect = workspaceEl.getBoundingClientRect();
    const tables = Array.from(wordEl.querySelectorAll('table'));
    let matchedCol = null;
    let matchedRow = null;

    for (const table of tables) {
      const tRect = table.getBoundingClientRect();
      if (
        e.clientX >= tRect.left &&
        e.clientX <= tRect.right &&
        e.clientY >= tRect.top - 18 &&
        e.clientY <= tRect.top + 8
      ) {
        const firstRow = table.querySelector('tr');
        const cells = Array.from(firstRow?.children || []);
        for (let c = 0; c < cells.length; c += 1) {
          const cRect = cells[c].getBoundingClientRect();
          if (e.clientX >= cRect.left + 4 && e.clientX <= cRect.right - 4) {
            matchedCol = { table, colIndex: c, rect: cRect };
            break;
          }
        }
      }

      if (
        e.clientX >= tRect.left - 22 &&
        e.clientX <= tRect.left + 8 &&
        e.clientY >= tRect.top &&
        e.clientY <= tRect.bottom
      ) {
        const rows = Array.from(table.querySelectorAll('tr'));
        for (let r = 0; r < rows.length; r += 1) {
          const rRect = rows[r].getBoundingClientRect();
          if (e.clientY >= rRect.top + 3 && e.clientY <= rRect.bottom - 3) {
            matchedRow = { table, rowIndex: r, rect: rRect };
            break;
          }
        }
      }
      if (matchedCol || matchedRow) break;
    }

    if (matchedCol) {
      hoveredColTarget = { table: matchedCol.table, colIndex: matchedCol.colIndex };
      colSelectHandle.style.left = `${matchedCol.rect.left - wRect.left + workspaceEl.scrollLeft + matchedCol.rect.width / 2 - 9}px`;
      colSelectHandle.style.top = `${Math.max(2, matchedCol.rect.top - wRect.top + workspaceEl.scrollTop - 16)}px`;
      colSelectHandle.classList.add('is-visible');
    } else {
      hoveredColTarget = null;
      colSelectHandle.classList.remove('is-visible');
    }

    if (matchedRow) {
      hoveredRowTarget = { table: matchedRow.table, rowIndex: matchedRow.rowIndex };
      rowSelectHandle.style.left = `${Math.max(2, matchedRow.rect.left - wRect.left + workspaceEl.scrollLeft - 18)}px`;
      rowSelectHandle.style.top = `${matchedRow.rect.top - wRect.top + workspaceEl.scrollTop + matchedRow.rect.height / 2 - 9}px`;
      rowSelectHandle.classList.add('is-visible');
    } else {
      hoveredRowTarget = null;
      rowSelectHandle.classList.remove('is-visible');
    }
  }

  workspaceEl?.addEventListener('mousemove', updateAxisHover);

  wordEl.addEventListener('mousemove', (e) => {
    if (cornerResizeState || dragSelectAnchor) return;
    const el = e.target?.nodeType === Node.ELEMENT_NODE ? e.target : e.target?.parentElement;
    const table = el?.closest?.('table');
    if (table && wordEl.contains(table)) {
      positionHandles(table);
    }
  });

  return {
    positionHandles,
    hideHandles,
    clearCellSelection,
    getSelectedCells,
    getCurrentTable: () => currentTable,
    hasMultiCellSelection,
    selectWholeTable,
    selectColumn,
    selectRow,
  };
}
