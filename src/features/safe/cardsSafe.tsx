import * as React from "react";
import { CardActionsContext, CardModule, Dict, LinksContext, rows } from "../../chat/cards";
import { BarChart, colorAt, ColumnChart, LineChart, Tile, VisualCard } from "../../chat/charts";
import { getLanguage, MessageKey, t } from "../../i18n";
import { VerdictReason } from "./safe";

export const safeCards: CardModule = {
  tools: ["get_program_board", "get_team_plan", "get_wsjf", "get_pi_objectives", "get_risks", "get_pi_status"],
  render: (name, data) => <SafeToolCard name={name} data={data} />,
};

function SafeToolCard({ name, data }: { name: string; data: Dict }): React.JSX.Element | null {
  if (!data.pi && name !== "get_wsjf" && name !== "get_risks") return null;
  switch (name) {
    case "get_program_board":
      return <ProgramBoardCard data={data} />;
    case "get_team_plan":
      return <TeamPlanCard data={data} />;
    case "get_wsjf":
      return Array.isArray(data.items) ? <WsjfCard data={data} /> : null;
    case "get_pi_objectives":
      return <ObjectivesCard data={data} />;
    case "get_risks":
      return Array.isArray(data.risks) ? <RisksCard data={data} /> : null;
    case "get_pi_status":
      return data.verdict ? <PiStatusCard data={data} /> : null;
    default:
      return null;
  }
}

interface PiInfo {
  name: string;
  start?: string;
  finish?: string;
  sprints: { name: string; start?: string; finish?: string; current?: boolean }[];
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
const str = (value: unknown) => (typeof value === "string" ? value : "");
const piOf = (data: Dict) => (data.pi || { name: "", sprints: [] }) as PiInfo;
const piRange = (pi: PiInfo) => `${pi.name} · ${day(pi.start)} – ${day(pi.finish, true)}`;

function ItemLink({ id, title }: { id: number; title?: string }): React.JSX.Element {
  const links = React.useContext(LinksContext);
  return (
    <a href={links?.workItemUrl(id)} target="_blank" rel="noopener noreferrer" title={title ? `#${id} ${title}` : undefined}>
      <span className="safe-id">#{id}</span>
      {title ? ` ${title}` : ""}
    </a>
  );
}

/** A card's title, linked to the work item and kept to two lines. */
function ChipTitle({ id, title }: { id: number; title: string }): React.JSX.Element {
  const links = React.useContext(LinksContext);
  return (
    <a className="pb-title" href={links?.workItemUrl(id)} target="_blank" rel="noopener noreferrer" title={`#${id} ${title}`}>
      {title}
    </a>
  );
}

interface Feature {
  id: number;
  title: string;
  state: string;
  done: boolean;
  team?: string;
  sprint: number;
  plannedBy: string;
  stories: { total: number; done: number };
}

interface Dependency {
  predecessor: number;
  successor: number;
  health: "done" | "healthy" | "atRisk" | "critical";
  crossTeam: boolean;
}

const HEALTH: Record<Dependency["health"], MessageKey> = {
  critical: "depCritical",
  atRisk: "depAtRisk",
  healthy: "depHealthy",
  done: "depDone",
};
const HEALTH_ORDER: Dependency["health"][] = ["critical", "atRisk", "healthy", "done"];

function ProgramBoardCard({ data }: { data: Dict }): React.JSX.Element {
  const pi = piOf(data);
  const teams = rows<string>(data.teams);
  const features = rows<Feature>(data.features);
  const dependencies = rows<Dependency>(data.dependencies);
  const outside = rows<{ id: number; title: string; team?: string; sprint: number; iteration?: string }>(data.outside);
  const counts = (data.counts || {}) as Record<string, number>;
  const [active, setActive] = React.useState<number>();
  const lanes = [...teams, ...(features.some((feature) => !feature.team || !teams.includes(feature.team)) ? [""] : [])];
  const laneOf = (feature: Feature) => (feature.team && teams.includes(feature.team) ? feature.team : "");
  const related =
    active === undefined
      ? undefined
      : new Set([
          active,
          ...dependencies
            .filter((dep) => dep.predecessor === active || dep.successor === active)
            .flatMap((dep) => [dep.predecessor, dep.successor]),
        ]);
  const worst = (id: number) =>
    HEALTH_ORDER.find((health) => dependencies.some((dep) => dep.health === health && (dep.predecessor === id || dep.successor === id)));
  const describe = (id: number) => {
    const feature = features.find((item) => item.id === id);
    const other = outside.find((item) => item.id === id);
    const sprint = feature ? feature.sprint : other ? other.sprint : -1;
    return {
      title: feature?.title || other?.title || "",
      team: feature?.team || other?.team || "",
      where: sprint >= 0 ? pi.sprints[sprint]?.name : t(feature || !other?.iteration ? "boardNotPlanned" : "boardOutsidePi"),
    };
  };
  const columns = [...pi.sprints.map((sprint) => sprint.name), t("boardNotPlanned")];
  const chip = (feature: Feature) => {
    const health = worst(feature.id);
    return (
      <div
        key={feature.id}
        className={`pb-feature ${feature.done ? "done" : ""} ${related ? (related.has(feature.id) ? "related" : "dim") : ""}`}
        tabIndex={0}
        onMouseEnter={() => setActive(feature.id)}
        onMouseLeave={() => setActive(undefined)}
        onFocus={() => setActive(feature.id)}
        onBlur={() => setActive(undefined)}
      >
        <div className="pb-top">
          <span className="safe-id">#{feature.id}</span>
          <span className="pb-meta">
            {feature.stories.total > 0 && (
              <span title={t("boardStoriesDone", { done: feature.stories.done, total: feature.stories.total })}>
                {feature.stories.done}/{feature.stories.total}
              </span>
            )}
            {feature.plannedBy === "stories" && <span title={t("boardByStories")}>≈</span>}
            {health && health !== "done" && <i className={`pb-dot ${health}`} title={t(HEALTH[health])} />}
          </span>
        </div>
        <ChipTitle id={feature.id} title={feature.title} />
      </div>
    );
  };
  return (
    <VisualCard
      title={t("boardTitle", { pi: pi.name })}
      hint={piRange(pi)}
      how={`${t("boardHow")} ${str(data.note)}`.trim()}
      image={false}
      csv={() => [
        [t("timelineWorkItem"), t("csvTitle"), t("boardTeam"), t("boardSprint"), t("csvState"), t("boardStories")],
        ...features.map((feature) => [
          feature.id,
          feature.title,
          feature.team || "",
          feature.sprint >= 0 ? pi.sprints[feature.sprint]?.name : "",
          feature.state,
          `${feature.stories.done}/${feature.stories.total}`,
        ]),
        [],
        [t("boardPredecessor"), t("boardSuccessor"), t("boardHealth")],
        ...dependencies.map((dep) => [dep.predecessor, dep.successor, t(HEALTH[dep.health])]),
      ]}
    >
      <div className="tiles compact">
        <Tile label={t("boardFeatures")} value={`${number(counts.done, 0)} / ${number(counts.features, 0)}`} detail={t("boardDone")} />
        <Tile label={t("boardNotPlanned")} value={number(counts.notPlanned, 0)} tone={counts.notPlanned ? "warning" : undefined} />
        <Tile label={t("depCritical")} value={number(counts.critical, 0)} tone={counts.critical ? "bad" : "good"} />
        <Tile label={t("depAtRisk")} value={number(counts.atRisk, 0)} tone={counts.atRisk ? "warning" : undefined} />
      </div>
      <div className="safe-scroll">
        <div
          className="pb-grid"
          style={{ gridTemplateColumns: `minmax(72px, 0.7fr) repeat(${columns.length}, minmax(88px, 1fr))` }}
          role="table"
          aria-label={t("boardTitle", { pi: pi.name })}
        >
          <div className="pb-head" role="columnheader">
            {t("boardTeam")}
          </div>
          {columns.map((column, index) => (
            <div key={column} role="columnheader" className={`pb-head ${pi.sprints[index]?.current ? "current" : ""}`}>
              {column}
              {pi.sprints[index] && (
                <small>
                  {day(pi.sprints[index].start)} – {day(pi.sprints[index].finish)}
                </small>
              )}
            </div>
          ))}
          {lanes.map((lane) => (
            <React.Fragment key={lane || "other"}>
              <div className="pb-team" role="rowheader">
                {lane || t("boardOtherTeams")}
              </div>
              {columns.map((column, index) => {
                const sprint = index < pi.sprints.length ? index : -1;
                const cell = features.filter((feature) => laneOf(feature) === lane && feature.sprint === sprint);
                return (
                  <div key={column} role="cell" className={`pb-cell ${pi.sprints[index]?.current ? "current" : ""}`}>
                    {cell.map(chip)}
                  </div>
                );
              })}
            </React.Fragment>
          ))}
        </div>
      </div>
      {dependencies.length > 0 && (
        <ul className="pb-deps" aria-label={t("boardDependencies")}>
          {dependencies
            .filter((dep) => dep.health !== "done")
            .slice(0, 12)
            .map((dep) => {
              const before = describe(dep.predecessor);
              const after = describe(dep.successor);
              return (
                <li
                  key={`${dep.predecessor}-${dep.successor}`}
                  className={dep.health}
                  onMouseEnter={() => setActive(dep.predecessor)}
                  onMouseLeave={() => setActive(undefined)}
                >
                  <span className={`pb-badge ${dep.health}`}>{t(HEALTH[dep.health])}</span>
                  <span className="grow">
                    <ItemLink id={dep.predecessor} title={before.title} />{" "}
                    <span className="hint">({[before.team, before.where].filter(Boolean).join(" · ")})</span>
                    {" → "}
                    <ItemLink id={dep.successor} title={after.title} />{" "}
                    <span className="hint">({[after.team, after.where].filter(Boolean).join(" · ")})</span>
                  </span>
                </li>
              );
            })}
          {dependencies.filter((dep) => dep.health !== "done").length > 12 && (
            <li className="hint">{t("boardMoreDeps", { count: dependencies.filter((dep) => dep.health !== "done").length - 12 })}</li>
          )}
        </ul>
      )}
      {!features.length && <div className="data-note">{t("boardEmpty", { pi: pi.name })}</div>}
    </VisualCard>
  );
}

interface Lane {
  id?: number;
  title?: string;
  state?: string;
  cells: number[][];
  unplanned: number[];
}

interface StoryInfo {
  title: string;
  state: string;
  done: boolean;
  size?: number;
  assignedTo?: string;
}

function TeamPlanCard({ data }: { data: Dict }): React.JSX.Element {
  const pi = piOf(data);
  const sprints = rows<{
    name: string;
    start?: string;
    finish?: string;
    current?: boolean;
    load: number;
    done: number;
    unestimated: number;
    capacityHours?: number;
  }>(data.sprints);
  const lanes = rows<Lane>(data.lanes);
  const stories = (data.stories || {}) as Record<string, StoryInfo>;
  const velocity = typeof data.velocity === "number" ? data.velocity : undefined;
  const unit = data.unit === "points" ? t("unitPoints") : t("cardItemsUnit");
  const total = sprints.reduce((sum, sprint) => sum + sprint.load, 0);
  const over = velocity ? sprints.filter((sprint) => sprint.load > velocity * 1.1) : [];
  const capacity = sprints.reduce((sum, sprint) => sum + (sprint.capacityHours || 0), 0);
  const tone = (load: number) => (!velocity ? undefined : load > velocity * 1.1 ? "bad" : load > velocity * 0.9 ? "warning" : "good");
  const story = (id: number) => {
    const info = stories[id];
    return (
      <div key={id} className={`tp-story ${info?.done ? "done" : ""}`}>
        <div className="pb-top">
          <span className="safe-id">#{id}</span>
          {info?.size !== undefined && <span className="tp-size">{number(info.size)}</span>}
        </div>
        <ChipTitle id={id} title={info?.title || ""} />
      </div>
    );
  };
  const columns = [...sprints.map((sprint) => sprint.name), t("boardNotPlanned")];
  return (
    <VisualCard
      title={t("teamPlanTitle", { team: str(data.team), pi: pi.name })}
      hint={piRange(pi)}
      how={`${t("teamPlanHow")} ${str(data.note)}`.trim()}
      csv={() => [
        [t("boardSprint"), t("teamPlanLoad"), t("boardDone"), t("teamPlanVelocity"), t("teamPlanCapacity")],
        ...sprints.map((sprint) => [sprint.name, sprint.load, sprint.done, velocity, sprint.capacityHours]),
      ]}
    >
      <div className="tiles compact">
        <Tile label={t("teamPlanPlanned")} value={number(total)} detail={unit} />
        <Tile
          label={t("teamPlanVelocity")}
          value={number(velocity)}
          detail={velocity === undefined ? str(data.note) : t("teamPlanPerSprint", { unit })}
        />
        <Tile
          label={t("teamPlanOverloaded")}
          value={number(over.length, 0)}
          detail={over.map((sprint) => sprint.name).join(", ") || undefined}
          tone={over.length ? "bad" : velocity ? "good" : undefined}
        />
        <Tile
          label={t("teamPlanCapacity")}
          value={capacity ? `${number(capacity, 0)} h` : "–"}
          detail={capacity ? undefined : t("teamPlanNoCapacity")}
        />
      </div>
      <ColumnChart
        labels={sprints.map((sprint) => sprint.name)}
        values={sprints.map((sprint) => sprint.load)}
        format={(value) => number(value)}
        height={180}
        reference={velocity !== undefined ? { value: velocity, label: t("teamPlanVelocityLine", { value: number(velocity) }) } : undefined}
      />
      <div className="safe-scroll">
        <div
          className="pb-grid"
          style={{ gridTemplateColumns: `minmax(80px, 0.8fr) repeat(${columns.length}, minmax(88px, 1fr))` }}
          role="table"
          aria-label={t("teamPlanTitle", { team: str(data.team), pi: pi.name })}
        >
          <div className="pb-head" role="columnheader">
            {t("teamPlanFeature")}
          </div>
          {columns.map((column, index) => (
            <div key={column} role="columnheader" className={`pb-head ${sprints[index]?.current ? "current" : ""}`}>
              {column}
            </div>
          ))}
          {lanes.map((lane, laneIndex) => (
            <React.Fragment key={lane.id ?? `none-${laneIndex}`}>
              <div className="pb-team" role="rowheader">
                {lane.id ? <ItemLink id={lane.id} title={lane.title} /> : t("teamPlanNoFeature")}
              </div>
              {sprints.map((sprint, index) => (
                <div key={sprint.name} role="cell" className={`pb-cell ${sprint.current ? "current" : ""}`}>
                  {(lane.cells[index] || []).map(story)}
                </div>
              ))}
              <div role="cell" className="pb-cell">
                {lane.unplanned.map(story)}
              </div>
            </React.Fragment>
          ))}
          <div className="pb-team tp-load-label" role="rowheader">
            {t("teamPlanLoad")}
          </div>
          {sprints.map((sprint) => (
            <div key={sprint.name} role="cell" className={`pb-cell tp-load ${tone(sprint.load) || ""}`}>
              <strong>
                {number(sprint.load)}
                {velocity !== undefined ? ` / ${number(velocity)}` : ""}
              </strong>{" "}
              {unit}
              {sprint.capacityHours !== undefined && <small>{t("teamPlanHours", { hours: number(sprint.capacityHours, 0) })}</small>}
              {sprint.unestimated > 0 && <small>{t("teamPlanUnestimated", { count: sprint.unestimated })}</small>}
            </div>
          ))}
          <div role="cell" className="pb-cell tp-load" />
        </div>
      </div>
    </VisualCard>
  );
}

interface WsjfItem {
  id: number;
  title: string;
  type: string;
  state: string;
  businessValue?: number;
  timeCriticality?: number;
  riskReduction?: number;
  jobSize?: number;
  costOfDelay?: number;
  score?: number;
  missing?: string[];
}

function WsjfCard({ data }: { data: Dict }): React.JSX.Element {
  const items = rows<WsjfItem>(data.items);
  const fields = (data.fields || {}) as Record<string, string | undefined>;
  const actions = React.useContext(CardActionsContext);
  const scored = items.filter((item) => item.score !== undefined);
  const missing = items.filter((item) => item.missing);
  const cell = (item: WsjfItem, key: keyof WsjfItem) =>
    item.missing?.includes(key as string) ? (
      <td className="wsjf-missing" title={t("wsjfMissing")}>
        ?
      </td>
    ) : (
      <td>{number(item[key] as number | undefined)}</td>
    );
  return (
    <VisualCard
      title={t("wsjfTitle")}
      hint={t("wsjfHint", { count: Number(data.count) || items.length, missing: Number(data.missingCount) || 0 })}
      how={`${t("wsjfHow", { bv: fields.businessValue || "–", tc: fields.timeCriticality || "–", rr: fields.riskReduction || "–", size: fields.jobSize || "–" })} ${str(data.note)}`.trim()}
      csv={() => [
        [
          "#",
          t("timelineWorkItem"),
          t("csvTitle"),
          fields.businessValue || "BV",
          fields.timeCriticality || "TC",
          fields.riskReduction || "RR|OE",
          t("wsjfCostOfDelay"),
          fields.jobSize || "Size",
          "WSJF",
        ],
        ...items.map((item, index) => [
          item.score !== undefined ? index + 1 : "",
          item.id,
          item.title,
          item.businessValue,
          item.timeCriticality,
          item.riskReduction,
          item.costOfDelay,
          item.jobSize,
          item.score,
        ]),
      ]}
    >
      {scored.length > 0 && (
        <BarChart
          rows={scored
            .slice(0, 10)
            .map((item, index) => ({ label: `${index + 1}. #${item.id} ${item.title}`, value: item.score || 0, color: colorAt(0) }))}
          format={(value) => number(value, 2)}
        />
      )}
      <div className="safe-scroll">
        <table className="usage-table wsjf-table">
          <thead>
            <tr>
              <th>#</th>
              <th>{t("timelineWorkItem")}</th>
              <th title={fields.businessValue}>{t("wsjfBv")}</th>
              <th title={fields.timeCriticality}>{t("wsjfTc")}</th>
              {data.riskReductionTracked ? <th title={fields.riskReduction}>{t("wsjfRr")}</th> : null}
              <th>{t("wsjfCostOfDelay")}</th>
              <th title={fields.jobSize}>{t("wsjfSize")}</th>
              <th>WSJF</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item, index) => (
              <tr key={item.id} className={item.missing ? "incomplete" : ""}>
                <td>{item.score !== undefined ? index + 1 : "–"}</td>
                <td className="wsjf-item">
                  <ItemLink id={item.id} title={item.title} />
                  <small>
                    {item.type} · {item.state}
                  </small>
                </td>
                {cell(item, "businessValue")}
                {cell(item, "timeCriticality")}
                {data.riskReductionTracked ? cell(item, "riskReduction") : null}
                <td>{number(item.costOfDelay)}</td>
                {cell(item, "jobSize")}
                <td>
                  <strong>{number(item.score, 2)}</strong>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {missing.length > 0 && actions && (
        <button
          type="button"
          className="btn btn-small safe-ask"
          onClick={() =>
            actions.ask(
              t("wsjfSuggestPrompt", {
                ids: missing
                  .slice(0, 20)
                  .map((item) => `#${item.id}`)
                  .join(", "),
              }),
            )
          }
        >
          {t("wsjfSuggest", { count: missing.length })}
        </button>
      )}
    </VisualCard>
  );
}

interface ObjectiveRow {
  id: number;
  title: string;
  state: string;
  done: boolean;
  committed: boolean;
  planned?: number;
  actual?: number;
}

function ObjectivesCard({ data }: { data: Dict }): React.JSX.Element {
  const pi = piOf(data);
  const teams = rows<{ name?: string; planned: number; actual: number; predictability?: number; objectives: ObjectiveRow[] }>(data.teams);
  const train = (data.train || {}) as { planned?: number; actual?: number; predictability?: number; scored?: boolean; final?: boolean };
  const all = teams.flatMap((team) => team.objectives);
  const committed = all.filter((item) => item.committed);
  const scoredTeams = teams.filter((team) => team.predictability !== undefined);
  const tone = (percent?: number) => (percent === undefined ? undefined : percent >= 80 ? "good" : percent >= 60 ? "warning" : "bad");
  return (
    <VisualCard
      title={t("objectivesTitle", { pi: pi.name })}
      hint={piRange(pi)}
      how={`${t("objectivesHow")} ${str(data.note)}`.trim()}
      image={scoredTeams.length > 0}
      csv={() => [
        [
          t("boardTeam"),
          t("timelineWorkItem"),
          t("csvTitle"),
          t("objectivesCommitted"),
          t("objectivesPlanned"),
          t("objectivesActual"),
          t("csvState"),
        ],
        ...teams.flatMap((team) =>
          team.objectives.map((item) => [
            team.name || t("boardOtherTeams"),
            item.id,
            item.title,
            item.committed ? t("yes") : t("no"),
            item.planned,
            item.actual,
            item.state,
          ]),
        ),
      ]}
    >
      <div className="tiles compact">
        <Tile
          label={t("objectivesPredictability")}
          value={train.predictability !== undefined ? `${train.predictability}%` : "–"}
          detail={
            train.predictability === undefined ? t("objectivesNotScored") : train.final ? t("objectivesTarget") : t("objectivesSoFar")
          }
          tone={train.final ? tone(train.predictability) : undefined}
        />
        <Tile label={t("objectivesCommittedDone")} value={`${committed.filter((item) => item.done).length} / ${committed.length}`} />
        <Tile label={t("objectivesPlanned")} value={number(train.planned, 0)} detail={t("objectivesBv")} />
        <Tile label={t("objectivesActual")} value={train.scored ? number(train.actual, 0) : "–"} detail={t("objectivesBv")} />
      </div>
      {scoredTeams.length > 0 && (
        <BarChart
          rows={scoredTeams.map((team) => ({
            label: team.name || t("boardOtherTeams"),
            value: team.predictability || 0,
            display: `${team.predictability}%`,
            color: !train.final || team.predictability! >= 80 ? colorAt(0) : "#d9822b",
          }))}
          format={(value) => `${number(value, 0)}%`}
          max={120}
          guide={{ value: 80, label: "80%" }}
        />
      )}
      {teams.map((team) => (
        <div key={team.name || "other"} className="obj-team">
          <h3>
            {team.name || t("boardOtherTeams")}
            {team.predictability !== undefined && (
              <span className={`obj-pred ${train.final ? tone(team.predictability) : ""}`}>{team.predictability}%</span>
            )}
          </h3>
          <ul>
            {team.objectives.map((item) => (
              <li key={item.id} className={item.done ? "done" : ""}>
                <span className={`obj-badge ${item.committed ? "committed" : "uncommitted"}`}>
                  {t(item.committed ? "objectivesCommitted" : "objectivesUncommitted")}
                </span>
                <span className="grow">
                  <ItemLink id={item.id} title={item.title} />
                </span>
                <span className="obj-bv" title={t("objectivesBvTitle")}>
                  {number(item.planned, 0)}
                  {item.actual !== undefined ? ` → ${number(item.actual, 0)}` : ""}
                </span>
                <span className="obj-state">
                  {item.done ? "✓ " : ""}
                  {item.state}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {!teams.length && <div className="data-note">{str(data.note)}</div>}
    </VisualCard>
  );
}

interface Risk {
  id: number;
  title: string;
  state: string;
  roam?: "resolved" | "owned" | "accepted" | "mitigated";
  probability?: number;
  impact?: number;
  exposure?: number;
  level?: "low" | "medium" | "high";
  owner?: string;
  team?: string;
}

const ROAM_COLUMNS: { key: Risk["roam"] | "none"; label: MessageKey }[] = [
  { key: "none", label: "roamNone" },
  { key: "resolved", label: "roamResolved" },
  { key: "owned", label: "roamOwned" },
  { key: "accepted", label: "roamAccepted" },
  { key: "mitigated", label: "roamMitigated" },
];
const LEVEL: Record<string, MessageKey> = { low: "riskLevelLow", medium: "riskLevelMedium", high: "riskLevelHigh" };

function ExposureMatrix({ matrix }: { matrix: number[][] }): React.JSX.Element {
  const cell = 44;
  const left = 64;
  const top = 8;
  const size = cell * 5;
  const level = (score: number) => (score >= 12 ? "high" : score >= 5 ? "medium" : "low");
  return (
    <div className="chart risk-matrix">
      <svg width={left + size + 8} height={top + size + 40} role="img" aria-label={t("riskMatrix")}>
        {[5, 4, 3, 2, 1].map((impact, row) => (
          <g key={impact}>
            <text className="chart-axis" x={left - 8} y={top + row * cell + cell / 2 + 4} textAnchor="end">
              {impact}
            </text>
            {[1, 2, 3, 4, 5].map((probability, column) => {
              const count = matrix[impact - 1]?.[probability - 1] || 0;
              return (
                <g key={probability}>
                  <rect
                    className={`matrix-cell ${level(impact * probability)}`}
                    x={left + column * cell}
                    y={top + row * cell}
                    width={cell - 3}
                    height={cell - 3}
                    rx={5}
                  >
                    <title>{t("riskMatrixCell", { probability, impact, count })}</title>
                  </rect>
                  {count > 0 && (
                    <text
                      className="matrix-count"
                      x={left + column * cell + (cell - 3) / 2}
                      y={top + row * cell + cell / 2 + 4}
                      textAnchor="middle"
                    >
                      {count}
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        ))}
        {[1, 2, 3, 4, 5].map((probability, column) => (
          <text key={probability} className="chart-axis" x={left + column * cell + (cell - 3) / 2} y={top + size + 14} textAnchor="middle">
            {probability}
          </text>
        ))}
        <text className="chart-axis" x={left + size / 2} y={top + size + 32} textAnchor="middle">
          {t("riskProbability")}
        </text>
        <text className="chart-axis" x={12} y={top + size / 2} textAnchor="middle" transform={`rotate(-90 12 ${top + size / 2})`}>
          {t("riskImpact")}
        </text>
      </svg>
    </div>
  );
}

function RisksCard({ data }: { data: Dict }): React.JSX.Element {
  const pi = data.pi ? piOf(data) : undefined;
  const risks = rows<Risk>(data.risks);
  const counts = (data.counts || {}) as Record<string, number>;
  const matrix = rows<number[]>(data.matrix);
  const open = risks.filter((risk) => risk.roam !== "resolved");
  const high = open.filter((risk) => risk.level === "high");
  return (
    <VisualCard
      title={pi ? t("risksTitlePi", { pi: pi.name }) : t("risksTitle")}
      hint={pi ? piRange(pi) : undefined}
      how={`${t("risksHow")} ${str(data.note)}`.trim()}
      csv={() => [
        [
          t("timelineWorkItem"),
          t("csvTitle"),
          "ROAM",
          t("riskProbability"),
          t("riskImpact"),
          t("riskExposure"),
          t("riskOwner"),
          t("boardTeam"),
          t("csvState"),
        ],
        ...risks.map((risk) => [
          risk.id,
          risk.title,
          risk.roam || "",
          risk.probability,
          risk.impact,
          risk.exposure,
          risk.owner || "",
          risk.team || "",
          risk.state,
        ]),
      ]}
    >
      <div className="tiles compact">
        <Tile label={t("risksOpen")} value={number(open.length, 0)} />
        <Tile label={t("risksHigh")} value={number(high.length, 0)} tone={high.length ? "bad" : "good"} />
        <Tile label={t("roamNone")} value={number(counts.notRoamed, 0)} tone={counts.notRoamed ? "warning" : undefined} />
        <Tile label={t("roamResolved")} value={number(counts.resolved, 0)} />
      </div>
      <div className="risk-layout">
        <div className="roam-board">
          {ROAM_COLUMNS.map((column) => {
            const list = risks.filter((risk) => (risk.roam || "none") === column.key);
            return (
              <div key={column.key} className={`roam-column ${column.key}`}>
                <h3>
                  {t(column.label)} <span className="hint">{list.length}</span>
                </h3>
                {list.map((risk) => (
                  <div key={risk.id} className={`roam-risk ${risk.level || "unknown"}`}>
                    <ItemLink id={risk.id} title={risk.title} />
                    <small>
                      {risk.level ? `${t(LEVEL[risk.level])} (${risk.probability}×${risk.impact})` : t("riskUnrated")}
                      {risk.owner ? ` · ${risk.owner}` : ""}
                    </small>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
        <ExposureMatrix matrix={matrix} />
      </div>
      {!risks.length && <div className="data-note">{str(data.note)}</div>}
    </VisualCard>
  );
}

const VERDICT: Record<string, MessageKey> = { onTrack: "piOnTrack", atRisk: "piAtRisk", offTrack: "piOffTrack" };

function reasonText(reason: VerdictReason): string {
  switch (reason.key) {
    case "lateForecast":
      return reason.days === 1 ? t("piReasonLateOne") : t("piReasonLate", { days: reason.days });
    case "onTimeForecast":
      return reason.days === 1 ? t("piReasonEarlyOne") : reason.days ? t("piReasonEarly", { days: reason.days }) : t("piReasonOnTime");
    case "criticalDependencies":
      return t("piReasonCriticalDeps", { count: reason.count });
    case "highRisks":
      return t("piReasonHighRisks", { count: reason.count });
    case "unroamedRisks":
      return t("piReasonUnroamed", { count: reason.count });
    case "objectivesBehind":
      return t("piReasonObjectives", { done: reason.done, total: reason.total });
    case "lowPredictability":
      return t("piReasonPredictability", { percent: reason.percent });
    case "noProgress":
      return t("piReasonNoProgress");
    case "notStarted":
      return t("piReasonNotStarted");
    case "finished":
      return t("piReasonFinished");
    default:
      return "";
  }
}

function PiStatusCard({ data }: { data: Dict }): React.JSX.Element {
  const pi = piOf(data);
  const verdict = data.verdict as { level: string; elapsed: number; reasons: VerdictReason[] };
  const scope = (data.scope || {}) as { done: number; total: number };
  const features = (data.features || {}) as { done: number; total: number; notPlanned: number };
  const objectives = (data.objectives || {}) as {
    committed: number;
    committedDone: number;
    predictability?: number;
    final?: boolean;
    total: number;
  };
  const risks = (data.risks || {}) as { open: number; high: number; notRoamed: number };
  const dependencies = (data.dependencies || {}) as { critical: number; atRisk: number };
  const burnup = data.burnup as
    | {
        points: { date: string; scope: number; done: number }[];
        forecast?: { forecastDate?: string; projection?: { date: string; scope: number; done: number }[]; done?: boolean };
        daysLate?: number;
      }
    | undefined;
  const unit = data.unit === "points" ? t("unitPoints") : t("cardItemsUnit");
  const percent = scope.total ? Math.round((scope.done / scope.total) * 100) : 0;
  const points = burnup?.points || [];
  const projection = burnup?.forecast?.projection || [];
  const all = [...points, ...projection];
  const endIndex = pi.finish ? all.findIndex((point) => point.date >= (pi.finish as string)) : -1;
  const daysLate = burnup?.daysLate;
  return (
    <VisualCard
      title={t("piStatusTitle", { pi: pi.name })}
      hint={`${piRange(pi)} · ${t("piElapsed", { percent: Math.round(verdict.elapsed * 100) })}`}
      how={t("piStatusHow")}
      image={points.length > 0}
      csv={() => [
        [t("csvDate"), t("seriesScope"), t("seriesDone"), t("seriesForecast")],
        ...points.map((point) => [point.date, point.scope, point.done, undefined]),
        ...projection.map((point) => [point.date, point.scope, undefined, point.done]),
      ]}
    >
      <div className={`pi-verdict ${verdict.level}`} role="status">
        <strong>{t(VERDICT[verdict.level] || "piAtRisk")}</strong>
        <ul>
          {verdict.reasons.map((reason, index) => (
            <li key={index} className={reason.tone}>
              {reasonText(reason)}
            </li>
          ))}
        </ul>
      </div>
      <div className="tiles compact">
        <Tile label={t("piScopeDone")} value={`${percent}%`} detail={`${number(scope.done)} / ${number(scope.total)} ${unit}`} />
        <Tile
          label={t("burnupForecast")}
          value={burnup?.forecast?.done ? "✓" : day(burnup?.forecast?.forecastDate, true)}
          detail={
            daysLate === undefined || daysLate <= 0
              ? t("piEnds", { date: day(pi.finish) })
              : daysLate === 1
                ? t("burnupLateOne")
                : t("burnupLate", { count: daysLate })
          }
          tone={daysLate === undefined ? undefined : daysLate > 0 ? "bad" : "good"}
        />
        <Tile
          label={t("boardFeatures")}
          value={`${features.done} / ${features.total}`}
          detail={features.notPlanned ? t("piNotPlanned", { count: features.notPlanned }) : t("boardDone")}
          tone={features.notPlanned ? "warning" : undefined}
        />
        <Tile
          label={t("objectivesCommittedDone")}
          value={objectives.committed ? `${objectives.committedDone} / ${objectives.committed}` : "–"}
          detail={
            objectives.predictability !== undefined && objectives.final
              ? t("piPredictability", { percent: objectives.predictability })
              : objectives.total
                ? undefined
                : t("piNoObjectives")
          }
        />
        <Tile
          label={t("risksHigh")}
          value={number(risks.high, 0)}
          detail={t("piRisksDetail", { open: risks.open, notRoamed: risks.notRoamed })}
          tone={risks.high ? "bad" : undefined}
        />
        <Tile
          label={t("depCritical")}
          value={number(dependencies.critical, 0)}
          detail={dependencies.atRisk ? t("piDepsAtRisk", { count: dependencies.atRisk }) : undefined}
          tone={dependencies.critical ? "bad" : "good"}
        />
      </div>
      {points.length > 0 && (
        <LineChart
          labels={all.map((point) => day(point.date))}
          height={220}
          format={(value) => number(value)}
          series={[
            { name: t("seriesScope"), values: all.map((point) => point.scope), color: colorAt(1) },
            {
              name: t("seriesDone"),
              values: all.map((point, index) => (index < points.length ? point.done : null)),
              color: colorAt(0),
              area: true,
            },
            ...(projection.length
              ? [
                  {
                    name: t("seriesForecast"),
                    values: all.map((point, index) =>
                      index === points.length - 1 ? points[points.length - 1].done : index >= points.length ? point.done : null,
                    ),
                    color: colorAt(2),
                    dashed: true,
                  },
                ]
              : []),
          ]}
          markers={[
            { index: points.length - 1, label: t("timelineToday") },
            ...(endIndex >= 0
              ? [
                  {
                    index: endIndex,
                    label: t("piEndMarker"),
                    tone: (daysLate !== undefined && daysLate > 0 ? "bad" : undefined) as "bad" | undefined,
                  },
                ]
              : []),
          ]}
        />
      )}
    </VisualCard>
  );
}
