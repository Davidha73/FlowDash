const FLOW_MARKER_RE = /<!--FLOW_SUITE:([A-Za-z0-9+/=]+)-->/;

const handoffListeners = new Map();
const pendingHandoffs = new Map();
let shellNavigator = null;
let shellCloser = null;
let toastTimerId = 0;
let activeFlowDrag = null;
let flowDragTarget = null;

function toBase64Utf8(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

function fromBase64Utf8(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function registerShellNavigator(fn) {
  shellNavigator = typeof fn === 'function' ? fn : null;
}

export function registerShellCloser(fn) {
  shellCloser = typeof fn === 'function' ? fn : null;
}

export function closeFlowApp(appKey) {
  if (shellCloser) {
    shellCloser(appKey);
  } else {
    shellNavigator?.('dashboard');
  }
}

export function returnToFlowSuite() {
  shellNavigator?.('dashboard');
}

export function switchToFlowApp(appKey) {
  shellNavigator?.(appKey);
}

export function encodeFlowClipboardHtml(payload, fallbackHtml = '') {
  const json = JSON.stringify(payload);
  const b64 = toBase64Utf8(json);
  return `<!--FLOW_SUITE:${b64}-->${fallbackHtml}`;
}

export function decodeFlowClipboardHtml(html) {
  if (!html || typeof html !== 'string') return null;
  const match = html.match(FLOW_MARKER_RE);
  if (!match) return null;
  try {
    const parsed = JSON.parse(fromBase64Utf8(match[1]));
    if (parsed && parsed.flowSuite === 1) return parsed;
  } catch {
    // Ignore malformed payload
  }
  return null;
}

export async function writeFlowClipboard(payload, fallbackText = '') {
  const safeText = fallbackText || '';
  const html = encodeFlowClipboardHtml(payload, escapeHtml(safeText).replace(/\n/g, '<br>'));
  try {
    if (navigator.clipboard && typeof ClipboardItem !== 'undefined') {
      const item = new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([safeText], { type: 'text/plain' }),
      });
      await navigator.clipboard.write([item]);
      return true;
    }
  } catch {
    // Fallback below
  }
  if (safeText && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(safeText);
    return true;
  }
  return false;
}

export async function sendFlowHandoff(targetApp, payload) {
  const normalized = {
    flowSuite: 1,
    createdAt: new Date().toISOString(),
    ...payload,
  };
  shellNavigator?.(targetApp);
  const listener = handoffListeners.get(targetApp);
  if (listener) {
    await listener(normalized);
    return true;
  }
  const queue = pendingHandoffs.get(targetApp) || [];
  queue.push(normalized);
  pendingHandoffs.set(targetApp, queue);
  return true;
}

export async function openSuiteDocument(appKey, filePath) {
  return sendFlowHandoff(appKey, {
    kind: 'open-file',
    path: filePath,
    source: 'noteflow',
    timestamp: Date.now(),
  });
}

export function startFlowHandoffListener(thisAppOrHandler, maybeHandler) {
  const thisApp = typeof thisAppOrHandler === 'string' ? thisAppOrHandler : 'noteflow';
  const onReceive = typeof thisAppOrHandler === 'function' ? thisAppOrHandler : maybeHandler;
  if (typeof onReceive !== 'function') return () => {};

  handoffListeners.set(thisApp, onReceive);
  const queued = pendingHandoffs.get(thisApp);
  if (queued && queued.length > 0) {
    pendingHandoffs.delete(thisApp);
    Promise.resolve().then(async () => {
      for (const item of queued) {
        await onReceive(item);
      }
    });
  }

  return () => {
    if (handoffListeners.get(thisApp) === onReceive) {
      handoffListeners.delete(thisApp);
    }
  };
}

export function showFlowToast(message, durationMs = 2200) {
  if (!message) return;
  let toastEl = document.getElementById('flow-toast');
  if (!toastEl) {
    toastEl = document.createElement('div');
    toastEl.id = 'flow-toast';
    toastEl.className = 'flow-toast';
    toastEl.setAttribute('role', 'status');
    toastEl.setAttribute('aria-live', 'polite');
    document.body.appendChild(toastEl);
  }
  toastEl.textContent = message;
  toastEl.classList.add('is-visible');
  if (toastTimerId) window.clearTimeout(toastTimerId);
  toastTimerId = window.setTimeout(() => {
    toastEl?.classList.remove('is-visible');
    toastTimerId = 0;
  }, durationMs);
}

export function setActiveFlowDrag(payloadOrGetter) {
  activeFlowDrag = payloadOrGetter || null;
}

export function clearActiveFlowDrag() {
  activeFlowDrag = null;
  flowDragTarget?.clearHover?.();
}

export function getActiveFlowDrag() {
  if (typeof activeFlowDrag === 'function') {
    try {
      return activeFlowDrag();
    } catch {
      return null;
    }
  }
  return activeFlowDrag;
}

export function registerFlowDragTarget(handlers) {
  flowDragTarget = handlers || null;
  return () => {
    if (flowDragTarget === handlers) flowDragTarget = null;
  };
}

export function notifyFlowPointerMove(clientX, clientY, ghostRect = null) {
  flowDragTarget?.updatePointerHover?.(clientX, clientY, ghostRect);
}

export async function tryFlowPointerDrop(clientX, clientY, payload, meta = {}) {
  if (!flowDragTarget?.dropPointerAt) return false;
  return flowDragTarget.dropPointerAt(clientX, clientY, payload, meta);
}

export function attachFlowPointerDrag(
  el,
  getPayload,
  {
    getLabel,
    getPreviewText,
    ghostMode = 'doc',
    ignoreSelector = 'button, input, a, select, textarea',
    onSuppressClick,
    onMoved,
  } = {}
) {
  if (!el || typeof getPayload !== 'function') return () => {};

  const onPointerDown = (e) => {
    if (e.button !== 0 || !e.altKey) return;
    if (ignoreSelector && e.target.closest(ignoreSelector)) return;
    const startX = e.clientX;
    const startY = e.clientY;
    const startedWithAlt = e.altKey;
    let active = false;
    let ghost = null;
    let offsetX = 16;
    let offsetY = 16;
    let originRect = null;

    const cleanup = (keepGhost = false) => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      if (ghost && !keepGhost) {
        ghost.remove();
        ghost = null;
      }
      if (!keepGhost) {
        el.classList.remove('is-flow-source-dragging');
        flowDragTarget?.clearHover?.();
      }
    };

    const onPointerMove = (moveEvent) => {
      if (!active) {
        if (Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) < 8) return;
        active = true;
        el.classList.add('is-flow-source-dragging');
        window.getSelection()?.removeAllRanges();
        const rect = el.getBoundingClientRect();
        originRect = rect;

        if (ghostMode === 'clone') {
          const appClass =
            Array.from(el.closest('.flow-view')?.classList || []).find((c) => c.startsWith('app-')) || '';
          const host = document.createElement('div');
          host.className = `flow-drag-ghost-host${appClass ? ` ${appClass}` : ''}`;
          const cloned = el.cloneNode(true);
          cloned.classList.remove('is-selected', 'is-kbd-selected');
          cloned.classList.add('flow-drag-ghost-card');
          const w = Math.min(280, Math.max(200, Math.round(rect.width)));
          cloned.style.width = `${w}px`;
          host.appendChild(cloned);
          ghost = host;
          offsetX = Math.min(w - 20, Math.max(20, startX - rect.left));
          offsetY = Math.min(80, Math.max(16, startY - rect.top));
        } else {
          ghost = document.createElement('div');
          ghost.className = 'flow-drag-ghost-doc';
          const titleEl = document.createElement('div');
          titleEl.className = 'flow-drag-ghost-doc-title';
          titleEl.textContent = (typeof getLabel === 'function' ? getLabel() : '') || 'Document';
          ghost.appendChild(titleEl);
          const preview = typeof getPreviewText === 'function' ? getPreviewText() : '';
          if (preview) {
            const bodyEl = document.createElement('div');
            bodyEl.className = 'flow-drag-ghost-doc-preview';
            bodyEl.textContent = preview.slice(0, 140);
            ghost.appendChild(bodyEl);
          }
          offsetX = 24;
          offsetY = 18;
        }
        document.body.appendChild(ghost);
      }
      if (ghost) {
        ghost.style.left = `${Math.round(moveEvent.clientX - offsetX)}px`;
        ghost.style.top = `${Math.round(moveEvent.clientY - offsetY)}px`;
      }
      notifyFlowPointerMove(moveEvent.clientX, moveEvent.clientY, ghost?.getBoundingClientRect() || null);
    };

    const onPointerUp = async (upEvent) => {
      const wasActive = active;
      if (!wasActive) {
        cleanup(false);
        return;
      }
      onSuppressClick?.();
      const payload = getPayload();
      if (!payload) {
        cleanup(false);
        return;
      }
      const ghostRef = ghost;
      const ghostRect = ghostRef?.getBoundingClientRect() || null;
      cleanup(true);
      const dropped = await tryFlowPointerDrop(upEvent.clientX, upEvent.clientY, payload, {
        ghostEl: ghostRef,
        ghostRect,
      });
      if (!dropped) flowDragTarget?.clearHover?.();
      if (dropped && (startedWithAlt || upEvent.altKey) && !(upEvent.ctrlKey || upEvent.metaKey)) {
        await onMoved?.();
      }
      if (!dropped && ghostRef) {
        if (originRect) {
          void ghostRef.offsetWidth;
          ghostRef.classList.add('flow-drag-ghost-return');
          requestAnimationFrame(() => {
            ghostRef.style.left = `${Math.round(originRect.left)}px`;
            ghostRef.style.top = `${Math.round(originRect.top)}px`;
            ghostRef.style.transform = 'scale(1) rotate(0deg)';
            ghostRef.style.opacity = '0.2';
          });
          window.setTimeout(() => {
            ghostRef.remove();
            el.classList.remove('is-flow-source-dragging');
          }, 510);
        } else {
          ghostRef.remove();
          el.classList.remove('is-flow-source-dragging');
        }
      } else {
        el.classList.remove('is-flow-source-dragging');
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
  };

  el.addEventListener('pointerdown', onPointerDown);
  return () => el.removeEventListener('pointerdown', onPointerDown);
}

/**
 * Starts a free-floating cross-app drag (used for Alt+drag Move / Alt+Ctrl+drag Copy)
 * that follows the cursor anywhere on screen, outside page/canvas clipping.
 */
export function startExternalFlowDrag({
  startX,
  startY,
  sourceEl = null,
  getLabel,
  getPreviewText,
  previewImgSrc = '',
  getPayload,
  onMoved,
} = {}) {
  if (typeof getPayload !== 'function') return;
  let active = false;
  let ghost = null;
  let badgeEl = null;
  const originRect = sourceEl?.getBoundingClientRect?.() || null;

  const cleanup = (keepGhost = false) => {
    window.removeEventListener('pointermove', onMove, true);
    window.removeEventListener('mousemove', onMove, true);
    window.removeEventListener('pointerup', onUp, true);
    window.removeEventListener('mouseup', onUp, true);
    if (ghost && !keepGhost) {
      ghost.remove();
      ghost = null;
    }
    if (!keepGhost && sourceEl) {
      sourceEl.classList.remove('is-flow-source-dragging');
    }
    if (!keepGhost) {
      flowDragTarget?.clearHover?.();
    }
  };

  const updateBadge = (isCopy) => {
    if (!badgeEl) return;
    badgeEl.textContent = isCopy ? 'Copy' : 'Move';
    badgeEl.classList.toggle('is-copy', isCopy);
  };

  const onMove = (moveEvent) => {
    if (!active) {
      if (Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) < 6) return;
      active = true;
      sourceEl?.classList.add('is-flow-source-dragging');
      window.getSelection()?.removeAllRanges();

      ghost = document.createElement('div');
      ghost.className = 'flow-drag-ghost-doc';
      const headRow = document.createElement('div');
      headRow.className = 'flow-drag-ghost-head';
      const titleEl = document.createElement('div');
      titleEl.className = 'flow-drag-ghost-doc-title';
      titleEl.textContent = (typeof getLabel === 'function' ? getLabel() : '') || 'Send to app';
      badgeEl = document.createElement('span');
      badgeEl.className = 'flow-drag-ghost-mode';
      headRow.append(titleEl, badgeEl);
      ghost.appendChild(headRow);

      if (previewImgSrc) {
        const thumb = document.createElement('img');
        thumb.src = previewImgSrc;
        thumb.className = 'flow-drag-ghost-thumb';
        ghost.appendChild(thumb);
      } else {
        const preview = typeof getPreviewText === 'function' ? getPreviewText() : '';
        if (preview) {
          const bodyEl = document.createElement('div');
          bodyEl.className = 'flow-drag-ghost-doc-preview';
          bodyEl.textContent = preview.slice(0, 140);
          ghost.appendChild(bodyEl);
        }
      }
      document.body.appendChild(ghost);
    }

    updateBadge(Boolean(moveEvent.ctrlKey || moveEvent.metaKey));
    if (ghost) {
      ghost.style.left = `${Math.round(moveEvent.clientX - 24)}px`;
      ghost.style.top = `${Math.round(moveEvent.clientY - 18)}px`;
    }
    notifyFlowPointerMove(moveEvent.clientX, moveEvent.clientY, ghost?.getBoundingClientRect() || null);
  };

  let handledUp = false;
  const onUp = async (upEvent) => {
    if (handledUp) return;
    handledUp = true;
    if (!active) {
      cleanup(false);
      return;
    }
    const payload = getPayload();
    if (!payload) {
      cleanup(false);
      return;
    }
    const ghostRef = ghost;
    const ghostRect = ghostRef?.getBoundingClientRect() || null;
    cleanup(true);

    const dropped = await tryFlowPointerDrop(upEvent.clientX, upEvent.clientY, payload, {
      ghostEl: ghostRef,
      ghostRect,
    });
    if (!dropped) flowDragTarget?.clearHover?.();
    if (dropped) {
      sourceEl?.classList.remove('is-flow-source-dragging');
      if (!(upEvent.ctrlKey || upEvent.metaKey)) {
        await onMoved?.();
      }
    } else if (ghostRef) {
      if (originRect) {
        void ghostRef.offsetWidth;
        ghostRef.classList.add('flow-drag-ghost-return');
        requestAnimationFrame(() => {
          ghostRef.style.left = `${Math.round(originRect.left)}px`;
          ghostRef.style.top = `${Math.round(originRect.top)}px`;
          ghostRef.style.transform = 'scale(1) rotate(0deg)';
          ghostRef.style.opacity = '0.2';
        });
        window.setTimeout(() => {
          ghostRef.remove();
          sourceEl?.classList.remove('is-flow-source-dragging');
        }, 510);
      } else {
        ghostRef.remove();
        sourceEl?.classList.remove('is-flow-source-dragging');
      }
    }
  };

  window.addEventListener('pointermove', onMove, true);
  window.addEventListener('mousemove', onMove, true);
  window.addEventListener('pointerup', onUp, true);
  window.addEventListener('mouseup', onUp, true);
}

/**
 * Enables Alt+dragging highlighted text or content images from any open app onto the floating app bar.
 * Alt+drag moves (cuts from source); Alt+Ctrl+drag copies.
 */
export function initFlowSelectionDrag({ getActiveView } = {}) {
  const onPointerDown = (e) => {
    if (e.button !== 0 || !e.altKey) return;
    const activeView = getActiveView?.();
    if (!activeView || activeView === 'dashboard') return;
    if (e.target.closest('button, select, .flow-app-switcher, .flow-qs-modal, .nf-card, .tf-task-card, .word-shape')) {
      return;
    }

    // 1. Content image (>= 28x28)
    const imgEl = e.target.closest('img');
    if (
      imgEl &&
      imgEl.src &&
      !imgEl.closest('.brand, .app-card') &&
      imgEl.getBoundingClientRect().width >= 28 &&
      imgEl.getBoundingClientRect().height >= 28
    ) {
      e.preventDefault();
      e.stopPropagation();
      startExternalFlowDrag({
        startX: e.clientX,
        startY: e.clientY,
        sourceEl: imgEl,
        getLabel: () => imgEl.alt || 'Image',
        previewImgSrc: imgEl.src,
        getPayload: () => ({
          sourceApp: activeView,
          kind: 'image',
          title: imgEl.alt || 'Image',
          src: imgEl.src,
          text: imgEl.alt || 'Image',
        }),
        onMoved: () => {
          if (imgEl.isConnected && imgEl.closest('[contenteditable="true"]')) {
            imgEl.remove();
          }
        },
      });
      return;
    }

    // 2. Highlighted text in textarea/input or contenteditable/DOM
    let selectedText = '';
    let selectedHtml = '';
    let savedRange = null;
    const textField = e.target.closest('textarea, input[type="text"]');
    if (textField && textField.selectionStart !== textField.selectionEnd) {
      selectedText = textField.value.slice(textField.selectionStart, textField.selectionEnd).trim();
    } else {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) return;
      selectedText = sel.toString().trim();
      if (!selectedText) return;
      savedRange = sel.getRangeAt(0).cloneRange();
      const div = document.createElement('div');
      div.appendChild(savedRange.cloneContents());
      selectedHtml = div.innerHTML || '';
      if (!selectedText.includes('\n')) {
        const clone = div.cloneNode(true);
        clone.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
        clone.querySelectorAll('p, div, li, h1, h2, h3, h4, blockquote, tr').forEach((blk) => {
          blk.append('\n');
        });
        const extracted = (clone.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
        if (extracted) selectedText = extracted;
      }
    }
    if (!selectedText) return;

    e.preventDefault();
    e.stopPropagation();
    const firstLine = selectedText.split(/\r?\n/)[0].trim().slice(0, 48) || 'Selected Text';
    startExternalFlowDrag({
      startX: e.clientX,
      startY: e.clientY,
      getLabel: () => firstLine,
      getPreviewText: () => selectedText,
      getPayload: () => ({
        sourceApp: activeView,
        kind: 'text',
        fromSelection: true,
        title: firstLine,
        text: selectedText,
        markdown: selectedText,
        html: selectedHtml,
      }),
      onMoved: () => {
        if (textField) {
          const s = textField.selectionStart;
          const end = textField.selectionEnd;
          textField.value = textField.value.slice(0, s) + textField.value.slice(end);
          textField.dispatchEvent(new Event('input', { bubbles: true }));
        } else if (savedRange) {
          const anchorNode = savedRange.commonAncestorContainer;
          const anchorEl = anchorNode?.nodeType === 1 ? anchorNode : anchorNode?.parentElement;
          const editable = anchorEl?.closest?.('[contenteditable="true"]');
          if (editable) {
            savedRange.deleteContents();
            editable.dispatchEvent(new Event('input', { bubbles: true }));
          }
        }
      },
    });
  };

  document.addEventListener('pointerdown', onPointerDown, true);
  return () => document.removeEventListener('pointerdown', onPointerDown, true);
}

export function resolveHandoffForTarget(sourcePayload, targetApp) {
  if (!sourcePayload || !targetApp) return null;
  if (sourcePayload.kind === 'image' && sourcePayload.src) {
    if (targetApp === 'taskflow') {
      return {
        kind: 'from-noteflow',
        noteId: sourcePayload.noteId || '',
        title: sourcePayload.title || 'Image Task',
        markdown: sourcePayload.text || sourcePayload.title || 'Image',
      };
    }
    return {
      kind: 'image',
      src: sourcePayload.src,
      title: sourcePayload.title || 'Image',
    };
  }
  if (targetApp === 'taskflow') {
    if (sourcePayload.kind === 'from-noteflow') return sourcePayload;
    return {
      kind: 'from-noteflow',
      noteId: sourcePayload.noteId || '',
      title: sourcePayload.title || 'Imported Item',
      markdown: sourcePayload.markdown || sourcePayload.text || '',
    };
  }
  if (targetApp === 'boardflow') {
    if (sourcePayload.kind === 'shapes' || Array.isArray(sourcePayload.shapes)) {
      return {
        kind: 'shapes',
        shapes: sourcePayload.shapes,
      };
    }
    return {
      kind: 'text',
      text: sourcePayload.text || sourcePayload.title || '',
    };
  }
  if (targetApp === 'wordflow') {
    if (sourcePayload.kind === 'shapes') {
      return sourcePayload;
    }
    return {
      kind: 'text',
      text: sourcePayload.text || sourcePayload.markdown || sourcePayload.title || '',
      html: sourcePayload.html || '',
    };
  }
  if (targetApp === 'noteflow') {
    if (sourcePayload.kind === 'shapes' && !sourcePayload.text) {
      return sourcePayload;
    }
    return {
      kind: 'text',
      title: sourcePayload.title || 'Imported Note',
      text: sourcePayload.text || sourcePayload.markdown || '',
      html: sourcePayload.html || '',
    };
  }
  return sourcePayload;
}
