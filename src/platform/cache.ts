/**
 * Browser-side cache for Azure DevOps metadata plus the assistant's saved notes.
 * Entries refresh in the background as they age, entries with a stamp (a commit ID or a date) reload as soon as
 * the source moves, derived entries are dropped when their source changes, and old entries are swept daily.
 */

const DB_NAME = "strideai-cache";
const STORE = "entries";
// Bump when the shape of cached values changes so old entries are dropped.
const SCHEMA = 1;
const MAX_ENTRIES = 500;
const MAX_AGE = 14 * 24 * 3600 * 1000;

export const HOUR = 3600 * 1000;

interface Entry {
  key: string;
  value: unknown;
  stamp?: string;
  hash: string;
  storedAt: number;
  schema: number;
}

let dbPromise: Promise<IDBDatabase | undefined> | undefined;

function openDb(): Promise<IDBDatabase | undefined> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      try {
        const request = indexedDB.open(DB_NAME, 1);
        request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: "key" });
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

async function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await openDb();
  if (!db) return undefined;
  return new Promise((resolve) => {
    try {
      const transaction = db.transaction(STORE, mode);
      const request = run(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request ? request.result : undefined);
      transaction.onerror = () => resolve(undefined);
      transaction.onabort = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

const memory = new Map<string, Entry>();
const inflight = new Map<string, Promise<unknown>>();

function fingerprint(value: unknown): { hash: string; size: number } {
  const text = JSON.stringify(value) ?? "";
  let hash = 5381;
  for (let index = 0; index < text.length; index++) hash = ((hash << 5) + hash + text.charCodeAt(index)) | 0;
  return { hash: `${text.length}:${hash >>> 0}`, size: text.length };
}

async function readEntry(key: string): Promise<Entry | undefined> {
  const entry = memory.get(key) || (await withStore<Entry>("readonly", (store) => store.get(key)));
  return entry && entry.schema === SCHEMA ? entry : undefined;
}

export interface CacheOptions {
  /** How long a value stays fresh. */
  ttl: number;
  /** Changes whenever the source data changes, for example a commit ID or today's date. */
  stamp?: string;
  /** Key prefix of entries derived from this value; they are dropped when a refresh finds the value changed. */
  dependents?: string;
  /** Values larger than this (in characters of JSON) are kept in memory only. */
  maxSize?: number;
}

const DEFAULT_MAX_SIZE = 2_000_000;

function refresh<T>(key: string, options: CacheOptions, load: () => Promise<T>, previous?: Entry): Promise<T> {
  let pending = inflight.get(key) as Promise<T> | undefined;
  if (!pending) {
    pending = load()
      .then((value) => {
        const { hash, size } = fingerprint(value);
        const next: Entry = { key, value, stamp: options.stamp, hash, storedAt: Date.now(), schema: SCHEMA };
        memory.set(key, next);
        if (size <= (options.maxSize ?? DEFAULT_MAX_SIZE))
          void withStore("readwrite", (store) => {
            store.put(next);
          });
        if (previous && previous.hash !== hash && options.dependents) void invalidate(options.dependents);
        return value;
      })
      .finally(() => inflight.delete(key));
    inflight.set(key, pending);
  }
  return pending;
}

/**
 * Returns a cached value while it is fresh, or loads, stores, and returns a new one.
 * After a third of its lifetime the cached value is still returned but refreshed in the background,
 * so changes in Azure DevOps show up without waiting for the value to expire.
 * Falls back to the last value if loading fails.
 */
export async function cached<T>(key: string, options: CacheOptions, load: () => Promise<T>): Promise<T> {
  const entry = await readEntry(key);
  const sameSource = !!entry && (options.stamp === undefined || entry.stamp === options.stamp);
  const age = entry ? Date.now() - entry.storedAt : Infinity;
  if (entry && sameSource && age < options.ttl) {
    memory.set(key, entry);
    if (age > options.ttl / 3) refresh(key, options, load, entry).catch(() => undefined);
    return entry.value as T;
  }
  try {
    return await refresh(key, options, load, entry);
  } catch (error) {
    if (entry && sameSource) return entry.value as T;
    throw error;
  }
}

/** The stored value for a key, whatever its age or stamp, or undefined; for loaders that build on their previous result. */
export async function peek<T>(key: string): Promise<T | undefined> {
  const entry = await readEntry(key);
  return entry ? (entry.value as T) : undefined;
}

/** Removes every entry whose key starts with prefix. */
export async function invalidate(prefix: string): Promise<void> {
  for (const key of [...memory.keys()]) if (key.startsWith(prefix)) memory.delete(key);
  await withStore("readwrite", (store) => {
    store.delete(IDBKeyRange.bound(prefix, `${prefix}\uffff`));
  });
}

export interface CacheStats {
  entries: number;
}

export async function cacheStats(prefix: string): Promise<CacheStats> {
  const keys = await withStore<IDBValidKey[]>("readonly", (store) => store.getAllKeys(IDBKeyRange.bound(prefix, `${prefix}\uffff`)));
  return { entries: keys ? keys.length : [...memory.keys()].filter((key) => key.startsWith(prefix)).length };
}

const SWEEP_KEY = "strideai:cache-swept";

/** Once a day: drops entries from older schemas, entries older than two weeks, and the oldest entries above the size limit. */
export async function sweepCache(): Promise<void> {
  const now = Date.now();
  if (now - Number(localStorage.getItem(SWEEP_KEY) || 0) < 24 * HOUR) return;
  localStorage.setItem(SWEEP_KEY, String(now));
  const entries = (await withStore<Entry[]>("readonly", (store) => store.getAll())) || [];
  const stale = entries.filter((entry) => entry.schema !== SCHEMA || now - entry.storedAt > MAX_AGE);
  const kept = entries.filter((entry) => !stale.includes(entry)).sort((a, b) => b.storedAt - a.storedAt);
  const doomed = [...stale, ...kept.slice(MAX_ENTRIES)];
  if (!doomed.length) return;
  await withStore("readwrite", (store) => {
    for (const entry of doomed) store.delete(entry.key);
  });
}

export interface Note {
  id: string;
  topic?: string;
  text: string;
  createdAt: number;
  updatedAt: number;
}

const MAX_NOTES = 60;
const NOTE_LIFETIME = 120 * 24 * 3600 * 1000;

function notesKey(projectId: string): string {
  return `strideai:notes:${projectId}`;
}

export function listNotes(projectId: string): Note[] {
  try {
    const notes = JSON.parse(localStorage.getItem(notesKey(projectId)) || "[]") as Note[];
    const now = Date.now();
    return notes.filter((note) => now - note.updatedAt < NOTE_LIFETIME).sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

function writeNotes(projectId: string, notes: Note[]): void {
  try {
    localStorage.setItem(notesKey(projectId), JSON.stringify(notes.slice(0, MAX_NOTES)));
  } catch {
    // Storage is full; notes are best effort.
  }
}

/** Saves a note; a note with the same topic and text, or the note given by replaceId, is updated instead of duplicated. */
export function saveNote(projectId: string, text: string, topic?: string, replaceId?: string): Note {
  const notes = listNotes(projectId);
  const now = Date.now();
  const existing =
    notes.find((note) => note.id === replaceId) ||
    notes.find((note) => (note.topic || "") === (topic || "") && note.text.toLowerCase() === text.toLowerCase());
  const note: Note = existing
    ? { ...existing, text, topic: topic || existing.topic, updatedAt: now }
    : { id: `n${now.toString(36)}${Math.random().toString(36).slice(2, 5)}`, topic, text, createdAt: now, updatedAt: now };
  writeNotes(projectId, [note, ...notes.filter((item) => item.id !== note.id)]);
  return note;
}

export function deleteNote(projectId: string, id: string): boolean {
  const notes = listNotes(projectId);
  const remaining = notes.filter((note) => note.id !== id);
  writeNotes(projectId, remaining);
  return remaining.length !== notes.length;
}

export function clearNotes(projectId: string): void {
  localStorage.removeItem(notesKey(projectId));
}
