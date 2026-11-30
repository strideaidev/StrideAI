// The capacity overview on screen: green and red bars of remaining work against the capacity left, by team, person or
// Activity, with filters and the exports. The chat card, the Capacity page and the dashboard widget all use it.
import * as React from "react";
import { t } from "../../i18n";
import { errorText } from "../../lib/errors";
import { loadStatus, Load, UNASSIGNED } from "./capacity";
import {
  CAPACITY_VIEWS,
  CapacityFilter,
  CapacityRow,
  CapacityView as View,
  copyCapacityTable,
  downloadCapacity,
  loadText,
  shortDay,
  viewRows,
  activityLabel,
} from "./capacityExport";
import type { CapacityOverview } from "./loadCapacity";

const VIEW_LABEL = { team: "capacityViewTeam", person: "capacityViewPerson", activity: "capacityViewActivity" } as const;

/** One bar: work filled green when it fits and red when it doesn't, a dark marker where capacity ends. */
export function LoadBar({ load }: { load: Load }): React.JSX.Element {
  const status = loadStatus(load);
  const text = loadText(load);
  if (status === "none")
    return (
      <div className="cap-bar-row">
        <span className="cap-bar none" aria-hidden="true" />
        <span className="cap-value" title={t("capacityNoCapacity")}>
          {text}
        </span>
      </div>
    );
  const capacity = load.capacity || 0;
  const span = Math.max(load.work, capacity, 0.0001);
  return (
    <div className="cap-bar-row">
      <span
        className={`cap-bar ${status}`}
        role="img"
        aria-label={`${text}, ${t(status === "over" ? "capacityStatusOver" : "capacityStatusFits")}`}
      >
        <i style={{ width: `${(load.work / span) * 100}%` }} />
        <b style={{ left: `${Math.min(100, (capacity / span) * 100)}%` }} />
      </span>
      <span className={`cap-value ${status}`}>{text}</span>
    </div>
  );
}

/** The sprint line for one team, or the number of teams. */
export function overviewSubtitle(data: CapacityOverview): string {
  if (data.teams.length === 1) {
    const team = data.teams[0];
    return t("capacityTeamDetail", {
      sprint: team.sprint.name,
      dates: team.sprint.start ? `${shortDay(team.sprint.start)} – ${shortDay(team.sprint.finish)}` : "",
      left: team.daysLeft,
      total: team.workDays,
    });
  }
  return t("capacityTeamsCount", { count: data.teams.length });
}

function Row({ row, open, onToggle }: { row: CapacityRow; open: boolean; onToggle?: () => void }): React.JSX.Element {
  return (
    <li className={`cap-row ${loadStatus(row)}`}>
      <div className="cap-row-main">
        {onToggle ? (
          <button type="button" className="cap-toggle" aria-expanded={open} onClick={onToggle}>
            <span className="cap-caret" aria-hidden="true">
              {open ? "▾" : "▸"}
            </span>
            <span className="cap-name">{row.name}</span>
          </button>
        ) : (
          <span className="cap-name">{row.name}</span>
        )}
        {row.detail && <span className="cap-detail">{row.detail}</span>}
      </div>
      <LoadBar load={row} />
      {open && row.children.length > 0 && (
        <ul className="cap-children">
          {row.children.map((child) => (
            <Row key={child.key} row={child} open={false} />
          ))}
        </ul>
      )}
    </li>
  );
}

export interface CapacityPanelProps {
  data: CapacityOverview;
  title: string;
  view?: View;
  filter?: CapacityFilter;
  /** The title, sprint details and team total bar. */
  showTotal?: boolean;
  /** View switches, filters and exports. */
  tools?: boolean;
  /** Smaller type for dashboard widgets. */
  compact?: boolean;
}

/** The overview with its own view and filter state; props give the starting values. */
export function CapacityPanel({
  data,
  title,
  view: initialView = "team",
  filter: initialFilter,
  showTotal = true,
  tools = true,
  compact = false,
}: CapacityPanelProps): React.JSX.Element {
  const [picked, setView] = React.useState<View>();
  const view = picked ?? initialView;
  const [activity, setActivity] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [onlyOver, setOnlyOver] = React.useState(false);
  const [open, setOpen] = React.useState<Set<string>>(() => new Set());
  const [notice, setNotice] = React.useState("");

  const filter: CapacityFilter = {
    activities: activity ? [activity] : initialFilter?.activities,
    people: initialFilter?.people,
    onlyOver: onlyOver || initialFilter?.onlyOver,
  };
  const words = search.trim().toLowerCase();
  const rows = viewRows(data, view, filter).filter(
    (row) => !words || row.name.toLowerCase().includes(words) || row.detail.toLowerCase().includes(words),
  );
  const subtitle = overviewSubtitle(data);
  const toggle = (key: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const run = (action: () => Promise<void>, done: string) => {
    setNotice("");
    action()
      .then(() => setNotice(done))
      .catch((reason: unknown) => setNotice(errorText(reason)));
  };
  const nothingSet = data.teams.length > 0 && data.capacity === undefined;

  return (
    <div className={`cap-panel ${compact ? "compact" : ""}`}>
      {showTotal && (
        <div className="cap-total">
          <div className="cap-row-main">
            {!compact && <span className="cap-name">{title}</span>}
            <span className="cap-detail">{subtitle}</span>
          </div>
          {data.teams.length > 0 && <LoadBar load={data} />}
        </div>
      )}
      {tools && (
        <div className="cap-tools">
          <div className="chips" role="group" aria-label={t("capacityViewLabel")}>
            {CAPACITY_VIEWS.map((option) => (
              <button
                type="button"
                key={option}
                className={`chip ${view === option ? "on" : ""}`}
                aria-pressed={view === option}
                onClick={() => setView(option)}
              >
                {t(VIEW_LABEL[option])}
              </button>
            ))}
          </div>
          <input
            className="input cap-search"
            type="search"
            value={search}
            placeholder={t("capacitySearch")}
            aria-label={t("capacitySearch")}
            onChange={(event) => setSearch(event.target.value)}
          />
          {data.activities.length > 0 && (
            <select
              className="input cap-select"
              value={activity}
              aria-label={t("capacityActivityFilter")}
              onChange={(event) => setActivity(event.target.value)}
            >
              <option value="">{t("capacityAllActivities")}</option>
              {data.activities.map((entry) => (
                <option key={entry.name || UNASSIGNED} value={entry.name}>
                  {activityLabel(entry.name)}
                </option>
              ))}
            </select>
          )}
          <label className="check inline">
            <input type="checkbox" checked={onlyOver} onChange={(event) => setOnlyOver(event.target.checked)} />
            <span>{t("capacityOnlyOver")}</span>
          </label>
          <div className="cap-export" role="group" aria-label={t("capacityExport")}>
            <button
              type="button"
              className="btn btn-small btn-ghost"
              onClick={() => run(() => downloadCapacity("csv", data, view, title, subtitle, filter), t("capacitySaved"))}
            >
              CSV
            </button>
            <button
              type="button"
              className="btn btn-small btn-ghost"
              onClick={() => run(() => copyCapacityTable(data, view, `${title} · ${subtitle}`, filter), t("capacityCopied"))}
            >
              {t("capacityCopy")}
            </button>
            <button
              type="button"
              className="btn btn-small btn-ghost"
              onClick={() => run(() => downloadCapacity("png", data, view, title, subtitle, filter), t("capacitySaved"))}
            >
              PNG
            </button>
            <button
              type="button"
              className="btn btn-small btn-ghost"
              onClick={() => run(() => downloadCapacity("pdf", data, view, title, subtitle, filter), t("capacitySaved"))}
            >
              PDF
            </button>
          </div>
          {notice && (
            <span className="hint cap-notice" role="status">
              {notice}
            </span>
          )}
        </div>
      )}
      {nothingSet && <p className="data-note warn">{t("capacityNoneSet")}</p>}
      {rows.length ? (
        <ul className="cap-rows">
          {rows.map((row) => (
            <Row key={row.key} row={row} open={open.has(row.key)} onToggle={row.children.length ? () => toggle(row.key) : undefined} />
          ))}
        </ul>
      ) : (
        <p className="hint">{t("capacityNothing")}</p>
      )}
      {data.problems.length > 0 && (
        <ul className="cap-problems">
          {data.problems.map((problem) => (
            <li key={problem.team} className="data-note warn">
              {t(
                problem.reason === "noSprint"
                  ? "capacityProblemNoSprint"
                  : problem.reason === "denied"
                    ? "capacityProblemDenied"
                    : "capacityProblemFailed",
                {
                  team: problem.team,
                },
              )}
            </li>
          ))}
        </ul>
      )}
      {data.capped && <p className="hint">{t("capacityCapped")}</p>}
    </div>
  );
}
