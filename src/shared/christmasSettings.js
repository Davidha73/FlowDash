import { createIconPlaceholder } from './icons.js';
import { getSettingsSnapshot, saveSettings } from './settingsStore.js';
import { onSharedSettingsChange } from './settingsSync.js';

let activeController = null;
let unsubscribeSync = null;
let pendingBlizzardTimer = 0;

export function registerChristmasSnowController(controller) {
  activeController = controller || null;
  if (unsubscribeSync) {
    unsubscribeSync();
    unsubscribeSync = null;
  }
  if (!activeController) return;

  unsubscribeSync = onSharedSettingsChange((patch) => {
    if (!patch || typeof patch !== 'object') return;
    if (typeof patch.snowEnabled === 'boolean') {
      activeController?.setSnowEnabled?.(patch.snowEnabled);
    }
    if (typeof patch.blizzardEnabled === 'boolean') {
      activeController?.setBlizzardEnabled?.(patch.blizzardEnabled);
    }
  });
}

export function scheduleChristmasBlizzard() {
  if (pendingBlizzardTimer) {
    window.clearTimeout(pendingBlizzardTimer);
  }
  pendingBlizzardTimer = window.setTimeout(() => {
    pendingBlizzardTimer = 0;
    activeController?.triggerBlizzard?.();
  }, 3000);
}

/**
 * Injects the Christmas Animations section into two-pane app drawers
 * (WordFlow, BoardFlow) before upgradeSettingsDrawerToTwoPane groups sections.
 */
export function injectChristmasSettingsIntoDrawer(drawerEl, oldBody) {
  if (!drawerEl || !oldBody) return;
  if (oldBody.querySelector('#settings-christmas-snow, [data-christmas-snow]')) return;

  const header = document.createElement('div');
  header.className = 'settings-section-header';
  header.textContent = 'Christmas Animations';

  const snowRow = document.createElement('div');
  snowRow.className = 'settings-row';
  const snowLabel = document.createElement('label');
  snowLabel.className = 'settings-label';
  snowLabel.textContent = 'Snow Animation';
  const snowInput = document.createElement('input');
  snowInput.type = 'checkbox';
  snowInput.className = 'settings-switch';
  snowInput.dataset.christmasSnow = 'true';
  snowRow.append(snowLabel, snowInput);

  const blizzardRow = document.createElement('div');
  blizzardRow.className = 'settings-row';
  const blizzardLabel = document.createElement('label');
  blizzardLabel.className = 'settings-label';
  blizzardLabel.textContent = 'Blizzard Animation';
  const blizzardInput = document.createElement('input');
  blizzardInput.type = 'checkbox';
  blizzardInput.className = 'settings-switch';
  blizzardInput.dataset.christmasBlizzard = 'true';
  blizzardRow.append(blizzardLabel, blizzardInput);

  const triggerRow = document.createElement('div');
  triggerRow.className = 'settings-row';
  const triggerLabel = document.createElement('span');
  triggerLabel.className = 'settings-label';
  triggerLabel.textContent = 'Test Blizzard';
  const triggerBtn = document.createElement('button');
  triggerBtn.type = 'button';
  triggerBtn.className = 'settings-action-btn';
  triggerBtn.textContent = 'Trigger Blizzard';
  triggerRow.append(triggerLabel, triggerBtn);

  oldBody.append(header, snowRow, blizzardRow, triggerRow);

  function sync() {
    const s = getSettingsSnapshot();
    snowInput.checked = s.snowEnabled !== false;
    blizzardInput.checked = s.blizzardEnabled !== false;
  }

  sync();
  onSharedSettingsChange((patch) => {
    if (typeof patch?.snowEnabled === 'boolean') snowInput.checked = patch.snowEnabled;
    if (typeof patch?.blizzardEnabled === 'boolean') blizzardInput.checked = patch.blizzardEnabled;
  });

  const observer = new MutationObserver(() => {
    if (drawerEl.classList.contains('is-open')) sync();
  });
  observer.observe(drawerEl, { attributes: true, attributeFilter: ['class'] });

  snowInput.addEventListener('change', () => {
    saveSettings({ snowEnabled: snowInput.checked });
  });
  blizzardInput.addEventListener('change', () => {
    saveSettings({ blizzardEnabled: blizzardInput.checked });
  });
  triggerBtn.addEventListener('click', () => {
    const closeBtn = drawerEl.querySelector('.btn-close-settings, .settings-close-btn');
    if (closeBtn) {
      closeBtn.click();
    } else {
      drawerEl.classList.remove('is-open');
    }
    scheduleChristmasBlizzard();
  });
}

/**
 * Attaches a Christmas Animations nav item & section to overlay-style
 * settings modals (NoteFlow, TaskFlow) before nav items are queried.
 */
export function attachChristmasSettingsToOverlay(overlayEl, { prefix = 'app', closeOverlay } = {}) {
  if (!overlayEl) return;
  const navEl = overlayEl.querySelector('.settings-nav');
  const sectionsEl = overlayEl.querySelector('.settings-sections');
  if (!navEl || !sectionsEl) return;
  if (sectionsEl.querySelector(`#${prefix}-settings-section-christmas`)) return;

  const navBtn = document.createElement('button');
  navBtn.type = 'button';
  navBtn.className = 'settings-nav-item';
  navBtn.dataset.section = 'christmas';
  navBtn.appendChild(createIconPlaceholder('snowflake'));
  const navLabel = document.createElement('span');
  navLabel.textContent = 'Christmas Animations';
  navBtn.appendChild(navLabel);
  navEl.appendChild(navBtn);

  const section = document.createElement('div');
  section.id = `${prefix}-settings-section-christmas`;
  section.className = 'settings-section';

  const snowRow = document.createElement('div');
  snowRow.className = 'setting-row';
  const snowInfo = document.createElement('div');
  snowInfo.className = 'setting-info';
  snowInfo.innerHTML =
    '<div class="setting-label">Snow Animation</div><div class="setting-desc">Show falling snow and status-bar snowdrift during December.</div>';
  const snowSwitch = document.createElement('label');
  snowSwitch.className = 'switch';
  const snowInput = document.createElement('input');
  snowInput.type = 'checkbox';
  snowInput.id = `${prefix}-setting-christmas-snow`;
  const snowSlider = document.createElement('span');
  snowSlider.className = 'switch-slider';
  snowSwitch.append(snowInput, snowSlider);
  snowRow.append(snowInfo, snowSwitch);

  const blizzardRow = document.createElement('div');
  blizzardRow.className = 'setting-row';
  blizzardRow.innerHTML =
    '<div class="setting-info"><div class="setting-label">Blizzard Animation</div><div class="setting-desc">Randomly intensify snowfall into a brief blizzard every 15–20 minutes.</div></div>';
  const blizzardSwitch = document.createElement('label');
  blizzardSwitch.className = 'switch';
  const blizzardInput = document.createElement('input');
  blizzardInput.type = 'checkbox';
  blizzardInput.id = `${prefix}-setting-christmas-blizzard`;
  const blizzardSlider = document.createElement('span');
  blizzardSlider.className = 'switch-slider';
  blizzardSwitch.append(blizzardInput, blizzardSlider);
  blizzardRow.appendChild(blizzardSwitch);

  const triggerRow = document.createElement('div');
  triggerRow.className = 'setting-row';
  triggerRow.innerHTML =
    '<div class="setting-info"><div class="setting-label">Test Blizzard</div><div class="setting-desc">Close settings, wait 3 seconds, and trigger a blizzard.</div></div>';
  const triggerBtn = document.createElement('button');
  triggerBtn.type = 'button';
  triggerBtn.className = 'btn-secondary';
  triggerBtn.id = `${prefix}-btn-trigger-blizzard`;
  triggerBtn.textContent = 'Trigger Blizzard';
  triggerRow.appendChild(triggerBtn);

  section.append(snowRow, blizzardRow, triggerRow);
  sectionsEl.appendChild(section);

  function sync() {
    const s = getSettingsSnapshot();
    snowInput.checked = s.snowEnabled !== false;
    blizzardInput.checked = s.blizzardEnabled !== false;
  }

  sync();
  onSharedSettingsChange((patch) => {
    if (typeof patch?.snowEnabled === 'boolean') snowInput.checked = patch.snowEnabled;
    if (typeof patch?.blizzardEnabled === 'boolean') blizzardInput.checked = patch.blizzardEnabled;
  });

  snowInput.addEventListener('change', () => {
    saveSettings({ snowEnabled: snowInput.checked });
  });
  blizzardInput.addEventListener('change', () => {
    saveSettings({ blizzardEnabled: blizzardInput.checked });
  });
  triggerBtn.addEventListener('click', () => {
    closeOverlay?.();
    scheduleChristmasBlizzard();
  });
}
