const LOCKS_KEY = 'noteflow_mobile_locks';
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

function getLocksMap() {
  try {
    const raw = localStorage.getItem(LOCKS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveLocksMap(map) {
  localStorage.setItem(LOCKS_KEY, JSON.stringify(map));
}

export function isNotebookProtected(notebookName) {
  const clean = String(notebookName || '').trim();
  if (!clean) return false;
  return Boolean(getLocksMap()[clean]);
}

export function isNoteLocked(note) {
  if (!note) return false;
  const nb = String(note.notebook || '').trim();
  if (note.encrypted && !unlockedKeys.has(nb)) return true;
  if (isNotebookProtected(nb) && !unlockedKeys.has(nb)) return true;
  return false;
}

export function isProtectedNotebookNote(note) {
  if (!note) return false;
  return Boolean(note.encrypted || isNotebookProtected(note.notebook));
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
  const cipherBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);
  return {
    iv: bytesToBase64(iv),
    ct: bytesToBase64(new Uint8Array(cipherBuf)),
  };
}

async function decryptJsonWithKey(key, ivB64, ctB64) {
  const iv = base64ToBytes(ivB64);
  const ct = base64ToBytes(ctB64);
  const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
  return JSON.parse(new TextDecoder().decode(plainBuf));
}

export async function setNotebookPassword(notebookName, password) {
  const clean = String(notebookName || '').trim();
  if (!clean || !password) throw new Error('Notebook name and password are required');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await deriveNotebookKey(password, salt);
  const verifier = await encryptJsonWithKey(key, { check: VERIFIER_TEXT });
  const map = getLocksMap();
  map[clean] = { salt: bytesToBase64(salt), verifier };
  saveLocksMap(map);
  unlockedKeys.set(clean, key);
}

export function removeNotebookPassword(notebookName) {
  const clean = String(notebookName || '').trim();
  const map = getLocksMap();
  delete map[clean];
  saveLocksMap(map);
  unlockedKeys.delete(clean);
}

export function lockNotebookSession(notebookName) {
  const clean = String(notebookName || '').trim();
  unlockedKeys.delete(clean);
}

/** Decrypt an encrypted note using the active session key for its notebook. */
export async function decryptNoteWithSessionKey(note) {
  if (!note?.encrypted || !note?.iv || !note?.ct) return null;
  const nb = String(note.notebook || '').trim();
  const key = unlockedKeys.get(nb);
  if (!key) return null;
  return decryptJsonWithKey(key, note.iv, note.ct);
}

export async function unlockNoteWithPassword(note, password) {
  const nb = String(note?.notebook || '').trim();
  const lockEntry = getLocksMap()[nb];
  const saltB64 = note?.salt || lockEntry?.salt;
  if (!saltB64) {
    throw new Error('Missing encryption salt on this note. Re-save it in FlowSuite.');
  }

  const key = await deriveNotebookKey(password, base64ToBytes(saltB64));
  let decryptedPayload = null;
  if (note?.encrypted && note?.iv && note?.ct) {
    try {
      decryptedPayload = await decryptJsonWithKey(key, note.iv, note.ct);
    } catch {
      throw new Error('Incorrect password');
    }
  } else if (lockEntry?.verifier) {
    try {
      const v = await decryptJsonWithKey(key, lockEntry.verifier.iv, lockEntry.verifier.ct);
      if (v?.check !== VERIFIER_TEXT) throw new Error('Incorrect password');
    } catch {
      throw new Error('Incorrect password');
    }
  }

  if (!lockEntry || lockEntry.salt !== saltB64) {
    const map = getLocksMap();
    const verifier = await encryptJsonWithKey(key, { check: VERIFIER_TEXT });
    map[nb] = { salt: saltB64, verifier };
    saveLocksMap(map);
  }

  unlockedKeys.set(nb, key);
  return {
    key,
    decrypted: decryptedPayload,
  };
}

export async function encryptPayloadIfProtected(record) {
  const nb = String(record.notebook || '').trim();
  const lockEntry = getLocksMap()[nb];
  const key = unlockedKeys.get(nb);
  if (!lockEntry && !record.encrypted) {
    return record;
  }
  if (!key) {
    if (record.encrypted && record.iv && record.ct) {
      return record;
    }
    throw new Error(`Notebook "${nb}" is locked`);
  }

  const { iv, ct } = await encryptJsonWithKey(key, {
    html: record.html || '',
    tags: Array.isArray(record.tags) ? record.tags : [],
    links: [],
  });

  return {
    ...record,
    encrypted: true,
    salt: record.salt || lockEntry?.salt || '',
    iv,
    ct,
    html: '',
    content: '',
    tags: [],
  };
}
