export function ready() {
  return Promise.resolve();
}
export function getAccessToken() {
  return Promise.resolve("token");
}
export function getTeamContext() {
  return { id: "t1" };
}
export function getHost() {
  return { isHosted: false };
}
export function getWebContext() {
  return { project: { id: "p1", name: "Fabrikam" } };
}
export function getPageContext() {
  return { globalization: { culture: "en-US" } };
}
export function getService() {
  return Promise.resolve({ getServiceLocation: () => Promise.resolve("http://tfs.contoso.local/tfs/DefaultCollection/") });
}
export function getExtensionContext() {
  return { id: "test" };
}
