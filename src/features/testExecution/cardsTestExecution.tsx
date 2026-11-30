// The test execution of a work item, drawn in the chat, on pinned boards, and (without the run list) in the Details box.
import * as React from "react";
import { Card, CardModule, ExternalLink, LinksContext, Pill, rows, SegmentBar, shortDate, Stat } from "../../chat/cards";
import { outcomeView, TestPointList } from "../../chat/cardsTests";
import { IconBeaker } from "../../chat/icons";
import { t } from "../../i18n";
import type { ChildExecution, ItemRef, TestExecutionReport } from "./loadTestExecution";
import { MAX_ITEMS } from "./loadTestExecution";
import { OUTCOMES, OutcomeTotals, PACE_DAYS } from "./testExecution";
import { GET_TEST_EXECUTION } from "./toolsTestExecution";

export const testExecutionCards: CardModule = {
  tools: [GET_TEST_EXECUTION],
  render: (name, data, collapsed) =>
    name === GET_TEST_EXECUTION && data.root && data.totals ? (
      <TestExecutionCard report={data as unknown as TestExecutionReport} collapsed={collapsed} />
    ) : null,
};

const segments = (totals: OutcomeTotals) => OUTCOMES.map((outcome) => ({ ...outcomeView(outcome), value: totals[outcome] || 0 }));

function TestExecutionCard({ report, collapsed }: { report: TestExecutionReport; collapsed: boolean }): React.JSX.Element {
  return (
    <Card
      icon={<IconBeaker size={16} />}
      title={`${t("testExecTitle")} · #${report.root.id}`}
      meta={report.root.title}
      url={report.root.url}
      collapsed={collapsed}
    >
      <TestExecutionView report={report} />
    </Card>
  );
}

/** The numbers, the outcome bar, the forecast and the children; `compact` leaves out the recent runs. */
export function TestExecutionView({ report, compact = false }: { report: TestExecutionReport; compact?: boolean }): React.JSX.Element {
  const links = React.useContext(LinksContext);
  const forecast = report.forecast;
  const recent = rows<TestExecutionReport["recent"][number]>(report.recent);
  if (!report.testCases) return <p className="data-note">{t("testExecNone")}</p>;
  return (
    <div className="test-exec">
      {report.pointsError === "denied" && <div className="data-note warn">{t("testExecDenied")}</div>}
      {report.pointsError && report.pointsError !== "denied" && (
        <div className="data-note warn">{t("testExecFailed", { error: report.pointsError })}</div>
      )}
      {!report.pointsError && (
        <>
          <div className="stat-grid">
            <Stat
              label={t("testExecRemaining")}
              value={String(report.remaining)}
              sub={t("testExecOfRuns", { total: report.total, cases: report.testCases })}
            />
            <Stat label={t("testExecPassRate")} value={report.passRate === undefined ? "–" : `${report.passRate}%`} />
            {forecast?.requiredPerDay !== undefined && (
              <Stat
                label={t("testExecRequired")}
                value={String(forecast.requiredPerDay)}
                sub={t("testExecDaysTo", { days: forecast.workingDaysLeft ?? 0, date: shortDate(forecast.targetDate) })}
              />
            )}
            {forecast && (
              <Stat label={t("testExecPace")} value={String(forecast.pacePerDay)} sub={t("testExecPaceSub", { days: PACE_DAYS })} />
            )}
          </div>
          <div className="card-pad">
            <SegmentBar segments={segments(report.totals)} />
          </div>
          {forecast && <ForecastLine report={report} />}
        </>
      )}
      {report.children.length > 0 && (
        <div className="data-list">
          {report.children.map((child) => (
            <ChildRow key={child.id} child={child} url={links?.workItemUrl(child.id)} showOutcomes={!report.pointsError} />
          ))}
        </div>
      )}
      {report.untested.length > 0 && (
        <div className="data-note">
          {t("testExecUntested", { items: report.untested.map((item: ItemRef) => `#${item.id} ${item.title}`).join(", ") })}
        </div>
      )}
      {!compact && recent.length > 0 && (
        <>
          <div className="test-exec-head">{t("testExecRecent")}</div>
          <TestPointList
            points={recent.map((entry) => ({
              testCaseId: entry.testCaseId,
              title: entry.title,
              suite: [entry.plan, entry.suite].filter(Boolean).join(" › "),
              configuration: entry.configuration,
              tester: entry.runBy,
              outcome: entry.outcome,
              lastRun: entry.ranOn,
            }))}
          />
        </>
      )}
      {report.capped && <div className="data-note">{t("testExecCapped", { count: MAX_ITEMS })}</div>}
    </div>
  );
}

function ForecastLine({ report }: { report: TestExecutionReport }): React.JSX.Element {
  const forecast = report.forecast!;
  if (!report.remaining) return <div className="data-note">{t("testExecDone")}</div>;
  if (!forecast.projectedFinish) return <div className="data-note warn">{t("testExecNoPace", { days: PACE_DAYS })}</div>;
  const late = !!forecast.targetDate && forecast.projectedFinish > forecast.targetDate;
  return (
    <div className={`data-note ${late ? "warn" : ""}`}>
      {forecast.targetDate && <Pill text={t(late ? "testExecAtRisk" : "testExecOnTrack")} tone={late ? "failed" : "done"} />}{" "}
      {t("testExecForecast", { date: shortDate(forecast.projectedFinish), days: forecast.workingDaysNeeded ?? 0 })}
      {late && forecast.shortfall ? ` ${t("testExecShortfall", { count: forecast.shortfall })}` : ""}
    </div>
  );
}

function ChildRow({ child, url, showOutcomes }: { child: ChildExecution; url?: string; showOutcomes: boolean }): React.JSX.Element {
  return (
    <div className="data-row test-exec-child">
      <div className="row-main">
        <div className="row-line">
          <ExternalLink className="row-id" href={url}>
            {child.id}
          </ExternalLink>
          <ExternalLink className="row-title" href={url}>
            {child.title}
          </ExternalLink>
        </div>
        <div className="row-meta">
          <span>{child.type}</span>
          <span>{t("testExecChildLine", { cases: child.testCases, remaining: child.remaining })}</span>
          {child.passRate !== undefined && <span>{`${child.passRate}%`}</span>}
        </div>
        {showOutcomes && <SegmentBar segments={segments(child.totals)} />}
      </div>
    </div>
  );
}
