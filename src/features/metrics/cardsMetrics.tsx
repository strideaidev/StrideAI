import * as React from "react";
import { CardActionsContext, CardModule, Dict, LinksContext, rows } from "../../chat/cards";
import { colorAt, ColumnChart, LineChart, ScatterChart, StackedAreaChart, Tile, useWidth, VisualCard } from "../../chat/charts";
import { getLanguage, t } from "../../i18n";

export const metricCards: CardModule = {
  tools: ["get_metric_tiles", "get_burnup", "get_cumulative_flow", "get_flow_metrics"],
  render: (name, data) => <MetricToolCard name={name} data={data} />,
};

function MetricToolCard({ name, data }: { name: string; data: Dict }): React.JSX.Element | null {
  switch (name) {
    case "get_metric_tiles":
      return rows(data.tiles).length ? <MetricTilesCard data={data} /> : null;
    case "get_burnup":
      return rows(data.points).length ? <BurnupCard data={data} /> : null;
    case "get_cumulative_flow":
      return rows(data.dates).length > 1 && rows(data.states).length ? <CumulativeFlowCard data={data} /> : null;
    case "get_flow_metrics":
      return <FlowMetricsCard data={data} />;
    default:
      return null;
  }
}

const number = (value: number | undefined, digits = 1) =>
  value === undefined ? "–" : new Intl.NumberFormat(getLanguage(), { maximumFractionDigits: digits }).format(value);
const day = (iso: string | undefined, year = false) =>
  iso
    ? new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString(getLanguage(), {
        day: "numeric",
        month: "short",
        ...(year ? { year: "numeric" } : {}),
      })
    : "–";
const daysText = (value: number | undefined) => (value === undefined ? "–" : t("cardDaysCount", { count: number(value) }));
const str = (value: unknown) => (typeof value === "string" ? value : "");

interface TileData {
  title: string;
  value?: number;
  format?: string;
  tone?: "good" | "warning" | "bad";
  formula?: string;
  previous?: number;
  change?: number;
  compareDate?: string;
  compareNote?: string;
  higherIsBetter?: boolean;
  queries?: { name: string; value?: number; count: number; aggregate: string; field?: string; wiql: string; savedQuery?: string }[];
  note?: string;
  error?: string;
}

function formatValue(value: number | undefined, format: string | undefined): string {
  if (value === undefined) return "–";
  switch (format) {
    case "percent":
      return `${number(value)}%`;
    case "days":
      return daysText(value);
    case "hours":
      return `${number(value)} h`;
    case "points":
      return `${number(value)} ${t("unitPoints")}`;
    case "currency":
      return number(value, 2);
    default:
      return number(value, value !== 0 && Math.abs(value) < 10 ? 2 : 1);
  }
}

function MetricTile({ tile }: { tile: TileData }): React.JSX.Element {
  const box = React.useRef<HTMLDivElement>(null);
  const width = useWidth(box, 200, 140);
  const actions = React.useContext(CardActionsContext);
  const chars = Math.max(10, Math.floor((width - 28) / 7.2));
  const label = tile.title.length > chars ? `${tile.title.slice(0, chars - 1)}…` : tile.title;
  const change = tile.change;
  const trendTone =
    change === undefined || change === 0 || tile.higherIsBetter === undefined
      ? "neutral"
      : change > 0 === tile.higherIsBetter
        ? "good"
        : "bad";
  const trend = tile.error
    ? tile.error
    : change === undefined
      ? tile.compareNote || tile.note || ""
      : change === 0
        ? t("tileNoChange", { date: day(tile.compareDate) })
        : t("tileSince", { change: `${change > 0 ? "▲ +" : "▼ "}${formatValue(change, tile.format)}`, date: day(tile.compareDate) });
  const parts = (tile.queries || []).map((query) =>
    t("tileQueryValue", {
      name: query.name,
      value: formatValue(query.value, query.aggregate === "cycleTime" || query.aggregate === "leadTime" ? "days" : "number"),
    }),
  );
  const tooltip = [tile.title, tile.formula ? `= ${tile.formula}` : "", ...parts, tile.note || ""].filter(Boolean).join("\n");
  return (
    <div className={`metric-tile ${tile.error ? "error" : tile.tone || ""}`} ref={box}>
      <svg
        width={width}
        height={100}
        role="img"
        aria-label={`${tile.title}: ${tile.error ? t("tileError") : formatValue(tile.value, tile.format)}. ${trend}`}
      >
        <title>{tooltip}</title>
        <rect className="metric-tile-box" x={0.5} y={0.5} width={width - 1} height={99} rx={12} />
        <text className="metric-tile-label" x={14} y={24}>
          {label}
        </text>
        <text className="metric-tile-value" x={14} y={60}>
          {tile.error ? t("tileError") : formatValue(tile.value, tile.format)}
        </text>
        <text className={`metric-tile-trend ${trendTone}`} x={14} y={84}>
          {trend.length > chars + 4 ? `${trend.slice(0, chars + 3)}…` : trend}
        </text>
      </svg>
      {actions && !tile.error && (
        <button
          type="button"
          className="link-button metric-tile-items"
          onClick={() => actions.ask(t("tileAskItems", { title: tile.title }))}
        >
          {t("tileShowItems")}
        </button>
      )}
    </div>
  );
}

function MetricTilesCard({ data }: { data: Dict }): React.JSX.Element {
  const tiles = rows<TileData>(data.tiles);
  return (
    <VisualCard
      title={t("tilesTitle")}
      hint={[str(data.team), t("tilesHint", { date: day(str(data.today), true) })].filter(Boolean).join(" · ")}
      how={t("tilesHow")}
      csv={() => [
        [
          "Tile",
          t("csvValue"),
          "Format",
          "Previous",
          "Change",
          "Compared with",
          "Formula",
          "Query",
          "Aggregate",
          "Field",
          "Query value",
          "Items",
          "WIQL",
        ],
        ...tiles.flatMap((tile) =>
          (tile.queries || [{ name: "", aggregate: "", count: 0, wiql: "" } as NonNullable<TileData["queries"]>[number]]).map((query) => [
            tile.title,
            tile.value,
            tile.format,
            tile.previous,
            tile.change,
            tile.compareDate,
            tile.formula,
            query.name,
            query.aggregate,
            query.field,
            query.value,
            query.count,
            query.savedQuery || query.wiql,
          ]),
        ),
      ]}
    >
      <div className="metric-tiles">
        {tiles.map((tile, index) => (
          <MetricTile key={`${tile.title}-${index}`} tile={tile} />
        ))}
      </div>
    </VisualCard>
  );
}

interface Forecast {
  remaining?: number;
  ratePerWeek?: number;
  scopePerWeek?: number;
  forecastDate?: string;
  range?: { early?: string; late?: string };
  withScopeGrowth?: string;
  scopeOutpacesWork?: boolean;
  projection?: { date: string; scope: number; done: number }[];
  done?: boolean;
  error?: string;
}

function BurnupCard({ data }: { data: Dict }): React.JSX.Element {
  const points = rows<{ date: string; scope: number; done: number }>(data.points);
  const forecast = (data.forecast || {}) as Forecast;
  const projection = forecast.projection || [];
  const all = [...points, ...projection];
  const last = points[points.length - 1];
  const unit = data.unit === "points" ? t("unitPoints") : t("cardItemsUnit");
  const labels = all.map((point) => day(point.date));
  const history = points.length;
  const targetDate = str(data.targetDate);
  const daysLate = typeof data.daysLate === "number" ? data.daysLate : undefined;
  const targetIndex = targetDate ? all.findIndex((point) => point.date >= targetDate) : -1;
  const percent = last.scope ? Math.round((last.done / last.scope) * 100) : 0;
  const title =
    str(data.title) ||
    (typeof data.rootId === "number"
      ? `${t("burnupTitle")} · #${data.rootId}`
      : str(data.savedQuery)
        ? `${t("burnupTitle")} · ${str(data.savedQuery)}`
        : t("burnupTitle"));
  const series = [
    { name: t("seriesScope"), values: all.map((point) => point.scope), color: colorAt(1) },
    { name: t("seriesDone"), values: all.map((point, index) => (index < history ? point.done : null)), color: colorAt(0), area: true },
    ...(projection.length
      ? [
          {
            name: t("seriesForecast"),
            values: all.map((point, index) => (index === history - 1 ? last.done : index >= history ? point.done : null)),
            color: colorAt(2),
            dashed: true,
          },
        ]
      : []),
  ];
  const targetText = targetDate
    ? `${t("burnupTarget", { date: day(targetDate) })}${daysLate === undefined ? "" : ` · ${daysLate > 0 ? (daysLate === 1 ? t("burnupLateOne") : t("burnupLate", { count: daysLate })) : daysLate < 0 ? (daysLate === -1 ? t("burnupEarlyOne") : t("burnupEarly", { count: -daysLate })) : t("burnupOnTime")}`}`
    : undefined;
  return (
    <VisualCard
      title={title}
      hint={t("burnupHint", { done: number(last.done), scope: number(last.scope), unit, percent: `${percent}%` })}
      how={`${t("burnupHow")} ${str(data.note)}`.trim()}
      csv={() => [
        [t("csvDate"), t("seriesScope"), t("seriesDone"), t("seriesForecast")],
        ...points.map((point) => [point.date, point.scope, point.done, undefined]),
        ...projection.map((point) => [point.date, point.scope, undefined, point.done]),
      ]}
    >
      <div className="tiles compact">
        <Tile label={t("burnupDone")} value={`${percent}%`} detail={`${number(last.done)} / ${number(last.scope)} ${unit}`} />
        <Tile label={t("burnupPace")} value={number(forecast.ratePerWeek)} detail={t("burnupPerWeek", { count: unit })} />
        <Tile
          label={t("burnupForecast")}
          value={forecast.done ? "✓" : day(forecast.forecastDate, true)}
          tone={daysLate !== undefined && daysLate > 0 ? "bad" : daysLate !== undefined ? "good" : undefined}
          detail={
            forecast.range?.early && forecast.range?.late
              ? t("burnupRange", { early: day(forecast.range.early), late: day(forecast.range.late) })
              : targetText
          }
        />
        {targetText && forecast.range?.early && (
          <Tile
            label={t("rescheduleTarget")}
            value={day(targetDate, true)}
            detail={targetText.split(" · ")[1]}
            tone={daysLate !== undefined && daysLate > 0 ? "bad" : undefined}
          />
        )}
      </div>
      <LineChart
        labels={labels}
        series={series}
        format={(value) => number(value)}
        height={250}
        markers={[
          { index: history - 1, label: t("timelineToday") },
          ...(targetIndex >= 0
            ? [
                {
                  index: targetIndex,
                  label: t("burnupTarget", { date: day(targetDate) }),
                  tone: (daysLate !== undefined && daysLate > 0 ? "bad" : undefined) as "bad" | undefined,
                },
              ]
            : []),
        ]}
      />
      {Boolean(forecast.error || forecast.scopeOutpacesWork || forecast.withScopeGrowth || data.unitNote) && (
        <div className="data-note warn">
          {forecast.error ||
            (forecast.scopeOutpacesWork
              ? t("burnupScopeOutpaces")
              : forecast.withScopeGrowth
                ? t("burnupScopeGrowth", { count: number(forecast.scopePerWeek), date: day(forecast.withScopeGrowth, true) })
                : "")}
          {data.unitNote ? ` ${str(data.unitNote)}` : ""}
        </div>
      )}
    </VisualCard>
  );
}

const CATEGORY_COLORS: Record<string, string[]> = {
  Completed: ["#1f8a73", "#2a9d8f", "#4fb39f"],
  Resolved: ["#7b61c9", "#9f8be0"],
  InProgress: ["#3b82c4", "#6aa7dc", "#4a7fb0", "#94c1e8"],
  Proposed: ["#b9c0ca", "#d9a520", "#8f98a5"],
};

function CumulativeFlowCard({ data }: { data: Dict }): React.JSX.Element {
  const dates = rows<string>(data.dates);
  const states = rows<{ name: string; category: string }>(data.states);
  const counts = rows<number[]>(data.counts);
  const summary = (data.summary || {}) as { inProgressStart?: number; inProgressNow?: number; addedPerWeek?: number; donePerWeek?: number };
  const used: Record<string, number> = {};
  const series = states.map((state, index) => {
    const palette = CATEGORY_COLORS[state.category] || ["#6b7280"];
    const color = palette[(used[state.category] = (used[state.category] ?? -1) + 1) % palette.length];
    return { name: state.name, values: counts.map((snapshot) => snapshot[index] || 0), color };
  });
  const growing = (summary.addedPerWeek || 0) > (summary.donePerWeek || 0) + 0.5;
  return (
    <VisualCard
      title={str(data.title) || t("cfdTitle", { team: str(data.team) })}
      hint={
        summary.inProgressNow !== undefined
          ? t("cfdHint", { now: number(summary.inProgressNow, 0), start: number(summary.inProgressStart, 0) })
          : undefined
      }
      how={t("cfdHow")}
      csv={() => [
        [t("csvDate"), ...states.map((state) => state.name)],
        ...dates.map((date, index) => [date, ...states.map((_, column) => counts[index]?.[column] || 0)]),
      ]}
    >
      <div className="tiles compact">
        <Tile
          label={t("cfdInProgress")}
          value={number(summary.inProgressNow, 0)}
          detail={`${day(dates[0])}: ${number(summary.inProgressStart, 0)}`}
          tone={
            (summary.inProgressNow || 0) > (summary.inProgressStart || 0) * 1.3 &&
            (summary.inProgressNow || 0) - (summary.inProgressStart || 0) >= 3
              ? "warning"
              : undefined
          }
        />
        <Tile label={t("cfdAdded")} value={number(summary.addedPerWeek)} tone={growing ? "warning" : undefined} />
        <Tile label={t("cfdFinished")} value={number(summary.donePerWeek)} />
      </div>
      <StackedAreaChart labels={dates.map((date) => day(date))} series={series} format={(value) => number(value, 0)} />
      {growing && <div className="data-note warn">{t("cfdGrowing")}</div>}
    </VisualCard>
  );
}

type FlowView = "scatter" | "throughput" | "velocity";
type Stats = { median?: number; p85?: number; p95?: number; average?: number };

function FlowMetricsCard({ data }: { data: Dict }): React.JSX.Element {
  const links = React.useContext(LinksContext);
  const cycle = data.cycleTimeDays as Stats | undefined;
  const lead = data.leadTimeDays as Stats | undefined;
  const weeks = rows<{ week: string; count: number }>(data.throughputPerWeek);
  const velocity = rows<{ sprint: string; items: number; points?: number }>(data.velocity);
  const usePoints = velocity.some((sprint) => (sprint.points || 0) > 0);
  const range = data.velocityRange as { average: number; min: number; max: number } | undefined;
  const scatter = rows<[number, string, number]>(data.scatter);
  const scatterStats = data.scatterMetric === "lead" ? lead : cycle;
  const forecast = data.forecast as
    { forecast?: { confidence: string; date: string; weeks: number }[]; remaining?: number; error?: string } | undefined;
  const byDate = data.forecastByDate as
    { forecast?: { confidence: string; atLeastItems: number }[]; date?: string; error?: string } | undefined;
  const views: FlowView[] = [
    ...(scatter.length ? ["scatter" as const] : []),
    ...(weeks.length ? ["throughput" as const] : []),
    ...(velocity.length ? ["velocity" as const] : []),
  ];
  const [view, setView] = React.useState<FlowView | undefined>(views[0]);
  const shown = view && views.includes(view) ? view : views[0];
  const velocityUnit = usePoints ? str(data.velocityUnit) : t("cardItemsUnit");
  const label = (key: FlowView) =>
    key === "scatter"
      ? data.scatterMetric === "lead"
        ? t("flowLeadScatter")
        : t("flowScatter")
      : key === "throughput"
        ? t("flowThroughput")
        : t("flowVelocity");
  const how = shown === "scatter" ? t("flowHowScatter") : shown === "velocity" ? t("flowHowVelocity") : t("flowHowThroughput");
  const csv = (): (string | number | undefined)[][] => {
    if (shown === "scatter") return [["ID", t("csvDate"), label("scatter")], ...scatter.map(([id, closed, days]) => [id, closed, days])];
    if (shown === "velocity")
      return [["Sprint", velocityUnit], ...velocity.map((sprint) => [sprint.sprint, usePoints ? sprint.points || 0 : sprint.items])];
    return [[t("csvDate"), t("cardThroughput")], ...weeks.map((week) => [week.week, week.count])];
  };
  return (
    <VisualCard
      title={t("cardFlow", { team: str(data.team) })}
      hint={t("cardLastWeeks", { count: Number(data.weeks) || 0 })}
      how={how}
      csv={views.length ? csv : undefined}
      controls={
        views.length > 1 ? (
          <div className="chips">
            {views.map((key) => (
              <button
                key={key}
                type="button"
                className={`chip ${shown === key ? "on" : ""}`}
                aria-pressed={shown === key}
                onClick={() => setView(key)}
              >
                {label(key)}
              </button>
            ))}
          </div>
        ) : undefined
      }
    >
      <div className="tiles compact">
        <Tile
          label={t("cardCompletedItems")}
          value={number(data.completed as number, 0)}
          detail={t("cardPerWeek", { count: number(data.averageThroughputPerWeek as number) })}
        />
        {cycle && <Tile label={t("cardCycleTime")} value={daysText(cycle.median)} detail={t("cardP85", { value: daysText(cycle.p85) })} />}
        {lead && <Tile label={t("cardLeadTime")} value={daysText(lead.median)} detail={t("cardP85", { value: daysText(lead.p85) })} />}
        {typeof data.workInProgress === "number" && <Tile label={t("cardWip")} value={number(data.workInProgress, 0)} />}
      </div>
      {shown === "scatter" && scatterStats && (
        <div>
          <p className="hint">{t("flowScatterHint")}</p>
          <ScatterChart
            points={scatter.map(([id, closed, days]) => ({
              x: Date.parse(`${closed}T12:00:00`),
              y: days,
              label: t("flowItemDays", { id, days: daysText(days), date: day(closed) }),
              url: links?.workItemUrl(id),
            }))}
            lines={[
              [50, scatterStats.median],
              [85, scatterStats.p85],
              [95, scatterStats.p95],
            ]
              .filter((entry): entry is [number, number] => typeof entry[1] === "number")
              .map(([p, value]) => ({ value, label: t("flowPercentile", { p, value: daysText(value) }) }))}
            format={(value) => number(value, 0)}
            xFormat={(time) => day(new Date(time).toISOString())}
          />
        </div>
      )}
      {shown === "throughput" && (
        <ColumnChart
          labels={weeks.map((week) => day(week.week))}
          values={weeks.map((week) => week.count)}
          format={(value) => number(value, 0)}
          reference={
            typeof data.averageThroughputPerWeek === "number"
              ? { value: data.averageThroughputPerWeek, label: t("flowAverage", { value: number(data.averageThroughputPerWeek) }) }
              : undefined
          }
        />
      )}
      {shown === "velocity" && (
        <ColumnChart
          labels={velocity.map((sprint) => sprint.sprint)}
          values={velocity.map((sprint) => (usePoints ? sprint.points || 0 : sprint.items))}
          format={(value) => number(value)}
          color={colorAt(1)}
          reference={
            range ? { value: range.average, label: t("flowAverage", { value: `${number(range.average)} ${velocityUnit}` }) } : undefined
          }
          band={
            range && range.max > range.min
              ? { low: range.min, high: range.max, label: t("flowRange", { min: number(range.min), max: number(range.max) }) }
              : undefined
          }
        />
      )}
      {forecast?.forecast && (
        <div className="forecast">
          <span className="section-label">{t("cardForecastWhen", { count: forecast.remaining ?? 0 })}</span>
          <div className="forecast-row">
            {forecast.forecast.map((entry) => (
              <div className="forecast-cell" key={entry.confidence}>
                <b>{day(entry.date)}</b>
                <small>{entry.confidence}</small>
              </div>
            ))}
          </div>
        </div>
      )}
      {byDate?.forecast && (
        <div className="forecast">
          <span className="section-label">{t("cardForecastBy", { date: day(byDate.date) })}</span>
          <div className="forecast-row">
            {byDate.forecast.map((entry) => (
              <div className="forecast-cell" key={entry.confidence}>
                <b>{t("cardAtLeast", { count: entry.atLeastItems })}</b>
                <small>{entry.confidence}</small>
              </div>
            ))}
          </div>
        </div>
      )}
      {(forecast?.error || byDate?.error || str(data.note)) && (
        <div className="data-note warn">{forecast?.error || byDate?.error || str(data.note)}</div>
      )}
    </VisualCard>
  );
}
