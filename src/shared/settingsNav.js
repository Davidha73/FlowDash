import { createIconPlaceholder, initIcons } from './icons.js';
import { injectChristmasSettingsIntoDrawer } from './christmasSettings.js';

const DEFAULT_SECTION_ICONS = [
  { match: /file|save|storage/i, icon: 'folder-open' },
  { match: /doc|font|page|text/i, icon: 'file-text' },
  { match: /canvas|view|grid|zoom/i, icon: 'sliders-horizontal' },
  { match: /spell|dict|lang/i, icon: 'book' },
  { match: /appear|theme|startup|workspace/i, icon: 'sun' },
  { match: /christmas|snow/i, icon: 'snowflake' },
];

function pickSectionIcon(label, overrides = {}) {
  for (const [key, icon] of Object.entries(overrides)) {
    if (label.toLowerCase().includes(key.toLowerCase())) return icon;
  }
  const found = DEFAULT_SECTION_ICONS.find((entry) => entry.match.test(label));
  return found ? found.icon : 'sliders-horizontal';
}

/**
 * Upgrades a single-pane settings drawer (with .settings-section-header dividers)
 * into FlowSuite's standard two-pane sidebar + content modal layout.
 */
export function upgradeSettingsDrawerToTwoPane(
  drawerEl,
  { heading = 'Preferences', sectionIcons = {} } = {}
) {
  if (!drawerEl || drawerEl.dataset.twoPaneUpgraded === 'true') return;
  const oldHeader = drawerEl.querySelector('.settings-drawer-header');
  const oldBody = drawerEl.querySelector('.settings-drawer-body');
  const oldFooter = drawerEl.querySelector('.settings-drawer-footer');
  if (!oldBody) return;

  injectChristmasSettingsIntoDrawer(drawerEl, oldBody);

  const closeBtn = oldHeader?.querySelector('.btn-close-settings, .settings-close-btn');

  // Group children of oldBody by .settings-section-header
  const groups = [];
  let currentGroup = null;
  Array.from(oldBody.children).forEach((child) => {
    if (child.classList.contains('settings-section-header')) {
      currentGroup = {
        title: child.textContent?.trim() || 'General',
        nodes: [],
      };
      groups.push(currentGroup);
    } else {
      if (!currentGroup) {
        currentGroup = { title: 'General', nodes: [] };
        groups.push(currentGroup);
      }
      currentGroup.nodes.push(child);
    }
  });

  if (groups.length === 0) return;

  drawerEl.dataset.twoPaneUpgraded = 'true';
  drawerEl.classList.add('flow-two-pane-settings', 'flow-settings-modal');

  // Build Sidebar
  const sidebar = document.createElement('div');
  sidebar.className = 'flow-tp-sidebar';

  const sidebarHeader = document.createElement('div');
  sidebarHeader.className = 'flow-tp-sidebar-header';
  const sidebarTitle = document.createElement('span');
  sidebarTitle.className = 'flow-tp-sidebar-title';
  sidebarTitle.textContent = 'Settings';
  sidebarHeader.appendChild(sidebarTitle);

  const nav = document.createElement('nav');
  nav.className = 'flow-tp-nav';

  // Build Content Pane
  const content = document.createElement('div');
  content.className = 'flow-tp-content';

  const contentHeader = document.createElement('div');
  contentHeader.className = 'flow-tp-content-header';
  const headingEl = document.createElement('h2');
  headingEl.className = 'flow-tp-heading';
  headingEl.textContent = heading;
  contentHeader.appendChild(headingEl);
  if (closeBtn) {
    contentHeader.appendChild(closeBtn);
  }

  const sectionsWrap = document.createElement('div');
  sectionsWrap.className = 'flow-tp-sections';

  const navButtons = [];
  const sectionPanels = [];

  groups.forEach((group, idx) => {
    const navBtn = document.createElement('button');
    navBtn.type = 'button';
    navBtn.className = `flow-tp-nav-item${idx === 0 ? ' is-active' : ''}`;
    navBtn.appendChild(createIconPlaceholder(pickSectionIcon(group.title, sectionIcons), 'lucide-xs'));
    const labelSpan = document.createElement('span');
    labelSpan.textContent = group.title;
    navBtn.appendChild(labelSpan);

    const panel = document.createElement('div');
    panel.className = `flow-tp-section${idx === 0 ? ' is-active' : ''}`;
    group.nodes.forEach((n) => panel.appendChild(n));

    navBtn.addEventListener('click', () => {
      navButtons.forEach((b, bIdx) => b.classList.toggle('is-active', bIdx === idx));
      sectionPanels.forEach((p, pIdx) => p.classList.toggle('is-active', pIdx === idx));
    });

    navButtons.push(navBtn);
    sectionPanels.push(panel);
    nav.appendChild(navBtn);
    sectionsWrap.appendChild(panel);
  });

  sidebar.append(sidebarHeader, nav);
  content.append(contentHeader, sectionsWrap);
  if (oldFooter) {
    oldFooter.classList.add('flow-tp-footer');
    content.appendChild(oldFooter);
  }

  drawerEl.innerHTML = '';
  drawerEl.append(sidebar, content);

  // Convert theme <select> controls into unified segmented controls matching TaskFlow & NoteFlow
  const THEME_OPTIONS = [
    { value: 'system', label: 'System', icon: 'monitor' },
    { value: 'light', label: 'Light', icon: 'sun' },
    { value: 'dark', label: 'Dark', icon: 'moon' },
  ];
  drawerEl.querySelectorAll('select[id$="-theme"]').forEach((selectEl) => {
    selectEl.classList.add('settings-hidden-select');
    const segWrap = document.createElement('div');
    segWrap.className = 'flow-seg-control';
    const segBtns = THEME_OPTIONS.map((opt) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'flow-seg-btn';
      btn.dataset.themeVal = opt.value;
      btn.appendChild(createIconPlaceholder(opt.icon, 'lucide-xs'));
      const span = document.createElement('span');
      span.textContent = opt.label;
      btn.appendChild(span);
      btn.addEventListener('click', () => {
        selectEl.value = opt.value;
        selectEl.dispatchEvent(new Event('change', { bubbles: true }));
        syncSeg();
      });
      segWrap.appendChild(btn);
      return btn;
    });
    const syncSeg = () => {
      const cur = selectEl.value || 'system';
      segBtns.forEach((b) => b.classList.toggle('is-active', b.dataset.themeVal === cur));
    };
    selectEl.addEventListener('change', syncSeg);
    const observer = new MutationObserver(() => {
      if (drawerEl.classList.contains('is-open')) syncSeg();
    });
    observer.observe(drawerEl, { attributes: true, attributeFilter: ['class'] });
    syncSeg();
    selectEl.parentElement?.insertBefore(segWrap, selectEl.nextSibling);
  });

  initIcons(drawerEl);
}
