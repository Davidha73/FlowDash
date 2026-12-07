/**
 * Table structural and cell-level operations (insert, merge, split, distribute, shading, borders).
 */

export function getTableGrid(table) {
  const rows = Array.from(table?.querySelectorAll('tr') || []);
  const grid = [];
  const positions = new Map();

  rows.forEach((tr, rIdx) => {
    if (!grid[rIdx]) grid[rIdx] = [];
    let cIdx = 0;
    Array.from(tr.children).forEach((cell) => {
      while (grid[rIdx][cIdx]) cIdx += 1;
      const rSpan = Math.max(1, cell.rowSpan || 1);
      const cSpan = Math.max(1, cell.colSpan || 1);
      positions.set(cell, { row: rIdx, col: cIdx, rowSpan: rSpan, colSpan: cSpan });
      for (let r = 0; r < rSpan; r += 1) {
        if (!grid[rIdx + r]) grid[rIdx + r] = [];
        for (let c = 0; c < cSpan; c += 1) {
          grid[rIdx + r][cIdx + c] = cell;
        }
      }
      cIdx += cSpan;
    });
  });

  return { rows, grid, positions };
}

export function getTableColumnCount(table) {
  const { grid } = getTableGrid(table);
  return grid.reduce((max, row) => Math.max(max, row?.length || 0), 0);
}

export function normalizeColGroupWidths(colgroup) {
  const cols = Array.from(colgroup?.children || []);
  if (cols.length === 0) return;
  const raw = cols.map((c) => parseFloat(c.style.width) || 0);
  const total = raw.reduce((sum, w) => sum + w, 0);
  cols.forEach((c, idx) => {
    const pct = total > 0 ? (raw[idx] / total) * 100 : 100 / cols.length;
    c.style.width = `${pct.toFixed(2)}%`;
  });
}

export function addRowAbove(table, cell, onMutate) {
  if (!table || !cell) return null;
  const currentRow = cell.closest('tr');
  if (!currentRow) return null;

  const colCount = Math.max(1, getTableColumnCount(table));
  const inThead = currentRow.parentElement?.tagName.toUpperCase() === 'THEAD';
  const newRow = document.createElement('tr');
  for (let i = 0; i < colCount; i += 1) {
    const c = document.createElement(inThead ? 'th' : 'td');
    c.innerHTML = '<br>';
    newRow.appendChild(c);
  }
  currentRow.before(newRow);
  onMutate?.();
  return newRow;
}

export function addColumnLeft(table, cell, onMutate) {
  if (!table || !cell) return;
  const { positions } = getTableGrid(table);
  const pos = positions.get(cell);
  const colIndex = pos ? pos.col : Array.from(cell.closest('tr')?.children || []).indexOf(cell);
  if (colIndex < 0) return;

  const existingColgroup = table.querySelector(':scope > colgroup');
  if (existingColgroup) {
    const newCol = document.createElement('col');
    const nextCount = existingColgroup.children.length + 1;
    newCol.style.width = `${(100 / nextCount).toFixed(2)}%`;
    const refCol = existingColgroup.children[colIndex];
    if (refCol) refCol.before(newCol);
    else existingColgroup.appendChild(newCol);
    normalizeColGroupWidths(existingColgroup);
  }

  table.querySelectorAll('tr').forEach((row) => {
    const isHeader = row.parentElement?.tagName.toUpperCase() === 'THEAD';
    const newCell = document.createElement(isHeader ? 'th' : 'td');
    if (isHeader) {
      newCell.textContent = `Header`;
    } else {
      newCell.innerHTML = '<br>';
    }
    const refCell = row.children[colIndex];
    if (refCell) {
      refCell.before(newCell);
    } else {
      row.appendChild(newCell);
    }
  });

  onMutate?.();
}

export function mergeCells(table, cells, onMutate) {
  if (!table || !Array.isArray(cells) || cells.length < 2) return null;
  const { grid, positions } = getTableGrid(table);

  let minR = Infinity;
  let maxR = -1;
  let minC = Infinity;
  let maxC = -1;
  cells.forEach((cell) => {
    const pos = positions.get(cell);
    if (!pos) return;
    minR = Math.min(minR, pos.row);
    maxR = Math.max(maxR, pos.row + pos.rowSpan - 1);
    minC = Math.min(minC, pos.col);
    maxC = Math.max(maxC, pos.col + pos.colSpan - 1);
  });
  if (minR > maxR || minC > maxC) return null;

  const uniqueInBox = new Set();
  for (let r = minR; r <= maxR; r += 1) {
    for (let c = minC; c <= maxC; c += 1) {
      if (grid[r]?.[c]) uniqueInBox.add(grid[r][c]);
    }
  }
  const ordered = Array.from(uniqueInBox);
  if (ordered.length < 2) return null;

  const target = ordered[0];
  const parts = [];
  ordered.forEach((cell) => {
    const html = cell.innerHTML.replace(/^<br\s*\/?>$/i, '').trim();
    if (html) parts.push(html);
  });

  target.innerHTML = parts.length > 0 ? parts.join(' ') : '<br>';
  target.colSpan = maxC - minC + 1;
  target.rowSpan = maxR - minR + 1;

  for (let i = 1; i < ordered.length; i += 1) {
    ordered[i].remove();
  }

  onMutate?.();
  return target;
}

export function splitCell(table, cell, onMutate) {
  if (!table || !cell) return false;
  const cSpan = Math.max(1, cell.colSpan || 1);
  const rSpan = Math.max(1, cell.rowSpan || 1);
  if (cSpan === 1 && rSpan === 1) return false;

  const { rows, grid, positions } = getTableGrid(table);
  const pos = positions.get(cell);
  if (!pos) return false;

  const tag = cell.tagName.toLowerCase();
  cell.colSpan = 1;
  cell.rowSpan = 1;

  for (let r = 0; r < rSpan; r += 1) {
    const tr = rows[pos.row + r];
    if (!tr) continue;
    const startCol = r === 0 ? 1 : 0;
    for (let c = startCol; c < cSpan; c += 1) {
      const newCell = document.createElement(tag);
      newCell.innerHTML = '<br>';
      if (r === 0) {
        cell.after(newCell);
      } else {
        let insertBeforeEl = null;
        for (let scan = pos.col + c + 1; scan < (grid[pos.row + r]?.length || 0); scan += 1) {
          const candidate = grid[pos.row + r][scan];
          if (candidate && candidate.parentElement === tr) {
            insertBeforeEl = candidate;
            break;
          }
        }
        if (insertBeforeEl) tr.insertBefore(newCell, insertBeforeEl);
        else tr.appendChild(newCell);
      }
    }
  }

  onMutate?.();
  return true;
}

export function distributeColumns(table, onMutate) {
  if (!table) return;
  const colCount = Math.max(1, getTableColumnCount(table));
  let colgroup = table.querySelector(':scope > colgroup');
  if (!colgroup) {
    colgroup = document.createElement('colgroup');
    table.insertBefore(colgroup, table.firstChild);
  }
  colgroup.innerHTML = '';
  const pct = (100 / colCount).toFixed(2);
  for (let i = 0; i < colCount; i += 1) {
    const col = document.createElement('col');
    col.style.width = `${pct}%`;
    colgroup.appendChild(col);
  }
  onMutate?.();
}

export function setCellShading(cells, color, onMutate) {
  if (!Array.isArray(cells) || cells.length === 0) return;
  cells.forEach((cell) => {
    cell.style.backgroundColor = color || 'transparent';
  });
  onMutate?.();
}

export function setCellVerticalAlign(cells, align, onMutate) {
  if (!Array.isArray(cells) || cells.length === 0) return;
  cells.forEach((cell) => {
    cell.style.verticalAlign = align || '';
  });
  onMutate?.();
}

export function applyTableBorders(
  table,
  cells,
  preset,
  onMutate,
  { style = 'solid', width = '1px', color = 'var(--paper-border)' } = {}
) {
  if (!table) return;
  delete table.dataset.tableBorders;
  const { rows, grid, positions } = getTableGrid(table);
  const rowCount = rows.length;
  const colCount = grid.reduce((m, r) => Math.max(m, r?.length || 0), 0);
  if (!rowCount || !colCount) return;

  const singleCellEdge =
    cells?.length === 1 && ['top', 'bottom', 'left', 'right'].includes(preset);
  const useBox = (cells?.length || 0) >= 2 || singleCellEdge;

  let minR = 0;
  let maxR = rowCount - 1;
  let minC = 0;
  let maxC = colCount - 1;

  if (useBox && cells.length > 0) {
    minR = Infinity;
    maxR = -1;
    minC = Infinity;
    maxC = -1;
    cells.forEach((cell) => {
      const pos = positions.get(cell);
      if (!pos) return;
      minR = Math.min(minR, pos.row);
      maxR = Math.max(maxR, pos.row + pos.rowSpan - 1);
      minC = Math.min(minC, pos.col);
      maxC = Math.max(maxC, pos.col + pos.colSpan - 1);
    });
  }

  const SOLID = `${width} ${style} ${color || 'var(--paper-border)'}`;
  const NONE = '0px solid transparent';

  const isEdgeHidden = (cell, side) => {
    if (!cell) return true;
    const inline = cell.style[side] || '';
    if (inline) {
      return inline.includes('none') || inline.startsWith('0px') || inline.includes('transparent');
    }
    return getComputedStyle(cell)[`${side}Style`] === 'none';
  };

  const setEdge = (r, c, side, val) => {
    const cell = grid[r]?.[c];
    if (!cell) return;
    cell.style[side] = val;
    if (side === 'borderRight' && grid[r]?.[c + 1] && grid[r][c + 1] !== cell) {
      grid[r][c + 1].style.borderLeft = val;
    } else if (side === 'borderLeft' && grid[r]?.[c - 1] && grid[r][c - 1] !== cell) {
      grid[r][c - 1].style.borderRight = val;
    } else if (side === 'borderBottom' && grid[r + 1]?.[c] && grid[r + 1][c] !== cell) {
      grid[r + 1][c].style.borderTop = val;
    } else if (side === 'borderTop' && grid[r - 1]?.[c] && grid[r - 1][c] !== cell) {
      grid[r - 1][c].style.borderBottom = val;
    }
  };

  if (preset === 'restyle-visible') {
    for (let r = minR; r <= maxR; r += 1) {
      for (let c = minC; c <= maxC; c += 1) {
        const cell = grid[r]?.[c];
        if (!cell) continue;
        ['borderTop', 'borderBottom', 'borderLeft', 'borderRight'].forEach((side) => {
          if (!isEdgeHidden(cell, side)) {
            setEdge(r, c, side, SOLID);
          }
        });
      }
    }
    onMutate?.();
    return;
  }

  const toggleTargets = [];
  if (preset === 'bottom') {
    for (let c = minC; c <= maxC; c += 1) toggleTargets.push([maxR, c, 'borderBottom']);
  } else if (preset === 'top') {
    for (let c = minC; c <= maxC; c += 1) toggleTargets.push([minR, c, 'borderTop']);
  } else if (preset === 'left') {
    for (let r = minR; r <= maxR; r += 1) toggleTargets.push([r, minC, 'borderLeft']);
  } else if (preset === 'right') {
    for (let r = minR; r <= maxR; r += 1) toggleTargets.push([r, maxC, 'borderRight']);
  } else if (preset === 'inside-h') {
    for (let r = minR; r < maxR; r += 1) {
      for (let c = minC; c <= maxC; c += 1) toggleTargets.push([r, c, 'borderBottom']);
    }
  } else if (preset === 'inside-v') {
    for (let r = minR; r <= maxR; r += 1) {
      for (let c = minC; c < maxC; c += 1) toggleTargets.push([r, c, 'borderRight']);
    }
  }

  if (toggleTargets.length > 0) {
    const anyVisible = toggleTargets.some(([r, c, side]) => !isEdgeHidden(grid[r]?.[c], side));
    const nextVal = anyVisible ? NONE : SOLID;
    toggleTargets.forEach(([r, c, side]) => setEdge(r, c, side, nextVal));
    onMutate?.();
    return;
  }

  for (let r = minR; r <= maxR; r += 1) {
    for (let c = minC; c <= maxC; c += 1) {
      if (preset === 'all') {
        setEdge(r, c, 'borderTop', SOLID);
        setEdge(r, c, 'borderBottom', SOLID);
        setEdge(r, c, 'borderLeft', SOLID);
        setEdge(r, c, 'borderRight', SOLID);
      } else if (preset === 'none') {
        setEdge(r, c, 'borderTop', NONE);
        setEdge(r, c, 'borderBottom', NONE);
        setEdge(r, c, 'borderLeft', NONE);
        setEdge(r, c, 'borderRight', NONE);
      } else if (preset === 'outside') {
        setEdge(r, c, 'borderTop', r === minR ? SOLID : NONE);
        setEdge(r, c, 'borderBottom', r === maxR ? SOLID : NONE);
        setEdge(r, c, 'borderLeft', c === minC ? SOLID : NONE);
        setEdge(r, c, 'borderRight', c === maxC ? SOLID : NONE);
      } else if (preset === 'inside') {
        setEdge(r, c, 'borderTop', r > minR ? SOLID : NONE);
        setEdge(r, c, 'borderBottom', r < maxR ? SOLID : NONE);
        setEdge(r, c, 'borderLeft', c > minC ? SOLID : NONE);
        setEdge(r, c, 'borderRight', c < maxC ? SOLID : NONE);
      }
    }
  }

  onMutate?.();
}

export function toggleTableGridlines(table, onMutate) {
  if (!table) return;
  if (table.dataset.showGridlines === 'true') {
    delete table.dataset.showGridlines;
  } else {
    table.dataset.showGridlines = 'true';
  }
  onMutate?.();
}

export function distributeRows(table, onMutate) {
  if (!table) return;
  const rows = Array.from(table.querySelectorAll('tr'));
  if (rows.length === 0) return;
  const totalHeight = rows.reduce((sum, tr) => sum + tr.getBoundingClientRect().height, 0);
  const avg = Math.max(28, Math.round(totalHeight / rows.length));
  rows.forEach((tr) => {
    tr.style.height = `${avg}px`;
  });
  onMutate?.();
}

export function autoFitTableContents(table, onMutate) {
  if (!table) return;
  table.querySelector(':scope > colgroup')?.remove();
  table.style.width = 'auto';
  table.style.tableLayout = 'auto';
  onMutate?.();
}

export function autoFitTableWindow(table, onMutate) {
  if (!table) return;
  table.style.width = '100%';
  table.style.marginLeft = '';
  table.style.tableLayout = 'fixed';
  distributeColumns(table, onMutate);
}

export function cycleCellTextDirection(cells, onMutate) {
  if (!Array.isArray(cells) || cells.length === 0) return;
  const order = ['', 'vertical-down', 'vertical-up'];
  const current = cells[0].dataset.textDir || '';
  const next = order[(order.indexOf(current) + 1) % order.length];
  cells.forEach((cell) => {
    if (next) cell.dataset.textDir = next;
    else delete cell.dataset.textDir;
  });
  onMutate?.();
}

export function insertTableCaption(table, wordEl, onMutate) {
  if (!table) return null;
  let caption = table.querySelector(':scope > caption');
  if (!caption) {
    caption = document.createElement('caption');
    const allTables = Array.from(wordEl?.querySelectorAll('table') || []);
    const num = Math.max(1, allTables.indexOf(table) + 1);
    caption.textContent = `Table ${num}: `;
    table.insertBefore(caption, table.firstChild);
  }
  const sel = window.getSelection();
  if (sel) {
    const range = document.createRange();
    range.selectNodeContents(caption);
    range.collapse(false);
    sel.removeAllRanges();
    sel.addRange(range);
  }
  onMutate?.();
  return caption;
}
