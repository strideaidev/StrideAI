// Reads what the test summary report needs: the test points and their run history (through the test execution
// loader), the bugs linked to the item, its stories and test cases or recorded on results, and their states, then builds
// the document in code and keeps it as a version so later reports can be compared.
import { requireId, stateCategories, ToolArgs, ToolContext } from "../../assistant/toolkit";
import { getLanguage } from "../../i18n";
import { localToday } from "../../lib/dates";
import { AdoProject, getBugType, getWorkItemsMany, queryByWiql, WorkItem } from "../../platform/ado";
import { saveVersion } from "../documents/documentStore";
import { countPoints, ExecResult, requirementRows } from "../testExecution/execution";
import { loadExecution, LoadedExecution } from "../testExecution/loadExecution";
import { CREATE_TEST_REPORT } from "./definitions";
import { buildTestReport, ReportBug, ReportCaseRow, ReportScope } from "./summary";

const MAX_BUGS = 200;
const MAX_LINK_SOURCES = 400;
const BUG_FIELDS = [
  "System.Title",
  "System.State",
  "System.WorkItemType",
  "Microsoft.VSTS.Common.Severity",
  "Microsoft.VSTS.Common.Priority",
];

export async function runTestReportTool(ctx: ToolContext, name: string, args: ToolArgs): Promise<unknown> {
  if (name !== CREATE_TEST_REPORT) throw new Error(`Unknown tool ${name}.`);
  const rawId = args.id ?? args.workItemId;
  if (rawId !== undefined && rawId !== null && rawId !== "") return createTestReport(ctx, { kind: "items", ids: [requireId(rawId)] });
  if (args.planId === undefined || args.suiteId === undefined) throw new Error("Give a work item id, or a planId with a suiteId.");
  return createTestReport(ctx, { kind: "suite", planId: requireId(args.planId), suiteId: requireId(args.suiteId), recursive: true });
}

/** The latest result of each point: when it ran and who ran it. */
export function lastResults(results: readonly ExecResult[]): Map<number, ExecResult> {
  const latest = new Map<number, ExecResult>();
  for (const result of results) {
    const previous = latest.get(result.pointId);
    if (!previous || result.completed > previous.completed) latest.set(result.pointId, result);
  }
  return latest;
}

export function caseRows(loaded: Pick<LoadedExecution, "points" | "results" | "testCases">): ReportCaseRow[] {
  const latest = lastResults(loaded.results);
  const titles = new Map(loaded.testCases.map((info) => [info.id, info.title]));
  const order: Record<string, number> = { failed: 0, blocked: 1, inProgress: 2, notRun: 3, passed: 4, notApplicable: 5 };
  return loaded.points
    .map((point) => {
      const last = latest.get(point.id);
      return {
        id: point.testCaseId,
        title: titles.get(point.testCaseId) || point.testCaseTitle || "",
        ...(point.configuration ? { configuration: point.configuration } : {}),
        ...(point.planName ? { plan: point.planName } : {}),
        ...(point.suiteName ? { suite: point.suiteName } : {}),
        outcome: point.outcome,
        ...(last ? { lastRun: last.date } : {}),
        ...(last?.runBy ? { runBy: last.runBy } : {}),
      };
    })
    .sort((a, b) => order[a.outcome] - order[b.outcome] || a.id - b.id);
}

/** Bugs that are children of, or related to, the item, its stories, their parents and the test cases. */
async function linkedBugIds(project: AdoProject, loaded: LoadedExecution, bugType: string): Promise<number[]> {
  const sources = [
    ...new Set(
      [
        loaded.rootId,
        ...loaded.requirements.map((requirement) => requirement.id),
        ...loaded.requirements.map((requirement) => requirement.parentId),
        ...loaded.testCases.map((info) => info.id),
      ].filter((id): id is number => !!id),
    ),
  ].slice(0, MAX_LINK_SOURCES);
  if (!sources.length) return [];
  const query =
    `SELECT [System.Id] FROM WorkItemLinks WHERE ([Source].[System.Id] IN (${sources.join(", ")}))` +
    ` AND ([System.Links.LinkType] = 'System.LinkTypes.Hierarchy-Forward' OR [System.Links.LinkType] = 'System.LinkTypes.Related')` +
    ` AND ([Target].[System.WorkItemType] = '${bugType.replace(/'/g, "''")}') MODE (MustContain)`;
  const result = await queryByWiql(project, query, undefined, MAX_BUGS * 2);
  return (result.workItemRelations || [])
    .filter((relation) => relation.source && relation.target)
    .map((relation) => relation.target!.id)
    .filter((id) => !sources.includes(id));
}

async function readBugs(project: AdoProject, ids: number[]): Promise<ReportBug[]> {
  if (!ids.length) return [];
  // Severity isn't in every process (Basic has none); asking for a field the organization lacks fails, so ask for all.
  const items: WorkItem[] = await getWorkItemsMany(project, ids, BUG_FIELDS).catch(() => getWorkItemsMany(project, ids, []));
  const states = await stateCategories(project);
  return items.map((item) => {
    const fields = item.fields;
    const category = states.category(fields["System.WorkItemType"], fields["System.State"]);
    const severity = fields["Microsoft.VSTS.Common.Severity"];
    const priority = fields["Microsoft.VSTS.Common.Priority"];
    return {
      id: item.id,
      title: String(fields["System.Title"] ?? ""),
      state: String(fields["System.State"] ?? ""),
      ...(severity ? { severity: String(severity) } : {}),
      ...(priority !== undefined && priority !== null && priority !== "" ? { priority: String(priority) } : {}),
      open: category !== "Completed" && category !== "Removed",
    };
  });
}

async function createTestReport(
  ctx: ToolContext,
  source: { kind: "items"; ids: number[] } | { kind: "suite"; planId: number; suiteId: number; recursive: boolean },
): Promise<unknown> {
  const project = ctx.project;
  const [loaded, bugType] = await Promise.all([loadExecution(project, source, { history: true }), getBugType(project)]);
  const fromResults = loaded.results.flatMap((result) => result.bugs || []);
  const linked = bugType ? await linkedBugIds(project, loaded, bugType).catch(() => []) : [];
  const bugs = await readBugs(project, [...new Set([...fromResults, ...linked])].slice(0, MAX_BUGS)).catch(() => []);
  const rows = requirementRows(loaded.requirements, loaded.points, loaded.results);
  const firstPoint = loaded.points[0];
  const scope: ReportScope =
    source.kind === "suite"
      ? {
          kind: "suite",
          planId: source.planId,
          suiteId: source.suiteId,
          plan: firstPoint?.planName || `#${source.planId}`,
          suite: loaded.title || `#${source.suiteId}`,
        }
      : { kind: "item", id: source.ids[0], type: loaded.rootType || "", title: loaded.title };
  const document = buildTestReport({
    project: project.name,
    author: ctx.userName || "",
    generated: new Date().toISOString(),
    today: localToday(),
    language: getLanguage(),
    scope,
    counts: countPoints(loaded.points),
    rows: rows.filter((row) => row.testCases),
    untested: rows.filter((row) => !row.testCases).map((row) => ({ id: row.id, title: row.title, type: row.type })),
    cases: caseRows(loaded),
    bugs,
    access: { points: loaded.access.points, results: loaded.access.results },
  });
  const saved = await saveVersion(project.id, document).catch(() => undefined);
  return {
    ...document,
    ...(saved ? { version: saved.version, earlier: saved.earlier } : {}),
    ...(scope.kind === "item" ? { attachTo: { id: scope.id, title: scope.title } } : {}),
    summary: `Status ${document.status}, recommendation ${document.decision}. The card shows the report; don't repeat it.`,
  };
}
