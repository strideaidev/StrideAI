// Where a backlog design is kept:
// - The draft itself stays in this browser until it is created: it can be large, and it is work in progress.
// - The full text of a long attached document stays in this browser too; the chat keeps only its first 40,000 characters.
// - What was created from which document, and the fields a project chose to skip, are shared in the project's
//   extension data (inside the organization's Azure DevOps), so re-importing a document never makes duplicates.
import { extensionData, isMissingDocument } from "../../platform/extensionData";
import { localGet, localPut } from "../../platform/localStore";
import { stripInvisible } from "../intake/documentSafety";
import type { Draft, Role } from "./model";
import { MAX_DESIGN_CHARS } from "./documentParts";

const draftKey = (projectId: string, id: string) => `backlogDraft|${projectId}|${id}`;

export function newDraftId(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export const loadDraft = (projectId: string, id: string) => localGet<Draft>(draftKey(projectId, id));

export async function saveDraft(draft: Draft): Promise<void> {
  draft.updatedAt = new Date().toISOString();
  await localPut(draftKey(draft.projectId, draft.id), draft);
}

/** The text a draft was designed from, attached to the top items when they are created (traceability). */
const draftTextKey = (projectId: string, id: string) => `backlogDraftText|${projectId}|${id}`;
export const saveDraftText = (projectId: string, id: string, text: string) => localPut(draftTextKey(projectId, id), text);
export const loadDraftText = (projectId: string, id: string) => localGet<string>(draftTextKey(projectId, id));

// ---- Full document text ----

/** Where the full text of a long attachment is kept, by its random boundary marker (unique per attachment). */
export const fullTextKey = (fence: string) => `documentText|${fence}`;

/** The text a design reads from a long attachment: invisible characters removed, at most MAX_DESIGN_CHARS. */
export function fullDocumentText(text: string): string {
  return stripInvisible(text).text.trim().slice(0, MAX_DESIGN_CHARS);
}

export const saveFullText = (fence: string, text: string) => localPut(fullTextKey(fence), fullDocumentText(text));
export const loadFullText = (fence: string) => localGet<string>(fullTextKey(fence));

// ---- Shared: source records and project choices ----

const COLLECTION = "strideai-backlog-design";
const SCOPE = { scopeType: "Default" };

export interface SourceRecord {
  id: string;
  /** The document's name as last imported. */
  name: string;
  fingerprint: string;
  sections: Record<string, string>;
  items: { ref: string; role: Role; title: string; section?: string; id: number }[];
  updatedAt: string;
  __etag?: number;
}

const recordId = (projectId: string, key: string) => `source-${projectId}-${key.replace(/[^\p{L}\p{N}]+/gu, "-").slice(0, 100)}`;

export async function loadSourceRecord(projectId: string, key: string): Promise<SourceRecord | undefined> {
  try {
    return (await (await extensionData()).getDocument(COLLECTION, recordId(projectId, key), SCOPE)) as SourceRecord;
  } catch (error) {
    if (isMissingDocument(error)) return undefined;
    throw error;
  }
}

/** Adds what was just created to the document's record (and its new section versions); earlier items are kept. */
export async function recordCreated(
  projectId: string,
  key: string,
  source: { name: string; fingerprint: string; sections: Record<string, string> },
  created: SourceRecord["items"],
): Promise<void> {
  const manager = await extensionData();
  const existing = await loadSourceRecord(projectId, key).catch(() => undefined);
  const byId = new Map((existing?.items || []).map((item) => [item.id, item]));
  for (const item of created) byId.set(item.id, item);
  const next: SourceRecord = {
    id: recordId(projectId, key),
    name: source.name,
    fingerprint: source.fingerprint,
    sections: { ...(existing?.sections || {}), ...source.sections },
    items: [...byId.values()].slice(-2000),
    updatedAt: new Date().toISOString(),
    __etag: -1,
  };
  await manager.setDocument(COLLECTION, next, SCOPE);
}

interface ProjectChoices {
  id: string;
  /** Fields left empty in every draft, by work item type. */
  skipped: Record<string, string[]>;
  __etag?: number;
}

const choicesId = (projectId: string) => `choices-${projectId}`;

export async function loadSkipped(projectId: string): Promise<Record<string, string[]>> {
  try {
    const doc = (await (await extensionData()).getDocument(COLLECTION, choicesId(projectId), SCOPE)) as ProjectChoices;
    return doc?.skipped && typeof doc.skipped === "object" ? doc.skipped : {};
  } catch {
    return {};
  }
}

/** Turns "Skip for this project" on or off for one field of one type. */
export async function setSkipped(projectId: string, type: string, field: string, skip: boolean): Promise<Record<string, string[]>> {
  const skipped = await loadSkipped(projectId);
  const list = new Set(skipped[type] || []);
  if (skip) list.add(field);
  else list.delete(field);
  skipped[type] = [...list];
  await (await extensionData()).setDocument(COLLECTION, { id: choicesId(projectId), skipped, __etag: -1 }, SCOPE);
  return skipped;
}
