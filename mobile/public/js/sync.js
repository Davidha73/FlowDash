import {
  getAllNotes,
  getNote,
  putNote,
  removeNote,
  getQueue,
  dequeueMutation,
} from './db.js';

const TOKEN_KEY = 'noteflow_auth_token';

export function getAuthToken() {
  return localStorage.getItem(TOKEN_KEY) || '';
}

export function setAuthToken(token) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token.trim());
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export async function apiFetch(url, options = {}) {
  const headers = new Headers(options.headers || {});
  const token = getAuthToken();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(url, { cache: 'no-store', ...options, headers });
}

export async function syncWithServer() {
  if (!navigator.onLine) {
    return { status: 'offline' };
  }

  await syncNotebooksMetaFromServer();
  let hasConflict = false;
  const queue = await getQueue();

  for (const item of queue) {
    if (item.action === 'save') {
      const res = await apiFetch('/api/notes', {
        method: 'PUT',
        body: JSON.stringify({
          path: item.path,
          title: item.title,
          content: item.content,
          html: item.html,
          pinned: item.pinned,
          tags: item.tags,
          notebook: item.notebook,
          encrypted: Boolean(item.encrypted),
          salt: item.salt || '',
          iv: item.iv || '',
          ct: item.ct || '',
          expectedMtime: item.expectedMtime ?? null,
        }),
      });

      if (res.status === 409) {
        const data = await res.json();
        const existing = await getNote(item.path);
        if (existing) {
          await putNote({
            ...existing,
            dirty: true,
            conflictServerNote: data.serverNote,
          });
        }
        await dequeueMutation(item.path);
        hasConflict = true;
        continue;
      }

      if (!res.ok) {
        throw new Error(`Sync failed (${res.status})`);
      }

      const saved = await res.json();
      await putNote({
        path: saved.path,
        title: saved.title,
        format: saved.format,
        pinned: Boolean(saved.pinned),
        tags: saved.tags || [],
        notebook: saved.notebook || '',
        html: saved.html || '',
        content: saved.content,
        encrypted: Boolean(saved.encrypted),
        salt: saved.salt || '',
        iv: saved.iv || '',
        ct: saved.ct || '',
        mtimeMs: saved.mtimeMs,
        dirty: false,
        conflictServerNote: null,
      });
      await dequeueMutation(item.path);
    } else if (item.action === 'delete') {
      const res = await apiFetch(`/api/notes?path=${encodeURIComponent(item.path)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        throw new Error(`Delete failed (${res.status})`);
      }
      await dequeueMutation(item.path);
    }
  }

  const listRes = await apiFetch('/api/notes');
  if (!listRes.ok) {
    throw new Error(`List failed (${listRes.status})`);
  }

  const { notes: serverList } = await listRes.json();
  const serverMap = new Map(serverList.map((n) => [n.path, n]));
  const localNotes = await getAllNotes();
  const pendingPaths = new Set((await getQueue()).map((q) => q.path));

  for (const local of localNotes) {
    if (!serverMap.has(local.path) && !pendingPaths.has(local.path)) {
      await removeNote(local.path);
    }
  }

  for (const meta of serverList) {
    const local = await getNote(meta.path);
    if (local?.conflictServerNote) {
      hasConflict = true;
    }
    const missingHtml =
      meta.path.toLowerCase().endsWith('.json') && local && local.html === undefined;
    const missingEncryption =
      Boolean(meta.encrypted) && (!local?.encrypted || !local?.iv || !local?.ct || !local?.salt);
    const needsFetch =
      !local ||
      (!local.dirty &&
        !pendingPaths.has(meta.path) &&
        (missingHtml || missingEncryption || meta.mtimeMs > (local.mtimeMs || 0)));

    if (needsFetch) {
      const noteRes = await apiFetch(`/api/notes?path=${encodeURIComponent(meta.path)}`);
      if (noteRes.ok) {
        const full = await noteRes.json();
        await putNote({
          path: full.path,
          title: full.title,
          format: full.format,
          pinned: Boolean(full.pinned),
          tags: full.tags || [],
          notebook: full.notebook || '',
          html: full.html || '',
          content: full.content,
          encrypted: Boolean(full.encrypted),
          salt: full.salt || '',
          iv: full.iv || '',
          ct: full.ct || '',
          mtimeMs: full.mtimeMs,
          dirty: false,
          conflictServerNote: null,
        });
      }
    }
  }

  await syncNotebooksMetaFromServer();
  return { status: hasConflict ? 'conflict' : 'synced' };
}

const NOTEBOOKS_UPDATED_KEY = 'noteflow_notebooks_updated_at';

export async function syncNotebooksMetaFromServer() {
  try {
    const res = await apiFetch('/api/notebooks');
    if (!res.ok) return;
    const data = await res.json();
    const serverUpdatedAt = Number(data?.updatedAt) || 0;
    const localUpdatedAt = Number(localStorage.getItem(NOTEBOOKS_UPDATED_KEY) || 0);
    const hasData =
      serverUpdatedAt > 0 ||
      (Array.isArray(data?.notebooks) && data.notebooks.length > 0) ||
      (data?.lockedNotebooks && Object.keys(data.lockedNotebooks).length > 0);
    if (localUpdatedAt > serverUpdatedAt) {
      await pushNotebooksMeta(localUpdatedAt);
      return;
    }
    if (!hasData) return;
    if (serverUpdatedAt >= localUpdatedAt || localUpdatedAt === 0) {
      if (Array.isArray(data.notebooks)) {
        localStorage.setItem('noteflow_notebooks', JSON.stringify(data.notebooks));
      }
      if (data.lockedNotebooks && typeof data.lockedNotebooks === 'object') {
        localStorage.setItem('noteflow_mobile_locks', JSON.stringify(data.lockedNotebooks));
      }
      if (serverUpdatedAt > 0) {
        localStorage.setItem(NOTEBOOKS_UPDATED_KEY, String(serverUpdatedAt));
      }
    }
  } catch {
    // Ignore offline meta fetch
  }
}

export async function pushNotebooksMeta(explicitUpdatedAt = null) {
  const updatedAt = Number(explicitUpdatedAt) || Date.now();
  localStorage.setItem(NOTEBOOKS_UPDATED_KEY, String(updatedAt));
  try {
    const notebooks = JSON.parse(localStorage.getItem('noteflow_notebooks') || '[]');
    const lockedNotebooks = JSON.parse(localStorage.getItem('noteflow_mobile_locks') || '{}');
    await apiFetch('/api/notebooks', {
      method: 'PUT',
      body: JSON.stringify({
        notebooks: Array.isArray(notebooks) ? notebooks : [],
        lockedNotebooks:
          lockedNotebooks && typeof lockedNotebooks === 'object' ? lockedNotebooks : {},
        updatedAt,
      }),
    });
  } catch {
    // Will sync later when online
  }
}
