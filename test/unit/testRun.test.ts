// Run tests: which points the card offers, what the marks turn into (results and bugs), the checks on saved results,
// and both tools end to end against a stand-in Azure DevOps: the runner's data, and one manual run per test plan.
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { executeTool, WRITE_TOOLS } from "../../src/assistant/agent";
import { CARD_TOOLS } from "../../src/chat/cardTools";
import { CardActionsContext } from "../../src/chat/cards";
import { setLanguage } from "../../src/i18n";
import { STUDIO_ACTIONS } from "../../src/features/studio/actions";
import { bugDrafts, isOpen, Mark, resultArgs, RunnerCase, RunnerData, runnerBrief, visibleCases } from "../../src/features/testRun/runner";
import { testRunCards } from "../../src/features/testRun/cardsTestRun";
import { RunnerCard } from "../../src/features/testRun/runView";
import { readResults } from "../../src/features/testRun/toolsTestRun";

(globalThis as any).document = { documentElement: { lang: "en" } };
(globalThis as any).window = globalThis;
(globalThis as any).DOMParser = class {
  parseFromString(value: string, type: string) {
    if (type === "text/xml") {
      const steps = [...value.matchAll(/<step[^>]*>([\s\S]*?)<\/step>/g)].map((match) => ({
        getElementsByTagName: () =>
          [...match[1].matchAll(/<parameterizedString[^>]*>([\s\S]*?)<\/parameterizedString>/g)].map((part) => ({ textContent: part[1] })),
      }));
      return { getElementsByTagName: () => steps };
    }
    return { body: { textContent: value.replace(/<[^>]+>/g, " ") } };
  }
};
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

// ---- The pure parts ----
const cases: RunnerCase[] = [
  {
    id: 11,
    title: "Pay as a guest",
    storyId: 101,
    story: "Guest checkout",
    steps: [
      { action: "Open the basket", expected: "Items show" },
      { action: "Pay with a card", expected: "Order is placed" },
    ],
    points: [
      { id: 1, planId: 5, configuration: "Chrome", outcome: "passed" },
      { id: 2, planId: 5, configuration: "Safari", outcome: "failed" },
    ],
  },
  { id: 12, title: "Pay with a voucher", steps: [], points: [{ id: 3, planId: 6, outcome: "notRun" }] },
  { id: 13, title: "Not in a suite", steps: [], points: [] },
];

check(
  "open: never run, in progress, failed and blocked",
  isOpen("notRun") && isOpen("blocked") && !isOpen("passed") && !isOpen("notApplicable"),
);
check("filter: all keeps everything", visibleCases(cases, "all").length === 3);
const open = visibleCases(cases, "open");
check("filter: to run keeps open points only", open.length === 2 && open[0].points.length === 1 && open[0].points[0].id === 2, open);
const failed = visibleCases(cases, "failed");
check("filter: failed", failed.length === 1 && failed[0].points[0].id === 2, failed);

const marks: Record<number, Mark> = {
  1: { outcome: "passed", comment: "  " },
  2: { outcome: "failed", comment: "Card declined", failedStep: 2 },
  3: { outcome: "blocked", failedStep: 1, comment: "No voucher" },
};
const args = resultArgs(cases, marks);
check("results: one per marked point, in card order", args.map((entry) => entry.pointId).join() === "1,2,3", args);
check("results: title carries the configuration", args[0].title === "Pay as a guest · Chrome" && !("comment" in args[0]), args[0]);
check(
  "results: a failure names the step it failed at",
  args[1].failedStep === "Step 2 failed: Pay with a card (expected: Order is placed)" && args[1].comment === "Card declined",
  args[1],
);
check("results: a failed step only counts for failures", !("failedStep" in args[2]) && args[2].planId === 6, args[2]);

const data: RunnerData = {
  item: { id: 100, title: "Checkout", type: "Feature" },
  cases,
  testCases: 3,
  hidden: 0,
  untested: 0,
  access: "ok",
  bugType: "Bug",
  brief: "",
};
const bugs = bugDrafts(data, cases, marks);
check("bugs: one for each failure", bugs.length === 1 && bugs[0].type === "Bug" && bugs[0].title === "Test failed: Pay as a guest", bugs);
const repro = bugs[0]?.fields["Microsoft.VSTS.TCM.ReproSteps"] || "";
check(
  "bugs: repro steps up to the failed step, expected and actual",
  /test case #11 Pay as a guest · Safari/.test(repro) &&
    /1\. Open the basket\n2\. Pay with a card/.test(repro) &&
    /\*\*Expected:\*\* Order is placed/.test(repro) &&
    /\*\*Actual:\*\* Card declined/.test(repro),
  repro,
);
check("bugs: related to the test case and its story", bugs[0]?.relatedIds.join() === "11,101", bugs[0]?.relatedIds);
check("bugs: none without a bug type", bugDrafts({ ...data, bugType: undefined }, cases, marks).length === 0);

check("brief: open of total", runnerBrief(data) === "2 of 3 test points still to run", runnerBrief(data));
check("brief: no test cases", /No test cases/.test(runnerBrief({ ...data, testCases: 0, cases: [] })));
check("brief: nothing in a suite", /none is in a test suite/.test(runnerBrief({ ...data, cases: [cases[2]] })));
check("brief: no access", /Test Plans/.test(runnerBrief({ ...data, access: "denied" })));

// ---- Checks on what is saved ----
const planned = readResults({ results: args as any });
check(
  "save: outcomes map to Azure DevOps names, the failed step becomes the error",
  planned[0].outcome === "Passed" &&
    planned[1].outcome === "Failed" &&
    planned[1].errorMessage?.startsWith("Step 2") &&
    planned[2].outcome === "Blocked",
  planned,
);
const throws = (input: unknown) => {
  try {
    readResults(input as any);
    return false;
  } catch {
    return true;
  }
};
check("save: an empty list is refused", throws({ results: [] }));
check("save: a point twice is refused", throws({ results: [args[0], args[0]] }));
check("save: an unknown outcome is refused", throws({ results: [{ ...args[0], outcome: "maybe" }] }));
check("save: at most 200", throws({ results: Array.from({ length: 201 }, (_, index) => ({ ...args[0], pointId: index + 1 })) }));
check(
  "save: a failed step on a pass is dropped",
  !("errorMessage" in readResults({ results: [{ ...args[0], failedStep: "Step 1 failed" }] })[0]),
);

// ---- Wiring ----
check("wiring: the card is registered", CARD_TOOLS.has("run_tests") && testRunCards.tools.includes("run_tests"));
check("wiring: saving is a write, opening is not", WRITE_TOOLS.has("record_test_results") && !WRITE_TOOLS.has("run_tests"));
const action = STUDIO_ACTIONS.find((entry) => entry.id === "runTests");
check("wiring: the studio action runs the pipeline", action?.pipeline === "run_tests" && action.skill === "tests", action);

// ---- Both tools against a stand-in Azure DevOps ----
let failResults = false;
const calls: { method: string; url: string; body?: any }[] = [];
(globalThis as any).fetch = async (url: string, init: RequestInit = {}) => {
  const json = (body: unknown, code = 200) => new Response(JSON.stringify(body), { status: code });
  const method = init.method || "GET";
  calls.push({ method, url, ...(init.body ? { body: JSON.parse(String(init.body)) } : {}) });
  if (url.includes("workitemtypecategories/Microsoft.BugCategory")) return json({ defaultWorkItemType: { name: "Bug" } });
  if (url.includes("/_apis/wit/wiql")) return json({ workItemRelations: [{ target: { id: 101 } }] });
  if (url.includes("backlogconfiguration")) return json({ message: "nope" }, 404);
  if (url.includes("classificationnodes/Iterations")) return json({ path: "\\Shop\\Iteration", children: [] });
  if (url.includes("/_apis/test/points"))
    return json({
      points: [
        { id: 1, outcome: "Passed", testCase: { id: "11" }, testPlan: { id: "5", name: "Release 3" }, configuration: { name: "Chrome" } },
        { id: 2, outcome: "Failed", testCase: { id: "11" }, testPlan: { id: "5", name: "Release 3" }, configuration: { name: "Safari" } },
        { id: 3, testCase: { id: "12" }, testPlan: { id: "6", name: "Release 4" } },
      ],
    });
  if (method === "POST" && /\/_apis\/test\/runs\?/.test(url)) {
    const body = JSON.parse(String(init.body));
    return json({ id: body.plan.id === "6" || body.plan.id === 6 ? 71 : 70, webAccessUrl: "https://run" });
  }
  if (/\/_apis\/test\/Runs\/(70|71)\/results/.test(url) && method === "GET") {
    const runId = url.includes("/70/") ? 70 : 71;
    return json({
      value:
        runId === 70
          ? [
              { id: 100000, testPoint: { id: "1" } },
              { id: 100001, testPoint: { id: "2" } },
            ]
          : [{ id: 100000, testPoint: { id: "3" } }],
    });
  }
  if (/\/_apis\/test\/Runs\/(70|71)\/results/.test(url) && method === "PATCH")
    return failResults && url.includes("/71/") ? json({ message: "Server busy" }, 500) : json({ value: JSON.parse(String(init.body)) });
  if (/\/_apis\/test\/runs\/(70|71)\?/.test(url) && method === "PATCH") return json({ id: 70, state: "Completed" });
  if (url.includes("/_apis/test/runs?")) return json({ value: [] });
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
    return json({
      value: ids.split(",").map((id) => ({
        id: Number(id),
        fields: {
          "System.Id": Number(id),
          "System.Title": `Case ${id}`,
          "System.State": "Ready",
          "Microsoft.VSTS.TCM.Steps":
            id === "11"
              ? '<steps><step id="1"><parameterizedString>Open the basket</parameterizedString><parameterizedString>Items show</parameterizedString></step></steps>'
              : "",
        },
      })),
    });
  }
  return json({ message: `unexpected ${method} ${url}` }, 404);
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
  const runner = JSON.parse(await executeTool(ctx, "run_tests", { id: 101 }));
  if (runner.error) console.log("tool error:", runner.error);
  check("runner: the failing case comes first", runner.cases?.[0]?.id === 11 && runner.cases[1]?.id === 12, runner.cases);
  check(
    "runner: points carry their plan",
    runner.cases?.[0]?.points.length === 2 && runner.cases[0].points[0].planId === 5,
    runner.cases?.[0],
  );
  check("runner: steps are read", runner.cases?.[0]?.steps?.[0]?.action === "Open the basket", runner.cases?.[0]?.steps);
  check("runner: bug type and brief", runner.bugType === "Bug" && runner.brief === "2 of 3 test points still to run", runner);

  const html = renderToStaticMarkup(
    React.createElement(
      CardActionsContext.Provider,
      { value: { propose: () => undefined } as any },
      React.createElement(RunnerCard, { data: runner }),
    ),
  );
  check(
    "card: the lazy card renders for runner data",
    !!testRunCards.render("run_tests", runner, false) && !testRunCards.render("run_tests", {}, false),
  );
  check(
    "card: marks and save show",
    /Run tests/.test(html) && /trun-mark trun-pass/.test(html) && /Save 0 results/.test(html),
    html.slice(0, 400),
  );

  calls.length = 0;
  const saved = JSON.parse(
    await executeTool(ctx, "record_test_results", {
      workItemId: 101,
      results: [
        { pointId: 1, planId: 5, testCaseId: 11, title: "Case 11 · Chrome", outcome: "passed" },
        {
          pointId: 2,
          planId: 5,
          testCaseId: 11,
          title: "Case 11 · Safari",
          outcome: "failed",
          comment: "Declined",
          failedStep: "Step 1 failed",
        },
        { pointId: 3, planId: 6, testCaseId: 12, title: "Case 12", outcome: "blocked" },
      ],
    }),
  );
  if (saved.error) console.log("save error:", saved.error);
  check("save: one run per plan", saved.runs?.length === 2 && saved.saved === 3, saved);
  check(
    "save: counts and brief",
    saved.counts?.passed === 1 && saved.counts.failed === 1 && saved.brief === "Saved 3 results as a test run",
    saved,
  );
  const created = calls.filter((call) => call.method === "POST" && /\/test\/runs\?/.test(call.url));
  check(
    "save: runs are manual and name the item",
    created.length === 2 &&
      created[0].body.isAutomated === false &&
      created[0].body.name === "StrideAI manual run · #101" &&
      created[0].body.pointIds.join() === "1,2",
    created,
  );
  const patched = calls.find((call) => call.method === "PATCH" && /Runs\/70\/results/.test(call.url));
  const failure = patched?.body?.find((result: any) => result.id === 100001);
  check(
    "save: results are completed with outcome, comment and error",
    failure?.outcome === "Failed" &&
      failure.state === "Completed" &&
      failure.comment === "Declined" &&
      failure.errorMessage === "Step 1 failed",
    patched?.body,
  );
  check(
    "save: each run is completed",
    calls.filter((call) => call.method === "PATCH" && /\/test\/runs\/(70|71)\?/.test(call.url) && call.body?.state === "Completed")
      .length === 2,
  );

  calls.length = 0;
  failResults = true;
  const halfway = JSON.parse(
    await executeTool(ctx, "record_test_results", {
      results: [
        { pointId: 1, planId: 5, outcome: "passed" },
        { pointId: 3, planId: 6, outcome: "blocked" },
      ],
    }),
  );
  check(
    "save: a plan whose results fail is reported, and its run is closed as aborted, not left in progress",
    /Saved 1 of 2 results, then test plan 6 failed/.test(halfway.error || "") &&
      calls.some((call) => call.method === "PATCH" && /\/test\/runs\/71\?/.test(call.url) && call.body?.state === "Aborted") &&
      !calls.some((call) => call.method === "PATCH" && /\/test\/runs\/71\?/.test(call.url) && call.body?.state === "Completed"),
    halfway,
  );

  console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
  process.exit(failures ? 1 : 0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
