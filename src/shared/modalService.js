/**
 * Shared modal & unsaved-changes prompt helpers for all Flow Suite views.
 */
export function createModalController({
  modalEl,
  backdropEl,
  triggerEl = null,
  closeEls = [],
  onOpen,
  onClose,
} = {}) {
  if (!modalEl) return { open: () => {}, close: () => {}, setOpen: () => {}, isOpen: () => false };

  function setOpen(isOpen) {
    if (isOpen) onOpen?.();
    modalEl.classList.toggle('is-open', isOpen);
    backdropEl?.classList.toggle('is-open', isOpen);
    modalEl.setAttribute('aria-hidden', String(!isOpen));
    backdropEl?.setAttribute('aria-hidden', String(!isOpen));
    triggerEl?.setAttribute('aria-expanded', String(isOpen));
    if (!isOpen) onClose?.();
  }

  triggerEl?.addEventListener('click', () => setOpen(!modalEl.classList.contains('is-open')));
  backdropEl?.addEventListener('click', () => setOpen(false));
  for (const btn of closeEls) {
    btn?.addEventListener('click', () => setOpen(false));
  }
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && modalEl.classList.contains('is-open')) {
      setOpen(false);
    }
  });

  return {
    open: () => setOpen(true),
    close: () => setOpen(false),
    setOpen,
    isOpen: () => modalEl.classList.contains('is-open'),
  };
}

export function promptUnsavedBeforeQuit({
  modalEl,
  backdropEl,
  messageEl,
  saveBtn,
  discardBtn,
  cancelBtn,
  dirtyNames = [],
  singularNoun = 'document',
  pluralNoun = 'documents',
} = {}) {
  if (!modalEl || !saveBtn || !discardBtn || !cancelBtn) {
    return Promise.resolve('discard');
  }

  if (messageEl) {
    messageEl.textContent =
      dirtyNames.length === 1
        ? `Do you want to save changes to "${dirtyNames[0]}" before closing?`
        : `You have ${dirtyNames.length} unsaved ${dirtyNames.length === 1 ? singularNoun : pluralNoun}. Do you want to save changes before closing?`;
  }

  return new Promise((resolve) => {
    const cleanup = () => {
      modalEl.classList.remove('is-open');
      backdropEl?.classList.remove('is-open');
      modalEl.setAttribute('aria-hidden', 'true');
      backdropEl?.setAttribute('aria-hidden', 'true');
      saveBtn.removeEventListener('click', onSave);
      discardBtn.removeEventListener('click', onDiscard);
      cancelBtn.removeEventListener('click', onCancel);
      backdropEl?.removeEventListener('click', onCancel);
      document.removeEventListener('keydown', onKeyDown);
    };

    const onSave = () => {
      cleanup();
      resolve('save');
    };
    const onDiscard = () => {
      cleanup();
      resolve('discard');
    };
    const onCancel = () => {
      cleanup();
      resolve('cancel');
    };
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCancel();
      }
    };

    saveBtn.addEventListener('click', onSave);
    discardBtn.addEventListener('click', onDiscard);
    cancelBtn.addEventListener('click', onCancel);
    backdropEl?.addEventListener('click', onCancel);
    document.addEventListener('keydown', onKeyDown);

    backdropEl?.classList.add('is-open');
    modalEl.classList.add('is-open');
    modalEl.setAttribute('aria-hidden', 'false');
    backdropEl?.setAttribute('aria-hidden', 'false');
    saveBtn.focus();
  });
}
