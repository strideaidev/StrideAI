// SDK stub with an in-memory extension data service, for settings tests.
export const documents = new Map();
export function getAccessToken() {
  return Promise.resolve("token");
}
export function getAppToken() {
  return Promise.resolve("signed-app-token");
}
export function getHost() {
  return { id: "550e8400-e29b-41d4-a716-446655440000", name: "contoso", isHosted: true, serviceVersion: "" };
}
/** Tests clear `project` to stand for a page in Organization Settings, which has none. */
export const webContext = { project: { id: "550e8400-e29b-41d4-a716-446655440001", name: "Project" } };
export function getWebContext() {
  return webContext;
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
export function getService() {
  return Promise.resolve({
    getExtensionDataManager: async () => ({
      getDocument: async (collection, id, options) => {
        const key = `${options.scopeType}:${id}`;
        if (!documents.has(key)) throw new Error("Document not found");
        return documents.get(key);
      },
      // Like the real service: a write that carries an etag is refused when the stored document has moved on (-1 always
      // writes), every write gives the document a new etag, and creating fails when the document exists.
      setDocument: async (collection, value, options) => {
        const key = `${options.scopeType}:${value.id}`;
        const stored = documents.get(key);
        if (stored && typeof value.__etag === "number" && value.__etag !== -1 && stored.__etag !== value.__etag)
          throw new Error("The document has been modified (409)");
        const saved = { ...value, __etag: ((stored && stored.__etag) || 0) + 1 };
        documents.set(key, saved);
        return saved;
      },
      createDocument: async (collection, value, options) => {
        const key = `${options.scopeType}:${value.id}`;
        if (documents.has(key)) throw new Error("The document already exists (409)");
        const saved = { ...value, __etag: 1 };
        documents.set(key, saved);
        return saved;
      },
      getDocuments: async (collection, options) =>
        [...documents.entries()].filter(([key]) => key.startsWith(`${options.scopeType}:`)).map(([, value]) => value),
      deleteDocument: async (collection, id, options) => {
        const key = `${options.scopeType}:${id}`;
        if (!documents.has(key)) throw new Error("Document not found (404)");
        documents.delete(key);
      },
    }),
  });
}
