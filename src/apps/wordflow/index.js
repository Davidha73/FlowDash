import { VIEW_HTML } from './viewHtml.js';

export async function mountWordApp(rootEl) {
  if (!rootEl) return null;
  rootEl.innerHTML = VIEW_HTML;
  const { initApp } = await import('./appMain.js');
  await initApp();
  return {
    onActivate() {
      // Keep-alive: DOM, zoom, scroll, and undo history stay intact
    },
    destroy() {
      rootEl.innerHTML = '';
    },
  };
}
