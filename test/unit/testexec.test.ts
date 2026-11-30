// Test execution of a work item: outcome buckets, one count per test case and configuration, working days and the
// forecast, the loader against a stand-in Azure DevOps (rollup per child, missing permission, paging), the card and pins.
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AdoProject } from "../../src/platform/ado";
import { CasePoint, testPointsOfCases } from "../../src/platform/ado/testPlans";
import { AgentContext } from "../../src/assistant/toolkit";
import { TOOLS, WRITE_TOOLS } from "../../src/assistant/agent";
import { SKILLS } from "../../src/assistant/skills";
import { CARD_TOOLS, ResultCard } from "../../src/chat/resultCard";
import { cleanPin, PINNABLE_TOOLS } from "../../src/features/boards/boards";
import {
  addWorkingDays,
  forecast,
  latestExecutions,
  outcomeOf,
  passRate,
  previousWorkingDays,
  remainingOf,
  runHistory,
  totalsOf,
  workingDaysBetween,
} from "../../src/features/testExecution/testExecution";
import { TestExecutionReport } from "../../src/features/testExecution/loadTestExecution";
import { testExecutionTools } from "../../src/features/testExecution/toolsTestExecution";
import { TestExecutionView } from "../../src/features/testExecution/cardsTestExecution";
import { setLanguage } from "../../src/i18n";

(globalThis as any).document = { documentElement: { lang: "en" } };
(globalThis as any).window = globalThis;
const storage = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => storage.get(k) ?? null,
  setItem: (k: string, v: string) => storage.set(k, v),
  removeItem: (k: string) => storage.delete(k),
};
setLanguage("en");

let failures = 0;
function check(name: string, condition: unknown, detail?: unknown) {
  if (condition) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail).slice(0, 600));
  }
}

// ---- Outcomes ----
check(
  "outcomes: executed, waiting and not applicable buckets",
  outcomeOf({ outcome: "Passed" }) === "passed" &&
    outcomeOf({ outcome: "Timeout" }) === "failed" &&
    outcomeOf({ outcome: "Blocked" }) === "blocked" &&
    outcomeOf({ outcome: "Paused" }) === "inProgress" &&
    outcomeOf({ outcome: "NotApplicable" }) === "notApplicable" &&
    outcomeOf({ outcome: "Unspecified" }) === "notRun" &&
    outcomeOf({ outcome: "None", state: "InProgress" }) === "inProgress" &&
    outcomeOf({}) === "notRun",
);

const point = (id: number, testCase: number, outcome: string, date: string, extra: Partial<CasePoint> = {}): CasePoint => ({
  id,
  outcome,
  lastUpdatedDate: date,
  testCase: { id: String(testCase), name: `Case ${testCase}` },
  testPlan: { id: "1", name: "Sprint plan" },
  suite: { id: "2", name: "Checkout" },
  configuration: { id: "1", name: "Windows" },
  ...(outcome === "None" ? {} : { lastResultDetails: { dateCompleted: date, runBy: { displayName: "Ada" } }, lastTestRun: { id: "77" } }),
  ...extra,
});
const points = [
  point(1, 10, "Passed", "2026-11-20T10:00:00Z"),
  point(2, 10, "Failed", "2026-11-26T10:00:00Z", { testPlan: { id: "9", name: "Regression" } }),
  point(3, 10, "None", "2026-11-01T10:00:00Z", { configuration: { id: "2", name: "Mac" } }),
  point(4, 11, "Blocked", "2026-11-27T09:00:00Z"),
  point(5, 12, "NotApplicable", "2026-11-25T09:00:00Z"),
  point(6, 13, "None", "2026-11-02T09:00:00Z"),
];
const executions = latestExecutions(points);
check(
  "dedupe: one per test case and configuration, at the latest point across plans",
  executions.length === 5 &&
    executions.find((entry) => entry.testCaseId === 10 && entry.configuration === "Windows")?.outcome === "failed" &&
    executions.find((entry) => entry.testCaseId === 10 && entry.configuration === "Mac")?.outcome === "notRun",
  executions,
);
const totals = totalsOf(executions);
check(
  "totals: remaining counts not run, in progress and blocked; pass rate leaves out not applicable",
  totals.failed === 1 && totals.blocked === 1 && totals.notRun === 2 && remainingOf(totals) === 3 && passRate(totals) === 0,
  totals,
);
const history = runHistory(points);
check(
  "history: every plan's latest run, newest first, unrun points left out",
  history.map((entry) => entry.ranOn).join() === "2026-11-27,2026-11-26,2026-11-25,2026-11-20" &&
    history[1].plan === "Regression" &&
    history[0].runBy === "Ada" &&
    history[0].runId === 77,
  history,
);

// ---- Working days and forecast ----
check("days: Friday to next Friday is five working days", workingDaysBetween("2026-11-27", "2026-12-04") === 5);
check("days: one working day after Friday is Monday", addWorkingDays("2026-11-27", 1) === "2026-11-30");
check(
  "days: the five working days before a Monday",
  previousWorkingDays("2026-11-30", 5).join() === "2026-11-23,2026-11-24,2026-11-25,2026-11-26,2026-11-27",
);
const plan = forecast(executions, "2026-11-30", "2026-12-04");
check(
  "forecast: pace from tests finished in the last five working days (blocked left out), required per day to the target, projected finish",
  plan.pacePerDay === 0.4 &&
    plan.workingDaysLeft === 4 &&
    plan.requiredPerDay === 1 &&
    plan.shortfall === 0.6 &&
    plan.workingDaysNeeded === 8 &&
    plan.projectedFinish === "2026-12-10",
  plan,
);
check(
  "forecast: nothing ran recently means no finish date",
  forecast(latestExecutions([points[5]]), "2026-11-30").projectedFinish === undefined,
);

// ---- Tool wiring ----
check(
  "tool: read-only, with a card, pinnable, in the tests skill",
  TOOLS.some((tool) => tool.function.name === "get_test_execution") &&
    !WRITE_TOOLS.has("get_test_execution") &&
    CARD_TOOLS.has("get_test_execution") &&
    PINNABLE_TOOLS.includes("get_test_execution") &&
    !!cleanPin({ id: "p1", tool: "get_test_execution", args: { id: 1 }, title: "Tests" }) &&
    !!SKILLS.find((skill) => skill.id === "tests")?.tools.includes("get_test_execution"),
);

// ---- Loader against a stand-in ----
const project: AdoProject = { id: "p1", name: "Fabrikam", collectionUri: "https://dev.azure.com/contoso/" };
const ctx: AgentContext = {
  project,
  instructions: { general: "", perType: {} },
  userName: "Ada",
  userId: "u1",
  uiLanguage: "en",
  contentLanguage: "",
};
const toolCtx = { ...ctx, runTool: async () => "" };
const tested = (id: number) => ({
  rel: "Microsoft.VSTS.Common.TestedBy-Forward",
  url: `https://dev.azure.com/c/_apis/wit/workItems/${id}`,
});
const items: Record<number, { fields: Record<string, unknown>; relations: unknown[] }> = {
  1: {
    fields: {
      "System.Title": "Checkout",
      "System.WorkItemType": "Feature",
      "System.State": "Active",
      "Microsoft.VSTS.Scheduling.TargetDate": "2026-12-04T00:00:00Z",
    },
    relations: [],
  },
  2: { fields: { "System.Title": "Pay by card", "System.WorkItemType": "User Story", "System.State": "Active" }, relations: [tested(10)] },
  3: { fields: { "System.Title": "Gift cards", "System.WorkItemType": "User Story", "System.State": "New" }, relations: [] },
  4: { fields: { "System.Title": "Card form", "System.WorkItemType": "Task", "System.State": "Active" }, relations: [tested(11)] },
};
let pointsMode: "ok" | "denied" | "ignoresSkip" = "ok";
let pointCalls = 0;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
(globalThis as any).fetch = async (input: string) => {
  const url = new URL(input);
  const path = decodeURIComponent(url.pathname);
  if (path.endsWith("/_apis/wit/wiql"))
    return json({
      workItemRelations: [
        { target: { id: 1 } },
        { rel: "System.LinkTypes.Hierarchy-Forward", source: { id: 1 }, target: { id: 2 } },
        { rel: "System.LinkTypes.Hierarchy-Forward", source: { id: 2 }, target: { id: 4 } },
        { rel: "System.LinkTypes.Hierarchy-Forward", source: { id: 1 }, target: { id: 3 } },
      ],
    });
  const single = /\/_apis\/wit\/workitems\/(\d+)$/.exec(path);
  if (single) return json({ id: Number(single[1]), rev: 1, url: "", ...items[Number(single[1])] });
  if (path.endsWith("/_apis/wit/workitems")) {
    const wanted = (url.searchParams.get("ids") || "").split(",").map(Number);
    return json({ value: wanted.filter((id) => items[id]).map((id) => ({ id, rev: 1, url: "", ...items[id] })) });
  }
  if (path.endsWith("/_apis/test/points")) {
    pointCalls++;
    if (pointsMode === "denied") return json({ message: "TF400409: You do not have licensing rights" }, 403);
    const skip = pointsMode === "ignoresSkip" ? 0 : Number(url.searchParams.get("$skip") || 0);
    const all = [point(1, 10, "Failed", "2026-11-26T10:00:00Z"), point(2, 11, "None", "2026-11-01T10:00:00Z")];
    return json({ points: all.slice(skip, skip + 1) });
  }
  return json({ message: `unexpected ${path}` }, 404);
};

(async () => {
  const report = (await testExecutionTools.run(toolCtx, "get_test_execution", { id: 1 })) as TestExecutionReport;
  check(
    "loader: tests linked below the root count, each child rolls up its own and its tasks' tests",
    report.testCases === 2 &&
      report.total === 2 &&
      report.totals.failed === 1 &&
      report.remaining === 1 &&
      report.children.length === 1 &&
      report.children[0].id === 2 &&
      report.children[0].testCases === 2 &&
      report.children[0].totals.notRun === 1,
    report,
  );
  check(
    "loader: children without tests, target date, run link",
    report.untested.map((item) => item.id).join() === "3" &&
      report.forecast?.targetDate === "2026-12-04" &&
      report.recent[0]?.runUrl === "https://dev.azure.com/contoso/Fabrikam/_TestManagement/Runs?runId=77&_a=runCharts",
    report,
  );

  pointsMode = "ignoresSkip";
  pointCalls = 0;
  const once = await testPointsOfCases(project, [10, 11]);
  check("paging: a server that ignores $skip can't repeat points or loop", once.length === 1 && pointCalls === 2, { once, pointCalls });

  pointsMode = "denied";
  const denied = (await testExecutionTools.run(toolCtx, "get_test_execution", { id: 1 })) as TestExecutionReport & { note?: string };
  check(
    "permission: without test plan access the links and children still show",
    denied.pointsError === "denied" && denied.testCases === 2 && denied.children.length === 1 && !!denied.note && denied.total === 0,
    denied,
  );

  const html = renderToStaticMarkup(
    React.createElement(ResultCard, { name: "get_test_execution", content: JSON.stringify(report), collapsed: false }),
  );
  check(
    "card: numbers, forecast, children and recent runs",
    html.includes("Test execution") && html.includes("Pass rate") && html.includes("Pay by card") && html.includes("Recent runs"),
    html.slice(0, 400),
  );
  const compact = renderToStaticMarkup(React.createElement(TestExecutionView, { report, compact: true }));
  check("box: the compact view leaves out the run list", compact.includes("Remaining") && !compact.includes("Recent runs"));
  const deniedHtml = renderToStaticMarkup(React.createElement(TestExecutionView, { report: denied }));
  check("box: missing access says so", deniedHtml.includes("view test plans") && !deniedHtml.includes("Pass rate"));

  if (failures) {
    console.log(`\n${failures} failed`);
    process.exit(1);
  }
  console.log("\nall passed");
  process.stdout.write("", () => process.exit(0));
})();
