import * as SDK from "azure-devops-extension-sdk";
import { CommonServiceIds, IExtensionDataManager, IExtensionDataService } from "azure-devops-extension-api";

let managerPromise: Promise<IExtensionDataManager> | undefined;

/** The extension data manager, created once per page; a failed attempt is retried on the next call. */
export function extensionData(): Promise<IExtensionDataManager> {
  if (!managerPromise) {
    managerPromise = (async () => {
      const service = await SDK.getService<IExtensionDataService>(CommonServiceIds.ExtensionDataService);
      return service.getExtensionDataManager(SDK.getExtensionContext().id, await SDK.getAccessToken());
    })();
    managerPromise.catch(() => {
      managerPromise = undefined;
    });
  }
  return managerPromise;
}

/** Whether an extension data call failed because the document or its collection doesn't exist (anymore). */
export function isMissingDocument(error: unknown): boolean {
  const text = error instanceof Error ? error.message : String(error);
  return /\b404\b|not found|does not exist|doesn't exist/i.test(text);
}
