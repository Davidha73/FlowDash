/**
 * Keep-alive view manager for the Flow Suite host shell.
 * Keeps mounted app views in the DOM when switching so zoom, scroll positions,
 * and undo history are preserved across navigation.
 */
export function createViewManager({ onViewChange } = {}) {
  const views = new Map();
  const scrollSnapshots = new Map();
  let activeViewKey = 'dashboard';

  function saveScrollPositions(viewKey) {
    const entry = views.get(viewKey);
    if (!entry?.el) return;
    const positions = [];
    const scrollables = entry.el.querySelectorAll('.workspace, .notes-main, .nf-main, .tf-dashboard-view, .tf-kanban-board, .board-canvas-wrap, .editor-scroll');
    scrollables.forEach((node, idx) => {
      positions.push({ idx, top: node.scrollTop, left: node.scrollLeft });
    });
    scrollSnapshots.set(viewKey, positions);
  }

  function restoreScrollPositions(viewKey) {
    const entry = views.get(viewKey);
    const positions = scrollSnapshots.get(viewKey);
    if (!entry?.el || !positions?.length) return;
    const scrollables = entry.el.querySelectorAll('.workspace, .notes-main, .nf-main, .tf-dashboard-view, .tf-kanban-board, .board-canvas-wrap, .editor-scroll');
    requestAnimationFrame(() => {
      positions.forEach(({ idx, top, left }) => {
        const node = scrollables[idx];
        if (node) {
          node.scrollTop = top;
          node.scrollLeft = left;
        }
      });
    });
  }

  function registerView(key, { el, mount } = {}) {
    if (!key || !el) return;
    views.set(key, {
      el,
      mount: typeof mount === 'function' ? mount : null,
      mounted: key === 'dashboard',
      instance: null,
      mountPromise: null,
    });
  }

  async function ensureMounted(key) {
    const entry = views.get(key);
    if (!entry) return null;
    if (entry.mounted) return entry.instance;
    if (entry.mountPromise) return entry.mountPromise;
    if (!entry.mount) {
      entry.mounted = true;
      return null;
    }
    entry.mountPromise = Promise.resolve(entry.mount(entry.el))
      .then((inst) => {
        entry.instance = inst || null;
        entry.mounted = true;
        entry.mountPromise = null;
        return entry.instance;
      })
      .catch((err) => {
        entry.mountPromise = null;
        console.error(`Failed to mount view "${key}":`, err);
        throw err;
      });
    return entry.mountPromise;
  }

  async function switchTo(key) {
    if (!views.has(key)) return null;
    if (activeViewKey && activeViewKey !== key) {
      saveScrollPositions(activeViewKey);
    }

    for (const [viewKey, entry] of views.entries()) {
      const isTarget = viewKey === key;
      entry.el.hidden = !isTarget;
      entry.el.classList.toggle('is-active', isTarget);
    }

    activeViewKey = key;
    const instance = await ensureMounted(key);
    restoreScrollPositions(key);
    instance?.onActivate?.();
    onViewChange?.(key, getRunningStates());
    return instance;
  }

  function getRunningStates() {
    return {
      wordflow: Boolean(views.get('wordflow')?.mounted),
      boardflow: Boolean(views.get('boardflow')?.mounted),
      noteflow: Boolean(views.get('noteflow')?.mounted),
      taskflow: Boolean(views.get('taskflow')?.mounted),
    };
  }

  function closeView(key) {
    const entry = views.get(key);
    if (!entry || key === 'dashboard') return;
    entry.instance?.destroy?.();
    entry.instance = null;
    entry.mounted = false;
    entry.el.innerHTML = '';
    scrollSnapshots.delete(key);
    if (activeViewKey === key) {
      switchTo('dashboard');
    } else {
      onViewChange?.(activeViewKey, getRunningStates());
    }
  }

  return {
    registerView,
    ensureMounted,
    switchTo,
    closeView,
    getActiveView: () => activeViewKey,
    getRunningStates,
  };
}
