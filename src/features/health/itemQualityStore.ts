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

const SAVE_TRIES = 3;

/**
 * Records a check of one item so the next one can show what changed; the extension's own data, no approval needed.
 * Everyone in the project writes the same document, so the write carries the etag it read: when someone else saved in
 * between, it is refused, and the check is added to the newer document instead of replacing it.
 */
export async function saveItemCheck(projectId: string, check: ItemCheck): Promise<void> {
  const data = await extensionData();
  const id = itemsDocId(projectId);
  for (let attempt = 1; ; attempt++) {
    let doc: ChecksDocument | undefined;
    try {
      doc = (await data.getDocument(COLLECTION, id, SCOPE)) as ChecksDocument;
    } catch {
      doc = undefined;
    }
    const checks = appendCheck(Array.isArray(doc?.checks) ? doc.checks : [], check);
    try {
      // A document that doesn't exist yet is created, which fails when someone else created it a moment ago.
      if (doc) await data.setDocument(COLLECTION, { id, checks, __etag: doc.__etag ?? -1 }, SCOPE);
      else await data.createDocument(COLLECTION, { id, checks }, SCOPE);
      return;
    } catch (error) {
      if (attempt >= SAVE_TRIES) throw error;
    }
  }
}
