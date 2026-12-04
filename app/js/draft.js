// Keeps the unsent form in this browser (IndexedDB, because photos are too big for localStorage). Every call is
// allowed to fail quietly: a private window simply keeps no draft.
const DB = 'wikitree-cookbook';
const STORE = 'draft';

function run(mode, action) {
  return new Promise((resolve) => {
    try {
      const open = indexedDB.open(DB, 1);
      open.onupgradeneeded = () => open.result.createObjectStore(STORE);
      open.onerror = () => resolve(null);
      open.onsuccess = () => {
        const tx = open.result.transaction(STORE, mode);
        const request = action(tx.objectStore(STORE));
        tx.oncomplete = () => { open.result.close(); resolve(request.result ?? null); };
        tx.onerror = tx.onabort = () => { open.result.close(); resolve(null); };
      };
    } catch {
      resolve(null);
    }
  });
}

export const loadDraft = () => run('readonly', (s) => s.get('current'));
export const saveDraft = (draft) => run('readwrite', (s) => s.put(draft, 'current'));
export const clearDraft = () => run('readwrite', (s) => s.delete('current'));

export function remember(key, value) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch { /* nothing to do */ }
}

export function recall(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
