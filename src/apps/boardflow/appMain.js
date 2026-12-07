import { promptUnsavedBeforeQuit as sharedPromptUnsaved } from '../../shared/modalService.js';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { readFile } from '@tauri-apps/plugin-fs';
import { initIcons } from '../../shared/icons.js';
import { createTableGridPicker } from '../../shared/tableCore.js';
import {
  addCustomTemplate,
  clearRecentDocuments,
  getCustomTemplates,
  getRecentDocuments,
  loadSettings,
  removeCustomTemplate,
  removeRecentDocument,
  saveSettings,
} from '../../shared/settingsStore.js';
import { createStatusBar } from '../../shared/statusBar.js';
import { createSettingsDrawer } from './modules/settingsDrawer.js';
import { upgradeSettingsDrawerToTwoPane } from '../../shared/settingsNav.js';
import { BOARD_STARTER_TEMPLATES } from '../../shared/recentDocsView.js';
import { initDockableToolbars } from '../../shared/dockableToolbars.js';
import { createBoardCanvas } from './modules/boardCanvas.js';
import { createFileService } from './modules/fileService.js';
import { createPrintService } from './modules/printService.js';
import { returnToFlowSuite, 
  attachFlowPointerDrag,
  decodeFlowClipboardHtml,
  sendFlowHandoff,

  showFlowToast,
  startFlowHandoffListener,
} from '../../shared/flowLink.js';

async function initApp() {
  initIcons();
  const initialSettings = await loadSettings();
  const appShellEl = document.querySelector('#view-boardflow .app-shell');

  let board = null;
  let fileService = null;
  let autoSaveInterval = Number(initialSettings.autoSaveInterval) || 0;
  let autoSaveTimerId = 0;
  let lastAutoSavedAt = null;
  let isAutoSaving = false;
  let currentStartIn = initialSettings.startIn || 'board';
  let currentDefaultZoom = initialSettings.defaultZoom || 100;
  let gridEnabled = initialSettings.gridEnabled !== false;
  let snapToGrid = Boolean(initialSettings.snapToGrid);
  let gridSize = Number(initialSettings.gridSize) || 24;
  let minimapEnabled = initialSettings.minimapEnabled !== false;
  let alignGuidesEnabled = initialSettings.alignGuidesEnabled !== false;

  const statusBar = createStatusBar({
    root: document.getElementById('view-boardflow'),
    idPrefix: 'bf-',
    onZoomChange: (zoom) => {
      board?.setZoomPercent(zoom);
      saveSettings({ zoom });
    },
  });
  if (initialSettings.theme) statusBar.setTheme(initialSettings.theme);
  statusBar.setDefaultZoom(currentDefaultZoom);
  statusBar.setZoom(currentDefaultZoom);

  function promptUnsavedBeforeQuit(dirtyNames) {
    return sharedPromptUnsaved({
      modalEl: document.getElementById('bf-quit-modal'),
      backdropEl: document.getElementById('bf-quit-modal-backdrop'),
      messageEl: document.getElementById('bf-quit-modal-message'),
      saveBtn: document.getElementById('bf-btn-quit-save'),
      discardBtn: document.getElementById('bf-btn-quit-discard'),
      cancelBtn: document.getElementById('bf-btn-quit-cancel'),
      dirtyNames,
      singularNoun: 'board',
      pluralNoun: 'boards',
    });
  }

  
  const viewportEl = document.getElementById('bf-board-viewport');
  viewportEl?.setAttribute('data-grid', String(gridEnabled));

  board = createBoardCanvas({
    viewportEl,
    stageEl: document.getElementById('bf-board-stage'),
    layerEl: document.getElementById('bf-board-shapes-layer'),
    miniBarEl: document.getElementById('bf-shape-mini-toolbar'),
    onMutate: () => fileService?.markDirty(true),
    onZoomChange: (zoom) => {
      statusBar.setZoom(zoom);
      saveSettings({ zoom });
    },
    onItemCountChange: (count) => statusBar.updateItemCount(count),
  });
  board.setZoomPercent(currentDefaultZoom);
  board.setSnapToGrid(snapToGrid);
  board.setGridSize(gridSize);
  board.setMinimapEnabled(minimapEnabled);
  board.setAlignGuidesEnabled(alignGuidesEnabled);

  const dockableToolbars = initDockableToolbars({ appShellEl, idPrefix: 'bf-', settingsKey: 'boardToolbarLayout' });

  function syncAutoSaveStatus() {
    statusBar.setAutoSaveStatus({
      intervalSeconds: autoSaveInterval,
      isSaving: isAutoSaving,
      hasFilePath: Boolean(fileService?.hasFilePath?.()),
      lastSavedAt: lastAutoSavedAt,
    });
  }

  function applyAutoSaveInterval(seconds) {
    autoSaveInterval = Number(seconds) || 0;
    if (autoSaveTimerId) {
      window.clearInterval(autoSaveTimerId);
      autoSaveTimerId = 0;
    }
    if (autoSaveInterval > 0) {
      autoSaveTimerId = window.setInterval(async () => {
        if (isAutoSaving || !fileService?.isDirty() || !fileService?.hasFilePath()) return;
        isAutoSaving = true;
        syncAutoSaveStatus();
        try {
          if (await fileService.saveDocument(false)) lastAutoSavedAt = new Date();
        } finally {
          isAutoSaving = false;
          syncAutoSaveStatus();
        }
      }, autoSaveInterval * 1000);
    }
    syncAutoSaveStatus();
  }
  applyAutoSaveInterval(autoSaveInterval);

  upgradeSettingsDrawerToTwoPane(document.getElementById('bf-settings-drawer'), {
    heading: 'BoardFlow Preferences',
  });

  createSettingsDrawer({
    getDefaultZoom: () => currentDefaultZoom,
    getGridEnabled: () => gridEnabled,
    getSnapToGrid: () => snapToGrid,
    getGridSize: () => gridSize,
    getMinimapEnabled: () => minimapEnabled,
    getAlignGuidesEnabled: () => alignGuidesEnabled,
    getTheme: () => statusBar.getTheme?.() || 'light',
    getAutoSaveInterval: () => autoSaveInterval,
    onDefaultZoomChange: (zoom) => {
      currentDefaultZoom = zoom;
      statusBar.setDefaultZoom(zoom);
      statusBar.setZoom(zoom);
      board.setZoomPercent(zoom);
      saveSettings({ zoom });
    },
    onGridEnabledChange: (enabled) => {
      gridEnabled = Boolean(enabled);
      viewportEl?.setAttribute('data-grid', String(gridEnabled));
    },
    onSnapToGridChange: (enabled) => {
      snapToGrid = Boolean(enabled);
      board.setSnapToGrid(snapToGrid);
    },
    onGridSizeChange: (size) => {
      gridSize = Number(size) || 24;
      board.setGridSize(gridSize);
    },
    onMinimapEnabledChange: (enabled) => {
      minimapEnabled = Boolean(enabled);
      board.setMinimapEnabled(minimapEnabled);
    },
    onAlignGuidesEnabledChange: (enabled) => {
      alignGuidesEnabled = Boolean(enabled);
      board.setAlignGuidesEnabled(alignGuidesEnabled);
    },
    onThemeChange: (theme) => statusBar.setTheme(theme),
    onAutoSaveIntervalChange: (seconds) => applyAutoSaveInterval(seconds),
    onClearRecentDocuments: async () => {
      await clearRecentDocuments('board');
    },
    onResetWorkspaceLayout: () => {
      dockableToolbars?.resetLayout?.();
      dockableToolbars?.syncDividers?.();
    },
  });

  const saveBtnEl = document.getElementById('bf-btn-save');
  const saveAsBtnEl = document.getElementById('bf-btn-save-as');
  const saveTemplateBtnEl = document.getElementById('bf-btn-save-template');
  const duplicateBtnEl = document.getElementById('bf-btn-duplicate');
  const renameBtnEl = document.getElementById('bf-btn-rename');
  const revertBtnEl = document.getElementById('bf-btn-revert');
  const showFinderBtnEl = document.getElementById('bf-btn-show-finder');
  const convertBtnEl = document.getElementById('bf-btn-convert');
  const convertPopoverEl = document.getElementById('bf-convert-popover');
  const closeBtnEl = document.getElementById('bf-btn-close');
  const printBtnEl = document.getElementById('bf-btn-print');

  const printService = createPrintService({ board, onToast: showFlowToast });

  fileService = createFileService({
    onPrint: () => printService.open(),
    board,
    initialHasOpenDocument: true,
    onStateChange: ({ fileName, isDirty, hasOpenDocument }) => {
      appShellEl?.setAttribute('data-has-document', String(hasOpenDocument));
      if (saveBtnEl) saveBtnEl.disabled = !hasOpenDocument;
      if (saveAsBtnEl) saveAsBtnEl.disabled = !hasOpenDocument;
      if (saveTemplateBtnEl) saveTemplateBtnEl.disabled = !hasOpenDocument;
      if (duplicateBtnEl) duplicateBtnEl.disabled = !hasOpenDocument;
      if (renameBtnEl) renameBtnEl.disabled = !hasOpenDocument;
      const hasSavedFile = Boolean(hasOpenDocument && fileService?.hasFilePath?.());
      if (revertBtnEl) revertBtnEl.disabled = !hasSavedFile;
      if (showFinderBtnEl) showFinderBtnEl.disabled = !hasSavedFile;
      if (convertBtnEl) convertBtnEl.disabled = !hasOpenDocument;
      if (closeBtnEl) closeBtnEl.disabled = !hasOpenDocument;
      if (printBtnEl) printBtnEl.disabled = !hasOpenDocument;

      const pillNameEl = document.getElementById('bf-doc-pill-name');
      const pillDirtyEl = document.getElementById('bf-doc-pill-dirty');
      if (pillNameEl) pillNameEl.textContent = hasOpenDocument ? fileName : 'No Board';
      if (pillDirtyEl) pillDirtyEl.classList.toggle('is-dirty', Boolean(hasOpenDocument && isDirty));
      statusBar.updateFile({ fileName, isDirty });
      syncAutoSaveStatus();
          },
  });

  // Pill menu + submenus
  const pillMenuWrapEl = document.getElementById('bf-doc-pill-menu-wrap');
  const pillTriggerEl = document.getElementById('bf-doc-pill-trigger');
  const pillMenuEl = document.getElementById('bf-doc-pill-menu');
  const templateBtnEl = document.getElementById('bf-btn-new-template');
  const templatePopoverEl = document.getElementById('bf-template-popover');
  const recentBtnEl = document.getElementById('bf-btn-open-recent');
  const recentPopoverEl = document.getElementById('bf-recent-popover');

  const closePillMenu = () => {
    pillMenuEl?.classList.remove('is-open');
    pillTriggerEl?.setAttribute('aria-expanded', 'false');
    templatePopoverEl?.classList.remove('is-open');
    recentPopoverEl?.classList.remove('is-open');
    convertPopoverEl?.classList.remove('is-open');
  };

  pillTriggerEl?.addEventListener('click', () => {
    const willOpen = !pillMenuEl?.classList.contains('is-open');
    closePillMenu();
    if (willOpen) {
      pillMenuEl?.classList.add('is-open');
      pillTriggerEl.setAttribute('aria-expanded', 'true');
    }
  });

  pillMenuEl?.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn || ['bf-btn-convert', 'bf-btn-new-template', 'bf-btn-open-recent'].includes(btn.id)) return;
    closePillMenu();
  });

  document.addEventListener('mousedown', (e) => {
    if (pillMenuWrapEl && !pillMenuWrapEl.contains(e.target)) closePillMenu();
  });

  document.getElementById('bf-btn-new')?.addEventListener('click', () => fileService.newDocument());
  document.getElementById('bf-btn-open')?.addEventListener('click', () => fileService.openDocument());
  saveBtnEl?.addEventListener('click', () => fileService.saveDocument(false));
  saveAsBtnEl?.addEventListener('click', () => fileService.saveDocument(true));
  duplicateBtnEl?.addEventListener('click', () => fileService.duplicateDocument());
  revertBtnEl?.addEventListener('click', () => fileService.revertDocument());
  showFinderBtnEl?.addEventListener('click', () => {
    const p = fileService.getCurrentPath();
    if (p) invoke('show_in_explorer', { path: p }).catch(() => {});
  });
  closeBtnEl?.addEventListener('click', () => fileService.closeDocument());
  printBtnEl?.addEventListener('click', () => fileService.printDocument());

  convertBtnEl?.addEventListener('click', () => {
    const willOpen = !convertPopoverEl?.classList.contains('is-open');
    templatePopoverEl?.classList.remove('is-open');
    recentPopoverEl?.classList.remove('is-open');
    convertPopoverEl?.classList.toggle('is-open', willOpen);
  });

  convertPopoverEl?.addEventListener('click', (e) => {
    const item = e.target.closest('[data-export-format]');
    if (!item) return;
    closePillMenu();
    const fmt = item.dataset.exportFormat;
    if (fmt === 'pdf') fileService.printDocument();
    else fileService.exportBoard(fmt);
  });

  templateBtnEl?.addEventListener('click', () => {
    if (!templatePopoverEl) return;
    templatePopoverEl.innerHTML = '';
    [...BOARD_STARTER_TEMPLATES, ...getCustomTemplates('board')].forEach((tpl) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'convert-menu-item';
      btn.textContent = tpl.title;
      btn.addEventListener('click', () => {
        closePillMenu();
        fileService.newFromTemplate(tpl);
      });
      templatePopoverEl.appendChild(btn);
    });
    recentPopoverEl?.classList.remove('is-open');
    convertPopoverEl?.classList.remove('is-open');
    templatePopoverEl.classList.toggle('is-open');
  });

  recentBtnEl?.addEventListener('click', () => {
    if (!recentPopoverEl) return;
    recentPopoverEl.innerHTML = '';
    const recents = getRecentDocuments('board').slice(0, 8);
    if (recents.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'convert-menu-empty';
      empty.textContent = 'No recent boards';
      recentPopoverEl.appendChild(empty);
    } else {
      recents.forEach((doc) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'convert-menu-item';
        btn.textContent = doc.name || doc.path;
        btn.addEventListener('click', () => {
          closePillMenu();
          fileService.openFileByPath(doc.path);
        });
        recentPopoverEl.appendChild(btn);
      });
    }
    templatePopoverEl?.classList.remove('is-open');
    convertPopoverEl?.classList.remove('is-open');
    recentPopoverEl.classList.toggle('is-open');
  });

  // Rename & Save-as-Template modals
  const renameModalEl = document.getElementById('bf-rename-modal');
  const renameBackdropEl = document.getElementById('bf-rename-modal-backdrop');
  const renameInputEl = document.getElementById('bf-rename-input');
  const closeRename = () => {
    renameModalEl?.classList.remove('is-open');
    renameBackdropEl?.classList.remove('is-open');
  };
  renameBtnEl?.addEventListener('click', () => {
    if (!renameInputEl) return;
    renameInputEl.value = fileService.getCurrentFileName() || 'Untitled.board';
    renameModalEl?.classList.add('is-open');
    renameBackdropEl?.classList.add('is-open');
    renameInputEl.focus();
    renameInputEl.select();
  });
  document.getElementById('bf-btn-close-rename')?.addEventListener('click', closeRename);
  document.getElementById('bf-btn-cancel-rename')?.addEventListener('click', closeRename);
  renameBackdropEl?.addEventListener('click', closeRename);
  document.getElementById('bf-btn-confirm-rename')?.addEventListener('click', async () => {
    if (await fileService.renameDocument(renameInputEl?.value)) closeRename();
  });

  const tplModalEl = document.getElementById('bf-template-modal');
  const tplBackdropEl = document.getElementById('bf-template-modal-backdrop');
  const tplNameEl = document.getElementById('bf-template-name-input');
  const tplDescEl = document.getElementById('bf-template-desc-input');
  const closeTpl = () => {
    tplModalEl?.classList.remove('is-open');
    tplBackdropEl?.classList.remove('is-open');
  };
  saveTemplateBtnEl?.addEventListener('click', () => {
    if (!tplNameEl) return;
    tplNameEl.value = (fileService.getCurrentFileName() || 'My Template').replace(/\.[a-z0-9]+$/i, '');
    if (tplDescEl) tplDescEl.value = '';
    tplModalEl?.classList.add('is-open');
    tplBackdropEl?.classList.add('is-open');
    tplNameEl.focus();
  });
  document.getElementById('bf-btn-close-template')?.addEventListener('click', closeTpl);
  document.getElementById('bf-btn-cancel-template')?.addEventListener('click', closeTpl);
  tplBackdropEl?.addEventListener('click', closeTpl);
  document.getElementById('bf-btn-confirm-template')?.addEventListener('click', async () => {
    const title = tplNameEl?.value?.trim();
    if (!title) return;
    await addCustomTemplate({
      title,
      desc: tplDescEl?.value?.trim() || '',
      shapes: board.getData().shapes,
    });
    closeTpl();
  });

  // Insert & Arrange actions
  document.getElementById('bf-btn-insert-sticky')?.addEventListener('click', () => board.insertShape('sticky'));
  document.getElementById('bf-btn-insert-text')?.addEventListener('click', () => board.insertShape('text'));
  const bfTableBtn = document.getElementById('bf-btn-insert-table');
  const bfTablePopover = document.getElementById('bf-table-picker-popover');
  if (bfTableBtn && bfTablePopover) {
    bfTablePopover.appendChild(
      createTableGridPicker({
        onSelect: (rows, cols, opts) => {
          bfTablePopover.classList.add('is-hidden');
          bfTableBtn.setAttribute('aria-expanded', 'false');
          board.insertShape('table', null, { rows, cols, includeHeader: opts?.includeHeader !== false });
        },
      })
    );
    bfTableBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = bfTablePopover.classList.contains('is-hidden');
      bfTablePopover.classList.toggle('is-hidden', !willOpen);
      bfTableBtn.setAttribute('aria-expanded', String(willOpen));
    });
    document.addEventListener('click', (e) => {
      if (!bfTablePopover.contains(e.target) && e.target !== bfTableBtn) {
        bfTablePopover.classList.add('is-hidden');
        bfTableBtn.setAttribute('aria-expanded', 'false');
      }
    });
  }
  document.getElementById('bf-btn-insert-frame')?.addEventListener('click', () => board.insertShape('frame'));
  document.getElementById('bf-btn-switch-flowsuite')?.addEventListener('click', () => {
    returnToFlowSuite();
  });

  document.getElementById('bf-btn-board-copy-png')?.addEventListener('click', () => board.copySelectionAsPng());
  document.getElementById('bf-btn-board-send-wordflow')?.addEventListener('click', async () => {
    const payload = board.getExportPayload();
    if (!payload) {
      showFlowToast('Select shapes or add content to send');
      return;
    }
    try {
      await sendFlowHandoff('wordflow', payload);
      showFlowToast('Sent to WordFlow');
    } catch {
      showFlowToast('Could not send to WordFlow');
    }
  });
  const shapesBtnEl = document.getElementById('bf-btn-insert-shape');
  const shapesPopoverEl = document.getElementById('bf-shapes-popover');
  shapesBtnEl?.addEventListener('click', () => shapesPopoverEl?.classList.toggle('is-open'));
  shapesPopoverEl?.addEventListener('click', (e) => {
    const item = e.target.closest('[data-shape-type]');
    if (!item) return;
    shapesPopoverEl.classList.remove('is-open');
    board.insertShape(item.dataset.shapeType);
  });
  document.addEventListener('mousedown', (e) => {
    if (!e.target.closest('#bf-shapes-insert-wrap')) shapesPopoverEl?.classList.remove('is-open');
  });

  document.getElementById('bf-btn-fit-screen')?.addEventListener('click', () => board.fitToScreen());
  document.getElementById('bf-btn-reset-view')?.addEventListener('click', () => board.resetView());

  const frameNavBtnEl = document.getElementById('bf-btn-frame-nav');
  const frameNavPopoverEl = document.getElementById('bf-frame-nav-popover');
  const closeFrameNav = () => {
    frameNavPopoverEl?.classList.remove('is-open');
    frameNavBtnEl?.setAttribute('aria-expanded', 'false');
  };
  frameNavBtnEl?.addEventListener('click', () => {
    const willOpen = !frameNavPopoverEl?.classList.contains('is-open');
    if (!willOpen) {
      closeFrameNav();
      return;
    }
    if (frameNavPopoverEl) {
      const frames = board.getFrames();
      frameNavPopoverEl.innerHTML = '';
      if (frames.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'frame-nav-empty';
        empty.textContent = 'No frames on board';
        frameNavPopoverEl.appendChild(empty);
      } else {
        frames.forEach((f) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'shape-menu-item';
          btn.textContent = f.label || 'Frame';
          btn.addEventListener('click', () => {
            closeFrameNav();
            board.focusShape(f.id);
          });
          frameNavPopoverEl.appendChild(btn);
        });
      }
      frameNavPopoverEl.classList.add('is-open');
      frameNavBtnEl.setAttribute('aria-expanded', 'true');
    }
  });
  document.addEventListener('mousedown', (e) => {
    if (!e.target.closest('#bf-frame-nav-wrap')) closeFrameNav();
  });

  // Image insert, paste & drop
  const imageInputEl = document.getElementById('bf-image-file-input');
  const embedImageDataUrl = (dataUrl, alt = 'Image') => {
    const img = new Image();
    img.onload = () => {
      const scale = img.naturalWidth > 480 ? 480 / img.naturalWidth : 1;
      board.insertImage({
        src: dataUrl,
        alt,
        width: Math.round((img.naturalWidth || 240) * scale),
        height: Math.round((img.naturalHeight || 180) * scale),
      });
    };
    img.src = dataUrl;
  };
  document.getElementById('bf-btn-insert-image')?.addEventListener('click', () => {
    if (imageInputEl) {
      imageInputEl.value = '';
      imageInputEl.click();
    }
  });
  imageInputEl?.addEventListener('change', () => {
    Array.from(imageInputEl.files || []).forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => typeof reader.result === 'string' && embedImageDataUrl(reader.result, file.name);
      reader.readAsDataURL(file);
    });
  });
  document.addEventListener('paste', (e) => {
    const active = document.activeElement;
    if (active?.isContentEditable || active?.tagName === 'INPUT' || active?.tagName === 'TEXTAREA') return;

    const files = Array.from(e.clipboardData?.files || []).filter((f) => f.type?.startsWith('image/'));
    if (files.length > 0) {
      e.preventDefault();
      files.forEach((file) => {
        const reader = new FileReader();
        reader.onload = () => typeof reader.result === 'string' && embedImageDataUrl(reader.result, file.name);
        reader.readAsDataURL(file);
      });
      return;
    }

    const html = e.clipboardData?.getData('text/html') || '';
    const flowPayload = decodeFlowClipboardHtml(html);
    if (flowPayload && board.importFlowPayload(flowPayload)) {
      e.preventDefault();
      return;
    }

    const plainText = e.clipboardData?.getData('text/plain') || '';
    if (plainText.trim() && board.importFlowPayload({ kind: 'text', text: plainText })) {
      e.preventDefault();
    }
  });

  const bfDocPillTrigger = document.getElementById('bf-doc-pill-trigger');
  if (bfDocPillTrigger) {
    let suppressBfPillClickUntil = 0;
    bfDocPillTrigger.addEventListener(
      'click',
      (e) => {
        if (Date.now() < suppressBfPillClickUntil) {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
      },
      true
    );
    attachFlowPointerDrag(
      bfDocPillTrigger,
      () => {
        const boardName = document.getElementById('bf-doc-pill-name')?.textContent?.trim() || 'BoardFlow Board';
        const exportPayload = board.getExportPayload?.();
        if (!exportPayload) {
          showFlowToast('Add or select shapes to drag');
          return null;
        }
        return { ...exportPayload, title: boardName, sourceApp: 'boardflow' };
      },
      {
        ignoreSelector: '',
        getLabel: () => document.getElementById('bf-doc-pill-name')?.textContent?.trim() || 'BoardFlow Board',
        getPreviewText: () => {
          const p = board.getExportPayload?.();
          return p?.text || (p?.shapes?.length ? `${p.shapes.length} board shapes` : 'Send board to app');
        },
        onSuppressClick: () => {
          suppressBfPillClickUntil = Date.now() + 160;
        },
      }
    );
  }

  startFlowHandoffListener('boardflow', async (payload) => {
    if (payload.kind === 'new-document') {
      await fileService.newDocument();
      return;
    }
    if (payload.kind === 'new-template' && payload.template) {
      await fileService.newFromTemplate(payload.template);
      return;
    }
    if (payload.kind === 'open-file' && payload.path) {
      await fileService.openFileByPath(payload.path);
      return;
    }
    if (payload.kind === 'image' && payload.src) {
      embedImageDataUrl(payload.src, payload.title || 'Image');
      showFlowToast('Image added to BoardFlow');
      return;
    }
    if (board.importFlowPayload(payload)) {
      showFlowToast('Imported from WordFlow');
    }
  });

  // Focus mode
  const focusBtn = document.getElementById('bf-btn-focus-mode');
  let focusMode = false;
  focusBtn?.addEventListener('click', () => {
    focusMode = !focusMode;
    appShellEl?.setAttribute('data-focus-mode', String(focusMode));
    focusBtn.classList.toggle('is-active', focusMode);
    focusBtn.setAttribute('aria-pressed', String(focusMode));
  });

  // Tauri file drop
  const MIME_BY_EXT = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' };
  getCurrentWebview()
    .onDragDropEvent(async (event) => {
      if (event.payload.type !== 'drop') return;
      const paths = event.payload.paths || [];
      if (paths.length === 0) return;
      const hasOpen = appShellEl?.getAttribute('data-has-document') !== 'false';
      const imgPaths = paths.filter((p) => /\.(png|jpe?g|gif|webp|svg)$/i.test(p || ''));
      if (hasOpen && imgPaths.length > 0) {
        for (const p of imgPaths) {
          const ext = p.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1];
          const mime = MIME_BY_EXT[ext];
          if (!mime) continue;
          const bytes = await readFile(p);
          let bin = '';
          for (let i = 0; i < bytes.length; i += 0x8000) {
            bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
          }
          embedImageDataUrl(`data:${mime};base64,${btoa(bin)}`, p.split(/[/\\]/).pop());
        }
      } else {
        fileService.openFileByPath(paths[0]);
      }
    })
    .catch(() => {});

  // Shortcuts
  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    const k = e.key.toLowerCase();
    if (k === 's') {
      e.preventDefault();
      fileService.saveDocument(e.shiftKey);
    } else if (k === 'o') {
      e.preventDefault();
      fileService.openDocument();
    } else if (k === 'n') {
      e.preventDefault();
      fileService.newDocument();
    } else if (k === 'w') {
      e.preventDefault();
      fileService.closeDocument();
    } else if (k === 'p') {
      e.preventDefault();
      fileService.printDocument();
    } else if (k === 'f' && e.shiftKey) {
      e.preventDefault();
      focusBtn?.click();
    }
  });
}

export { initApp };
