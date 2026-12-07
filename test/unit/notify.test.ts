// Dashboards and alerts: widgets land below what is on a team dashboard and match the sizes the manifest offers, the
// alert filters Azure DevOps gets, that StrideAI only changes alerts it made, that neither feature runs while it is off,
// that a team is found by its ID as widget settings keep it, and that every text exists in every language.
import { readFileSync } from "fs";
import { join } from "path";
import { executeTool, WRITE_TOOLS } from "../../src/assistant/agent";
import { findTeam } from "../../src/assistant/toolkit";
import { setLanguage } from "../../src/i18n";
import { DEFAULT_FEATURES, normalizeFeatures } from "../../src/features/switchboard/features";
import {
  addWidgets,
  DASHBOARD_COLUMNS,
  DASHBOARD_DESCRIPTION_MAX,
  DASHBOARD_NAME_MAX,
  dashboardFields,
  layoutWidgets,
  nextFreeRow,
} from "../../src/platform/ado/dashboards";
import { ALERT_PREFIX, removeAlert, setAlertEnabled, subscriptionBody } from "../../src/platform/ado/notifications";
import { buildAlert, BUILD_COMPLETED, WORK_ITEM_CHANGED } from "../../src/features/alerts/alerts";
import { markdownWidget, strideWidget, WIDGET_SIZES } from "../../src/features/dashboards/catalog";
import { findReview, partAvailable, REVIEW_PARTS } from "../../src/features/dashboards/sprintReview";
import dashEn from "../../src/features/dashboards/text.en";
import { DASHBOARD_TEXT_TRANSLATIONS } from "../../src/features/dashboards/text.translations";
import alertEn from "../../src/features/alerts/text.en";
import { ALERT_TEXT_TRANSLATIONS } from "../../src/features/alerts/text.translations";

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

const root = join(__dirname, "../..");
const project = { id: "p1", name: "Shop", collectionUri: "https://dev.azure.com/contoso/" };
const team = { id: "t-web", name: "Web" };

// ---- Layout ----
{
  // Azure DevOps refuses names over 32 and descriptions over 128 characters (seen live on 0.96.0).
  const long = dashboardFields("x".repeat(100), "word ".repeat(60));
  check("dashboard: name fits Azure DevOps", long.name.length <= DASHBOARD_NAME_MAX, long.name.length);
  check("dashboard: description fits Azure DevOps", long.description.length <= DASHBOARD_DESCRIPTION_MAX, long.description.length);
  check("dashboard: a cut description ends at a word with an ellipsis", /word…$/.test(long.description), long.description);
  check("dashboard: short values stay as they are", dashboardFields(" Sprint review ", "Hint").name === "Sprint review");
  for (const [language, table] of [["en", dashEn], ...Object.entries(DASHBOARD_TEXT_TRANSLATIONS)] as [string, Record<string, string>][]) {
    const fields = dashboardFields(table.reviewName || "", table.reviewHint || "");
    check(`dashboard: ${language} Sprint review name is not cut`, fields.name === (table.reviewName || "").trim(), table.reviewName);
    check(`dashboard: ${language} Sprint review description fits`, fields.description.length <= DASHBOARD_DESCRIPTION_MAX);
  }
}
check("layout: an empty dashboard starts at row 1", nextFreeRow([]) === 1);
check(
  "layout: new widgets go under the lowest one",
  nextFreeRow([
    { position: { row: 1, column: 1 }, size: { rowSpan: 2, columnSpan: 2 } },
    { position: { row: 2, column: 3 }, size: { rowSpan: 3, columnSpan: 2 } },
  ]) === 5,
);
const placed = layoutWidgets(
  [
    { columnSpan: 4, rowSpan: 3 },
    { columnSpan: 3, rowSpan: 2 },
    { columnSpan: 2, rowSpan: 2 },
    { columnSpan: 8, rowSpan: 1 },
  ],
  5,
);
check(
  "layout: left to right, wrapping at the dashboard's width",
  JSON.stringify(placed) ===
    JSON.stringify([
      { row: 5, column: 1 },
      { row: 5, column: 5 },
      { row: 8, column: 1 },
      { row: 10, column: 1 },
    ]),
  placed,
);
check("layout: eight columns", DASHBOARD_COLUMNS === 8);

// ---- Sizes match the manifest ----
const manifest = JSON.parse(readFileSync(join(root, "vss-extension.json"), "utf8")) as {
  contributions: { id: string; properties?: { supportedSizes?: { rowSpan: number; columnSpan: number }[] } }[];
};
for (const [kind, sizes] of Object.entries(WIDGET_SIZES)) {
  const contribution = manifest.contributions.find((item) => item.id === `strideai-widget-${kind}`);
  const offered = contribution?.properties?.supportedSizes || [];
  const missing = sizes.filter((size) => !offered.some((item) => item.rowSpan === size.rowSpan && item.columnSpan === size.columnSpan));
  check(`sizes: every ${kind} size is one the manifest offers`, contribution && !missing.length, missing);
}
const visual = strideWidget("visual", "Burnup", { boardId: "b1", pinId: "p1" });
check(
  "widget: a StrideAI widget carries its settings as text and its default size",
  /-widget-visual$/.test(visual.contributionId) &&
    JSON.parse(visual.settings || "{}").pinId === "p1" &&
    visual.size.columnSpan === WIDGET_SIZES.visual[0].columnSpan,
  visual,
);
check(
  "widget: a size the widget doesn't offer falls back to its default",
  strideWidget("goal", "Goal", {}, { columnSpan: 7, rowSpan: 7 }).size.columnSpan === WIDGET_SIZES.goal[0].columnSpan &&
    strideWidget("goal", "Goal", {}).settings === null,
);
check("widget: notes are a Markdown widget", /MarkdownWidget$/.test(markdownWidget("Notes", "## Hi").contributionId));

// ---- Sprint review ----
check(
  "review: finds an existing one by name",
  findReview([
    { id: "d1", name: "Overview" },
    { id: "d2", name: "Sprint review" },
  ])?.id === "d2",
);
check("review: no review, nothing found", findReview([{ id: "d1", name: "Overview" }]) === undefined);
check(
  "review: parts whose feature is off are not offered",
  !partAvailable("capacity", { ...DEFAULT_FEATURES, capacity: false }) &&
    partAvailable("burnup", DEFAULT_FEATURES) &&
    REVIEW_PARTS.includes("notes"),
);

// ---- Alert filters ----
const areas = [
  { value: "Shop\\Web", includeChildren: true },
  { value: "Shop\\Shared", includeChildren: false },
];
const blocked = buildAlert({ kind: "state", team, state: "Blocked" }, areas);
check(
  "alert: state change in the team's areas, not my own",
  blocked.eventType === WORK_ITEM_CHANGED &&
    JSON.stringify(blocked.clauses) ===
      JSON.stringify([
        { fieldName: "State", operator: "Changes to", value: "Blocked" },
        { logicalOperator: "And", fieldName: "Area Path", operator: "Under", value: "Shop\\Web" },
        { logicalOperator: "Or", fieldName: "Area Path", operator: "=", value: "Shop\\Shared" },
        { logicalOperator: "And", fieldName: "Authorized As", operator: "<>", value: "[Me]" },
      ]) &&
    JSON.stringify(blocked.groups) === JSON.stringify([{ start: 2, end: 3 }]) &&
    blocked.description === "An item in Web moves to Blocked",
  blocked,
);
const bug = buildAlert({ kind: "bug", team, priority: 1 }, [areas[0]]);
check(
  "alert: a new priority 1 bug, one area needs no brackets",
  bug.clauses.some((clause) => clause.fieldName === "State" && clause.operator === "Changes from" && clause.value === "") &&
    bug.clauses.some((clause) => clause.fieldName === "Priority" && clause.value === "1") &&
    !bug.groups?.length,
  bug,
);
check(
  "alert: a priority outside 1 to 4 is ignored",
  !buildAlert({ kind: "bug", team, priority: 9 }).clauses.some((clause) => clause.fieldName === "Priority"),
);
const failedBuild = buildAlert({ kind: "pipeline", pipeline: " Shop CI " });
check(
  "alert: a failed pipeline by name",
  failedBuild.eventType === BUILD_COMPLETED && failedBuild.clauses[1].value === "Shop CI" && failedBuild.clauses[0].value === "Failed",
);
let refused = false;
try {
  buildAlert({ kind: "state", team, state: "  " });
} catch {
  refused = true;
}
check("alert: an empty state is refused", refused);
const body = subscriptionBody(project, blocked) as any;
check(
  "subscription: numbered clauses, the first without an operator, brackets at level 0, scoped to the project, email to me",
  body.description === `${ALERT_PREFIX}An item in Web moves to Blocked` &&
    body.filter.criteria.clauses[0].logicalOperator === undefined &&
    body.filter.criteria.clauses.map((clause: any) => clause.index).join() === "1,2,3,4" &&
    body.filter.criteria.groups[0].level === 0 &&
    body.scope.id === "p1" &&
    body.channel.type === "User",
  body,
);
const follow = subscriptionBody(project, { kind: "follow", description: "Following #7 Login", workItemId: 7 }) as any;
check("subscription: a follow is an artifact subscription", follow.filter.type === "Artifact" && follow.filter.artifactId === "7");

// ---- Read-only and own-only ----
const dashboardsSource = readFileSync(join(root, "src/platform/ado/dashboards.ts"), "utf8");
check("dashboards: never removes or rewrites a dashboard or widget", !/"(DELETE|PATCH|PUT)"/.test(dashboardsSource));

const calls: { url: string; method: string; body?: string }[] = [];
const subscriptions: Record<string, any> = {
  "11": { id: "11", description: `${ALERT_PREFIX}Pipeline Shop CI fails`, status: "enabled" },
  "12": { id: "12", description: "My own alert", status: "enabled" },
};
(globalThis as any).fetch = async (url: string, init: RequestInit = {}) => {
  const json = (value: unknown, code = 200) => new Response(JSON.stringify(value), { status: code });
  const method = init.method || "GET";
  calls.push({ url, method, body: init.body ? String(init.body) : undefined });
  const subscription = /_apis\/notification\/subscriptions\/(\w+)/.exec(url);
  if (subscription) {
    const found = subscriptions[subscription[1]];
    if (!found) return json({ message: "not found" }, 404);
    if (method === "PATCH") return json({ ...found, ...JSON.parse(String(init.body)) });
    if (method === "DELETE") return new Response(null, { status: 204 });
    return json(found);
  }
  if (url.includes("/teams?")) return json({ value: [team, { id: "t-api", name: "API" }] });
  if (/_apis\/dashboard\/dashboards\/d1\/widgets/.test(url)) return json({ id: `w${calls.length}` });
  if (/_apis\/dashboard\/dashboards\/d1\?/.test(url))
    return json({
      id: "d1",
      name: "Overview",
      widgets: [{ id: "w0", position: { row: 1, column: 1 }, size: { rowSpan: 3, columnSpan: 4 } }],
    });
  return json({ message: `unexpected ${url}` }, 404);
};

(async () => {
  let notOurs = "";
  try {
    await removeAlert(project, "12");
  } catch (error) {
    notOurs = String(error);
  }
  check(
    "alerts: an alert StrideAI didn't make is never removed",
    /only changes alerts it created/.test(notOurs) && !calls.some((call) => call.method === "DELETE"),
  );
  const paused = await setAlertEnabled(project, "11", false);
  check(
    "alerts: StrideAI's own alert turns off",
    !paused.enabled && calls.some((call) => call.method === "PATCH" && call.body === '{"status":"disabled"}'),
  );
  await removeAlert(project, "11");
  check(
    "alerts: and is removed",
    calls.some((call) => call.method === "DELETE" && /subscriptions\/11\?/.test(call.url)),
  );
  let badId = "";
  try {
    await removeAlert(project, "../x");
  } catch (error) {
    badId = String(error);
  }
  check("alerts: an ID that is not one is refused before any call", /not an alert ID/.test(badId));

  calls.length = 0;
  const added = await addWidgets(project, team, "d1", [visual, markdownWidget("Notes", "x")]);
  const posts = calls.filter((call) => call.method === "POST").map((call) => JSON.parse(call.body || "{}"));
  check(
    "dashboards: each widget is its own add, placed under what is there",
    added === 2 &&
      posts.length === 2 &&
      posts[0].position.row === 4 &&
      posts[0].position.column === 1 &&
      posts[1].position.row === 4 &&
      posts[1].position.column === 5 &&
      /dev\.azure\.com\/contoso\/p1\/t-web\/_apis\/dashboard\/dashboards\/d1\/widgets/.test(calls[1].url),
    { posts, urls: calls.map((call) => call.url) },
  );

  check("team: found by ID, as widget settings keep it", (await findTeam(project, "t-api")).name === "API");
  check("team: and still by name", (await findTeam(project, "web")).id === "t-web");

  // ---- Switches ----
  check(
    "features: both on by default and only off when turned off under the current defaults",
    DEFAULT_FEATURES.dashboards &&
      DEFAULT_FEATURES.alerts &&
      normalizeFeatures({ defaults: 2, dashboards: false } as any).dashboards === false &&
      normalizeFeatures({ dashboards: false } as any).dashboards === true &&
      normalizeFeatures({ defaults: 2, alerts: "no" } as any).alerts === true,
  );
  check(
    "tools: adding to a dashboard and creating an alert need the approval card",
    WRITE_TOOLS.has("add_to_dashboard") && WRITE_TOOLS.has("create_alert"),
  );
  check("tools: listing alerts doesn't", !WRITE_TOOLS.has("list_alerts"));
  const ctx: any = {
    project,
    features: { ...DEFAULT_FEATURES, dashboards: false, alerts: false },
    instructions: { general: "", perType: {} },
    uiLanguage: "en",
    contentLanguage: "",
    fields: {},
  };
  calls.length = 0;
  const off = await executeTool(ctx, "create_alert", { kind: "pipeline", pipeline: "Shop CI" });
  check("tools: create_alert does nothing while alerts are off", /turned off/.test(off) && !calls.length, off);
  const offList = await executeTool(ctx, "list_alerts", {});
  check("tools: list_alerts too", /turned off/.test(offList) && !calls.length, offList);
  const offDash = await executeTool(ctx, "add_to_dashboard", { widget: "goal" });
  check("tools: add_to_dashboard too", /turned off/.test(offDash) && !calls.length, offDash);

  // ---- Every text in every language ----
  for (const [name, en, translations] of [
    ["dashboards", dashEn, DASHBOARD_TEXT_TRANSLATIONS],
    ["alerts", alertEn, ALERT_TEXT_TRANSLATIONS],
  ] as const) {
    const languages = Object.entries(translations as Record<string, Record<string, string>>);
    check(`${name}: twelve languages besides English`, languages.length === 12);
    for (const [language, text] of languages) {
      const keys = Object.keys(en);
      const missing = keys.filter((key) => !text[key]);
      const lostVars = keys.filter((key) => {
        const wanted = ((en as Record<string, string>)[key].match(/\{\w+\}/g) || []).sort().join();
        return ((text[key] || "").match(/\{\w+\}/g) || []).sort().join() !== wanted;
      });
      check(`${name}: ${language} has every text with the same placeholders`, !missing.length && !lostVars.length, { missing, lostVars });
    }
  }

  console.log(failures ? `\n${failures} failed` : "\nall passed");
  process.exit(failures ? 1 : 0);
})();
