// Recording a manual test run. It lives with the runner rather than in the shared Azure DevOps client, so it loads only
// when someone saves results.
import { AdoProject, JSON_HEADERS, projectApi, request } from "../../platform/ado/core";
import type { PointResult, TestRunSummary } from "../../platform/ado";
/** One manual result to record: the point it belongs to, its outcome, and what the tester wrote. */
export interface ManualResult {
  pointId: number;
  /** Passed, Failed, Blocked, NotApplicable (the Test Plans names). */
  outcome: string;
  comment?: string;
  /** For a failure: which step failed and how, shown as the result's error message. */
  errorMessage?: string;
}

/**
 * Records manual results the way Test Plans does: a run for these points of one plan, each result completed with its
 * outcome and comment, then the run completed. The results then appear in the plan's run history and on the points.
 */
export async function recordManualRun(
  project: AdoProject,
  planId: number,
  name: string,
  results: ManualResult[],
): Promise<{ runId: number; url?: string; saved: number }> {
  const run = await request<TestRunSummary>(projectApi(project, "test/runs?api-version=7.1"), {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({ name, plan: { id: String(planId) }, pointIds: results.map((result) => result.pointId), isAutomated: false }),
  });
  const created = await request<{ value?: PointResult[] }>(projectApi(project, `test/Runs/${run.id}/results?$top=1000&api-version=7.1`));
  const byPoint = new Map(results.map((result) => [result.pointId, result]));
  const now = new Date().toISOString();
  const updates = (created?.value || [])
    .map((result) => ({ result, wanted: byPoint.get(Number(result.testPoint?.id)) }))
    .filter((entry): entry is { result: PointResult; wanted: ManualResult } => !!entry.wanted)
    .map(({ result, wanted }) => ({
      id: result.id,
      outcome: wanted.outcome,
      state: "Completed",
      completedDate: now,
      ...(wanted.comment ? { comment: wanted.comment.slice(0, 1000) } : {}),
      ...(wanted.errorMessage ? { errorMessage: wanted.errorMessage.slice(0, 1000) } : {}),
    }));
  if (updates.length) {
    try {
      await request(projectApi(project, `test/Runs/${run.id}/results?api-version=7.1`), {
        method: "PATCH",
        headers: JSON_HEADERS,
        body: JSON.stringify(updates),
      });
    } catch (error) {
      // Nothing was recorded, so the run is closed as aborted rather than left in progress in Test Plans.
      await setRunState(project, run.id, "Aborted").catch(() => undefined);
      throw error;
    }
  }
  await setRunState(project, run.id, "Completed");
  return { runId: run.id, url: run.webAccessUrl, saved: updates.length };
}

async function setRunState(project: AdoProject, runId: number, state: "Completed" | "Aborted"): Promise<void> {
  await request(projectApi(project, `test/runs/${runId}?api-version=7.1`), {
    method: "PATCH",
    headers: JSON_HEADERS,
    body: JSON.stringify({ state }),
  });
}
