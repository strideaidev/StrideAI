import * as React from "react";
import { CardActionsContext, CardModule, Dict, LinksContext } from "../../chat/cards";
import { pointerX, useWidth, VisualCard, zoomOf } from "../../chat/charts";
import { getLanguage, MessageKey, t } from "../../i18n";
import { safeHref } from "../../lib/safeUrl";
import { fromDay, toDay } from "./timeline";

export const timelineCards: CardModule = {
  tools: ["get_timeline"],
  render: (_name, data) => (Array.isArray(data.rows) && data.rows.length ? <TimelineCard data={data} /> : null),
};

interface Row {
  id: number;
  title: string;
  type: string;
  state: string;
  depth: number;
  parentId?: number;
  hasChildren: boolean;
  group?: string;
  assignedTo?: string;
  start?: string;
  end?: string;
  forecastEnd?: string;
  target?: string;
  source: string;
  progress?: number;
  done: boolean;
  overdue: boolean;
  beyondTarget: boolean;
  critical: boolean;
  milestone: boolean;
  predecessors?: number[];
  wasStart?: string;
  wasEnd?: string;
}

interface Group {
  name: string;
  status: "done" | "onTrack" | "atRisk" | "late" | "unscheduled";
  start?: string;
  end?: string;
  items: number;
  done: number;
  reasons: { id: number; title: string; reason: "overdue" | "beyondTarget"; days: number }[];
}

interface WhatIf {
  shifts: { id: number; days: number; title?: string }[];
  moved: { id: number; days: number }[];
  endBefore?: string;
  endAfter?: string;
}

type Zoom = "weeks" | "months" | "quarters";
type Line = { kind: "group"; group: Group } | { kind: "item"; row: Row };

const ROW = 28;
const HEADER = 46;
const PX_PER_DAY: Record<Zoom, number> = { weeks: 10, months: 3.2, quarters: 1.2 };
const COLORS = { bar: "#1f8a73", done: "#9cc5b7", overdue: "#c4314b", beyond: "#e8a200", parent: "#3d7d70" };
const STATUS_KEYS: Record<Group["status"], MessageKey> = {
  done: "timelineStatusDone",
  onTrack: "timelineStatusOnTrack",
  atRisk: "timelineStatusAtRisk",
  late: "timelineStatusLate",
  unscheduled: "timelineStatusUnscheduled",
};
const SOURCE_KEYS: Record<string, MessageKey> = {
  dates: "timelineSourceDates",
  iteration: "timelineSourceIteration",
  children: "timelineSourceChildren",
  predecessor: "timelineSourcePredecessor",
  estimate: "timelineSourceEstimate",
  none: "timelineNoDates",
};

const shortDate = (iso?: string) =>
  iso ? new Date(`${iso}T00:00:00`).toLocaleDateString(getLanguage(), { day: "numeric", month: "short", year: "numeric" }) : "–";
const signed = (days: number) => (days > 0 ? `+${days}` : String(days));
const statusColor = (status: Group["status"]) =>
  status === "late" ? COLORS.overdue : status === "atRisk" ? COLORS.beyond : status === "done" ? COLORS.done : COLORS.bar;

function TimelineCard({ data }: { data: Dict }): React.JSX.Element {
  const rows = (data.rows as unknown[]).filter(
    (row): row is Row => !!row && typeof row === "object" && typeof (row as Row).id === "number",
  );
  const groups = data.groups as Group[] | undefined;
  const [loadedDay] = React.useState(() => Math.floor(Date.now() / 86_400_000));
  const today = String(data.today || fromDay(loadedDay));
  const whatIf = data.whatIf as WhatIf | undefined;
  const counts = (data.counts || {}) as Record<string, number>;
  const links = React.useContext(LinksContext);
  const actions = React.useContext(CardActionsContext);
  const box = React.useRef<HTMLDivElement>(null);
  const scroller = React.useRef<HTMLDivElement>(null);
  const width = useWidth(box);
  const [closed, setClosed] = React.useState<Set<string>>(new Set());
  const [showCritical, setShowCritical] = React.useState(true);
  const [showLinks, setShowLinks] = React.useState(true);
  const [showAll, setShowAll] = React.useState(false);
  const [drag, setDrag] = React.useState<{ id: number; x: number; days: number }>();
  const [moves, setMoves] = React.useState<Record<number, number>>({});
  const [hover, setHover] = React.useState<{ row: Row; x: number; y: number }>();

  const days = rows
    .flatMap((row) => [row.start, row.end, row.forecastEnd, row.target, row.wasStart, row.wasEnd])
    .filter((day): day is string => !!day)
    .map(toDay);
  const todayDay = toDay(today);
  const first = Math.min(todayDay, ...days) - 3;
  const last = Math.max(todayDay, ...days) + 4;
  const span = Math.max(14, last - first);
  const [zoom, setZoom] = React.useState<Zoom>(span <= 80 ? "weeks" : span <= 430 ? "months" : "quarters");

  const byId = new Map(rows.map((row) => [row.id, row]));
  const hiddenByParent = (row: Row): boolean => {
    for (let parent = row.parentId; parent !== undefined; parent = byId.get(parent)?.parentId) {
      if (closed.has(`i${parent}`)) return true;
      if (!byId.has(parent)) break;
    }
    return false;
  };
  const lines: Line[] = [];
  if (groups) {
    for (const group of groups) {
      lines.push({ kind: "group", group });
      if (closed.has(`g${group.name}`)) continue;
      rows.filter((row) => (row.group || "") === group.name && !hiddenByParent(row)).forEach((row) => lines.push({ kind: "item", row }));
    }
  } else {
    rows.filter((row) => !hiddenByParent(row)).forEach((row) => lines.push({ kind: "item", row }));
  }
  const limit = 60;
  const visible = showAll ? lines : lines.slice(0, limit);

  const labelWidth = Math.max(180, Math.min(320, Math.round(width * 0.34)));
  const chartWidth = Math.max(width - labelWidth - 4, Math.round(span * PX_PER_DAY[zoom]));
  const px = chartWidth / span;
  const x = (day: number) => (day - first) * px;
  const height = HEADER + visible.length * ROW + 6;
  const rowY = new Map<number, number>();
  visible.forEach((line, index) => {
    if (line.kind === "item") rowY.set(line.row.id, HEADER + index * ROW);
  });

  const todayLeft = x(todayDay);
  React.useEffect(() => {
    if (scroller.current) scroller.current.scrollLeft = Math.max(0, todayLeft - scroller.current.clientWidth / 3);
  }, [zoom, chartWidth, todayLeft]);

  const ticks: { day: number; label: string; major: boolean }[] = [];
  for (let day = first; day <= last; day++) {
    const date = new Date(day * 86_400_000);
    const dayOfMonth = date.getUTCDate();
    const month = date.getUTCMonth();
    if (zoom === "weeks" && date.getUTCDay() === 1) {
      ticks.push({
        day,
        label: date.toLocaleDateString(getLanguage(), { day: "numeric", month: "short", timeZone: "UTC" }),
        major: dayOfMonth <= 7,
      });
    } else if (zoom === "months" && dayOfMonth === 1) {
      ticks.push({
        day,
        label: date.toLocaleDateString(getLanguage(), {
          month: "short",
          ...(month === 0 || !ticks.length ? { year: "numeric" } : {}),
          timeZone: "UTC",
        }),
        major: month === 0,
      });
    } else if (zoom === "quarters" && dayOfMonth === 1 && month % 3 === 0) {
      ticks.push({ day, label: `Q${month / 3 + 1} ${date.getUTCFullYear()}`, major: month === 0 });
    }
  }

  const shiftOf = (row: Row) => (moves[row.id] || 0) + (drag?.id === row.id ? drag.days : 0);
  const fill = (row: Row) =>
    row.done ? COLORS.done : row.overdue ? COLORS.overdue : row.beyondTarget ? COLORS.beyond : row.hasChildren ? COLORS.parent : COLORS.bar;
  const canDrag = (row: Row) => !!actions && !row.done && !row.hasChildren && !!row.start && !!row.end;

  const onPointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    if (!drag) return;
    // clientX moves in screen pixels; under CSS zoom a day is px times the zoom on screen.
    setDrag({ ...drag, days: Math.round((event.clientX - drag.x) / (px * (scroller.current ? zoomOf(scroller.current) : 1))) });
  };
  const onPointerUp = () => {
    if (!drag) return;
    if (drag.days) setMoves((current) => ({ ...current, [drag.id]: (current[drag.id] || 0) + drag.days }));
    setDrag(undefined);
  };
  const moveList = Object.entries(moves)
    .filter(([, value]) => value)
    .map(([id, value]) => {
      const row = byId.get(Number(id))!;
      return { row, days: value, start: fromDay(toDay(row.start!) + value), target: fromDay(toDay(row.end!) + value) };
    });
  const changeText = (list: { row: Row; start: string; target: string }[]) =>
    list.map((item) => `#${item.row.id} start ${item.start} target ${item.target}`).join("; ");
  // Parents take their span from their children, so only leaf items get new dates; an epic's target date stays as the business set it.
  const whatIfApply = whatIf
    ? rows
        .filter((row) => row.wasEnd && row.start && row.end && !row.done && !row.hasChildren)
        .map((row) => {
          const length = toDay(row.end!) - toDay(row.start!);
          const shifted = whatIf.shifts.some((shift) => shift.id === row.id);
          const target = shifted ? row.end! : row.forecastEnd || row.end!;
          return { row, start: shifted ? row.start! : fromDay(toDay(target) - length), target };
        })
        .filter((item) => item.target !== item.row.wasEnd || whatIf.shifts.some((shift) => shift.id === item.row.id))
    : [];

  const toggle = (key: string) =>
    setClosed((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const chars = Math.max(10, Math.floor((labelWidth - 70) / 6.6));
  const hint = t("timelineSummary", {
    items: counts.items ?? rows.length,
    done: counts.done ?? 0,
    overdue: counts.overdue ?? 0,
    beyond: counts.beyondTarget ?? 0,
    end: shortDate(data.end as string | undefined),
  });

  const labels = (
    <svg className="timeline-labels" width={labelWidth} height={height} role="list" aria-label={t("timelineRows")}>
      <text className="chart-axis" x={8} y={22}>
        {t("timelineWorkItem")}
      </text>
      {visible.map((line, index) => {
        const top = HEADER + index * ROW;
        if (line.kind === "group") {
          const { group } = line;
          const key = `g${group.name}`;
          return (
            <g key={key} role="listitem" className="timeline-group-label">
              <rect className="timeline-group-bg" x={0} y={top} width={labelWidth} height={ROW} />
              <g
                role="button"
                tabIndex={0}
                aria-expanded={!closed.has(key)}
                aria-label={group.name || t("timelineNoGroup")}
                className="timeline-toggle"
                onClick={() => toggle(key)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    toggle(key);
                  }
                }}
              >
                <text x={8} y={top + 18} className="chart-label">
                  {closed.has(key) ? "▸" : "▾"}
                </text>
              </g>
              <text x={24} y={top + 18} className="timeline-group-name">
                {(group.name || t("timelineNoGroup")).slice(0, chars)}
              </text>
              <circle cx={labelWidth - 12} cy={top + ROW / 2} r={5} fill={statusColor(group.status)}>
                <title>{t(STATUS_KEYS[group.status])}</title>
              </circle>
            </g>
          );
        }
        const { row } = line;
        const indent = 8 + row.depth * 14;
        const key = `i${row.id}`;
        const url = links?.workItemUrl(row.id);
        return (
          <g key={key} role="listitem">
            {row.hasChildren && (
              <g
                role="button"
                tabIndex={0}
                aria-expanded={!closed.has(key)}
                aria-label={`#${row.id}`}
                className="timeline-toggle"
                onClick={() => toggle(key)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    toggle(key);
                  }
                }}
              >
                <text x={indent} y={top + 18} className="chart-label">
                  {closed.has(key) ? "▸" : "▾"}
                </text>
              </g>
            )}
            <a href={safeHref(url)} target="_blank" rel="noopener noreferrer">
              <text x={indent + 14} y={top + 18} className="timeline-id">
                #{row.id}
              </text>
            </a>
            <text
              x={indent + 14 + String(row.id).length * 7.4 + 14}
              y={top + 18}
              className={`chart-label ${row.done ? "timeline-done" : ""}`}
            >
              <title>{`${row.type} · ${row.title} · ${row.state}`}</title>
              {row.title.length > chars - row.depth * 2 ? `${row.title.slice(0, Math.max(6, chars - row.depth * 2 - 1))}…` : row.title}
            </text>
          </g>
        );
      })}
    </svg>
  );

  const chart = (
    <svg
      className="timeline-chart"
      width={chartWidth}
      height={height}
      role="img"
      aria-label={hint}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerLeave={onPointerUp}
    >
      <defs>
        <marker id="timeline-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0,0 L8,4 L0,8 z" className="timeline-arrow" />
        </marker>
      </defs>
      {ticks.map((tick) => (
        <g key={tick.day}>
          <line className={tick.major ? "chart-grid timeline-major" : "chart-grid"} x1={x(tick.day)} x2={x(tick.day)} y1={26} y2={height} />
          <text className="chart-axis" x={x(tick.day) + 4} y={20}>
            {tick.label}
          </text>
        </g>
      ))}
      {visible.map((line, index) =>
        line.kind === "group" ? (
          <rect key={`bg${index}`} className="timeline-group-bg" x={0} y={HEADER + index * ROW} width={chartWidth} height={ROW} />
        ) : null,
      )}
      {showLinks &&
        visible.flatMap((line) => {
          if (line.kind !== "item" || !line.row.predecessors?.length || !line.row.start) return [];
          const row = line.row;
          return row.predecessors!.map((id) => {
            const before = byId.get(id);
            const fromY = rowY.get(id);
            const toY = rowY.get(row.id);
            if (!before?.end || fromY === undefined || toY === undefined) return null;
            const x1 = x(toDay(before.forecastEnd || before.end) + 1 + shiftOf(before));
            const x2 = x(toDay(row.start!) + shiftOf(row));
            const conflict = x2 < x1 - 0.5;
            return (
              <path
                key={`${id}-${row.id}`}
                className={`timeline-link ${conflict ? "conflict" : ""}`}
                markerEnd="url(#timeline-arrow)"
                d={`M${x1},${fromY + ROW / 2} H${x1 + 6} V${toY + ROW / 2} H${Math.max(x2, x1 + 10)}`}
              />
            );
          });
        })}
      {visible.map((line, index) => {
        const top = HEADER + index * ROW;
        if (line.kind === "group") {
          const { group } = line;
          if (!group.start || !group.end) return null;
          return (
            <rect
              key={`g${group.name}`}
              x={x(toDay(group.start))}
              y={top + 10}
              width={Math.max(3, x(toDay(group.end) + 1) - x(toDay(group.start)))}
              height={8}
              rx={3}
              fill={statusColor(group.status)}
            >
              <title>{`${group.name || t("timelineNoGroup")}: ${t(STATUS_KEYS[group.status])} · ${shortDate(group.start)} – ${shortDate(group.end)}`}</title>
            </rect>
          );
        }
        const { row } = line;
        if (!row.start || !row.end) {
          return (
            <text key={row.id} className="chart-axis" x={x(todayDay) + 6} y={top + 18}>
              {t("timelineNoDates")}
            </text>
          );
        }
        const shift = shiftOf(row);
        const start = toDay(row.start) + shift;
        const end = toDay(row.end) + shift;
        const parent = row.hasChildren;
        const barTop = top + (parent ? 10 : 7);
        const barHeight = parent ? 8 : 14;
        const left = x(start);
        const barWidth = Math.max(3, x(end + 1) - left);
        const forecast = row.forecastEnd ? toDay(row.forecastEnd) + shift : end;
        const onEnter = (event: React.MouseEvent) => {
          const element = scroller.current;
          const x = element ? pointerX(event, element, element.offsetWidth) : event.clientX;
          setHover({ row, x: x + (element?.scrollLeft || 0), y: top + ROW });
        };
        return (
          <g
            key={row.id}
            className={canDrag(row) ? "timeline-draggable" : undefined}
            onMouseEnter={onEnter}
            onMouseLeave={() => setHover(undefined)}
            onPointerDown={
              canDrag(row)
                ? (event) => {
                    event.currentTarget.ownerSVGElement?.setPointerCapture(event.pointerId);
                    setDrag({ id: row.id, x: event.clientX, days: 0 });
                  }
                : undefined
            }
          >
            {row.wasStart && row.wasEnd && (
              <rect
                className="timeline-ghost"
                x={x(toDay(row.wasStart))}
                y={barTop}
                width={Math.max(3, x(toDay(row.wasEnd) + 1) - x(toDay(row.wasStart)))}
                height={barHeight}
                rx={3}
              />
            )}
            {shift !== 0 && (
              <rect
                className="timeline-ghost"
                x={x(toDay(row.start))}
                y={barTop}
                width={Math.max(3, x(toDay(row.end) + 1) - x(toDay(row.start)))}
                height={barHeight}
                rx={3}
              />
            )}
            {row.milestone ? (
              <path d={`M${left},${top + 6} l8,8 l-8,8 l-8,-8 z`} fill={fill(row)} />
            ) : (
              <>
                <rect
                  x={left}
                  y={barTop}
                  width={barWidth}
                  height={barHeight}
                  rx={3}
                  fill={fill(row)}
                  fillOpacity={row.done ? 0.9 : 0.35}
                  className={
                    [row.done ? "" : "timeline-track", showCritical && row.critical ? "timeline-critical" : ""].filter(Boolean).join(" ") ||
                    undefined
                  }
                />
                <rect
                  x={left}
                  y={barTop}
                  width={barWidth * (row.done ? 1 : Math.max(0, Math.min(1, row.progress ?? 0)))}
                  height={barHeight}
                  rx={3}
                  fill={fill(row)}
                />
              </>
            )}
            {forecast > end && (
              <rect
                className="timeline-forecast"
                x={x(end + 1)}
                y={barTop}
                width={Math.max(2, x(forecast + 1) - x(end + 1))}
                height={barHeight}
                rx={3}
              />
            )}
            {row.target && (
              <path
                className={row.beyondTarget ? "timeline-target late" : "timeline-target"}
                d={`M${x(toDay(row.target) + 1)},${top + 4} l5,5 l-5,5 l-5,-5 z`}
              >
                <title>{t("timelineTarget", { date: shortDate(row.target) })}</title>
              </path>
            )}
          </g>
        );
      })}
      <line className="timeline-today" x1={x(todayDay)} x2={x(todayDay)} y1={HEADER - 12} y2={height} />
      <text className="timeline-today-label" x={x(todayDay) + 4} y={HEADER - 4}>
        {t("timelineToday")}
      </text>
    </svg>
  );

  return (
    <VisualCard
      title={String(data.title || "") || t("timelineTitle")}
      hint={hint}
      how={t("timelineHow")}
      csv={() => [
        [
          "ID",
          t("timelineWorkItem"),
          "Type",
          "State",
          t("timelineGroup"),
          "Start",
          "End",
          t("timelineForecastEnd"),
          "Target",
          t("timelineDates"),
          "%",
          t("timelineStatusLate"),
          t("timelineCritical"),
        ],
        ...rows.map((row) => [
          row.id,
          row.title,
          row.type,
          row.state,
          row.group,
          row.start,
          row.end,
          row.forecastEnd,
          row.target,
          t(SOURCE_KEYS[row.source] || "timelineNoDates"),
          row.progress === undefined ? undefined : Math.round(row.progress * 100),
          row.overdue || row.beyondTarget ? "yes" : "",
          row.critical ? "yes" : "",
        ]),
      ]}
      controls={
        <div className="chips">
          {(["weeks", "months", "quarters"] as Zoom[]).map((item) => (
            <button key={item} type="button" className={`chip ${zoom === item ? "on" : ""}`} onClick={() => setZoom(item)}>
              {t(item === "weeks" ? "timelineWeeks" : item === "months" ? "timelineMonths" : "timelineQuarters")}
            </button>
          ))}
          <span className="chip-gap" />
          <button
            type="button"
            className={`chip ${showCritical ? "on" : ""}`}
            aria-pressed={showCritical}
            onClick={() => setShowCritical(!showCritical)}
          >
            {t("timelineCritical")}
          </button>
          <button
            type="button"
            className={`chip ${showLinks ? "on" : ""}`}
            aria-pressed={showLinks}
            onClick={() => setShowLinks(!showLinks)}
          >
            {t("timelineLinks")}
          </button>
        </div>
      }
    >
      {whatIf && (
        <div className="timeline-whatif">
          <span>
            {t("timelineWhatIf", {
              changes: whatIf.shifts.map((shift) => `#${shift.id} ${signed(shift.days)}d`).join(", "),
              moved: whatIf.moved.length,
              from: shortDate(whatIf.endBefore),
              to: shortDate(whatIf.endAfter),
            })}
          </span>
          {actions && whatIfApply.length > 0 && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => actions.ask(t("timelineApplyPrompt", { changes: changeText(whatIfApply) }))}
            >
              {t("timelineApply")}
            </button>
          )}
        </div>
      )}
      {groups && groups.some((group) => group.reasons.length) && (
        <ul className="timeline-reasons">
          {groups
            .filter((group) => group.reasons.length)
            .slice(0, 6)
            .map((group) => (
              <li key={group.name}>
                <span
                  className="timeline-status"
                  style={{
                    background: statusColor(group.status),
                    color: group.status === "atRisk" || group.status === "done" ? "#1b1b1b" : "#fff",
                  }}
                >
                  {t(STATUS_KEYS[group.status])}
                </span>
                <strong>{group.name || t("timelineNoGroup")}</strong>
                <span className="muted-inline">
                  {group.reasons
                    .slice(0, 2)
                    .map((reason) =>
                      t(reason.reason === "overdue" ? "timelineReasonOverdue" : "timelineReasonBeyond", {
                        id: reason.id,
                        days: reason.days,
                      }),
                    )
                    .join(" · ")}
                </span>
              </li>
            ))}
        </ul>
      )}
      <div className="timeline" ref={box}>
        {labels}
        <div className="timeline-scroll chart-scroll" ref={scroller}>
          {chart}
          {hover && !drag && (
            <div className="chart-tip timeline-tip" style={{ left: Math.max(4, hover.x + 12), top: hover.y }}>
              <strong>
                #{hover.row.id} {hover.row.title}
              </strong>
              <span>
                {hover.row.type} · {hover.row.state}
                {hover.row.assignedTo ? ` · ${hover.row.assignedTo}` : ""}
              </span>
              <span>
                {shortDate(hover.row.start)} – {shortDate(hover.row.end)} · {t(SOURCE_KEYS[hover.row.source] || "timelineNoDates")}
              </span>
              {hover.row.forecastEnd && hover.row.forecastEnd !== hover.row.end && (
                <span>{t("timelineForecast", { date: shortDate(hover.row.forecastEnd) })}</span>
              )}
              {hover.row.target && <span>{t("timelineTarget", { date: shortDate(hover.row.target) })}</span>}
              {hover.row.progress !== undefined && <span>{Math.round(hover.row.progress * 100)}%</span>}
              {hover.row.overdue && <span className="warning-text">{t("timelineOverdue")}</span>}
              {hover.row.beyondTarget && <span className="warning-text">{t("timelineBeyondTarget")}</span>}
            </div>
          )}
        </div>
      </div>
      {lines.length > limit && (
        <button type="button" className="link-button" onClick={() => setShowAll(!showAll)}>
          {showAll ? t("timelineShowLess") : t("timelineShowAll", { count: lines.length })}
        </button>
      )}
      <div className="chart-legend">
        <span>
          <i style={{ background: COLORS.bar }} />
          {t("timelineLegendPlanned")}
        </span>
        <span>
          <i style={{ background: COLORS.done }} />
          {t("timelineStatusDone")}
        </span>
        <span>
          <i style={{ background: COLORS.overdue }} />
          {t("timelineOverdue")}
        </span>
        <span>
          <i style={{ background: COLORS.beyond }} />
          {t("timelineBeyondTarget")}
        </span>
        <span>
          <i className="dashed" style={{ borderColor: COLORS.beyond }} />
          {t("timelineLegendForecast")}
        </span>
        <span>
          <i className="diamond" />
          {t("timelineLegendTarget")}
        </span>
        {actions && <span>{t("timelineDragHint")}</span>}
      </div>
      {moveList.length > 0 && (
        <div className="timeline-moves">
          <ul>
            {moveList.map((move) => (
              <li key={move.row.id}>
                {t("timelineMove", {
                  id: move.row.id,
                  days: signed(move.days),
                  start: shortDate(move.start),
                  target: shortDate(move.target),
                })}
              </li>
            ))}
          </ul>
          {actions && (
            <div className="timeline-move-actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => actions.ask(t("timelineApplyPrompt", { changes: changeText(moveList) }))}
              >
                {t("timelineApply")}
              </button>
              <button
                type="button"
                className="btn"
                onClick={() =>
                  actions.ask(
                    t("timelineWhatIfPrompt", { changes: moveList.map((move) => `#${move.row.id} ${signed(move.days)}`).join(", ") }),
                  )
                }
              >
                {t("timelineWhatHappens")}
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => setMoves({})}>
                {t("timelineUndo")}
              </button>
            </div>
          )}
        </div>
      )}
    </VisualCard>
  );
}
