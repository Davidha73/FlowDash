import { getSettings } from '../../../shared/settingsStore.js';

let pollTimer = null;
let listenersBound = false;
let currentOptions = null;
let eventSource = null;

const SSE_ENDPOINTS = [
  'http://192.168.0.87:3457/api/events',
  'https://home-server.taila38573.ts.net/api/events',
];

function buildFingerprint(notes) {
  const s = getSettings();
  const nbs = Array.isArray(s.notebooks) ? s.notebooks.join(',') : '';
  const locks = s.lockedNotebooks ? Object.keys(s.lockedNotebooks).sort().join(',') : '';
  const notePart = notes
    .map((n) => `${n.id}:${n.updatedAt || 0}:${n.pinned ? 1 : 0}`)
    .join('|');
  return `${nbs}#${locks}#${notePart}`;
}

async function checkForExternalChanges() {
  if (!currentOptions) return;
  if (document.visibilityState !== 'visible') return;
  if (currentOptions.isPaused && currentOptions.isPaused()) return;

  const before = buildFingerprint(currentOptions.getNotes());
  const updated = await currentOptions.loadAllNotes();
  const after = buildFingerprint(updated);

  if (before !== after) {
    currentOptions.onNotesChanged();
  }
}

function connectSse(index = 0) {
  if (eventSource) {
    eventSource.close();
    eventSource = null;
  }
  if (index >= SSE_ENDPOINTS.length) return;

  try {
    const es = new EventSource(SSE_ENDPOINTS[index]);
    eventSource = es;

    es.addEventListener('notes-changed', () => {
      checkForExternalChanges().catch(() => {});
    });

    es.onerror = () => {
      es.close();
      if (eventSource === es) eventSource = null;
      if (index + 1 < SSE_ENDPOINTS.length) {
        connectSse(index + 1);
      } else {
        setTimeout(() => connectSse(0), 10000);
      }
    };
  } catch {
    // Fallback to polling
  }
}

/**
 * Listens to NoteFlow Mobile SSE events for instant updates and falls back
 * to polling on focus/visibility and every 5s.
 */
export function startNotesSyncWatcher(options) {
  currentOptions = options;
  connectSse(0);

  if (pollTimer) {
    clearInterval(pollTimer);
  }
  pollTimer = setInterval(() => {
    checkForExternalChanges().catch(() => {});
  }, 5000);

  if (!listenersBound) {
    listenersBound = true;
    window.addEventListener('focus', () => {
      checkForExternalChanges().catch(() => {});
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        checkForExternalChanges().catch(() => {});
      }
    });
  }
}
