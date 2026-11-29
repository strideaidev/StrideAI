import * as React from "react";
import { getLanguage, MessageKey, t } from "../i18n";
import { Card, Dict, Person, rows, SegmentBar, shortDate, Stat, Tone, WorkItemList, WorkItemRow } from "./cards";
import { IconBoard, IconCalendar, IconUsers } from "./icons";

interface CapacityMember {
  name?: string;
  hoursPerDay?: number;
  activities?: string[];
  daysOff?: number;
  totalHours?: number;
  remainingHours?: number;
}

export function CapacityCard({ data, collapsed }: { data: Dict; collapsed: boolean }): React.JSX.Element {
  const sprint = (data.sprint || {}) as { name?: string; start?: string; finish?: string };
  const members = rows<CapacityMember>(data.members);
  const hours = (value: unknown) => t("cardHours", { hours: typeof value === "number" ? value : 0 });
  return (
    <Card
      icon={<IconUsers size={16} />}
      title={t("cardCapacity", { team: String(data.team || "") })}
      meta={`${sprint.name || ""}${sprint.start ? ` · ${shortDate(sprint.start)} – ${shortDate(sprint.finish)}` : ""}`}
      collapsed={collapsed}
    >
      <div className="stat-grid">
        <Stat
          label={t("cardTotalHours")}
          value={hours(data.totalHours)}
          sub={t("cardHoursPerDay", { hours: Number(data.hoursPerDay) || 0 })}
        />
        <Stat label={t("cardRemainingHours")} value={hours(data.remainingHours)} />
        <Stat
          label={t("cardDaysLeft")}
          value={`${Number(data.remainingWorkingDays) || 0} / ${Number(data.workingDays) || 0}`}
          sub={data.teamDaysOff ? t("cardDaysOff", { count: Number(data.teamDaysOff) }) : undefined}
        />
      </div>
      {typeof data.note === "string" && <div className="data-note warn">{data.note}</div>}
      {members.length > 0 && (
        <div className="data-list">
          {members.map((member, index) => {
            const total = member.totalHours || 0;
            const remaining = member.remainingHours || 0;
            return (
              <div className="data-row capacity-row" key={index}>
                <div className="row-main">
                  <Person name={member.name || "?"} />
                  <div className="row-meta">
                    {rows<string>(member.activities).map((activity) => (
                      <span key={activity}>{activity}</span>
                    ))}
                    {member.daysOff ? <span className="tag">{t("cardDaysOff", { count: member.daysOff })}</span> : null}
                  </div>
                </div>
                <div className="capacity-bar" title={`${remaining} / ${total}`}>
                  <span style={{ width: `${total ? Math.min(100, (remaining / total) * 100) : 0}%` }} />
                </div>
                <span className="capacity-hours">
                  <b>{hours(remaining)}</b> / {hours(total)}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

interface SprintRow {
  name?: string;
  path?: string;
  start?: string;
  finish?: string;
  timeFrame?: string;
}

export function IterationsCard({ data, collapsed }: { data: Dict; collapsed: boolean }): React.JSX.Element | null {
  const sprints = rows<SprintRow>(data.iterations);
  if (!sprints.length) return null;
  const current = sprints.findIndex((sprint) => sprint.timeFrame === "current");
  const anchor = current >= 0 ? current : sprints.length - 1;
  const shown = sprints.slice(Math.max(0, anchor - 3), anchor + 4);
  const previous = (data.previous as SprintRow | undefined)?.path;
  const next = (data.next as SprintRow | undefined)?.path;
  return (
    <Card
      icon={<IconCalendar size={16} />}
      title={t("cardSprints", { team: String(data.team || "") })}
      meta={t("cardItems", { count: sprints.length })}
      collapsed={collapsed}
    >
      <div className="sprint-strip">
        {shown.map((sprint) => {
          const tag =
            sprint.timeFrame === "current"
              ? t("cardCurrent")
              : sprint.path === previous
                ? t("cardPrevious")
                : sprint.path === next
                  ? t("cardNext")
                  : "";
          return (
            <div className={`sprint ${sprint.timeFrame || ""}`} key={sprint.path} title={sprint.path}>
              <span className="sprint-name">{sprint.name}</span>
              <span className="sprint-dates">{sprint.start ? `${shortDate(sprint.start)} – ${shortDate(sprint.finish)}` : "—"}</span>
              {tag && <span className="sprint-tag">{tag}</span>}
            </div>
          );
        })}
      </div>
    </Card>
  );
}

interface ReportPerson {
  name: string;
  total: number;
  done: number;
  inProgress: number;
  notStarted: number;
  remainingWork: number;
  capacityHours?: number;
  loadPercent?: number;
}

interface ReportList {
  count?: number;
  items?: (WorkItemRow & { idleDays?: number })[];
}

const REPORT_LISTS: { group: "attention" | "recent"; key: string; label: MessageKey; tone: Tone }[] = [
  { group: "recent", key: "completed", label: "cardCompletedSince", tone: "done" },
  { group: "recent", key: "progressed", label: "cardProgressedSince", tone: "progress" },
  { group: "attention", key: "blocked", label: "cardBlocked", tone: "blocked" },
  { group: "attention", key: "stale", label: "cardStale", tone: "resolved" },
  { group: "attention", key: "unassigned", label: "cardUnassigned", tone: "neutral" },
  { group: "attention", key: "noEstimate", label: "cardNoEstimate", tone: "neutral" },
  { group: "recent", key: "added", label: "cardAddedSince", tone: "proposed" },
];

export function SprintReportCard({ data, collapsed }: { data: Dict; collapsed: boolean }): React.JSX.Element {
  const sprint = (data.sprint || {}) as {
    name?: string;
    start?: string;
    finish?: string;
    workingDays?: number;
    remainingWorkingDays?: number;
    elapsedPercent?: number;
  };
  const totals = (data.totals || {}) as { proposed?: number; inProgress?: number; resolved?: number; completed?: number };
  const points = data.points as { field: string; total: number; done: number } | undefined;
  const work = data.remainingWork as { hours: number; capacityHours?: number } | undefined;
  const people = rows<ReportPerson>(data.people);
  const standup = data.mode === "standup";
  const since = shortDate(typeof data.since === "string" ? `${data.since}T12:00:00Z` : undefined);
  const order = standup
    ? REPORT_LISTS
    : [...REPORT_LISTS.filter((list) => list.group === "attention"), ...REPORT_LISTS.filter((list) => list.group === "recent")];
  const lists = order
    .map((list) => ({ ...list, data: (((data[list.group] || {}) as Dict)[list.key] || {}) as ReportList }))
    .filter((list) => list.data.count);
  const [selected, setSelected] = React.useState(lists[0]?.key);
  const current = lists.find((list) => list.key === selected) || lists[0];
  const hours = (value: number) => t("cardHours", { hours: value });
  const percent = (value: number) =>
    new Intl.NumberFormat(getLanguage(), { style: "percent", maximumFractionDigits: 0 }).format(value / 100);
  const count = Number(data.count) || 0;

  return (
    <Card
      icon={<IconBoard size={16} />}
      title={t(standup ? "cardStandup" : "cardSprintReport", { sprint: sprint.name || "" })}
      meta={`${String(data.team || "")}${sprint.start ? ` · ${shortDate(sprint.start)} – ${shortDate(sprint.finish)}` : ""}`}
      url={typeof data.url === "string" ? data.url : undefined}
      collapsed={collapsed}
    >
      <SegmentBar
        segments={[
          { tone: "done", value: totals.completed || 0, label: t("cardStateDone") },
          { tone: "resolved", value: totals.resolved || 0, label: t("cardStateResolved") },
          { tone: "progress", value: totals.inProgress || 0, label: t("cardStateActive") },
          { tone: "proposed", value: totals.proposed || 0, label: t("cardStateNew") },
        ]}
      />
      <div className="stat-grid">
        <Stat
          label={t("cardStateDone")}
          value={percent(Number(data.completedPercent) || 0)}
          sub={t("cardItemsOf", { done: totals.completed || 0, total: count })}
        />
        {points && <Stat label={points.field} value={`${points.done} / ${points.total}`} />}
        {work && (
          <Stat
            label={t("cardRemainingWork")}
            value={hours(work.hours)}
            sub={work.capacityHours !== undefined ? t("cardOfCapacity", { hours: work.capacityHours }) : undefined}
          />
        )}
        <Stat
          label={t("cardDaysLeft")}
          value={`${sprint.remainingWorkingDays ?? "–"} / ${sprint.workingDays ?? "–"}`}
          sub={sprint.elapsedPercent !== undefined ? t("cardElapsed", { percent: sprint.elapsedPercent }) : undefined}
        />
      </div>

      {people.length > 0 && (
        <div className="data-list">
          {people.map((person) => {
            const over = (person.loadPercent || 0) > 100;
            return (
              <div className="data-row report-person" key={person.name}>
                <div className="row-main">
                  <Person name={person.name} />
                  <div className="row-meta">
                    <span>{t("cardPersonCounts", { done: person.done, active: person.inProgress, todo: person.notStarted })}</span>
                  </div>
                </div>
                <SegmentBar
                  segments={[
                    { tone: "done", value: person.done, label: t("cardStateDone") },
                    { tone: "progress", value: person.inProgress, label: t("cardStateActive") },
                    { tone: "proposed", value: person.notStarted, label: t("cardStateNew") },
                  ]}
                />
                <span
                  className={`capacity-hours ${over ? "over" : ""}`}
                  title={person.loadPercent !== undefined ? t("cardLoad", { percent: person.loadPercent }) : undefined}
                >
                  <b>{hours(person.remainingWork)}</b>
                  {person.capacityHours !== undefined ? ` / ${hours(person.capacityHours)}` : ""}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {lists.length ? (
        <>
          <div className="chips">
            {lists.map((list) => (
              <button
                type="button"
                key={list.key}
                className={`chip ${current?.key === list.key ? "on" : ""}`}
                aria-pressed={current?.key === list.key}
                onClick={() => setSelected(list.key)}
              >
                <i className={`dot tone-${list.tone}`} aria-hidden="true" />
                {t(list.label, { date: since })}
                <b>{list.data.count}</b>
              </button>
            ))}
          </div>
          {current && (
            <WorkItemList
              key={current.key}
              items={rows<WorkItemRow & { idleDays?: number }>(current.data.items).map(({ idleDays, ...item }) =>
                idleDays !== undefined ? { ...item, [t("cardIdle")]: t("cardDaysCount", { count: idleDays }) } : item,
              )}
            />
          )}
          {current && (current.data.count || 0) > rows(current.data.items).length && (
            <div className="data-note">
              {t("cardShowingOf", { shown: rows(current.data.items).length, total: current.data.count || 0 })}
            </div>
          )}
        </>
      ) : (
        <div className="data-note">{t("cardNothingToFlag")}</div>
      )}
    </Card>
  );
}
