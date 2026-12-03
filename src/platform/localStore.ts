// A small key-value store in this browser for work in progress that must outlive a reload but never leaves the device,
// such as a backlog draft being reviewed. Kept apart from the cache, whose daily sweep drops old entries.
// When the browser blocks storage (a private window), values live in memory for the session.

const DB_NAME = "strideai-local";
const STORE = "values";

let dbPromise: Promise<IDBDatabase | undefined> | undefined;
const memory = new Map<string, unknown>();

function openDb(): Promise<IDBDatabase | undefined> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      try {
        const request = indexedDB.open(DB_NAME, 1);
        request.onupgradeneeded = () => request.result.createObjectStore(STORE);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(undefined);
        request.onblocked = () => resolve(undefined);
      } catch {
        resolve(undefined);
      }
    });
  }
  return dbPromise;
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await openDb();
  if (!db) return undefined;
  return new Promise((resolve) => {
    try {
      const transaction = db.transaction(STORE, mode);
      const request = action(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request ? request.result : undefined);
      transaction.onerror = () => resolve(undefined);
      transaction.onabort = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

export async function localGet<T>(key: string): Promise<T | undefined> {
  if (memory.has(key)) return memory.get(key) as T;
  const value = await run<T>("readonly", (store) => store.get(key));
  if (value !== undefined) memory.set(key, value);
  return value;
}

export async function localPut(key: string, value: unknown): Promise<void> {
  memory.set(key, value);
  await run("readwrite", (store) => {
    store.put(value, key);
  });
}

export async function localDelete(key: string): Promise<void> {
  memory.delete(key);
  await run("readwrite", (store) => {
    store.delete(key);
  });
}

/** Keys that start with prefix, from the browser store and this session. */
export async function localKeys(prefix: string): Promise<string[]> {
  const stored = (await run<IDBValidKey[]>("readonly", (store) => store.getAllKeys(IDBKeyRange.bound(prefix, `${prefix}￿`)))) || [];
  return [...new Set([...stored.map(String), ...[...memory.keys()].filter((key) => key.startsWith(prefix))])];
}
