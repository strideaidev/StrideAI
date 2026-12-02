import * as React from "react";
import { CardActionsContext, CardModule, Dict, ExternalLink, rows, SegmentBar, Tone } from "../../chat/cards";
import { BarChart, Tile, VisualCard } from "../../chat/charts";
import { getLanguage, t } from "../../i18n";
import type { CriterionScore, Grade, HealthSummary } from "./lenses";
import { RadarChart } from "./radarChart";

export const healthCards: CardModule = {
  tools: ["score_backlog_health"],
  render: (name, data) => (name === "score_backlog_health" && data.summary && data.lens ? <HealthCard data={data} /> : null),
};

interface ScoredRow {
  id: number;
  title: string;
  type?: string;
  state?: string;
  url: string;
  percent: number;
  grade: Grade;
  note: string;
  scores: CriterionScore[];
  weakNames: string[];
}

interface LensInfo {
  id: string;
  name: string;
  criteria: { id: string; name: string; weight: number }[];
}

const GRADES: Grade[] = ["A", "B", "C", "D"];
const GRADE_TONE: Record<Grade, Tone> = { A: "done", B: "progress", C: "proposed", D: "failed" };
const GRADE_COLOR: Record<Grade, string> = { A: "#2e8b57", B: "#2f7ed8", C: "#e8a200", D: "#d13438" };
const SCORE_COLOR = ["#d13438", "#e8a200", "#2f7ed8", "#2e8b57"];

const percentText = (value: number) => `${new Intl.NumberFormat(getLanguage(), { maximumFractionDigits: 0 }).format(value)} %`;
const dateText = (at: number) => new Date(at).toLocaleDateString(getLanguage(), { day: "numeric", month: "short" });

function scopeText(scope: string): string {
  const [kind, ...rest] = scope.split(":");
  const value = rest.join(":");
  switch (kind) {
    case "sprint":
      return t("healthScopeSprint", { sprint: (value.split("\\").pop() || value).replace(/^sprint\s+/i, "") });
    case "backlog":
      return t("healthScopeBacklog", { team: value });
    case "query":
      return t("healthScopeQuery");
    default:
      return t("healthScopeItems", { count: value || "" });
  }
}

function GradePill({ grade }: { grade: Grade }): React.JSX.Element {
  return (
    <span className={`health-grade grade-${grade}`} title={t("healthGradeTitle", { grade })}>
      {grade}
    </span>
  );
}

function HealthCard({ data }: { data: Dict }): React.JSX.Element {
  const actions = React.useContext(CardActionsContext);
  const lens = data.lens as LensInfo;
  const summary = data.summary as HealthSummary;
  const items = rows<ScoredRow>(data.items);
  const previous = data.previous as { at: number; average: number; count: number } | undefined;
  const scope = String(data.scope || "");
  const [open, setOpen] = React.useState<number | undefined>(items.length === 1 ? items[0].id : undefined);
  const [sort, setSort] = React.useState<"weakest" | "strongest" | "title">("weakest");
  const criterionName = new Map(lens.criteria.map((criterion) => [criterion.id, criterion.name]));
  const sorted = [...items].sort((a, b) =>
    sort === "weakest" ? a.percent - b.percent : sort === "strongest" ? b.percent - a.percent : a.title.localeCompare(b.title),
  );
  const delta = previous ? summary.average - previous.average : undefined;
  const weakest = summary.criteria.slice(0, 3).filter((criterion) => criterion.percent < 70);

  return (
    <VisualCard
      title={t("healthTitle", { lens: lens.name })}
      hint={scopeText(scope)}
      how={t("healthHow")}
      image={false}
      csv={() => [
        ["ID", t("csvTitle"), t("healthGrade"), t("healthScore"), ...lens.criteria.map((criterion) => criterion.name), t("healthNote")],
        ...items.map((item) => [
          item.id,
          item.title,
          item.grade,
          item.percent,
          ...lens.criteria.map((criterion) => {
            const score = item.scores.find((entry) => entry.criterion === criterion.id);
            return score?.na ? "n/a" : (score?.score ?? 0);
          }),
          item.note,
        ]),
      ]}
    >
      <div className="tiles compact">
        <Tile
          label={t("healthAverage")}
          value={percentText(summary.average)}
          detail={
            delta === undefined
              ? t("healthFirstCheck")
              : t(delta >= 0 ? "healthDeltaUp" : "healthDeltaDown", { delta: Math.abs(delta), date: dateText(previous!.at) })
          }
          tone={summary.grade === "A" || summary.grade === "B" ? "good" : summary.grade === "C" ? "warning" : "bad"}
        />
        <Tile
          label={t("healthItems")}
          value={String(summary.count)}
          detail={t("healthGradeCount", { grade: "A", count: summary.distribution.A })}
        />
        <Tile
          label={t("healthNeedWork")}
          value={String(summary.distribution.C + summary.distribution.D)}
          detail={t("healthGradeCount", { grade: "D", count: summary.distribution.D })}
          tone={summary.distribution.D ? "bad" : summary.distribution.C ? "warning" : "good"}
        />
      </div>
      <SegmentBar
        segments={GRADES.map((grade) => ({
          tone: GRADE_TONE[grade],
          value: summary.distribution[grade],
          label: t("healthGradeCount", { grade, count: summary.distribution[grade] }),
        }))}
      />
      {items.length > 1 && lens.criteria.length >= 3 && (
        <>
          <div className="section-label">{t("healthAverageShape")}</div>
          <RadarChart
            axes={lens.criteria.map((criterion) => {
              const entry = summary.criteria.find((value) => value.id === criterion.id);
              return { id: criterion.id, label: criterion.name, value: ((entry?.percent ?? 0) / 100) * 3, na: entry?.applies === 0 };
            })}
            max={3}
            target={2}
            label={t("healthAverageShape")}
            format={(value) => percentText((value / 3) * 100)}
          />
        </>
      )}
      {items.length > 1 && (
        <>
          <div className="section-label">{t("healthMatrix")}</div>
          <div className="health-matrix-wrap">
            <table className="health-matrix">
              <thead>
                <tr>
                  <th />
                  {lens.criteria.map((criterion) => (
                    <th key={criterion.id} scope="col" title={criterion.name}>
                      {criterion.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sorted.map((item) => (
                  <tr key={item.id}>
                    <th scope="row" title={item.title}>
                      #{item.id} {item.title}
                    </th>
                    {lens.criteria.map((criterion) => {
                      const score = item.scores.find((entry) => entry.criterion === criterion.id);
                      return score?.na ? (
                        <td key={criterion.id} className="na" title={criterion.name}>
                          –
                        </td>
                      ) : (
                        <td
                          key={criterion.id}
                          title={`${criterion.name}: ${t("healthScoreOf", { score: score?.score ?? 0 })}`}
                          style={{ background: SCORE_COLOR[score?.score ?? 0] }}
                        >
                          {score?.score ?? 0}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {weakest.length > 0 && (
        <>
          <div className="section-label">{t("healthWeakest")}</div>
          <BarChart
            rows={summary.criteria
              .filter((criterion) => criterion.applies !== 0)
              .map((criterion) => ({
                label: criterion.name,
                value: criterion.percent,
                display: t("healthCriterionDisplay", { percent: criterion.percent, count: criterion.weakItems }),
                color: criterion.percent >= 70 ? GRADE_COLOR.A : criterion.percent >= 50 ? GRADE_COLOR.C : GRADE_COLOR.D,
              }))}
            format={percentText}
            max={100}
          />
        </>
      )}
      <div className="health-toolbar">
        <span className="section-label">{t("healthPerItem")}</span>
        <span className="spacer" />
        <select
          className="input small"
          aria-label={t("healthSort")}
          value={sort}
          onChange={(event) => setSort(event.target.value as typeof sort)}
        >
          <option value="weakest">{t("healthSortWeakest")}</option>
          <option value="strongest">{t("healthSortStrongest")}</option>
          <option value="title">{t("healthSortTitle")}</option>
        </select>
      </div>
      <ul className="health-list">
        {sorted.map((item) => {
          const expanded = open === item.id;
          return (
            <li key={item.id} className={`health-item ${expanded ? "open" : ""}`}>
              <button type="button" className="health-row" aria-expanded={expanded} onClick={() => setOpen(expanded ? undefined : item.id)}>
                <GradePill grade={item.grade} />
                <span className="health-row-title">
                  <ExternalLink href={item.url}>#{item.id}</ExternalLink> {item.title}
                </span>
                <span className="health-bar" role="img" aria-label={percentText(item.percent)}>
                  <span style={{ width: `${item.percent}%`, background: GRADE_COLOR[item.grade] }} />
                </span>
                <span className="health-percent">{percentText(item.percent)}</span>
              </button>
              {!expanded && item.weakNames.length > 0 && (
                <small className="health-weak">{t("healthWeakIn", { names: item.weakNames.slice(0, 3).join(", ") })}</small>
              )}
              {expanded && (
                <div className="health-detail">
                  {item.note && <p className="health-note">{item.note}</p>}
                  <table className="health-scores">
                    <tbody>
                      {item.scores.map((score) => (
                        <tr key={score.criterion}>
                          <th scope="row">{criterionName.get(score.criterion) || score.criterion}</th>
                          <td>
                            {score.na ? (
                              <span className="hint">–</span>
                            ) : (
                              <span className="health-dots" aria-label={t("healthScoreOf", { score: score.score })}>
                                {[0, 1, 2].map((dot) => (
                                  <i key={dot} style={{ background: dot < score.score ? SCORE_COLOR[score.score] : undefined }} />
                                ))}
                              </span>
                            )}
                          </td>
                          <td className="health-evidence">{score.evidence}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {actions && (
                    <div className="health-actions">
                      <button
                        type="button"
                        className="btn btn-ghost small"
                        onClick={() => actions.ask(t("healthAskImprove", { id: item.id, lens: lens.name }))}
                      >
                        {t("healthImprove")}
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost small"
                        onClick={() => actions.ask(t("healthAskExplain", { id: item.id }))}
                      >
                        {t("healthExplain")}
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost small"
                        onClick={() => actions.ask(t("healthAskComment", { id: item.id }))}
                      >
                        {t("healthSaveComment")}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {actions && items.length > 1 && (
        <div className="health-actions">
          <button
            type="button"
            className="btn btn-ghost small"
            onClick={() => actions.ask(t("healthAskImproveWorst", { lens: lens.name }))}
          >
            {t("healthImproveWorst")}
          </button>
          <button type="button" className="btn btn-ghost small" onClick={() => actions.ask(t("healthAskCommentAll"))}>
            {t("healthSaveCommentsAll")}
          </button>
        </div>
      )}
    </VisualCard>
  );
}
