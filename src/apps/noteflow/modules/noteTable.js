import {
  createTableGridPicker,
  createTableOps,
  insertTableInEditor,
} from '../../../shared/tableCore.js';

/**
 * Wires shared hybrid table grid picker and right-click tableTools in NoteFlow.
 */
export function initNoteTableTools({
  editorEl,
  insertTableBtn,
  onMutate,
} = {}) {
  if (!editorEl || !insertTableBtn) {
    return { hide: () => {}, getToolsForNode: () => null };
  }

  let activeTable = null;
  let activeCell = null;

  const pickerWrap = document.createElement('div');
  pickerWrap.className = 'nf-table-picker-popover hidden';
  const picker = createTableGridPicker({
    onSelect: (rows, cols, opts) => {
      pickerWrap.classList.add('hidden');
      const res = insertTableInEditor(editorEl, rows, cols, {
        includeHeader: opts?.includeHeader !== false,
        onMutate,
      });
      if (res?.table) {
        activeTable = res.table;
        activeCell = res.firstCell;
      }
    },
  });
  pickerWrap.appendChild(picker);

  const btnParent = insertTableBtn.parentElement;
  if (btnParent) {
    btnParent.classList.add('nf-table-btn-wrap');
    insertTableBtn.after(pickerWrap);
  }

  const ops = createTableOps({
    getTable: () => activeTable,
    getCell: () => activeCell,
    onMutate,
  });

  function getToolsForNode(node) {
    const el = node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement;
    const cell = el?.closest?.('td, th');
    const table = cell?.closest?.('table');
    if (table && editorEl.contains(table)) {
      activeTable = table;
      activeCell = cell;
      return ops;
    }
    return null;
  }

  insertTableBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const willOpen = pickerWrap.classList.contains('hidden');
    pickerWrap.classList.toggle('hidden', !willOpen);
    if (willOpen) {
      const rect = insertTableBtn.getBoundingClientRect();
      const parentRect = btnParent?.getBoundingClientRect();
      if (parentRect) {
        pickerWrap.style.setProperty('--nf-tp-left', `${Math.round(rect.left - parentRect.left)}px`);
      }
    }
  });

  document.addEventListener('click', (e) => {
    if (!pickerWrap.contains(e.target) && e.target !== insertTableBtn) {
      pickerWrap.classList.add('hidden');
    }
  });

  return {
    getToolsForNode,
    hide: () => {
      pickerWrap.classList.add('hidden');
      activeTable = null;
      activeCell = null;
    },
  };
}
