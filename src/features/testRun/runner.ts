// The test runner's data and the pure parts of the card: which points still need a run, what a tester's marks turn into
// (the results to save and the bugs to file), so the card stays thin and these rules are tested on their own.
import { t } from "../../i18n";
import type { OutcomeGroup } from "../testExecution/execution";
import type { PartState } from "../testExecution/loadExecution";
import { RESULT_OUTCOMES } from "./definitions";

export type ResultOutcome = (typeof RESULT_OUTCOMES)[number];

export interface RunnerPoint {
  id: number;
  planId: number;
  plan?: string;
  suite?: string;
  configuration?: string;
  tester?: string;
  outcome: OutcomeGroup;
}

export interface RunnerCase {
  id: number;
  title: string;
  url?: string;
  /** The story the test case tests, when the runner was opened on a Feature or Epic. */
  storyId?: number;
  story?: string;
  steps: { action: string; expected: string }[];
  points: RunnerPoint[];
}

export interface RunnerData {
  item: { id: number; title: string; type: string; url?: string };
  cases: RunnerCase[];
  /** Linked test cases in all; more than cases when the list was cut. */
  testCases: number;
  hidden: number;
  /** Stories with no linked test case. */
  untested: number;
  access: PartState;
  /** The project's bug type, such as Bug or Issue; no bug button without one. */
  bugType?: string;
  brief: string;
}

export function isRunnerData(value: unknown): value is RunnerData {
  const data = value as Partial<RunnerData> | undefined;
  return !!data && typeof data === "object" && !!data.item && Array.isArray(data.cases);
}

/** What the tester marked on one point. A failed step is the 1-based step number. */
export interface Mark {
  outcome: ResultOutcome;
  comment?: string;
  failedStep?: number;
}

export type Filter = "all" | "open" | "failed";

/** Points that still need a run: never run, in progress, failed or blocked. */
export function isOpen(outcome: OutcomeGroup): boolean {
  return outcome === "notRun" || outcome === "inProgress" || outcome === "failed" || outcome === "blocked";
}

export function visibleCases(cases: RunnerCase[], filter: Filter): RunnerCase[] {
  if (filter === "all") return cases;
  return cases
    .map((testCase) => ({
      ...testCase,
      points: testCase.points.filter((point) =>
        filter === "failed" ? point.outcome === "failed" || point.outcome === "blocked" : isOpen(point.outcome),
      ),
    }))
    .filter((testCase) => testCase.points.length);
}

/** The step a failure happened at, as one line for the result and the bug. */
export function failedStepText(testCase: Pick<RunnerCase, "steps">, step: number | undefined): string | undefined {
  if (!step) return undefined;
  const entry = testCase.steps[step - 1];
  if (!entry) return undefined;
  return t("trunFailedAt", { step, action: entry.action, expected: entry.expected || "–" });
}

export interface ResultArgs {
  pointId: number;
  planId: number;
  testCaseId: number;
  title: string;
  outcome: ResultOutcome;
  comment?: string;
  failedStep?: string;
}

/** The marks as record_test_results arguments, in the order the card shows them. */
export function resultArgs(cases: RunnerCase[], marks: Record<number, Mark>): ResultArgs[] {
  const list: ResultArgs[] = [];
  for (const testCase of cases) {
    for (const point of testCase.points) {
      const mark = marks[point.id];
      if (!mark) continue;
      const comment = mark.comment?.trim();
      const failedStep = mark.outcome === "failed" ? failedStepText(testCase, mark.failedStep) : undefined;
      list.push({
        pointId: point.id,
        planId: point.planId,
        testCaseId: testCase.id,
        title: [testCase.title, point.configuration].filter(Boolean).join(" · "),
        outcome: mark.outcome,
        ...(comment ? { comment } : {}),
        ...(failedStep ? { failedStep } : {}),
      });
    }
  }
  return list;
}

/** A bug for each failed result: repro steps up to the failed step, what was expected, and links to the test case and story. */
export function bugDrafts(data: RunnerData, cases: RunnerCase[], marks: Record<number, Mark>) {
  if (!data.bugType) return [];
  const drafts: { type: string; title: string; fields: Record<string, string>; relatedIds: number[] }[] = [];
  const line = (value: string) => value.replace(/\s+/g, " ").trim();
  for (const testCase of cases) {
    for (const point of testCase.points) {
      const mark = marks[point.id];
      if (mark?.outcome !== "failed") continue;
      const upTo = mark.failedStep ? testCase.steps.slice(0, mark.failedStep) : testCase.steps;
      const failed = mark.failedStep ? testCase.steps[mark.failedStep - 1] : undefined;
      const parts = [
        t("trunBugFrom", { id: testCase.id, title: line(testCase.title) }) + (point.configuration ? ` · ${line(point.configuration)}` : ""),
        upTo.map((step, index) => `${index + 1}. ${line(step.action)}`).join("\n"),
        failed?.expected ? `**${t("trunExpected")}** ${line(failed.expected)}` : "",
        mark.comment?.trim() ? `**${t("trunActual")}** ${line(mark.comment)}` : "",
      ];
      drafts.push({
        type: data.bugType,
        title: t("trunBugTitle", { title: line(testCase.title) }).slice(0, 250),
        fields: { "Microsoft.VSTS.TCM.ReproSteps": parts.filter(Boolean).join("\n\n") },
        relatedIds: [...new Set([testCase.id, testCase.storyId || data.item.id])],
      });
    }
  }
  return drafts;
}

/** One line for the panel: how many points there are and how many still need a run. */
export function runnerBrief(data: Pick<RunnerData, "cases" | "testCases" | "access">): string {
  if (data.access === "denied") return t("trunDenied");
  const points = data.cases.flatMap((testCase) => testCase.points);
  if (!data.testCases) return t("trunNoTests");
  if (!points.length) return t("trunNoPoints", { count: data.testCases });
  return t("trunBrief", { open: points.filter((point) => isOpen(point.outcome)).length, total: points.length });
}
