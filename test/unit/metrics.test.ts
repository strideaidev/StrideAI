import { executeTool, fitOutput } from "../../src/assistant/agent";
import {
  aggregate,
  burnupForecast,
  evaluateFormula,
  flowStates,
  flowSummary,
  formulaNames,
  missingHistory,
  snapshotDates,
  toneFor,
} from "../../src/features/metrics/metrics";
import { wiqlAsOf } from "../../src/features/metrics/toolsMetrics";
import { resetAnalyticsState } from "../../src/platform/ado/analytics";
import { flowMetrics } from "../../src/features/metrics/insights";

(globalThis as any).window = globalThis;
(globalThis as any).DOMParser = class {
  parseFromString(text: string) {
    return { body: { textContent: text.replace(/<[^>]+>/g, "") } };
  }
};
const storage = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => storage.get(k) ?? null,
  setItem: (k: string, v: string) => storage.set(k, v),
  removeItem: (k: string) => storage.delete(k),
};

// The sample items below have fixed dates and several charts count back from today, so this suite's clock starts on a
// fixed day; on a real clock the items slide out of the charts' range as the weeks pass.
const RealDate = Date;
const clockShift = RealDate.parse("2026-12-01T12:00:00Z") - RealDate.now();
(globalThis as any).Date = class extends RealDate {
  constructor(...args: unknown[]) {
    super(...((args.length ? args : [RealDate.now() + clockShift]) as [number]));
  }
  static now() {
    return RealDate.now() + clockShift;
  }
};

let failures = 0;
function check(name: string, condition: unknown, detail?: unknown) {
  if (condition) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail));
  }
}
const throws = (task: () => unknown) => {
  try {
    task();
    return false;
  } catch {
    return true;
  }
};

(async () => {
  // Formulas: arithmetic only, no eval.
  check(
    "formula: precedence and parentheses",
    evaluateFormula("a + b * 2", { a: 1, b: 3 }) === 7 && evaluateFormula("(a + b) * 2", { a: 1, b: 3 }) === 8,
  );
  check("formula: ratio", evaluateFormula("bugs / stories", { bugs: 5, stories: 20 }) === 0.25);
  check("formula: unary minus and decimals", evaluateFormula("-a + 0.5", { a: 2 }) === -1.5);
  check("formula: division by zero is no value", evaluateFormula("a / b", { a: 1, b: 0 }) === undefined);
  check("formula: a missing value is no value", evaluateFormula("a + b", { a: 1, b: undefined }) === undefined);
  check(
    "formula: unknown names are rejected",
    throws(() => evaluateFormula("a + c", { a: 1 })),
  );
  check(
    "formula: code is rejected",
    throws(() => evaluateFormula("alert(1)", { alert: 1 })) &&
      throws(() => evaluateFormula("a; b", { a: 1, b: 1 })) &&
      throws(() => evaluateFormula("a[0]", { a: 1 })),
  );
  check(
    "formula: unbalanced parentheses are rejected",
    throws(() => evaluateFormula("(a + 1", { a: 1 })) && throws(() => evaluateFormula("a + 1)", { a: 1 })),
  );
  check(
    "formula: too long is rejected",
    throws(() => evaluateFormula("a+".repeat(150) + "a", { a: 1 })),
  );
  check("formula: names", JSON.stringify(formulaNames("done / (done + open) * 100").sort()) === JSON.stringify(["done", "open"]));

  check(
    "aggregates",
    aggregate("sum", [1, 2, 3]) === 6 &&
      aggregate("average", [1, 2, 3]) === 2 &&
      aggregate("min", [4, 2]) === 2 &&
      aggregate("max", [4, 2]) === 4 &&
      aggregate("median", [1, 9, 3]) === 3 &&
      aggregate("count", [5, 5]) === 2,
  );
  check("aggregates of nothing", aggregate("sum", []) === 0 && aggregate("average", []) === undefined);
  const rules = [
    { op: ">" as const, value: 5, tone: "bad" as const },
    { op: ">" as const, value: 2, tone: "warning" as const },
    { op: "<=" as const, value: 2, tone: "good" as const },
  ];
  check(
    "color rules: first match wins",
    toneFor(7, rules) === "bad" &&
      toneFor(4, rules) === "warning" &&
      toneFor(2, rules) === "good" &&
      toneFor(undefined, rules) === undefined,
  );

  const weekly = snapshotDates("2026-08-16", "2026-11-08", 20);
  check(
    "snapshots end today and step by whole weeks",
    weekly[weekly.length - 1] === "2026-11-08" &&
      weekly.length <= 20 &&
      weekly.every((date, index) => !index || (Date.parse(date) - Date.parse(weekly[index - 1])) % (7 * 86400000) === 0),
    weekly,
  );
  const daily = snapshotDates("2026-10-25", "2026-11-08", 29);
  check("short ranges use days", daily.length === 15 && daily[0] === "2026-10-25");

  // Burnup forecast: 2 items a week, 10 left.
  const points = [0, 1, 2, 3, 4, 5, 6].map((week) => ({
    date: new Date(Date.parse("2026-09-27T00:00:00Z") + week * 7 * 86400000).toISOString().slice(0, 10),
    scope: 30,
    done: 8 + week * 2,
  }));
  const forecast: any = burnupForecast(points);
  check("burnup: pace per week", forecast.ratePerWeek === 2, forecast);
  check("burnup: forecast date from the pace", forecast.forecastDate === "2026-12-13" && forecast.remaining === 10, forecast.forecastDate);
  check("burnup: projection reaches the scope", forecast.projection[forecast.projection.length - 1].done === 30);
  // A chart over time is offered only when there is history to draw.
  const weekDates = ["2026-10-01", "2026-10-08", "2026-10-15", "2026-10-22"];
  const empty = missingHistory(weekDates, [0, 0, 0, 0], "burnup");
  check("history: an empty project says there isn't enough history", !!empty && /isn't enough history for a burnup/.test(empty), empty);
  const brandNew = missingHistory(weekDates, [0, 0, 0, 5], "cumulative flow diagram");
  check("history: items that exist on one date only aren't enough", !!brandNew && brandNew.includes("2026-10-22"), brandNew);
  const fewDays = missingHistory(["2026-10-20", "2026-10-22", "2026-10-24"], [3, 4, 5], "burnup");
  check("history: a few days aren't a week", !!fewDays, fewDays);
  check("history: two weeks of items can be drawn", missingHistory(weekDates, [0, 0, 4, 6], "burnup") === undefined);
  const growing: any = burnupForecast(points.map((point, index) => ({ ...point, scope: 30 + index })));
  check(
    "burnup: scope growth gives a later date",
    growing.scopePerWeek === 1 && growing.withScopeGrowth > growing.forecastDate && !growing.scopeOutpacesWork,
    growing,
  );
  const outpaced: any = burnupForecast(points.map((point, index) => ({ ...point, scope: 30 + index * 3 })));
  check("burnup: scope that outpaces work is flagged", outpaced.scopeOutpacesWork && !outpaced.withScopeGrowth);
  const stalled: any = burnupForecast(points.map((point) => ({ ...point, done: 8 })));
  check("burnup: no progress gives no date", !stalled.forecastDate && typeof stalled.error === "string");
  check("burnup: finished scope", (burnupForecast([{ date: "2026-11-01", scope: 5, done: 5 }]) as any).done === true);

  const categories: Record<string, string> = { New: "Proposed", Active: "InProgress", Resolved: "Resolved", Closed: "Completed" };
  const counts: Record<string, number>[] = [
    { New: 5, Active: 2, Closed: 0 },
    { New: 6, Active: 4, Resolved: 1, Closed: 2 },
    { New: 8, Active: 6, Resolved: 1, Closed: 4 },
  ];
  check(
    "cumulative flow: done at the bottom, new on top",
    JSON.stringify(flowStates(counts, (state) => categories[state])) === JSON.stringify(["Closed", "Resolved", "Active", "New"]),
  );
  const summary: any = flowSummary(["2026-10-25", "2026-11-01", "2026-11-08"], counts, (state) => categories[state]);
  check(
    "cumulative flow: work in progress and rates",
    summary.inProgressStart === 2 && summary.inProgressNow === 7 && summary.addedPerWeek === 6 && summary.donePerWeek === 2,
    summary,
  );

  check(
    "ASOF is added at the end",
    wiqlAsOf("SELECT [System.Id] FROM WorkItems WHERE [System.State] = 'Active' ORDER BY [System.Id]", "2026-11-01").endsWith(
      "ORDER BY [System.Id] ASOF '2026-11-01T00:00:00Z'",
    ),
  );
  check(
    "an existing ASOF is replaced",
    (wiqlAsOf("SELECT [System.Id] FROM WorkItems ASOF '2026-01-01'", "2026-11-01").match(/ASOF/g) || []).length === 1,
  );
  check(
    "tree queries can't go back in time",
    throws(() => wiqlAsOf("SELECT [System.Id] FROM WorkItemLinks WHERE x MODE (Recursive)", "2026-11-01")),
  );

  // Flow metrics: scatter newest first, percentiles.
  const flow = flowMetrics(
    [1, 2, 3, 4, 5].map((id) => ({
      id,
      title: `Item ${id}`,
      type: "User Story",
      created: "2026-10-01T00:00:00Z",
      activated: "2026-10-10T00:00:00Z",
      closed: `2026-10-${10 + id * 2}T00:00:00Z`,
    })),
    6,
    Date.parse("2026-11-08T00:00:00Z"),
  );
  check(
    "flow: scatter newest first with cycle days",
    flow.scatterMetric === "cycle" && JSON.stringify(flow.scatter![0]) === JSON.stringify([5, "2026-10-20", 10]),
    flow.scatter,
  );
  check("flow: 95th percentile", flow.cycleTimeDays!.p95 === 10 && flow.cycleTimeDays!.median === 6);

  // Long results stay valid JSON.
  const big = {
    title: "x",
    rows: Array.from({ length: 500 }, (_, index) => ({ id: index, title: "A long title for a work item".repeat(3) })),
    counts: { items: 500 },
  };
  const fitted = JSON.parse(fitOutput(big, 24000));
  check(
    "long results are shortened, not cut",
    fitted.rows.length < 500 && fitted.rows.length > 50 && fitted.counts.items === 500 && typeof fitted.shortened === "string",
    fitted.rows?.length,
  );
  check("short results are untouched", fitOutput({ a: [1, 2] }) === '{"a":[1,2]}');

  // The tools against a fake Azure DevOps that keeps history per day.
  const fields = [
    ["System.Id", "ID", "integer"],
    ["System.Title", "Title", "string"],
    ["System.WorkItemType", "Work Item Type", "string"],
    ["System.State", "State", "string"],
    ["System.AreaPath", "Area Path", "treePath"],
    ["System.CreatedDate", "Created Date", "dateTime"],
    ["Microsoft.VSTS.Common.ActivatedDate", "Activated Date", "dateTime"],
    ["Microsoft.VSTS.Common.ClosedDate", "Closed Date", "dateTime"],
    ["Microsoft.VSTS.Scheduling.StoryPoints", "Story Points", "double"],
  ].map(([referenceName, name, type]) => ({ referenceName, name, type }));
  // Each item: type, points, created day, and the day it closed (if any).
  const items: Record<number, { type: string; points: number; created: string; active?: string; closed?: string; bug?: boolean }> = {};
  for (let id = 1; id <= 12; id++)
    items[id] = {
      type: "User Story",
      points: (id % 3) + 1,
      created: "2026-09-01",
      active: "2026-09-20",
      closed: id <= 6 ? `2026-10-${String(id * 4).padStart(2, "0")}` : undefined,
    };
  items[13] = { type: "Bug", points: 0, created: "2026-10-20", bug: true };
  items[14] = { type: "Bug", points: 0, created: "2026-11-02", bug: true };
  items[15] = { type: "Task", points: 0, created: "2026-09-01" };
  const asOfDay = (value: string | null) => (value ? value.slice(0, 10) : "9999-12-31");
  const stateAt = (id: number, day: string) =>
    items[id].closed && items[id].closed! < day ? "Closed" : items[id].active && items[id].active! < day ? "Active" : "New";
  const wiqls: string[] = [];
  const asOfReads: string[] = [];
  let analyticsOn = false;
  let analyticsCalls = 0;
  const nextDay = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  /** A small stand-in for Analytics' WorkItemSnapshot: a day's row is the item as it was at the end of that day. */
  const snapshotRows = (apply: string) => {
    const keys = [...apply.matchAll(/DateSK eq (\d{8})/g)].map((match) => match[1]);
    const ids = /WorkItemId in \(([\d,]+)\)/.exec(apply)?.[1].split(",").map(Number);
    const types = /WorkItemType in \(([^)]*)\)/
      .exec(apply)?.[1]
      .split(",")
      .map((type) => type.replace(/'/g, ""));
    const doneAfter = /CompletedDate ge (\d{4}-\d{2}-\d{2})/.exec(apply)?.[1];
    const sized = apply.includes("with sum as Size");
    const groups = new Map<string, any>();
    for (const key of keys) {
      const day = nextDay(`${key.slice(0, 4)}-${key.slice(4, 6)}-${key.slice(6, 8)}`);
      for (const id of Object.keys(items).map(Number)) {
        const item = items[id];
        if (item.created >= day || (ids && !ids.includes(id)) || (types && !types.includes(item.type))) continue;
        const state = stateAt(id, day);
        if (doneAfter && state === "Closed" && item.closed! < doneAfter) continue;
        const group = `${key}|${item.type}|${state}`;
        const row = groups.get(group) || {
          DateSK: Number(key),
          WorkItemType: item.type,
          State: state,
          Count: 0,
          ...(sized ? { Size: 0 } : {}),
        };
        row.Count++;
        if (sized) row.Size += item.points;
        groups.set(group, row);
      }
    }
    return [...groups.values()];
  };
  (globalThis as any).fetch = async (url: string, init: RequestInit = {}) => {
    const json = (body: unknown, code = 200) => new Response(JSON.stringify(body), { status: code });
    if (url.includes("/_odata/")) {
      analyticsCalls++;
      if (!analyticsOn) return json({ message: "Analytics is not enabled" }, 403);
      return json({ value: snapshotRows(decodeURIComponent(url)) });
    }
    if (url.includes("/_apis/wit/fields")) return json({ value: fields });
    if (url.includes("/_apis/wit/workitemtypes")) {
      return json({
        value: ["Epic", "Feature", "User Story", "Bug", "Task"].map((name) => ({
          name,
          states: [
            { name: "New", category: "Proposed" },
            { name: "Active", category: "InProgress" },
            { name: "Closed", category: "Completed" },
            { name: "Removed", category: "Removed" },
          ],
        })),
      });
    }
    if (url.includes("/_apis/projects/p1/teams") || url.includes("/teams?")) return json({ value: [{ id: "t1", name: "Shop Team" }] });
    if (url.includes("teamsettings/teamfieldvalues"))
      return json({ defaultValue: "Shop", values: [{ value: "Shop", includeChildren: true }] });
    if (url.includes("teamsettings/iterations"))
      return json({
        value: [
          {
            id: "i1",
            name: "Sprint 9",
            path: "Shop\\Sprint 9",
            attributes: { startDate: "2026-11-02T00:00:00Z", finishDate: "2026-11-13T00:00:00Z", timeFrame: "current" },
          },
        ],
      });
    if (url.includes("/_apis/wit/wiql")) {
      const query = JSON.parse(String(init.body)).query as string;
      wiqls.push(query);
      if (query.includes("Hierarchy-Forward")) {
        return json({
          workItemRelations: [
            { rel: null, source: null, target: { id: 100 } },
            ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 15].map((id) => ({
              rel: "System.LinkTypes.Hierarchy-Forward",
              source: { id: 100 },
              target: { id },
            })),
          ],
        });
      }
      const asOf = /ASOF '([^']+)'/.exec(query)?.[1];
      const day = asOfDay(asOf || null);
      const exists = (id: number) => items[id].created < day;
      let ids = Object.keys(items).map(Number).filter(exists);
      if (query.includes("[System.WorkItemType] = 'Bug'")) ids = ids.filter((id) => items[id].bug);
      else if (query.includes("[System.WorkItemType] = 'User Story'")) ids = ids.filter((id) => items[id].type === "User Story");
      else ids = ids.filter((id) => items[id].type !== "Task");
      if (query.includes("[System.State] = 'Closed'")) ids = ids.filter((id) => stateAt(id, day) === "Closed");
      return json({ workItems: ids.map((id) => ({ id })) });
    }
    const batch = /\/_apis\/wit\/workitems\?ids=([\d,]+)/.exec(decodeURIComponent(url));
    if (batch) {
      const params = new URL(url).searchParams;
      const requested = params.get("fields")?.split(",") || [];
      check(
        "only existing fields are requested",
        requested.every((name) => fields.some((field) => field.referenceName === name)),
        requested,
      );
      const asOf = params.get("asOf");
      if (asOf) asOfReads.push(asOf);
      const day = asOfDay(asOf);
      return json({
        value: batch[1]
          .split(",")
          .map(Number)
          .map((id) =>
            items[id] && items[id].created < day
              ? {
                  id,
                  rev: 1,
                  url: "",
                  fields: {
                    "System.Id": id,
                    "System.WorkItemType": items[id].type,
                    "System.State": stateAt(id, day),
                    "System.Title": `Item ${id}`,
                    "Microsoft.VSTS.Scheduling.StoryPoints": items[id].points,
                    "System.CreatedDate": `${items[id].created}T00:00:00Z`,
                    "Microsoft.VSTS.Common.ActivatedDate": items[id].active ? `${items[id].active}T00:00:00Z` : undefined,
                    "Microsoft.VSTS.Common.ClosedDate": stateAt(id, day) === "Closed" ? `${items[id].closed}T00:00:00Z` : undefined,
                  },
                }
              : null,
          ),
      });
    }
    return json({ value: [] });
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
  const storiesWiql = "SELECT [System.Id] FROM WorkItems WHERE [System.WorkItemType] = 'User Story'";
  const bugsWiql = "SELECT [System.Id] FROM WorkItems WHERE [System.WorkItemType] = 'Bug'";
  const tiles = JSON.parse(
    await executeTool(ctx, "get_metric_tiles", {
      team: "Shop Team",
      tiles: [
        {
          title: "Bugs per story",
          queries: [
            { name: "bugs", wiql: bugsWiql },
            { name: "stories", wiql: storiesWiql },
          ],
          formula: "bugs / stories",
          format: "percent",
          rules: [
            { op: ">", value: 10, tone: "bad" },
            { op: "<=", value: 10, tone: "good" },
          ],
          compare: "lastSprint",
          higherIsBetter: false,
        },
        { title: "Story points", queries: [{ name: "points", wiql: storiesWiql, aggregate: "sum", field: "Story Points" }] },
        {
          title: "Cycle time",
          queries: [{ name: "done", wiql: `${storiesWiql} AND [System.State] = 'Closed'`, aggregate: "cycleTime" }],
          format: "days",
          compare: "lastWeek",
        },
        { title: "Broken", queries: [{ name: "x", wiql: storiesWiql }], formula: "x / y" },
        { title: "Not a number", queries: [{ name: "x", wiql: storiesWiql, aggregate: "sum", field: "System.Title" }] },
      ],
    }),
  );
  if (tiles.error) console.log("tiles error:", tiles.error);
  const tile = (title: string) => tiles.tiles.find((entry: any) => entry.title === title);
  check(
    "tiles: formula across queries as a percentage",
    tile("Bugs per story").value === 16.67 && tile("Bugs per story").format === "percent",
    tile("Bugs per story"),
  );
  check("tiles: color rule on the shown number", tile("Bugs per story").tone === "bad");
  check(
    "tiles: trend from the start of the sprint",
    tile("Bugs per story").compareDate === "2026-11-02" &&
      tile("Bugs per story").previous === 8.33 &&
      tile("Bugs per story").change === 8.34,
    tile("Bugs per story"),
  );
  check(
    "tiles: the trend query uses ASOF",
    wiqls.some((query) => query.includes("ASOF '2026-11-02T00:00:00Z'")),
  );
  check(
    "tiles: each query's value is kept",
    tile("Bugs per story")
      .queries.map((query: any) => `${query.name}=${query.value}`)
      .join(",") === "bugs=2,stories=12",
  );
  check(
    "tiles: sum of a field by its name",
    tile("Story points").value === 24 && tile("Story points").queries[0].field === "Microsoft.VSTS.Scheduling.StoryPoints",
    tile("Story points"),
  );
  check(
    "tiles: cycle time median in days",
    tile("Cycle time").value === 22 && typeof tile("Cycle time").previous === "number",
    tile("Cycle time"),
  );
  check(
    "tiles: unknown names in the formula fail only that tile",
    typeof tile("Broken").error === "string" && tile("Broken").error.includes("y"),
  );
  check("tiles: text fields can't be summed", typeof tile("Not a number").error === "string");

  const burn = JSON.parse(await executeTool(ctx, "get_burnup", { rootId: 100, weeks: 8, unit: "points", targetDate: "2026-11-20" }));
  if (burn.error) console.log("burnup error:", burn.error);
  check(
    "burnup: points over time from history",
    burn.unit === "points" && burn.points.length >= 8 && burn.points[burn.points.length - 1].scope === 24,
    burn.points?.slice(-2),
  );
  check(
    "burnup: tasks are not counted",
    burn.points.every((point: any) => point.scope <= 24),
  );
  check(
    "burnup: done grows over time",
    burn.points[0].done < burn.points[burn.points.length - 1].done,
    burn.points.map((point: any) => point.done),
  );
  check("burnup: reads items as of each date", asOfReads.length >= 8);
  check("burnup: compares with the target", typeof burn.daysLate === "number" || typeof burn.forecast.error === "string", burn.forecast);
  const noScope = JSON.parse(await executeTool(ctx, "get_burnup", {}));
  check("burnup: needs a scope", typeof noScope.error === "string");
  const treeTrend = JSON.parse(
    await executeTool(ctx, "get_burnup", { wiql: "SELECT [System.Id] FROM WorkItemLinks WHERE x MODE (Recursive)" }),
  );
  check(
    "burnup: tree queries are explained, not run back in time",
    typeof treeTrend.error === "string" && treeTrend.error.includes("flat query"),
  );

  const cfd = JSON.parse(await executeTool(ctx, "get_cumulative_flow", { team: "Shop Team", weeks: 6 }));
  if (cfd.error) console.log("cfd error:", cfd.error);
  check("cumulative flow: states in order", cfd.states.map((state: any) => state.name).join(",") === "Closed,Active,New", cfd.states);
  check(
    "cumulative flow: a count per state per date",
    cfd.counts.length === cfd.dates.length && cfd.counts.every((row: number[]) => row.length === cfd.states.length),
  );
  check("cumulative flow: items done before the start are left out", cfd.counts[0][0] === 0, cfd.counts[0]);
  check(
    "cumulative flow: default scope is the team's backlog",
    wiqls.some((query) => query.includes("[System.AreaPath] UNDER 'Shop'") && query.includes("[System.State] <> 'Removed'")),
    wiqls.slice(-1),
  );

  // With Analytics: the same charts from a few queries, and no reads back in time.
  resetAnalyticsState();
  analyticsOn = true;
  analyticsCalls = 0;
  const readsBefore = asOfReads.length;
  const burnAnalytics = JSON.parse(
    await executeTool(ctx, "get_burnup", { rootId: 100, weeks: 8, unit: "points", targetDate: "2026-11-20" }),
  );
  const cfdAnalytics = JSON.parse(await executeTool(ctx, "get_cumulative_flow", { team: "Shop Team", weeks: 6 }));
  analyticsOn = false;
  resetAnalyticsState();
  check(
    "analytics: burnup and cumulative flow come from Analytics without reads back in time",
    burnAnalytics.history === "analytics" &&
      cfdAnalytics.history === "analytics" &&
      asOfReads.length === readsBefore &&
      analyticsCalls === 2,
    { burn: burnAnalytics.history, cfd: cfdAnalytics.history, reads: asOfReads.length - readsBefore, analyticsCalls },
  );
  check("analytics: the burnup matches the item-by-item read", JSON.stringify(burnAnalytics.points) === JSON.stringify(burn.points), {
    analytics: burnAnalytics.points,
    rest: burn.points,
  });
  check(
    "analytics: the cumulative flow matches the item-by-item read",
    JSON.stringify(cfdAnalytics.counts) === JSON.stringify(cfd.counts) &&
      JSON.stringify(cfdAnalytics.states) === JSON.stringify(cfd.states),
    { analytics: cfdAnalytics.counts, rest: cfd.counts },
  );

  console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
  process.exit(failures ? 1 : 0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
