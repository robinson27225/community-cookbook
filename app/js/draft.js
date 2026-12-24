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

export const loadDraft = (key = 'current') => run('readonly', (s) => s.get(key));
export const saveDraft = (draft, key = 'current') => run('readwrite', (s) => s.put(draft, key));
export const clearDraft = (key = 'current') => run('readwrite', (s) => s.delete(key));
/** Where a member's unsent form waits while someone else is logged in on this browser. */
export const asideKey = (name) => `aside:${name}`;

export function remember(key, value) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch { /* nothing to do */ }
}

export function recall(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
