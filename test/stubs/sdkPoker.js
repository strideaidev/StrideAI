// SDK stub with an in-memory, collection-aware extension data service (create, update with etag, delete) and a switchable user.
export const store = new Map();
export const user = { id: "u1", name: "Ayşe", displayName: "Ayşe" };
export function getAccessToken() {
  return Promise.resolve("token");
}
export function getUser() {
  return user;
}
export function getTeamContext() {
  return { id: "t1" };
}
export function getPageContext() {
  return { globalization: { culture: "en-US" } };
}
export function getExtensionContext() {
  return { id: "test" };
}
const key = (collection, options, id) => `${options.scopeType === "User" ? `user:${user.id}` : "shared"}|${collection}|${id}`;
const prefix = (collection, options) => key(collection, options, "");
const copy = (value) => JSON.parse(JSON.stringify(value));
export function ready() {
  return Promise.resolve();
}
export function getHost() {
  return { isHosted: false, serviceVersion: "19.225.34309.2" };
}
export function getWebContext() {
  return { project: { id: "p2", name: "Shop" } };
}
export function getService(id) {
  // The collection address a page learns at start-up; a suite sets SERVICE_LOCATION before it calls initializeAdo.
  if (id === "ms.vss-features.location-service")
    return Promise.resolve({ getServiceLocation: () => Promise.resolve(globalThis.SERVICE_LOCATION) });
  return Promise.resolve({
    getExtensionDataManager: async () => ({
      getDocument: async (collection, id, options) => {
        // A test can make reads fail the way a busy server does (timeout, server error).
        if (globalThis.DATA_FAILURE) throw globalThis.DATA_FAILURE;
        const found = store.get(key(collection, options, id));
        if (!found) throw new Error("Document not found");
        return copy(found);
      },
      getDocuments: async (collection, options) =>
        [...store.entries()].filter(([name]) => name.startsWith(prefix(collection, options))).map(([, value]) => copy(value)),
      createDocument: async (collection, value, options) => {
        const name = key(collection, options, value.id);
        if (store.has(name)) throw new Error("Document already exists");
        const saved = { ...copy(value), __etag: 1 };
        store.set(name, saved);
        return copy(saved);
      },
      setDocument: async (collection, value, options) => {
        const name = key(collection, options, value.id);
        const saved = { ...copy(value), __etag: (store.get(name)?.__etag || 0) + 1 };
        store.set(name, saved);
        return copy(saved);
      },
      updateDocument: async (collection, value, options) => {
        const name = key(collection, options, value.id);
        const current = store.get(name);
        if (!current) throw new Error("Document not found");
        if (value.__etag !== undefined && value.__etag !== -1 && value.__etag !== current.__etag) throw new Error("etag mismatch");
        const saved = { ...copy(value), __etag: current.__etag + 1 };
        store.set(name, saved);
        return copy(saved);
      },
      deleteDocument: async (collection, id, options) => {
        store.delete(key(collection, options, id));
      },
    }),
  });
}
