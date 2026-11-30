// The test summary report, built in code from what Azure DevOps holds, so every number and verdict is checkable:
// key figures, a status with a recommendation from fixed exit criteria, results by story, test case results, defects,
// residual risks and a sign-off table. Pure, so tests can check it.
import type { DocSection, DocumentData } from "../documents/documents";
import { Counts, executed, OutcomeGroup, RequirementRow } from "../testExecution/execution";
import type { PartState } from "../testExecution/loadExecution";
import { rt } from "./text";

/** The exit criteria. Green needs all of them; Amber needs at least AMBER_FLOOR executed and passing and no open critical or high bug. */
export const EXECUTED_TARGET = 0.95;
export const PASS_RATE_TARGET = 0.95;
export const AMBER_FLOOR = 0.8;
const MAX_ROWS = 100;

export interface ReportCaseRow {
  id: number;
  title: string;
  configuration?: string;
  plan?: string;
  suite?: string;
  outcome: OutcomeGroup;
  lastRun?: string;
  runBy?: string;
}

export interface ReportBug {
  id: number;
  title: string;
  state: string;
  severity?: string;
  priority?: string;
  open: boolean;
}

export type ReportScope =
  | { kind: "item"; id: number; type: string; title: string }
  | { kind: "suite"; planId: number; suiteId: number; plan: string; suite: string };

export interface ReportInput {
  project: string;
  author: string;
  /** When the data was read, as an ISO timestamp, and that day in the viewer's time zone. */
  generated: string;
  today: string;
  language: string;
  scope: ReportScope;
  counts: Counts;
  rows: RequirementRow[];
  untested: { id: number; title: string; type: string }[];
  cases: ReportCaseRow[];
  bugs: ReportBug[];
  access: { points: PartState; results: PartState };
}

export type Status = "green" | "amber" | "red";

export interface Assessment {
  executedShare: number;
  passRate: number;
  severeOpen: number;
  status: Status;
  decision: "go" | "goConditions" | "noGo";
  criteria: { label: "critExecuted" | "critPassRate" | "critBugs"; target: string; actual: string; met: boolean }[];
}

/** A critical or high bug, by the usual Severity values ("1 - Critical", "2 - High") or their names. */
export function isSevere(severity: string | undefined): boolean {
  return !!severity && (/^\s*[12]\b/.test(severity) || /critical|high/i.test(severity));
}

export function percent(share: number): string {
  const value = Math.floor(share * 1000) / 10;
  return `${Number.isInteger(value) ? value : value.toFixed(1)}%`;
}

export function assess(counts: Counts, bugs: readonly ReportBug[]): Assessment {
  const ran = executed(counts);
  const judged = counts.passed + counts.failed + counts.blocked;
  const executedShare = counts.total ? ran / counts.total : 0;
  const passRate = judged ? counts.passed / judged : 0;
  const severeOpen = bugs.filter((bug) => bug.open && isSevere(bug.severity)).length;
  const criteria: Assessment["criteria"] = [
    {
      label: "critExecuted",
      target: `≥ ${percent(EXECUTED_TARGET)}`,
      actual: percent(executedShare),
      met: executedShare >= EXECUTED_TARGET,
    },
    { label: "critPassRate", target: `≥ ${percent(PASS_RATE_TARGET)}`, actual: percent(passRate), met: passRate >= PASS_RATE_TARGET },
    { label: "critBugs", target: "0", actual: String(severeOpen), met: severeOpen === 0 },
  ];
  const status: Status =
    counts.total && criteria.every((criterion) => criterion.met)
      ? "green"
      : counts.total && executedShare >= AMBER_FLOOR && passRate >= AMBER_FLOOR && severeOpen === 0
        ? "amber"
        : "red";
  return {
    executedShare,
    passRate,
    severeOpen,
    status,
    decision: status === "green" ? "go" : status === "amber" ? "goConditions" : "noGo",
    criteria,
  };
}

const capped = <T>(rows: T[]): { rows: T[]; total?: number } =>
  rows.length > MAX_ROWS ? { rows: rows.slice(0, MAX_ROWS), total: rows.length } : { rows };

export function buildTestReport(input: ReportInput): DocumentData & { status: Status; decision: Assessment["decision"] } {
  const { counts, scope } = input;
  const assessment = assess(counts, input.bugs);
  const stamp = new Date(input.generated);
  const day = input.today;
  const date = stamp.toLocaleDateString(input.language, { day: "numeric", month: "long", year: "numeric" });
  const time = stamp.toLocaleTimeString(input.language, { hour: "2-digit", minute: "2-digit" });
  const outcome = (value: OutcomeGroup) => rt(value);
  const openBugs = input.bugs.filter((bug) => bug.open);
  const sections: DocSection[] = [];

  const scopeLine =
    scope.kind === "suite"
      ? rt("scopeSuite", { plan: scope.plan, suite: scope.suite })
      : input.rows.length > 1 || (input.rows[0] && input.rows[0].id !== scope.id)
        ? rt("scopeItemBelow", { type: scope.type, id: scope.id, title: scope.title, count: input.rows.length + input.untested.length })
        : rt("scopeItem", { type: scope.type, id: scope.id, title: scope.title });
  const notes = [
    input.access.points === "denied" ? rt("accessPoints") : "",
    input.access.points === "ok" && input.access.results !== "ok" ? rt("accessResults") : "",
  ].filter(Boolean);
  sections.push({
    heading: rt("control"),
    text: [rt("controlText", { author: input.author, project: input.project, date, time }), scopeLine, rt("basis"), ...notes].join("\n\n"),
  });

  const why = !counts.total ? rt("noPoints") : rt(`${assessment.status}Why`);
  sections.push({
    heading: rt("summary"),
    text: `${rt("statusLine", { status: rt(assessment.status), decision: rt(assessment.decision) })}\n\n${why}`,
    kpis: [
      { label: rt("points"), value: String(counts.total) },
      { label: rt("executed"), value: percent(assessment.executedShare) },
      { label: rt("passRate"), value: percent(assessment.passRate) },
      { label: rt("failed"), value: String(counts.failed) },
      { label: rt("blocked"), value: String(counts.blocked) },
      { label: rt("notRun"), value: String(counts.notRun + counts.inProgress) },
      { label: rt("openBugs"), value: String(openBugs.length) },
    ],
  });

  sections.push({
    heading: rt("criteria"),
    table: {
      columns: [rt("criterion"), rt("target"), rt("actual"), rt("result")],
      rows: assessment.criteria.map((criterion) => [
        rt(criterion.label),
        criterion.target,
        criterion.actual,
        rt(criterion.met ? "met" : "notMet"),
      ]),
    },
  });

  const storyRows = input.rows.filter((row) => row.testCases);
  if (scope.kind === "item" && storyRows.length) {
    const table = capped(storyRows);
    sections.push({
      heading: rt("byStory"),
      table: {
        columns: [rt("story"), rt("testCases"), rt("passed"), rt("failed"), rt("blocked"), rt("notRun"), rt("lastRun")],
        rows: table.rows.map((row) => [
          `#${row.id} ${row.title}`,
          row.testCases,
          row.counts.passed,
          row.counts.failed,
          row.counts.blocked,
          row.counts.notRun + row.counts.inProgress,
          row.lastRun || "–",
        ]),
        ...(table.total ? { total: table.total } : {}),
      },
    });
  }

  if (input.untested.length) {
    const table = capped(input.untested);
    sections.push({
      heading: rt("untested"),
      table: {
        columns: [rt("id"), rt("type"), rt("titleColumn")],
        rows: table.rows.map((item) => [item.id, item.type, item.title]),
        ...(table.total ? { total: table.total } : {}),
      },
    });
  }

  if (input.cases.length) {
    const table = capped(input.cases);
    sections.push({
      heading: rt("cases"),
      table: {
        columns: [rt("testCase"), rt("configuration"), rt("planSuite"), rt("outcome"), rt("lastRun"), rt("runBy")],
        rows: table.rows.map((row) => [
          `#${row.id} ${row.title}`,
          row.configuration || "–",
          [row.plan, row.suite].filter(Boolean).join(" / ") || "–",
          outcome(row.outcome),
          row.lastRun || "–",
          row.runBy || "–",
        ]),
        ...(table.total ? { total: table.total } : {}),
      },
    });
  }

  if (input.bugs.length) {
    // Open bugs first, the severe ones at the top.
    const sorted = [...input.bugs].sort(
      (a, b) => Number(b.open) - Number(a.open) || Number(isSevere(b.severity)) - Number(isSevere(a.severity)) || a.id - b.id,
    );
    const table = capped(sorted);
    sections.push({
      heading: rt("defects"),
      table: {
        columns: [rt("id"), rt("titleColumn"), rt("state"), rt("severity"), rt("priority")],
        rows: table.rows.map((bug) => [bug.id, bug.title, bug.state, bug.severity || "–", bug.priority || "–"]),
        ...(table.total ? { total: table.total } : {}),
      },
    });
  } else {
    sections.push({ heading: rt("defects"), text: rt("noDefects") });
  }

  const severe = openBugs.filter((bug) => isSevere(bug.severity)).length;
  const risks = [
    input.untested.length ? rt("riskUntested", { count: input.untested.length }) : "",
    counts.notRun + counts.inProgress ? rt("riskNotRun", { count: counts.notRun + counts.inProgress }) : "",
    counts.failed ? rt("riskFailed", { count: counts.failed }) : "",
    counts.blocked ? rt("riskBlocked", { count: counts.blocked }) : "",
    openBugs.length ? rt("riskBugs", { count: openBugs.length, severe }) : "",
  ].filter(Boolean);
  sections.push({ heading: rt("risks"), text: risks.length ? risks.map((risk) => `- ${risk}`).join("\n") : rt("riskNone") });

  sections.push({
    heading: rt("signOff"),
    table: {
      columns: [rt("role"), rt("name"), rt("date"), rt("signature")],
      rows: [
        [rt("preparedBy"), input.author, day, ""],
        [rt("reviewedBy"), "", "", ""],
        [rt("approvedBy"), "", "", ""],
      ],
    },
  });

  return {
    title: scope.kind === "suite" ? rt("titleSuite", { suite: scope.suite }) : rt("titleItem", { id: scope.id }),
    subtitle:
      scope.kind === "suite"
        ? rt("subtitleSuite", { plan: scope.plan, suite: scope.suite })
        : rt("subtitleItem", { type: scope.type, id: scope.id, title: scope.title }),
    template: "testReport",
    project: input.project,
    author: input.author,
    date: day,
    sections,
    status: assessment.status,
    decision: assessment.decision,
  };
}
