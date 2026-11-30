import * as React from "react";
import { MessageKey, t } from "../i18n";
import {
  Card,
  Dict,
  ExternalLink,
  FilterChips,
  lastSegment,
  LinksContext,
  Person,
  Pill,
  rows,
  SegmentBar,
  shortDate,
  Tone,
  toneOf,
  useLimited,
} from "./cards";
import { IconBeaker, IconCalendar, IconClose } from "./icons";

const OUTCOMES: Record<string, [Tone, MessageKey]> = {
  passed: ["done", "outcomePassed"],
  failed: ["failed", "outcomeFailed"],
  blocked: ["blocked", "outcomeBlocked"],
  notrun: ["proposed", "outcomeNotRun"],
  notapplicable: ["removed", "outcomeNotApplicable"],
  inprogress: ["progress", "outcomeInProgress"],
};

const OUTCOME_ORDER = ["passed", "failed", "blocked", "notrun", "inprogress", "notapplicable"];

export function outcomeView(value?: string): { tone: Tone; label: string } {
  const entry = OUTCOMES[(value || "").toLowerCase()];
  return entry ? { tone: entry[0], label: t(entry[1]) } : { tone: toneOf(value), label: value || "" };
}

interface TestPointRow {
  testCaseId?: number;
  title?: string;
  suite?: string;
  configuration?: string;
  tester?: string;
  outcome?: string;
  lastRun?: string;
}

export function TestPointList({ points }: { points: TestPointRow[] }): React.JSX.Element {
  const links = React.useContext(LinksContext);
  const { visible, more } = useLimited(points);
  return (
    <>
      <div className="data-list">
        {visible.map((point, index) => {
          const view = outcomeView(point.outcome);
          const url = point.testCaseId ? links?.workItemUrl(point.testCaseId) : undefined;
          return (
            <div className="data-row test-row" key={`${point.testCaseId}-${point.configuration}-${index}`}>
              <Pill text={view.label} tone={view.tone} />
              <div className="row-main">
                <div className="row-line">
                  <ExternalLink className="row-id" href={url}>
                    {point.testCaseId}
                  </ExternalLink>
                  <ExternalLink className="row-title" href={url}>
                    {point.title}
                  </ExternalLink>
                </div>
                <div className="row-meta">
                  {point.configuration && <span>{point.configuration}</span>}
                  {point.suite && <span>{point.suite}</span>}
                  {point.lastRun && <span>{shortDate(point.lastRun)}</span>}
                </div>
              </div>
              <Person name={point.tester ?? ""} />
            </div>
          );
        })}
      </div>
      {more}
    </>
  );
}

export function TestPointsCard({ data, collapsed }: { data: Dict; collapsed: boolean }): React.JSX.Element | null {
  const [outcome, setOutcome] = React.useState<string>();
  const points = rows<TestPointRow>(data.points);
  if (!points.length) return null;
  const totals = Object.entries((data.totals as Record<string, number>) || {}).sort(
    (a, b) => OUTCOME_ORDER.indexOf(a[0].toLowerCase()) - OUTCOME_ORDER.indexOf(b[0].toLowerCase()),
  );
  const count = totals.reduce((sum, [, value]) => sum + value, 0);
  const passed = totals.find(([key]) => key.toLowerCase() === "passed")?.[1] || 0;
  const shown = outcome ? points.filter((point) => point.outcome === outcome) : points;
  return (
    <Card
      icon={<IconBeaker size={16} />}
      title={t("cardTestProgress")}
      meta={count ? t("cardPassRate", { rate: Math.round((passed / count) * 100) }) : undefined}
      url={typeof data.url === "string" ? data.url : undefined}
      collapsed={collapsed}
    >
      <div className="card-pad">
        <SegmentBar segments={totals.map(([key, value]) => ({ ...outcomeView(key), value }))} />
      </div>
      <FilterChips counts={totals} active={outcome} onChange={setOutcome} view={outcomeView} />
      <TestPointList key={outcome || "all"} points={shown} />
    </Card>
  );
}

interface TestRunResult {
  runId?: number;
  name?: string;
  total?: number;
  passed?: number;
  failed?: { test?: string; outcome?: string; error?: string; stack?: string }[];
  url?: string;
}

export function TestResultsCard({ data, collapsed }: { data: Dict; collapsed: boolean }): React.JSX.Element {
  const runs = rows<TestRunResult>(data.testRuns);
  const total = runs.reduce((sum, run) => sum + (run.total || 0), 0);
  const passed = runs.reduce((sum, run) => sum + (run.passed || 0), 0);
  return (
    <Card
      icon={<IconBeaker size={16} />}
      title={t("cardTestResults")}
      meta={runs.length ? t("cardPassedOf", { passed, total }) : undefined}
      collapsed={collapsed}
    >
      {!runs.length && <div className="data-note">{t("cardNoTests")}</div>}
      {runs.map((run) => {
        const failed = rows<NonNullable<TestRunResult["failed"]>[number]>(run.failed);
        return (
          <div className="detail-section" key={run.runId}>
            <div className="section-head">
              <ExternalLink className="section-title" href={run.url}>
                {run.name}
              </ExternalLink>
              <span className="muted">{t("cardPassedOf", { passed: run.passed || 0, total: run.total || 0 })}</span>
            </div>
            <SegmentBar
              segments={[
                { tone: "done", value: run.passed || 0, label: t("outcomePassed") },
                { tone: "failed", value: Math.max(0, (run.total || 0) - (run.passed || 0)), label: t("outcomeFailed") },
              ]}
            />
            {failed.length > 0 && (
              <div className="mini-list">
                {failed.map((test, index) => (
                  <div className="failure" key={index}>
                    <div className="failure-head">
                      <span className="row-icon tone-failed">
                        <IconClose size={12} />
                      </span>
                      <code>{test.test}</code>
                    </div>
                    {test.error && <div className="failure-text">{test.error}</div>}
                    {test.stack && <pre className="failure-stack">{test.stack}</pre>}
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </Card>
  );
}

export interface TestPlanRow {
  id: number;
  name?: string;
  state?: string;
  iteration?: string;
  owner?: string;
  start?: string;
  end?: string;
  url?: string;
}

export function TestPlansCard({ plans, collapsed }: { plans: TestPlanRow[]; collapsed: boolean }): React.JSX.Element | null {
  const { visible, more } = useLimited(plans);
  if (!plans.length) return null;
  return (
    <Card icon={<IconBeaker size={16} />} title={t("cardTestPlans")} meta={t("cardItems", { count: plans.length })} collapsed={collapsed}>
      <div className="data-list">
        {visible.map((plan) => (
          <div className="data-row plan-row" key={plan.id}>
            <div className="row-main">
              <div className="row-line">
                <ExternalLink className="row-id" href={plan.url}>
                  {plan.id}
                </ExternalLink>
                <ExternalLink className="row-title" href={plan.url}>
                  {plan.name}
                </ExternalLink>
              </div>
              <div className="row-meta">
                {plan.iteration && (
                  <span title={plan.iteration}>
                    <IconCalendar size={12} />
                    {lastSegment(plan.iteration)}
                  </span>
                )}
                {plan.start && (
                  <span>
                    {shortDate(plan.start)} – {shortDate(plan.end)}
                  </span>
                )}
                {plan.owner && <span>{plan.owner}</span>}
              </div>
            </div>
            <Pill text={plan.state} />
          </div>
        ))}
      </div>
      {more}
    </Card>
  );
}
