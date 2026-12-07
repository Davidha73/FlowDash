import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { getCurrentWebview } from '@tauri-apps/api/webview';

const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg']);
const DRAG_THRESHOLD_PX = 5;

function escapeAttr(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getFileExtension(nameOrPath, mimeType = '') {
  const match = String(nameOrPath || '').match(/\.([a-z0-9]+)$/i);
  if (match) return match[1].toLowerCase();
  if (mimeType.startsWith('image/')) {
    const sub = mimeType.slice(6).split('+')[0].toLowerCase();
    return sub === 'jpeg' ? 'jpg' : sub || 'png';
  }
  return 'png';
}

function isImagePath(path) {
  return IMAGE_EXTENSIONS.has(getFileExtension(path));
}

function buildImageHtml(saved) {
  const assetSrc = convertFileSrc(saved.path);
  return `<img class="nf-inline-image" draggable="false" src="${escapeAttr(assetSrc)}" data-asset="${escapeAttr(saved.filename || '')}" alt="" /><p><br></p>`;
}

function getCaretRangeAtPoint(editorEl, clientX, clientY) {
  let range = null;
  if (typeof document.caretRangeFromPoint === 'function') {
    range = document.caretRangeFromPoint(clientX, clientY);
  } else if (typeof document.caretPositionFromPoint === 'function') {
    const pos = document.caretPositionFromPoint(clientX, clientY);
    if (pos) {
      range = document.createRange();
      range.setStart(pos.offsetNode, pos.offset);
      range.collapse(true);
    }
  }
  if (!range || !editorEl.contains(range.startContainer)) return null;
  return range;
}

function getRangeIndicatorRect(editorEl, range) {
  const rect = range.getBoundingClientRect();
  if (rect && (rect.height > 0 || rect.width > 0)) {
    return rect;
  }
  const containerEl =
    range.startContainer.nodeType === Node.ELEMENT_NODE
      ? range.startContainer
      : range.startContainer.parentElement;
  if (containerEl && editorEl.contains(containerEl)) {
    return containerEl.getBoundingClientRect();
  }
  return editorEl.getBoundingClientRect();
}

/**
 * Attaches native Tauri, DOM file drop, and pointer-based drag-to-move image
 * handlers to the NoteFlow editor.
 */
export function initNoteImageDrop({
  editorEl,
  getActiveNoteId,
  isNoteOpen,
  insertHtml,
  onMutate,
  onError,
}) {
  if (!editorEl) return () => {};

  let pendingDrag = null;
  let activeDrag = null;

  const dropCaretEl = document.createElement('div');
  dropCaretEl.className = 'nf-media-drop-caret hidden';
  document.body.appendChild(dropCaretEl);

  const setDragOver = (active) => {
    editorEl.classList.toggle('is-drag-over', Boolean(active));
  };

  const hideDropCaret = () => {
    dropCaretEl.classList.add('hidden');
  };

  const showDropCaretForRange = (range) => {
    const rect = getRangeIndicatorRect(editorEl, range);
    const editorRect = editorEl.getBoundingClientRect();
    const x = Math.max(editorRect.left, Math.min(rect.left, editorRect.right - 2));
    const y = rect.top;
    const h = Math.max(18, Math.min(rect.height || 20, 32));
    dropCaretEl.style.setProperty('--nf-drop-x', `${Math.round(x)}px`);
    dropCaretEl.style.setProperty('--nf-drop-y', `${Math.round(y)}px`);
    dropCaretEl.style.setProperty('--nf-drop-h', `${Math.round(h)}px`);
    dropCaretEl.classList.remove('hidden');
  };

  const cleanupPointerDrag = () => {
    if (activeDrag) {
      activeDrag.img.classList.remove('is-dragging');
      activeDrag.ghostEl.remove();
      editorEl.classList.remove('is-reordering-media');
      activeDrag = null;
    }
    pendingDrag = null;
    hideDropCaret();
  };

  async function saveAndInsertPath(noteId, sourcePath) {
    const saved = await invoke('save_note_asset', { noteId, sourcePath });
    if (saved?.path) {
      insertHtml(buildImageHtml(saved));
    }
  }

  async function saveAndInsertFile(noteId, file) {
    const buffer = await file.arrayBuffer();
    const bytes = Array.from(new Uint8Array(buffer));
    const extension = getFileExtension(file.name, file.type);
    const saved = await invoke('save_note_asset', { noteId, bytes, extension });
    if (saved?.path) {
      insertHtml(buildImageHtml(saved));
    }
  }

  const onPointerDown = (e) => {
    if (e.button !== 0 || !isNoteOpen()) return;
    const img = e.target.closest('img');
    if (!img || !editorEl.contains(img)) return;
    img.setAttribute('draggable', 'false');
    e.preventDefault();
    pendingDrag = {
      img,
      startX: e.clientX,
      startY: e.clientY,
    };
  };

  const onPointerMove = (e) => {
    if (!pendingDrag && !activeDrag) return;

    if (pendingDrag && !activeDrag) {
      const dx = e.clientX - pendingDrag.startX;
      const dy = e.clientY - pendingDrag.startY;
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;

      const ghostEl = document.createElement('img');
      ghostEl.src = pendingDrag.img.src;
      ghostEl.className = 'nf-media-drag-ghost';
      document.body.appendChild(ghostEl);

      pendingDrag.img.classList.add('is-dragging');
      editorEl.classList.add('is-reordering-media');
      activeDrag = {
        img: pendingDrag.img,
        ghostEl,
        lastRange: null,
      };
      pendingDrag = null;
    }

    if (!activeDrag) return;
    activeDrag.ghostEl.style.setProperty('--nf-ghost-x', `${Math.round(e.clientX + 12)}px`);
    activeDrag.ghostEl.style.setProperty('--nf-ghost-y', `${Math.round(e.clientY + 12)}px`);

    const range = getCaretRangeAtPoint(editorEl, e.clientX, e.clientY);
    if (
      range &&
      range.startContainer !== activeDrag.img &&
      !activeDrag.img.contains(range.startContainer)
    ) {
      activeDrag.lastRange = range;
      showDropCaretForRange(range);
    } else {
      activeDrag.lastRange = null;
      hideDropCaret();
    }
  };

  const onPointerUp = (e) => {
    if (!pendingDrag && !activeDrag) return;
    if (!activeDrag) {
      const clickedImg = pendingDrag.img;
      pendingDrag = null;
      const assetName = clickedImg?.getAttribute('data-asset');
      if (assetName) {
        invoke('open_note_asset', { filename: assetName }).catch((err) => {
          console.warn('Open note asset failed:', err);
          onError?.('Could not open original image');
        });
      }
      return;
    }

    const targetImg = activeDrag.img;
    const dropRange = getCaretRangeAtPoint(editorEl, e.clientX, e.clientY) || activeDrag.lastRange;
    cleanupPointerDrag();

    if (
      !dropRange ||
      dropRange.startContainer === targetImg ||
      targetImg.contains(dropRange.startContainer)
    ) {
      return;
    }

    dropRange.collapse(true);
    dropRange.insertNode(targetImg);

    const sel = window.getSelection();
    if (sel) {
      const after = document.createRange();
      after.setStartAfter(targetImg);
      after.collapse(true);
      sel.removeAllRanges();
      sel.addRange(after);
    }

    onMutate?.();
  };

  const onDragStart = (e) => {
    if (e.target.closest('img.nf-inline-image')) {
      e.preventDefault();
    }
  };

  const onDragOver = (e) => {
    const items = Array.from(e.dataTransfer?.items || []);
    const hasImage = items.some((item) => item.kind === 'file' && item.type?.startsWith('image/'));
    if (!hasImage) return;
    e.preventDefault();
    setDragOver(true);
  };

  const onDragLeave = (e) => {
    if (!editorEl.contains(e.relatedTarget)) {
      setDragOver(false);
    }
  };

  const onDrop = async (e) => {
    const files = Array.from(e.dataTransfer?.files || []).filter(
      (f) => f.type?.startsWith('image/') || isImagePath(f.name)
    );
    if (files.length === 0) return;
    e.preventDefault();
    setDragOver(false);

    const noteId = getActiveNoteId();
    if (!noteId || !isNoteOpen()) return;

    try {
      for (const file of files) {
        await saveAndInsertFile(noteId, file);
      }
    } catch (err) {
      console.warn('Dropped image failed:', err);
      onError?.('Could not attach dropped image');
    }
  };

  editorEl.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', cleanupPointerDrag);
  editorEl.addEventListener('dragstart', onDragStart);
  editorEl.addEventListener('dragover', onDragOver);
  editorEl.addEventListener('dragleave', onDragLeave);
  editorEl.addEventListener('drop', onDrop);

  let unlistenTauri = null;
  try {
    getCurrentWebview()
      .onDragDropEvent(async (event) => {
        if (activeDrag) return;
        const type = event.payload?.type;
        if (!isNoteOpen()) {
          setDragOver(false);
          return;
        }
        if (type === 'enter' || type === 'over') {
          const paths = event.payload?.paths;
          if (!Array.isArray(paths) || paths.some(isImagePath)) {
            setDragOver(true);
          }
          return;
        }
        if (type === 'leave') {
          setDragOver(false);
          return;
        }
        if (type === 'drop') {
          setDragOver(false);
          const noteId = getActiveNoteId();
          if (!noteId) return;
          const imagePaths = (event.payload?.paths || []).filter(isImagePath);
          if (imagePaths.length === 0) return;
          try {
            for (const path of imagePaths) {
              await saveAndInsertPath(noteId, path);
            }
          } catch (err) {
            console.warn('Native image drop failed:', err);
            onError?.('Could not attach dropped image');
          }
        }
      })
      .then((unlisten) => {
        unlistenTauri = unlisten;
      })
      .catch(() => {});
  } catch {
    // Ignore outside Tauri webview
  }

  return () => {
    editorEl.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', cleanupPointerDrag);
    editorEl.removeEventListener('dragstart', onDragStart);
    editorEl.removeEventListener('dragover', onDragOver);
    editorEl.removeEventListener('dragleave', onDragLeave);
    editorEl.removeEventListener('drop', onDrop);
    cleanupPointerDrag();
    dropCaretEl.remove();
    unlistenTauri?.();
  };
}
