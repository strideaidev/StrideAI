// Maturity: scoring between bounds, levels, dimensions that leave unmeasured numbers out, the calculations behind the
// numbers, monthly snapshots and the trend, and the tool end to end against a stand-in Azure DevOps.
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { executeTool, WRITE_TOOLS } from "../../src/assistant/agent";
import { CARD_TOOLS } from "../../src/chat/cardTools";
import { setLanguage } from "../../src/i18n";
import { DEFAULT_FEATURES } from "../../src/features/switchboard/features";
import { unitFromArgs } from "../../src/features/maturity/definitions";
import { changeSavedUnits, cleanSavedUnits, loadSavedUnits, unitKey } from "../../src/features/maturity/loadMaturity";
import {
  assess,
  deliveryNumbers,
  levelOf,
  median,
  METRICS,
  monthsBefore,
  scoreMetric,
  throughputVariation,
  trendOf,
  withSnapshot,
  cleanSnapshots,
} from "../../src/features/maturity/maturity";
import { MaturityCard } from "../../src/features/maturity/maturityView";
import { maturityCards } from "../../src/features/maturity/cardsMaturity";
import { unitOf } from "../../src/features/maturity/maturityApp";
import { MATURITY_TEXT } from "../../src/features/maturity/text";
import en from "../../src/features/maturity/text.en";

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

// ---- Scoring ----
check("score: higher is better", scoreMetric({ good: 90, bad: 30 }, 60) === 50 && scoreMetric({ good: 90, bad: 30 }, 95) === 100);
check("score: lower is better", scoreMetric({ good: 5, bad: 30 }, 10) === 80 && scoreMetric({ good: 5, bad: 30 }, 40) === 0);
check("levels: fifths of the score", [0, 19, 20, 59, 60, 80, 100].map(levelOf).join() === "1,1,2,3,4,5,5");
check(
  "metrics: every metric has its text",
  METRICS.every((def) => typeof (en as any)[def.id] === "string"),
);

const assessment = assess({ acceptanceCriteria: 60, estimated: 90, stale: "noData", cycleTime: 30, sprintDone: "teamOnly" });
const backlog = assessment.dimensions.find((dimension) => dimension.id === "backlog")!;
check("assess: a dimension averages its measured numbers", backlog.score === 75 && backlog.level === 4, backlog);
check("assess: an unmeasured number keeps its reason", backlog.metrics.find((metric) => metric.id === "stale")?.reason === "noData");
const predictability = assessment.dimensions.find((dimension) => dimension.id === "predictability")!;
check(
  "assess: a dimension with nothing measured has no score",
  predictability.score === undefined && predictability.metrics[0].reason === "teamOnly",
);
check("assess: overall averages the measured dimensions", assessment.overall === 38 && assessment.level === 2, assessment);
check("assess: weakest first, only below 80", assessment.weakest.join() === "flow,backlog", assessment.weakest);
check("assess: nothing measured", assess({}).overall === undefined && assess({}).weakest.length === 0);

// ---- Calculations ----
check("median", median([5, 1, 3]) === 3 && median([1, 2, 3, 4]) === 2.5 && median([]) === undefined);
const week = 7 * 86_400_000;
const now = Date.UTC(2026, 10, 30);
check(
  "throughput: even weeks vary by zero",
  throughputVariation(
    [1, 2, 3].flatMap((index) => [now - index * week + 1000, now - index * week + 2000]),
    now,
    3,
  ) === 0,
);
check("throughput: nothing closed is no value", throughputVariation([], now, 13) === undefined);
const hour = 3_600_000;
const delivered = deliveryNumbers(
  [
    { finished: 0, succeeded: true },
    { finished: 10 * hour, succeeded: false },
    { finished: 12 * hour, succeeded: false },
    { finished: 16 * hour, succeeded: true },
  ],
  14,
);
check(
  "delivery: per week, failure rate, restore from the first failure",
  delivered.perWeek === 1 && delivered.failure === 50 && delivered.restore === 6,
  delivered,
);

// ---- Snapshots and trend ----
check("months: before", monthsBefore("2026-02", 3) === "2025-11" && monthsBefore("2026-11", 12) === "2025-11");
let snapshots = withSnapshot([], { month: "2026-08", overall: 40, dimensions: { flow: 30 } });
snapshots = withSnapshot(snapshots, { month: "2026-11", overall: 50, dimensions: {} });
snapshots = withSnapshot(snapshots, { month: "2026-11", overall: 55, dimensions: {} });
const cleaned = cleanSavedUnits([
  { kind: "team", value: " Payments ", pipeline: "deploy" },
  { kind: "TEAM", value: "x" },
  { kind: "team", value: "payments" },
  { kind: "tag", value: "" },
  { kind: "project", value: "ignored" },
  "junk",
]);
check(
  "saved units: only well-formed, trimmed, no duplicates, project has no value",
  JSON.stringify(cleaned) ===
    JSON.stringify([
      { kind: "team", value: "Payments", pipeline: "deploy" },
      { kind: "project", value: "", pipeline: "" },
    ]),
  cleaned,
);
check("saved units: at most 20", cleanSavedUnits(Array.from({ length: 30 }, (_, i) => ({ kind: "tag", value: `p${i}` }))).length === 20);
check("snapshots: one per month, newest wins", snapshots.length === 2 && snapshots[1].overall === 55, snapshots);
const trend = trendOf(snapshots, "2026-11");
check("trend: 3 months back where it exists", trend.length === 1 && trend[0].months === 3 && trend[0].overall === 40, trend);
check(
  "snapshots: keep 13 months",
  Array.from({ length: 20 }, (_, index) => monthsBefore("2026-11", index)).reduce(
    (list, month) => withSnapshot(list, { month, dimensions: {} }),
    [] as any[],
  ).length === 13,
);

const planted = cleanSnapshots([
  { month: "2026-10", overall: 61, dimensions: { flow: 70, made: 5, quality: "90" } },
  { month: { toString: 1 }, overall: 99, dimensions: {} },
  { month: "2026-13", overall: 99, dimensions: {} },
  { month: "2026-09", overall: 1e9, dimensions: null },
  "junk",
]);
check(
  "snapshots: cleaned on read, so a member can't plant months or scores that break the trend",
  planted.length === 2 &&
    planted[0].overall === 61 &&
    JSON.stringify(planted[0].dimensions) === JSON.stringify({ flow: 70 }) &&
    planted[1].overall === undefined &&
    cleanSnapshots({ snapshots: [] }).length === 0 &&
    withSnapshot(planted, { month: "2026-11", dimensions: {} }).length === 3,
  planted,
);

// ---- Units ----
check(
  "units: from the tool's arguments",
  unitFromArgs({}).kind === "project" && unitFromArgs({ team: "Alpha" }).kind === "team" && unitFromArgs({ tag: "Pay" }).kind === "tag",
);
let both = "";
try {
  unitFromArgs({ team: "Alpha", tag: "Pay" });
} catch (error) {
  both = String(error);
}
check("units: only one at a time", /only one/.test(both));
check("units: page needs a value except for the project", unitOf("project", "")?.kind === "project" && unitOf("area", " ") === undefined);
check(
  "units: keys are short, safe and stable",
  /^area-[0-9a-z]+$/.test(unitKey({ kind: "area", path: "Shop\\Pay" })) &&
    unitKey({ kind: "area", path: "Shop\\Pay" }) === unitKey({ kind: "area", path: "shop\\pay" }) &&
    unitKey({ kind: "area", path: "Shop\\Pay" }) !== unitKey({ kind: "tag", tag: "Shop\\Pay" }),
);

// ---- Wiring ----
check(
  "wiring: card and tool registered, read only",
  CARD_TOOLS.has("get_maturity") && maturityCards.tools.includes("get_maturity") && !WRITE_TOOLS.has("get_maturity"),
);
check(
  "text: every language has every word",
  Object.values(MATURITY_TEXT).every((text) =>
    Object.keys(en).every((key) => typeof (text as any)[key] === "string" && (text as any)[key].length),
  ),
);

// ---- The tool against a stand-in Azure DevOps ----
const day = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * day).toISOString();
const fields: Record<number, Record<string, unknown>> = {
  1: {
    "System.WorkItemType": "User Story",
    "System.State": "Active",
    "System.CreatedDate": ago(10),
    "System.AssignedTo": { displayName: "Ana" },
    "Microsoft.VSTS.Common.AcceptanceCriteria": "<p>Given a guest, when they pay, then the order is placed</p>",
    "Microsoft.VSTS.Scheduling.StoryPoints": 3,
  },
  2: {
    "System.WorkItemType": "User Story",
    "System.State": "Active",
    "System.CreatedDate": ago(400),
    "System.AssignedTo": { displayName: "Ana" },
  },
  3: {
    "System.WorkItemType": "User Story",
    "System.State": "New",
    "System.CreatedDate": ago(20),
    "Microsoft.VSTS.Scheduling.StoryPoints": 5,
  },
  4: {
    "System.WorkItemType": "User Story",
    "System.State": "Active",
    "System.CreatedDate": ago(5),
    "System.AssignedTo": { displayName: "Bo" },
    "Microsoft.VSTS.Common.AcceptanceCriteria": "Given a card, when saved, then it shows",
    "Microsoft.VSTS.Scheduling.StoryPoints": 2,
  },
  5: { "System.CreatedDate": ago(40), "Microsoft.VSTS.Common.ActivatedDate": ago(30), "Microsoft.VSTS.Common.ClosedDate": ago(26) },
  6: { "System.CreatedDate": ago(40), "Microsoft.VSTS.Common.ActivatedDate": ago(20), "Microsoft.VSTS.Common.ClosedDate": ago(14) },
  7: { "System.CreatedDate": ago(40), "Microsoft.VSTS.Common.ActivatedDate": ago(12), "Microsoft.VSTS.Common.ClosedDate": ago(4) },
};
let pipelineRuns: unknown[] = [];
(globalThis as any).fetch = async (url: string, init: RequestInit = {}) => {
  const json = (body: unknown, code = 200) => new Response(JSON.stringify(body), { status: code });
  if (url.includes("workitemtypecategories/Microsoft.BugCategory")) return json({ defaultWorkItemType: { name: "Bug" } });
  if (url.includes("workitemtypes"))
    return json({
      value: ["User Story", "Bug", "Task"].map((name) => ({
        name,
        states: [
          { name: "New", category: "Proposed" },
          { name: "Active", category: "InProgress" },
          { name: "Closed", category: "Completed" },
          { name: "Removed", category: "Removed" },
        ],
      })),
    });
  if (url.includes("/_apis/wit/fields"))
    return json({
      value: [
        "Microsoft.VSTS.Common.AcceptanceCriteria",
        "Microsoft.VSTS.Scheduling.StoryPoints",
        "Microsoft.VSTS.Common.ActivatedDate",
        "Microsoft.VSTS.Common.ClosedDate",
      ].map((referenceName) => ({ referenceName, name: referenceName, type: "string" })),
    });
  if (url.includes("/_apis/wit/wiql")) {
    const query = String(JSON.parse(String(init.body)).query);
    if (query.includes("TestedBy")) return json({ workItemRelations: [{ source: { id: 5 }, target: { id: 50 } }] });
    if (query.includes("IN ('Bug')") && query.includes("CreatedDate")) return json({ workItems: [{ id: 20 }, { id: 21 }] });
    if (query.includes("IN ('Bug')")) return json({ workItems: [{ id: 20 }] });
    if (query.includes("[System.State] IN ('New', 'Active'") || query.includes("[System.State] IN ('New'"))
      return json({ workItems: [1, 2, 3, 4].map((id) => ({ id })) });
    if (query.includes("ChangedDate")) return json({ workItems: [5, 6, 7].map((id) => ({ id })) });
    return json({ workItems: [] });
  }
  if (url.includes("build/definitions")) return json({ value: [{ id: 3, name: "Deploy shop" }] });
  if (url.includes("build/builds")) return json({ value: pipelineRuns });
  if (url.includes("git/pullrequests"))
    return json({
      value:
        url.includes("skip=0") || !url.includes("skip")
          ? [
              {
                pullRequestId: 1,
                creationDate: ago(3),
                closedDate: new Date(Date.parse(ago(3)) + 10 * 3_600_000).toISOString(),
                createdBy: { id: "a" },
                reviewers: [{ id: "b", vote: 10 }],
              },
              {
                pullRequestId: 2,
                creationDate: ago(5),
                closedDate: new Date(Date.parse(ago(5)) + 30 * 3_600_000).toISOString(),
                createdBy: { id: "a" },
                reviewers: [{ id: "a", vote: 10 }],
              },
            ]
          : [],
    });
  if (url.includes("/_apis/wit/workitems")) {
    const ids = (new URL(url).searchParams.get("ids") || "").split(",").map(Number);
    return json({ value: ids.map((id) => ({ id, fields: { "System.Id": id, ...(fields[id] || {}) } })) });
  }
  return json({ message: `unexpected ${url}` }, 404);
};

(async () => {
  await changeSavedUnits("p1", { kind: "team", value: "Payments", pipeline: "" }, true);
  await changeSavedUnits("p1", { kind: "tag", value: "Product A", pipeline: "web-deploy" }, true);
  const afterRemove = await changeSavedUnits("p1", { kind: "team", value: "payments", pipeline: "" }, false);
  const reread = await loadSavedUnits("p1");
  check(
    "saved units: added and removed for the project, read back from shared data",
    afterRemove.length === 1 && reread.length === 1 && reread[0].value === "Product A" && reread[0].pipeline === "web-deploy",
    reread,
  );
  const ctx: any = {
    project: { id: "p1", name: "Shop", collectionUri: "https://dev.azure.com/contoso/" },
    instructions: { general: "", perType: {} },
    userName: "Ayşe",
    userId: "u1",
    uiLanguage: "en",
    contentLanguage: "",
    fields: {},
  };
  const result = JSON.parse(await executeTool(ctx, "get_maturity", {}));
  if (result.error) console.log("tool error:", result.error);
  const metric = (id: string) => result.dimensions?.flatMap((dimension: any) => dimension.metrics).find((entry: any) => entry.id === id);
  check(
    "tool: acceptance criteria and estimates of open stories",
    metric("acceptanceCriteria")?.value === 50 && metric("estimated")?.value === 75,
    [metric("acceptanceCriteria"), metric("estimated")],
  );
  check("tool: old open stories", metric("stale")?.value === 25);
  check("tool: work in progress per person", metric("wipPerPerson")?.value === 1.5, metric("wipPerPerson"));
  check("tool: median cycle time from activated to closed", metric("cycleTime")?.value === 6, metric("cycleTime"));
  check("tool: bugs closed per created", metric("bugBalance")?.value === 0.5, metric("bugBalance"));
  check("tool: closed stories with tests", metric("storiesWithTests")?.value === 33.3, metric("storiesWithTests"));
  check("tool: predictability needs a team", metric("sprintDone")?.reason === "teamOnly");
  check("tool: delivery needs a pipeline", metric("deployFrequency")?.reason === "noPipeline");
  check("tool: review time and approvals by others", metric("reviewTime")?.value === 20 && metric("approvedByOthers")?.value === 50, [
    metric("reviewTime"),
    metric("approvedByOthers"),
  ]);
  check("tool: unit and month", result.unit?.label === "Shop" && /^\d{4}-\d{2}$/.test(result.month) && Array.isArray(result.trend));

  pipelineRuns = [
    { result: "succeeded", finishTime: ago(80) },
    { result: "failed", finishTime: ago(40) },
    { result: "succeeded", finishTime: new Date(Date.parse(ago(40)) + 12 * 3_600_000).toISOString() },
    { result: "canceled", finishTime: ago(10) },
  ];
  const withPipeline = JSON.parse(await executeTool(ctx, "get_maturity", { pipeline: "Deploy shop" }));
  const runMetric = (id: string) =>
    withPipeline.dimensions?.flatMap((dimension: any) => dimension.metrics).find((entry: any) => entry.id === id);
  check(
    "tool: deployments from the pipeline's runs",
    withPipeline.pipeline === "Deploy shop" && runMetric("changeFailure")?.value === 33.3 && runMetric("restoreTime")?.value === 12,
    [runMetric("deployFrequency"), runMetric("changeFailure"), runMetric("restoreTime")],
  );

  const off = JSON.parse(await executeTool({ ...ctx, features: { ...DEFAULT_FEATURES, maturity: false } }, "get_maturity", {}));
  check("tool: refuses when turned off", /turned off/.test(String(off.error || "")), off);

  const html = renderToStaticMarkup(React.createElement(MaturityCard, { data: withPipeline }));
  check(
    "card: overall, dimensions, numbers and reasons",
    /Maturity of Shop/.test(html) &&
      /Code review/.test(html) &&
      /Median cycle time/.test(html) &&
      /Needs a team/.test(html) &&
      /mat-bar/.test(html),
    html.slice(0, 400),
  );

  console.log(failures ? `\n${failures} failing` : "\nall passed");
  process.stdout.write("", () => process.exit(failures ? 1 : 0));
})();
