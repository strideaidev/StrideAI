// Test steward: layers, the model's proposal cleaned, the Steps XML, the report, and a whole run against stand-ins
// for Azure DevOps and the model.
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { adoContext, HttpRequest, setTransport, setWriter, Transport } from "../../tasks/src/common";
import { pipelineQualityTask } from "../../tasks/src/quality";
import type { PoolReport } from "../../src/features/testpool/testpool";
import { stepsXml, testPlanTask } from "../../tasks/src/testplan";
import {
  cleanProposal,
  DEFAULT_LAYERS,
  featureSuiteName,
  parseLayers,
  poolMarkdown,
  proposalPrompt,
  StoryForTests,
} from "../../src/features/testpool/testpool";

let failures = 0;
function check(name: string, condition: unknown, detail?: unknown) {
  if (condition) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail).slice(0, 700));
  }
}

// ---- Pure parts ----
check(
  "layers: defaults when empty, known names keep their guidance, own names get ids",
  parseLayers("").length === 3 &&
    parseLayers("API and Integration | Security tests")[0].id === "api" &&
    parseLayers("API and Integration | Security tests")[1].id === "security-tests",
);
const story: StoryForTests = {
  id: 4312,
  type: "User Story",
  title: "Export filtered orders as CSV",
  state: "Active",
  description: "As a sales rep I want to export the filtered orders as CSV.",
  criteria: "- Given 10 filtered orders, when I click Export, a CSV with 10 rows downloads\n- Without a filter the button is disabled",
  parent: { id: 4300, title: "Order management", type: "Feature" },
  existing: [{ id: 9001, title: "Export downloads a CSV with 10 rows", layer: "e2e" }],
};
const cleaned = cleanProposal(
  {
    cases: [
      { layer: "e2e", title: "Export downloads a CSV with 10 rows", steps: [{ action: "x", expected: "y" }] },
      {
        layer: "e2e",
        title: "Export button is disabled without a filter",
        priority: "1",
        covers: "Without a filter the button is disabled",
        steps: [{ action: "Open Orders without a filter" }, { action: "Look at Export", expected: "Disabled with a hint" }],
      },
      {
        layer: "API and Integration",
        title: "GET /orders/export returns 400 without filter",
        priority: 9,
        steps: [{ action: "GET /orders/export", expected: "400 with a message" }],
      },
      { layer: "unknown", title: "Something else entirely", steps: [{ action: "a" }] },
      { layer: "api", title: "short", steps: [{ action: "a" }] },
      { layer: "api", title: "No steps at all here", steps: [] },
      ...Array.from({ length: 10 }, (_, i) => ({
        layer: "regression",
        title: `Regression check number ${i}`,
        steps: [{ action: "do", expected: "see" }],
      })),
    ],
    gaps: ["What happens with more than 10,000 orders?", null, ""],
  },
  DEFAULT_LAYERS,
  story,
);
check(
  "proposal: duplicates of existing titles, unknown layers, short titles, and empty steps dropped; priority clamped; layer names accepted; per-layer cap",
  cleaned.cases.length === 1 + 1 + 6 &&
    cleaned.cases[0].title.startsWith("Export button") &&
    cleaned.cases[0].priority === 1 &&
    cleaned.cases[1].layer === "api" &&
    cleaned.cases[1].priority === 4 &&
    cleaned.cases.filter((entry) => entry.layer === "regression").length === 6 &&
    cleaned.gaps.length === 1,
  cleaned,
);
const xml = stepsXml([
  { action: "Open <Orders>", expected: "List & filter shown" },
  { action: "Click Export", expected: "" },
]);
check(
  "steps xml: two steps, escaped, validate vs action",
  xml.startsWith('<steps id="0" last="3">') &&
    xml.includes('type="ValidateStep"') &&
    xml.includes('type="ActionStep"') &&
    xml.includes("&amp;lt;Orders&amp;gt;") &&
    !xml.includes("<Orders>"),
);
check(
  "feature suite: from the parent, or shared",
  featureSuiteName(story.parent) === "Feature 4300: Order management" && featureSuiteName(undefined) === "Unparented items",
);
const prompt = proposalPrompt(story, DEFAULT_LAYERS.slice(1));
check(
  "prompt: only the missing layers, the existing cases, and the criteria",
  prompt.includes("- api:") &&
    !prompt.includes("- e2e:") &&
    prompt.includes("[e2e] Export downloads") &&
    prompt.includes("Given 10 filtered orders"),
);
const markdown = poolMarkdown(
  {
    version: 1,
    generatedAt: "2026-11-11T12:00:00Z",
    plan: { id: 7, name: "StrideAI Test Pool", url: "https://x/plan" },
    layers: DEFAULT_LAYERS,
    stories: [
      {
        id: 4312,
        title: "Export",
        type: "User Story",
        state: "Active",
        url: "https://x/4312",
        parent: "Feature 4300: Order management",
        hasCriteria: true,
        coverage: { e2e: 1 },
        created: { api: 2, regression: 1 },
        gaps: [],
      },
      {
        id: 4313,
        title: "Invoices",
        type: "User Story",
        state: "Resolved",
        url: "https://x/4313",
        hasCriteria: false,
        coverage: {},
        created: {},
        gaps: ["What must be true for this item to be accepted?"],
      },
    ],
    created: 3,
    notes: [],
  },
  "Pool",
);
check(
  "report: coverage by layer, sign-off tables per feature with new counts, missing criteria marked, questions listed",
  markdown.includes("| E2E Business Logic | Business and QA sign-off | 1 | 1 |") &&
    markdown.includes("### Feature 4300: Order management") &&
    markdown.includes("### Unparented items") &&
    markdown.includes("2 (+2 new)") &&
    markdown.includes("**missing**") &&
    markdown.includes("## Questions for the product owner"),
  markdown,
);

// ---- The task ----
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "strideai-testplan-"));
const lines: string[] = [];
setWriter((line) => lines.push(line));
Object.assign(process.env, {
  SYSTEM_COLLECTIONURI: "https://dev.azure.com/contoso/",
  SYSTEM_TEAMPROJECTID: "p1",
  SYSTEM_TEAMPROJECT: "Shop",
  SYSTEM_ACCESSTOKEN: "token-1",
  SYSTEM_DEFINITIONID: "9",
  BUILD_BUILDID: "200",
  AGENT_TEMPDIRECTORY: tmp,
  BUILD_ARTIFACTSTAGINGDIRECTORY: tmp,
  INPUT_PROVIDER: "openai",
  INPUT_MODEL: "gpt-4.1",
  INPUT_APIKEY: "sk-test",
  INPUT_WIKIPATH: "",
});
const created: { url: string; body: unknown }[] = [];
const suitesCreated: string[] = [];
const addedToSuite: { suite: string; ids: number[] }[] = [];
let modelCalls = 0;
const modelPrompts: string[] = [];
const transport: Transport = async (url: string, request: HttpRequest) => {
  const respond = (body: unknown, status = 200) => {
    const text = JSON.stringify(body);
    return { status, headers: {}, body: Buffer.from(text), text: () => text };
  };
  const decoded = decodeURIComponent(url);
  if (url.includes("api.openai.com")) {
    modelCalls++;
    const user = (JSON.parse(String(request.body)) as { messages: { role: string; content: string }[] }).messages.find(
      (m) => m.role === "user",
    )!.content;
    modelPrompts.push(user);
    const content = user.includes("#4312")
      ? JSON.stringify({
          cases: [
            {
              layer: "api",
              title: "GET /orders/export returns 400 without a filter",
              priority: 2,
              covers: "Without a filter",
              steps: [{ action: "GET /orders/export", expected: "400" }],
            },
            {
              layer: "regression",
              title: "Order list still loads",
              priority: 3,
              steps: [{ action: "Open Orders", expected: "List shown" }],
            },
          ],
          gaps: [],
        })
      : JSON.stringify({
          cases: [
            {
              layer: "e2e",
              title: "Smoke: open the invoices page",
              priority: 3,
              steps: [{ action: "Open Invoices", expected: "Page loads" }],
            },
          ],
          gaps: ["Which invoice states should be downloadable?"],
        });
    return respond({ choices: [{ message: { content } }], usage: { prompt_tokens: 500, completion_tokens: 120 } });
  }
  if (decoded.includes("testplan/plans?filterActivePlans")) return respond({ value: [] });
  if (decoded.endsWith("testplan/plans?api-version=7.1") && request.method === "POST")
    return respond({ id: 7, name: "StrideAI Test Pool", rootSuite: { id: 70 } });
  if (decoded.includes("testplan/Plans/7/suites?api-version=7.1") && (request.method || "GET") === "GET")
    return respond({ value: [{ id: 71, name: "E2E Business Logic", parentSuite: { id: 70 } }] });
  if (decoded.includes("testplan/Plans/7/suites?api-version=7.1") && request.method === "POST") {
    const body = JSON.parse(String(request.body)) as { name: string; parentSuite: { id: number } };
    suitesCreated.push(body.name);
    return respond({ id: 80 + suitesCreated.length, name: body.name, parentSuite: body.parentSuite });
  }
  if (/testplan\/Plans\/7\/Suites\/(\d+)\/TestCase/.test(decoded)) {
    addedToSuite.push({
      suite: /Suites\/(\d+)/.exec(decoded)![1],
      ids: (JSON.parse(String(request.body)) as { workItem: { id: number } }[]).map((entry) => entry.workItem.id),
    });
    return respond([]);
  }
  if (decoded.includes("build/builds?definitions=9"))
    return respond({ value: [{ id: 180, finishTime: "2026-11-01T06:00:00Z" }, { id: 200 }] });
  if (decoded.includes("wit/wiql")) {
    const query = (JSON.parse(String(request.body)) as { query: string }).query;
    check(
      "task: WIQL asks for the types, the states, and the previous run's finish date",
      query.includes("'User Story'") && query.includes("'Resolved'") && query.includes("[System.ChangedDate] >= '2026-11-01'"),
      query,
    );
    return respond({ workItems: [{ id: 4312 }, { id: 4313 }] });
  }
  if (decoded.includes("wit/workitems?ids=4312,4313"))
    return respond({
      value: [
        {
          id: 4312,
          fields: {
            "System.WorkItemType": "User Story",
            "System.Title": "Export filtered orders as CSV",
            "System.State": "Active",
            "System.Description": "<p>As a sales rep… write &amp;lt;br&amp;gt; as text</p>",
            "Microsoft.VSTS.Common.AcceptanceCriteria":
              "<ul><li>Given 10 orders…</li><li>Without a filter the button is disabled</li></ul>",
            "System.AreaPath": "Shop\\Web",
            "System.IterationPath": "Shop\\Sprint 42",
          },
          relations: [
            { rel: "System.LinkTypes.Hierarchy-Reverse", url: "https://dev.azure.com/contoso/_apis/wit/workItems/4300" },
            { rel: "Microsoft.VSTS.Common.TestedBy-Forward", url: "https://dev.azure.com/contoso/_apis/wit/workItems/9001" },
          ],
        },
        {
          id: 4313,
          fields: {
            "System.WorkItemType": "User Story",
            "System.Title": "Invoice PDF download",
            "System.State": "Resolved",
            "System.Description": "",
          },
          relations: [],
        },
      ],
    });
  if (decoded.includes("wit/workitemsbatch")) {
    const ids = (JSON.parse(String(request.body)) as { ids: number[] }).ids;
    return respond({
      value: ids.map((id) =>
        id === 4300
          ? { id, fields: { "System.Title": "Order management", "System.WorkItemType": "Feature" } }
          : {
              id,
              fields: {
                "System.Title": "Export downloads a CSV with 10 rows",
                "System.Tags": "StrideAI; strideai-e2e",
                "System.WorkItemType": "Test Case",
              },
            },
      ),
    });
  }
  if (decoded.includes("wit/workitems/$Test Case")) {
    created.push({ url, body: JSON.parse(String(request.body)) });
    return respond({ id: 9100 + created.length });
  }
  return respond({ message: `unexpected ${decoded}` }, 404);
};
setTransport(transport);

(async () => {
  const result = await testPlanTask();
  setTransport(undefined);
  const reportFile = path.join(tmp, "StrideAITestPlan", "strideai-testplan.json");
  const report = JSON.parse(fs.readFileSync(reportFile, "utf8"));
  const summary = fs.readFileSync(path.join(tmp, "strideai-testplan.md"), "utf8");
  check(
    "task: plan created and the missing layer suites added under the root (E2E existed)",
    suitesCreated.includes("API and Integration") && suitesCreated.includes("Regression") && !suitesCreated.includes("E2E Business Logic"),
    suitesCreated,
  );
  check("task: the model is asked once per item, only for the layers without tests", modelCalls === 2);
  check(
    "task: an escaped entity in the description stays text, it is not decoded twice",
    modelPrompts.some((prompt) => prompt.includes("write &lt;br&gt; as text")),
    modelPrompts,
  );
  const ops = created.map((entry) => entry.body as { op: string; path: string; value: unknown }[]);
  const titles = ops.map((entry) => entry.find((op) => op.path === "/fields/System.Title")?.value);
  check(
    "task: test cases created with steps, tags, area and iteration of the story, and a Tests link to it",
    created.length === 3 &&
      titles.includes("GET /orders/export returns 400 without a filter") &&
      ops[0].some((op) => op.path === "/fields/Microsoft.VSTS.TCM.Steps" && String(op.value).includes("<steps")) &&
      ops[0].some(
        (op) => op.path === "/fields/System.Tags" && String(op.value).includes("strideai-api") && String(op.value).includes("needs-review"),
      ) &&
      ops[0].some((op) => op.path === "/fields/System.AreaPath" && op.value === "Shop\\Web") &&
      ops[0].some(
        (op) =>
          op.path === "/relations/-" && JSON.stringify(op.value).includes("TestedBy-Reverse") && JSON.stringify(op.value).includes("/4312"),
      ),
    { titles, ops0: ops[0] },
  );
  check(
    "task: feature suites created under each layer and the cases filed there",
    suitesCreated.filter((name) => name === "Feature 4300: Order management").length === 2 &&
      suitesCreated.includes("Unparented items") &&
      addedToSuite.length === 3 &&
      addedToSuite.every((entry) => entry.ids.length === 1),
    { suitesCreated, addedToSuite },
  );
  check(
    "task: report has coverage, created counts, criteria flags, and the gap question; outputs set",
    report.stories.length === 2 &&
      report.stories[0].coverage.e2e === 1 &&
      report.stories[0].created.api === 1 &&
      report.stories[1].hasCriteria === false &&
      report.stories[1].gaps.length === 2 &&
      lines.includes("##vso[task.setvariable variable=CasesCreated;isOutput=true]3") &&
      summary.includes("## Sign-off by feature") &&
      result.result === "SucceededWithIssues",
    { report: report.stories, result },
  );
  check(
    "task: publishes the artifact and the summary",
    lines.some((line) => line.startsWith("##vso[artifact.upload") && line.includes("artifactname=StrideAITestPlan")) &&
      lines.some((line) => line.startsWith("##vso[task.uploadsummary")),
  );
  const qualityRequests: { url: string; method: string }[] = [];
  let clean = false;
  let continuation = false;
  setTransport(async (url, request) => {
    qualityRequests.push({ url, method: request.method || "GET" });
    const respond = (value: unknown, status = 200, headers: Record<string, string> = {}) => {
      const text = JSON.stringify(value);
      return { status, headers, body: Buffer.from(text), text: () => text };
    };
    if (url.includes("build/builds?"))
      return respond({
        value: [
          { id: 199, result: "succeeded" },
          { id: 198, result: "succeeded" },
        ],
      });
    if (/build\/builds\/\d+\/artifacts/.test(url)) return respond({ value: [] });
    if (url.includes("wit/wiql")) return respond({ workItems: [{ id: 9001 }] });
    if (url.includes("wit/workitemsbatch")) {
      const body = JSON.parse(String(request.body)) as { ids: number[] };
      return respond({
        value: body.ids.map((id) => ({
          id,
          fields: {
            "System.Title": id === 9001 ? "Orders regression" : "Orders",
            "System.Tags": clean ? "StrideAI" : "StrideAI; needs-review",
          },
          relations: [{ rel: "Microsoft.VSTS.Common.TestedBy-Reverse", url: "https://dev.azure.com/contoso/_apis/wit/workItems/4312" }],
        })),
      });
    }
    if (url.includes("build/workitems?")) return respond({ value: [{ id: 4312 }] });
    if (url.includes("test/runs?")) return respond({ value: [{ id: url.includes("199") ? 1199 : 1198 }] });
    if (/test\/runs\/\d+\/results/.test(url))
      return respond(
        {
          value: [{ automatedTestName: "Orders regression", outcome: !clean && url.includes("1199") ? "Failed" : "Passed" }],
        },
        200,
        continuation ? { "x-ms-continuationtoken": "more-results" } : {},
      );
    throw new Error(`Unexpected read-only quality request: ${request.method} ${url}`);
  });
  process.env.INPUT_QUALITYONLY = "true";
  process.env.INPUT_QUALITYFAIL = "true";
  const beforeModel = modelCalls;
  const unknownQuality = await testPlanTask();
  check(
    "quality-only task: missing coverage is unknown and fails an enabled gate without any steward or model writes",
    unknownQuality.result === "Failed" &&
      modelCalls === beforeModel &&
      qualityRequests.every((request) => request.method === "GET" || /wit\/(wiql|workitemsbatch)/.test(request.url)) &&
      lines.includes("##vso[task.setvariable variable=QualityGate;isOutput=true]unknown") &&
      lines.includes("##vso[task.setvariable variable=NeedsReview;isOutput=true]1") &&
      lines.includes("##vso[task.setvariable variable=FlakyCandidates;isOutput=true]1"),
  );
  const snapshot: PoolReport = {
    version: 1,
    generatedAt: new Date().toISOString(),
    plan: { id: 7, name: "Pool", url: "https://example.test/plan" },
    layers: DEFAULT_LAYERS,
    created: 0,
    notes: [],
    stories: [
      {
        id: 4312,
        title: "Orders",
        type: "User Story",
        state: "Active",
        parent: "Feature 4300: Orders",
        url: "https://example.test/4312",
        hasCriteria: true,
        gaps: [],
        created: {},
        coverage: Object.fromEntries(DEFAULT_LAYERS.map((layer) => [layer.id, 1])),
      },
    ],
  };
  clean = true;
  const passedQuality = await pipelineQualityTask(adoContext(), snapshot);
  const qualityJson = JSON.parse(fs.readFileSync(path.join(tmp, "StrideAIQuality", "strideai-quality.json"), "utf8")) as {
    gate: { status: string };
    tables: { columns: string[]; rows: { cells: unknown[] }[] }[];
  };
  check(
    "quality task: complete clean evidence publishes actual passed JSON, summary and gate outputs",
    passedQuality.result === "Succeeded" &&
      qualityJson.gate.status === "passed" &&
      qualityJson.tables.every((table) => table.rows.every((row) => row.cells.length === table.columns.length)) &&
      fs.existsSync(path.join(tmp, "StrideAIQuality", "strideai-quality.md")) &&
      lines.some((line) => line.includes("artifactname=StrideAIQuality")),
  );
  continuation = true;
  check(
    "quality task: even a short result page cannot pass when Azure DevOps declares a continuation token",
    (await pipelineQualityTask(adoContext(), snapshot)).result === "Failed",
  );
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(failures ? `\n${failures} failing` : "\nall passed");
  process.exit(failures ? 1 : 0);
})();
