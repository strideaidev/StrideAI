import type { AdoProject } from "../../src/platform/ado";
import type { ToolContext } from "../../src/assistant/toolkit";
import { QUALITY_ANALYSIS_FEATURES, runQualityAnalysis, stewardReportSnapshot } from "../../src/features/quality/analytics";
import { extractStewardJson, qualityTools, QUALITY_TOOL_FEATURES } from "../../src/features/quality/toolsQuality";
import { QUALITY_MESSAGES } from "../../src/features/quality/messages";
import { flakyObservations } from "../../src/features/quality/flaky";
import { runPipelineAnalysis } from "../../src/features/quality/pipelineAnalysis";

let failures = 0;
function check(name: string, condition: unknown, detail?: unknown) {
  if (condition) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail).slice(0, 700));
  }
}

function throws(name: string, run: () => unknown, includes: string) {
  try {
    run();
    check(name, false, "did not throw");
  } catch (error) {
    check(name, error instanceof Error && error.message.includes(includes), error);
  }
}

const layers = [
  { id: "e2e", name: "E2E" },
  { id: "api", name: "API" },
];
const currentSnapshot = {
  version: 1 as const,
  generatedAt: "2026-11-18T12:00:00.000Z",
  planId: 7,
  planName: "StrideAI Test Pool",
  planUrl: "https://dev.azure.com/contoso/Shop/_testPlans/execute?planId=7",
  layers,
  features: [
    {
      key: "500",
      name: "Orders",
      url: "https://dev.azure.com/contoso/Shop/_workitems/edit/500",
      layerCounts: { e2e: 1, api: 1 },
      signedOff: false,
      signOffAllowed: true,
    },
  ],
  reviewCount: 1,
  signedOffCount: 0,
};

const pool = runQualityAnalysis("test-pool", {
  plan: { id: 7, name: "StrideAI Test Pool", url: "https://example.test/plan" },
  layers,
  features: [
    {
      key: "500",
      name: "Orders",
      url: "https://example.test/500",
      layerCounts: { e2e: 1, api: 0 },
      signedOff: false,
      signOffAllowed: true,
    },
  ],
  testCases: [{ id: 800, title: "Orders can be filtered", layer: "e2e", outcome: null, url: "https://example.test/800" }],
  reviewQueue: [
    { id: 800, title: "Orders can be filtered", state: "Design", tags: ["StrideAI", "needs-review"], url: "https://example.test/800" },
  ],
});
const observedPassing = flakyObservations(
  [3, 2],
  [
    { buildId: 3, test: "Orders", outcome: "Passed" },
    { buildId: 2, test: "Orders", outcome: "Passed" },
  ],
  true,
);
const gateInput = {
  asOf: currentSnapshot.generatedAt,
  complete: true,
  reviewQueue: [],
  digest: { current: { ...currentSnapshot, reviewCount: 0 }, history: [], failures: [], flaky: observedPassing },
  regression: { changedItems: [], tests: [] },
};
check(
  "pipeline gate: a complete fresh observed sample has the expected visual and machine-readable passed result",
  runPipelineAnalysis("pipeline-report", gateInput).gate.status === "passed",
);
check(
  "pipeline gate: observed review backlog fails",
  runPipelineAnalysis("pipeline-report", {
    ...gateInput,
    reviewQueue: [{ id: 800, title: "Orders" }],
    digest: { ...gateInput.digest, current: currentSnapshot },
  }).gate.status === "failed",
);
check(
  "pipeline gate: stale, missing-window, truncated and incomplete outcome evidence cannot pass",
  [
    { ...gateInput, asOf: "2026-11-21T12:00:00Z" },
    { ...gateInput, regression: null },
    { ...gateInput, digest: { ...gateInput.digest, truncated: true } },
    { ...gateInput, digest: { ...gateInput.digest, flaky: { ...observedPassing, complete: false } } },
  ].every((input) => runPipelineAnalysis("pipeline-report", input).gate.status === "unknown"),
);
const genuinelyFlaky = flakyObservations(
  [3, 2, 1],
  [
    { buildId: 3, test: "Orders", outcome: "Failed" },
    { buildId: 2, test: "Orders", outcome: "NotExecuted" },
    { buildId: 1, test: "Orders", outcome: "Passed" },
    { buildId: 3, test: "Only failed", outcome: "Failed" },
  ],
  true,
);
check(
  "flaky evidence: requires a real pass and failure; skips and absence are not passing observations",
  genuinelyFlaky.flakyCandidates.length === 1 &&
    genuinelyFlaky.flakyCandidates[0].of === 2 &&
    genuinelyFlaky.flakyCandidates[0].failureRatePercent === 50 &&
    !genuinelyFlaky.complete,
);
check(
  "flaky evidence: three observed failures remain consistently failing even when a run has both pass and failure",
  flakyObservations(
    [3, 2, 1],
    [3, 2, 1].flatMap((buildId) => [
      { buildId, test: "Orders", outcome: "Failed" },
      { buildId, test: "Orders", outcome: "Passed" },
    ]),
    true,
  ).consistentlyFailing.length === 1,
);
check(
  "pool: feature-by-layer matrix keeps observed zeros and coverage uses linked case counts",
  pool.matrix?.rows[0].values.join() === "1,0" && pool.metrics.find((metric) => metric.label === "Coverage")?.value === "50%",
  pool,
);
check(
  "pool: approval and send-back actions are explicit and read-only analysis proposes no write itself",
  pool.tables[1].rows[0].actions?.[0].tool === "review_test_cases" &&
    pool.tables[1].rows[0].actions?.[0].args?.ids instanceof Array &&
    !!pool.tables[1].rows[0].actions?.[1].prompt &&
    pool.actions === undefined,
  pool.tables[1].rows[0],
);
check(
  "pool: feature sign-off action carries the exact feature ID",
  pool.tables[0].rows[0].actions?.[0].tool === "sign_off_feature" && pool.tables[0].rows[0].actions?.[0].args?.featureId === 500,
);
const noPlan = runQualityAnalysis("get_test_pool", {
  noPlan: true,
  plan: null,
  layers,
  features: [],
  testCases: [],
  reviewQueue: [],
});
check(
  "pool: missing plan evidence is unknown, not zero coverage",
  noPlan.metrics.find((metric) => metric.label === "Coverage")?.value === null,
);

const insights = runQualityAnalysis("quality-insights", {
  pipeline: "CI",
  pipelineUrl: "https://example.test/build/9",
  lastGreenUrl: "https://example.test/build/7",
  failures: [
    {
      test: "Export tests",
      message: "NullReferenceException while exporting",
      stack: "at Export.Write(Order)\nat Export.Run()",
      runId: 9,
      runUrl: "https://example.test/build/9",
      commits: [{ id: "abc12345", message: "change exporter", url: "https://example.test/commit/abc12345" }],
      pullRequests: [{ id: 44, title: "Export fix", url: "https://example.test/pr/44" }],
    },
    {
      test: "CSV output test",
      message: "NullReferenceException while exporting",
      stack: "at Export.Write(Order)\nat Export.Run()",
      runId: 8,
      runUrl: "https://example.test/build/8",
    },
    { test: "Login test", message: "401 invalid token", stack: "at Auth.Login()", runId: 8 },
  ],
  flaky: {
    runsChecked: 10,
    flakyCandidates: [{ test: "Export tests", failedIn: 2, of: 10, failureRatePercent: 20 }],
    consistentlyFailing: [],
  },
});
check("insights: similar errors cluster and a different error stays separate", insights.tables[0].rows.length === 2);
check(
  "insights: cluster output links actual changed commits and pull requests",
  JSON.stringify(insights.tables[0].rows).includes("PR #44") && JSON.stringify(insights.tables[0].rows).includes("abc12345"),
);
check("insights: flaky evidence is shown from the supplied existing-tool result", insights.tables[1].rows.length === 1);
const unknownFlaky = runQualityAnalysis("quality-insights", { pipeline: "CI", failures: [], flaky: null });
check(
  "insights: absent test results remain unknown",
  unknownFlaky.metrics.find((metric) => metric.label === "Flaky candidates")?.value === null,
);

const bugReport = runQualityAnalysis("triage_bugs", {
  bugs: [
    {
      id: 201,
      title: "Checkout fails during production payment",
      description: "Production outage after payment failure. Expected confirmation, actual timeout.",
      reproSteps: "1. Open checkout\n2. Submit payment",
      expected: "Confirmation is shown",
      actual: "Request times out",
      state: "New",
      areaPath: "Shop\\Checkout",
    },
  ],
  historyBugs: [
    {
      id: 199,
      title: "Checkout payment fails",
      description: "Payment request timeout",
      state: "Closed",
      assignedTo: "Ada",
      assignedToId: "ada@example.test",
      areaPath: "Shop\\Checkout",
    },
  ],
  allowedSeverityValues: ["1 - Critical", "2 - High", "3 - Medium", "4 - Low"],
});
check(
  "bugs: duplicate, severity, reproduction, and owner evidence are visible",
  JSON.stringify(bugReport.tables[0].rows[0]).includes("#199") &&
    JSON.stringify(bugReport.tables[0].rows[0]).includes("1 - Critical") &&
    JSON.stringify(bugReport.tables[0].rows[0]).includes("Ada"),
  bugReport.tables[0].rows[0],
);
check(
  "bugs: suggestions are only approval actions and do not change the supplied report data",
  bugReport.tables[0].rows[0].actions?.some((action) => action.tool === "update_work_item"),
);
const unsupportedSeverity = runQualityAnalysis("bug-triage", {
  bugs: [{ id: 201, title: "Production outage", state: "New" }],
  historyBugs: [],
  allowedSeverityValues: ["Normal"],
});
check(
  "bugs: process-unsupported severity values do not offer invalid update actions",
  !unsupportedSeverity.tables[0].rows[0].actions?.some((action) => action.tool === "update_work_item"),
);

const regression = runQualityAnalysis("regression-selection", {
  plan: { id: 7, name: "StrideAI Test Pool" },
  changedItems: [{ id: 500, title: "Orders" }],
  tests: [
    { id: 800, title: "Orders API behavior", linkedItemIds: [500], layer: "api", outcome: null, failureRatePercent: 20 },
    { id: 801, title: "Unrelated check", linkedItemIds: [], layer: "e2e", outcome: "passed" },
  ],
});
check(
  "regression: direct impact and history rank a candidate; unknown outcome is not passed",
  regression.tables[0].rows.length === 1 && regression.tables[0].rows[0].cells[2] === "Unknown",
);
check(
  "regression: a create_test_suite proposal is built from selected existing case IDs",
  regression.actions?.[0].tool === "create_test_suite" && String(regression.actions?.[0].args?.query).includes("800"),
);

const charter = runQualityAnalysis("exploratory-charter", {
  story: {
    id: 500,
    title: "Filter orders",
    description: "Users filter by date.",
    criteria: "- Given a date range, matching orders are shown\n- Empty results show a helpful message",
    url: "https://example.test/500",
  },
  timeboxMinutes: 45,
});
check("charter: mission is grounded in story and criteria", charter.summary?.includes("#500") && charter.tables[0].rows.length === 2);
check(
  "charter: saving to wiki and as a Test Case uses existing approved tools",
  charter.actions?.map((action) => action.tool).join() === "save_wiki_page,create_work_items",
);

const digest = runQualityAnalysis("quality-digest", {
  current: currentSnapshot,
  history: [
    {
      ...currentSnapshot,
      generatedAt: "2026-11-11T12:00:00.000Z",
      features: [{ ...currentSnapshot.features[0], layerCounts: { e2e: 1, api: 0 } }],
    },
  ],
  historyMeta: { runsRead: 3, artifactsFound: 1, truncated: false },
  failures: [],
  flaky: { runsChecked: 5, flakyCandidates: [], consistentlyFailing: [] },
});
check(
  "digest: actual steward snapshots yield a coverage trend",
  digest.metrics.some((metric) => metric.label === "Coverage trend" && metric.value === "+50 pp"),
);
check(
  "digest: artifact counts and source plan are traceable",
  digest.basis.some((entry) => entry.description.includes("1 artifact(s) found in 3 inspected run(s)")) &&
    digest.basis.some((entry) => entry.url?.includes("_testPlans")),
);
const noHistoryDigest = runQualityAnalysis("quality-digest", { current: currentSnapshot, history: [], failures: [], flaky: null });
check(
  "digest: no history yields an unknown trend instead of a fabricated zero",
  noHistoryDigest.metrics.find((metric) => metric.label === "Coverage trend")?.value === null,
);
const changedCohortDigest = runQualityAnalysis("quality-digest", {
  current: currentSnapshot,
  history: [{ ...currentSnapshot, planId: 99, generatedAt: "2026-11-11T12:00:00.000Z" }],
});
check(
  "digest: changing the sampled plan cannot imply a coverage improvement",
  changedCohortDigest.metrics.find((metric) => metric.label === "Coverage trend")?.value === null &&
    changedCohortDigest.findings.some((finding) => finding.text.includes("cohort")),
);
const emptyCoverageDigest = runQualityAnalysis("quality-digest", {
  current: { ...currentSnapshot, features: [] },
  history: [{ ...currentSnapshot, features: [], generatedAt: "2026-11-11T12:00:00.000Z" }],
});
check(
  "digest: zero-denominator snapshots are unknown and never plotted as zero-percent coverage",
  emptyCoverageDigest.metrics.find((metric) => metric.label === "Coverage trend")?.value === null &&
    emptyCoverageDigest.series?.length === 0,
);

const artifactSnapshot = stewardReportSnapshot({
  version: 1,
  generatedAt: "2026-11-10T00:00:00.000Z",
  plan: { id: 7, name: "StrideAI Test Pool", url: "https://example.test/plan" },
  layers,
  stories: [
    { id: 501, title: "Order screen", parent: "Feature 500: Orders", coverage: { e2e: 1 }, created: { api: 1 }, hasCriteria: true },
    { id: 502, title: "Order export", parent: "Feature 500: Orders", coverage: { api: 2 }, created: {}, hasCriteria: true },
  ],
});
check(
  "steward artifact: actual task snapshots combine linked and newly created cases by feature and layer",
  artifactSnapshot.features.length === 1 &&
    artifactSnapshot.features[0].layerCounts.e2e === 1 &&
    artifactSnapshot.features[0].layerCounts.api === 3,
);

function zipStored(name: string, content: string): Uint8Array {
  const fileName = Buffer.from(name);
  const data = Buffer.from(content);
  const local = Buffer.alloc(30 + fileName.length + data.length);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(0, 6);
  local.writeUInt16LE(0, 8);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(fileName.length, 26);
  fileName.copy(local, 30);
  data.copy(local, 30 + fileName.length);
  const central = Buffer.alloc(46 + fileName.length);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(0, 8);
  central.writeUInt16LE(0, 10);
  central.writeUInt32LE(data.length, 20);
  central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(fileName.length, 28);
  central.writeUInt32LE(0, 42);
  fileName.copy(central, 46);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(local.length, 16);
  return Uint8Array.from(Buffer.concat([local, central, end]));
}

async function artifactScenarios() {
  const zippedArtifact = await extractStewardJson(
    zipStored("StrideAITestPlan/strideai-testplan.json", JSON.stringify({ version: 1, plan: { id: 7 } })),
  );
  check(
    "artifact reader: extracts only the bounded steward JSON entry from a stored ZIP",
    (zippedArtifact as { version?: number }).version === 1,
  );
  const unrelatedZip = await extractStewardJson(zipStored("other.json", "{}"));
  check("artifact reader: does not treat an unrelated ZIP entry as steward evidence", unrelatedZip === undefined);
}

const languages = Object.keys(QUALITY_MESSAGES) as (keyof typeof QUALITY_MESSAGES)[];
check(
  "locales: en/de/es/fr/tr quality message fragments have identical keys",
  languages.every((language) => Object.keys(QUALITY_MESSAGES[language]).sort().join() === Object.keys(QUALITY_MESSAGES.en).sort().join()),
);
check(
  "licensing: every report operation and tool maps to its intended feature; existing flaky tool stays free",
  QUALITY_ANALYSIS_FEATURES.get_quality_digest === "pipeline-quality" &&
    QUALITY_ANALYSIS_FEATURES["quality-digest"] === "pipeline-quality" &&
    QUALITY_TOOL_FEATURES.get_test_pool === "qa-quality" &&
    QUALITY_TOOL_FEATURES.sign_off_feature === "qa-quality" &&
    QUALITY_TOOL_FEATURES.get_quality_insights === "qa-insights" &&
    QUALITY_TOOL_FEATURES.get_quality_digest === "pipeline-quality" &&
    !QUALITY_TOOL_FEATURES.find_flaky_tests,
);
check(
  "tool module: exposes only the eight requested QA tools and marks only review/sign-off as writes",
  qualityTools.tools.map((tool) => tool.function.name).join() ===
    "get_test_pool,review_test_cases,sign_off_feature,get_quality_insights,triage_bugs,pick_regression,create_exploratory_charter,get_quality_digest" &&
    Object.keys(qualityTools.writeTools || {}).join() === "review_test_cases,sign_off_feature",
);

throws("analytics: unknown operations are rejected", () => runQualityAnalysis("made-up", {}), "Unknown quality analysis operation");
throws(
  "analytics: missing failure datasets are rejected",
  () => runQualityAnalysis("quality-insights", { pipeline: "CI" }),
  "failures must be an array",
);
throws(
  "analytics: invalid coverage counts are rejected",
  () =>
    runQualityAnalysis("test-pool", {
      plan: { id: 1, name: "Plan" },
      layers,
      features: [{ key: "1", name: "Bad", layerCounts: { e2e: -1 } }],
      reviewQueue: [],
      testCases: [],
    }),
  "non-negative",
);
throws("steward snapshots: unsupported versions are rejected", () => stewardReportSnapshot({ version: 2 }), "version is not supported");

const project = (id: string): AdoProject => ({ id, name: "Shop", collectionUri: "https://dev.azure.com/contoso/" });
const ctx = (projectId: string, runTool?: ToolContext["runTool"]): ToolContext => ({
  project: project(projectId),
  instructions: { general: "", perType: {} },
  userName: "Ada Tester",
  userId: "ada",
  uiLanguage: "en",
  contentLanguage: "",
  runTool: runTool || (async () => "{}"),
});

function response(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });
}

async function writeToolScenarios() {
  const patches: { id: number; body: { path: string; value: unknown }[] }[] = [];
  const itemRows = new Map<number, Record<string, unknown>>([
    [
      801,
      {
        "System.Title": "Approve order tests",
        "System.WorkItemType": "Test Case",
        "System.State": "Design",
        "System.Tags": "StrideAI; needs-review; strideai-e2e",
      },
    ],
    [811, { "System.Title": "First review", "System.WorkItemType": "Test Case", "System.State": "Design", "System.Tags": "needs-review" }],
    [812, { "System.Title": "Second review", "System.WorkItemType": "Test Case", "System.State": "Design", "System.Tags": "needs-review" }],
    [
      821,
      { "System.Title": "No Ready state", "System.WorkItemType": "Test Case", "System.State": "Design", "System.Tags": "needs-review" },
    ],
  ]);
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method || "GET";
    if (url.pathname.endsWith("/_apis/wit/workitemtypes")) {
      const states = url.pathname.includes("/p2/")
        ? [{ name: "Design" }, { name: "Closed" }]
        : [{ name: "Design" }, { name: "Ready" }, { name: "Closed" }];
      return response({ value: [{ name: "Test Case", states }] });
    }
    if (url.pathname.endsWith("/_apis/wit/fields")) return response({ value: [] });
    if (url.pathname.endsWith("/_apis/wit/workitems") && method === "GET") {
      const ids = (url.searchParams.get("ids") || "").split(",").map(Number);
      return response({
        value: ids.filter((id) => itemRows.has(id)).map((id) => ({ id, rev: 1, url: "", fields: { ...itemRows.get(id) } })),
      });
    }
    const patch = /\/_apis\/wit\/workitems\/(\d+)$/.exec(url.pathname);
    if (patch && method === "PATCH") {
      const id = Number(patch[1]);
      const body = JSON.parse(String(init?.body)) as { path: string; value: unknown }[];
      patches.push({ id, body });
      if (id === 812) return response({ message: "blocked" }, 500);
      const fields = itemRows.get(id)!;
      for (const operation of body) fields[operation.path.replace("/fields/", "")] = operation.value;
      return response({ id, rev: 2, url: "", fields });
    }
    return response({ message: `Unexpected ${method} ${url.pathname}` }, 404);
  };
  try {
    const approved = await qualityTools.run(ctx("p1"), "review_test_cases", { ids: [801] });
    const approvedItem = itemRows.get(801)!;
    check(
      "review write: removes only needs-review, preserves other tags, and uses the process-allowed Ready state",
      (approved as { state: string }).state === "Ready" &&
        approvedItem["System.State"] === "Ready" &&
        approvedItem["System.Tags"] === "StrideAI; strideai-e2e",
      approved,
    );
    let partial = "";
    try {
      await qualityTools.run(ctx("p1"), "review_test_cases", { ids: [811, 812] });
    } catch (error) {
      partial = error instanceof Error ? error.message : String(error);
    }
    check(
      "review write: partial failures name both the completed and failed IDs",
      partial.includes("partially completed") &&
        partial.includes("#811") &&
        partial.includes("#812") &&
        patches.some((patch) => patch.id === 811),
      partial,
    );
    let missingReady = "";
    try {
      await qualityTools.run(ctx("p2"), "review_test_cases", { ids: [821] });
    } catch (error) {
      missingReady = error instanceof Error ? error.message : String(error);
    }
    check(
      "review write: refuses to guess a state when Ready is not allowed",
      missingReady.includes("no allowed state named Ready") &&
        !patches.some((patch) => patch.id === 821 && patch.body.some((field) => field.path === "/fields/System.State")),
      missingReady,
    );
  } finally {
    globalThis.fetch = previousFetch;
  }
}

async function signOffScenario() {
  const previousFetch = globalThis.fetch;
  const patches: { id: number; body: { path: string; value: unknown }[] }[] = [];
  const pages = new Map<string, string>();
  let failAudit = true;
  const testData = new Map<number, { fields: Record<string, unknown>; relations?: { rel: string; url: string }[] }>([
    [
      400,
      {
        fields: {
          "System.Title": "Orders API returns data",
          "System.WorkItemType": "Test Case",
          "System.State": "Ready",
          "System.Tags": "StrideAI; strideai-api",
        },
        relations: [{ rel: "Microsoft.VSTS.Common.TestedBy-Reverse", url: "https://dev.azure.com/contoso/_apis/wit/workItems/401" }],
      },
    ],
    [
      401,
      {
        fields: { "System.Title": "Orders", "System.WorkItemType": "User Story" },
        relations: [{ rel: "System.LinkTypes.Hierarchy-Reverse", url: "https://dev.azure.com/contoso/_apis/wit/workItems/500" }],
      },
    ],
    [500, { fields: { "System.Title": "Order management", "System.WorkItemType": "Feature", "System.Tags": "release-1" }, relations: [] }],
  ]);
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method || "GET";
    if (url.pathname.endsWith("/_apis/testplan/plans") && method === "GET")
      return response({ value: [{ id: 7, name: "StrideAI Test Pool", rootSuite: { id: 70 } }] });
    if (url.pathname.endsWith("/_apis/testplan/Plans/7/suites") && method === "GET")
      return response({ value: [{ id: 71, name: "API and Integration", parentSuite: { id: 70 } }] });
    if (url.pathname.endsWith("/_apis/testplan/Plans/7/Suites/70/TestPoint"))
      return response([
        { id: 1, testCaseReference: { id: 400, name: "Orders API returns data" }, testSuite: { id: 71 }, results: { outcome: "passed" } },
      ]);
    if (url.pathname.endsWith("/_apis/wit/wiql")) return response({ workItems: [] });
    if (url.pathname.endsWith("/_apis/wit/workitems") && method === "GET") {
      const ids = (url.searchParams.get("ids") || "").split(",").map(Number);
      return response({
        value: ids.flatMap((id) => {
          const found = testData.get(id);
          return found ? [{ id, rev: 1, url: "", fields: { ...found.fields }, relations: found.relations }] : [];
        }),
      });
    }
    if (url.pathname.endsWith("/_apis/wit/workitems/500") && method === "GET") {
      const found = testData.get(500)!;
      return response({ id: 500, rev: 1, url: "", fields: { ...found.fields }, relations: found.relations });
    }
    if (url.pathname.endsWith("/_apis/wit/fields")) return response({ value: [] });
    const patch = /\/_apis\/wit\/workitems\/(\d+)$/.exec(url.pathname);
    if (patch && method === "PATCH") {
      const id = Number(patch[1]);
      const body = JSON.parse(String(init?.body)) as { path: string; value: unknown }[];
      patches.push({ id, body });
      const fields = testData.get(id)!.fields;
      for (const operation of body) fields[operation.path.replace("/fields/", "")] = operation.value;
      return response({ id, rev: 2, url: "", fields });
    }
    if (url.pathname.endsWith("/_apis/wiki/wikis")) return response({ value: [{ id: "w1", name: "Project Wiki", type: "projectWiki" }] });
    if (url.pathname.endsWith("/_apis/wiki/wikis/w1/pages")) {
      const path = url.searchParams.get("path") || "/";
      if (method === "GET") {
        if (!pages.has(path)) return response({ message: "not found" }, 404);
        return response({ path, content: pages.get(path) }, 200, { ETag: "1" });
      }
      if (method === "PUT") {
        if (failAudit) return response({ message: "Wiki audit denied" }, 403);
        const body = JSON.parse(String(init?.body)) as { content: string };
        pages.set(path, body.content);
        return response({ path, remoteUrl: `https://example.test/wiki${path}` });
      }
    }
    return response({ message: `Unexpected ${method} ${url.pathname} ${url.search}` }, 404);
  };
  try {
    let auditError = "";
    try {
      await qualityTools.run(
        ctx("sign", async () => "{}"),
        "sign_off_feature",
        { featureId: 500 },
      );
    } catch (error) {
      auditError = error instanceof Error ? error.message : String(error);
    }
    check(
      "sign-off write: an unavailable audit never leaves a live sign-off tag or a success-shaped response",
      auditError.includes("no feature tag was changed") && patches.length === 0 && testData.get(500)?.fields["System.Tags"] === "release-1",
      auditError,
    );
    failAudit = false;
    const signed = await qualityTools.run(
      ctx("sign", async () => "{}"),
      "sign_off_feature",
      { featureId: 500 },
    );
    const result = signed as { ok: boolean; cases: { id: number; outcome: string }[]; audit: { path: string } };
    const auditContent = pages.get("/StrideAI/Quality Sign-offs") || "";
    check(
      "sign-off write: tags the feature and records the exact live case, actor, time, and outcome in the wiki",
      result.ok &&
        result.cases.length === 1 &&
        result.cases[0].id === 400 &&
        result.cases[0].outcome === "passed" &&
        result.audit.path === "/StrideAI/Quality Sign-offs" &&
        patches.some((patch) => patch.id === 500 && JSON.stringify(patch.body).includes("strideai-signed-off")) &&
        auditContent.includes("#400") &&
        auditContent.includes("Ada Tester") &&
        auditContent.includes("strideai-quality-signoff-v1"),
      { result, auditContent, patches },
    );
  } finally {
    globalThis.fetch = previousFetch;
  }
}

async function malformedItemScenario() {
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    if (/\/_apis\/wit\/workitems\/\d+$/.test(url.pathname)) return response({ value: [] });
    return response({ message: `Unexpected ${url.pathname}` }, 404);
  };
  try {
    let message = "";
    try {
      await qualityTools.run(ctx("p1"), "create_exploratory_charter", { storyId: 500 });
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    check(
      "charter: a work item response without fields is a clear not-found error, never a TypeError",
      message.includes("Work item #500 was not found") && !/undefined|TypeError/.test(message),
      message,
    );
  } finally {
    globalThis.fetch = previousFetch;
  }
}

void (async () => {
  await malformedItemScenario();
  await artifactScenarios();
  await writeToolScenarios();
  await signOffScenario();
  if (failures) {
    console.log(`\n${failures} failed`);
    process.exit(1);
  }
  console.log("\nall passed");
})();
