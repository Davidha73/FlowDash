const MIN_IMAGE_WIDTH_PX = 64;

/**
 * Adds a floating corner resize handle over hovered `.nf-inline-image` elements
 * in the NoteFlow editor without altering saved note HTML or breaking drag-to-move.
 */
export function initNoteImageResize({ editorEl, isNoteOpen, onMutate }) {
  if (!editorEl) return () => {};

  const overlay = document.createElement('div');
  overlay.className = 'nf-image-resize-overlay hidden';

  const handleBR = document.createElement('button');
  handleBR.type = 'button';
  handleBR.className = 'nf-image-resize-handle is-br';
  handleBR.setAttribute('aria-label', 'Resize image from bottom right');

  const handleTR = document.createElement('button');
  handleTR.type = 'button';
  handleTR.className = 'nf-image-resize-handle is-tr';
  handleTR.setAttribute('aria-label', 'Resize image from top right');

  const sizeBadge = document.createElement('span');
  sizeBadge.className = 'nf-image-resize-badge hidden';

  overlay.append(handleTR, handleBR, sizeBadge);
  document.body.appendChild(overlay);

  let hoveredImg = null;
  let hideTimer = null;
  let activeResize = null;
  const scrollHost = editorEl.parentElement;

  const positionOverlay = (img) => {
    if (!img || !editorEl.contains(img) || !isNoteOpen()) {
      overlay.classList.add('hidden');
      return;
    }
    const rect = img.getBoundingClientRect();
    const hostRect = (scrollHost || editorEl).getBoundingClientRect();
    const visTop = Math.max(rect.top, hostRect.top);
    const visBottom = Math.min(rect.bottom, hostRect.bottom);
    const visHeight = Math.max(0, visBottom - visTop);
    if (rect.width <= 0 || visHeight <= 0) {
      overlay.classList.add('hidden');
      return;
    }
    handleTR.classList.toggle('hidden', rect.top < hostRect.top);
    handleBR.classList.toggle('hidden', rect.bottom > hostRect.bottom);
    overlay.style.setProperty('--nf-ir-x', `${Math.round(rect.left)}px`);
    overlay.style.setProperty('--nf-ir-y', `${Math.round(visTop)}px`);
    overlay.style.setProperty('--nf-ir-w', `${Math.round(rect.width)}px`);
    overlay.style.setProperty('--nf-ir-h', `${Math.round(visHeight)}px`);
    overlay.classList.remove('hidden');
  };

  const hideNow = () => {
    clearTimeout(hideTimer);
    hoveredImg = null;
    sizeBadge.classList.add('hidden');
    overlay.classList.add('hidden');
  };

  const scheduleHide = () => {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      if (!activeResize) hideNow();
    }, 150);
  };

  const onEditorPointerMove = (e) => {
    if (activeResize || !isNoteOpen()) return;
    const img = e.target.closest('img');
    if (img && editorEl.contains(img)) {
      clearTimeout(hideTimer);
      hoveredImg = img;
      positionOverlay(img);
    } else if (hoveredImg && !overlay.contains(e.target)) {
      scheduleHide();
    }
  };

  const onHandlePointerEnter = () => {
    clearTimeout(hideTimer);
  };

  const onHandlePointerLeave = () => {
    if (!activeResize) scheduleHide();
  };

  const onHandlePointerDown = (e) => {
    if (e.button !== 0 || !hoveredImg || !isNoteOpen()) return;
    e.preventDefault();
    e.stopPropagation();

    const rect = hoveredImg.getBoundingClientRect();
    const maxWidth = Math.max(MIN_IMAGE_WIDTH_PX, editorEl.clientWidth - 24);
    activeResize = {
      img: hoveredImg,
      startX: e.clientX,
      startWidth: rect.width,
      maxWidth,
    };
    sizeBadge.textContent = `${Math.round(rect.width)} px`;
    sizeBadge.classList.remove('hidden');
  };

  const onDocumentPointerMove = (e) => {
    if (!activeResize) return;
    const dx = e.clientX - activeResize.startX;
    const nextWidth = Math.round(
      Math.max(MIN_IMAGE_WIDTH_PX, Math.min(activeResize.maxWidth, activeResize.startWidth + dx))
    );
    activeResize.img.setAttribute('data-resized', 'true');
    activeResize.img.style.width = `${nextWidth}px`;
    activeResize.img.style.height = 'auto';
    sizeBadge.textContent = `${nextWidth} px`;
    positionOverlay(activeResize.img);
  };

  const onDocumentPointerUp = () => {
    if (!activeResize) return;
    const resizedImg = activeResize.img;
    activeResize = null;
    sizeBadge.classList.add('hidden');
    positionOverlay(resizedImg);
    onMutate?.();
  };

  const onScrollOrResize = () => {
    if (activeResize) {
      positionOverlay(activeResize.img);
    } else if (hoveredImg) {
      hideNow();
    }
  };

  editorEl.addEventListener('pointermove', onEditorPointerMove);
  editorEl.addEventListener('pointerleave', scheduleHide);
  editorEl.addEventListener('scroll', onScrollOrResize, { passive: true });
  scrollHost?.addEventListener('scroll', onScrollOrResize, { passive: true });
  [handleTR, handleBR].forEach((h) => {
    h.addEventListener('pointerenter', onHandlePointerEnter);
    h.addEventListener('pointerleave', onHandlePointerLeave);
    h.addEventListener('pointerdown', onHandlePointerDown);
  });
  document.addEventListener('pointermove', onDocumentPointerMove);
  document.addEventListener('pointerup', onDocumentPointerUp);
  document.addEventListener('pointercancel', onDocumentPointerUp);
  window.addEventListener('resize', onScrollOrResize);

  return () => {
    clearTimeout(hideTimer);
    editorEl.removeEventListener('pointermove', onEditorPointerMove);
    editorEl.removeEventListener('pointerleave', scheduleHide);
    editorEl.removeEventListener('scroll', onScrollOrResize);
    scrollHost?.removeEventListener('scroll', onScrollOrResize);
    [handleTR, handleBR].forEach((h) => {
      h.removeEventListener('pointerenter', onHandlePointerEnter);
      h.removeEventListener('pointerleave', onHandlePointerLeave);
      h.removeEventListener('pointerdown', onHandlePointerDown);
    });
    document.removeEventListener('pointermove', onDocumentPointerMove);
    document.removeEventListener('pointerup', onDocumentPointerUp);
    document.removeEventListener('pointercancel', onDocumentPointerUp);
    window.removeEventListener('resize', onScrollOrResize);
    overlay.remove();
  };
}
