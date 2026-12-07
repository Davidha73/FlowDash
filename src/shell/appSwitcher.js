import { createIconPlaceholder, initIcons } from '../shared/icons.js';
import {
  clearActiveFlowDrag,
  getActiveFlowDrag,
  registerFlowDragTarget,
  resolveHandoffForTarget,
  sendFlowHandoff,
  showFlowToast,
} from '../shared/flowLink.js';

const APP_META = [
  { key: 'wordflow', label: 'WordFlow', desc: 'Documents & reports' },
  { key: 'boardflow', label: 'BoardFlow', desc: 'Whiteboard & diagrams' },
  { key: 'noteflow', label: 'NoteFlow', desc: 'Notebooks & Markdown' },
  { key: 'taskflow', label: 'TaskFlow', desc: 'Projects & Kanban' },
];

/**
 * Shell-level open-app switcher:
 * 1) Floating pill visible inside open apps for 1-click switching/closing.
 * 2) Keyboard quick-switcher modal (Ctrl+K / Ctrl+Tab) across open & closed apps.
 */
export function createAppSwitcher({
  appIcons = {},
  onSwitch,
  onClose,
  getActiveView,
  getRunningStates,
} = {}) {
  const pillEl = document.getElementById('flow-app-switcher');
  const pillListEl = document.getElementById('flow-switcher-list');
  const pillDashBtn = document.getElementById('flow-switcher-dashboard');
  const pillModalBtn = document.getElementById('flow-switcher-palette');
  const pillCollapseBtn = document.getElementById('flow-switcher-collapse');

  let isCollapsed = false;
  let autoExpandedForDrag = false;

  const backdropEl = document.getElementById('flow-quick-switcher-backdrop');
  const modalEl = document.getElementById('flow-quick-switcher');
  const searchInputEl = document.getElementById('flow-quick-switcher-input');
  const resultsEl = document.getElementById('flow-quick-switcher-results');

  let selectedIndex = 0;
  let renderedItems = [];

  function getItems(query = '') {
    const running = getRunningStates?.() || {};
    const active = getActiveView?.() || 'dashboard';
    const q = query.trim().toLowerCase();

    const openApps = [];
    const closedApps = [];

    for (const app of APP_META) {
      const isOpen = Boolean(running[app.key]);
      const entry = {
        key: app.key,
        label: app.label,
        desc: app.desc,
        icon: appIcons[app.key] || '',
        isOpen,
        isActive: active === app.key,
      };
      if (isOpen) openApps.push(entry);
      else closedApps.push(entry);
    }

    // Order open apps with non-active first when opened via Ctrl+Tab/Ctrl+K for fast toggling
    openApps.sort((a, b) => Number(a.isActive) - Number(b.isActive));

    const dashboardItem = {
      key: 'dashboard',
      label: 'Dashboard',
      desc: 'FlowSuite Home',
      lucide: 'layout-dashboard',
      isOpen: true,
      isActive: active === 'dashboard',
      isDashboard: true,
    };

    const all = [...openApps, dashboardItem, ...closedApps];
    if (!q) return all;
    return all.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.desc.toLowerCase().includes(q) ||
        item.key.toLowerCase().includes(q)
    );
  }

  function renderPill(activeView, runningStates) {
    if (!pillEl || !pillListEl) return;
    const isDashboard = !activeView || activeView === 'dashboard';
    pillEl.hidden = isDashboard;
    if (isDashboard) return;

    pillListEl.innerHTML = '';
    const running = runningStates || {};

    for (const app of APP_META) {
      if (!running[app.key]) continue;
      const isActive = activeView === app.key;

      const itemWrap = document.createElement('div');
      itemWrap.className = 'flow-switcher-item';
      itemWrap.dataset.app = app.key;
      if (isActive) itemWrap.classList.add('is-active');

      if (!isActive) {
        itemWrap.addEventListener('dragover', (e) => {
          const hasDrag =
            Boolean(getActiveFlowDrag()) ||
            Array.from(e.dataTransfer?.types || []).includes('application/x-flowsuite-handoff');
          if (!hasDrag) return;
          e.preventDefault();
          if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
          itemWrap.classList.add('is-drop-target');
        });
        itemWrap.addEventListener('dragleave', (e) => {
          if (!itemWrap.contains(e.relatedTarget)) {
            itemWrap.classList.remove('is-drop-target');
          }
        });
        itemWrap.addEventListener('drop', async (e) => {
          itemWrap.classList.remove('is-drop-target');
          let payload = getActiveFlowDrag();
          if (!payload && e.dataTransfer) {
            const raw = e.dataTransfer.getData('application/x-flowsuite-handoff');
            if (raw) {
              try {
                payload = JSON.parse(raw);
              } catch {
                payload = null;
              }
            }
          }
          clearActiveFlowDrag();
          if (!payload) return;
          e.preventDefault();
          const resolved = resolveHandoffForTarget(payload, app.key);
          if (!resolved) return;
          try {
            await sendFlowHandoff(app.key, resolved);
            showFlowToast(`Sent to ${app.label}`);
          } catch {
            showFlowToast(`Could not send to ${app.label}`);
          }
        });
      }

      const switchBtn = document.createElement('button');
      switchBtn.type = 'button';
      switchBtn.className = 'flow-switcher-app-btn';
      switchBtn.title = isActive ? `${app.label} (Active)` : `Switch to ${app.label}`;
      switchBtn.setAttribute('aria-label', `Switch to ${app.label}`);
      if (isActive) switchBtn.setAttribute('aria-current', 'page');

      if (appIcons[app.key]) {
        const img = document.createElement('img');
        img.className = 'flow-switcher-app-icon';
        img.src = appIcons[app.key];
        img.alt = '';
        img.setAttribute('aria-hidden', 'true');
        switchBtn.appendChild(img);
      }

      const nameSpan = document.createElement('span');
      nameSpan.className = 'flow-switcher-app-label';
      nameSpan.textContent = app.label;
      switchBtn.appendChild(nameSpan);

      switchBtn.addEventListener('click', () => {
        if (!isActive) onSwitch?.(app.key);
      });

      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'flow-switcher-close-btn';
      closeBtn.title = `Close ${app.label}`;
      closeBtn.setAttribute('aria-label', `Close ${app.label}`);
      closeBtn.appendChild(createIconPlaceholder('x', 'lucide-xs'));
      closeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        onClose?.(app.key);
      });

      itemWrap.append(switchBtn, closeBtn);
      pillListEl.appendChild(itemWrap);
    }

    initIcons(pillListEl);
  }

  function renderModalList() {
    if (!resultsEl) return;
    const query = searchInputEl?.value || '';
    renderedItems = getItems(query);
    if (selectedIndex >= renderedItems.length) {
      selectedIndex = Math.max(0, renderedItems.length - 1);
    }

    resultsEl.innerHTML = '';
    if (renderedItems.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'flow-qs-empty';
      empty.textContent = 'No matching apps';
      resultsEl.appendChild(empty);
      return;
    }

    renderedItems.forEach((item, idx) => {
      const row = document.createElement('div');
      row.className = 'flow-qs-row';
      if (idx === selectedIndex) row.classList.add('is-selected');
      if (item.isActive) row.classList.add('is-active');
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', idx === selectedIndex ? 'true' : 'false');

      const mainBtn = document.createElement('button');
      mainBtn.type = 'button';
      mainBtn.className = 'flow-qs-item-btn';
      mainBtn.addEventListener('mouseenter', () => {
        selectedIndex = idx;
        updateSelectionHighlight();
      });
      mainBtn.addEventListener('click', () => {
        closeModal();
        onSwitch?.(item.key);
      });

      if (item.icon) {
        const img = document.createElement('img');
        img.className = 'flow-qs-icon';
        img.src = item.icon;
        img.alt = '';
        img.setAttribute('aria-hidden', 'true');
        mainBtn.appendChild(img);
      } else if (item.lucide) {
        const iconWrap = document.createElement('span');
        iconWrap.className = 'flow-qs-lucide-wrap';
        iconWrap.appendChild(createIconPlaceholder(item.lucide, 'lucide-sm'));
        mainBtn.appendChild(iconWrap);
      }

      const textWrap = document.createElement('span');
      textWrap.className = 'flow-qs-text';
      const titleEl = document.createElement('span');
      titleEl.className = 'flow-qs-title';
      titleEl.textContent = item.label;
      const descEl = document.createElement('span');
      descEl.className = 'flow-qs-desc';
      descEl.textContent = item.desc;
      textWrap.append(titleEl, descEl);
      mainBtn.appendChild(textWrap);

      const badge = document.createElement('span');
      badge.className = 'flow-qs-badge';
      if (item.isActive) {
        badge.classList.add('is-active');
        badge.textContent = 'Active';
      } else if (item.isOpen && !item.isDashboard) {
        badge.classList.add('is-open');
        badge.textContent = 'Open';
      } else if (!item.isDashboard) {
        badge.textContent = 'Launch';
      }
      if (badge.textContent) mainBtn.appendChild(badge);

      row.appendChild(mainBtn);

      if (item.isOpen && !item.isDashboard) {
        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'flow-qs-close-btn';
        closeBtn.title = `Close ${item.label}`;
        closeBtn.setAttribute('aria-label', `Close ${item.label}`);
        closeBtn.appendChild(createIconPlaceholder('x', 'lucide-xs'));
        closeBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          onClose?.(item.key);
          renderModalList();
        });
        row.appendChild(closeBtn);
      }

      resultsEl.appendChild(row);
    });

    initIcons(resultsEl);
  }

  function updateSelectionHighlight() {
    if (!resultsEl) return;
    const rows = resultsEl.querySelectorAll('.flow-qs-row');
    rows.forEach((row, idx) => {
      const isSel = idx === selectedIndex;
      row.classList.toggle('is-selected', isSel);
      row.setAttribute('aria-selected', isSel ? 'true' : 'false');
      if (isSel) row.scrollIntoView({ block: 'nearest' });
    });
  }

  function isModalOpen() {
    return Boolean(modalEl?.classList.contains('is-open'));
  }

  function openModal() {
    if (!modalEl || !backdropEl) return;
    selectedIndex = 0;
    if (searchInputEl) searchInputEl.value = '';
    renderModalList();
    backdropEl.classList.add('is-open');
    modalEl.classList.add('is-open');
    backdropEl.setAttribute('aria-hidden', 'false');
    modalEl.setAttribute('aria-hidden', 'false');
    requestAnimationFrame(() => searchInputEl?.focus());
  }

  function closeModal() {
    if (!modalEl || !backdropEl) return;
    backdropEl.classList.remove('is-open');
    modalEl.classList.remove('is-open');
    backdropEl.setAttribute('aria-hidden', 'true');
    modalEl.setAttribute('aria-hidden', 'true');
  }

  function stepSelection(delta) {
    if (renderedItems.length === 0) return;
    selectedIndex = (selectedIndex + delta + renderedItems.length) % renderedItems.length;
    updateSelectionHighlight();
  }

  function applyCollapsedState(collapsed) {
    if (!pillEl) return;
    pillEl.classList.toggle('is-collapsed', collapsed);
    if (pillCollapseBtn) {
      pillCollapseBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
      pillCollapseBtn.title = collapsed ? 'Expand app bar' : 'Collapse app bar';
      pillCollapseBtn.setAttribute('aria-label', collapsed ? 'Expand app bar' : 'Collapse app bar');
    }
  }

  pillDashBtn?.addEventListener('click', () => onSwitch?.('dashboard'));
  pillModalBtn?.addEventListener('click', () => openModal());
  pillCollapseBtn?.addEventListener('click', () => {
    isCollapsed = !isCollapsed;
    autoExpandedForDrag = false;
    applyCollapsedState(isCollapsed);
  });
  backdropEl?.addEventListener('click', () => closeModal());

  searchInputEl?.addEventListener('input', () => {
    selectedIndex = 0;
    renderModalList();
  });

  function handleGlobalKeyDown(e) {
    const isModK = (e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k';

    if (isModK) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      if (isModalOpen()) closeModal();
      else openModal();
      return;
    }

    if (!isModalOpen()) return;

    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      closeModal();
    } else if (e.key === 'ArrowDown' || (e.key === 'Tab' && !e.shiftKey)) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      stepSelection(1);
    } else if (e.key === 'ArrowUp' || (e.key === 'Tab' && e.shiftKey)) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      stepSelection(-1);
    } else if (e.key === 'Enter') {
      const target = renderedItems[selectedIndex];
      if (target) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        closeModal();
        onSwitch?.(target.key);
      }
    }
  }

  window.addEventListener('keydown', handleGlobalKeyDown, true);

  function findPointerTargetItem(clientX, clientY, ghostRect = null) {
    if (!pillEl || pillEl.hidden || !pillListEl) return null;
    const items = Array.from(pillListEl.querySelectorAll('.flow-switcher-item:not(.is-active)'));
    if (items.length === 0) return null;

    // 1. Generous cursor hit-test (extends 22px above pill and 12px below)
    for (const item of items) {
      const rect = item.getBoundingClientRect();
      if (
        clientX >= rect.left - 6 &&
        clientX <= rect.right + 6 &&
        clientY >= rect.top - 22 &&
        clientY <= rect.bottom + 12
      ) {
        return item;
      }
    }

    // 2. Bottom-of-card hit-test: if the dragged card's bottom edge reaches the pill bar
    if (ghostRect) {
      const pillRect = pillEl.getBoundingClientRect();
      if (ghostRect.bottom >= pillRect.top - 16 && ghostRect.top <= pillRect.bottom + 12) {
        const probeX = clientX >= pillRect.left && clientX <= pillRect.right
          ? clientX
          : (ghostRect.left + ghostRect.right) / 2;
        for (const item of items) {
          const rect = item.getBoundingClientRect();
          if (probeX >= rect.left - 6 && probeX <= rect.right + 6) {
            return item;
          }
        }
      }
    }

    return null;
  }

  function clearPointerHover() {
    pillEl?.classList.remove('is-flow-dragging');
    if (autoExpandedForDrag) {
      autoExpandedForDrag = false;
      applyCollapsedState(isCollapsed);
    }
    pillListEl?.querySelectorAll('.flow-switcher-item.is-drop-target').forEach((el) => {
      el.classList.remove('is-drop-target');
    });
  }

  const unregisterDragTarget = registerFlowDragTarget({
    updatePointerHover(clientX, clientY, ghostRect = null) {
      pillEl?.classList.remove('is-flow-dragging');
      pillListEl?.querySelectorAll('.flow-switcher-item.is-drop-target').forEach((el) => {
        el.classList.remove('is-drop-target');
      });
      if (pillEl && !pillEl.hidden) {
        if (isCollapsed && !autoExpandedForDrag) {
          const pRect = pillEl.getBoundingClientRect();
          const nearCollapsed =
            (clientX >= pRect.left - 44 && clientX <= pRect.right + 14 && clientY >= pRect.top - 30 && clientY <= pRect.bottom + 14) ||
            Boolean(ghostRect && ghostRect.bottom >= pRect.top - 24 && ghostRect.right >= pRect.left - 24);
          if (nearCollapsed) {
            autoExpandedForDrag = true;
            applyCollapsedState(false);
          }
        }
        pillEl.classList.add('is-flow-dragging');
      }
      const target = findPointerTargetItem(clientX, clientY, ghostRect);
      target?.classList.add('is-drop-target');
    },
    clearHover: clearPointerHover,
    async dropPointerAt(clientX, clientY, payload, { ghostEl, ghostRect } = {}) {
      const target = findPointerTargetItem(clientX, clientY, ghostRect);
      clearPointerHover();
      if (!target || !payload) return false;
      const appKey = target.dataset.app;
      if (!appKey) return false;
      const appMeta = APP_META.find((a) => a.key === appKey);
      const resolved = resolveHandoffForTarget(payload, appKey);
      if (!resolved) return false;

      // macOS Dock bounce on target pill item
      target.classList.remove('is-drop-accepted');
      void target.offsetWidth;
      target.classList.add('is-drop-accepted');
      target.addEventListener('animationend', () => target.classList.remove('is-drop-accepted'), {
        once: true,
      });

      // macOS shrink-into-icon absorb animation on the dragged ghost
      if (ghostEl) {
        const targetRect = target.getBoundingClientRect();
        const ghostRect = ghostEl.getBoundingClientRect();
        if (ghostEl.parentElement !== document.body) {
          document.body.appendChild(ghostEl);
        }
        ghostEl.style.left = `${Math.round(ghostRect.left)}px`;
        ghostEl.style.top = `${Math.round(ghostRect.top)}px`;
        ghostEl.style.transformOrigin = 'center center';
        void ghostEl.offsetWidth;
        ghostEl.classList.add('flow-drag-ghost-absorb');
        const destX = targetRect.left + targetRect.width / 2 - ghostRect.width / 2;
        const destY = targetRect.top + targetRect.height / 2 - ghostRect.height / 2;
        requestAnimationFrame(() => {
          ghostEl.style.left = `${Math.round(destX)}px`;
          ghostEl.style.top = `${Math.round(destY)}px`;
          ghostEl.style.transform = 'scale(0.14)';
          ghostEl.style.opacity = '0';
        });
        window.setTimeout(() => ghostEl.remove(), 290);
      }

      await new Promise((resolve) => window.setTimeout(resolve, ghostEl ? 210 : 0));

      try {
        await sendFlowHandoff(appKey, resolved);
        showFlowToast(`Sent to ${appMeta?.label || appKey}`);
        return true;
      } catch {
        showFlowToast(`Could not send to ${appMeta?.label || appKey}`);
        return false;
      }
    },
  });

  return {
    sync(activeView, runningStates) {
      renderPill(activeView, runningStates);
      if (isModalOpen()) renderModalList();
    },
    openModal,
    closeModal,
    isModalOpen,
    destroy() {
      window.removeEventListener('keydown', handleGlobalKeyDown, true);
      unregisterDragTarget();
    },
  };
}
