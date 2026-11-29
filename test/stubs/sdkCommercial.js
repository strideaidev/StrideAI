export * from "./sdkModels";
export function getAppToken() {
  return fetch("/fixture/app-token").then((response) => response.json());
}
