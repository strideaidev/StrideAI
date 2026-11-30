import * as SDK from "azure-devops-extension-sdk";

/**
 * The contribution's configuration, or undefined before the SDK handshake is done: the SDK throws when asked that early,
 * and the chat asks while rendering, so a throw there would stop the page from ever finishing loading.
 */
export function configurationOrNothing(read: () => unknown = SDK.getConfiguration): unknown {
  try {
    return read();
  } catch {
    return undefined;
  }
}
