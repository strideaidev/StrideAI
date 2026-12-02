// The run log of product knowledge pages, shared by everyone in the project: who updated which page when, so a page is
// updated at most once a day and two open browsers never update the same page at once.
import { extensionData } from "../../platform/extensionData";
import { CLAIM_MS, KnowledgeRun } from "./knowledge";

const COLLECTION = "strideai-knowledge";
const SCOPE = { scopeType: "Default" };
const docId = (projectId: string) => `runs-${projectId}`;

interface RunsDocument {
  id: string;
  runs: Record<string, KnowledgeRun>;
  __etag?: number;
}

async function readDocument(projectId: string): Promise<RunsDocument | undefined> {
  try {
    return (await (await extensionData()).getDocument(COLLECTION, docId(projectId), SCOPE)) as RunsDocument;
  } catch {
    // The data service rejects when the document does not exist yet.
    return undefined;
  }
}

export async function loadRuns(projectId: string): Promise<Record<string, KnowledgeRun>> {
  const doc = await readDocument(projectId);
  return doc?.runs && typeof doc.runs === "object" ? doc.runs : {};
}

/** Claims a page for this browser; false when another browser claimed it moments ago (the document changed under us). */
export async function claimPage(projectId: string, key: string, by: string): Promise<boolean> {
  const doc = await readDocument(projectId);
  const current = doc?.runs?.[key];
  if (current && !current.finishedAt && Date.now() - Date.parse(current.startedAt) < CLAIM_MS) return false;
  const runs = {
    ...(doc?.runs || {}),
    [key]: { ...current, startedAt: new Date().toISOString(), by, finishedAt: undefined, problem: undefined },
  };
  try {
    // The etag makes the second of two browsers that read the same document lose.
    await (await extensionData()).setDocument(COLLECTION, { id: docId(projectId), runs, __etag: doc?.__etag ?? -1 }, SCOPE);
    return true;
  } catch {
    return false;
  }
}

export async function finishPage(projectId: string, key: string, result: Partial<KnowledgeRun>): Promise<void> {
  const runs = await loadRuns(projectId);
  if (!runs[key]) return;
  runs[key] = { ...runs[key], finishedAt: new Date().toISOString(), ...result };
  await (await extensionData()).setDocument(COLLECTION, { id: docId(projectId), runs, __etag: -1 }, SCOPE).catch(() => undefined);
}
