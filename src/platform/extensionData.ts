import * as SDK from "azure-devops-extension-sdk";
import { CommonServiceIds, IExtensionDataManager, IExtensionDataService } from "./hostServices";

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

/**
 * Whether an extension data call failed because the document or its collection doesn't exist (anymore). The host
 * rejects with its own object rather than an Error: a status and the response text, no message.
 */
export function isMissingDocument(error: unknown): boolean {
  const detail = (error && typeof error === "object" ? error : {}) as { status?: unknown; message?: unknown; responseText?: unknown };
  const text = [detail.message, detail.responseText].filter((part) => typeof part === "string").join(" ") || String(error);
  return detail.status === 404 || /\b404\b|not found|does not exist|doesn't exist/i.test(text);
}
