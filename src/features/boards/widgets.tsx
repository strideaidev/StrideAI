import * as React from "react";
import { ErrorNote } from "../../chat/errorNote";
import { createRoot } from "react-dom/client";
import * as SDK from "azure-devops-extension-sdk";
import {
  AdoProject,
  AdoTeam,
  findSavedQuery,
  getWorkItemsBatch,
  initializeAdo,
  listProjectTeams,
  listTeamIterations,
  listTestPlans,
  listTestSuites,
  queryIds,
  TeamIteration,
  workItemUrl,
} from "../../platform/ado";
import { findTeam } from "../../assistant/toolkit";
import { CapacityPanel } from "../capacity/capacityView";
import { CAPACITY_VIEWS, CapacityView } from "../capacity/capacityExport";
import type { CapacityOverview } from "../capacity/loadCapacity";
import { loadRollup } from "../detailsBox/loadRollup";
import { RollupBar } from "../detailsBox/rollupBar";
import { RollupSummary } from "../../lib/rollup";
import { AgentContext } from "../../assistant/toolkit";
import { Board, listBoards } from "./boards";
import { runPin } from "./boardsApp";
import { LinksContext } from "../../chat/cards";
import { preloadCards, ResultCard } from "../../chat/lazyCard";
import { detectLanguage, getLanguage, loadLanguage, MessageKey, setLanguage, t } from "../../i18n";
import { errorText } from "../../lib/errors";
import { runReadTool } from "./pinRunner";
import { ACTION_KINDS, ActionKind, LoadedSettings, loadSettings, teamKey, withExtra } from "../../settings/settingsStore";
import { formatMoney, formatTokens, loadUsage, monthKey, priceLookup } from "../usage/usage";
import { actionTotals, dailyTotals, forecastLine, hoursSaved } from "../usage/usageInsights";
import { DEFAULT_CALENDAR, DEFAULT_REMAINING, isDay, OUTCOME_GROUPS, OutcomeGroup } from "../testExecution/execution";
import { OUTCOME_LABEL } from "../testExecution/executionStrip";
import { ExecutionBody } from "../testExecution/executionView";
import { loadExecution } from "../testExecution/loadExecution";
import { buildReport, ExecutionReport } from "../testExecution/report";
import { finishStart, markStart } from "../../platform/startTimes";

export type WidgetKind = "visual" | "budget" | "sprint" | "impact" | "rollup" | "capacity" | "tests" | "maturity" | "realtime" | "goal";

interface WidgetSettings {
  name?: string;
  size?: { rowSpan: number; columnSpan: number };
  customSettings?: { data?: string };
}

export interface WidgetConfig {
  boardId?: string;
  pinId?: string;
  /** A team with a StrideAI limit, for the budget and impact widgets. */
  teamId?: string;
  /** An Azure DevOps team, for the sprint widget; empty means the dashboard's team. */
  team?: string;
  /** Work item IDs whose rollup the rollup widget shows, such as "189, 193". */
  items?: string;
  /** Or a saved flat query that lists them, by path or ID. */
  query?: string;
  /** Capacity widget: Azure DevOps team IDs; none means the dashboard's team. */
  teams?: string[];
  /** Capacity widget: "current", or a sprint path when one team is chosen. */
  sprint?: string;
  view?: CapacityView;
  /** Capacity widget: comma-separated Activities or people to show; empty shows all. */
  activities?: string;
  people?: string;
  /** Capacity widget: the title, sprint details and team total bar; on unless turned off. */
  total?: boolean;
  /** The test execution widget: work items (items or query, above) or a test plan suite. */
  source?: "items" | "suite";
  planId?: number;
  suiteId?: number;
  /** Include child suites; on unless turned off. */
  childSuites?: boolean;
  start?: string;
  target?: string;
  /** Outcomes counted as still to do. */
  remaining?: OutcomeGroup[];
  /** Working weekdays, 0 = Sunday. */
  weekdays?: number[];
  /** Days off, YYYY-MM-DD, separated by commas. */
  holidays?: string;
  /** Maturity widget: an area path or a tag as the unit instead of a team, and the deployment pipeline. */
  areaPath?: string;
  tag?: string;
  pipeline?: string;
}

/** A comma-separated list from the widget settings, trimmed and without blanks. */
export function listOf(text: string | undefined): string[] {
  return (text || "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .slice(0, 50);
}

/** The rollup widget shows at most this many items, so a dashboard stays quick. */
export const ROLLUP_WIDGET_ITEMS = 8;

/** The IDs typed in the rollup widget's settings: positive whole numbers, no repeats, at most ROLLUP_WIDGET_ITEMS. */
export function rollupIds(text: string | undefined): number[] {
  return [...new Set((text || "").match(/\d+/g) || [])]
    .map(Number)
    .filter((id) => id > 0 && Number.isSafeInteger(id))
    .slice(0, ROLLUP_WIDGET_ITEMS);
}

interface ConfigurationContext {
  notify: (event: string, args: { data: unknown }) => Promise<unknown>;
}

// The dashboard host's contract (azure-devops-extension-api/Dashboard), without bundling the module.
const SUCCESS = 0;
const CONFIGURATION_CHANGE = "ms.vss-dashboards-web.configurationChange";
const success = () => Promise.resolve({ statusType: SUCCESS });

/** The widget's kind from its contribution ID, such as strideai.strideai.strideai-widget-budget(-config). */
export function widgetKind(contributionId: string): WidgetKind {
  const id = contributionId.replace(/-config$/, "");
  if (id.endsWith("-goal")) return "goal";
  return id.endsWith("-budget")
    ? "budget"
    : id.endsWith("-sprint")
      ? "sprint"
      : id.endsWith("-impact")
        ? "impact"
        : id.endsWith("-rollup")
          ? "rollup"
          : id.endsWith("-capacity")
            ? "capacity"
            : id.endsWith("-tests")
              ? "tests"
              : id.endsWith("-maturity")
                ? "maturity"
                : id.endsWith("-realtime")
                  ? "realtime"
                  : "visual";
}

export function parseWidgetConfig(settings?: WidgetSettings): WidgetConfig {
  try {
    const value = JSON.parse(settings?.customSettings?.data || "{}") as Record<string, unknown>;
    if (!value || typeof value !== "object") return {};
    const pick = (key: string, max = 120) => (typeof value[key] === "string" ? String(value[key]).slice(0, max) : undefined);
    const id = (key: string) => (Number.isSafeInteger(value[key]) && Number(value[key]) > 0 ? Number(value[key]) : undefined);
    const day = (key: string) => (isDay(value[key]) ? String(value[key]) : undefined);
    const remaining = Array.isArray(value.remaining)
      ? OUTCOME_GROUPS.filter((group) => (value.remaining as unknown[]).includes(group))
      : undefined;
    const weekdays = Array.isArray(value.weekdays)
      ? [
          ...new Set(
            (value.weekdays as unknown[]).filter((day): day is number => Number.isInteger(day) && Number(day) >= 0 && Number(day) <= 6),
          ),
        ].sort()
      : undefined;
    const config: WidgetConfig = {
      boardId: pick("boardId"),
      pinId: pick("pinId"),
      teamId: pick("teamId"),
      team: pick("team"),
      items: pick("items", 200),
      query: pick("query", 400),
      teams: Array.isArray(value.teams) ? value.teams.filter((id): id is string => typeof id === "string").slice(0, 30) : undefined,
      sprint: pick("sprint", 400),
      view: CAPACITY_VIEWS.find((option) => option === value.view),
      activities: pick("activities", 400),
      people: pick("people", 400),
      total: value.total === false ? false : undefined,
      ...(value.source === "suite" || value.source === "items" ? { source: value.source } : {}),
      ...(id("planId") ? { planId: id("planId") } : {}),
      ...(id("suiteId") ? { suiteId: id("suiteId") } : {}),
      ...(value.childSuites === false ? { childSuites: false } : {}),
      ...(day("start") ? { start: day("start") } : {}),
      ...(day("target") ? { target: day("target") } : {}),
      ...(remaining?.length ? { remaining } : {}),
      ...(weekdays ? { weekdays } : {}),
      ...(pick("holidays", 400) ? { holidays: pick("holidays", 400) } : {}),
      ...(pick("areaPath", 400) ? { areaPath: pick("areaPath", 400) } : {}),
      ...(pick("tag", 200) ? { tag: pick("tag", 200) } : {}),
      ...(pick("pipeline", 200) ? { pipeline: pick("pipeline", 200) } : {}),
    };
    return config;
  } catch {
    return {};
  }
}

/** Registers under the full and the short contribution ID, because hosts look up either. */
function register(instance: object): void {
  const id = SDK.getContributionId();
  SDK.register(id, instance);
  const short = id.split(".").pop();
  if (short && short !== id) SDK.register(short, instance);
}

interface Base {
  project: AdoProject;
  settings: LoadedSettings;
  ctx: AgentContext;
}

let basePromise: Promise<Base> | undefined;

function base(): Promise<Base> {
  if (!basePromise) {
    basePromise = (async () => {
      const project = await initializeAdo();
      const settings = await loadSettings(project);
      const language = settings.uiLanguage || detectLanguage();
      await loadLanguage(language).catch(() => undefined);
      setLanguage(language);
      markStart("language");
      finishStart("widget");
      const user = SDK.getUser();
      const ctx: AgentContext = {
        project,
        instructions: { general: "", perType: {} },
        userName: user.displayName || user.name || "",
        userId: user.id,
        uiLanguage: getLanguage(),
        contentLanguage: settings.shared.contentLanguage,
        fields: settings.shared.fields,
        features: settings.shared.features,
      };
      return { project, settings, ctx };
    })();
    basePromise.catch(() => {
      basePromise = undefined;
    });
  }
  return basePromise;
}

const number = (value: number, digits = 0) => new Intl.NumberFormat(getLanguage(), { maximumFractionDigits: digits }).format(value);

const ACTION_LABELS: Record<ActionKind, MessageKey> = {
  workItemsCreated: "actionWorkItemsCreated",
  workItemsUpdated: "actionWorkItemsUpdated",
  comments: "actionComments",
  reviews: "actionReviews",
  tests: "actionTests",
  code: "actionCode",
  wikiPages: "actionWikiPages",
  pipelines: "actionPipelines",
  planning: "actionPlanning",
};

type Loaded =
  | { kind: "visual"; content: string; tool: string }
  | {
      kind: "budget";
      spent: string;
      limit?: string;
      share?: number;
      forecast?: string;
      forecastShare?: number;
      over: boolean;
      scope: string;
    }
  | { kind: "sprint"; data: Record<string, unknown> }
  | { kind: "impact"; changes: number; hours: number; top: { kind: ActionKind; count: number }[]; scope: string }
  | { kind: "rollup"; rows: { id: number; title: string; summary?: RollupSummary; capped: boolean }[] }
  | { kind: "capacity"; data: CapacityOverview }
  | { kind: "tests"; report: ExecutionReport }
  | { kind: "goal"; title: string; view: React.ReactNode };

/** Holidays typed in the widget's settings: every YYYY-MM-DD in the text. */
export function holidayList(text: string | undefined): string[] {
  return [...new Set((text || "").match(/\d{4}-\d{2}-\d{2}/g) || [])].filter(isDay).slice(0, 100);
}

/** The read tool's arguments for the maturity and real time widgets: one unit for maturity, a sprint or an item for real time. */
export function widgetToolArgs(kind: "maturity" | "realtime", config: WidgetConfig): Record<string, unknown> {
  if (kind === "realtime") {
    const id = rollupIds(config.items)[0];
    return id ? { id } : config.team ? { team: config.team, sprint: "current" } : { sprint: "current" };
  }
  const unit = config.team
    ? { team: config.team }
    : config.areaPath
      ? { areaPath: config.areaPath }
      : config.tag
        ? { tag: config.tag }
        : {};
  return { ...unit, ...(config.pipeline ? { pipeline: config.pipeline } : {}) };
}

async function loadWidget(kind: WidgetKind, config: WidgetConfig): Promise<Loaded | { message: string; title?: string }> {
  const { project, settings, ctx } = await base();
  const shared = settings.shared;
  const month = monthKey();
  if (kind === "visual") {
    if (!config.boardId || !config.pinId) return { message: t("widgetChooseChart") };
    const board = (await listBoards(project.id)).find((item) => item.id === config.boardId);
    const pin = board?.pins.find((item) => item.id === config.pinId);
    if (!pin) return { message: t("widgetChartGone") };
    const result = await runPin(ctx, pin);
    if (result.error || !result.content) return { message: result.error || t("boardsBroken") };
    return { kind, content: result.content, tool: pin.tool };
  }
  if (kind === "goal") {
    // The dashboard's own team and its current sprint; the goal's code loads with the first goal widget.
    const { loadGoalWidget } = await import(/* webpackChunkName: "goal-widget" */ "../sprintGoals/goalWidget");
    const loaded = await loadGoalWidget(project, await findTeam(project, undefined), shared.features);
    return "view" in loaded ? { kind, ...loaded } : loaded;
  }
  if (kind === "rollup") {
    let ids = rollupIds(config.items);
    if (!ids.length && config.query?.trim()) {
      const saved = await findSavedQuery(project, config.query);
      if (!saved?.wiql) return { message: t("widgetRollupQueryGone") };
      ids = (await queryIds(project, saved.wiql, ROLLUP_WIDGET_ITEMS)).slice(0, ROLLUP_WIDGET_ITEMS);
    }
    if (!ids.length) return { message: t("widgetRollupChoose") };
    const items = await getWorkItemsBatch(project, ids, ["System.Id", "System.Title", "System.WorkItemType"]);
    const rows = await Promise.all(
      items.map(async (item) => {
        const loaded = await loadRollup(project, item.id, String(item.fields["System.WorkItemType"] || ""));
        return { id: item.id, title: String(item.fields["System.Title"] || ""), summary: loaded.summary, capped: loaded.capped };
      }),
    );
    return { kind, rows };
  }
  if (kind === "capacity") {
    if (!shared.features.capacity) return { message: t("capacityOff") };
    const { loadCapacityOverview, parseSprintChoice } = await import(/* webpackChunkName: "capacity-data" */ "../capacity/loadCapacity");
    const all = config.teams?.length ? await listProjectTeams(project) : [];
    const teams = config.teams?.length ? all.filter((team) => config.teams?.includes(team.id)) : [await findTeam(project, undefined)];
    if (!teams.length) return { message: t("widgetTeamGone") };
    return { kind, data: await loadCapacityOverview(project, teams, parseSprintChoice(teams.length === 1 ? config.sprint : undefined)) };
  }
  if (kind === "tests") {
    if (!shared.features.testTracker) return { message: t("texOff") };
    const loadOptions = {
      history: true,
      ...(config.start ? { start: config.start } : {}),
      ...(config.target ? { target: config.target } : {}),
    };
    let loaded;
    if (config.source === "suite") {
      if (!config.planId || !config.suiteId) return { message: t("texWidgetChoose") };
      loaded = await loadExecution(
        project,
        { kind: "suite", planId: config.planId, suiteId: config.suiteId, recursive: config.childSuites !== false },
        loadOptions,
      );
    } else {
      let ids = rollupIds(config.items);
      if (!ids.length && config.query?.trim()) {
        const saved = await findSavedQuery(project, config.query);
        if (!saved?.wiql) return { message: t("widgetRollupQueryGone") };
        ids = (await queryIds(project, saved.wiql, ROLLUP_WIDGET_ITEMS)).slice(0, ROLLUP_WIDGET_ITEMS);
      }
      if (!ids.length) return { message: t("texWidgetChoose") };
      loaded = await loadExecution(project, { kind: "items", ids }, loadOptions);
    }
    const calendar = { weekdays: config.weekdays || DEFAULT_CALENDAR.weekdays, holidays: holidayList(config.holidays) };
    return { kind, report: buildReport(loaded, { calendar, remaining: config.remaining || DEFAULT_REMAINING }) };
  }
  if (kind === "maturity" || kind === "realtime") {
    const tool = kind === "maturity" ? "get_maturity" : "get_real_time";
    const run = await runReadTool(ctx, tool, widgetToolArgs(kind, config));
    if (run.error || !run.content) return { message: run.error || t("boardsBroken") };
    return { kind: "visual", content: run.content, tool };
  }
  if (kind === "sprint") {
    const run = await runReadTool(ctx, "get_sprint_report", config.team ? { team: config.team } : {});
    if (run.error || !run.content) return { message: run.error || t("boardsBroken") };
    return { kind, data: JSON.parse(run.content) as Record<string, unknown> };
  }
  const team = config.teamId ? withExtra(shared.limits.teams[config.teamId], shared.extraLimits[teamKey(config.teamId)], month) : undefined;
  if (config.teamId && !team) return { message: t("widgetTeamGone") };
  const docs = (await loadUsage(project.id, month)).filter((doc) => !team || doc.teamId === config.teamId);
  const scope = team?.name || project.name;
  if (kind === "impact") {
    const totals = actionTotals(docs);
    return {
      kind,
      changes: ACTION_KINDS.reduce((sum, item) => sum + totals[item], 0),
      hours: hoursSaved(totals, shared.insights.minutes),
      top: ACTION_KINDS.map((item) => ({ kind: item, count: totals[item] }))
        .filter((row) => row.count)
        .sort((a, b) => b.count - a.count)
        .slice(0, 3),
      scope,
    };
  }
  const priceOf = priceLookup(shared);
  const daily = dailyTotals(docs, month, priceOf);
  const priced = daily.some((day) => day.priced);
  const values = daily.map((day) => (priced ? day.cost : day.tokens));
  const spent = values.reduce((sum, value) => sum + value, 0);
  const forecast = forecastLine(values, new Date().getDate()).total;
  const limit = team ? (priced ? team.cost : team.tokens) : priced ? shared.insights.budget : undefined;
  const format = (value: number) => (priced ? formatMoney(value, shared.currency) : formatTokens(value));
  return {
    kind,
    spent: format(spent),
    limit: limit ? format(limit) : undefined,
    share: limit ? spent / limit : undefined,
    forecast: format(forecast),
    forecastShare: limit ? forecast / limit : undefined,
    over: !!limit && forecast > limit,
    scope,
  };
}

function SprintSummary({ data }: { data: Record<string, unknown> }): React.JSX.Element {
  const sprint = (data.sprint || {}) as { name?: string; workingDays?: number; remainingWorkingDays?: number };
  const totals = (data.totals || {}) as { proposed?: number; inProgress?: number; resolved?: number; completed?: number };
  const work = data.remainingWork as { hours: number; capacityHours?: number } | undefined;
  const points = data.points as { field: string; total: number; done: number } | undefined;
  const attention = (data.attention || {}) as Record<string, { count?: number }>;
  const labels: [string, MessageKey][] = [
    ["blocked", "cardBlocked"],
    ["stale", "cardStale"],
    ["unassigned", "cardUnassigned"],
    ["noEstimate", "cardNoEstimate"],
  ];
  const flags = labels
    .filter(([key]) => attention[key]?.count)
    .map(([key, label]) => ({ key, label: t(label, { date: "" }), count: attention[key].count || 0 }));
  const count = Number(data.count) || 0;
  const segments = [
    { tone: "done", value: totals.completed || 0 },
    { tone: "resolved", value: totals.resolved || 0 },
    { tone: "progress", value: totals.inProgress || 0 },
    { tone: "proposed", value: totals.proposed || 0 },
  ];
  const over = !!work?.capacityHours && work.hours > work.capacityHours;
  return (
    <>
      <p className="widget-sub">
        {sprint.name} · {t("widgetDaysLeft", { left: sprint.remainingWorkingDays ?? "–", total: sprint.workingDays ?? "–" })}
      </p>
      <div className="widget-big">
        {number(Number(data.completedPercent) || 0)}%<span>{t("widgetDone", { done: totals.completed || 0, total: count })}</span>
      </div>
      <div className="widget-segments" role="img" aria-label={segments.map((segment) => `${segment.tone}: ${segment.value}`).join(", ")}>
        {segments.map((segment) =>
          segment.value ? <i key={segment.tone} className={`tone-${segment.tone}`} style={{ flex: segment.value }} /> : null,
        )}
      </div>
      <ul className="widget-list">
        {points && (
          <li>
            <span>{points.field}</span>
            <b>
              {number(points.done)} / {number(points.total)}
            </b>
          </li>
        )}
        {work && (
          <li className={over ? "bad" : undefined}>
            <span>{t("cardRemainingWork")}</span>
            <b>
              {t("cardHours", { hours: number(work.hours) })}
              {work.capacityHours !== undefined ? ` / ${t("cardHours", { hours: number(work.capacityHours) })}` : ""}
            </b>
          </li>
        )}
        {flags.map((flag) => (
          <li key={flag.key} className="warn">
            <span>{flag.label}</span>
            <b>{flag.count}</b>
          </li>
        ))}
        {!flags.length && (
          <li>
            <span>{t("cardNothingToFlag")}</span>
          </li>
        )}
      </ul>
    </>
  );
}

/** How much of the test execution view fits the widget's size. */
export function testsSize(size?: { rowSpan: number; columnSpan: number }): "small" | "medium" | "large" {
  if (!size || size.columnSpan <= 2 || size.rowSpan <= 2) return "small";
  return size.columnSpan <= 4 && size.rowSpan <= 3 ? "medium" : "large";
}

function WidgetView({
  kind,
  config,
  name,
  size,
}: {
  kind: WidgetKind;
  config: WidgetConfig;
  name: string;
  size?: { rowSpan: number; columnSpan: number };
}): React.JSX.Element {
  const [loaded, setLoaded] = React.useState<{ key: string; state: Loaded | { message: string; title?: string } }>();
  const [links, setLinks] = React.useState<{ workItemUrl(id: number): string }>();
  const configKey = `${kind}|${JSON.stringify(config)}`;
  const state = loaded?.key === configKey ? loaded.state : "loading";
  const load = React.useEffectEvent(() => loadWidget(kind, config));
  React.useEffect(() => {
    let active = true;
    void base()
      .then(({ project }) => {
        if (active) setLinks({ workItemUrl: (id: number) => workItemUrl(project, id) });
      })
      .catch(() => undefined);
    load()
      .then((result) => {
        if (active) setLoaded({ key: configKey, state: result });
      })
      .catch((reason: unknown) => {
        if (active) setLoaded({ key: configKey, state: { message: errorText(reason) } });
      });
    return () => {
      active = false;
    };
  }, [configKey]);

  if (state !== "loading" && "kind" in state && state.kind === "visual") {
    return (
      <LinksContext.Provider value={links}>
        <div className="widget widget-visual">
          <ResultCard name={state.tool} content={state.content} collapsed={false} />
        </div>
      </LinksContext.Provider>
    );
  }
  return (
    <div className={`widget widget-${kind}`}>
      <h2 className="widget-title">
        {name ||
          (kind === "goal" && typeof state === "object" && "title" in state && state.title) ||
          t(
            kind === "budget"
              ? "widgetBudgetName"
              : kind === "sprint"
                ? "widgetSprintName"
                : kind === "impact"
                  ? "widgetImpactName"
                  : kind === "rollup"
                    ? "widgetRollupName"
                    : kind === "capacity"
                      ? "capacityWidgetName"
                      : kind === "tests"
                        ? "texTitle"
                        : kind === "maturity"
                          ? "matTitle"
                          : kind === "realtime"
                            ? "rtimeTitle"
                            : "widgetVisualName",
          )}
      </h2>
      {state === "loading" ? (
        <p className="hint">{t("loading")}</p>
      ) : "message" in state ? (
        <p className="widget-message">{state.message}</p>
      ) : state.kind === "goal" ? (
        state.view
      ) : state.kind === "rollup" ? (
        <ul className="widget-rollups">
          {state.rows.map((row) => (
            <li key={row.id}>
              <a href={links?.workItemUrl(row.id)} target="_blank" rel="noreferrer" className="widget-rollup-title">
                #{row.id} {row.title}
              </a>
              {row.summary ? <RollupBar summary={row.summary} capped={row.capped} /> : <p className="box-note">{t("boxNoChildren")}</p>}
            </li>
          ))}
        </ul>
      ) : state.kind === "capacity" ? (
        <CapacityPanel
          data={state.data}
          title={name || t("capacityWidgetName")}
          view={config.view || (state.data.teams.length > 1 ? "team" : "person")}
          filter={{ activities: listOf(config.activities), people: listOf(config.people) }}
          showTotal={config.total !== false}
          tools={false}
          compact
        />
      ) : state.kind === "tests" ? (
        <LinksContext.Provider value={links}>
          <ExecutionBody report={state.report} size={testsSize(size)} />
        </LinksContext.Provider>
      ) : state.kind === "sprint" ? (
        <SprintSummary data={state.data} />
      ) : state.kind === "budget" ? (
        <>
          <p className="widget-sub">
            {state.scope} · {new Date().toLocaleDateString(getLanguage(), { month: "long", year: "numeric" })}
          </p>
          <div className={`widget-big ${(state.share || 0) >= 1 ? "bad" : ""}`}>
            {state.spent}
            {state.limit && <span>{t("widgetOf", { limit: state.limit })}</span>}
          </div>
          {state.share !== undefined && (
            <div className="widget-meter" role="img" aria-label={t("widgetUsedShare", { percent: Math.round(state.share * 100) })}>
              <i
                style={{ width: `${Math.min(100, state.share * 100)}%` }}
                className={state.share >= 1 ? "bad" : state.over ? "warn" : undefined}
              />
              {state.forecastShare !== undefined && (
                <b
                  style={{ left: `${Math.min(100, state.forecastShare * 100)}%` }}
                  title={t("widgetForecast", { value: state.forecast || "" })}
                />
              )}
            </div>
          )}
          <p className={`widget-note ${state.over ? "bad" : ""}`}>
            {t(state.over ? "widgetForecastOver" : "widgetForecast", { value: state.forecast || "" })}
          </p>
          {!state.limit && <p className="widget-note">{t("widgetNoLimit")}</p>}
        </>
      ) : state.kind === "impact" ? (
        <>
          <p className="widget-sub">
            {state.scope} · {new Date().toLocaleDateString(getLanguage(), { month: "long", year: "numeric" })}
          </p>
          <div className="widget-big">
            {number(state.changes)}
            <span>{t("widgetChanges")}</span>
          </div>
          <p className="widget-note good">{t("widgetHoursSaved", { hours: number(state.hours, 1) })}</p>
          <ul className="widget-list">
            {state.top.map((row) => (
              <li key={row.kind}>
                <span>{t(ACTION_LABELS[row.kind])}</span>
                <b>{number(row.count)}</b>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}

export function startWidget(): void {
  SDK.init({ loaded: false, applyTheme: true });
  void SDK.ready().then(() => {
    const kind = widgetKind(SDK.getContributionId());
    if (kind === "visual" || kind === "maturity" || kind === "realtime") preloadCards();
    const root = createRoot(document.getElementById("root") as HTMLElement);
    const render = (settings: WidgetSettings) => {
      root.render(<WidgetView kind={kind} config={parseWidgetConfig(settings)} name={settings?.name || ""} size={settings?.size} />);
      return success();
    };
    register({ preload: () => success(), load: render, reload: render });
    SDK.notifyLoadSucceeded();
  });
}

function WidgetConfiguration({
  kind,
  initial,
  onChange,
}: {
  kind: WidgetKind;
  initial: WidgetConfig;
  onChange: (config: WidgetConfig) => void;
}): React.JSX.Element {
  const [config, setConfig] = React.useState(initial);
  const [boards, setBoards] = React.useState<Board[]>();
  const [teams, setTeams] = React.useState<{ id: string; name: string }[]>();
  const [plans, setPlans] = React.useState<{ id: number; name: string }[]>();
  const [suites, setSuites] = React.useState<{ id: number; name: string }[]>();
  const [error, setError] = React.useState("");
  React.useEffect(() => {
    if (kind !== "tests" || !config.planId) return;
    let active = true;
    base()
      .then(async ({ project }) => {
        const list = await listTestSuites(project, config.planId!);
        if (active)
          setSuites(
            list.map((suite) => ({ id: suite.id, name: suite.parentSuite ? suite.name : `${suite.name} (${t("texWidgetRootSuite")})` })),
          );
      })
      .catch((reason: unknown) => active && setError(errorText(reason)));
    return () => {
      active = false;
    };
  }, [kind, config.planId]);
  React.useEffect(() => {
    base()
      .then(async ({ project, settings }) => {
        if (kind === "rollup") return;
        if (kind === "tests") {
          setPlans((await listTestPlans(project, false)).map((plan) => ({ id: plan.id, name: plan.name })));
          return;
        }
        if (kind === "visual") setBoards(await listBoards(project.id));
        else if (kind === "capacity")
          setTeams((await listProjectTeams(project)).map((team: AdoTeam) => ({ id: team.id, name: team.name })));
        else if (kind === "sprint" || kind === "maturity" || kind === "realtime")
          setTeams((await listProjectTeams(project)).map((team: AdoTeam) => ({ id: team.name, name: team.name })));
        else setTeams(Object.entries(settings.shared.limits.teams).map(([id, team]) => ({ id, name: team.name })));
      })
      .catch((reason: unknown) => setError(errorText(reason)));
  }, [kind]);
  const change = (patch: Partial<WidgetConfig>) => {
    const next = { ...config, ...patch };
    setConfig(next);
    onChange(next);
  };
  const board = boards?.find((item) => item.id === config.boardId);
  if (kind === "capacity" && !error)
    return teams === undefined ? (
      <div className="widget-config">
        <p className="hint">{t("loading")}</p>
      </div>
    ) : (
      <CapacityConfiguration config={config} teams={teams} change={change} />
    );
  if (error)
    return (
      <div className="widget-config">
        <ErrorNote error={error} />
      </div>
    );
  return (
    <div className="widget-config">
      {kind === "visual" &&
        (boards === undefined ? (
          <p className="hint">{t("loading")}</p>
        ) : !boards.length ? (
          <p className="hint">{t("widgetNoBoards")}</p>
        ) : (
          <>
            <label className="field-label" htmlFor="widget-board">
              {t("widgetBoard")}
            </label>
            <select
              id="widget-board"
              className="input"
              value={config.boardId || ""}
              onChange={(event) => change({ boardId: event.target.value || undefined, pinId: undefined })}
            >
              <option value="">{t("widgetSelect")}</option>
              {boards.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
            <label className="field-label" htmlFor="widget-pin">
              {t("widgetChart")}
            </label>
            <select
              id="widget-pin"
              className="input"
              value={config.pinId || ""}
              disabled={!board}
              onChange={(event) => change({ pinId: event.target.value || undefined })}
            >
              <option value="">{t("widgetSelect")}</option>
              {board?.pins.map((pin) => (
                <option key={pin.id} value={pin.id}>
                  {pin.title}
                </option>
              ))}
            </select>
          </>
        ))}
      {kind === "rollup" && (
        <>
          <label className="field-label" htmlFor="widget-items">
            {t("widgetRollupItems")}
          </label>
          <input
            id="widget-items"
            className="input"
            value={config.items || ""}
            placeholder="189, 193"
            onChange={(event) => change({ items: event.target.value || undefined })}
          />
          <label className="field-label" htmlFor="widget-query">
            {t("widgetRollupQuery")}
          </label>
          <input
            id="widget-query"
            className="input"
            value={config.query || ""}
            placeholder="Shared Queries/Open epics"
            onChange={(event) => change({ query: event.target.value || undefined })}
          />
          <p className="hint">{t("widgetRollupHint", { count: ROLLUP_WIDGET_ITEMS })}</p>
        </>
      )}
      {kind === "tests" && <TestsConfiguration config={config} plans={plans} suites={config.planId ? suites : []} change={change} />}
      {kind === "maturity" && <MaturityConfiguration config={config} teams={teams} change={change} />}
      {kind === "realtime" && <RealTimeConfiguration config={config} teams={teams} change={change} />}
      {kind !== "visual" &&
        kind !== "rollup" &&
        kind !== "tests" &&
        kind !== "maturity" &&
        kind !== "realtime" &&
        (teams === undefined ? (
          <p className="hint">{t("loading")}</p>
        ) : (
          <>
            <label className="field-label" htmlFor="widget-team">
              {t("widgetTeam")}
            </label>
            <select
              id="widget-team"
              className="input"
              value={(kind === "sprint" ? config.team : config.teamId) || ""}
              onChange={(event) =>
                change(kind === "sprint" ? { team: event.target.value || undefined } : { teamId: event.target.value || undefined })
              }
            >
              <option value="">{t(kind === "sprint" ? "widgetDashboardTeam" : "widgetWholeProject")}</option>
              {teams.map((team) => (
                <option key={team.id} value={team.id}>
                  {team.name}
                </option>
              ))}
            </select>
            {kind !== "sprint" && !teams.length && <p className="hint">{t("widgetNoTeamLimits")}</p>}
          </>
        ))}
    </div>
  );
}

/** The maturity widget's settings: one unit (a team, an area path or a tag; none is the whole project) and the deployment pipeline. */
function MaturityConfiguration({
  config,
  teams,
  change,
}: {
  config: WidgetConfig;
  teams?: { id: string; name: string }[];
  change: (patch: Partial<WidgetConfig>) => void;
}): React.JSX.Element {
  const unit = { team: undefined, areaPath: undefined, tag: undefined };
  return (
    <>
      <label className="field-label" htmlFor="widget-team">
        {t("widgetTeam")}
      </label>
      <select
        id="widget-team"
        className="input"
        value={config.team || ""}
        disabled={!teams}
        onChange={(event) => change({ ...unit, team: event.target.value || undefined })}
      >
        <option value="">{t(teams ? "widgetWholeProject" : "loading")}</option>
        {teams?.map((team) => (
          <option key={team.id} value={team.id}>
            {team.name}
          </option>
        ))}
      </select>
      <label className="field-label" htmlFor="widget-area">
        {t("matWidgetArea")}
      </label>
      <input
        id="widget-area"
        className="input"
        value={config.areaPath || ""}
        placeholder={"Shop\\Payments"}
        onChange={(event) => change({ ...unit, areaPath: event.target.value || undefined })}
      />
      <label className="field-label" htmlFor="widget-tag">
        {t("matWidgetTag")}
      </label>
      <input
        id="widget-tag"
        className="input"
        value={config.tag || ""}
        onChange={(event) => change({ ...unit, tag: event.target.value || undefined })}
      />
      <p className="hint">{t("matWidgetHint")}</p>
      <label className="field-label" htmlFor="widget-pipeline">
        {t("matWidgetPipeline")}
      </label>
      <input
        id="widget-pipeline"
        className="input"
        value={config.pipeline || ""}
        onChange={(event) => change({ pipeline: event.target.value || undefined })}
      />
    </>
  );
}

/** The real time widget's settings: a team's current sprint, or one work item. */
function RealTimeConfiguration({
  config,
  teams,
  change,
}: {
  config: WidgetConfig;
  teams?: { id: string; name: string }[];
  change: (patch: Partial<WidgetConfig>) => void;
}): React.JSX.Element {
  return (
    <>
      <label className="field-label" htmlFor="widget-team">
        {t("widgetTeam")}
      </label>
      <select
        id="widget-team"
        className="input"
        value={config.team || ""}
        disabled={!teams}
        onChange={(event) => change({ team: event.target.value || undefined })}
      >
        <option value="">{t(teams ? "widgetDashboardTeam" : "loading")}</option>
        {teams?.map((team) => (
          <option key={team.id} value={team.id}>
            {team.name}
          </option>
        ))}
      </select>
      <label className="field-label" htmlFor="widget-items">
        {t("rtimeWidgetItem")}
      </label>
      <input
        id="widget-items"
        className="input"
        value={config.items || ""}
        placeholder="189"
        onChange={(event) => change({ items: event.target.value || undefined })}
      />
      <p className="hint">{t("rtimeWidgetHint")}</p>
    </>
  );
}

/** The capacity widget's settings: teams, sprint, view, filters and the team total. */
function CapacityConfiguration({
  config,
  teams,
  change,
}: {
  config: WidgetConfig;
  teams: { id: string; name: string }[];
  change: (patch: Partial<WidgetConfig>) => void;
}): React.JSX.Element {
  const chosen = config.teams || [];
  const single = chosen.length === 1 ? chosen[0] : undefined;
  const [loadedSprints, setSprints] = React.useState<{ team: string; list: TeamIteration[] }>();
  const sprints = loadedSprints && loadedSprints.team === single ? loadedSprints.list : [];
  React.useEffect(() => {
    let active = true;
    if (!single) return undefined;
    void base()
      .then(({ project }) => listTeamIterations(project, { id: single, name: teams.find((team) => team.id === single)?.name || single }))
      .then((list) => active && setSprints({ team: single, list }))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [single, teams]);
  const toggle = (id: string) => {
    const next = chosen.includes(id) ? chosen.filter((item) => item !== id) : [...chosen, id].slice(0, 30);
    change({ teams: next.length ? next : undefined, sprint: next.length === 1 ? config.sprint : undefined });
  };
  return (
    <div className="widget-config">
      <span className="field-label">{t("widgetTeam")}</span>
      <p className="hint">{t("capacityWidgetTeamsHint")}</p>
      <div className="capacity-team-list compact">
        {teams.map((team) => (
          <label className="check inline" key={team.id}>
            <input type="checkbox" checked={chosen.includes(team.id)} onChange={() => toggle(team.id)} />
            <span>{team.name}</span>
          </label>
        ))}
      </div>
      <label className="field-label" htmlFor="widget-sprint">
        {t("capacitySprintLabel")}
      </label>
      <select
        id="widget-sprint"
        className="input"
        value={single ? config.sprint || "" : ""}
        disabled={!single && chosen.length > 1}
        onChange={(event) => change({ sprint: event.target.value || undefined })}
      >
        <option value="">{t("capacitySprintCurrent")}</option>
        {sprints.map((sprint) => (
          <option key={sprint.id} value={sprint.path}>
            {sprint.path}
          </option>
        ))}
      </select>
      {chosen.length > 1 && <p className="hint">{t("capacityWidgetSprintHint")}</p>}
      <label className="field-label" htmlFor="widget-view">
        {t("capacityViewLabel")}
      </label>
      <select
        id="widget-view"
        className="input"
        value={config.view || ""}
        onChange={(event) => change({ view: CAPACITY_VIEWS.find((option) => option === event.target.value) })}
      >
        <option value="">{t("capacityViewAuto")}</option>
        <option value="team">{t("capacityViewTeam")}</option>
        <option value="person">{t("capacityViewPerson")}</option>
        <option value="activity">{t("capacityViewActivity")}</option>
      </select>
      <label className="field-label" htmlFor="widget-activities">
        {t("capacityWidgetActivities")}
      </label>
      <input
        id="widget-activities"
        className="input"
        value={config.activities || ""}
        placeholder="Development, Testing"
        onChange={(event) => change({ activities: event.target.value || undefined })}
      />
      <label className="field-label" htmlFor="widget-people">
        {t("capacityWidgetPeople")}
      </label>
      <input
        id="widget-people"
        className="input"
        value={config.people || ""}
        onChange={(event) => change({ people: event.target.value || undefined })}
      />
      <p className="hint">{t("capacityWidgetFilterHint")}</p>
      <label className="check">
        <input
          type="checkbox"
          checked={config.total !== false}
          onChange={(event) => change({ total: event.target.checked ? undefined : false })}
        />
        <span>
          <strong>{t("capacityWidgetTotal")}</strong>
          <small>{t("capacityWidgetTotalHint")}</small>
        </span>
      </label>
    </div>
  );
}

const WEEKDAYS = [1, 2, 3, 4, 5, 6, 0];

function TestsConfiguration({
  config,
  plans,
  suites,
  change,
}: {
  config: WidgetConfig;
  plans?: { id: number; name: string }[];
  suites?: { id: number; name: string }[];
  change: (patch: Partial<WidgetConfig>) => void;
}): React.JSX.Element {
  const source = config.source || "items";
  const remaining = config.remaining || [...DEFAULT_REMAINING];
  const weekdays = config.weekdays || DEFAULT_CALENDAR.weekdays;
  const weekdayName = (day: number) =>
    new Date(Date.UTC(2026, 10, 29 + day)).toLocaleDateString(getLanguage(), { weekday: "short", timeZone: "UTC" });
  const toggle = <T,>(list: readonly T[], value: T, on: boolean) =>
    on ? [...new Set([...list, value])] : list.filter((item) => item !== value);
  return (
    <>
      <label className="field-label" htmlFor="widget-source">
        {t("texWidgetSource")}
      </label>
      <select
        id="widget-source"
        className="input"
        value={source}
        onChange={(event) => change({ source: event.target.value as "items" | "suite" })}
      >
        <option value="items">{t("texWidgetItems")}</option>
        <option value="suite">{t("texWidgetSuite")}</option>
      </select>
      {source === "items" ? (
        <>
          <label className="field-label" htmlFor="widget-items">
            {t("widgetRollupItems")}
          </label>
          <input
            id="widget-items"
            className="input"
            value={config.items || ""}
            placeholder="189, 193"
            onChange={(event) => change({ items: event.target.value || undefined })}
          />
          <label className="field-label" htmlFor="widget-query">
            {t("widgetRollupQuery")}
          </label>
          <input
            id="widget-query"
            className="input"
            value={config.query || ""}
            placeholder="Shared Queries/Release 3 stories"
            onChange={(event) => change({ query: event.target.value || undefined })}
          />
        </>
      ) : plans === undefined ? (
        <p className="hint">{t("loading")}</p>
      ) : (
        <>
          <label className="field-label" htmlFor="widget-plan">
            {t("texWidgetPlan")}
          </label>
          <select
            id="widget-plan"
            className="input"
            value={config.planId || ""}
            onChange={(event) => change({ planId: Number(event.target.value) || undefined, suiteId: undefined })}
          >
            <option value="">{t("widgetSelect")}</option>
            {plans.map((plan) => (
              <option key={plan.id} value={plan.id}>
                {plan.name}
              </option>
            ))}
          </select>
          <label className="field-label" htmlFor="widget-suite">
            {t("texWidgetSuitePick")}
          </label>
          <select
            id="widget-suite"
            className="input"
            value={config.suiteId || ""}
            disabled={!config.planId || !suites}
            onChange={(event) => change({ suiteId: Number(event.target.value) || undefined })}
          >
            <option value="">{t("widgetSelect")}</option>
            {(suites || []).map((suite) => (
              <option key={suite.id} value={suite.id}>
                {suite.name}
              </option>
            ))}
          </select>
          <label className="check">
            <input
              type="checkbox"
              checked={config.childSuites !== false}
              onChange={(event) => change({ childSuites: event.target.checked ? undefined : false })}
            />
            <span>{t("texWidgetChildren")}</span>
          </label>
        </>
      )}
      <label className="field-label" htmlFor="widget-start">
        {t("texWidgetStart")}
      </label>
      <input
        id="widget-start"
        type="date"
        className="input"
        value={config.start || ""}
        onChange={(event) => change({ start: event.target.value || undefined })}
      />
      <label className="field-label" htmlFor="widget-target">
        {t("texTarget")}
      </label>
      <input
        id="widget-target"
        type="date"
        className="input"
        value={config.target || ""}
        onChange={(event) => change({ target: event.target.value || undefined })}
      />
      <p className="hint">{t("texWidgetDatesHint")}</p>
      <span className="field-label">{t("texWidgetRemaining")}</span>
      {OUTCOME_GROUPS.map((group) => (
        <label key={group} className="check">
          <input
            type="checkbox"
            checked={remaining.includes(group)}
            onChange={(event) => change({ remaining: toggle(remaining, group, event.target.checked) })}
          />
          <span>{t(OUTCOME_LABEL[group])}</span>
        </label>
      ))}
      <span className="field-label">{t("texWidgetWeekdays")}</span>
      <div className="tex-weekdays">
        {WEEKDAYS.map((day) => (
          <label key={day} className="check">
            <input
              type="checkbox"
              checked={weekdays.includes(day)}
              onChange={(event) => change({ weekdays: toggle(weekdays, day, event.target.checked).sort() })}
            />
            <span>{weekdayName(day)}</span>
          </label>
        ))}
      </div>
      <label className="field-label" htmlFor="widget-holidays">
        {t("texWidgetHolidays")}
      </label>
      <input
        id="widget-holidays"
        className="input"
        value={config.holidays || ""}
        placeholder="2026-12-25, 2026-12-26"
        onChange={(event) => change({ holidays: event.target.value || undefined })}
      />
    </>
  );
}

export function startWidgetConfiguration(): void {
  SDK.init({ loaded: false, applyTheme: true });
  void SDK.ready().then(() => {
    const kind = widgetKind(SDK.getContributionId());
    const root = createRoot(document.getElementById("root") as HTMLElement);
    let current: WidgetConfig = {};
    register({
      load: (settings: WidgetSettings, context: ConfigurationContext) => {
        current = parseWidgetConfig(settings);
        root.render(
          <WidgetConfiguration
            kind={kind}
            initial={current}
            onChange={(next) => {
              current = next;
              void context.notify(CONFIGURATION_CHANGE, { data: { data: JSON.stringify(next) } });
            }}
          />,
        );
        return success();
      },
      onSave: () => Promise.resolve({ customSettings: { data: JSON.stringify(current) }, isValid: true }),
    });
    SDK.notifyLoadSucceeded();
  });
}
