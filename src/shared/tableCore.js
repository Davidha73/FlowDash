/**
 * Shared table creation, grid-size picker, and row/column/cell operations
 * used across WordFlow, NoteFlow, and BoardFlow.
 */

export function buildTableElement(rows = 3, cols = 3, { includeHeader = true } = {}) {
  const safeRows = Math.max(1, Math.min(20, Number(rows) || 3));
  const safeCols = Math.max(1, Math.min(12, Number(cols) || 3));

  const table = document.createElement('table');
  if (includeHeader) {
    const thead = document.createElement('thead');
    const headRow = document.createElement('tr');
    for (let c = 0; c < safeCols; c += 1) {
      const th = document.createElement('th');
      th.textContent = `Header ${c + 1}`;
      headRow.appendChild(th);
    }
    thead.appendChild(headRow);
    table.appendChild(thead);
  }

  const tbody = document.createElement('tbody');
  const bodyStart = includeHeader ? 1 : 0;
  for (let r = bodyStart; r < safeRows; r += 1) {
    const tr = document.createElement('tr');
    for (let c = 0; c < safeCols; c += 1) {
      const td = document.createElement('td');
      td.innerHTML = '<br>';
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  }
  table.appendChild(tbody);
  return table;
}

export function insertTableInEditor(
  editorEl,
  rows = 3,
  cols = 3,
  { includeHeader = true, onMutate } = {}
) {
  if (!editorEl) return null;
  const table = buildTableElement(rows, cols, { includeHeader });
  const spacer = document.createElement('p');
  spacer.innerHTML = '<br>';

  editorEl.focus();
  const sel = window.getSelection();
  if (sel && sel.rangeCount > 0 && editorEl.contains(sel.anchorNode)) {
    const range = sel.getRangeAt(0);
    range.deleteContents();
    const frag = document.createDocumentFragment();
    frag.appendChild(table);
    frag.appendChild(spacer);
    range.insertNode(frag);
  } else {
    editorEl.appendChild(table);
    editorEl.appendChild(spacer);
  }

  const firstCell = table.querySelector('th, td');
  if (firstCell && sel) {
    const newRange = document.createRange();
    newRange.selectNodeContents(firstCell);
    newRange.collapse(false);
    sel.removeAllRanges();
    sel.addRange(newRange);
  }

  onMutate?.();
  return { table, firstCell };
}

export function createTableGridPicker({
  maxRows = 8,
  maxCols = 8,
  defaultIncludeHeader = true,
  onSelect,
} = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'shared-table-picker';

  const label = document.createElement('div');
  label.className = 'shared-table-picker-label';
  label.textContent = 'Insert Table';

  const grid = document.createElement('div');
  grid.className = 'shared-table-picker-grid';
  grid.style.setProperty('--tp-cols', String(maxCols));

  const headerOption = document.createElement('label');
  headerOption.className = 'shared-table-picker-option';
  const headerCheck = document.createElement('input');
  headerCheck.type = 'checkbox';
  headerCheck.checked = Boolean(defaultIncludeHeader);
  const headerText = document.createElement('span');
  headerText.textContent = 'Header row';
  headerOption.append(headerCheck, headerText);

  const cells = [];
  for (let r = 1; r <= maxRows; r += 1) {
    for (let c = 1; c <= maxCols; c += 1) {
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'shared-table-picker-cell';
      cell.dataset.row = String(r);
      cell.dataset.col = String(c);
      cell.setAttribute('aria-label', `${r} by ${c} table`);
      cell.addEventListener('mousedown', (e) => e.preventDefault());
      cell.addEventListener('mouseenter', () => highlight(r, c));
      cell.addEventListener('click', (e) => {
        e.stopPropagation();
        onSelect?.(r, c, { includeHeader: headerCheck.checked });
      });
      grid.appendChild(cell);
      cells.push(cell);
    }
  }

  function highlight(rows, cols) {
    label.textContent = rows && cols ? `${rows} × ${cols} Table` : 'Insert Table';
    cells.forEach((cell) => {
      const r = Number(cell.dataset.row);
      const c = Number(cell.dataset.col);
      cell.classList.toggle('is-highlighted', r <= rows && c <= cols);
    });
  }

  grid.addEventListener('mouseleave', () => highlight(0, 0));

  const customToggleBtn = document.createElement('button');
  customToggleBtn.type = 'button';
  customToggleBtn.className = 'shared-table-picker-custom-btn';
  customToggleBtn.textContent = 'Custom size…';

  const customForm = document.createElement('div');
  customForm.className = 'shared-table-picker-custom-form hidden';

  const rowsInput = document.createElement('input');
  rowsInput.type = 'number';
  rowsInput.min = '1';
  rowsInput.max = '20';
  rowsInput.value = '3';
  rowsInput.className = 'shared-table-picker-num';
  rowsInput.setAttribute('aria-label', 'Rows');

  const timesEl = document.createElement('span');
  timesEl.className = 'shared-table-picker-times';
  timesEl.textContent = '×';

  const colsInput = document.createElement('input');
  colsInput.type = 'number';
  colsInput.min = '1';
  colsInput.max = '12';
  colsInput.value = '3';
  colsInput.className = 'shared-table-picker-num';
  colsInput.setAttribute('aria-label', 'Columns');

  const insertBtn = document.createElement('button');
  insertBtn.type = 'button';
  insertBtn.className = 'shared-table-picker-insert-btn';
  insertBtn.textContent = 'Insert';
  insertBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const r = Math.max(1, Math.min(20, parseInt(rowsInput.value, 10) || 3));
    const c = Math.max(1, Math.min(12, parseInt(colsInput.value, 10) || 3));
    customForm.classList.add('hidden');
    customToggleBtn.classList.remove('hidden');
    onSelect?.(r, c, { includeHeader: headerCheck.checked });
  });

  customToggleBtn.addEventListener('mousedown', (e) => e.preventDefault());
  customToggleBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    customToggleBtn.classList.add('hidden');
    customForm.classList.remove('hidden');
    rowsInput.focus();
    rowsInput.select();
  });

  customForm.append(rowsInput, timesEl, colsInput, insertBtn);
  wrap.append(label, grid, headerOption, customToggleBtn, customForm);
  return wrap;
}

export function createTableOps({ getTable, getCell, onMutate } = {}) {
  function getColumnCount(table) {
    const firstRow = table?.querySelector('tr');
    return firstRow ? firstRow.children.length : 0;
  }

  function addRow(position = 'below') {
    const table = getTable?.();
    const cell = getCell?.();
    if (!table || !cell) return;
    const currentRow = cell.closest('tr');
    if (!currentRow) return;
    const colCount = currentRow.children.length || 1;
    const newRow = document.createElement('tr');
    for (let i = 0; i < colCount; i += 1) {
      const td = document.createElement('td');
      td.innerHTML = '<br>';
      newRow.appendChild(td);
    }
    if (position === 'above') {
      if (currentRow.parentElement?.tagName.toUpperCase() === 'THEAD') {
        const thRow = document.createElement('tr');
        for (let i = 0; i < colCount; i += 1) {
          const th = document.createElement('th');
          th.innerHTML = '<br>';
          thRow.appendChild(th);
        }
        currentRow.before(thRow);
      } else {
        currentRow.before(newRow);
      }
    } else if (currentRow.parentElement?.tagName.toUpperCase() === 'THEAD') {
      let tbody = table.querySelector('tbody');
      if (!tbody) {
        tbody = document.createElement('tbody');
        table.appendChild(tbody);
      }
      tbody.insertBefore(newRow, tbody.firstChild);
    } else {
      currentRow.after(newRow);
    }
    onMutate?.();
  }

  function addColumn(position = 'right') {
    const table = getTable?.();
    const cell = getCell?.();
    if (!table || !cell) return;
    const currentRow = cell.closest('tr');
    if (!currentRow) return;
    const colIndex = Array.from(currentRow.children).indexOf(cell);
    if (colIndex < 0) return;

    Array.from(table.querySelectorAll('tr')).forEach((tr) => {
      const isHead = tr.parentElement?.tagName.toUpperCase() === 'THEAD';
      const newCell = document.createElement(isHead ? 'th' : 'td');
      newCell.innerHTML = isHead ? 'Header' : '<br>';
      const ref = tr.children[colIndex];
      if (!ref) {
        tr.appendChild(newCell);
      } else if (position === 'left') {
        ref.before(newCell);
      } else {
        ref.after(newCell);
      }
    });
    onMutate?.();
  }

  function deleteRow() {
    const table = getTable?.();
    const cell = getCell?.();
    if (!table || !cell) return;
    const currentRow = cell.closest('tr');
    if (!currentRow) return;
    const allRows = table.querySelectorAll('tr');
    if (allRows.length <= 1) {
      deleteTable();
      return;
    }
    currentRow.remove();
    onMutate?.();
  }

  function deleteColumn() {
    const table = getTable?.();
    const cell = getCell?.();
    if (!table || !cell) return;
    const currentRow = cell.closest('tr');
    if (!currentRow) return;
    const colIndex = Array.from(currentRow.children).indexOf(cell);
    if (colIndex < 0) return;
    if (getColumnCount(table) <= 1) {
      deleteTable();
      return;
    }
    Array.from(table.querySelectorAll('tr')).forEach((tr) => {
      tr.children[colIndex]?.remove();
    });
    onMutate?.();
  }

  function deleteTable() {
    const table = getTable?.();
    if (!table) return;
    table.remove();
    onMutate?.();
  }

  function setCellShading(color) {
    const cell = getCell?.();
    if (!cell) return;
    cell.style.backgroundColor = color || '';
    onMutate?.();
  }

  function setCellVerticalAlign(valign) {
    const cell = getCell?.();
    if (!cell) return;
    cell.style.verticalAlign = valign || 'top';
    onMutate?.();
  }

  function toggleGridlines() {
    const table = getTable?.();
    if (!table) return;
    table.dataset.showGridlines = table.dataset.showGridlines === 'true' ? 'false' : 'true';
    onMutate?.();
  }

  function applyBorders(mode) {
    const table = getTable?.();
    const cell = getCell?.();
    if (!table) return;
    const rows = Array.from(table.querySelectorAll('tr'));
    const allCells = rows.flatMap((tr) => Array.from(tr.children));
    const borderVal = '1px solid var(--chrome-border)';

    if (mode === 'none') {
      table.dataset.tableBorders = 'none';
      allCells.forEach((c) => {
        c.style.border = '1px solid transparent';
      });
    } else if (mode === 'all') {
      delete table.dataset.tableBorders;
      allCells.forEach((c) => {
        c.style.border = borderVal;
      });
    } else if (mode === 'outside') {
      delete table.dataset.tableBorders;
      rows.forEach((tr, rIdx) => {
        const cols = Array.from(tr.children);
        cols.forEach((c, cIdx) => {
          c.style.borderTop = rIdx === 0 ? borderVal : '0px solid transparent';
          c.style.borderBottom = rIdx === rows.length - 1 ? borderVal : '0px solid transparent';
          c.style.borderLeft = cIdx === 0 ? borderVal : '0px solid transparent';
          c.style.borderRight = cIdx === cols.length - 1 ? borderVal : '0px solid transparent';
        });
      });
    } else if (mode === 'inside') {
      delete table.dataset.tableBorders;
      rows.forEach((tr, rIdx) => {
        const cols = Array.from(tr.children);
        cols.forEach((c, cIdx) => {
          c.style.borderTop = rIdx > 0 ? borderVal : '0px solid transparent';
          c.style.borderBottom = rIdx < rows.length - 1 ? borderVal : '0px solid transparent';
          c.style.borderLeft = cIdx > 0 ? borderVal : '0px solid transparent';
          c.style.borderRight = cIdx < cols.length - 1 ? borderVal : '0px solid transparent';
        });
      });
    } else if (cell) {
      delete table.dataset.tableBorders;
      if (mode === 'top') cell.style.borderTop = borderVal;
      else if (mode === 'bottom') cell.style.borderBottom = borderVal;
      else if (mode === 'left') cell.style.borderLeft = borderVal;
      else if (mode === 'right') cell.style.borderRight = borderVal;
    }
    onMutate?.();
  }

  return {
    addRowAbove: () => addRow('above'),
    addRowBelow: () => addRow('below'),
    addColumnLeft: () => addColumn('left'),
    addColumnRight: () => addColumn('right'),
    deleteRow,
    deleteColumn,
    deleteTable,
    setCellShading,
    setCellVerticalAlign,
    toggleGridlines,
    applyBorders,
  };
}
