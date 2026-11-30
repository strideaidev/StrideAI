// Test execution of a work item: the test points of the test cases linked to it (and to everything below it), counted
// per outcome, with the pace of recent runs and a forecast against the item's target date. Pure, so the tool, the
// Details box and the tests share it. Working days are Monday to Friday; holidays aren't known.
import type { CasePoint } from "../../platform/ado";

export const OUTCOMES = ["passed", "failed", "blocked", "inProgress", "notRun", "notApplicable"] as const;
export type Outcome = (typeof OUTCOMES)[number];
export type OutcomeTotals = Record<Outcome, number>;

/** Outcomes that still need a run, as in Test Plans' own progress report: not run, in progress or paused, and blocked. */
const REMAINING: readonly Outcome[] = ["notRun", "inProgress", "blocked"];
/** Recent pace is measured over this many finished working days, today left out because it isn't over. */
export const PACE_DAYS = 5;
export const MAX_RECENT = 30;

const OUTCOME_OF: Record<string, Outcome> = {
  passed: "passed",
  warning: "passed",
  failed: "failed",
  error: "failed",
  timeout: "failed",
  aborted: "failed",
  inconclusive: "failed",
  blocked: "blocked",
  inprogress: "inProgress",
  paused: "inProgress",
  notapplicable: "notApplicable",
  notimpacted: "notApplicable",
};

export function outcomeOf(point: Pick<CasePoint, "outcome" | "state">): Outcome {
  const outcome = OUTCOME_OF[String(point.outcome || "").toLowerCase()];
  if (outcome) return outcome;
  return String(point.state || "").toLowerCase() === "inprogress" ? "inProgress" : "notRun";
}

export function emptyTotals(): OutcomeTotals {
  return { passed: 0, failed: 0, blocked: 0, inProgress: 0, notRun: 0, notApplicable: 0 };
}

/** One test case in one configuration, at its latest point across plans and suites. */
export interface Execution {
  testCaseId: number;
  title: string;
  configuration: string;
  outcome: Outcome;
  plan: string;
  suite: string;
  /** When the latest result was completed (YYYY-MM-DD), for points that ran. */
  ranOn?: string;
  runBy?: string;
  runId?: number;
}

const idOf = (value: unknown) => Number(value) || 0;

function execution(point: CasePoint): Execution {
  const outcome = outcomeOf(point);
  const ran = outcome !== "notRun" && outcome !== "inProgress";
  const date = point.lastResultDetails?.dateCompleted || (ran ? point.lastUpdatedDate : undefined);
  const runId = idOf(point.lastTestRun?.id);
  return {
    testCaseId: idOf(point.testCase?.id),
    title: String(point.testCase?.name || ""),
    configuration: String(point.configuration?.name || ""),
    outcome,
    plan: String(point.testPlan?.name || ""),
    suite: String(point.suite?.name || ""),
    ...(ran && date && !date.startsWith("0001") ? { ranOn: date.slice(0, 10) } : {}),
    ...(ran && point.lastResultDetails?.runBy?.displayName ? { runBy: point.lastResultDetails.runBy.displayName } : {}),
    ...(ran && runId ? { runId } : {}),
  };
}

const stamp = (point: CasePoint) => point.lastResultDetails?.dateCompleted || point.lastUpdatedDate || "";

/**
 * Each test case and configuration once, at its most recently updated point. A test case in a sprint plan and a regression
 * plan is counted once; the same case in two configurations is two runs to make, as in Test Plans.
 */
export function latestExecutions(points: CasePoint[]): Execution[] {
  const latest = new Map<string, CasePoint>();
  for (const point of points) {
    if (!idOf(point.testCase?.id)) continue;
    const key = `${idOf(point.testCase?.id)}|${String(point.configuration?.name || "").toLowerCase()}`;
    const seen = latest.get(key);
    if (!seen || stamp(point) > stamp(seen)) latest.set(key, point);
  }
  return [...latest.values()].map(execution);
}

/** Every point that has run, newest first: the latest result of each plan, suite and configuration. */
export function runHistory(points: CasePoint[], limit = MAX_RECENT): Execution[] {
  return points
    .map(execution)
    .filter((entry) => entry.testCaseId && entry.ranOn)
    .sort((a, b) => String(b.ranOn).localeCompare(String(a.ranOn)) || b.testCaseId - a.testCaseId)
    .slice(0, limit);
}

export function totalsOf(executions: Execution[]): OutcomeTotals {
  const totals = emptyTotals();
  for (const entry of executions) totals[entry.outcome]++;
  return totals;
}

export function remainingOf(totals: OutcomeTotals): number {
  return REMAINING.reduce((sum, outcome) => sum + totals[outcome], 0);
}

/** Passed as a share of the points that count (not applicable ones don't), rounded to a whole percent. */
export function passRate(totals: OutcomeTotals): number | undefined {
  const counted = OUTCOMES.reduce((sum, outcome) => sum + totals[outcome], 0) - totals.notApplicable;
  return counted ? Math.round((totals.passed / counted) * 100) : undefined;
}

// ---- Working days ----

const toDate = (day: string) => new Date(`${day}T00:00:00Z`);
const toDay = (date: Date) => date.toISOString().slice(0, 10);
const isWorkingDay = (date: Date) => date.getUTCDay() !== 0 && date.getUTCDay() !== 6;

function addDays(day: string, count: number): string {
  const date = toDate(day);
  date.setUTCDate(date.getUTCDate() + count);
  return toDay(date);
}

/** Working days after `from` up to and including `to`. */
export function workingDaysBetween(from: string, to: string): number {
  let count = 0;
  for (let day = addDays(from, 1); day <= to; day = addDays(day, 1)) if (isWorkingDay(toDate(day))) count++;
  return count;
}

/** The working day `count` working days after `from`. */
export function addWorkingDays(from: string, count: number): string {
  let day = from;
  for (let left = count; left > 0;) {
    day = addDays(day, 1);
    if (isWorkingDay(toDate(day))) left--;
  }
  return day;
}

/** The last `count` working days before `today`, oldest first. */
export function previousWorkingDays(today: string, count: number): string[] {
  const days: string[] = [];
  for (let day = addDays(today, -1); days.length < count; day = addDays(day, -1)) if (isWorkingDay(toDate(day))) days.unshift(day);
  return days;
}

export interface Forecast {
  targetDate?: string;
  workingDaysLeft?: number;
  /** Runs needed per working day to finish by the target date, rounded up. */
  requiredPerDay?: number;
  /** Tests finished (passed, failed or not applicable) on the last PACE_DAYS working days, per day, by latest result. */
  pacePerDay: number;
  shortfall?: number;
  projectedFinish?: string;
  workingDaysNeeded?: number;
}

export function forecast(executions: Execution[], today: string, targetDate?: string): Forecast {
  const remaining = remainingOf(totalsOf(executions));
  const window = new Set(previousWorkingDays(today, PACE_DAYS));
  // Only runs that finished a test count towards the pace; a blocked result still leaves it to run.
  const recent = executions.filter((entry) => entry.ranOn && window.has(entry.ranOn) && !REMAINING.includes(entry.outcome)).length;
  const pacePerDay = Math.round((recent / PACE_DAYS) * 10) / 10;
  const result: Forecast = { pacePerDay };
  if (targetDate) {
    const workingDaysLeft = workingDaysBetween(today, targetDate);
    result.targetDate = targetDate;
    result.workingDaysLeft = workingDaysLeft;
    if (remaining && workingDaysLeft > 0) {
      result.requiredPerDay = Math.ceil(remaining / workingDaysLeft);
      result.shortfall = Math.max(0, Math.round((result.requiredPerDay - pacePerDay) * 10) / 10);
    }
  }
  if (!remaining) return result;
  if (pacePerDay > 0) {
    result.workingDaysNeeded = Math.ceil(remaining / pacePerDay);
    result.projectedFinish = addWorkingDays(today, result.workingDaysNeeded);
  }
  return result;
}
