// Test execution: how far the manual (and linked automated) tests of a work item, or of a test plan suite, have come.
// Pure functions only, so the Details box, the chat card and the dashboard widget share the same numbers and the unit
// tests can check them. Reading from Azure DevOps lives in loadExecution.ts.

/** Outcomes grouped the way people talk about them. */
export type OutcomeGroup = "passed" | "failed" | "blocked" | "notRun" | "inProgress" | "notApplicable";

export const OUTCOME_GROUPS: readonly OutcomeGroup[] = ["passed", "failed", "blocked", "inProgress", "notRun", "notApplicable"];

/** What counts as still to do unless the widget's settings say otherwise: not run, in progress or paused, blocked. */
export const DEFAULT_REMAINING: readonly OutcomeGroup[] = ["notRun", "inProgress", "blocked"];

/** Maps an Azure DevOps outcome (point or result, any casing) to its group. */
export function outcomeGroup(outcome: unknown): OutcomeGroup {
  const value = String(outcome ?? "")
    .replace(/[\s_-]/g, "")
    .toLowerCase();
  if (value === "passed") return "passed";
  if (["failed", "aborted", "timeout", "error"].includes(value)) return "failed";
  if (value === "blocked") return "blocked";
  if (["inprogress", "paused"].includes(value)) return "inProgress";
  if (["notapplicable", "inconclusive", "warning", "notimpacted"].includes(value)) return "notApplicable";
  return "notRun";
}

/** One test point: a test case in a suite, for one configuration. */
export interface ExecPoint {
  id: number;
  planId: number;
  planName?: string;
  suiteId?: number;
  suiteName?: string;
  testCaseId: number;
  testCaseTitle?: string;
  configuration?: string;
  tester?: string;
  outcome: OutcomeGroup;
  /** When its test case was created, YYYY-MM-DD; scope before that day leaves it out. */
  addedOn?: string;
}

/** One recorded result of a point. */
export interface ExecResult {
  pointId: number;
  runId: number;
  resultId?: number;
  outcome: OutcomeGroup;
  /** When it finished, YYYY-MM-DD in the viewer's time zone. */
  date: string;
  /** The full timestamp, to order results on the same day. */
  completed: string;
  runBy?: string;
  bugs?: number[];
}

export interface Counts {
  total: number;
  passed: number;
  failed: number;
  blocked: number;
  inProgress: number;
  notRun: number;
  notApplicable: number;
}

export function emptyCounts(): Counts {
  return { total: 0, passed: 0, failed: 0, blocked: 0, inProgress: 0, notRun: 0, notApplicable: 0 };
}

export function countPoints(points: readonly Pick<ExecPoint, "outcome">[]): Counts {
  const counts = emptyCounts();
  for (const point of points) {
    counts.total += 1;
    counts[point.outcome] += 1;
  }
  return counts;
}

/** Points that have a result other than in progress: passed, failed, blocked or not applicable. */
export function executed(counts: Counts): number {
  return counts.total - counts.notRun - counts.inProgress;
}

export function remainingOf(counts: Counts, remaining: readonly OutcomeGroup[] = DEFAULT_REMAINING): number {
  return remaining.reduce((sum, group) => sum + counts[group], 0);
}

/** A work item whose tests are rolled up: a story under a Feature or Epic, or the item itself. */
export interface Requirement {
  id: number;
  title: string;
  type: string;
  parentId?: number;
  parentTitle?: string;
  /** The test cases linked to it with Tested By. */
  testCaseIds: number[];
}

export interface RequirementRow {
  id: number;
  title: string;
  type: string;
  parentTitle?: string;
  testCases: number;
  counts: Counts;
  /** The latest result of any of its points, YYYY-MM-DD. */
  lastRun?: string;
}

/** One row per requirement, worst first: failing, then blocked, then most left to run; untested ones last. */
export function requirementRows(
  requirements: readonly Requirement[],
  points: readonly ExecPoint[],
  results: readonly ExecResult[],
): RequirementRow[] {
  const pointsByCase = new Map<number, ExecPoint[]>();
  for (const point of points) pointsByCase.set(point.testCaseId, [...(pointsByCase.get(point.testCaseId) || []), point]);
  const lastByPoint = new Map<number, string>();
  for (const result of results) {
    const previous = lastByPoint.get(result.pointId);
    if (!previous || result.date > previous) lastByPoint.set(result.pointId, result.date);
  }
  const rows = requirements.map((requirement) => {
    const own = requirement.testCaseIds.flatMap((id) => pointsByCase.get(id) || []);
    const lastRun = own.reduce<string | undefined>((latest, point) => {
      const date = lastByPoint.get(point.id);
      return date && (!latest || date > latest) ? date : latest;
    }, undefined);
    return {
      id: requirement.id,
      title: requirement.title,
      type: requirement.type,
      ...(requirement.parentTitle ? { parentTitle: requirement.parentTitle } : {}),
      testCases: requirement.testCaseIds.length,
      counts: countPoints(own),
      ...(lastRun ? { lastRun } : {}),
    };
  });
  const rank = (row: RequirementRow) => [
    row.testCases ? 0 : 1,
    -row.counts.failed,
    -row.counts.blocked,
    -(row.counts.notRun + row.counts.inProgress),
  ];
  return rows.sort((a, b) => {
    const left = rank(a);
    const right = rank(b);
    for (let index = 0; index < left.length; index += 1) if (left[index] !== right[index]) return left[index] - right[index];
    return a.id - b.id;
  });
}

// ---- Working days ---------------------------------------------------------------------------------------------------

export interface WorkCalendar {
  /** Working weekdays, 0 = Sunday ... 6 = Saturday. */
  weekdays: number[];
  /** Days off, YYYY-MM-DD. */
  holidays: string[];
}

export const DEFAULT_CALENDAR: WorkCalendar = { weekdays: [1, 2, 3, 4, 5], holidays: [] };

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function isDay(value: unknown): value is string {
  return typeof value === "string" && DAY.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

export function addDays(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function isWorkingDay(date: string, calendar: WorkCalendar): boolean {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  return calendar.weekdays.includes(weekday) && !calendar.holidays.includes(date);
}

/** Working days after `from` up to and including `to`; 0 when `to` isn't later. */
export function workingDaysAfter(from: string, to: string, calendar: WorkCalendar): number {
  if (!calendar.weekdays.length || to <= from) return 0;
  let count = 0;
  for (let day = addDays(from, 1); day <= to && count < 5000; day = addDays(day, 1)) if (isWorkingDay(day, calendar)) count += 1;
  return count;
}

/** The working day `count` working days after `from` (count 0 is `from` itself). */
export function workingDayAfter(from: string, count: number, calendar: WorkCalendar): string {
  if (!calendar.weekdays.length) return from;
  let day = from;
  for (let found = 0, guard = 0; found < count && guard < 20000; guard += 1) {
    day = addDays(day, 1);
    if (isWorkingDay(day, calendar)) found += 1;
  }
  return day;
}

/** The working days from `start` to `end`, both included when they are working days. */
export function workingDays(start: string, end: string, calendar: WorkCalendar, max = 400): string[] {
  const days: string[] = [];
  for (let day = start; day <= end && days.length < max; day = addDays(day, 1)) if (isWorkingDay(day, calendar)) days.push(day);
  return days;
}

// ---- History -----------------------------------------------------------------------------------------------------------

/** The results of each point, oldest first. */
function resultsByPoint(results: readonly ExecResult[]): Map<number, ExecResult[]> {
  const byPoint = new Map<number, ExecResult[]>();
  for (const result of results) byPoint.set(result.pointId, [...(byPoint.get(result.pointId) || []), result]);
  for (const list of byPoint.values()) list.sort((a, b) => (a.completed < b.completed ? -1 : a.completed > b.completed ? 1 : 0));
  return byPoint;
}

/**
 * Whether each point was still to do at the end of `day`: its latest result by then is in `remaining`, or it had none.
 * Points whose test case didn't exist yet are left out (undefined).
 */
function remainingAt(
  points: readonly ExecPoint[],
  history: Map<number, ExecResult[]>,
  day: string,
  remaining: ReadonlySet<OutcomeGroup>,
): Map<number, boolean> {
  const status = new Map<number, boolean>();
  for (const point of points) {
    if (point.addedOn && point.addedOn > day) continue;
    const list = history.get(point.id) || [];
    let latest: ExecResult | undefined;
    for (const result of list) if (result.date <= day) latest = result;
    status.set(point.id, !latest || remaining.has(latest.outcome));
  }
  return status;
}

export interface DayValue {
  date: string;
  scope: number;
  remaining: number;
}

/**
 * Remaining and total scope at the end of each working day from `start` to `today`. Past days come from the result
 * history; today uses the points' live outcomes, so it always matches Test Plans.
 */
export function dailyRemaining(
  points: readonly ExecPoint[],
  results: readonly ExecResult[],
  start: string,
  today: string,
  calendar: WorkCalendar,
  remaining: readonly OutcomeGroup[] = DEFAULT_REMAINING,
): DayValue[] {
  const history = resultsByPoint(results);
  const set = new Set(remaining);
  const days = workingDays(start, addDays(today, -1), calendar);
  const values: DayValue[] = days.map((date) => {
    const status = remainingAt(points, history, date, set);
    return { date, scope: status.size, remaining: [...status.values()].filter(Boolean).length };
  });
  const counts = countPoints(points);
  values.push({ date: today, scope: counts.total, remaining: remainingOf(counts, remaining) });
  return values;
}

/**
 * Points executed per working day, averaged over the last `window` finished working days (today isn't finished):
 * points that went from still to do (or not added yet) to done between one working day and the next. Test cases added
 * on the way don't pull it down. Undefined until there are two finished working days to compare.
 */
export function actualPerDay(
  points: readonly ExecPoint[],
  results: readonly ExecResult[],
  start: string,
  today: string,
  calendar: WorkCalendar,
  remaining: readonly OutcomeGroup[] = DEFAULT_REMAINING,
  window = 5,
): { average: number; days: number } | undefined {
  const finished = workingDays(start, addDays(today, -1), calendar);
  const used = finished.slice(-(window + 1));
  if (used.length < 2) return undefined;
  const history = resultsByPoint(results);
  const set = new Set(remaining);
  let moved = 0;
  let previous = remainingAt(points, history, used[0], set);
  for (const day of used.slice(1)) {
    const now = remainingAt(points, history, day, set);
    for (const [id, still] of now) if (!still && previous.get(id) !== false) moved += 1;
    previous = now;
  }
  const days = used.length - 1;
  return { average: Math.round((moved / days) * 10) / 10, days };
}

export interface Signals {
  failedNow: number;
  blockedNow: number;
  /** Points passing now that failed or were blocked in an earlier result. */
  recovered: number;
}

export function signals(points: readonly ExecPoint[], results: readonly ExecResult[]): Signals {
  const history = resultsByPoint(results);
  const counts = countPoints(points);
  const recovered = points.filter(
    (point) =>
      point.outcome === "passed" &&
      (history.get(point.id) || []).some((result) => result.outcome === "failed" || result.outcome === "blocked"),
  ).length;
  return { failedNow: counts.failed, blockedNow: counts.blocked, recovered };
}

export interface Forecast {
  remaining: number;
  /** Working days after today up to the target date. */
  daysLeft: number;
  /** Points needed per working day to finish by the target date; undefined without a target. */
  neededPerDay?: number;
  actualPerDay?: number;
  /** Needed minus actual; positive means behind. */
  shortfall?: number;
  /** Working days needed at the actual pace. */
  daysNeeded?: number;
  /** When it finishes at the actual pace, YYYY-MM-DD. */
  projected?: string;
  target?: string;
  status: "done" | "onTrack" | "atRisk" | "noPace" | "noTarget";
}

export function forecast(
  remaining: number,
  actual: number | undefined,
  today: string,
  target: string | undefined,
  calendar: WorkCalendar,
): Forecast {
  const daysLeft = target ? workingDaysAfter(today, target, calendar) : 0;
  const neededPerDay = target ? (remaining <= 0 ? 0 : daysLeft > 0 ? Math.ceil((remaining / daysLeft) * 10) / 10 : remaining) : undefined;
  const daysNeeded = remaining <= 0 ? 0 : actual && actual > 0 ? Math.ceil(remaining / actual) : undefined;
  const projected = daysNeeded === undefined ? undefined : daysNeeded === 0 ? today : workingDayAfter(today, daysNeeded, calendar);
  const status: Forecast["status"] =
    remaining <= 0
      ? "done"
      : !target
        ? actual
          ? "noTarget"
          : "noPace"
        : projected === undefined
          ? "noPace"
          : projected <= target
            ? "onTrack"
            : "atRisk";
  return {
    remaining,
    daysLeft,
    ...(neededPerDay !== undefined ? { neededPerDay } : {}),
    ...(actual !== undefined ? { actualPerDay: actual } : {}),
    ...(neededPerDay !== undefined && actual !== undefined ? { shortfall: Math.round((neededPerDay - actual) * 10) / 10 } : {}),
    ...(daysNeeded !== undefined ? { daysNeeded } : {}),
    ...(projected ? { projected } : {}),
    ...(target ? { target } : {}),
    status,
  };
}

/** The ideal line: from `baseline` on the first day straight down to 0 on the target, by working day. */
export function idealLine(
  days: readonly string[],
  baseline: number,
  target: string | undefined,
  calendar: WorkCalendar,
): (number | null)[] {
  if (!target || !days.length) return days.map(() => null);
  const span = workingDaysAfter(days[0], target, calendar);
  return days.map((day) => {
    if (span <= 0) return day <= target ? baseline : null;
    const done = workingDaysAfter(days[0], day, calendar);
    return day > target ? null : Math.max(0, Math.round(baseline * (1 - done / span) * 10) / 10);
  });
}

/** The days after today until the work runs out at the actual pace or the chart's end, whichever comes first. */
export function projectionDays(
  today: string,
  remaining: number,
  actual: number | undefined,
  until: string | undefined,
  calendar: WorkCalendar,
  max = 60,
): { date: string; remaining: number }[] {
  if (!actual || actual <= 0 || remaining <= 0) return [];
  const out: { date: string; remaining: number }[] = [];
  let left = remaining;
  let day = today;
  while (left > 0 && out.length < max) {
    day = workingDayAfter(day, 1, calendar);
    left = Math.max(0, Math.round((left - actual) * 10) / 10);
    out.push({ date: day, remaining: left });
    if (until && day >= until && left > 0 && out.length >= 3) break;
  }
  return out;
}

/** The newest results first, at most `max`, for the history list. */
export function recentResults(results: readonly ExecResult[], max = 30): ExecResult[] {
  return [...results].sort((a, b) => (a.completed < b.completed ? 1 : a.completed > b.completed ? -1 : 0)).slice(0, max);
}
