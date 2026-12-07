## [2026-12-06]
<!-- CRITICAL: Keep this file under 200 words. Condense history ruthlessly. -->
- **Status:**
  - Added December-only (`getMonth() === 11`) Christmas snow overlay + subtle snow rim on the floating app bar (`shell/snowOverlay.js`, `shell/shell.css`, `main.js`), respecting `prefers-reduced-motion` and tab visibility.
  - Fixed WordFlow "Behind Text" shape right-click menu (`pageShapes.js`), round-trip text formatting (`editor.js`, `flowLink.js`, `wordflow/styles/editor.css`), auto-contrast `textColor` (`boardCanvas.js`, `pageShapes.js`), and `Alt`+drag (Move) / `Alt+Ctrl`+drag (Copy) across all 4 apps.
  - Unified all 5 apps' two-pane settings modal (`settingsModal.css`, `settingsNav.js`, `index.html`, z-index `150`/`155`), collapsible `Ctrl+K` app switcher with macOS drop absorb/bounce + `500ms` return, airy theme refresh, and TaskFlow Kanban polish.
- **Files Changed:**
  - `src/shared/{theme.css,flowLink.js,settingsNav.js,settingsModal.css}`, `src/shell/{appSwitcher.js,snowOverlay.js,shell.css}`, `src/{index.html,main.js}`
  - `src/apps/{noteflow,wordflow,boardflow,taskflow}/appMain.js`, `src/apps/wordflow/modules/{editor,pageShapes}.js`, `src/apps/boardflow/modules/boardCanvas.js`
  - `src/apps/noteflow/{modules/settingsDrawer.js,styles/noteflow.css}`, `src/apps/{wordflow,boardflow}/styles/editor.css`
  - `src/apps/taskflow/{viewHtml.js,modules/kanbanView.js,styles/taskflow.css}`
- **Next Objectives:**
  - Verify December snow animation, Behind Text right-click menu, round-trip formatting, and `Alt`+drag Move/Copy.

## [2026-12-03]
- **Status:**
  - NoteFlow Mobile: network-first `sw.js` (`v8`), notebook rename, `.notebooks.json` sync, delete modals, iOS keyboard toolbar positioning.
