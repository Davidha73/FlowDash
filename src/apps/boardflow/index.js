import { VIEW_HTML } from './viewHtml.js';

export async function mountWhiteboardApp(rootEl) {
  if (!rootEl) return null;
  rootEl.innerHTML = VIEW_HTML;
  const { initApp } = await import('./appMain.js');
  await initApp();
  return {
    onActivate() {
      // Keep-alive: canvas, zoom, pan, and undo history stay intact
    },
    destroy() {
      rootEl.innerHTML = '';
    },
  };
}
