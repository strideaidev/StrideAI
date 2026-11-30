// The test runner's two tools. run_tests only reads: the item's test points, the steps of each test case, and the type
// a bug is filed as. record_test_results writes, after approval: one manual run per test plan with each result's
// outcome and comment, the same way Test Plans records a run.
import { optionalString, requireId, ToolArgs, ToolContext } from "../../assistant/toolkit";
import { parseTestSteps } from "../../assistant/tools/workItems";
import { AdoProject, getBugType, getWorkItemsMany, workItemUrl } from "../../platform/ado";
import { ManualResult, recordManualRun } from "./manualRun";
import { t } from "../../i18n";
import { loadExecution } from "../testExecution/loadExecution";
import { RECORD_TEST_RESULTS, RESULT_OUTCOMES, RUN_TESTS } from "./definitions";
import { RunnerCase, RunnerData, runnerBrief, RunnerPoint } from "./runner";

/** The most test cases the runner shows at once; a bigger Feature is run story by story. */
export const MAX_RUNNER_CASES = 60;
export const MAX_RESULTS = 200;

const OUTCOME_NAMES: Record<(typeof RESULT_OUTCOMES)[number], string> = {
  passed: "Passed",
  failed: "Failed",
  blocked: "Blocked",
  notApplicable: "NotApplicable",
};

export async function runTestRunTool(ctx: ToolContext, name: string, args: ToolArgs): Promise<unknown> {
  if (name === RUN_TESTS) return loadRunner(ctx.project, requireId(args.id ?? args.workItemId));
  if (name === RECORD_TEST_RESULTS) return recordResults(ctx.project, args);
  throw new Error(`Unknown tool ${name}.`);
}

export async function loadRunner(project: AdoProject, id: number): Promise<RunnerData> {
  const [loaded, bugType] = await Promise.all([loadExecution(project, { kind: "items", ids: [id] }), getBugType(project)]);
  const storyOf = new Map<number, number>();
  for (const requirement of loaded.requirements) for (const caseId of requirement.testCaseIds) storyOf.set(caseId, requirement.id);
  const byCase = new Map<number, RunnerPoint[]>();
  for (const point of loaded.points) {
    byCase.set(point.testCaseId, [
      ...(byCase.get(point.testCaseId) || []),
      {
        id: point.id,
        planId: point.planId,
        ...(point.planName ? { plan: point.planName } : {}),
        ...(point.suiteName ? { suite: point.suiteName } : {}),
        ...(point.configuration ? { configuration: point.configuration } : {}),
        ...(point.tester ? { tester: point.tester } : {}),
        outcome: point.outcome,
      },
    ]);
  }
  // Test cases with points first (those can be run), the ones still to run before the finished ones.
  const order = (caseId: number) => {
    const points = byCase.get(caseId) || [];
    if (!points.length) return 3;
    return points.some((point) => point.outcome === "failed" || point.outcome === "blocked")
      ? 0
      : points.some((point) => point.outcome === "notRun" || point.outcome === "inProgress")
        ? 1
        : 2;
  };
  const infos = [...loaded.testCases].sort((a, b) => order(a.id) - order(b.id) || a.id - b.id);
  const shown = infos.slice(0, MAX_RUNNER_CASES);
  const details = shown.length
    ? await getWorkItemsMany(
        project,
        shown.map((info) => info.id),
        ["System.Id", "Microsoft.VSTS.TCM.Steps"],
      ).catch(() => [])
    : [];
  const stepsOf = new Map(details.map((item) => [item.id, parseTestSteps(item.fields["Microsoft.VSTS.TCM.Steps"]) || []]));
  const requirementTitle = new Map(loaded.requirements.map((requirement) => [requirement.id, requirement.title]));
  const cases: RunnerCase[] = shown.map((info) => {
    const story = storyOf.get(info.id);
    return {
      id: info.id,
      title: info.title,
      url: workItemUrl(project, info.id),
      ...(story && story !== loaded.rootId ? { storyId: story, story: requirementTitle.get(story) || "" } : {}),
      steps: (stepsOf.get(info.id) || []).map((step) => ({ action: step.action, expected: step.expected })),
      points: byCase.get(info.id) || [],
    };
  });
  const data: RunnerData = {
    item: { id, title: loaded.title, type: loaded.rootType || "", url: workItemUrl(project, id) },
    cases,
    testCases: loaded.testCases.length,
    hidden: Math.max(0, infos.length - shown.length),
    untested: loaded.requirements.filter((requirement) => !requirement.testCaseIds.length).length,
    access: loaded.access.points,
    ...(bugType ? { bugType } : {}),
    brief: "",
  };
  return { ...data, brief: runnerBrief(data) };
}

interface PlannedResult extends ManualResult {
  planId: number;
  title: string;
  outcomeKey: (typeof RESULT_OUTCOMES)[number];
}

export function readResults(args: ToolArgs): PlannedResult[] {
  const raw = Array.isArray(args.results) ? (args.results as ToolArgs[]) : [];
  if (!raw.length) throw new Error("'results' must contain at least one result.");
  if (raw.length > MAX_RESULTS) throw new Error(`Save at most ${MAX_RESULTS} results at a time.`);
  const seen = new Set<number>();
  return raw.map((entry) => {
    const pointId = requireId(entry.pointId);
    if (seen.has(pointId)) throw new Error(`Test point ${pointId} is in the list twice.`);
    seen.add(pointId);
    const outcomeKey = String(entry.outcome ?? "") as PlannedResult["outcomeKey"];
    if (!RESULT_OUTCOMES.includes(outcomeKey))
      throw new Error(`'${String(entry.outcome)}' is not an outcome; use ${RESULT_OUTCOMES.join(", ")}.`);
    const comment = optionalString(entry.comment);
    const failedStep = optionalString(entry.failedStep);
    return {
      pointId,
      planId: requireId(entry.planId),
      title: optionalString(entry.title) || (entry.testCaseId ? `#${String(entry.testCaseId)}` : `#${pointId}`),
      outcomeKey,
      outcome: OUTCOME_NAMES[outcomeKey],
      ...(comment ? { comment } : {}),
      ...(failedStep && outcomeKey === "failed" ? { errorMessage: failedStep } : {}),
    };
  });
}

async function recordResults(project: AdoProject, args: ToolArgs): Promise<unknown> {
  const results = readResults(args);
  const workItemId = args.workItemId === undefined || args.workItemId === null ? undefined : requireId(args.workItemId);
  const byPlan = new Map<number, PlannedResult[]>();
  for (const result of results) byPlan.set(result.planId, [...(byPlan.get(result.planId) || []), result]);
  const name = workItemId ? `StrideAI manual run · #${workItemId}` : "StrideAI manual run";
  const runs: { runId: number; planId: number; url?: string; saved: number }[] = [];
  for (const [planId, list] of byPlan) {
    try {
      runs.push({ planId, ...(await recordManualRun(project, planId, name, list)) });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        error: `Saved ${runs.reduce((sum, run) => sum + run.saved, 0)} of ${results.length} results, then test plan ${planId} failed: ${message}`,
        runs,
      };
    }
  }
  const counts: Record<string, number> = {};
  for (const result of results) counts[result.outcomeKey] = (counts[result.outcomeKey] || 0) + 1;
  const saved = runs.reduce((sum, run) => sum + run.saved, 0);
  return {
    saved,
    counts,
    runs,
    ...(workItemId ? { workItemId, url: workItemUrl(project, workItemId) } : {}),
    brief: t("trunSaved", { count: saved }),
  };
}
