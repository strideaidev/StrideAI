// Sprint goals live in the extension's shared data: one collection per project, one document per team and sprint, so
// the Goal tab, the box and the widget of everyone in the project read the same goal. Stored documents are checked on
// the way out, never trusted.
import { extensionData, isMissingDocument } from "../../platform/extensionData";
import { cleanGoal, goalId, SprintGoal } from "./goals";

const collection = (projectId: string) => `strideai-sprint-goals-${projectId}`;
const SHARED = { scopeType: "Default" };

/** Every goal of the project; none when nothing was saved yet. A read that fails for another reason is an error. */
export async function loadGoals(projectId: string): Promise<SprintGoal[]> {
  let docs: unknown[];
  try {
    docs = (await (await extensionData()).getDocuments(collection(projectId), SHARED)) as unknown[];
  } catch (error) {
    if (isMissingDocument(error)) return [];
    throw error;
  }
  return (Array.isArray(docs) ? docs : []).map(cleanGoal).filter((goal): goal is SprintGoal => !!goal);
}

/** One team's goal for one sprint, or undefined when it has none. */
export async function loadGoal(projectId: string, teamId: string, sprintId: string): Promise<SprintGoal | undefined> {
  try {
    return cleanGoal(await (await extensionData()).getDocument(collection(projectId), goalId(teamId, sprintId), SHARED));
  } catch (error) {
    if (isMissingDocument(error)) return undefined;
    throw error;
  }
}

/** Saves the goal of its team and sprint, replacing the one that was there; returns it as stored. */
export async function saveGoal(projectId: string, goal: SprintGoal): Promise<SprintGoal> {
  const clean = cleanGoal(goal);
  if (!clean) throw new Error("A sprint goal needs a team, a sprint and a text.");
  await (await extensionData()).setDocument(collection(projectId), { ...clean, __etag: -1 }, SHARED);
  return clean;
}
