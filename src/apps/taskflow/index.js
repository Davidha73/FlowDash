import { VIEW_HTML } from './viewHtml.js';
import { initApp } from './appMain.js';
import { showFlowToast } from '../../shared/flowLink.js';

export async function mountTasksApp(rootEl) {
  if (!rootEl) return null;
  rootEl.innerHTML = VIEW_HTML;
  let handle = null;
  try {
    handle = await initApp();
  } catch (err) {
    console.error('TaskFlow mount failed:', err);
    showFlowToast(`TaskFlow failed to load: ${err?.message || err}`, 4000);
  }
  return {
    onActivate() {
      handle?.onActivate?.();
    },
    destroy() {
      handle?.cleanup?.();
      rootEl.innerHTML = '';
    },
  };
}
