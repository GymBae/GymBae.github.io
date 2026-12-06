/**
 * gifstore.js
 * Uploaded GIFs are Blobs stored in IndexedDB (localStorage is far too small).
 * The JSON data only stores { type: 'upload', value: <id> }.
 */

const DB_NAME = 'liftlog-media';
const STORE = 'gifs';
let dbPromise = null;
const urlCache = new Map(); // id → object URL

export const idbSupported = () => 'indexedDB' in window;

function openDb() {
  if (!idbSupported()) return Promise.reject(new Error('IndexedDB is not supported in this browser.'));
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('The media database is blocked by another tab.'));
    });
    dbPromise.catch(() => { dbPromise = null; });
  }
  return dbPromise;
}

/** Run one request inside a transaction and resolve with its result when the transaction completes. */
function run(mode, makeRequest) {
  return openDb().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = makeRequest(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req ? req.result : undefined);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
  }));
}

export const putGif = (id, blob) => run('readwrite', (s) => s.put(blob, id));
export const getGif = (id) => run('readonly', (s) => s.get(id));
export const listGifIds = () => run('readonly', (s) => s.getAllKeys());

export function deleteGif(id) {
  revoke(id);
  return run('readwrite', (s) => s.delete(id));
}

export function clearGifs() {
  urlCache.forEach((_, id) => revoke(id));
  return run('readwrite', (s) => s.clear());
}

function revoke(id) {
  const url = urlCache.get(id);
  if (url) URL.revokeObjectURL(url);
  urlCache.delete(id);
}

/** Turn a stored GIF reference into an <img src>. Resolves null if missing. */
export async function resolveGifSrc(gif) {
  if (!gif) return null;
  if (gif.type === 'url') return gif.value;
  if (gif.type === 'path') return normalizeRepoPath(gif.value);
  if (gif.type === 'upload') {
    if (urlCache.has(gif.value)) return urlCache.get(gif.value);
    const blob = await getGif(gif.value);
    if (!blob) return null;
    const url = URL.createObjectURL(blob);
    urlCache.set(gif.value, url);
    return url;
  }
  return null;
}

/** "/gifs/a.gif" or "./gifs/a.gif" → "gifs/a.gif" (relative, so GitHub Pages sub-paths work). */
export function normalizeRepoPath(p) {
  return String(p || '').trim().replace(/\\/g, '/').replace(/^(\.\/)+/, '').replace(/^\/+/, '');
}

/* ------------------------------------------------------------------ backup support */

const blobToDataURL = (blob) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(r.result);
  r.onerror = () => reject(r.error);
  r.readAsDataURL(blob);
});

async function dataURLToBlob(dataUrl) {
  const res = await fetch(dataUrl);
  return res.blob();
}

/** { id: dataURL } for the given ids (used by "Export data"). */
export async function exportMedia(ids) {
  const out = {};
  for (const id of ids) {
    const blob = await getGif(id);
    if (blob) out[id] = await blobToDataURL(blob);
  }
  return out;
}

/** Restore GIFs from a backup's media map. Returns how many were restored. */
export async function importMedia(media) {
  let count = 0;
  for (const [id, dataUrl] of Object.entries(media || {})) {
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) continue;
    const blob = await dataURLToBlob(dataUrl);
    revoke(id);
    await putGif(id, blob);
    count++;
  }
  return count;
}

/** Delete stored GIFs that nothing references any more. */
export async function gcGifs(referencedIds) {
  if (!idbSupported()) return 0;
  const keys = await listGifIds();
  let removed = 0;
  for (const key of keys) {
    if (!referencedIds.has(key)) { await deleteGif(key); removed++; }
  }
  return removed;
}

/** Rough storage usage, if the browser supports it. */
export async function storageEstimate() {
  try {
    if (navigator.storage?.estimate) return await navigator.storage.estimate();
  } catch { /* ignore */ }
  return null;
}
