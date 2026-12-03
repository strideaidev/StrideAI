// Task templates live in the extension's shared data, one collection per project and one document per template, so
// everyone in the project sees the same list. Stored documents are checked on the way out, never trusted.
import { extensionData, isMissingDocument } from "../../platform/extensionData";
import { cleanTemplate, MAX_TEMPLATES, TaskTemplate } from "./templates";

const collection = (projectId: string) => `strideai-task-templates-${projectId}`;
const SHARED = { scopeType: "Default" };

/** Every template of the project; none when nothing was saved yet. A read that fails for another reason is an error. */
export async function loadTemplates(projectId: string): Promise<TaskTemplate[]> {
  let docs: unknown[];
  try {
    docs = (await (await extensionData()).getDocuments(collection(projectId), SHARED)) as unknown[];
  } catch (error) {
    if (isMissingDocument(error)) return [];
    throw error;
  }
  return (Array.isArray(docs) ? docs : [])
    .map(cleanTemplate)
    .filter((template): template is TaskTemplate => !!template)
    .slice(0, MAX_TEMPLATES);
}

/** Saves a template under its ID, replacing the one that was there; returns it as stored. */
export async function saveTemplate(projectId: string, template: TaskTemplate): Promise<TaskTemplate> {
  const clean = cleanTemplate(template);
  if (!clean) throw new Error("A template needs a name and at least one item with a title.");
  await (await extensionData()).setDocument(collection(projectId), { ...clean, __etag: -1 }, SHARED);
  return clean;
}

export async function deleteTemplate(projectId: string, id: string): Promise<void> {
  try {
    await (await extensionData()).deleteDocument(collection(projectId), id, SHARED);
  } catch (error) {
    // Someone else already deleted it: the list is as the person wanted it.
    if (!isMissingDocument(error)) throw error;
  }
}
