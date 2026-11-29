// SDK stub for an Azure DevOps Server whose configured public URL differs from the address people browse to.
const documents = new Map();
export function ready() {
  return Promise.resolve();
}
export function getAccessToken() {
  return Promise.resolve("token");
}
export function getHost() {
  return { isHosted: false, serviceVersion: "19.225.34309.2" };
}
export function getWebContext() {
  return { project: globalThis.WEB_PROJECT === undefined ? { id: "p1", name: "Shop" } : globalThis.WEB_PROJECT };
}
export function getPageContext() {
  return { globalization: { culture: "en-US" } };
}
export function getExtensionContext() {
  return { id: "strideai.strideai-free-dev" };
}
export function getService(id) {
  if (id === "ms.vss-features.location-service") {
    return Promise.resolve({ getServiceLocation: () => Promise.resolve(globalThis.SERVICE_LOCATION) });
  }
  if (id === "ms.vss-tfs-web.tfs-page-data-service") {
    if (globalThis.PAGE_PROJECT === "missing") return Promise.reject(new Error("Service not found"));
    return Promise.resolve({ getProject: () => Promise.resolve(globalThis.PAGE_PROJECT) });
  }
  return Promise.resolve({
    getExtensionDataManager: async () => ({
      getDocument: async (collection, docId, options) => {
        const key = `${options.scopeType}:${docId}`;
        if (!documents.has(key)) throw new Error("Document not found");
        return documents.get(key);
      },
      setDocument: async (collection, value, options) => {
        documents.set(`${options.scopeType}:${value.id}`, value);
        return value;
      },
    }),
  });
}
