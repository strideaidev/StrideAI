import * as SDK from "azure-devops-extension-sdk";

/** One of this extension's own contributions. Their IDs start with the extension ID: strideai, or strideai-free-dev for the test listing. */
export function ownContribution(name: string): string {
  const context = SDK.getExtensionContext() as { id: string; extensionId?: string };
  const extension = context.extensionId || context.id.split(".").pop() || "strideai";
  return `${context.id}.${extension}-${name}`;
}
