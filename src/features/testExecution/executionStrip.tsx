// The small pieces of the test execution view that the Details box needs too: the outcome bar and the Tests strip. No
// charts here, so the box's own page stays small.
import * as React from "react";
import { t } from "../../i18n";
import { Counts, executed, OutcomeGroup } from "./execution";
import type { ExecutionReport } from "./report";

export const OUTCOME_LABEL: Record<OutcomeGroup, Parameters<typeof t>[0]> = {
  passed: "texPassed",
  failed: "texFailed",
  blocked: "texBlocked",
  inProgress: "texInProgress",
  notRun: "texNotRun",
  notApplicable: "texNotApplicable",
};

const BAR_ORDER: OutcomeGroup[] = ["passed", "failed", "blocked", "inProgress", "notApplicable", "notRun"];

export function OutcomeBar({ counts }: { counts: Counts }): React.JSX.Element {
  const share = (value: number) => (counts.total ? `${(value / counts.total) * 100}%` : "0%");
  const parts = BAR_ORDER.filter((group) => counts[group] > 0);
  const legend = parts.map((group) => `${t(OUTCOME_LABEL[group])} ${counts[group]}`).join(" · ");
  return (
    <>
      <div className="tex-bar" role="img" aria-label={legend}>
        {parts.map((group) => (
          <span key={group} className={`tex-${group}`} style={{ width: share(counts[group]) }} />
        ))}
      </div>
      <small className="tex-legend">
        {parts.map((group) => (
          <span key={group}>
            <i className={`tex-dot tex-${group}`} />
            {t(OUTCOME_LABEL[group])} {counts[group]}
          </span>
        ))}
      </small>
    </>
  );
}

/** The headline: how many points ran, how many fail, or why there's nothing to show. */
export function executionHeadline(report: Pick<ExecutionReport, "counts" | "testCases" | "access" | "untested" | "kind">): string {
  if (report.access.points === "denied") return t("texDeniedShort", { count: report.testCases });
  if (!report.testCases) return report.kind === "rollup" || report.untested.length > 1 ? t("texNoTestsBelow") : t("texNoTests");
  if (!report.counts.total) return t("texNotPlanned", { count: report.testCases });
  const parts = [t("texExecuted", { done: executed(report.counts), total: report.counts.total })];
  if (report.counts.failed) parts.push(t("texFailing", { count: report.counts.failed }));
  if (report.counts.blocked) parts.push(t("texBlockedCount", { count: report.counts.blocked }));
  return parts.join(" · ");
}

/** The Tests strip in the Details box: the outcome bar, one line, and the button that opens the full view. */
export function ExecutionStrip({
  report,
  onOpen,
  onRun,
}: {
  report: ExecutionReport;
  onOpen?: () => void;
  /** Opens the test runner; shown when there are points to run. */
  onRun?: () => void;
}): React.JSX.Element {
  const percent = report.counts.total ? Math.round((executed(report.counts) / report.counts.total) * 100) : 0;
  return (
    <div className="tex-strip">
      <div className="rollup-head">
        <strong>{t("texTests")}</strong>
        {report.counts.total > 0 && <strong>{percent}%</strong>}
        <span>{executionHeadline(report)}</span>
      </div>
      {report.counts.total > 0 && <OutcomeBar counts={report.counts} />}
      {report.untested.length > 0 && report.testCases > 0 && (
        <small className="tex-legend">{t("texUntestedCount", { count: report.untested.length })}</small>
      )}
      {((onOpen && (report.testCases > 0 || report.untested.length > 0)) || (onRun && report.counts.total > 0)) && (
        <div className="box-actions">
          {onRun && report.counts.total > 0 && (
            <button type="button" className="btn box-action" onClick={onRun}>
              {t("trunTitle")}
            </button>
          )}
          {onOpen && (report.testCases > 0 || report.untested.length > 0) && (
            <button type="button" className="btn" onClick={onOpen}>
              {t("texHistory")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
