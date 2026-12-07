import { VIEW_HTML } from './viewHtml.js';
import { initApp } from './appMain.js';
import { showFlowToast } from '../../shared/flowLink.js';

export async function mountNotesApp(rootEl) {
  if (!rootEl) return null;
  rootEl.innerHTML = VIEW_HTML;
  try {
    await initApp();
  } catch (err) {
    console.error('NoteFlow mount failed:', err);
    showFlowToast(`NoteFlow failed to load: ${err?.message || err}`, 4000);
  }
  return {
    onActivate() {
      // Keep-alive: DOM, filters, and open note state stay intact
    },
    destroy() {
      rootEl.innerHTML = '';
    },
  };
}
