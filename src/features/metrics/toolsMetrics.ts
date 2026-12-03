import {
  AdoProject,
  AdoTeam,
  FieldDefinition,
  findSavedQuery,
  getFieldDefinitions,
  getTeamAreas,
  getWorkItemsMany,
  queryByWiql,
  teamAreaClause,
  WorkItem,
} from "../../platform/ado";
import {
  AgentContext,
  findTeam,
  optionalString,
  POINT_FIELDS,
  requireId,
  resolveSprint,
  ToolArgs,
  ToolModule,
} from "../../assistant/toolkit";
import { mapLimit } from "../../lib/async";
import { localToday } from "../../lib/dates";
import {
  addDays,
  aggregate,
  Aggregate,
  AGGREGATES,
  burnupForecast,
  BurnupPoint,
  daysBetween,
  evaluateFormula,
  flowStates,
  flowSummary,
  formulaNames,
  snapshotDates,
  toneFor,
  ToneRule,
  missingHistory,
} from "./metrics";
import { stateCategories, wiqlList } from "../../assistant/toolkit";
import {
  MAX_TILES,
  MAX_QUERIES,
  MAX_FIELD_ITEMS,
  MAX_SNAPSHOT_ITEMS,
  COMPARE,
  FORMATS,
  METRIC_TOOLS,
  metricToolLabel,
} from "./definitions";

/** Runs a metrics tool and returns its result as an object; SAFe's PI status reuses the burnup this way. */
export async function runMetricTool(ctx: AgentContext, name: string, args: ToolArgs): Promise<unknown> {
  switch (name) {
    case "get_metric_tiles":
      return metricTiles(ctx, args);
    case "get_burnup":
      return burnup(ctx, args);
    case "get_cumulative_flow":
      return cumulativeFlow(ctx, args);
    default:
      return undefined;
  }
}

async function queryText(project: AdoProject, args: ToolArgs): Promise<{ wiql?: string; saved?: string }> {
  const savedName = optionalString(args.savedQuery);
  if (savedName) {
    const saved = await findSavedQuery(project, savedName);
    if (!saved?.wiql) throw new Error(`Saved query '${savedName}' was not found.`);
    return { wiql: saved.wiql, saved: saved.name };
  }
  return { wiql: optionalString(args.wiql) };
}

const isLinkQuery = (wiql: string) => /\bfrom\s+workitemlinks\b/i.test(wiql);

const withoutAsOf = (wiql: string) => wiql.replace(/\s+asof\s+('[^']*'|"[^"]*")\s*$/i, "").trim();

function flatQuery(wiql: string): string {
  if (isLinkQuery(wiql)) throw new Error("Trends and history need a flat query (FROM WorkItems), not a links or tree query.");
  return withoutAsOf(wiql);
}

/** The same query as it would have answered at the start of `day`. Tree queries can't go back in time. */
export function wiqlAsOf(wiql: string, day: string): string {
  return `${flatQuery(wiql)} ASOF '${day}T00:00:00Z'`;
}

/** The same query as it answers now, for the point of today in a chart over time. */
export function wiqlNow(wiql: string): string {
  return flatQuery(wiql);
}

async function idsOf(project: AdoProject, wiql: string, team: AdoTeam | undefined): Promise<{ ids: number[]; capped: boolean }> {
  const result = await queryByWiql(project, wiql, team, 20000);
  const ids = result.workItems?.length
    ? result.workItems.map((item) => item.id)
    : [
        ...new Set(
          (result.workItemRelations || []).map((relation) => relation.target?.id).filter((id): id is number => typeof id === "number"),
        ),
      ];
  return { ids, capped: ids.length >= 20000 };
}

function numberField(definitions: Map<string, FieldDefinition>, value: unknown): string {
  const wanted = optionalString(value);
  if (!wanted) throw new Error("Give the number field to aggregate, for example Microsoft.VSTS.Scheduling.StoryPoints.");
  const lower = wanted.toLowerCase();
  const field = definitions.get(lower) || [...definitions.values()].find((candidate) => candidate.name.toLowerCase() === lower);
  if (!field) throw new Error(`Field '${wanted}' doesn't exist in this project.`);
  if (field.type && !["integer", "double"].includes(field.type.toLowerCase()))
    throw new Error(`Field '${field.name}' is not a number field.`);
  return field.referenceName;
}

const dayOf = (value: unknown) => (typeof value === "string" ? Date.parse(value) : NaN);
const elapsedDays = (from: unknown, to: unknown) => {
  const start = dayOf(from);
  const end = dayOf(to);
  return Number.isFinite(start) && Number.isFinite(end) && end >= start ? (end - start) / 86_400_000 : undefined;
};

interface TileQuery {
  name: string;
  wiql: string;
  saved?: string;
  aggregate: Aggregate;
  field?: string;
}

async function measure(project: AdoProject, team: AdoTeam | undefined, tileQuery: TileQuery, asOf?: string) {
  const wiql = asOf ? wiqlAsOf(tileQuery.wiql, asOf) : tileQuery.wiql;
  const { ids, capped } = await idsOf(project, wiql, team);
  if (tileQuery.aggregate === "count") return { value: ids.length, count: ids.length, ids, capped };
  const fields =
    tileQuery.aggregate === "cycleTime"
      ? ["Microsoft.VSTS.Common.ActivatedDate", "Microsoft.VSTS.Common.ClosedDate"]
      : tileQuery.aggregate === "leadTime"
        ? ["System.CreatedDate", "Microsoft.VSTS.Common.ClosedDate"]
        : [tileQuery.field!];
  const items = await getWorkItemsMany(
    project,
    ids.slice(0, MAX_FIELD_ITEMS),
    ["System.Id", ...fields],
    asOf ? `${asOf}T00:00:00Z` : undefined,
  );
  const values =
    tileQuery.aggregate === "cycleTime" || tileQuery.aggregate === "leadTime"
      ? items
          .map((item) => elapsedDays(item.fields[fields[0]], item.fields[fields[1]]))
          .filter((value): value is number => value !== undefined)
      : items.map((item) => Number(item.fields[fields[0]])).filter((value) => Number.isFinite(value));
  const value = aggregate(
    tileQuery.aggregate === "cycleTime" || tileQuery.aggregate === "leadTime" ? "median" : tileQuery.aggregate,
    values,
  );
  return { value, count: ids.length, measured: values.length, ids, capped: capped || ids.length > MAX_FIELD_ITEMS };
}

const round = (value: number | undefined, digits = 2) =>
  value === undefined ? undefined : Math.round(value * 10 ** digits) / 10 ** digits;

async function compareDate(
  project: AdoProject,
  team: AdoTeam | undefined,
  compare: string,
  today: string,
): Promise<{ date?: string; note?: string }> {
  if (compare === "lastWeek") return { date: addDays(today, -7) };
  if (compare === "lastMonth") return { date: addDays(today, -30) };
  if (compare !== "lastSprint") return {};
  const sprint = team ? (await resolveSprint(project, team, "current").catch(() => ({ sprint: undefined }))).sprint : undefined;
  const start = sprint?.attributes?.startDate?.slice(0, 10);
  if (start && start < today) return { date: start };
  return { date: addDays(today, -14), note: "The team has no current sprint with dates, so the trend compares with two weeks ago." };
}

async function metricTiles(ctx: AgentContext, args: ToolArgs) {
  const { project } = ctx;
  const specs = (Array.isArray(args.tiles) ? args.tiles : []) as ToolArgs[];
  if (!specs.length) throw new Error("Give at least one tile.");
  if (specs.length > MAX_TILES) throw new Error(`Show at most ${MAX_TILES} tiles at once.`);
  const teamInfo = await findTeam(project, args.team).catch(() => undefined);
  const definitions = await getFieldDefinitions(project).catch(() => new Map<string, FieldDefinition>());
  const today = localToday();

  const tiles = [];
  for (const spec of specs) {
    const title = optionalString(spec.title) || "Tile";
    try {
      const rawQueries = (Array.isArray(spec.queries) ? spec.queries : []) as ToolArgs[];
      if (!rawQueries.length || rawQueries.length > MAX_QUERIES) throw new Error(`Each tile needs 1 to ${MAX_QUERIES} queries.`);
      const queries: TileQuery[] = [];
      for (const raw of rawQueries) {
        const name = optionalString(raw.name) || "";
        if (!/^[A-Za-z_][A-Za-z0-9_]{0,30}$/.test(name))
          throw new Error(`'${name}' can't be used as a query name; use letters, digits, and _.`);
        if (queries.some((existing) => existing.name === name)) throw new Error(`Two queries are named '${name}'.`);
        const kind = (AGGREGATES as readonly string[]).includes(String(raw.aggregate)) ? (raw.aggregate as Aggregate) : "count";
        const { wiql, saved } = await queryText(project, raw);
        if (!wiql) throw new Error(`Query '${name}' needs wiql or savedQuery.`);
        const needs =
          kind === "cycleTime"
            ? "microsoft.vsts.common.activateddate"
            : kind === "leadTime"
              ? "microsoft.vsts.common.closeddate"
              : undefined;
        if (needs && definitions.size && (!definitions.has(needs) || !definitions.has("microsoft.vsts.common.closeddate"))) {
          throw new Error(
            kind === "cycleTime"
              ? "This process doesn't record when work starts, so cycle time isn't available. Use leadTime instead."
              : "This process doesn't record closed dates, so lead time isn't available.",
          );
        }
        queries.push({
          name,
          wiql,
          saved,
          aggregate: kind,
          field: ["sum", "average", "median", "min", "max"].includes(kind) ? numberField(definitions, raw.field) : undefined,
        });
      }
      const formula = optionalString(spec.formula);
      if (formula) {
        const unknown = formulaNames(formula).filter((name) => !queries.some((entry) => entry.name === name));
        if (unknown.length) throw new Error(`The formula uses ${unknown.join(", ")}, but no query has that name.`);
      }
      const format = (FORMATS as readonly string[]).includes(String(spec.format)) ? String(spec.format) : "number";
      const shown = (value: number | undefined) => (value === undefined ? undefined : format === "percent" ? value * 100 : value);
      const combine = (values: Record<string, number | undefined>) =>
        formula ? evaluateFormula(formula, values) : values[queries[0].name];

      const current = await Promise.all(queries.map((entry) => measure(project, teamInfo, entry)));
      const value = combine(Object.fromEntries(queries.map((entry, index) => [entry.name, current[index].value])));

      const compare = (COMPARE as readonly string[]).includes(String(spec.compare)) ? String(spec.compare) : "none";
      let previous: number | undefined;
      let compareInfo: { date?: string; note?: string } = {};
      let compareError: string | undefined;
      if (compare !== "none") {
        compareInfo = await compareDate(project, teamInfo, compare, today);
        if (compareInfo.date) {
          try {
            const before = await Promise.all(queries.map((entry) => measure(project, teamInfo, entry, compareInfo.date)));
            previous = combine(Object.fromEntries(queries.map((entry, index) => [entry.name, before[index].value])));
          } catch (error) {
            compareError = error instanceof Error ? error.message : String(error);
          }
        }
      }
      const rules = ((Array.isArray(spec.rules) ? spec.rules : []) as ToolArgs[])
        .filter(
          (rule) =>
            [">", ">=", "<", "<=", "="].includes(String(rule.op)) &&
            Number.isFinite(Number(rule.value)) &&
            ["good", "warning", "bad"].includes(String(rule.tone)),
        )
        .slice(0, 6)
        .map((rule) => ({ op: rule.op, value: Number(rule.value), tone: rule.tone }) as ToneRule);
      const shownValue = round(shown(value));
      const shownPrevious = round(shown(previous));
      tiles.push({
        title,
        value: shownValue,
        format,
        tone: toneFor(shownValue, rules),
        rules: rules.length ? rules : undefined,
        formula,
        previous: shownPrevious,
        change: shownValue !== undefined && shownPrevious !== undefined ? round(shownValue - shownPrevious) : undefined,
        compare: compare === "none" ? undefined : compare,
        compareDate: compareInfo.date,
        compareNote: compareInfo.note || compareError,
        higherIsBetter: typeof spec.higherIsBetter === "boolean" ? spec.higherIsBetter : undefined,
        queries: queries.map((entry, index) => ({
          name: entry.name,
          savedQuery: entry.saved,
          wiql: entry.wiql,
          aggregate: entry.aggregate,
          field: entry.field,
          value: round(current[index].value),
          count: current[index].count,
          firstIds: current[index].ids.slice(0, 20),
          capped: current[index].capped || undefined,
        })),
        note:
          value === undefined
            ? "The value can't be calculated: a query has no items to measure, or the formula divides by zero."
            : undefined,
      });
    } catch (error) {
      tiles.push({ title, error: error instanceof Error ? error.message : String(error) });
    }
  }
  return { team: teamInfo?.name, today, tiles };
}

interface Snapshot {
  date: string;
  items: WorkItem[];
}

/** Work items as they were at the start of each date: from a flat query run back in time, or from fixed ids. */
async function snapshots(
  project: AdoProject,
  team: AdoTeam | undefined,
  dates: string[],
  fields: string[],
  source: { wiql?: string; ids?: number[] },
): Promise<{ list: Snapshot[]; capped: boolean }> {
  let capped = false;
  // The point of today is the items as they are now, not as they were at midnight UTC: work done today counts.
  const today = localToday();
  const list = await mapLimit(dates, 3, async (date) => {
    const live = date >= today;
    let ids = source.ids;
    if (!ids) {
      const found = await idsOf(project, live ? wiqlNow(source.wiql!) : wiqlAsOf(source.wiql!, date), team);
      ids = found.ids;
    }
    if (ids.length > MAX_SNAPSHOT_ITEMS) capped = true;
    const items = await getWorkItemsMany(project, ids.slice(0, MAX_SNAPSHOT_ITEMS), fields, live ? undefined : `${date}T00:00:00Z`);
    return { date, items };
  });
  return { list, capped };
}

async function descendants(project: AdoProject, rootId: number): Promise<number[]> {
  const tree = await queryByWiql(
    project,
    [
      "SELECT [System.Id] FROM WorkItemLinks WHERE",
      `[Source].[System.Id] = ${rootId}`,
      "AND [System.Links.LinkType] = 'System.LinkTypes.Hierarchy-Forward'",
      "MODE (Recursive)",
    ].join(" "),
    undefined,
    5000,
  );
  return [
    ...new Set((tree.workItemRelations || []).map((relation) => relation.target?.id).filter((id): id is number => !!id && id !== rootId)),
  ];
}

function historyWeeks(value: unknown, fallback: number, max: number): number {
  return Math.max(1, Math.min(max, typeof value === "number" && Number.isFinite(value) ? Math.floor(value) : fallback));
}

async function burnup(ctx: AgentContext, args: ToolArgs) {
  const { project } = ctx;
  const rootId = args.rootId === undefined || args.rootId === null || args.rootId === "" ? undefined : requireId(args.rootId);
  const { wiql, saved } = await queryText(project, args);
  if (!rootId && !wiql) throw new Error("Give rootId for an epic or feature, or a flat WIQL or saved query.");
  const teamInfo = await findTeam(project, args.team).catch(() => undefined);
  const [states, definitions] = await Promise.all([
    stateCategories(project),
    getFieldDefinitions(project).catch(() => new Map<string, FieldDefinition>()),
  ]);
  const pointsField = args.unit === "points" ? POINT_FIELDS.find((field) => definitions.has(field.toLowerCase())) : undefined;
  const unit = pointsField ? "points" : "items";
  const today = localToday();
  const weeks = Math.max(2, historyWeeks(args.weeks, 12, 52));
  const dates = snapshotDates(addDays(today, -weeks * 7), today, 20);
  const fields = ["System.Id", "System.WorkItemType", "System.State", ...(pointsField ? [pointsField] : [])];
  // An epic counts its backlog items; tasks and the features in between are left out.
  const countable = (item: WorkItem) =>
    !rootId || states.requirementTypes.some((type) => type.toLowerCase() === String(item.fields["System.WorkItemType"]).toLowerCase());
  const ids = rootId ? await descendants(project, rootId) : undefined;
  if (ids && !ids.length) return { error: `#${rootId} has no items below it.` };
  const { list, capped } = await snapshots(project, teamInfo, dates, fields, rootId ? { ids } : { wiql });
  const size = (item: WorkItem) => (pointsField ? Number(item.fields[pointsField]) || 0 : 1);
  const points: BurnupPoint[] = list.map(({ date, items }) => {
    const live = items.filter(
      (item) => countable(item) && states.category(item.fields["System.WorkItemType"], item.fields["System.State"]) !== "Removed",
    );
    const done = live.filter((item) => states.category(item.fields["System.WorkItemType"], item.fields["System.State"]) === "Completed");
    return {
      date,
      scope: Math.round(live.reduce((sum, item) => sum + size(item), 0) * 10) / 10,
      done: Math.round(done.reduce((sum, item) => sum + size(item), 0) * 10) / 10,
    };
  });
  // Without history the chart has nothing to draw, so say so instead of offering an empty chart.
  const tooNew = missingHistory(
    points.map((point) => point.date),
    points.map((point) => point.scope),
    "burnup",
  );
  // The numbers of today are still worth showing, so a caller can fall back to them instead of an error.
  const latest = points[points.length - 1];
  if (tooNew) return { error: tooNew, notEnoughHistory: true, unit, ...(latest ? { current: latest } : {}) };
  const forecast = burnupForecast(points);
  const targetDate = optionalString(args.targetDate);
  if (targetDate && !/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) throw new Error(`'${targetDate}' is not a date in YYYY-MM-DD format.`);
  const forecastDate = "forecastDate" in forecast ? forecast.forecastDate : undefined;
  return {
    title: optionalString(args.title),
    rootId,
    savedQuery: saved,
    team: teamInfo?.name,
    unit,
    unitField: pointsField,
    unitNote: args.unit === "points" && !pointsField ? "This process has no story points field, so items are counted." : undefined,
    today,
    points,
    forecast,
    targetDate,
    daysLate: targetDate && forecastDate ? daysBetween(targetDate, forecastDate) : undefined,
    capped: capped || undefined,
    note: rootId
      ? "Counts the backlog items below the item today, as they were on each date; items moved out of it earlier are not counted."
      : undefined,
  };
}

async function cumulativeFlow(ctx: AgentContext, args: ToolArgs) {
  const { project } = ctx;
  const teamInfo = await findTeam(project, args.team);
  const [states, definitions] = await Promise.all([
    stateCategories(project),
    getFieldDefinitions(project).catch(() => new Map<string, FieldDefinition>()),
  ]);
  const today = localToday();
  const weeks = historyWeeks(args.weeks, 6, 26);
  const start = addDays(today, -weeks * 7);
  const dates = snapshotDates(start, today, weeks <= 4 ? 29 : 20);
  const query = await queryText(project, args);
  let wiql = query.wiql;
  if (!wiql) {
    const areas = await getTeamAreas(project, teamInfo);
    const done = states.statesIn(["Completed"], states.requirementTypes);
    const closedField = ["Microsoft.VSTS.Common.ClosedDate", "Microsoft.VSTS.Common.StateChangeDate"].find((field) =>
      definitions.has(field.toLowerCase()),
    );
    wiql = [
      "SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project",
      `AND [System.WorkItemType] IN ${wiqlList(states.requirementTypes)}`,
      areas.length ? `AND ${teamAreaClause(areas)}` : "",
      "AND [System.State] <> 'Removed'",
      // Items finished before the chart starts would only add a flat band.
      done.length && closedField ? `AND ([System.State] NOT IN ${wiqlList(done)} OR [${closedField}] >= '${start}')` : "",
    ]
      .filter(Boolean)
      .join(" ");
  }
  const { list, capped } = await snapshots(project, teamInfo, dates, ["System.Id", "System.WorkItemType", "System.State"], { wiql });
  const typeOf = new Map<string, string>();
  const doneAtStart = new Set(
    (list[0]?.items || [])
      .filter((item) => states.category(item.fields["System.WorkItemType"], item.fields["System.State"]) === "Completed")
      .map((item) => item.id),
  );
  const counts = list.map(({ items }) => {
    const byState: Record<string, number> = {};
    for (const item of items) {
      const state = String(item.fields["System.State"] || "");
      const category = states.category(item.fields["System.WorkItemType"], state);
      if (category === "Removed" || doneAtStart.has(item.id)) continue;
      typeOf.set(state, String(item.fields["System.WorkItemType"]));
      byState[state] = (byState[state] || 0) + 1;
    }
    return byState;
  });
  const tooNew = missingHistory(
    list.map(({ date }) => date),
    counts.map((snapshot) => Object.values(snapshot).reduce((sum, count) => sum + count, 0)),
    "cumulative flow diagram",
  );
  if (tooNew) return { error: tooNew, notEnoughHistory: true };
  const categoryOf = (state: string) => states.category(typeOf.get(state), state);
  const order = flowStates(counts, categoryOf);
  return {
    title: optionalString(args.title),
    team: teamInfo.name,
    savedQuery: query.saved,
    today,
    dates,
    states: order.map((state) => ({ name: state, category: categoryOf(state) })),
    counts: counts.map((snapshot) => order.map((state) => snapshot[state] || 0)),
    summary: flowSummary(dates, counts, categoryOf),
    capped: capped || undefined,
    note: "Items already finished when the chart starts are left out.",
  };
}

export const metricTools: ToolModule = { tools: METRIC_TOOLS, label: metricToolLabel, run: runMetricTool };
