const DB_NAME = 'noteflow-mobile';
const DB_VERSION = 1;

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('notes')) {
        db.createObjectStore('notes', { keyPath: 'path' });
      }
      if (!db.objectStoreNames.contains('queue')) {
        db.createObjectStore('queue', { keyPath: 'path' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function withStore(storeName, mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    const result = fn(store);
    tx.oncomplete = () => resolve(result?.result);
    tx.onerror = () => reject(tx.error);
  });
}

export async function getAllNotes() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('notes', 'readonly');
    const req = tx.objectStore('notes').getAll();
    req.onsuccess = () => {
      const list = req.result || [];
      list.sort((a, b) => (b.mtimeMs || 0) - (a.mtimeMs || 0));
      resolve(list);
    };
    req.onerror = () => reject(req.error);
  });
}

export function getNote(notePath) {
  return withStore('notes', 'readonly', (store) => store.get(notePath));
}

export function putNote(note) {
  return withStore('notes', 'readwrite', (store) => store.put(note));
}

export function removeNote(notePath) {
  return withStore('notes', 'readwrite', (store) => store.delete(notePath));
}

export async function getQueue() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('queue', 'readonly');
    const req = tx.objectStore('queue').getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

export function enqueueMutation(mutation) {
  return withStore('queue', 'readwrite', (store) =>
    store.put({ ...mutation, updatedAt: Date.now() })
  );
}

export function dequeueMutation(notePath) {
  return withStore('queue', 'readwrite', (store) => store.delete(notePath));
}
