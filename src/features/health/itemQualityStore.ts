import { extensionData } from "../../platform/extensionData";
import { COLLECTION, SCOPE } from "./healthStore";
import { appendCheck, ItemCheck } from "./itemQuality";

const itemsDocId = (projectId: string) => `items-${projectId}`;

interface ChecksDocument {
  id: string;
  checks: ItemCheck[];
  __etag?: number;
}

/** Every Quality Lens check of single items in the project, oldest first. */
export async function loadItemChecks(projectId: string): Promise<ItemCheck[]> {
  try {
    const doc = (await (await extensionData()).getDocument(COLLECTION, itemsDocId(projectId), SCOPE)) as ChecksDocument;
    return Array.isArray(doc?.checks) ? doc.checks : [];
  } catch {
    return [];
  }
}

/** Records a check of one item so the next one can show what changed; the extension's own data, no approval needed. */
export async function saveItemCheck(projectId: string, check: ItemCheck): Promise<void> {
  const checks = appendCheck(await loadItemChecks(projectId), check);
  await (await extensionData()).setDocument(COLLECTION, { id: itemsDocId(projectId), checks, __etag: -1 }, SCOPE);
}
