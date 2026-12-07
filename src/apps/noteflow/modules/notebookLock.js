import { invoke } from '@tauri-apps/api/core';
import { getSettings, updateSettings } from '../../../shared/settingsStore.js';

const PBKDF2_ITERATIONS = 150000;
const VERIFIER_TEXT = 'noteflow-lock-v1';

const unlockedKeys = new Map();

function bytesToBase64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function base64ToBytes(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function getLockedNotebooksMap() {
  const map = getSettings().lockedNotebooks;
  return map && typeof map === 'object' ? map : {};
}

export function isNotebookProtected(notebookName) {
  const clean = String(notebookName || '').trim();
  if (!clean) return false;
  return Boolean(getLockedNotebooksMap()[clean]);
}

export function isNotebookUnlocked(notebookName) {
  const clean = String(notebookName || '').trim();
  if (!clean) return false;
  return unlockedKeys.has(clean);
}

export function isNotebookLocked(notebookName) {
  return isNotebookProtected(notebookName) && !isNotebookUnlocked(notebookName);
}

async function deriveNotebookKey(password, saltBytes) {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

async function encryptJsonWithKey(key, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(JSON.stringify(obj));
  const cipherBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    encoded
  );
  return {
    iv: bytesToBase64(iv),
    ct: bytesToBase64(new Uint8Array(cipherBuf)),
  };
}

async function decryptJsonWithKey(key, ivB64, ctB64) {
  const iv = base64ToBytes(ivB64);
  const ct = base64ToBytes(ctB64);
  const plainBuf = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv },
    key,
    ct
  );
  const text = new TextDecoder().decode(plainBuf);
  return JSON.parse(text);
}

export async function setNotebookPassword(notebookName, password) {
  const clean = String(notebookName || '').trim();
  if (!clean) throw new Error('Notebook name is required');
  if (!password) throw new Error('Password cannot be empty');

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await deriveNotebookKey(password, salt);
  const verifier = await encryptJsonWithKey(key, { check: VERIFIER_TEXT });

  const current = { ...getLockedNotebooksMap() };
  current[clean] = {
    salt: bytesToBase64(salt),
    verifier,
  };
  updateSettings({ lockedNotebooks: current });
  unlockedKeys.set(clean, key);
  const s = getSettings();
  invoke('write_notebooks_meta', {
    content: JSON.stringify({
      notebooks: Array.isArray(s.notebooks) ? s.notebooks : [],
      lockedNotebooks: current,
      updatedAt: Date.now(),
    }, null, 2),
  }).catch(() => {});
}

export async function unlockNotebookWithPassword(notebookName, password) {
  const clean = String(notebookName || '').trim();
  const entry = getLockedNotebooksMap()[clean];
  if (!entry?.salt || !entry?.verifier) {
    throw new Error('Notebook is not password-protected');
  }
  const key = await deriveNotebookKey(password, base64ToBytes(entry.salt));
  try {
    const parsed = await decryptJsonWithKey(key, entry.verifier.iv, entry.verifier.ct);
    if (parsed?.check !== VERIFIER_TEXT) {
      throw new Error('Invalid password');
    }
  } catch {
    throw new Error('Incorrect password');
  }
  unlockedKeys.set(clean, key);
  return key;
}

export function lockNotebookSession(notebookName) {
  const clean = String(notebookName || '').trim();
  unlockedKeys.delete(clean);
}

export function removeNotebookPassword(notebookName) {
  const clean = String(notebookName || '').trim();
  const current = { ...getLockedNotebooksMap() };
  delete current[clean];
  updateSettings({ lockedNotebooks: current });
  unlockedKeys.delete(clean);
  const s = getSettings();
  invoke('write_notebooks_meta', {
    content: JSON.stringify({
      notebooks: Array.isArray(s.notebooks) ? s.notebooks : [],
      lockedNotebooks: current,
      updatedAt: Date.now(),
    }, null, 2),
  }).catch(() => {});
}

export async function encryptNoteForStorage(note) {
  const nb = String(note.notebook || '').trim();
  const lockEntry = getLockedNotebooksMap()[nb];
  if (!lockEntry) {
    return note;
  }
  const key = unlockedKeys.get(nb);
  if (!key) {
    if (note.encrypted && note.iv && note.ct) {
      return {
        id: note.id,
        title: note.title ?? '',
        notebook: nb,
        pinned: Boolean(note.pinned),
        encrypted: true,
        salt: note.salt || lockEntry.salt || '',
        iv: note.iv,
        ct: note.ct,
        createdAt: note.createdAt,
        updatedAt: note.updatedAt,
      };
    }
    throw new Error(`Notebook "${nb}" is locked`);
  }

  const secretPayload = {
    html: note.html ?? '',
    tags: Array.isArray(note.tags) ? note.tags : [],
    links: Array.isArray(note.links) ? note.links : [],
    reminderAt: note.reminderAt || null,
    reminderFiredFor: note.reminderFiredFor || null,
    entryDate: note.entryDate || null,
  };
  const { iv, ct } = await encryptJsonWithKey(key, secretPayload);
  return {
    id: note.id,
    title: note.title ?? '',
    notebook: nb,
    pinned: Boolean(note.pinned),
    encrypted: true,
    salt: lockEntry.salt || '',
    iv,
    ct,
    createdAt: note.createdAt,
    updatedAt: note.updatedAt,
  };
}

export async function decryptNoteFromRecord(obj) {
  const nb = typeof obj.notebook === 'string' ? obj.notebook.trim() : '';
  if (!obj.encrypted) {
    return {
      id: obj.id,
      title: obj.title || '',
      html: obj.html || '',
      tags: Array.isArray(obj.tags) ? obj.tags : [],
      notebook: nb,
      pinned: Boolean(obj.pinned),
      reminderAt: obj.reminderAt || null,
      reminderFiredFor: obj.reminderFiredFor || null,
      entryDate: obj.entryDate || null,
      links: Array.isArray(obj.links) ? obj.links : [],
      encrypted: false,
      locked: false,
      createdAt: obj.createdAt || Date.now(),
      updatedAt: obj.updatedAt || Date.now(),
    };
  }

  const key = unlockedKeys.get(nb);
  if (!key) {
    return {
      id: obj.id,
      title: obj.title || '',
      html: '',
      tags: [],
      notebook: nb,
      pinned: Boolean(obj.pinned),
      reminderAt: null,
      reminderFiredFor: null,
      entryDate: null,
      links: [],
      encrypted: true,
      iv: obj.iv,
      ct: obj.ct,
      locked: true,
      createdAt: obj.createdAt || Date.now(),
      updatedAt: obj.updatedAt || Date.now(),
    };
  }

  try {
    const plain = await decryptJsonWithKey(key, obj.iv, obj.ct);
    return {
      id: obj.id,
      title: obj.title || plain.title || '',
      html: plain.html || '',
      tags: Array.isArray(plain.tags) ? plain.tags : [],
      notebook: nb,
      pinned: Boolean(obj.pinned),
      reminderAt: plain.reminderAt || null,
      reminderFiredFor: plain.reminderFiredFor || null,
      entryDate: plain.entryDate || null,
      links: Array.isArray(plain.links) ? plain.links : [],
      encrypted: true,
      iv: obj.iv,
      ct: obj.ct,
      locked: false,
      createdAt: obj.createdAt || Date.now(),
      updatedAt: obj.updatedAt || Date.now(),
    };
  } catch {
    return {
      id: obj.id,
      title: obj.title || '',
      html: '',
      tags: [],
      notebook: nb,
      pinned: Boolean(obj.pinned),
      reminderAt: null,
      reminderFiredFor: null,
      entryDate: null,
      links: [],
      encrypted: true,
      iv: obj.iv,
      ct: obj.ct,
      locked: true,
      createdAt: obj.createdAt || Date.now(),
      updatedAt: obj.updatedAt || Date.now(),
    };
  }
}

/**
 * Opens an in-app password dialog for locking, unlocking, or managing a notebook.
 */
export function openNotebookLockModal({
  notebookName,
  mode, // 'unlock' | 'set' | 'manage'
  onUnlock,
  onSetPassword,
  onLockNow,
  onRemovePassword,
}) {
  const host = document.querySelector('.app-notes #nf-app-shell') || document.body;
  const backdrop = document.createElement('div');
  backdrop.className = 'nf-modal-backdrop nf-confirm-backdrop';

  const modal = document.createElement('div');
  modal.className = 'nf-confirm-modal nf-lock-modal';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');

  const titleEl = document.createElement('h3');
  titleEl.className = 'nf-confirm-title';

  const descEl = document.createElement('p');
  descEl.className = 'nf-confirm-message';

  const errorEl = document.createElement('p');
  errorEl.className = 'nf-lock-error hidden';

  const form = document.createElement('form');
  form.className = 'nf-lock-form';

  const passInput = document.createElement('input');
  passInput.type = 'password';
  passInput.className = 'nf-lock-input';
  passInput.placeholder = mode === 'set' ? 'Create password' : 'Enter password';
  passInput.autocomplete = 'off';

  const confirmInput = document.createElement('input');
  confirmInput.type = 'password';
  confirmInput.className = 'nf-lock-input';
  confirmInput.placeholder = 'Confirm password';
  confirmInput.autocomplete = 'off';

  const actions = document.createElement('div');
  actions.className = 'nf-confirm-actions';

  const close = () => backdrop.remove();

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'btn-secondary';
  cancelBtn.textContent = 'Cancel';
  cancelBtn.addEventListener('click', close);

  if (mode === 'manage') {
    titleEl.textContent = `Locked Notebook: ${notebookName}`;
    descEl.textContent = 'This notebook is currently unlocked for this session.';

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'btn-danger';
    removeBtn.textContent = 'Remove Password';
    removeBtn.addEventListener('click', async () => {
      removeBtn.disabled = true;
      try {
        await onRemovePassword?.();
        close();
      } catch (err) {
        errorEl.textContent = err?.message || 'Failed to remove password';
        errorEl.classList.remove('hidden');
        removeBtn.disabled = false;
      }
    });

    const lockBtn = document.createElement('button');
    lockBtn.type = 'button';
    lockBtn.className = 'btn-primary';
    lockBtn.textContent = 'Lock Now';
    lockBtn.addEventListener('click', async () => {
      await onLockNow?.();
      close();
    });

    actions.append(cancelBtn, removeBtn, lockBtn);
    modal.append(titleEl, descEl, errorEl, actions);
  } else {
    titleEl.textContent =
      mode === 'set' ? `Lock "${notebookName}"` : `Unlock "${notebookName}"`;
    descEl.textContent =
      mode === 'set'
        ? 'Notes in this notebook will be encrypted with AES-GCM on disk.'
        : 'Enter the password to decrypt notes in this notebook.';

    const submitBtn = document.createElement('button');
    submitBtn.type = 'submit';
    submitBtn.className = 'btn-primary';
    submitBtn.textContent = mode === 'set' ? 'Lock Notebook' : 'Unlock';

    form.appendChild(passInput);
    if (mode === 'set') form.appendChild(confirmInput);
    actions.append(cancelBtn, submitBtn);
    form.append(errorEl, actions);

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      errorEl.classList.add('hidden');
      const pw = passInput.value;
      if (!pw) {
        errorEl.textContent = 'Please enter a password.';
        errorEl.classList.remove('hidden');
        return;
      }
      if (mode === 'set' && pw !== confirmInput.value) {
        errorEl.textContent = 'Passwords do not match.';
        errorEl.classList.remove('hidden');
        return;
      }
      submitBtn.disabled = true;
      try {
        if (mode === 'set') {
          await onSetPassword?.(pw);
        } else {
          await onUnlock?.(pw);
        }
        close();
      } catch (err) {
        errorEl.textContent = err?.message || 'Operation failed';
        errorEl.classList.remove('hidden');
        submitBtn.disabled = false;
        passInput.focus();
      }
    });

    modal.append(titleEl, descEl, form);
  }

  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) close();
  });

  backdrop.appendChild(modal);
  host.appendChild(backdrop);
  if (mode !== 'manage') passInput.focus();
}
