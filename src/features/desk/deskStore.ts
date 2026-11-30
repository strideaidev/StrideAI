import { extensionData } from "../../platform/extensionData";
import { CLAIM_MS, cleanDutyRuns, DutyRun } from "./desk";

const COLLECTION = "strideai-desk";
const SCOPE = { scopeType: "Default" };
const docId = (projectId: string) => `runs-${projectId}`;

interface RunsDocument {
  id: string;
  runs: Record<string, DutyRun>;
  __etag?: number;
}

export async function loadRuns(projectId: string): Promise<Record<string, DutyRun>> {
  try {
    const doc = (await (await extensionData()).getDocument(COLLECTION, docId(projectId), SCOPE)) as RunsDocument;
    return cleanDutyRuns(doc?.runs);
  } catch {
    return {};
  }
}

/** Claims a duty for this browser. Returns false when another browser claimed it moments ago (the document changed under us). */
export async function claimRun(projectId: string, key: string, by: string): Promise<boolean> {
  const data = await extensionData();
  let doc: RunsDocument | undefined;
  try {
    doc = (await data.getDocument(COLLECTION, docId(projectId), SCOPE)) as RunsDocument;
  } catch {
    doc = undefined;
  }
  const stored = cleanDutyRuns(doc?.runs);
  const current = stored[key];
  if (current && !current.finishedAt && Date.now() - Date.parse(current.startedAt) < CLAIM_MS) return false;
  const runs = { ...stored, [key]: { startedAt: new Date().toISOString(), by } };
  try {
    // The etag makes two tabs that read the same document lose on the second write.
    await data.setDocument(COLLECTION, { id: docId(projectId), runs, __etag: doc?.__etag ?? -1 }, SCOPE);
    return true;
  } catch {
    return false;
  }
}

export async function finishRun(projectId: string, key: string, result: Partial<DutyRun>): Promise<void> {
  const runs = await loadRuns(projectId);
  if (!runs[key]) return;
  runs[key] = { ...runs[key], finishedAt: new Date().toISOString(), ...result };
  await (await extensionData()).setDocument(COLLECTION, { id: docId(projectId), runs, __etag: -1 }, SCOPE).catch(() => undefined);
}
