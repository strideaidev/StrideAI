// Reads the test execution of one work item: the test cases linked to it and to everything below it (Tested By links),
// and their test points in every test plan. Links always load; the points need permission to view test plans, so a
// viewer without it still sees which test cases there are and which children have none.
import {
  AdoProject,
  CasePoint,
  failedStatus,
  getIterationDates,
  getWorkItem,
  getWorkItemsWithRelations,
  listBacklogLevels,
  testPointsOfCases,
  WorkItem,
  workItemUrl,
} from "../../platform/ado";
import { errorText } from "../../lib/errors";
import { localToday } from "../../lib/dates";
import { levelOf } from "../../lib/backlogLevels";
import { descendantLinks } from "../detailsBox/loadRollup";
import {
  Execution,
  Forecast,
  forecast,
  latestExecutions,
  OutcomeTotals,
  passRate,
  remainingOf,
  runHistory,
  totalsOf,
} from "./testExecution";

const TESTED_BY = "Microsoft.VSTS.Common.TestedBy-Forward";
/** Items below the root that are read for their test links; a larger tree is counted from its first ones. */
export const MAX_ITEMS = 300;
export const MAX_TEST_CASES = 1000;
const MAX_CHILDREN = 50;
const MAX_UNTESTED = 20;

export interface ItemRef {
  id: number;
  title: string;
  type: string;
  state: string;
}

export interface ChildExecution extends ItemRef {
  testCases: number;
  totals: OutcomeTotals;
  remaining: number;
  passRate?: number;
}

export interface TestExecutionReport {
  root: ItemRef & { url: string };
  testCases: number;
  /** Test cases and configurations to run, each counted once across plans. */
  total: number;
  totals: OutcomeTotals;
  remaining: number;
  passRate?: number;
  forecast?: Forecast;
  /** The direct children of the root, each with the tests linked to it or below it. */
  children: ChildExecution[];
  /** Direct children without any linked test case. */
  untested: ItemRef[];
  /** The latest result of each plan, suite and configuration that ran, newest first. */
  recent: (Execution & { runUrl?: string })[];
  /** Set when the test points couldn't be read: "denied" for missing permission, otherwise the error text. */
  pointsError?: string;
  capped: boolean;
}

const idOfUrl = (url: string) => Number(url.split("/").pop()) || 0;

function ref(item: WorkItem): ItemRef {
  return {
    id: item.id,
    title: String(item.fields["System.Title"] || ""),
    type: String(item.fields["System.WorkItemType"] || ""),
    state: String(item.fields["System.State"] || ""),
  };
}

function testedBy(item: WorkItem): number[] {
  return (item.relations || [])
    .filter((relation) => relation.rel === TESTED_BY)
    .map((relation) => idOfUrl(relation.url))
    .filter(Boolean);
}

async function targetDate(project: AdoProject, root: WorkItem): Promise<string | undefined> {
  const target = root.fields["Microsoft.VSTS.Scheduling.TargetDate"];
  if (typeof target === "string" && target) return target.slice(0, 10);
  const iteration = String(root.fields["System.IterationPath"] || "").toLowerCase();
  if (!iteration) return undefined;
  const dates = await getIterationDates(project).catch(() => undefined);
  return dates?.get(iteration)?.finish?.slice(0, 10);
}

/** The direct child of the root that each item sits under (an item that is a direct child maps to itself). */
function topChildOf(links: { parent: number; child: number }[], rootId: number): Map<number, number> {
  const parentOf = new Map(links.map((link) => [link.child, link.parent]));
  const top = new Map<number, number>();
  for (const { child } of links) {
    let current = child;
    for (let depth = 0; depth < 50 && parentOf.get(current) !== rootId && parentOf.has(current); depth++) current = parentOf.get(current)!;
    if (parentOf.get(current) === rootId) top.set(child, current);
  }
  return top;
}

export async function loadTestExecution(project: AdoProject, rootId: number, today = localToday()): Promise<TestExecutionReport> {
  const [root, links, levels] = await Promise.all([
    getWorkItem(project, rootId),
    descendantLinks(project, rootId, MAX_ITEMS + 1),
    listBacklogLevels(project).catch(() => []),
  ]);
  const belowIds = [...new Set(links.map((link) => link.child))];
  const capped = belowIds.length > MAX_ITEMS;
  const below = belowIds.length ? await getWorkItemsWithRelations(project, belowIds.slice(0, MAX_ITEMS)) : [];
  const top = topChildOf(links, rootId);

  const casesOf = new Map<number, Set<number>>();
  const allCases = new Set(testedBy(root));
  for (const item of below) {
    const cases = testedBy(item);
    cases.forEach((id) => allCases.add(id));
    const child = top.get(item.id);
    if (child === undefined || !cases.length) continue;
    const set = casesOf.get(child) || new Set<number>();
    cases.forEach((id) => set.add(id));
    casesOf.set(child, set);
  }
  const caseIds = [...allCases].slice(0, MAX_TEST_CASES);

  let points: CasePoint[] = [];
  let pointsError: string | undefined;
  if (caseIds.length) {
    try {
      points = await testPointsOfCases(project, caseIds);
    } catch (error) {
      const status = failedStatus(error);
      pointsError = status === 401 || status === 403 ? "denied" : errorText(error);
    }
  }

  const executions = latestExecutions(points);
  const totals = totalsOf(executions);
  const remaining = remainingOf(totals);
  const directChildren = below.filter((item) => top.get(item.id) === item.id);
  const children: ChildExecution[] = directChildren
    .filter((item) => casesOf.has(item.id))
    .map((item) => {
      const cases = casesOf.get(item.id)!;
      const childTotals = totalsOf(executions.filter((entry) => cases.has(entry.testCaseId)));
      return {
        ...ref(item),
        testCases: cases.size,
        totals: childTotals,
        remaining: remainingOf(childTotals),
        passRate: passRate(childTotals),
      };
    })
    .sort((a, b) => b.remaining - a.remaining || b.totals.failed - a.totals.failed || a.id - b.id)
    .slice(0, MAX_CHILDREN);
  const runs = `${project.collectionUri.replace(/\/?$/, "/")}${encodeURIComponent(project.name)}/_TestManagement/Runs`;

  return {
    root: { ...ref(root), url: workItemUrl(project, root.id) },
    testCases: allCases.size,
    total: executions.length,
    totals,
    remaining,
    ...(executions.length ? { passRate: passRate(totals), forecast: forecast(executions, today, await targetDate(project, root)) } : {}),
    children,
    untested: directChildren
      // Tasks aren't tested on their own, so a story's tasks never count as untested.
      .filter((item) => !casesOf.has(item.id) && levelOf(levels, ref(item).type)?.kind !== "task")
      .slice(0, MAX_UNTESTED)
      .map(ref),
    recent: runHistory(points).map((entry) => ({
      ...entry,
      ...(entry.runId ? { runUrl: `${runs}?runId=${entry.runId}&_a=runCharts` } : {}),
    })),
    ...(pointsError ? { pointsError } : {}),
    capped: capped || allCases.size > MAX_TEST_CASES,
  };
}
