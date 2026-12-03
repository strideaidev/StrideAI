// Reads what the test execution view needs from Azure DevOps, as the person viewing it. Each part loads on its own, so a
// Stakeholder without access to Test Plans still sees the linked test cases while points and results say why they're
// missing. Nothing here writes.
import {
  AdoProject,
  failedStatus,
  getIterationDates,
  getTestPlan,
  getWorkItemsMany,
  getWorkItemsWithRelations,
  listBacklogLevels,
  listRunResultsWithBugs,
  listTestPoints,
  queryTestPointsByTestCases,
  queryTestRuns,
  WorkItem,
} from "../../platform/ado";
import { levelOf } from "../../lib/backlogLevels";
import { localToday } from "../../lib/dates";
import { errorText } from "../../lib/errors";
import { descendantIds } from "../detailsBox/loadRollup";
import { addDays, ExecPoint, ExecResult, isDay, outcomeGroup, Requirement } from "./execution";

export const MAX_TEST_CASES = 500;
export const MAX_POINTS = 2000;
export const MAX_RUNS = 60;
/** How far back the result history goes when nothing sets a start date. */
export const HISTORY_DAYS = 28;
/** The longest period the history covers. */
export const MAX_HISTORY_DAYS = 91;

const TESTED_BY = "microsoft.vsts.common.testedby-forward";
/** Tested By seen from the other side: set when someone linked from the test case the wrong way round. */
const TESTS = "microsoft.vsts.common.testedby-reverse";
const RELATED = "system.linktypes.related";
const CHILD = "system.linktypes.hierarchy-forward";
const PARENT = "system.linktypes.hierarchy-reverse";

export type ExecutionSource = { kind: "items"; ids: number[] } | { kind: "suite"; planId: number; suiteId: number; recursive: boolean };

/** ok, denied (no access, such as a Stakeholder), failed (another error), or skipped (not asked for). */
export type PartState = "ok" | "denied" | "failed" | "skipped";

export interface TestCaseInfo {
  id: number;
  title: string;
  state?: string;
}

export interface LoadedExecution {
  title: string;
  /** Set for a single work item. */
  rootId?: number;
  rootType?: string;
  requirements: Requirement[];
  testCases: TestCaseInfo[];
  points: ExecPoint[];
  results: ExecResult[];
  access: { points: PartState; results: PartState; message?: string };
  start: string;
  target?: string;
  today: string;
  capped: boolean;
}

export interface LoadOptions {
  /** Read the result history too (slower: one call per run). The Details box strip leaves it out. */
  history?: boolean;
  start?: string;
  target?: string;
}

function partState(error: unknown): PartState {
  const status = failedStatus(error);
  return status === 401 || status === 403 ? "denied" : "failed";
}

const num = (value: unknown) => {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
};

const dayOf = (iso: unknown) => {
  if (typeof iso !== "string" || !iso || iso.startsWith("0001")) return undefined;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? undefined : localToday(date);
};

/** The ids at the other end of an item's links of these types. */
function linked(item: WorkItem, ...types: string[]): number[] {
  return (item.relations || [])
    .filter((relation) => types.includes(relation.rel.toLowerCase()))
    .map((relation) => num(/(\d+)$/.exec(relation.url)?.[1]))
    .filter((id): id is number => !!id);
}

const typeOf = (item: WorkItem) => String(item.fields["System.WorkItemType"] || "");
const isTestCase = (type: string) => type.toLowerCase() === "test case";
const isTestArtifact = (type: string) => ["test case", "test suite", "test plan", "shared steps"].includes(type.toLowerCase());

/**
 * The test cases tied to each work item, by item id. Tested By is the usual link, but teams also add a test case as a
 * child, link it with Related, or link it the wrong way round (Tests); all of those count, so a Feature's rollup sees
 * every test case below it whichever way it was linked.
 */
export async function testCasesByItem(project: AdoProject, items: readonly WorkItem[]): Promise<Map<number, number[]>> {
  const types = new Map(items.map((item) => [item.id, typeOf(item)]));
  const byItem = new Map<number, number[]>();
  const add = (owner: number, testCase: number) => {
    const list = byItem.get(owner) || [];
    if (!list.includes(testCase)) byItem.set(owner, [...list, testCase]);
  };
  const unknown = new Map<number, number[]>();
  for (const item of items) {
    const type = typeOf(item);
    if (isTestCase(type)) {
      const parent = num(item.fields["System.Parent"]) || linked(item, PARENT)[0];
      if (parent && types.has(parent) && !isTestArtifact(types.get(parent) || "")) add(parent, item.id);
      continue;
    }
    if (isTestArtifact(type)) continue;
    for (const id of linked(item, TESTED_BY)) add(item.id, id);
    for (const id of linked(item, TESTS, RELATED, CHILD)) {
      const known = types.get(id);
      if (known !== undefined) {
        if (isTestCase(known)) add(item.id, id);
      } else unknown.set(id, [...(unknown.get(id) || []), item.id]);
    }
  }
  if (unknown.size) {
    const found = await getWorkItemsMany(project, [...unknown.keys()].slice(0, MAX_TEST_CASES), ["System.Id", "System.WorkItemType"]).catch(
      () => [] as WorkItem[],
    );
    for (const item of found) if (isTestCase(typeOf(item))) for (const owner of unknown.get(item.id) || []) add(owner, item.id);
  }
  return byItem;
}

/** Reads the result history of these points from the runs of their plans between start and today. */
async function loadResults(
  project: AdoProject,
  points: ExecPoint[],
  start: string,
  today: string,
): Promise<{ results: ExecResult[]; capped: boolean }> {
  const pointIds = new Set(points.map((point) => point.id));
  const planIds = [...new Set(points.map((point) => point.planId))];
  const runs = (await queryTestRuns(project, planIds, start, today, MAX_RUNS + 1)).sort((a, b) => b.id - a.id);
  const capped = runs.length > MAX_RUNS;
  const results: ExecResult[] = [];
  const lists = await Promise.all(
    runs.slice(0, MAX_RUNS).map(async (run) => ({ run, list: await listRunResultsWithBugs(project, run.id) })),
  );
  for (const { run, list } of lists) {
    for (const result of list) {
      const pointId = num(result.testPoint?.id);
      const completed = result.completedDate && !result.completedDate.startsWith("0001") ? result.completedDate : run.completedDate;
      const date = dayOf(completed);
      if (!pointId || !pointIds.has(pointId) || !date || !completed) continue;
      const bugs = (result.associatedBugs || []).map((bug) => num(bug.id)).filter((id): id is number => !!id);
      results.push({
        pointId,
        runId: run.id,
        resultId: result.id,
        outcome: outcomeGroup(result.outcome),
        date,
        completed,
        ...(result.runBy?.displayName ? { runBy: result.runBy.displayName } : {}),
        ...(bugs.length ? { bugs } : {}),
      });
    }
  }
  return { results, capped };
}

/** Test case titles, states and creation days; the creation day keeps later test cases out of earlier scope. */
async function readTestCases(project: AdoProject, ids: number[]): Promise<Map<number, TestCaseInfo & { created?: string }>> {
  const items = await getWorkItemsMany(project, ids, ["System.Id", "System.Title", "System.State", "System.CreatedDate"]);
  return new Map(
    items.map((item) => [
      item.id,
      {
        id: item.id,
        title: String(item.fields["System.Title"] || ""),
        state: String(item.fields["System.State"] || "") || undefined,
        created: dayOf(item.fields["System.CreatedDate"]),
      },
    ]),
  );
}

/** Start and target from the item: its own dates, then its iteration's, then (target only) its children's iterations. */
async function itemDates(project: AdoProject, root: WorkItem, items: WorkItem[]): Promise<{ start?: string; target?: string }> {
  const ownStart = dayOf(root.fields["Microsoft.VSTS.Scheduling.StartDate"]);
  const ownTarget =
    dayOf(root.fields["Microsoft.VSTS.Scheduling.TargetDate"]) || dayOf(root.fields["Microsoft.VSTS.Scheduling.FinishDate"]);
  if (ownStart && ownTarget) return { start: ownStart, target: ownTarget };
  const iterations = await getIterationDates(project).catch(() => new Map<string, { start?: string; finish?: string }>());
  const dates = (item: WorkItem) => iterations.get(String(item.fields["System.IterationPath"] || "").toLowerCase());
  const own = dates(root);
  const children = items.filter((item) => item.id !== root.id).map(dates);
  const starts = children
    .map((value) => value?.start)
    .filter(isDay)
    .sort();
  const finishes = children
    .map((value) => value?.finish)
    .filter(isDay)
    .sort();
  return {
    start: ownStart || own?.start || starts[0],
    target: ownTarget || own?.finish || finishes[finishes.length - 1],
  };
}

function toPoint(raw: {
  id: number;
  planId?: number;
  planName?: string;
  suiteId?: number;
  suiteName?: string;
  testCaseId?: number;
  testCaseTitle?: string;
  configuration?: string;
  tester?: string;
  outcome?: string;
  lastRunId?: number;
}): ExecPoint | undefined {
  if (!raw.testCaseId || !raw.planId) return undefined;
  return {
    id: raw.id,
    planId: raw.planId,
    ...(raw.planName ? { planName: raw.planName } : {}),
    ...(raw.suiteId ? { suiteId: raw.suiteId } : {}),
    ...(raw.suiteName ? { suiteName: raw.suiteName } : {}),
    testCaseId: raw.testCaseId,
    ...(raw.testCaseTitle ? { testCaseTitle: raw.testCaseTitle } : {}),
    ...(raw.configuration ? { configuration: raw.configuration } : {}),
    ...(raw.tester ? { tester: raw.tester } : {}),
    outcome: outcomeGroup(raw.outcome),
    ...(raw.lastRunId ? { lastRunId: raw.lastRunId } : {}),
  };
}

function clampStart(start: string | undefined, today: string): string {
  const earliest = addDays(today, -MAX_HISTORY_DAYS);
  const value = isDay(start) && start <= today ? start : addDays(today, -HISTORY_DAYS);
  return value < earliest ? earliest : value;
}

export async function loadExecution(project: AdoProject, source: ExecutionSource, options: LoadOptions = {}): Promise<LoadedExecution> {
  const today = localToday();
  let capped = false;
  let title = "";
  let rootId: number | undefined;
  let rootType: string | undefined;
  let requirements: Requirement[] = [];
  let testCaseIds: number[] = [];
  let points: ExecPoint[] = [];
  let start = options.start;
  let target = options.target;
  const access: LoadedExecution["access"] = { points: "ok", results: options.history ? "ok" : "skipped" };

  if (source.kind === "items") {
    const ids = [...new Set(source.ids)].slice(0, 20);
    const single = ids.length === 1;
    const [levels, roots] = await Promise.all([listBacklogLevels(project).catch(() => []), getWorkItemsWithRelations(project, ids)]);
    if (!roots.length) throw new Error(`Work item ${ids.join(", ")} was not found or you can't read it.`);
    const below = (await Promise.all(roots.map((root) => descendantIds(project, root.id)))).flat();
    capped = below.length > 200;
    const others = [...new Set(below)].filter((id) => !ids.includes(id)).slice(0, 200);
    const items = [...roots, ...(others.length ? await getWorkItemsWithRelations(project, others) : [])];
    const byId = new Map(items.map((item) => [item.id, item]));
    const tests = await testCasesByItem(project, items);
    const testsOf = (item: WorkItem) => tests.get(item.id) || [];
    const titleOf = (item: WorkItem) => String(item.fields["System.Title"] || "");
    requirements = items
      .filter((item) => {
        if (isTestArtifact(typeOf(item))) return false;
        if (testsOf(item).length) return true;
        // Untested stories (and the item itself when it's a story) show as gaps; tasks and portfolio items don't.
        const kind = levelOf(levels, typeOf(item))?.kind;
        return kind === "requirement" || (single && item.id === roots[0].id && kind !== "portfolio");
      })
      .map((item) => {
        const parent = byId.get(Number(item.fields["System.Parent"]));
        return {
          id: item.id,
          title: titleOf(item),
          type: typeOf(item),
          ...(parent ? { parentId: parent.id, parentTitle: titleOf(parent) } : {}),
          testCaseIds: testsOf(item),
        };
      });
    testCaseIds = [...new Set(requirements.flatMap((requirement) => requirement.testCaseIds))];
    if (testCaseIds.length > MAX_TEST_CASES) capped = true;
    testCaseIds = testCaseIds.slice(0, MAX_TEST_CASES);
    if (single) {
      rootId = roots[0].id;
      rootType = typeOf(roots[0]);
      title = titleOf(roots[0]);
      if (!start || !target) {
        const dates = await itemDates(project, roots[0], items);
        start = start || dates.start;
        target = target || dates.target;
      }
    } else title = ids.map((id) => `#${id}`).join(", ");
    if (testCaseIds.length) {
      try {
        const queried = await queryTestPointsByTestCases(project, testCaseIds, MAX_POINTS);
        capped = capped || queried.capped;
        points = queried.points
          .map((point) =>
            toPoint({
              id: point.id,
              planId: num(point.testPlan?.id),
              planName: point.testPlan?.name,
              suiteId: num(point.suite?.id),
              suiteName: point.suite?.name,
              testCaseId: num(point.testCase?.id),
              testCaseTitle: point.testCase?.name,
              configuration: point.configuration?.name,
              tester: point.assignedTo?.displayName,
              outcome: point.outcome,
              lastRunId: num(point.lastTestRun?.id),
            }),
          )
          .filter((point): point is ExecPoint => !!point);
      } catch (error) {
        access.points = partState(error);
        access.message = errorText(error);
      }
    }
  } else {
    try {
      const [plan, raw] = await Promise.all([
        getTestPlan(project, source.planId),
        listTestPoints(project, source.planId, source.suiteId, source.recursive),
      ]);
      title = plan.name;
      start = start || dayOf(plan.startDate);
      target = target || dayOf(plan.endDate);
      if (raw.length > MAX_POINTS) capped = true;
      points = raw
        .slice(0, MAX_POINTS)
        .map((point) =>
          toPoint({
            id: point.id,
            planId: source.planId,
            planName: plan.name,
            suiteId: point.testSuite?.id,
            suiteName: point.testSuite?.name,
            testCaseId: point.testCaseReference?.id,
            testCaseTitle: point.testCaseReference?.name,
            configuration: point.configuration?.name,
            tester: point.tester?.displayName,
            outcome: point.results?.outcome,
          }),
        )
        .filter((point): point is ExecPoint => !!point);
      testCaseIds = [...new Set(points.map((point) => point.testCaseId))].slice(0, MAX_TEST_CASES * 2);
    } catch (error) {
      access.points = partState(error);
      access.message = errorText(error);
    }
  }

  // Test cases are work items, so everyone who can read the item sees them, even without Test Plans.
  const cases = testCaseIds.length
    ? await readTestCases(project, testCaseIds).catch(() => new Map<number, TestCaseInfo & { created?: string }>())
    : new Map();
  for (const point of points) {
    const info = cases.get(point.testCaseId);
    if (!info) continue;
    point.testCaseTitle = info.title || point.testCaseTitle;
    if (info.created) point.addedOn = info.created;
  }

  start = clampStart(start, today);
  let results: ExecResult[] = [];
  if (options.history && access.points === "ok" && points.length) {
    try {
      const loaded = await loadResults(project, points, start, today);
      results = loaded.results;
      capped = capped || loaded.capped;
    } catch (error) {
      access.results = partState(error);
      access.message = access.message || errorText(error);
    }
  } else if (options.history) access.results = access.points === "ok" ? "ok" : "skipped";

  return {
    title,
    ...(rootId ? { rootId } : {}),
    ...(rootType ? { rootType } : {}),
    requirements,
    testCases: testCaseIds.map((id) => {
      const info = cases.get(id);
      return { id, title: info?.title || `#${id}`, ...(info?.state ? { state: info.state } : {}) };
    }),
    points,
    results,
    access,
    start,
    ...(isDay(target) ? { target } : {}),
    today,
    capped,
  };
}
