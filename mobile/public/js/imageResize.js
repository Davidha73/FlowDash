const MIN_IMAGE_WIDTH = 64;
const CORNERS = ['nw', 'ne', 'sw', 'se'];

/**
 * Initializes touch-friendly corner-handle image resizing inside the mobile rich editor.
 * Hides the software keyboard when resize handles are shown.
 */
export function initMobileImageResize({
  editorEl,
  isEditorOpen,
  onHideKeyboard,
  onContentChange,
}) {
  if (!editorEl) return () => {};

  const overlay = document.createElement('div');
  overlay.className = 'nf-image-resize-overlay is-hidden';
  overlay.setAttribute('aria-hidden', 'true');

  const badge = document.createElement('div');
  badge.className = 'nf-image-resize-badge is-hidden';
  overlay.appendChild(badge);

  for (const corner of CORNERS) {
    const handle = document.createElement('button');
    handle.type = 'button';
    handle.className = `nf-image-resize-handle nf-image-resize-handle--${corner}`;
    handle.dataset.corner = corner;
    handle.setAttribute('aria-label', `Resize image (${corner})`);
    overlay.appendChild(handle);
  }

  document.body.appendChild(overlay);

  let activeImg = null;
  let dragState = null;

  const hideOverlay = () => {
    activeImg = null;
    dragState = null;
    overlay.classList.add('is-hidden');
    badge.classList.add('is-hidden');
  };

  const positionOverlay = () => {
    if (!activeImg || !activeImg.isConnected || (isEditorOpen && !isEditorOpen())) {
      hideOverlay();
      return;
    }

    const imgRect = activeImg.getBoundingClientRect();
    const edRect = editorEl.getBoundingClientRect();

    if (
      imgRect.width === 0 ||
      imgRect.height === 0 ||
      imgRect.bottom < edRect.top ||
      imgRect.top > edRect.bottom
    ) {
      overlay.classList.add('is-hidden');
      return;
    }

    const clampedTop = Math.max(imgRect.top, edRect.top);
    const clampedBottom = Math.min(imgRect.bottom, edRect.bottom);
    const clampedHeight = Math.max(0, clampedBottom - clampedTop);

    if (clampedHeight < 12) {
      overlay.classList.add('is-hidden');
      return;
    }

    overlay.style.setProperty('--nf-ir-left', `${Math.round(imgRect.left)}px`);
    overlay.style.setProperty('--nf-ir-top', `${Math.round(clampedTop)}px`);
    overlay.style.setProperty('--nf-ir-width', `${Math.round(imgRect.width)}px`);
    overlay.style.setProperty('--nf-ir-height', `${Math.round(clampedHeight)}px`);
    overlay.classList.remove('is-hidden');
  };

  const selectImage = (img) => {
    activeImg = img;
    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }
    editorEl.blur();
    onHideKeyboard?.();
    positionOverlay();
  };

  const handleEditorPointerDown = (e) => {
    const img = e.target.closest('img');
    if (img && editorEl.contains(img)) {
      e.preventDefault();
      selectImage(img);
    }
  };

  const handleDocumentPointerDown = (e) => {
    if (!activeImg) return;
    if (overlay.contains(e.target)) return;
    const img = e.target.closest('img');
    if (img && editorEl.contains(img)) return;
    hideOverlay();
  };

  const handleOverlayPointerDown = (e) => {
    const handle = e.target.closest('.nf-image-resize-handle');
    if (!handle || !activeImg) return;

    e.preventDefault();
    e.stopPropagation();

    const rect = activeImg.getBoundingClientRect();
    const maxWidth = Math.max(120, editorEl.clientWidth - 32);

    dragState = {
      corner: handle.dataset.corner,
      startX: e.clientX,
      startWidth: rect.width,
      maxWidth,
      pointerId: e.pointerId,
    };

    if (typeof handle.setPointerCapture === 'function') {
      try {
        handle.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failures on synthetic events
      }
    }

    badge.textContent = `${Math.round(rect.width)}px`;
    badge.classList.remove('is-hidden');
  };

  const handlePointerMove = (e) => {
    if (!dragState || !activeImg) return;
    e.preventDefault();

    const dx = e.clientX - dragState.startX;
    const isLeft = dragState.corner === 'nw' || dragState.corner === 'sw';
    const rawWidth = dragState.startWidth + (isLeft ? -dx : dx);
    const nextWidth = Math.max(
      MIN_IMAGE_WIDTH,
      Math.min(dragState.maxWidth, Math.round(rawWidth))
    );

    activeImg.style.width = `${nextWidth}px`;
    activeImg.style.height = 'auto';
    activeImg.setAttribute('data-resized', 'true');

    badge.textContent = `${nextWidth}px`;
    positionOverlay();
  };

  const handlePointerUp = () => {
    if (!dragState) return;
    dragState = null;
    badge.classList.add('is-hidden');
    positionOverlay();
    onContentChange?.();
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Escape' && activeImg) {
      hideOverlay();
    }
  };

  editorEl.addEventListener('pointerdown', handleEditorPointerDown);
  editorEl.addEventListener('scroll', positionOverlay, { passive: true });
  overlay.addEventListener('pointerdown', handleOverlayPointerDown);
  document.addEventListener('pointerdown', handleDocumentPointerDown);
  window.addEventListener('pointermove', handlePointerMove, { passive: false });
  window.addEventListener('pointerup', handlePointerUp);
  window.addEventListener('pointercancel', handlePointerUp);
  window.addEventListener('resize', positionOverlay, { passive: true });
  document.addEventListener('keydown', handleKeyDown);

  return () => {
    editorEl.removeEventListener('pointerdown', handleEditorPointerDown);
    editorEl.removeEventListener('scroll', positionOverlay);
    overlay.removeEventListener('pointerdown', handleOverlayPointerDown);
    document.removeEventListener('pointerdown', handleDocumentPointerDown);
    window.removeEventListener('pointermove', handlePointerMove);
    window.removeEventListener('pointerup', handlePointerUp);
    window.removeEventListener('pointercancel', handlePointerUp);
    window.removeEventListener('resize', positionOverlay);
    document.removeEventListener('keydown', handleKeyDown);
    overlay.remove();
  };
}
