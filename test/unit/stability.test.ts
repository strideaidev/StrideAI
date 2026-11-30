// Regressions from 0.85: WIQL that Azure DevOps refuses, role workspace inputs that only failed inside the tool, raw
// Azure DevOps errors on the page, a burnup error that stopped the Manager outlook, and charts drawn wider than their card
// under StrideAI's zoom.
import * as fs from "fs";
import * as path from "path";
import { executeTool, TOOLS, WRITE_TOOLS } from "../../src/assistant/agent";
import type { AgentContext, ToolContext } from "../../src/assistant/toolkit";
import { wiqlList } from "../../src/assistant/toolkit";
import { layoutWidth, pointerX, zoomOf } from "../../src/chat/charts";
import { t } from "../../src/i18n";
import { friendlyError } from "../../src/chat/friendlyError";
import type { AdoProject } from "../../src/platform/ado";
import { wiqlProblem } from "../../src/platform/ado/queries";
import { epicForecast, portfolioTools } from "../../src/features/portfolio/toolsPortfolio";
import { parseIds, roleArgs, roleFields, unmappedRequired } from "../../src/features/rolePacks/inputs";
import { ROLE_TOOL_FEATURES } from "../../src/features/rolePacks/tools";
import { isRoleReport } from "../../src/features/rolePacks/report";

(globalThis as any).document ??= { documentElement: { lang: "en" } };

let failures = 0;
function check(name: string, condition: unknown, detail?: unknown) {
  if (condition) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail).slice(0, 900));
  }
}

const project: AdoProject = { id: "p1", name: "Shop", collectionUri: "https://dev.azure.com/contoso/" };
const baseCtx: AgentContext = {
  project,
  instructions: { general: "", perType: {} },
  userName: "Ada Tester",
  userId: "ada",
  uiLanguage: "en",
  contentLanguage: "",
};
const response = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

// ---------- WIQL shape ----------
const SRC = path.join(__dirname, "../../src");
const sources = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sources(full);
    return /\.tsx?$/.test(entry.name) ? [full] : [];
  });
const topQueries = sources(SRC).filter((file) => /["'`]\s*SELECT\s+TOP\b/i.test(fs.readFileSync(file, "utf8")));
check("wiql: no query in the code starts with SELECT TOP (WIQL has no TOP; TF51006 «101»)", !topQueries.length, topQueries);

check(
  "wiql: SELECT TOP is refused before it reaches Azure DevOps",
  /TOP/.test(wiqlProblem("SELECT TOP 101 [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project") || ""),
);
check("wiql: a missing FROM is caught", !!wiqlProblem("SELECT [System.Id] WHERE [System.Id] = 1"));
check("wiql: an empty IN () is caught", !!wiqlProblem("SELECT [System.Id] FROM WorkItems WHERE [System.State] IN ()"));
check("wiql: an unclosed quote is caught", !!wiqlProblem("SELECT [System.Id] FROM WorkItems WHERE [System.Title] = 'x"));
check("wiql: unbalanced brackets are caught", !!wiqlProblem("SELECT [System.Id FROM WorkItems"));
check(
  "wiql: ordinary queries pass, including quotes, parentheses inside values, and links queries",
  [
    "SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project AND [System.Title] CONTAINS 'it''s (draft' ORDER BY [System.Id]",
    "SELECT [System.Id] FROM WorkItemLinks WHERE ([Source].[System.Id] IN (1,2)) MODE (Recursive)",
    "select [System.Id]\nfrom workitems\nwhere [System.Id] in (101)",
  ].every((query) => wiqlProblem(query) === undefined),
);
check(
  "wiql: an empty value list stays valid WIQL",
  wiqlList([]) === "('')" && wiqlProblem(`SELECT [System.Id] FROM WorkItems WHERE [System.State] NOT IN ${wiqlList([])}`) === undefined,
);
check("wiql: value lists escape quotes and drop blanks", wiqlList(["Won't fix", ""]) === "('Won''t fix')");

// ---------- Every read tool sends WIQL that Azure DevOps can parse ----------
async function sweepWiql() {
  const previousFetch = globalThis.fetch;
  const sent: { tool: string; query: string }[] = [];
  let current = "";
  const item = (id: number) => ({
    id,
    rev: 1,
    url: `https://dev.azure.com/contoso/_apis/wit/workItems/${id}`,
    fields: {
      "System.Id": id,
      "System.Title": `Item ${id}`,
      "System.WorkItemType": id % 2 ? "User Story" : "Feature",
      "System.State": "Active",
      "System.TeamProject": "Shop",
      "System.AreaPath": "Shop",
      "System.IterationPath": "Shop\\Sprint 1",
      "System.CreatedDate": "2026-11-01T00:00:00Z",
      "System.ChangedDate": "2026-11-20T00:00:00Z",
    },
    relations: [],
  });
  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (/\/wiql$/i.test(url.pathname)) {
      const body = JSON.parse(String(init?.body || "{}")) as { query?: string };
      sent.push({ tool: current, query: String(body.query || "") });
      return response({ queryType: "flat", workItems: [{ id: 101 }, { id: 102 }] });
    }
    if (/\/wit\/workitems$/i.test(url.pathname) || /workitemsbatch$/i.test(url.pathname)) {
      const ids = (url.searchParams.get("ids") || "101,102").split(",").map(Number).filter(Boolean);
      return response({ count: ids.length, value: ids.map(item) });
    }
    const one = /\/wit\/workitems\/(\d+)$/i.exec(url.pathname);
    if (one) return response(item(Number(one[1])));
    // Enough of a project for tools to get past their setup: one team, its areas, sprints, and the Agile states.
    if (/\/projects\/[^/]+\/teams$/i.test(url.pathname) || /\/_apis\/teams$/i.test(url.pathname))
      return response({ count: 1, value: [{ id: "t1", name: "Shop Team" }] });
    if (/teamfieldvalues$/i.test(url.pathname))
      return response({
        field: { referenceName: "System.AreaPath" },
        defaultValue: "Shop",
        values: [{ value: "Shop", includeChildren: true }],
      });
    if (/teamsettings\/iterations$/i.test(url.pathname))
      return response({
        count: 2,
        value: [
          {
            id: "i1",
            name: "Sprint 1",
            path: "Shop\\Sprint 1",
            attributes: { startDate: "2026-11-01T00:00:00Z", finishDate: "2026-11-14T00:00:00Z", timeFrame: "past" },
          },
          {
            id: "i2",
            name: "Sprint 2",
            path: "Shop\\Sprint 2",
            attributes: { startDate: "2026-11-17T00:00:00Z", finishDate: "2026-12-01T00:00:00Z", timeFrame: "current" },
          },
        ],
      });
    if (/\/wit\/workitemtypes$/i.test(url.pathname))
      return response({
        count: 3,
        value: ["Epic", "Feature", "User Story", "Task", "Bug"].map((name) => ({
          name,
          referenceName: name,
          states: [
            { name: "New", category: "Proposed" },
            { name: "Active", category: "InProgress" },
            { name: "Closed", category: "Completed" },
            { name: "Removed", category: "Removed" },
          ],
        })),
      });
    return response({ count: 0, value: [] });
  };
  const ctx: AgentContext = { ...baseCtx };
  const args = (name: string): Record<string, unknown> => {
    const parameters = TOOLS.find((tool) => tool.function.name === name)?.function.parameters as
      { properties?: Record<string, unknown> } | undefined;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(parameters?.properties || {})) {
      if (/^(ids|featureIds|workItemIds)$/.test(key)) out[key] = [101, 102];
      else if (/^(id|rootId|storyId|featureId|workItemId|parentId)$/.test(key)) out[key] = 101;
      else if (key === "pipeline") out[key] = "7";
      else if (key === "pi") out[key] = "current";
    }
    return out;
  };
  const readOnly = TOOLS.map((tool) => tool.function.name).filter((name) => !WRITE_TOOLS.has(name));
  for (const name of readOnly) {
    current = name;
    const timeout = new Promise<string>((resolve) => setTimeout(() => resolve("timeout"), 3000));
    await Promise.race([executeTool(ctx, name, args(name)), timeout]).catch(() => undefined);
  }
  globalThis.fetch = previousFetch;
  const bad = sent.flatMap((entry) => {
    const problem = wiqlProblem(entry.query);
    return problem ? [{ tool: entry.tool, problem, query: entry.query.slice(0, 200) }] : [];
  });
  if (process.env.SWEEP_DEBUG) console.log([...new Set(sent.map((entry) => entry.tool))].join(" "));
  check(`wiql sweep: tools sent queries (${sent.length} from ${new Set(sent.map((entry) => entry.tool)).size} tools)`, sent.length > 20);
  check("wiql sweep: every query a read tool sends has a shape Azure DevOps accepts", !bad.length, bad);
  for (const tool of ["get_test_pool", "triage_bugs"])
    check(
      `wiql sweep: ${tool} (QA tabs) queries without TOP`,
      sent.some((entry) => entry.tool === tool) && !bad.some((entry) => entry.tool === tool),
    );
}

// ---------- Role workspace inputs ----------
function roleInputs() {
  const readRoleTools = Object.keys(ROLE_TOOL_FEATURES).filter((name) => !WRITE_TOOLS.has(name));
  const unmapped = readRoleTools.flatMap((name) => unmappedRequired(name).map((param) => `${name}.${param}`));
  check("role inputs: every required input of every role analysis has a field in the workspace", !unmapped.length, unmapped);

  check("role inputs: QA insights marks the pipeline as required", roleFields("get_quality_insights").pipeline === "required");
  check("role inputs: QA quality offers the steward pipeline as optional", roleFields("get_test_pool").pipeline === "optional");
  check("role inputs: the work item field is hidden where the analysis takes no IDs", !roleFields("get_quality_insights").ids);
  check(
    "role inputs: one-ID analyses ask for exactly one",
    roleFields("review_acceptance").oneId === true && roleFields("create_exploratory_charter").ids === "required",
  );
  check("role inputs: RTE analyses ask for a PI", roleFields("get_pi_readiness").pi === "optional");

  const empty = { ids: "", pipeline: "", pi: "" };
  const noPipeline = roleArgs("get_quality_insights", empty);
  check(
    "role inputs: a missing pipeline is caught on the page with a translated sentence, not 'pipeline' is required",
    "problem" in noPipeline && noPipeline.problem === "rolesNeedPipeline" && !/'pipeline'/.test(t(noPipeline.problem)),
    noPipeline,
  );
  const withPipeline = roleArgs("get_quality_insights", { ...empty, pipeline: " CI " });
  check(
    "role inputs: a typed pipeline is passed trimmed",
    "args" in withPipeline && withPipeline.args.pipeline === "CI" && !("ids" in withPipeline.args),
    withPipeline,
  );
  check(
    "role inputs: the steward pipeline goes to get_test_pool's own parameter",
    (() => {
      const result = roleArgs("get_test_pool", { ...empty, pipeline: "Steward" });
      return "args" in result && result.args.stewardPipeline === "Steward" && !("pipeline" in result.args);
    })(),
  );
  const features = roleArgs("get_release_readiness", { ...empty, ids: "#12, 13;13" });
  check(
    "role inputs: IDs go to the parameter the analysis takes, once each",
    "args" in features && JSON.stringify(features.args.featureIds) === "[12,13]" && !("ids" in features.args),
    features,
  );
  const two = roleArgs("review_acceptance", { ...empty, ids: "1 2" });
  check("role inputs: two IDs for a one-ID analysis are refused", "problem" in two && two.problem === "rolesNeedOneId");
  const fromAction = roleArgs("review_acceptance", { ...empty, ids: "1 2" }, { id: 9 });
  check("role inputs: an action's own ID wins over the typed IDs", "args" in fromAction && fromAction.args.id === 9, fromAction);
  const outcomes = roleArgs("get_feature_outcomes", empty);
  check("role inputs: analyses that need IDs say so", "problem" in outcomes && outcomes.problem === "rolesNeedIds");
  check("role inputs: bad IDs are caught", parseIds("12, abc") === undefined && parseIds("0") === undefined && parseIds("") !== undefined);
  check(
    "role inputs: more than 200 IDs are refused",
    parseIds(Array.from({ length: 201 }, (_, index) => index + 1).join(",")) === undefined,
  );
  for (const name of readRoleTools) {
    const fields = roleFields(name);
    const form = {
      ids: fields.ids ? (fields.oneId ? "101" : "101, 102") : "",
      pipeline: fields.pipeline ? "CI" : "",
      pi: fields.pi ? "current" : "",
    };
    const result = roleArgs(name, form);
    if (!("args" in result)) check(`role inputs: ${name} runs once its fields are filled`, false, result);
  }
  check("role inputs: every role analysis runs once its fields are filled", true);
}

// ---------- Friendly errors ----------
function friendlyErrors() {
  const query = friendlyError(
    new Error("Azure DevOps request failed (400): TF51006: The query statement is missing a FROM clause. The error is caused by «101»."),
  );
  check(
    "errors: a refused query becomes a plain sentence, with the original kept as detail",
    query.key === "errorQuery" && /TF51006/.test(query.detail),
  );
  check("errors: no access", friendlyError(new Error("Azure DevOps request failed (403): TF401019: nope")).key === "errorAccess");
  check("errors: not found", friendlyError(new Error("Azure DevOps request failed (404): gone")).key === "errorNotFound");
  check("errors: busy", friendlyError(new Error("Azure DevOps request failed (503): later")).key === "errorBusy");
  const tool = friendlyError(new Error("get_burnup: There isn't enough history for a burnup yet."));
  check("errors: a tool name in front is dropped", !tool.key && tool.text === "There isn't enough history for a burnup yet.", tool);
  const own = friendlyError(new Error("Choose a pipeline for this analysis."));
  check(
    "errors: StrideAI's own sentences stay as they are",
    !own.key && own.text === "Choose a pipeline for this analysis." && !own.detail,
  );
  check(
    "errors: every sentence is translated",
    (["errorQuery", "errorAccess", "errorNotFound", "errorBusy", "errorDetails"] as const).every((key) => t(key) && t(key) !== key),
  );
}

// ---------- Manager: a young epic doesn't stop the outlook ----------
async function youngEpics() {
  const ctx = (burnup: (id: number) => unknown): ToolContext => ({
    ...baseCtx,
    runTool: async (name, args) => (name === "get_burnup" ? JSON.stringify(burnup(Number(args.rootId))) : "{}"),
  });
  const young = await epicForecast(
    ctx(() => ({
      error: "There isn't enough history for a burnup yet.",
      notEnoughHistory: true,
      unit: "items",
      current: { date: "2026-11-30", scope: 8, done: 3 },
    })),
    101,
  );
  check(
    "outlook: a young epic gets a plain line with today's numbers instead of an error",
    typeof young.error === "string" && /a week/.test(young.error) && /3 of 8 items/.test(young.error),
    young,
  );
  const thrown = await epicForecast({ ...baseCtx, runTool: async () => Promise.reject(new Error("boom")) }, 5);
  check("outlook: a failing burnup becomes a line for that epic", typeof thrown.error === "string" && /boom/.test(thrown.error));
  const fine = await epicForecast(
    ctx(() => ({ forecast: { forecastDate: "2027-01-10", range: {} } })),
    7,
  );
  check("outlook: a normal forecast passes through", fine.forecastDate === "2027-01-10");

  const previousFetch = globalThis.fetch;
  globalThis.fetch = async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    if (/\/wiql$/i.test(url.pathname)) return response({ workItems: [{ id: 101 }, { id: 102 }] });
    if (/\/wit\/workitems$/i.test(url.pathname))
      return response({
        value: [101, 102].map((id) => ({ id, rev: 1, url: "", fields: { "System.Id": id, "System.Title": `Epic ${id}` } })),
      });
    return response({ value: [] });
  };
  try {
    const report = await portfolioTools.run(
      ctx((id) =>
        id === 101
          ? { error: "There isn't enough history for a burnup yet.", notEnoughHistory: true, current: { scope: 4, done: 1 } }
          : { forecast: { forecastDate: "2027-02-01", range: { early: "2027-01-20", late: "2027-02-15" }, sampledFrom: "2026-10-01" } },
      ),
      "get_delivery_outlook",
      {},
    );
    check(
      "outlook: the Manager report renders with one young epic and one forecast",
      isRoleReport(report) &&
        report.tables[0].rows.length === 2 &&
        report.tables[0].rows.some((row) => /a week/.test(String(row.cells[5]))),
      report,
    );
  } catch (error) {
    check("outlook: the Manager report renders with one young epic and one forecast", false, String(error));
  } finally {
    globalThis.fetch = previousFetch;
  }
}

// ---------- Zoom ----------
function zoomMath() {
  // At 125% CSS zoom a 400px wide box measures 500px on screen; the chart must still be drawn 400px wide.
  const box = {
    clientWidth: 400,
    offsetWidth: 400,
    getBoundingClientRect: () => ({ left: 100, width: 500, top: 0, height: 100 }),
  };
  const HTMLElementStub = function () {} as unknown as typeof HTMLElement;
  Object.setPrototypeOf(box, HTMLElementStub.prototype);
  (globalThis as any).HTMLElement = HTMLElementStub;
  check("zoom: charts take the layout width, not the zoomed one", layoutWidth(box as unknown as HTMLElement) === 400);
  check("zoom: the zoom factor is read from the element", Math.abs(zoomOf(box as unknown as Element) - 1.25) < 1e-9);
  check("zoom: pointer positions map back to layout pixels", pointerX({ clientX: 350 }, box as unknown as Element, 400) === 200);
  const css = fs.readFileSync(path.join(SRC, "style.css"), "utf8");
  const rigid = css.match(/minmax\(\d+px, 1fr\)/g) || [];
  check("zoom: no grid column forces a minimum wider than its container", !rigid.length, rigid.slice(0, 5));
}

void (async () => {
  await sweepWiql();
  roleInputs();
  friendlyErrors();
  await youngEpics();
  zoomMath();
  if (failures) {
    console.log(`\n${failures} failed`);
    process.exit(1);
  }
  console.log("\nall passed");
})();
