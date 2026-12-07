/**
 * BoardFlow Print / Export PDF controller.
 * Supports Portrait/Landscape orientation and Whole Board, Selected Area, or Frame scope.
 */

import { invoke } from '@tauri-apps/api/core';

export function createPrintService({ board, onToast } = {}) {
  const modalEl = document.getElementById('bf-print-modal');
  const backdropEl = document.getElementById('bf-print-modal-backdrop');
  const closeBtnEl = document.getElementById('bf-btn-close-print');
  const cancelBtnEl = document.getElementById('bf-btn-cancel-print');
  const confirmBtnEl = document.getElementById('bf-btn-confirm-print');
  const scopeSelectEl = document.getElementById('bf-print-scope');
  const orientationSelectEl = document.getElementById('bf-print-orientation');
  const areaRowEl = document.getElementById('bf-print-area-row');
  const areaStatusEl = document.getElementById('bf-print-area-status');
  const selectAreaBtnEl = document.getElementById('bf-btn-select-print-area');
  const frameRowEl = document.getElementById('bf-print-frame-row');
  const frameSelectEl = document.getElementById('bf-print-frame-select');
  const printSheetEl = document.getElementById('bf-print-sheet');

  let selectedArea = null;

  function syncScopeRows() {
    const scope = scopeSelectEl?.value || 'board';
    if (areaRowEl) areaRowEl.classList.toggle('is-hidden', scope !== 'area');
    if (frameRowEl) frameRowEl.classList.toggle('is-hidden', scope !== 'frame');
    if (areaStatusEl) {
      areaStatusEl.textContent = selectedArea
        ? `${Math.round(selectedArea.w)} × ${Math.round(selectedArea.h)} px`
        : 'No area selected';
    }
  }

  function populateFrames() {
    if (!frameSelectEl) return;
    const prevVal = frameSelectEl.value;
    const frames = board?.getFrames?.() || [];
    frameSelectEl.innerHTML = '';
    if (frames.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = 'No frames on board';
      frameSelectEl.appendChild(opt);
      frameSelectEl.disabled = true;
    } else {
      frameSelectEl.disabled = false;
      frames.forEach((f, idx) => {
        const opt = document.createElement('option');
        opt.value = f.id;
        opt.textContent = f.label || `Frame ${idx + 1}`;
        frameSelectEl.appendChild(opt);
      });
      if (prevVal && frames.some((f) => f.id === prevVal)) {
        frameSelectEl.value = prevVal;
      }
    }
  }

  function setOpen(isOpen) {
    if (!modalEl) return;
    if (isOpen) {
      populateFrames();
      syncScopeRows();
    }
    modalEl.classList.toggle('is-open', isOpen);
    backdropEl?.classList.toggle('is-open', isOpen);
    modalEl.setAttribute('aria-hidden', String(!isOpen));
    backdropEl?.setAttribute('aria-hidden', String(!isOpen));
  }

  function applyPageOrientationStyle(orientation) {
    const styleId = 'bf-dynamic-print-style';
    let styleEl = document.getElementById(styleId);
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }
    const sizeRule =
      orientation === 'portrait' || orientation === 'landscape' ? `A4 ${orientation}` : 'auto';
    styleEl.textContent = `@page { size: ${sizeRule}; margin: 10mm; }`;
  }

  function clearPrintSheet() {
    if (printSheetEl) printSheetEl.innerHTML = '';
    document.getElementById('bf-dynamic-print-style')?.remove();
  }

  async function executePrint() {
    const scope = scopeSelectEl?.value || 'board';
    const orientation = orientationSelectEl?.value || 'auto';

    let svgString = '';
    if (scope === 'area') {
      if (!selectedArea) {
        onToast?.('Select an area on the canvas first');
        return;
      }
      svgString = board?.exportSvgForBounds?.(selectedArea) || '';
    } else if (scope === 'frame') {
      const frameId = frameSelectEl?.value;
      if (!frameId) {
        onToast?.('No frame available to print');
        return;
      }
      svgString = board?.exportSvgForFrame?.(frameId) || '';
    } else {
      svgString = board?.exportSvgString?.() || '';
    }

    if (!svgString || !printSheetEl) return;

    applyPageOrientationStyle(orientation);
    printSheetEl.innerHTML = svgString;
    const svgEl = printSheetEl.querySelector('svg');
    if (svgEl) {
      svgEl.removeAttribute('width');
      svgEl.removeAttribute('height');
      svgEl.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    }

    setOpen(false);
    try {
      await invoke('print_document');
    } catch {
      window.print();
    }
  }

  scopeSelectEl?.addEventListener('change', syncScopeRows);
  closeBtnEl?.addEventListener('click', () => setOpen(false));
  cancelBtnEl?.addEventListener('click', () => setOpen(false));
  backdropEl?.addEventListener('click', () => setOpen(false));
  confirmBtnEl?.addEventListener('click', executePrint);

  selectAreaBtnEl?.addEventListener('click', () => {
    setOpen(false);
    onToast?.('Drag on the canvas to select the print area (Esc to cancel)');
    board?.startPrintAreaSelection?.((bounds) => {
      if (bounds) {
        selectedArea = bounds;
        if (scopeSelectEl) scopeSelectEl.value = 'area';
      }
      setOpen(true);
    });
  });

  window.addEventListener('afterprint', clearPrintSheet);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modalEl?.classList.contains('is-open')) {
      setOpen(false);
    }
  });

  return {
    open: () => setOpen(true),
    close: () => setOpen(false),
  };
}
