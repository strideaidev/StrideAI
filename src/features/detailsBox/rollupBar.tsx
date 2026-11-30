// The rollup bar: how far the items below a work item have come, shared by the Details box and the dashboard widget.
import * as React from "react";
import { t } from "../../i18n";
import { RollupSummary } from "../../lib/rollup";

/** More descendants than this are left out of the bar, which then says it counted the first ones. */
export const ROLLUP_LIMIT = 2000;

const number = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(1));

export function RollupBar({ summary, capped }: { summary: RollupSummary; capped?: boolean }): React.JSX.Element {
  const share = (value: number) => (summary.total ? `${(value / summary.total) * 100}%` : "0%");
  const headline =
    summary.unit === "points"
      ? t("boxRollupPoints", {
          done: number(summary.done),
          total: number(summary.total),
          doneItems: summary.doneItems,
          total2: summary.items,
          level: summary.level,
        })
      : t("boxRollupItems", { done: summary.doneItems, total: summary.items, level: summary.level });
  const legend = t("boxLegend", {
    done: number(summary.done),
    inProgress: number(summary.inProgress),
    notStarted: number(summary.notStarted),
  });
  return (
    <div className="rollup">
      <div className="rollup-head">
        <strong>{summary.percent}%</strong>
        <span>{headline}</span>
      </div>
      <div className="rollup-bar" role="img" aria-label={`${summary.percent}% · ${legend}`}>
        <span className="rollup-done" style={{ width: share(summary.done) }} />
        <span className="rollup-active" style={{ width: share(summary.inProgress) }} />
        <span className="rollup-new" style={{ width: share(summary.notStarted) }} />
      </div>
      <small className="rollup-legend">
        {legend}
        {summary.unsized > 0 && ` · ${t("boxUnsized", { count: summary.unsized })}`}
        {capped && ` · ${t("boxCapped", { count: ROLLUP_LIMIT })}`}
      </small>
    </div>
  );
}
