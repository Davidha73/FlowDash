/**
 * Reusable live-preview controller for hover/focus formatting previews across Flow Suite apps.
 * Captures a clean baseline before previewing, resets between consecutive previews,
 * and cleanly reverts on mouse-leave or cancel without polluting undo history.
 */

export function createLivePreviewController({ capture, restore } = {}) {
  let baseline = null;
  let active = false;

  function begin() {
    if (!active) {
      baseline = capture?.();
      active = true;
    }
    return baseline;
  }

  function preview(applyFn) {
    const base = begin();
    restore?.(base);
    applyFn?.(base);
  }

  function revert() {
    if (!active) return false;
    const base = baseline;
    baseline = null;
    active = false;
    restore?.(base);
    return true;
  }

  function commit(commitFn) {
    const base = active ? baseline : capture?.();
    if (active) {
      restore?.(base);
    }
    baseline = null;
    active = false;
    return commitFn?.(base);
  }

  return {
    begin,
    preview,
    revert,
    commit,
    isActive: () => active,
  };
}

/**
 * Bind hover live-preview to a popover element for any matching option controls.
 */
export function bindPopoverPreview(popoverEl, controller, { selector, apply, onRevert } = {}) {
  if (!popoverEl || !controller || !selector || typeof apply !== 'function') return () => {};

  let lastOption = null;

  const onMouseOver = (event) => {
    const optionEl = event.target?.closest?.(selector);
    if (!optionEl || !popoverEl.contains(optionEl)) return;
    if (optionEl === lastOption && controller.isActive()) return;
    lastOption = optionEl;
    controller.preview(() => apply(optionEl));
  };

  const onMouseLeave = () => {
    lastOption = null;
    if (controller.revert()) {
      onRevert?.();
    }
  };

  popoverEl.addEventListener('mouseover', onMouseOver);
  popoverEl.addEventListener('mouseleave', onMouseLeave);

  return () => {
    popoverEl.removeEventListener('mouseover', onMouseOver);
    popoverEl.removeEventListener('mouseleave', onMouseLeave);
  };
}

/**
 * Custom dropdown replacement for <select> elements that supports hover/focus live preview.
 */
export function createPreviewSelectMenu(
  selectEl,
  {
    compact = false,
    applyFontPreview = false,
    onOpen,
    onPreview,
    onPreviewEnd,
    onCommit,
  } = {}
) {
  if (!selectEl) return null;

  selectEl.classList.add('is-native-hidden');

  const wrapEl = document.createElement('div');
  wrapEl.className = 'preview-select-wrap';

  const triggerBtn = document.createElement('button');
  triggerBtn.type = 'button';
  triggerBtn.className = `fmt-btn preview-select-trigger${compact ? ' is-compact' : ''}`;
  triggerBtn.title = selectEl.title || selectEl.getAttribute('aria-label') || '';
  triggerBtn.setAttribute('aria-label', selectEl.getAttribute('aria-label') || triggerBtn.title);
  triggerBtn.setAttribute('aria-haspopup', 'listbox');
  triggerBtn.setAttribute('aria-expanded', 'false');

  const labelSpan = document.createElement('span');
  labelSpan.className = 'preview-select-label';

  const caretSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  caretSvg.setAttribute('viewBox', '0 0 24 24');
  caretSvg.setAttribute('width', '12');
  caretSvg.setAttribute('height', '12');
  caretSvg.setAttribute('fill', 'none');
  caretSvg.setAttribute('stroke', 'currentColor');
  caretSvg.setAttribute('stroke-width', '2');
  caretSvg.setAttribute('stroke-linecap', 'round');
  caretSvg.setAttribute('stroke-linejoin', 'round');
  caretSvg.classList.add('preview-select-caret');
  const caretPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  caretPath.setAttribute('d', 'm6 9 6 6 6-6');
  caretSvg.appendChild(caretPath);

  triggerBtn.append(labelSpan, caretSvg);

  const popoverEl = document.createElement('div');
  popoverEl.className = `preview-select-popover${compact ? ' is-compact' : ''}`;
  popoverEl.setAttribute('role', 'listbox');

  let isOpen = false;

  const formatFontCss = (val) => (/[,"']/.test(val) ? val : `"${val}", sans-serif`);

  function syncLabel() {
    const selectedOpt = selectEl.options[selectEl.selectedIndex] || selectEl.options[0];
    const val = selectEl.value || selectedOpt?.value || '';
    labelSpan.textContent = selectedOpt?.textContent || val;
    if (applyFontPreview && val) {
      labelSpan.style.fontFamily = formatFontCss(val);
    }
    popoverEl.querySelectorAll('.preview-select-item').forEach((item) => {
      item.classList.toggle('is-active', item.dataset.value === val);
    });
  }

  function buildItems() {
    popoverEl.innerHTML = '';
    Array.from(selectEl.options).forEach((opt) => {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'preview-select-item';
      item.setAttribute('role', 'option');
      item.dataset.value = opt.value;
      item.textContent = opt.textContent || opt.value;
      if (applyFontPreview && opt.value) {
        item.style.fontFamily = formatFontCss(opt.value);
      }
      item.addEventListener('mousedown', (e) => e.preventDefault());
      item.addEventListener('mouseenter', () => onPreview?.(opt.value));
      item.addEventListener('focus', () => onPreview?.(opt.value));
      item.addEventListener('click', (e) => {
        e.stopPropagation();
        selectEl.value = opt.value;
        syncLabel();
        close(false);
        onCommit?.(opt.value);
      });
      popoverEl.appendChild(item);
    });
    syncLabel();
  }

  function close(shouldRevert = true) {
    if (!isOpen) return;
    isOpen = false;
    popoverEl.classList.remove('is-open');
    triggerBtn.setAttribute('aria-expanded', 'false');
    if (shouldRevert) {
      onPreviewEnd?.();
    }
  }

  function open() {
    if (selectEl.disabled) return;
    onOpen?.();
    buildItems();
    isOpen = true;
    popoverEl.classList.add('is-open');
    triggerBtn.setAttribute('aria-expanded', 'true');
    const activeItem = popoverEl.querySelector('.preview-select-item.is-active');
    activeItem?.scrollIntoView({ block: 'nearest' });
  }

  triggerBtn.addEventListener('mousedown', (e) => e.preventDefault());
  triggerBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (isOpen) close(true);
    else open();
  });

  popoverEl.addEventListener('mouseleave', () => {
    if (isOpen) onPreviewEnd?.();
  });

  const onDocMouseDown = (e) => {
    if (isOpen && !wrapEl.contains(e.target)) {
      close(true);
    }
  };
  const onDocKeyDown = (e) => {
    if (isOpen && e.key === 'Escape') {
      close(true);
    }
  };
  document.addEventListener('mousedown', onDocMouseDown);
  document.addEventListener('keydown', onDocKeyDown);

  const observer = new MutationObserver(() => {
    buildItems();
  });
  observer.observe(selectEl, { childList: true });

  const disabledObserver = new MutationObserver(() => {
    triggerBtn.disabled = Boolean(selectEl.disabled);
  });
  disabledObserver.observe(selectEl, { attributes: true, attributeFilter: ['disabled'] });
  triggerBtn.disabled = Boolean(selectEl.disabled);

  wrapEl.append(triggerBtn, popoverEl);
  selectEl.insertAdjacentElement('afterend', wrapEl);
  buildItems();

  return {
    wrapEl,
    sync: buildItems,
    syncLabel,
    close,
    destroy: () => {
      document.removeEventListener('mousedown', onDocMouseDown);
      document.removeEventListener('keydown', onDocKeyDown);
      observer.disconnect();
      disabledObserver.disconnect();
    },
  };
}
