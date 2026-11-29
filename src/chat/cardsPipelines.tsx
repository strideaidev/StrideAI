import * as React from "react";
import { MessageKey, t } from "../i18n";
import { Card, countBy, duration, ExternalLink, FilterChips, Person, Pill, relativeTime, rows, Tone, useLimited } from "./cards";
import { IconBranch, IconCheck, IconClose, IconPipeline } from "./icons";

export interface RunRow {
  id: number;
  number?: string;
  pipeline?: string;
  status?: string;
  result?: string;
  branch?: string;
  reason?: string;
  requestedFor?: string;
  queued?: string;
  finished?: string;
  url?: string;
}

export interface RunDetail extends RunRow {
  timeline?: { type?: string; name?: string; state?: string; result?: string }[];
  failedTasks?: { task?: string; errors?: string[]; logTail?: string }[];
  otherErrors?: string[];
}

const RUN_RESULTS: Record<string, [Tone, MessageKey]> = {
  succeeded: ["done", "runSucceeded"],
  failed: ["failed", "runFailed"],
  partiallySucceeded: ["resolved", "runPartiallySucceeded"],
  canceled: ["removed", "runCanceled"],
};

function runView(run: { status?: string; result?: string }): { tone: Tone; label: string } {
  if (run.status === "inProgress" || run.status === "cancelling") return { tone: "progress", label: t("runInProgress") };
  if (run.status === "notStarted" || run.status === "postponed") return { tone: "proposed", label: t("runNotStarted") };
  const entry = RUN_RESULTS[run.result || ""];
  return entry ? { tone: entry[0], label: t(entry[1]) } : { tone: "neutral", label: run.result || run.status || "" };
}

function stageTone(record: { state?: string; result?: string }): Tone {
  if (record.result === "succeeded") return "done";
  if (record.result === "succeededWithIssues") return "resolved";
  if (record.result === "failed") return "failed";
  if (record.result === "canceled" || record.result === "skipped" || record.result === "abandoned") return "removed";
  if (record.state === "inProgress") return "progress";
  return "proposed";
}

function RunIcon({ tone }: { tone: Tone }): React.JSX.Element {
  return (
    <span className={`row-icon round tone-${tone}`}>
      {tone === "done" ? (
        <IconCheck size={12} />
      ) : tone === "failed" ? (
        <IconClose size={12} />
      ) : tone === "progress" ? (
        <span className="spinner tiny" />
      ) : (
        <i />
      )}
    </span>
  );
}

export function PipelineRunsCard({ runs, collapsed }: { runs: RunRow[]; collapsed: boolean }): React.JSX.Element | null {
  const [filter, setFilter] = React.useState<string>();
  const { visible, more } = useLimited(filter ? runs.filter((run) => runView(run).label === filter) : runs);
  if (!runs.length) return null;
  return (
    <Card
      icon={<IconPipeline size={16} />}
      title={t("cardPipelineRuns")}
      meta={t("cardItems", { count: runs.length })}
      collapsed={collapsed}
    >
      <FilterChips
        counts={countBy(runs, (run) => runView(run).label)}
        active={filter}
        onChange={setFilter}
        view={(label) => ({ label, tone: runView(runs.find((run) => runView(run).label === label) || {}).tone })}
      />
      <div className="data-list">
        {visible.map((run) => {
          const view = runView(run);
          return (
            <div className="data-row run-row" key={run.id}>
              <RunIcon tone={view.tone} />
              <div className="row-main">
                <div className="row-line">
                  <ExternalLink className="row-title" href={run.url}>
                    {run.pipeline}
                  </ExternalLink>
                  <ExternalLink className="row-id" href={run.url}>
                    {run.number}
                  </ExternalLink>
                </div>
                <div className="row-meta">
                  {run.branch && (
                    <span className="branch">
                      <IconBranch size={12} />
                      {run.branch}
                    </span>
                  )}
                  {run.requestedFor && <span>{run.requestedFor}</span>}
                  {run.queued && <span>{relativeTime(run.queued)}</span>}
                  {run.finished && <span>{duration(run.queued, run.finished)}</span>}
                </div>
              </div>
              <Pill text={view.label} tone={view.tone} />
            </div>
          );
        })}
      </div>
      {more}
    </Card>
  );
}

export function PipelineRunDetailCard({ run, collapsed }: { run: RunDetail; collapsed: boolean }): React.JSX.Element {
  const view = runView(run);
  const timeline = rows<NonNullable<RunDetail["timeline"]>[number]>(run.timeline);
  const stages = timeline.filter((record) => record.type === "Stage");
  const steps = stages.length ? stages : timeline.filter((record) => record.type === "Job" || record.type === "Phase");
  const failedTasks = rows<NonNullable<RunDetail["failedTasks"]>[number]>(run.failedTasks);
  const otherErrors = rows<string>(run.otherErrors);
  return (
    <Card
      icon={<IconPipeline size={16} />}
      title={`${run.pipeline || ""} ${run.number || ""}`.trim()}
      meta={<Pill text={view.label} tone={view.tone} />}
      url={run.url}
      collapsed={collapsed}
    >
      <div className="detail">
        <div className="detail-meta">
          {run.branch && (
            <span className="branch">
              <IconBranch size={13} />
              <code>{run.branch}</code>
            </span>
          )}
          <Person name={run.requestedFor} />
          {run.queued && <span className="meta-item muted">{relativeTime(run.queued)}</span>}
          {run.finished && <span className="meta-item muted">{duration(run.queued, run.finished)}</span>}
        </div>
        {steps.length > 0 && (
          <div className="stage-flow">
            {steps.map((step, index) => (
              <React.Fragment key={index}>
                {index > 0 && (
                  <span className="stage-arrow" aria-hidden="true">
                    ›
                  </span>
                )}
                <span className={`stage tone-${stageTone(step)}`}>
                  <i aria-hidden="true" />
                  {step.name}
                </span>
              </React.Fragment>
            ))}
          </div>
        )}
      </div>
      {(failedTasks.length > 0 || otherErrors.length > 0) && (
        <div className="detail-section">
          <div className="section-label">{t("cardFailedTasks")}</div>
          <div className="mini-list">
            {failedTasks.map((task, index) => (
              <div className="failure" key={index}>
                <div className="failure-head">
                  <span className="row-icon tone-failed">
                    <IconClose size={12} />
                  </span>
                  <strong>{task.task}</strong>
                </div>
                {rows<string>(task.errors)
                  .slice(0, 4)
                  .map((error, errorIndex) => (
                    <div className="failure-text" key={errorIndex}>
                      {error}
                    </div>
                  ))}
                {task.logTail && (
                  <details className="failure-log">
                    <summary>{t("cardShowLog")}</summary>
                    <pre>{task.logTail}</pre>
                  </details>
                )}
              </div>
            ))}
            {otherErrors.slice(0, 5).map((error, index) => (
              <div className="failure-text" key={`e${index}`}>
                {error}
              </div>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}
