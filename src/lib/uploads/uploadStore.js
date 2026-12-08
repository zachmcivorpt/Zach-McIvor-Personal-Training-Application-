// The phone's copy of every unfinished upload (#354): the prepared file
// itself plus the job (where it's going, the resumable session URL, the
// finished attachment once uploaded). IndexedDB keeps Blobs on disk, so a
// closed app, a rebuilt iPhone web view or a reload picks the upload up
// again instead of losing the video. Removed the moment the message is
// sent (or the person cancels). Every call is best-effort: a phone without
// IndexedDB (private browsing) still uploads, it just can't survive a reload.
const DB_NAME = "apexUploads";
const STORE = "jobs";

let dbPromise = null;
function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      const idb = globalThis.indexedDB;
      if (!idb) return resolve(null);
      const req = idb.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "id" });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

function tx(mode, fn) {
  return openDb().then(
    (db) =>
      new Promise((resolve) => {
        if (!db) return resolve(null);
        try {
          const t = db.transaction(STORE, mode);
          const out = fn(t.objectStore(STORE));
          t.oncomplete = () => resolve(out?.result ?? null);
          t.onerror = () => resolve(null);
          t.onabort = () => resolve(null);
        } catch {
          resolve(null);
        }
      })
  );
}

export const idbUploadStore = {
  // `record.blob` is written once (with the job); later saves pass no blob
  // and keep the stored one, so progress saves never rewrite the video.
  async put(record) {
    if (record.blob) return tx("readwrite", (s) => s.put(record));
    return openDb().then(
      (db) =>
        new Promise((resolve) => {
          if (!db) return resolve(null);
          try {
            const t = db.transaction(STORE, "readwrite");
            const s = t.objectStore(STORE);
            const get = s.get(record.id);
            get.onsuccess = () => {
              const prev = get.result;
              if (prev) s.put({ ...record, blob: prev.blob });
            };
            t.oncomplete = () => resolve(true);
            t.onerror = () => resolve(null);
            t.onabort = () => resolve(null);
          } catch {
            resolve(null);
          }
        })
    );
  },
  remove(id) {
    return tx("readwrite", (s) => s.delete(id));
  },
  async list(uid) {
    const all = (await tx("readonly", (s) => s.getAll())) || [];
    return all.filter((r) => r && r.uid === uid);
  },
};

// For tests and phones with no IndexedDB.
export function memoryUploadStore() {
  const map = new Map();
  return {
    map,
    async put(record) {
      const prev = map.get(record.id);
      map.set(record.id, record.blob ? { ...record } : prev ? { ...record, blob: prev.blob } : null);
      if (!map.get(record.id)) map.delete(record.id);
      return true;
    },
    async remove(id) {
      map.delete(id);
    },
    async list(uid) {
      return [...map.values()].filter((r) => r.uid === uid);
    },
  };
}
