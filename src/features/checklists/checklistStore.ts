// Checklists live in the extension's shared data, so everyone in the project sees the same lines and ticks: one
// collection of templates per project (one document per template) and one collection of item documents per project (one
// document per work item). Stored documents are checked on the way out, never trusted.
import { extensionData, isMissingDocument } from "../../platform/extensionData";
import { ChecklistTemplate, cleanChecklistTemplate, cleanItemChecklist, ItemChecklist, MAX_CHECKLIST_TEMPLATES } from "./checklists";

const templateCollection = (projectId: string) => `strideai-checklist-templates-${projectId}`;
const itemCollection = (projectId: string) => `strideai-checklists-${projectId}`;
const SHARED = { scopeType: "Default" };

/** Every template of the project; none when nothing was saved yet. A read that fails for another reason is an error. */
export async function loadChecklistTemplates(projectId: string): Promise<ChecklistTemplate[]> {
  let docs: unknown[];
  try {
    docs = (await (await extensionData()).getDocuments(templateCollection(projectId), SHARED)) as unknown[];
  } catch (error) {
    if (isMissingDocument(error)) return [];
    throw error;
  }
  return (Array.isArray(docs) ? docs : [])
    .map(cleanChecklistTemplate)
    .filter((template): template is ChecklistTemplate => !!template)
    .slice(0, MAX_CHECKLIST_TEMPLATES);
}

/** Saves a template under its ID, replacing the one that was there; returns it as stored. */
export async function saveChecklistTemplate(projectId: string, template: ChecklistTemplate): Promise<ChecklistTemplate> {
  const clean = cleanChecklistTemplate(template);
  if (!clean) throw new Error("A checklist template needs a name and at least one line.");
  await (await extensionData()).setDocument(templateCollection(projectId), { ...clean, __etag: -1 }, SHARED);
  return clean;
}

export async function deleteChecklistTemplate(projectId: string, id: string): Promise<void> {
  try {
    await (await extensionData()).deleteDocument(templateCollection(projectId), id, SHARED);
  } catch (error) {
    // Someone else already deleted it: the list is as the person wanted it.
    if (!isMissingDocument(error)) throw error;
  }
}

type Stored = { checklist: ItemChecklist; etag: number };

async function readItem(projectId: string, workItemId: number): Promise<Stored> {
  try {
    const doc = (await (await extensionData()).getDocument(itemCollection(projectId), String(workItemId), SHARED)) as { __etag?: unknown };
    return { checklist: cleanItemChecklist(doc, workItemId), etag: typeof doc?.__etag === "number" ? doc.__etag : -1 };
  } catch (error) {
    if (isMissingDocument(error)) return { checklist: cleanItemChecklist(undefined, workItemId), etag: -1 };
    throw error;
  }
}

/** One item's ticks and own lines; an empty checklist when nobody touched it yet. */
export async function loadItemChecklist(projectId: string, workItemId: number): Promise<ItemChecklist> {
  return (await readItem(projectId, workItemId)).checklist;
}

/**
 * Changes one item's checklist: reads the stored document, applies `change` and writes it back with the etag it read, so
 * two people ticking at once both keep their tick. A write that lost the race reads again, up to three times.
 */
export async function updateItemChecklist(
  projectId: string,
  workItemId: number,
  change: (current: ItemChecklist) => ItemChecklist,
): Promise<ItemChecklist> {
  let last: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    const stored = await readItem(projectId, workItemId);
    const next = cleanItemChecklist(change(stored.checklist), workItemId);
    try {
      const data = await extensionData();
      // The first change creates the document, which fails when someone else just created it; later ones carry the etag.
      if (stored.etag === -1) await data.createDocument(itemCollection(projectId), next, SHARED);
      else await data.setDocument(itemCollection(projectId), { ...next, __etag: stored.etag }, SHARED);
      return next;
    } catch (error) {
      last = error;
    }
  }
  throw last;
}
