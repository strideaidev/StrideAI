// The full test execution view, shared by the chat card, the side panel and the dashboard widget: the outcome bar, the
// tracker (remaining, needed and actual per day, burndown, signals, forecast), and either the stories of a Feature or Epic
// or the test cases of a story with each point's recent results.
import * as React from "react";
import { CardModule, Dict, LinksContext } from "../../chat/cards";
import { LineChart, Tile, VisualCard } from "../../chat/charts";
import { getLanguage, t } from "../../i18n";
import { executed, Forecast, OutcomeGroup } from "./execution";
import { executionHeadline, OUTCOME_LABEL, OutcomeBar } from "./executionStrip";
import type { CaseView, ExecutionReport, TrackerView } from "./report";

export const testExecutionCards: CardModule = {
  tools: ["get_test_execution"],
  render: (_name, data) => (isReport(data) ? <ExecutionCard report={data} /> : null),
};

export function isReport(data: Dict): data is Dict & ExecutionReport {
  return !!data && typeof data === "object" && !!data.counts && Array.isArray(data.cases) && Array.isArray(data.rows);
}

const number = (value: number | undefined) =>
  value === undefined ? "–" : new Intl.NumberFormat(getLanguage(), { maximumFractionDigits: 1 }).format(value);
const day = (iso: string | undefined, year = false) =>
  iso
    ? new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString(getLanguage(), {
        day: "numeric",
        month: "short",
        ...(year ? { year: "numeric" } : {}),
      })
    : "–";

/** Links into Test Plans and test runs, built from the work item address the card already has. */
function useTestLinks() {
  const links = React.useContext(LinksContext);
  const base = links ? links.workItemUrl(1).replace(/_workitems\/edit\/1\/?$/, "") : "";
  return {
    item: (id: number) => links?.workItemUrl(id),
    run: (id: number) => (base ? `${base}_testManagement/runs?_a=runCharts&runId=${id}` : undefined),
    result: (runId: number, resultId: number) =>
      base ? `${base}_testManagement/runs?_a=resultSummary&runId=${runId}&resultId=${resultId}` : undefined,
    suite: (planId: number, suiteId?: number) =>
      base ? `${base}_testPlans/execute?planId=${planId}${suiteId ? `&suiteId=${suiteId}` : ""}` : undefined,
  };
}

function Link({ href, children }: { href?: string; children: React.ReactNode }): React.JSX.Element {
  return href ? (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  ) : (
    <>{children}</>
  );
}

function Outcome({ outcome }: { outcome: OutcomeGroup }): React.JSX.Element {
  return (
    <span className={`tex-outcome tex-text-${outcome}`}>
      <i className={`tex-dot tex-${outcome}`} />
      {t(OUTCOME_LABEL[outcome])}
    </span>
  );
}

function statusText(plan: Forecast): { text: string; tone?: "good" | "bad" } {
  switch (plan.status) {
    case "done":
      return { text: t("texDone"), tone: "good" };
    case "onTrack":
      return { text: t("texOnTrack"), tone: "good" };
    case "atRisk":
      return { text: t("texAtRisk"), tone: "bad" };
    case "noTarget":
      return { text: t("texNoTarget") };
    default:
      return { text: t("texNoPace") };
  }
}

/** Remaining, pace, burndown, signals and forecast. `size` small shows only the four numbers. */
export function TrackerSection({
  tracker,
  size = "large",
}: {
  tracker: TrackerView;
  size?: "small" | "medium" | "large";
}): React.JSX.Element {
  const plan = tracker.forecast;
  const labels = [...tracker.days.map((value) => value.date), ...(tracker.future || [])];
  const projected = new Map(tracker.projection.map((value) => [value.date, value.remaining]));
  const history = tracker.days.length;
  const last = tracker.days[history - 1];
  const ideal = tracker.ideal;
  const targetIndex = tracker.target ? labels.findIndex((date) => date >= tracker.target!) : -1;
  const status = statusText(plan);
  const series = [
    {
      name: t("texSeriesRemaining"),
      values: labels.map((_, index) => (index < history ? tracker.days[index].remaining : null)),
      color: "#3b82c4",
      area: true,
    },
    { name: t("texSeriesScope"), values: labels.map((_, index) => (index < history ? tracker.days[index].scope : null)), color: "#7b61c9" },
    {
      name: t("texSeriesIdeal"),
      values: labels.map((_, index) => (index < ideal.length ? ideal[index] : null)),
      color: "#6b7280",
      dashed: true,
    },
    ...(tracker.projection.length
      ? [
          {
            name: t("texSeriesProjected"),
            values: labels.map((_, index) =>
              index === history - 1 ? last.remaining : index >= history ? (projected.get(labels[index]) ?? null) : null,
            ),
            color: "#3b82c4",
            dashed: true,
          },
        ]
      : []),
  ];
  return (
    <div className="tex-tracker">
      <div className="tiles compact">
        <Tile label={t("texRemaining")} value={number(plan.remaining)} detail={t("texRemainingDetail")} />
        <Tile
          label={t("texNeeded")}
          value={number(plan.neededPerDay)}
          detail={tracker.target ? t("texNeededDetail", { days: plan.daysLeft }) : t("texNoTarget")}
        />
        <Tile
          label={t("texActual")}
          value={number(plan.actualPerDay)}
          detail={tracker.paceDays ? t("texActualDetail", { days: tracker.paceDays }) : t("texNoPace")}
        />
        <Tile
          label={t("texShortfall")}
          value={plan.shortfall === undefined ? "–" : number(Math.max(0, plan.shortfall))}
          detail={t("texShortfallDetail")}
          tone={plan.shortfall !== undefined && plan.shortfall > 0 ? "bad" : plan.shortfall !== undefined ? "good" : undefined}
        />
      </div>
      {size !== "small" && history > 1 && (
        <LineChart
          labels={labels.map((date) => day(date))}
          series={series}
          format={(value) => number(value)}
          height={size === "medium" ? 170 : 220}
          markers={[
            { index: history - 1, label: t("timelineToday") },
            ...(targetIndex >= 0
              ? [{ index: targetIndex, label: t("texTarget"), tone: plan.status === "atRisk" ? ("bad" as const) : undefined }]
              : []),
          ]}
        />
      )}
      {size === "large" && (
        <div className="tex-panels">
          <section>
            <h3>{t("texSignals")}</h3>
            <div className="tiles compact">
              <Tile
                label={t("texFailedNow")}
                value={number(tracker.signals.failedNow)}
                tone={tracker.signals.failedNow ? "bad" : undefined}
              />
              <Tile
                label={t("texBlockedNow")}
                value={number(tracker.signals.blockedNow)}
                tone={tracker.signals.blockedNow ? "warning" : undefined}
              />
              <Tile label={t("texRecovered")} value={number(tracker.signals.recovered)} />
            </div>
          </section>
          <section>
            <h3>
              {t("texForecast")} <span className={`tex-status ${status.tone || ""}`}>{status.text}</span>
            </h3>
            <dl className="tex-forecast">
              <dt>{t("texProjected")}</dt>
              <dd>{plan.status === "done" ? "✓" : day(plan.projected, true)}</dd>
              <dt>{t("texTarget")}</dt>
              <dd>{day(tracker.target, true)}</dd>
              <dt>{t("texDaysLeft")}</dt>
              <dd>{tracker.target ? number(plan.daysLeft) : "–"}</dd>
              <dt>{t("texDaysNeeded")}</dt>
              <dd>{number(plan.daysNeeded)}</dd>
            </dl>
          </section>
        </div>
      )}
    </div>
  );
}

function CaseList({ cases }: { cases: CaseView[] }): React.JSX.Element {
  const links = useTestLinks();
  return (
    <ul className="tex-cases">
      {cases.map((testCase) => (
        <li key={testCase.id}>
          <div className="tex-case-head">
            <Link href={links.item(testCase.id)}>
              #{testCase.id} {testCase.title}
            </Link>
            {testCase.state && <small>{testCase.state}</small>}
          </div>
          {!testCase.points.length && <small className="tex-muted">{t("texNotInPlan")}</small>}
          {testCase.points.map((point) => (
            <div key={point.id} className="tex-point">
              <Outcome outcome={point.outcome} />
              <small className="tex-muted">
                <Link href={links.suite(point.planId, point.suiteId)}>{[point.plan, point.suite].filter(Boolean).join(" › ")}</Link>
                {point.configuration ? ` · ${point.configuration}` : ""}
                {point.tester ? ` · ${point.tester}` : ""}
              </small>
              {point.results.length > 0 && (
                <ol className="tex-results">
                  {point.results.map((result) => (
                    <li key={`${result.runId}-${result.resultId || 0}`}>
                      <i className={`tex-dot tex-${result.outcome}`} title={t(OUTCOME_LABEL[result.outcome])} />
                      <Link href={result.resultId ? links.result(result.runId, result.resultId) : links.run(result.runId)}>
                        {day(result.date)}
                      </Link>
                      <span>{t(OUTCOME_LABEL[result.outcome])}</span>
                      {result.runBy && <span className="tex-muted">{result.runBy}</span>}
                      {(result.bugs || []).map((bug) => (
                        <Link key={bug} href={links.item(bug)}>
                          {t("texBug", { id: bug })}
                        </Link>
                      ))}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          ))}
        </li>
      ))}
    </ul>
  );
}

function StoryTable({ report }: { report: ExecutionReport }): React.JSX.Element {
  const links = useTestLinks();
  return (
    <table className="tex-table">
      <thead>
        <tr>
          <th>{t("texColItem")}</th>
          <th>{t("texColTests")}</th>
          <th>{t("texPassed")}</th>
          <th>{t("texFailed")}</th>
          <th>{t("texBlocked")}</th>
          <th>{t("texNotRun")}</th>
          <th>{t("texColLastRun")}</th>
        </tr>
      </thead>
      <tbody>
        {report.rows.map((row) => (
          <tr key={row.id}>
            <td>
              <Link href={links.item(row.id)}>
                #{row.id} {row.title}
              </Link>
              {row.parentTitle && <small className="tex-muted"> · {row.parentTitle}</small>}
            </td>
            <td>{row.counts.total}</td>
            <td>{row.counts.passed}</td>
            <td className={row.counts.failed ? "tex-text-failed" : undefined}>{row.counts.failed}</td>
            <td className={row.counts.blocked ? "tex-text-blocked" : undefined}>{row.counts.blocked}</td>
            <td>{row.counts.notRun + row.counts.inProgress}</td>
            <td>{day(row.lastRun)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Notes on what couldn't be read or was cut off. */
function Notes({ report }: { report: ExecutionReport }): React.JSX.Element | null {
  const notes = [
    report.access.points === "denied" ? t("texDenied") : "",
    report.access.points === "failed" ? t("texPointsFailed") : "",
    report.access.results === "denied" || report.access.results === "failed" ? t("texResultsMissing") : "",
    report.capped ? t("texCapped") : "",
  ].filter(Boolean);
  return notes.length ? (
    <div className="tex-notes">
      {notes.map((note) => (
        <p key={note} className="box-note">
          {note}
        </p>
      ))}
    </div>
  ) : null;
}

/** Everything, without the card frame: for the side panel and the widget. */
export function ExecutionBody({
  report,
  size = "large",
}: {
  report: ExecutionReport;
  size?: "small" | "medium" | "large";
}): React.JSX.Element {
  const links = useTestLinks();
  return (
    <div className="tex-body">
      <div className="rollup-head">
        {report.counts.total > 0 && <strong>{Math.round((executed(report.counts) / report.counts.total) * 100)}%</strong>}
        <span>{executionHeadline(report)}</span>
      </div>
      {report.counts.total > 0 && <OutcomeBar counts={report.counts} />}
      <Notes report={report} />
      {report.tracker && <TrackerSection tracker={report.tracker} size={size} />}
      {size === "large" && report.rows.length > 0 && <StoryTable report={report} />}
      {size === "large" && report.cases.length > 0 && <CaseList cases={report.cases} />}
      {size === "large" && report.untested.length > 0 && (
        <section className="tex-untested">
          <h3>{t("texUntestedCount", { count: report.untested.length })}</h3>
          <ul>
            {report.untested.slice(0, 30).map((item) => (
              <li key={item.id}>
                <Link href={links.item(item.id)}>
                  #{item.id} {item.title}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

export function ExecutionCard({ report }: { report: ExecutionReport }): React.JSX.Element {
  const title = report.rootId ? `${t("texTitle")} · #${report.rootId} ${report.title}` : `${t("texTitle")} · ${report.title}`;
  return (
    <VisualCard
      title={title}
      how={t("texHow")}
      image={!!report.tracker}
      csv={() => [
        [t("texColItem"), t("texColTests"), t("texPassed"), t("texFailed"), t("texBlocked"), t("texNotRun")],
        ...(report.rows.length
          ? report.rows.map((row) => [
              `#${row.id} ${row.title}`,
              row.counts.total,
              row.counts.passed,
              row.counts.failed,
              row.counts.blocked,
              row.counts.notRun + row.counts.inProgress,
            ])
          : report.cases.flatMap((testCase) =>
              testCase.points.map((point) => [
                `#${testCase.id} ${testCase.title}`,
                [point.plan, point.suite, point.configuration].filter(Boolean).join(" › "),
                point.outcome === "passed" ? 1 : 0,
                point.outcome === "failed" ? 1 : 0,
                point.outcome === "blocked" ? 1 : 0,
                point.outcome === "notRun" || point.outcome === "inProgress" ? 1 : 0,
              ]),
            )),
      ]}
    >
      <ExecutionBody report={report} />
    </VisualCard>
  );
}
