// Test summary report: the exit criteria and status, the document's sections, its words in every language, and the
// tool end to end against a stand-in Azure DevOps (points, run history, linked bugs and their states).
import { executeTool } from "../../src/assistant/agent";
import { CARD_TOOLS } from "../../src/chat/cardTools";
import { LANGUAGES, setLanguage } from "../../src/i18n";
import { docCards } from "../../src/features/documents/cardsDocs";
import { STUDIO_ACTIONS } from "../../src/features/studio/actions";
import { emptyCounts } from "../../src/features/testExecution/execution";
import { assess, buildTestReport, isSevere, percent, ReportInput } from "../../src/features/testReport/summary";
import { REPORT_TEXT, rt } from "../../src/features/testReport/text";
import en from "../../src/features/testReport/text.en";
import { caseRows } from "../../src/features/testReport/toolsTestReport";
import { addDays } from "../../src/features/testExecution/execution";
import { localToday } from "../../src/lib/dates";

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

const counts = (values: Partial<ReturnType<typeof emptyCounts>>) => {
  const result = { ...emptyCounts(), ...values };
  result.total = result.passed + result.failed + result.blocked + result.inProgress + result.notRun + result.notApplicable;
  return result;
};

// ---- Exit criteria and status ----
check(
  "severe: by number and by name",
  isSevere("1 - Critical") && isSevere("2 - High") && isSevere("High") && !isSevere("3 - Medium") && !isSevere(undefined),
);
check("percent: never rounds up past a threshold", percent(0.9499) === "94.9%" && percent(1) === "100%" && percent(0) === "0%", [
  percent(0.9499),
]);
const green = assess(counts({ passed: 99, failed: 1 }), []);
check("green: all criteria met means Go", green.status === "green" && green.decision === "go" && green.criteria.every((c) => c.met), green);
const amber = assess(counts({ passed: 85, failed: 5, notRun: 10 }), [
  { id: 1, title: "x", state: "Active", severity: "3 - Medium", open: true },
]);
check("amber: enough ran and passed, not every criterion", amber.status === "amber" && amber.decision === "goConditions", amber);
const severe = assess(counts({ passed: 100 }), [{ id: 1, title: "x", state: "Active", severity: "1 - Critical", open: true }]);
check(
  "red: an open critical bug stops a release",
  severe.status === "red" && severe.decision === "noGo" && severe.severeOpen === 1,
  severe,
);
const closed = assess(counts({ passed: 100 }), [{ id: 1, title: "x", state: "Closed", severity: "1 - Critical", open: false }]);
check("closed severe bugs don't count", closed.status === "green", closed);
check("red: nothing to test", assess(counts({}), []).status === "red");
check("pass rate leaves not applicable out", assess(counts({ passed: 19, failed: 1, notApplicable: 80 }), []).passRate === 0.95);

// ---- The document ----
const input: ReportInput = {
  project: "Shop",
  author: "Ayşe",
  generated: "2026-11-30T09:15:00.000Z",
  today: "2026-11-30",
  language: "en",
  scope: { kind: "item", id: 100, type: "Feature", title: "Checkout" },
  counts: counts({ passed: 3, failed: 1, notRun: 1 }),
  rows: [
    { id: 101, title: "Guest checkout", type: "User Story", testCases: 2, counts: counts({ passed: 2, failed: 1 }), lastRun: "2026-11-29" },
    { id: 102, title: "Vouchers", type: "User Story", testCases: 1, counts: counts({ passed: 1, notRun: 1 }) },
  ],
  untested: [{ id: 103, title: "Gift cards", type: "User Story" }],
  cases: [
    {
      id: 11,
      title: "Pay as a guest",
      configuration: "Safari",
      plan: "Release 3",
      suite: "Checkout",
      outcome: "failed",
      lastRun: "2026-11-29",
      runBy: "Ayşe",
    },
    { id: 12, title: "Use a voucher", outcome: "notRun" },
  ],
  bugs: [
    { id: 300, title: "Card declined", state: "Active", severity: "2 - High", priority: "1", open: true },
    { id: 301, title: "Typo", state: "Closed", severity: "4 - Low", open: false },
  ],
  access: { points: "ok", results: "ok" },
};
const doc = buildTestReport(input);
const headings = doc.sections.map((section) => section.heading);
check(
  "doc: sections in audit order",
  headings.join("|") ===
    "Document control|Summary|Exit criteria|Results by story|Stories without test cases|Test case results|Defects|Residual risks|Sign-off",
  headings,
);
check(
  "doc: title, subtitle, template",
  doc.title === "Test summary report #100" && doc.subtitle === "Feature #100 · Checkout" && doc.template === "testReport",
  doc,
);
check(
  "doc: red with No-Go because a high bug is open",
  doc.status === "red" && /\*\*Status: Red\.\*\* Recommendation: \*\*No-Go\*\*/.test(doc.sections[1].text || ""),
  doc.sections[1].text,
);
check(
  "doc: control names project, author, scope",
  /Ayşe/.test(doc.sections[0].text || "") &&
    /\*\*Shop\*\*/.test(doc.sections[0].text || "") &&
    /with 3 stories below it/.test(doc.sections[0].text || ""),
  doc.sections[0].text,
);
check("doc: key figures", doc.sections[1].kpis?.map((kpi) => kpi.value).join() === "5,80%,75%,1,0,1,1", doc.sections[1].kpis);
check(
  "doc: criteria table",
  doc.sections[2].table?.rows.map((row) => row[3]).join() === "Not met,Not met,Not met",
  doc.sections[2].table?.rows,
);
check(
  "doc: story rows",
  doc.sections[3].table?.rows[0].join("|") === "#101 Guest checkout|2|2|1|0|0|2026-11-29",
  doc.sections[3].table?.rows,
);
check(
  "doc: test case rows",
  doc.sections[5].table?.rows[0].join("|") === "#11 Pay as a guest|Safari|Release 3 / Checkout|Failed|2026-11-29|Ayşe",
  doc.sections[5].table?.rows,
);
check("doc: open severe bugs first", doc.sections[6].table?.rows[0][0] === 300 && doc.sections[6].table?.rows[1][0] === 301);
check(
  "doc: risks",
  /- 1 stories have no test cases\.\n- 1 test points have not been run\.\n- 1 test points are failing\.\n- 1 bugs are still open, 1 of them critical or high\./.test(
    doc.sections[7].text || "",
  ),
  doc.sections[7].text,
);
check(
  "doc: sign-off with the author and blanks",
  doc.sections[8].table?.rows[0].join("|") === "Prepared by|Ayşe|2026-11-30|" && doc.sections[8].table?.rows[2][1] === "",
);
const noBugs = buildTestReport({ ...input, bugs: [], untested: [], counts: counts({ passed: 5 }) });
check(
  "doc: no bugs is said, not a blank table",
  noBugs.sections.find((section) => section.heading === "Defects")?.text === "No bugs are linked to these tests.",
);
check(
  "doc: green report has no risks",
  noBugs.status === "green" && noBugs.sections.find((s) => s.heading === "Residual risks")?.text === "The test data shows no open risks.",
);
const denied = buildTestReport({ ...input, access: { points: "denied", results: "skipped" } });
check("doc: says when outcomes couldn't be read", /doesn't include Test Plans/.test(denied.sections[0].text || ""));
const suite = buildTestReport({
  ...input,
  scope: { kind: "suite", planId: 5, suiteId: 7, plan: "Release 3", suite: "Checkout" },
  rows: [],
});
check(
  "doc: a suite report",
  suite.title === "Test summary report: Checkout" && /suite Checkout and its child suites/.test(suite.sections[0].text || ""),
  suite.title,
);
const many = buildTestReport({
  ...input,
  cases: Array.from({ length: 130 }, (_, index) => ({ id: index + 1, title: `Case ${index}`, outcome: "passed" as const })),
});
check("doc: long tables are cut with the total kept", many.sections[5].table?.rows.length === 100 && many.sections[5].table?.total === 130);

// ---- Words in every language ----
const keys = Object.keys(en) as (keyof typeof en)[];
const placeholders = (text: string) => (text.match(/\{\w+\}/g) || []).sort().join();
const gaps = LANGUAGES.flatMap(({ code }) =>
  keys
    .filter((key) => !REPORT_TEXT[code]?.[key] || placeholders(REPORT_TEXT[code][key] || "") !== placeholders(en[key]))
    .map((key) => `${code}:${key}`),
);
check("text: every language has every key with the same placeholders", gaps.length === 0, gaps);
check(
  "text: follows the StrideAI language",
  rt("summary", undefined, "de") === "Zusammenfassung" && rt("summary", undefined, "xx") === "Summary",
);

// ---- Case rows from the loader ----
const rows = caseRows({
  testCases: [
    { id: 11, title: "Pay" },
    { id: 12, title: "Voucher" },
  ],
  points: [
    { id: 1, planId: 5, testCaseId: 11, outcome: "passed" },
    { id: 2, planId: 5, testCaseId: 12, outcome: "failed", configuration: "Safari" },
  ],
  results: [
    { pointId: 2, runId: 9, outcome: "passed", date: "2026-11-27", completed: "2026-11-27T10:00:00Z", runBy: "Ali" },
    { pointId: 2, runId: 10, outcome: "failed", date: "2026-11-28", completed: "2026-11-28T10:00:00Z", runBy: "Ayşe" },
  ],
});
check(
  "rows: failures first with their latest run",
  rows[0].id === 12 && rows[0].runBy === "Ayşe" && rows[0].lastRun === "2026-11-28" && !rows[1].lastRun,
  rows,
);

// ---- Wiring ----
check("wiring: the document card shows the report", CARD_TOOLS.has("create_test_report") && docCards.tools.includes("create_test_report"));
const action = STUDIO_ACTIONS.find((entry) => entry.id === "testReport");
check("wiring: studio tile", action?.pipeline === "create_test_report" && action.skill === "tests", action);

// ---- The tool against a stand-in Azure DevOps ----
const now = localToday();
const recent = addDays(now, -1);
const queries: string[] = [];
(globalThis as any).fetch = async (url: string, init: RequestInit = {}) => {
  const json = (body: unknown, code = 200) => new Response(JSON.stringify(body), { status: code });
  if (url.includes("workitemtypecategories/Microsoft.BugCategory")) return json({ defaultWorkItemType: { name: "Bug" } });
  if (url.includes("/_apis/wit/wiql")) {
    const query = JSON.parse(String(init.body)).query as string;
    queries.push(query);
    if (query.includes("WorkItemLinks") && query.includes("'Bug'"))
      return json({
        workItemRelations: [
          { source: null, target: { id: 100 } },
          { source: { id: 101 }, target: { id: 301 } },
        ],
      });
    return json({ workItemRelations: [{ target: { id: 101 } }] });
  }
  if (url.includes("backlogconfiguration")) return json({ message: "nope" }, 404);
  if (url.includes("classificationnodes/Iterations")) return json({ path: "\\Shop\\Iteration", children: [] });
  if (url.includes("/_apis/wit/workitemtypes"))
    return json({
      value: [
        {
          name: "Bug",
          states: [
            { name: "Active", category: "InProgress" },
            { name: "Closed", category: "Completed" },
          ],
        },
      ],
    });
  if (url.includes("/_apis/test/points"))
    return json({
      points: [
        {
          id: 1,
          outcome: "Passed",
          testCase: { id: "11" },
          testPlan: { id: "5", name: "Release 3" },
          suite: { id: "7", name: "Checkout" },
        },
        {
          id: 2,
          outcome: "Failed",
          testCase: { id: "12" },
          testPlan: { id: "5", name: "Release 3" },
          suite: { id: "7", name: "Checkout" },
        },
      ],
    });
  if (url.includes("/_apis/test/runs?")) return json({ value: [{ id: 9, completedDate: `${recent}T09:00:00Z` }] });
  if (url.includes("/_apis/test/Runs/9/results"))
    return json({
      value: [
        { id: 1, outcome: "Passed", completedDate: `${recent}T09:00:00Z`, testPoint: { id: "1" }, runBy: { displayName: "Ayşe" } },
        { id: 2, outcome: "Failed", completedDate: `${recent}T09:05:00Z`, testPoint: { id: "2" }, associatedBugs: [{ id: "300" }] },
      ],
    });
  if (url.includes("/_apis/wit/workitems")) {
    const ids = new URL(url).searchParams.get("ids") || "";
    if (ids === "101")
      return json({
        value: [
          {
            id: 101,
            fields: { "System.Title": "Guest checkout", "System.WorkItemType": "User Story" },
            relations: [
              { rel: "Microsoft.VSTS.Common.TestedBy-Forward", url: "https://dev.azure.com/contoso/_apis/wit/workItems/11" },
              { rel: "Microsoft.VSTS.Common.TestedBy-Forward", url: "https://dev.azure.com/contoso/_apis/wit/workItems/12" },
            ],
          },
        ],
      });
    if (ids.includes("300"))
      return json({
        value: [
          {
            id: 300,
            fields: {
              "System.Title": "Card declined",
              "System.State": "Active",
              "System.WorkItemType": "Bug",
              "Microsoft.VSTS.Common.Severity": "2 - High",
            },
          },
          {
            id: 301,
            fields: { "System.Title": "Typo", "System.State": "Closed", "System.WorkItemType": "Bug", "Microsoft.VSTS.Common.Priority": 3 },
          },
        ],
      });
    return json({
      value: ids.split(",").map((id) => ({ id: Number(id), fields: { "System.Title": `Case ${id}`, "System.State": "Ready" } })),
    });
  }
  return json({ message: `unexpected ${url}` }, 404);
};

(async () => {
  const ctx: any = {
    project: { id: "p1", name: "Shop", collectionUri: "https://dev.azure.com/contoso/" },
    instructions: { general: "", perType: {} },
    userName: "Ayşe",
    userId: "u1",
    uiLanguage: "en",
    contentLanguage: "",
    fields: {},
  };
  const report = JSON.parse(await executeTool(ctx, "create_test_report", { id: 101 }));
  if (report.error) console.log("tool error:", report.error);
  check(
    "tool: a document card for the item",
    report.template === "testReport" && report.title === "Test summary report #101" && report.attachTo?.id === 101,
    report.title,
  );
  check(
    "tool: bugs from results and links, with open state",
    report.sections?.find((s: any) => s.heading === "Defects")?.table?.rows.length === 2,
    report.sections,
  );
  check("tool: a high bug on a failing run means No-Go", report.status === "red" && report.decision === "noGo", report.status);
  check(
    "tool: the link query looks for bugs under the item, its stories and test cases",
    queries.some((query) => /WorkItemLinks/.test(query) && /IN \(101, 11, 12\)/.test(query) && /Hierarchy-Forward' OR/.test(query)),
    queries,
  );
  check("tool: needs an item or a suite", typeof JSON.parse(await executeTool(ctx, "create_test_report", {})).error === "string");

  console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
  process.exit(failures ? 1 : 0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
