import * as React from "react";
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
import { ResultCard } from "../../chat/resultCard";
import { detectLanguage, getLanguage, loadLanguage, MessageKey, setLanguage, t } from "../../i18n";
import { errorText } from "../../lib/errors";
import { runReadTool } from "./pinRunner";
import { ACTION_KINDS, ActionKind, LoadedSettings, loadSettings, teamKey, withExtra } from "../../settings/settingsStore";
import { formatMoney, formatTokens, loadUsage, monthKey, priceLookup } from "../usage/usage";
import { actionTotals, dailyTotals, forecastLine, hoursSaved } from "../usage/usageInsights";

export type WidgetKind = "visual" | "budget" | "sprint" | "impact" | "rollup" | "capacity";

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
            : "visual";
}

export function parseWidgetConfig(settings?: WidgetSettings): WidgetConfig {
  try {
    const value = JSON.parse(settings?.customSettings?.data || "{}") as Record<string, unknown>;
    if (!value || typeof value !== "object") return {};
    const pick = (key: string, max = 120) => (typeof value[key] === "string" ? String(value[key]).slice(0, max) : undefined);
    return {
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
    };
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
  | { kind: "capacity"; data: CapacityOverview };

async function loadWidget(kind: WidgetKind, config: WidgetConfig): Promise<Loaded | { message: string }> {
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

function WidgetView({ kind, config, name }: { kind: WidgetKind; config: WidgetConfig; name: string }): React.JSX.Element {
  const [loaded, setLoaded] = React.useState<{ key: string; state: Loaded | { message: string } }>();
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
                      : "widgetVisualName",
          )}
      </h2>
      {state === "loading" ? (
        <p className="hint">{t("loading")}</p>
      ) : "message" in state ? (
        <p className="widget-message">{state.message}</p>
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
    const root = createRoot(document.getElementById("root") as HTMLElement);
    const render = (settings: WidgetSettings) => {
      root.render(<WidgetView kind={kind} config={parseWidgetConfig(settings)} name={settings?.name || ""} />);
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
  const [error, setError] = React.useState("");
  React.useEffect(() => {
    base()
      .then(async ({ project, settings }) => {
        if (kind === "rollup") return;
        if (kind === "visual") setBoards(await listBoards(project.id));
        else if (kind === "capacity")
          setTeams((await listProjectTeams(project)).map((team: AdoTeam) => ({ id: team.id, name: team.name })));
        else if (kind === "sprint")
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
        <p className="error-text" role="alert">
          {error}
        </p>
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
      {kind !== "visual" &&
        kind !== "rollup" &&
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
