// Test execution: outcome groups, working days, the daily remaining series, pace, forecast and signals, the per-story
// rollup, and the get_test_execution tool against a stubbed Azure DevOps (with and without access to Test Plans).
import { executeTool } from "../../src/assistant/agent";
import {
  actualPerDay,
  addDays,
  countPoints,
  dailyRemaining,
  DEFAULT_CALENDAR,
  ExecPoint,
  ExecResult,
  forecast,
  idealLine,
  outcomeGroup,
  projectionDays,
  requirementRows,
  signals,
  workingDayAfter,
  workingDaysAfter,
} from "../../src/features/testExecution/execution";
import { buildReport, reportBrief } from "../../src/features/testExecution/report";
import { localToday } from "../../src/lib/dates";

(globalThis as any).window = globalThis;
const storage = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => storage.get(k) ?? null,
  setItem: (k: string, v: string) => storage.set(k, v),
  removeItem: (k: string) => storage.delete(k),
};

let failures = 0;
function check(name: string, condition: unknown, detail?: unknown) {
  if (condition) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail));
  }
}

const point = (id: number, testCaseId: number, outcome: ExecPoint["outcome"], addedOn = "2026-11-01"): ExecPoint => ({
  id,
  planId: 1,
  planName: "Release 3",
  testCaseId,
  outcome,
  addedOn,
});
const result = (pointId: number, date: string, outcome: ExecResult["outcome"], runId = 1): ExecResult => ({
  pointId,
  runId,
  outcome,
  date,
  completed: `${date}T10:00:00Z`,
});

(async () => {
  // Outcomes
  check("outcome: passed", outcomeGroup("Passed") === "passed");
  check("outcome: aborted and timeout count as failed", outcomeGroup("aborted") === "failed" && outcomeGroup("Timeout") === "failed");
  check("outcome: paused is in progress", outcomeGroup("paused") === "inProgress" && outcomeGroup("InProgress") === "inProgress");
  check(
    "outcome: unspecified, none and empty are not run",
    ["unspecified", "None", "", undefined, "notExecuted"].every((value) => outcomeGroup(value) === "notRun"),
  );
  check("outcome: not applicable", outcomeGroup("notApplicable") === "notApplicable");

  // Working days (2026-11-27 is a Friday, 2026-11-30 a Monday)
  check("days: Friday to Monday is one working day", workingDaysAfter("2026-11-27", "2026-11-30", DEFAULT_CALENDAR) === 1);
  check("days: none when the target isn't later", workingDaysAfter("2026-11-30", "2026-11-30", DEFAULT_CALENDAR) === 0);
  check("days: two working days after Monday is Wednesday", workingDayAfter("2026-11-30", 2, DEFAULT_CALENDAR) === "2026-12-02");
  check(
    "days: holidays are skipped",
    workingDaysAfter("2026-11-30", "2026-12-04", { weekdays: [1, 2, 3, 4, 5], holidays: ["2026-12-01"] }) === 3,
  );
  check("days: addDays crosses months", addDays("2026-11-30", 1) === "2026-12-01");

  // A week of history: test case 16 is added on Thursday.
  const today = "2026-11-30";
  const start = "2026-11-23";
  const points = [
    point(1, 11, "passed"),
    point(2, 12, "passed"),
    point(3, 13, "passed"),
    point(4, 14, "blocked"),
    point(5, 15, "notRun"),
    point(6, 16, "passed", "2026-11-26"),
  ];
  const results = [
    result(1, "2026-11-24", "passed"),
    result(2, "2026-11-24", "failed"),
    result(2, "2026-11-26", "passed", 2),
    result(3, "2026-11-25", "passed", 2),
    result(4, "2026-11-26", "blocked", 2),
    result(6, "2026-11-27", "passed", 3),
  ];
  const days = dailyRemaining(points, results, start, today, DEFAULT_CALENDAR);
  check(
    "series: remaining per working day, today from live outcomes",
    JSON.stringify(days.map((day) => [day.date.slice(8), day.scope, day.remaining])) ===
      JSON.stringify([
        ["23", 5, 5],
        ["24", 5, 3],
        ["25", 5, 2],
        ["26", 6, 3],
        ["27", 6, 2],
        ["30", 6, 2],
      ]),
    days,
  );
  const pace = actualPerDay(points, results, start, today, DEFAULT_CALENDAR);
  check("pace: first executions per finished working day, added scope doesn't pull it down", pace?.average === 1 && pace.days === 4, pace);
  check(
    "pace: undefined with less than two finished working days",
    actualPerDay(points, results, "2026-11-27", today, DEFAULT_CALENDAR) === undefined,
  );

  const onTrack = forecast(2, 1, today, "2026-12-04", DEFAULT_CALENDAR);
  check(
    "forecast: on track",
    onTrack.status === "onTrack" &&
      onTrack.neededPerDay === 0.5 &&
      onTrack.daysLeft === 4 &&
      onTrack.projected === "2026-12-02" &&
      onTrack.shortfall === -0.5,
    onTrack,
  );
  const late = forecast(2, 1, today, "2026-12-01", DEFAULT_CALENDAR);
  check(
    "forecast: at risk when the pace finishes after the target",
    late.status === "atRisk" && late.neededPerDay === 2 && late.shortfall === 1,
    late,
  );
  check("forecast: no pace yet", forecast(5, undefined, today, "2026-12-04", DEFAULT_CALENDAR).status === "noPace");
  check("forecast: done", forecast(0, 2, today, "2026-12-04", DEFAULT_CALENDAR).status === "done");
  check("forecast: overdue target needs everything today", forecast(3, 1, today, "2026-11-27", DEFAULT_CALENDAR).neededPerDay === 3);

  const ideal = idealLine(
    days.map((day) => day.date),
    5,
    "2026-12-04",
    DEFAULT_CALENDAR,
  );
  check("ideal: starts at the baseline and falls by working day", ideal[0] === 5 && ideal[5] === 2.2, ideal);
  const projection = projectionDays(today, 2, 1, "2026-12-04", DEFAULT_CALENDAR);
  check(
    "projection: runs out on the projected day",
    projection.length === 2 && projection[1].date === "2026-12-02" && projection[1].remaining === 0,
    projection,
  );

  const signal = signals(points, results);
  check(
    "signals: blocked now and passed after an earlier failure",
    signal.blockedNow === 1 && signal.recovered === 1 && signal.failedNow === 0,
    signal,
  );

  const rows = requirementRows(
    [
      { id: 101, title: "Guest checkout", type: "User Story", testCaseIds: [11, 12, 13] },
      { id: 102, title: "Saved cards", type: "User Story", testCaseIds: [14, 15, 16] },
      { id: 103, title: "Gift cards", type: "User Story", testCaseIds: [] },
    ],
    points,
    results,
  );
  check("rows: worst first, untested last", rows.map((row) => row.id).join() === "102,101,103", rows);
  check(
    "rows: counts and last run per story",
    rows[1].counts.passed === 3 && rows[1].lastRun === "2026-11-26" && rows[0].counts.blocked === 1,
    rows,
  );
  check("counts: total", countPoints(points).total === 6);

  // The report
  const report = buildReport({
    title: "Faster checkout",
    rootId: 100,
    rootType: "Feature",
    requirements: [
      { id: 101, title: "Guest checkout", type: "User Story", testCaseIds: [11, 12, 13] },
      { id: 102, title: "Saved cards", type: "User Story", testCaseIds: [14, 15, 16] },
      { id: 103, title: "Gift cards", type: "User Story", testCaseIds: [] },
    ],
    testCases: [11, 12, 13, 14, 15, 16].map((id) => ({ id, title: `Case ${id}` })),
    points,
    results,
    access: { points: "ok", results: "ok" },
    start,
    target: "2026-12-01",
    today,
    capped: false,
  });
  check(
    "report: a Feature rolls up per story",
    report.kind === "rollup" && report.rows.length === 2 && report.untested[0]?.id === 103,
    report.rows,
  );
  check(
    "report: tracker with forecast",
    report.tracker?.forecast.status === "atRisk" && report.tracker.signals.recovered === 1,
    report.tracker?.forecast,
  );
  check(
    "report: the chart runs on to the target with the ideal line reaching 0",
    report.tracker?.future[report.tracker.future.length - 1] === "2026-12-02" &&
      report.tracker.ideal[report.tracker.ideal.length - 1] === null,
    report.tracker?.future,
  );
  check(
    "report: brief",
    /5 of 6 test points executed/.test(reportBrief(report)) && /1 blocked/.test(reportBrief(report)),
    reportBrief(report),
  );

  // The tool against a stubbed Azure DevOps
  const now = localToday();
  const recent = addDays(now, -1);
  let denyPoints = false;
  // A Feature (100) with nothing linked itself, and stories below it whose test cases are tied in each way teams use.
  let feature = false;
  let featurePointIds: number[] = [];
  const link = (rel: string, id: number) => ({ rel, url: `https://dev.azure.com/contoso/_apis/wit/workItems/${id}` });
  const story = (id: number, title: string, parent: number, relations: { rel: string; url: string }[], type = "User Story") => ({
    id,
    fields: { "System.Title": title, "System.WorkItemType": type, "System.Parent": parent },
    relations: [link("System.LinkTypes.Hierarchy-Reverse", parent), ...relations],
  });
  const tree: Record<number, unknown> = {
    100: { id: 100, fields: { "System.Title": "Faster checkout", "System.WorkItemType": "Feature" }, relations: [] },
    101: story(101, "Guest checkout", 100, [
      link("Microsoft.VSTS.Common.TestedBy-Forward", 11),
      link("Microsoft.VSTS.Common.TestedBy-Forward", 12),
    ]),
    102: story(102, "Saved cards", 100, [link("System.LinkTypes.Hierarchy-Forward", 13)]),
    103: story(103, "Coupons", 100, [link("System.LinkTypes.Related", 14), link("System.LinkTypes.Related", 15)]),
    104: story(104, "Receipt email", 100, []),
    105: story(105, "Wrong total on coupons", 103, [link("Microsoft.VSTS.Common.TestedBy-Reverse", 16)], "Bug"),
    106: story(106, "Write the coupon API", 103, [link("Microsoft.VSTS.Common.TestedBy-Forward", 17)], "Task"),
    13: story(13, "Pay with a saved card", 102, [], "Test Case"),
  };
  (globalThis as any).fetch = async (url: string, init: RequestInit = {}) => {
    const json = (body: unknown, code = 200) => new Response(JSON.stringify(body), { status: code });
    if (url.includes("/_apis/wit/wiql"))
      return json({
        workItemRelations: feature ? [100, 101, 102, 103, 104, 13, 105, 106].map((id) => ({ target: { id } })) : [{ target: { id: 101 } }],
      });
    if (url.includes("backlogconfiguration"))
      return feature
        ? json({
            portfolioBacklogs: [{ name: "Features", rank: 3, workItemTypes: [{ name: "Feature" }] }],
            requirementBacklog: { name: "Stories", rank: 2, workItemTypes: [{ name: "User Story" }] },
            taskBacklog: { name: "Tasks", rank: 1, workItemTypes: [{ name: "Task" }] },
            bugsBehavior: "asRequirements",
          })
        : json({ message: "nope" }, 404);
    if (url.includes("classificationnodes/Iterations"))
      return json({
        path: "\\Shop\\Iteration",
        children: [
          {
            path: "\\Shop\\Iteration\\Sprint 3",
            attributes: { startDate: `${addDays(now, -10)}T00:00:00Z`, finishDate: `${addDays(now, 10)}T00:00:00Z` },
          },
        ],
      });
    if (url.includes("/_apis/test/points")) {
      if (denyPoints) return json({ message: "TF: you need Basic access" }, 403);
      const body = JSON.parse(String(init.body));
      if (feature) {
        featurePointIds = body.pointsFilter.testcaseIds;
        return json({ points: [] });
      }
      check("tool: points are asked for by test case", JSON.stringify(body.pointsFilter.testcaseIds) === "[11,12]", body);
      return json({
        points: [
          {
            id: 1,
            outcome: "Passed",
            testCase: { id: "11" },
            testPlan: { id: "5", name: "Release 3" },
            suite: { id: "7", name: "Guest checkout" },
            configuration: { name: "Chrome" },
          },
          {
            id: 2,
            outcome: "Failed",
            testCase: { id: "12" },
            testPlan: { id: "5", name: "Release 3" },
            suite: { id: "7", name: "Guest checkout" },
          },
        ],
      });
    }
    if (url.includes("/_apis/test/runs?")) return json({ value: [{ id: 9, completedDate: `${recent}T09:00:00Z` }] });
    if (url.includes("/_apis/test/Runs/9/results"))
      return json({
        value: [
          { id: 1, outcome: "Passed", completedDate: `${recent}T09:00:00Z`, testPoint: { id: "1" }, runBy: { displayName: "Ayşe" } },
          { id: 2, outcome: "Failed", completedDate: `${recent}T09:05:00Z`, testPoint: { id: "2" }, associatedBugs: [{ id: "300" }] },
          { id: 3, outcome: "Passed", completedDate: `${recent}T09:05:00Z`, testPoint: { id: "99" } },
        ],
      });
    if (url.includes("/_apis/wit/workitems")) {
      const params = new URL(url).searchParams;
      const ids = params.get("ids") || "";
      if (feature && params.get("$expand") === "relations") return json({ value: ids.split(",").map((id) => tree[Number(id)] || null) });
      if (feature && params.get("fields") === "System.Id,System.WorkItemType")
        return json({
          value: ids
            .split(",")
            .map((id) => ({ id: Number(id), fields: { "System.WorkItemType": id === "15" ? "User Story" : "Test Case" } })),
        });
      if (ids === "101")
        return json({
          value: [
            {
              id: 101,
              fields: { "System.Title": "Guest checkout", "System.WorkItemType": "User Story", "System.IterationPath": "Shop\\Sprint 3" },
              relations: [
                { rel: "Microsoft.VSTS.Common.TestedBy-Forward", url: "https://dev.azure.com/contoso/_apis/wit/workItems/11" },
                { rel: "Microsoft.VSTS.Common.TestedBy-Forward", url: "https://dev.azure.com/contoso/_apis/wit/workItems/12" },
                { rel: "System.LinkTypes.Hierarchy-Reverse", url: "https://dev.azure.com/contoso/_apis/wit/workItems/100" },
              ],
            },
          ],
        });
      return json({
        value: ids.split(",").map((id) => ({
          id: Number(id),
          fields: { "System.Title": `Case ${id}`, "System.State": "Ready", "System.CreatedDate": "2026-10-01T00:00:00Z" },
        })),
      });
    }
    return json({ message: `unexpected ${url}` }, 404);
  };
  const ctx: any = {
    project: { id: "p1", name: "Shop", collectionUri: "https://dev.azure.com/contoso/" },
    instructions: { general: "", perType: {} },
    userName: "Ayşe",
    userId: "u1",
    uiLanguage: "en",
    contentLanguage: "",
    fields: {},
  };
  const tool = JSON.parse(await executeTool(ctx, "get_test_execution", { workItemId: 101 }));
  if (tool.error) console.log("tool error:", tool.error);
  check(
    "tool: a story shows its own test cases",
    tool.kind === "item" && tool.cases.length === 2 && tool.counts.failed === 1 && tool.counts.passed === 1,
    tool,
  );
  check(
    "tool: result history per point, with runs, people and bugs; other points left out",
    tool.cases[0].id === 12 && tool.cases[0].points[0].results[0].bugs?.[0] === 300 && tool.cases[1].points[0].results[0].runBy === "Ayşe",
    tool.cases,
  );
  check("tool: target from the iteration", tool.tracker?.target === addDays(now, 10), tool.tracker);
  check("tool: brief", /2 of 2 test points executed, 1 passed, 1 failed/.test(tool.summary), tool.summary);
  check("tool: the one-click line is the localized headline", /^2 of 2 test points run · 1 failing/.test(tool.brief), tool.brief);
  const byId = JSON.parse(await executeTool(ctx, "get_test_execution", { id: 101 }));
  check("tool: the one-click panel's id works like workItemId", byId.kind === "item" && byId.cases.length === 2, byId.error);
  check("tool: rejects half a suite", typeof JSON.parse(await executeTool(ctx, "get_test_execution", { planId: 5 })).error === "string");

  denyPoints = true;
  const stakeholder = JSON.parse(await executeTool(ctx, "get_test_execution", { workItemId: 101 }));
  check(
    "tool: without Test Plans access the linked test cases still show",
    stakeholder.access?.points === "denied" && stakeholder.testCases === 2 && stakeholder.cases.length === 2 && !stakeholder.tracker,
    stakeholder,
  );
  check("tool: brief says why results are missing", /Basic access/.test(stakeholder.summary), stakeholder.summary);

  // A Feature with no test cases of its own rolls up every test case below it, however it was linked.
  denyPoints = false;
  feature = true;
  const rollupCtx = { ...ctx, project: { ...ctx.project, id: "p2" } };
  const up = JSON.parse(await executeTool(rollupCtx, "get_test_execution", { workItemId: 100 }));
  if (up.error) console.log("tool error:", up.error);
  check(
    "rollup: a Feature collects test cases from its stories, bugs and tasks (Tested By, child, Related, Tests)",
    up.kind === "rollup" && up.testCases === 6 && JSON.stringify([...featurePointIds].sort((a, b) => a - b)) === "[11,12,13,14,16,17]",
    { testCases: up.testCases, featurePointIds },
  );
  check("rollup: a Related link to something that isn't a test case doesn't count", !featurePointIds.includes(15), featurePointIds);
  check(
    "rollup: shows which items are tested and which aren't",
    JSON.stringify(up.rows.map((row: { id: number }) => row.id).sort()) === "[101,102,103,105,106]" &&
      JSON.stringify(up.untested.map((item: { id: number }) => item.id)) === "[104]",
    { rows: up.rows, untested: up.untested },
  );
  check("rollup: the headline doesn't say nothing is linked", !/No test cases/.test(up.brief || ""), up.brief);

  console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
  process.exit(failures ? 1 : 0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
