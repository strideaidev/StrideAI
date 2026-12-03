// The real time card: totals per phase as a bar, then the items (or one item's timeline) and, for administrators, the
// people. Loaded in its own chunk the first time it shows.
import * as React from "react";
import { LinksContext } from "../../chat/cards";
import { Tile, VisualCard } from "../../chat/charts";
import { getLanguage } from "../../i18n";
import type { RealTimeResult } from "./loadRealTime";
import { formatHours, Phase, PHASES, PhaseHours } from "./realTime";
import { tt } from "./text";

const BAR_PHASES: Phase[] = ["working", "review", "deploy", "testing", "waiting", "blocked"];

function Link({ id, children }: { id: number; children: React.ReactNode }): React.JSX.Element {
  const links = React.useContext(LinksContext);
  const href = links?.workItemUrl(id);
  return href ? (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  ) : (
    <>{children}</>
  );
}

const when = (value: string | undefined) =>
  value ? new Date(value).toLocaleString(getLanguage(), { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "";

const day = (value: string | undefined) =>
  value ? new Date(value).toLocaleDateString(getLanguage(), { month: "short", day: "numeric" }) : "";

function PhaseBar({ phases }: { phases: PhaseHours }): React.JSX.Element {
  const total = PHASES.reduce((sum, phase) => sum + phases[phase], 0);
  return (
    <div className="rtime-bar" role="img" aria-label={BAR_PHASES.map((phase) => `${tt(phase)} ${formatHours(phases[phase])}`).join(", ")}>
      {total > 0 &&
        BAR_PHASES.filter((phase) => phases[phase] > 0).map((phase) => (
          <span key={phase} className={`rtime-${phase}`} style={{ width: `${(phases[phase] / total) * 100}%` }} title={tt(phase)} />
        ))}
    </div>
  );
}

function Legend({ phases }: { phases: PhaseHours }): React.JSX.Element {
  return (
    <ul className="rtime-legend">
      {BAR_PHASES.filter((phase) => phases[phase] > 0).map((phase) => (
        <li key={phase}>
          <span className={`rtime-dot rtime-${phase}`} aria-hidden="true" />
          {tt(phase)} <strong>{formatHours(phases[phase])}</strong>
        </li>
      ))}
    </ul>
  );
}

function Timeline({ data }: { data: RealTimeResult }): React.JSX.Element {
  return (
    <>
      <h4>{tt("timeline")}</h4>
      <table className="tex-table">
        <thead>
          <tr>
            <th>{tt("phase")}</th>
            <th>{tt("from")}</th>
            <th>{tt("to")}</th>
            <th>{tt("who")}</th>
            <th>{tt("hours")}</th>
          </tr>
        </thead>
        <tbody>
          {(data.segments || []).map((segment, index) => (
            <tr key={index}>
              <td>
                <span className={`rtime-dot rtime-${segment.phase}`} aria-hidden="true" /> {tt(segment.phase)}
              </td>
              <td>{when(segment.from)}</td>
              <td>{index === (data.segments || []).length - 1 && !data.items[0]?.finished ? tt("now") : when(segment.to)}</td>
              <td>{segment.who || ""}</td>
              <td>{formatHours(segment.hours, data.calendar)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!!(data.prs?.length || data.deploys?.length) && (
        <ul className="rtime-markers">
          {(data.prs || []).map((pr) => (
            <li key={`pr-${pr.id}`}>
              {tt("pullRequest", { id: pr.id })}: {day(pr.created)} · {pr.merged ? tt("merged", { date: day(pr.merged) }) : tt("open")}
            </li>
          ))}
          {(data.deploys || []).map((deploy) => (
            <li key={`build-${deploy}`}>{tt("build", { date: when(deploy) })}</li>
          ))}
        </ul>
      )}
    </>
  );
}

function ItemTable({ data }: { data: RealTimeResult }): React.JSX.Element {
  const hours = (value: number) => (value ? formatHours(value, data.calendar) : "");
  return (
    <>
      <h4>{tt("items")}</h4>
      <table className="tex-table">
        <thead>
          <tr>
            <th>{tt("item")}</th>
            {BAR_PHASES.map((phase) => (
              <th key={phase}>{tt(phase)}</th>
            ))}
            <th>{tt("total")}</th>
            <th>{tt("days")}</th>
          </tr>
        </thead>
        <tbody>
          {data.items.map((item) => (
            <tr key={item.id}>
              <td>
                <Link id={item.id}>
                  #{item.id} {item.title}
                </Link>
                <small className="tex-muted">
                  {" "}
                  · {item.state}
                  {item.assignee ? ` · ${item.assignee}` : ""}
                </small>
              </td>
              {BAR_PHASES.map((phase) => (
                <td key={phase}>{hours(item.phases[phase])}</td>
              ))}
              <td>
                <strong>{hours(item.total)}</strong>
              </td>
              <td>{item.days ?? ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function PeopleTable({ data }: { data: RealTimeResult }): React.JSX.Element {
  const hours = (value: number) => (value ? formatHours(value, data.calendar) : "");
  return (
    <>
      <h4>{tt("people")}</h4>
      <table className="tex-table">
        <thead>
          <tr>
            <th>{tt("person")}</th>
            {BAR_PHASES.map((phase) => (
              <th key={phase}>{tt(phase)}</th>
            ))}
            <th>{tt("focus")}</th>
            <th>{tt("items")}</th>
          </tr>
        </thead>
        <tbody>
          {(data.people || []).map((person) => (
            <tr key={person.name}>
              <td>{person.name}</td>
              {BAR_PHASES.map((phase) => (
                <td key={phase}>{hours(person.phases[phase])}</td>
              ))}
              <td>{hours(person.focus)}</td>
              <td>{person.items}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

/** The rows for CSV: one per item, the phases in hours. */
export function realTimeCsv(data: RealTimeResult): (string | number | undefined)[][] {
  return [
    [
      tt("item"),
      tt("titleColumn"),
      tt("assignee"),
      ...BAR_PHASES.map((phase) => tt(phase)),
      tt("total"),
      tt("focus"),
      tt("started"),
      tt("finished"),
      tt("days"),
    ],
    ...data.items.map((item) => [
      item.id,
      item.title,
      item.assignee,
      ...BAR_PHASES.map((phase) => item.phases[phase]),
      item.total,
      item.focus,
      item.started?.slice(0, 10),
      item.finished?.slice(0, 10),
      item.days,
    ]),
  ];
}

export function RealTimeCard({ data }: { data: RealTimeResult }): React.JSX.Element {
  const title =
    data.scope.kind === "item"
      ? tt("titleItem", { id: data.scope.id })
      : tt("titleSprint", { sprint: data.scope.sprint.split("\\").pop() || "" });
  const single = data.items.length === 1;
  const empty = data.total === 0 && data.notStarted === data.items.length;
  const notes = [
    data.longestWait ? tt("longestWait", { phase: tt(data.longestWait) }) : "",
    !single && data.notStarted ? tt("notStarted", { count: data.notStarted }) : "",
    data.truncated ? tt("truncated", { count: data.truncated }) : "",
    data.partial ? tt("partial") : "",
    data.peopleHidden ? tt("peopleHidden") : "",
    data.calendar.daysOff?.length ? tt("daysOff", { count: data.calendar.daysOff.length }) : "",
  ].filter(Boolean);
  return (
    <VisualCard
      title={title}
      how={tt("how", { start: data.calendar.startHour, end: data.calendar.endHour })}
      csv={() => realTimeCsv(data)}
      image={false}
    >
      {empty ? (
        <p className="hint">{tt("empty")}</p>
      ) : (
        <div className="rtime">
          <div className="tiles compact">
            <Tile label={tt("total")} value={formatHours(data.total, data.calendar)} />
            <Tile label={tt("focus")} value={formatHours(data.focus, data.calendar)} />
            {data.estimate !== undefined && <Tile label={tt("estimate")} value={formatHours(data.estimate, data.calendar)} />}
            {data.completed !== undefined && <Tile label={tt("completed")} value={formatHours(data.completed, data.calendar)} />}
          </div>
          <PhaseBar phases={data.phases} />
          <Legend phases={data.phases} />
          {notes.map((note) => (
            <p key={note} className="hint">
              {note}
            </p>
          ))}
          {single ? <Timeline data={data} /> : <ItemTable data={data} />}
          {!!data.people?.length && !single && <PeopleTable data={data} />}
        </div>
      )}
    </VisualCard>
  );
}
