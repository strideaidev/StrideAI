// The maturity panel: the overall level, then each dimension with its score bar and the numbers behind it. The chat
// card and the Maturity page show the same panel; it loads in its own chunk.
import * as React from "react";
import { Tile, VisualCard } from "../../chat/charts";
import { getLanguage } from "../../i18n";
import type { MaturityResult } from "./loadMaturity";
import { METRICS, MetricResult } from "./maturity";
import { MaturityTextKey } from "./text.en";
import { mt } from "./text";

const DEF = new Map(METRICS.map((def) => [def.id, def]));

function number(value: number): string {
  return value.toLocaleString(getLanguage(), { maximumFractionDigits: value < 10 ? 1 : 0 });
}

export function metricValue(metric: Pick<MetricResult, "id" | "value">): string {
  const def = DEF.get(metric.id);
  if (metric.value === undefined || !def) return "";
  return mt(def.unit, { value: number(metric.value) });
}

const levelName = (level: number) => mt("levelName", { level, name: mt(`level${level}` as MaturityTextKey) });

function Bar({ score }: { score?: number }): React.JSX.Element {
  return (
    <span className="mat-bar" aria-hidden="true">
      {score !== undefined && (
        <span className={`mat-fill mat-l${Math.max(1, Math.min(5, Math.floor(score / 20) + 1))}`} style={{ width: `${score}%` }} />
      )}
    </span>
  );
}

export function maturityCsv(data: MaturityResult): (string | number | undefined)[][] {
  return [
    [mt("measure"), mt("value"), mt("score")],
    ...data.dimensions.flatMap((dimension) => [
      [mt(dimension.id), "", dimension.score],
      ...dimension.metrics.map((metric) => [
        `  ${mt(metric.id)}`,
        metric.value !== undefined ? metricValue(metric) : mt(metric.reason || "noData"),
        metric.score,
      ]),
    ]),
  ];
}

export function MaturityPanel({ data }: { data: MaturityResult }): React.JSX.Element {
  const earlier = data.trend.filter((entry) => entry.overall !== undefined);
  return (
    <div className="mat">
      <div className="tiles compact">
        <Tile
          label={mt("overall")}
          value={data.overall !== undefined ? String(data.overall) : "–"}
          detail={data.level ? levelName(data.level) : undefined}
        />
        {data.dimensions.map((dimension) => (
          <Tile key={dimension.id} label={mt(dimension.id)} value={dimension.score !== undefined ? String(dimension.score) : "–"} />
        ))}
      </div>
      {!!earlier.length && (
        <p className="hint">{earlier.map((entry) => mt("earlier", { months: entry.months, score: entry.overall! })).join(" · ")}</p>
      )}
      {!!data.weakest.length && <p>{mt("improveFirst", { list: data.weakest.map((id) => mt(id)).join(", ") })}</p>}
      <table className="tex-table mat-table">
        <thead>
          <tr>
            <th>{mt("measure")}</th>
            <th>{mt("value")}</th>
            <th>{mt("strongAt")}</th>
            <th>{mt("score")}</th>
          </tr>
        </thead>
        <tbody>
          {data.dimensions.map((dimension) => (
            <React.Fragment key={dimension.id}>
              <tr className="mat-dimension">
                <td>
                  <strong>{mt(dimension.id)}</strong>
                  {dimension.level && <small className="tex-muted"> · {levelName(dimension.level)}</small>}
                </td>
                <td colSpan={2}>
                  <Bar score={dimension.score} />
                </td>
                <td>
                  <strong>{dimension.score ?? "–"}</strong>
                </td>
              </tr>
              {dimension.metrics.map((metric) => {
                const def = DEF.get(metric.id)!;
                return (
                  <tr key={metric.id}>
                    <td className="mat-metric">{mt(metric.id)}</td>
                    <td>
                      {metric.value !== undefined ? (
                        metricValue(metric)
                      ) : (
                        <span className="tex-muted">{mt(metric.reason || "noData")}</span>
                      )}
                    </td>
                    <td className="tex-muted">{`${def.good < def.bad ? "≤" : "≥"} ${mt(def.unit, { value: number(def.good) })}`}</td>
                    <td>{metric.score ?? ""}</td>
                  </tr>
                );
              })}
            </React.Fragment>
          ))}
        </tbody>
      </table>
      {data.pipeline && <p className="hint">{mt("pipeline", { pipeline: data.pipeline })}</p>}
    </div>
  );
}

export function MaturityCard({ data }: { data: MaturityResult }): React.JSX.Element {
  return (
    <VisualCard
      title={mt("title", { unit: data.unit.label })}
      how={mt("how", { days: data.windowDays })}
      csv={() => maturityCsv(data)}
      image={false}
    >
      <MaturityPanel data={data} />
    </VisualCard>
  );
}
