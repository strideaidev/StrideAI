import * as React from "react";
import {
  AdoProject,
  getLatestPullRequestIteration,
  getPullRequest,
  getPullRequestChanges,
  getPullRequestPolicies,
  getPullRequestThreads,
  getPullRequestWorkItemIds,
} from "../../platform/ado";
import { AppEnvContext } from "../../platform/appEnv";
import { CardActionsContext } from "../../chat/cards";
import { MessageKey, t } from "../../i18n";
import { assessPullRequest, Risk, RiskReason } from "./prRisk";

const REASONS: Record<RiskReason, MessageKey> = {
  manyFiles: "riskManyFiles",
  someFiles: "riskSomeFiles",
  security: "riskSecurity",
  payments: "riskPayments",
  database: "riskDatabase",
  infrastructure: "riskInfrastructure",
  dependencies: "riskDependencies",
  noTests: "riskNoTests",
  deletes: "riskDeletes",
  noWorkItem: "riskNoWorkItem",
  noDescription: "riskNoDescription",
  checksFailing: "riskChecksFailing",
  rejected: "riskRejected",
  conflicts: "riskConflicts",
  openComments: "riskOpenComments",
};
const LEVELS: Record<Risk["level"], MessageKey> = { low: "riskLow", medium: "riskMedium", high: "riskHigh" };

/** The risk level of the open pull request, worked out from its facts without a model, with one-click review. */
export function PullRequestOverview({ project, id }: { project: AdoProject; id: number }): React.JSX.Element | null {
  const cardActions = React.useContext(CardActionsContext);
  const actions = React.useContext(AppEnvContext)?.canAsk ? cardActions : undefined;
  const [risk, setRisk] = React.useState<Risk>();
  const [failed, setFailed] = React.useState(false);
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => {
    let active = true;
    void (async () => {
      const pr = await getPullRequest(project, id);
      const iteration = await getLatestPullRequestIteration(project, pr);
      const [files, workItems, checks, threads] = await Promise.all([
        getPullRequestChanges(project, pr, iteration.id),
        getPullRequestWorkItemIds(project, pr).catch(() => []),
        getPullRequestPolicies(project, pr).catch(() => []),
        getPullRequestThreads(project, pr).catch(() => []),
      ]);
      const activeComments = threads.filter(
        (thread) =>
          !thread.isDeleted &&
          String(thread.status) === "active" &&
          (thread.comments || []).some((comment) => comment.commentType !== "system" && !comment.isDeleted),
      ).length;
      return assessPullRequest({
        files,
        linkedWorkItems: workItems.length,
        description: pr.description || "",
        mergeStatus: pr.mergeStatus,
        votes: (pr.reviewers || []).map((reviewer) => reviewer.vote),
        checks,
        activeComments,
      });
    })()
      .then((result) => {
        if (active) setRisk(result);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [project, id]);

  if (failed) return null;
  if (!risk)
    return (
      <div className="pr-risk loading">
        <span className="spinner" /> {t("riskChecking")}
      </div>
    );
  const reasons = risk.reasons.map((reason) => t(REASONS[reason]));
  const summary = t("riskSummary", {
    files: risk.summary.files,
    added: risk.summary.added,
    edited: risk.summary.edited,
    deleted: risk.summary.deleted,
    tests: risk.summary.tests,
  });
  return (
    <div className={`pr-risk risk-${risk.level}`}>
      <div className="pr-risk-row">
        <span className={`risk-badge risk-${risk.level}`}>{t(LEVELS[risk.level])}</span>
        <span className="grow pr-risk-summary">
          {summary}
          {risk.summary.areas.length ? ` · ${risk.summary.areas.join(", ")}` : ""}
        </span>
      </div>
      <div className="pr-risk-row pr-risk-actions">
        {actions?.run && (
          <button type="button" className="btn btn-small btn-primary" onClick={() => actions.run?.("describe_pull_request", { id })}>
            {t("prDescribeButton")}
          </button>
        )}
        {actions && (
          <button type="button" className="btn btn-small" onClick={() => actions.ask(t("suggestThisReviewPrompt"))}>
            {t("riskReview")}
          </button>
        )}
        {actions && (
          <button type="button" className="btn btn-small" onClick={() => actions.ask(t("prSecThisPrompt", { id }))}>
            {t("prSecButton")}
          </button>
        )}
        {actions && reasons.length > 0 && (
          <button
            type="button"
            className="btn btn-small"
            onClick={() => actions.ask(t("riskExplainPrompt", { level: t(LEVELS[risk.level]), reasons: reasons.join("; ") }))}
          >
            {t("riskExplain")}
          </button>
        )}
        {reasons.length > 0 && (
          <button type="button" className="link-button" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? t("riskHideReasons") : t("riskShowReasons", { count: reasons.length })}
          </button>
        )}
      </div>
      {open && (
        <ul className="pr-risk-reasons">
          {reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
