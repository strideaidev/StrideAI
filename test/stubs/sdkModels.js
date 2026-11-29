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
      setDocument: async (collection, value, options) => {
        documents.set(`${options.scopeType}:${value.id}`, value);
        return value;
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
