import { extensionData } from "../../platform/extensionData";
import { appendRun, HealthRun } from "./lenses";

export const COLLECTION = "strideai-health";
export const SCOPE = { scopeType: "Default" };
const docId = (projectId: string) => `runs-${projectId}`;

interface RunsDocument {
  id: string;
  runs: HealthRun[];
  __etag?: number;
}

/** Every Backlog Health check in the project, oldest first. */
export async function loadRuns(projectId: string): Promise<HealthRun[]> {
  try {
    const doc = (await (await extensionData()).getDocument(COLLECTION, docId(projectId), SCOPE)) as RunsDocument;
    return Array.isArray(doc?.runs) ? doc.runs : [];
  } catch {
    return [];
  }
}

/** Records a check so later ones can show the trend; the extension's own data, no approval needed. */
export async function saveRun(projectId: string, run: HealthRun): Promise<HealthRun[]> {
  const runs = appendRun(await loadRuns(projectId), run);
  await (await extensionData()).setDocument(COLLECTION, { id: docId(projectId), runs, __etag: -1 }, SCOPE);
  return runs;
}
