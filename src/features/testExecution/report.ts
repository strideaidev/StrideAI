// Turns what loadExecution read into the report the card, the chat and the widget show. Pure, so tests can check it.
import {
  actualPerDay,
  addDays,
  countPoints,
  Counts,
  dailyRemaining,
  DayValue,
  DEFAULT_CALENDAR,
  DEFAULT_REMAINING,
  executed,
  ExecPoint,
  ExecResult,
  forecast,
  Forecast,
  idealLine,
  OutcomeGroup,
  projectionDays,
  recentResults,
  remainingOf,
  requirementRows,
  RequirementRow,
  Signals,
  signals,
  WorkCalendar,
  workingDays,
} from "./execution";
import type { LoadedExecution, PartState } from "./loadExecution";

export const MAX_CASES_SHOWN = 60;
const RESULTS_PER_POINT = 5;

export interface PointView {
  id: number;
  plan?: string;
  planId: number;
  suite?: string;
  suiteId?: number;
  configuration?: string;
  tester?: string;
  outcome: OutcomeGroup;
  /** The test run of its latest result, when it has one. */
  lastRunId?: number;
  results: { date: string; outcome: OutcomeGroup; runId: number; resultId?: number; runBy?: string; bugs?: number[] }[];
}

export interface CaseView {
  id: number;
  title: string;
  state?: string;
  points: PointView[];
}

export interface TrackerView {
  start: string;
  today: string;
  target?: string;
  days: DayValue[];
  /** Working days after today shown on the chart: up to the target date or the projected finish. */
  future: string[];
  /** The ideal line over days and future. */
  ideal: (number | null)[];
  projection: { date: string; remaining: number }[];
  forecast: Forecast;
  signals: Signals;
  /** Working days the actual pace is averaged over; 0 when there isn't enough history yet. */
  paceDays: number;
}

export interface ExecutionReport {
  title: string;
  rootId?: number;
  rootType?: string;
  kind: "item" | "rollup" | "suite";
  counts: Counts;
  executed: number;
  remaining: number;
  testCases: number;
  /** Stories with no linked test case. */
  untested: { id: number; title: string; type: string }[];
  rows: RequirementRow[];
  cases: CaseView[];
  lastRun?: string;
  tracker?: TrackerView;
  access: { points: PartState; results: PartState };
  capped: boolean;
}

export interface ReportOptions {
  calendar?: WorkCalendar;
  remaining?: readonly OutcomeGroup[];
}

function caseViews(points: readonly ExecPoint[], results: readonly ExecResult[], loaded: LoadedExecution): CaseView[] {
  const byPoint = new Map<number, ExecResult[]>();
  for (const result of recentResults(results, results.length))
    byPoint.set(result.pointId, [...(byPoint.get(result.pointId) || []), result]);
  const byCase = new Map<number, PointView[]>();
  for (const point of points) {
    const view: PointView = {
      id: point.id,
      planId: point.planId,
      ...(point.planName ? { plan: point.planName } : {}),
      ...(point.suiteName ? { suite: point.suiteName } : {}),
      ...(point.suiteId ? { suiteId: point.suiteId } : {}),
      ...(point.configuration ? { configuration: point.configuration } : {}),
      ...(point.tester ? { tester: point.tester } : {}),
      outcome: point.outcome,
      ...(point.lastRunId ? { lastRunId: point.lastRunId } : {}),
      results: (byPoint.get(point.id) || []).slice(0, RESULTS_PER_POINT).map((result) => ({
        date: result.date,
        outcome: result.outcome,
        runId: result.runId,
        ...(result.resultId ? { resultId: result.resultId } : {}),
        ...(result.runBy ? { runBy: result.runBy } : {}),
        ...(result.bugs?.length ? { bugs: result.bugs } : {}),
      })),
    };
    byCase.set(point.testCaseId, [...(byCase.get(point.testCaseId) || []), view]);
  }
  const severity: Record<OutcomeGroup, number> = { failed: 0, blocked: 1, inProgress: 2, notRun: 3, passed: 4, notApplicable: 5 };
  const worst = (views: PointView[]) => Math.min(6, ...views.map((view) => severity[view.outcome]));
  return loaded.testCases
    .map((info) => ({ id: info.id, title: info.title, ...(info.state ? { state: info.state } : {}), points: byCase.get(info.id) || [] }))
    .sort((a, b) => worst(a.points) - worst(b.points) || a.id - b.id)
    .slice(0, MAX_CASES_SHOWN);
}

export function buildReport(loaded: LoadedExecution, options: ReportOptions = {}): ExecutionReport {
  const calendar = options.calendar || DEFAULT_CALENDAR;
  const remainingSet = options.remaining?.length ? options.remaining : DEFAULT_REMAINING;
  const { points, results } = loaded;
  const counts = countPoints(points);
  const remaining = remainingOf(counts, remainingSet);
  const rows = requirementRows(loaded.requirements, points, results);
  const kind: ExecutionReport["kind"] =
    loaded.rootId === undefined && !loaded.requirements.length ? "suite" : rows.length > 1 ? "rollup" : "item";
  const lastRun = results.reduce<string | undefined>(
    (latest, result) => (!latest || result.date > latest ? result.date : latest),
    undefined,
  );
  let tracker: TrackerView | undefined;
  if (loaded.access.results === "ok" && points.length) {
    const days = dailyRemaining(points, results, loaded.start, loaded.today, calendar, remainingSet);
    const pace = actualPerDay(points, results, loaded.start, loaded.today, calendar, remainingSet);
    const plan = forecast(remaining, pace?.average, loaded.today, loaded.target, calendar);
    const projection = projectionDays(loaded.today, remaining, pace?.average, loaded.target, calendar);
    const lastDay = [loaded.target, projection[projection.length - 1]?.date]
      .filter((day): day is string => !!day)
      .sort()
      .pop();
    const future = lastDay ? workingDays(addDays(loaded.today, 1), lastDay, calendar, 60) : [];
    tracker = {
      start: loaded.start,
      today: loaded.today,
      ...(loaded.target ? { target: loaded.target } : {}),
      days,
      future,
      ideal: idealLine([...days.map((day) => day.date), ...future], days[0]?.remaining ?? remaining, loaded.target, calendar),
      projection,
      forecast: plan,
      signals: signals(points, results),
      paceDays: pace?.days || 0,
    };
  }
  return {
    title: loaded.title,
    ...(loaded.rootId ? { rootId: loaded.rootId } : {}),
    ...(loaded.rootType ? { rootType: loaded.rootType } : {}),
    kind,
    counts,
    executed: executed(counts),
    remaining,
    testCases: loaded.testCases.length,
    untested: rows.filter((row) => !row.testCases).map((row) => ({ id: row.id, title: row.title, type: row.type })),
    rows: kind === "rollup" ? rows.filter((row) => row.testCases) : [],
    cases: kind === "rollup" ? [] : caseViews(points, results, loaded),
    ...(lastRun ? { lastRun } : {}),
    ...(tracker ? { tracker } : {}),
    access: { points: loaded.access.points, results: loaded.access.results },
    capped: loaded.capped,
  };
}

/** One plain line for the chat and the one-click result, in English for the model; the card shows the localized view. */
export function reportBrief(report: ExecutionReport): string {
  if (report.access.points === "denied") return `${report.testCases} linked test cases; test results need Basic access or more.`;
  if (!report.counts.total)
    return report.testCases ? `${report.testCases} linked test cases, none in a test plan yet.` : "No linked test cases.";
  const { counts } = report;
  const parts = [
    `${report.executed} of ${counts.total} test points executed`,
    `${counts.passed} passed`,
    counts.failed ? `${counts.failed} failed` : "",
    counts.blocked ? `${counts.blocked} blocked` : "",
    report.untested.length ? `${report.untested.length} stories without tests` : "",
  ].filter(Boolean);
  const plan = report.tracker?.forecast;
  if (plan?.status === "atRisk" && plan.projected && plan.target)
    parts.push(`at the current pace testing ends ${plan.projected}, after the target ${plan.target}`);
  if (plan?.status === "onTrack" && plan.projected) parts.push(`on track to finish by ${plan.projected}`);
  return `${parts.join(", ")}.`;
}
