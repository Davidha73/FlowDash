import { renderColorPickerContent } from '../../../shared/colorPicker.js';
import {
  createLivePreviewController,
  createPreviewSelectMenu,
} from '../../../shared/livePreview.js';

function getSelectionOffsets(root) {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return null;
  const range = sel.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer)) return null;

  const pre = document.createRange();
  pre.selectNodeContents(root);
  pre.setEnd(range.startContainer, range.startOffset);
  const start = pre.toString().length;
  const end = start + range.toString().length;
  return { start, end };
}

function restoreSelectionOffsets(root, offsets) {
  if (!offsets) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node;
  let pos = 0;
  let startNode = null;
  let startOffset = 0;
  let endNode = null;
  let endOffset = 0;

  while ((node = walker.nextNode())) {
    const len = node.nodeValue.length;
    if (!startNode && pos + len >= offsets.start) {
      startNode = node;
      startOffset = Math.max(0, offsets.start - pos);
    }
    if (!endNode && pos + len >= offsets.end) {
      endNode = node;
      endOffset = Math.max(0, offsets.end - pos);
      break;
    }
    pos += len;
  }

  if (!startNode) return;
  const range = document.createRange();
  range.setStart(startNode, startOffset);
  range.setEnd(endNode || startNode, endNode ? endOffset : startOffset);
  const sel = window.getSelection();
  if (sel) {
    sel.removeAllRanges();
    sel.addRange(range);
  }
}

/**
 * Initializes font family, font size (with hover live preview), and font colour picker
 * controls for NoteFlow's contenteditable note editor.
 */
export function initNoteTextFormat({
  editorEl,
  fontFamilyEl,
  fontSizeEl,
  fontColorBtn,
  fontColorPopover,
  onMutate,
}) {
  if (!editorEl) return { applyFontSize: () => {} };

  let savedRange = null;
  let savedOffsets = null;

  const saveSelection = () => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (editorEl.contains(range.commonAncestorContainer)) {
      savedRange = range.cloneRange();
      savedOffsets = getSelectionOffsets(editorEl);
    }
  };

  const restoreSelection = () => {
    editorEl.focus();
    if (savedOffsets) {
      restoreSelectionOffsets(editorEl, savedOffsets);
      return;
    }
    if (!savedRange) return;
    const sel = window.getSelection();
    if (sel) {
      sel.removeAllRanges();
      sel.addRange(savedRange);
    }
  };

  editorEl.addEventListener('mouseup', saveSelection);
  editorEl.addEventListener('keyup', saveSelection);

  const livePreview = createLivePreviewController({
    capture: () => ({
      html: editorEl.innerHTML,
      offsets: savedOffsets || getSelectionOffsets(editorEl),
    }),
    restore: (base) => {
      if (!base) return;
      editorEl.innerHTML = base.html;
      if (base.offsets) {
        savedOffsets = base.offsets;
        restoreSelectionOffsets(editorEl, base.offsets);
      }
    },
  });

  const applyFontFamily = (fontValue, { silent = false } = {}) => {
    if (!fontValue) return;
    restoreSelection();
    document.execCommand('fontName', false, fontValue);
    if (!silent) {
      saveSelection();
      onMutate?.();
    }
  };

  const applyFontSize = (pxValue, { silent = false } = {}) => {
    if (!pxValue) return;
    restoreSelection();
    document.execCommand('fontSize', false, '7');
    editorEl.querySelectorAll('font[size="7"]').forEach((fontEl) => {
      const span = document.createElement('span');
      span.style.fontSize = pxValue;
      while (fontEl.firstChild) {
        span.appendChild(fontEl.firstChild);
      }
      fontEl.replaceWith(span);
    });
    if (!silent) {
      saveSelection();
      onMutate?.();
    }
  };

  const applyFontColor = (hex) => {
    restoreSelection();
    if (!hex) {
      document.execCommand('foreColor', false, 'inherit');
      fontColorBtn?.style.removeProperty('--nf-active-color');
    } else {
      document.execCommand('foreColor', false, hex);
      fontColorBtn?.style.setProperty('--nf-active-color', hex);
    }
    saveSelection();
    onMutate?.();
  };

  if (fontFamilyEl) {
    createPreviewSelectMenu(fontFamilyEl, {
      applyFontPreview: true,
      onOpen: saveSelection,
      onPreview: (val) => livePreview.preview(() => applyFontFamily(val, { silent: true })),
      onPreviewEnd: () => livePreview.revert(),
      onCommit: (val) => livePreview.commit(() => applyFontFamily(val)),
    });
  }

  if (fontSizeEl) {
    createPreviewSelectMenu(fontSizeEl, {
      compact: true,
      onOpen: saveSelection,
      onPreview: (val) => livePreview.preview(() => applyFontSize(val, { silent: true })),
      onPreviewEnd: () => livePreview.revert(),
      onCommit: (val) => livePreview.commit(() => applyFontSize(val)),
    });
  }

  const closePopover = () => {
    fontColorPopover?.classList.add('hidden');
  };

  if (fontColorBtn && fontColorPopover) {
    renderColorPickerContent(fontColorPopover, {
      noneLabel: 'Default',
      onPick: (hex) => {
        applyFontColor(hex);
        closePopover();
      },
      onClose: closePopover,
    });

    fontColorBtn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      saveSelection();
    });

    fontColorBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      fontColorPopover.classList.toggle('hidden');
    });

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.nf-font-color-wrap')) {
        closePopover();
      }
    });
  }

  return { applyFontSize, closePopover };
}
