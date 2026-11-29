import * as React from "react";
import { MessageKey, t } from "../i18n";
import { Avatar, Card, ExternalLink, Person, Pill, relativeTime, rows, Tone, useLimited, WorkItemList, WorkItemRow } from "./cards";
import { IconBranch, IconComment, IconPullRequest } from "./icons";

export interface PullRequestRow {
  id: number;
  title?: string;
  repository?: string;
  status?: string;
  isDraft?: boolean;
  author?: string;
  created?: string;
  source?: string;
  target?: string;
  reviewers?: { name?: string; vote?: string; required?: boolean }[];
  url?: string;
}

export interface PullRequestDetail extends PullRequestRow {
  mergeStatus?: string;
  checks?: { name?: string; status?: string }[];
  linkedWorkItems?: WorkItemRow[];
  commentThreads?: { status?: string }[];
}

const VOTE_VIEW: Record<string, [Tone, MessageKey]> = {
  approved: ["done", "votedApproved"],
  "approved with suggestions": ["done", "votedSuggestions"],
  "waiting for author": ["resolved", "votedWaiting"],
  rejected: ["failed", "votedRejected"],
  "no vote": ["proposed", "votedNone"],
};

function voteView(vote?: string): { tone: Tone; label: string } {
  const [tone, key] = VOTE_VIEW[vote || ""] || ["proposed", "votedNone"];
  return { tone, label: t(key) };
}

function prStatus(pr: PullRequestRow): { tone: Tone; label: string } {
  if (pr.isDraft && pr.status === "active") return { tone: "proposed", label: t("cardDraft") };
  const map: Record<string, [Tone, MessageKey]> = {
    active: ["progress", "prActive"],
    completed: ["done", "prCompleted"],
    abandoned: ["removed", "prAbandoned"],
  };
  const entry = map[pr.status || ""];
  return entry ? { tone: entry[0], label: t(entry[1]) } : { tone: "neutral", label: pr.status || "" };
}

const CHECK_VIEW: Record<string, [Tone, MessageKey]> = {
  approved: ["done", "outcomePassed"],
  rejected: ["failed", "outcomeFailed"],
  broken: ["failed", "outcomeFailed"],
  running: ["progress", "runInProgress"],
  queued: ["proposed", "runNotStarted"],
  notApplicable: ["removed", "outcomeNotApplicable"],
};

function ReviewerStack({ reviewers }: { reviewers: PullRequestRow["reviewers"] }): React.JSX.Element | null {
  const list = rows<NonNullable<PullRequestRow["reviewers"]>[number]>(reviewers);
  if (!list.length) return null;
  return (
    <span className="reviewer-stack">
      {list.slice(0, 5).map((reviewer, index) => {
        const vote = voteView(reviewer.vote);
        return (
          <span key={index} className={`reviewer tone-${vote.tone}`}>
            <Avatar name={reviewer.name || "?"} title={`${reviewer.name}: ${vote.label}`} />
          </span>
        );
      })}
    </span>
  );
}

function PullRequestLine({ pr }: { pr: PullRequestRow }): React.JSX.Element {
  const status = prStatus(pr);
  return (
    <div className="data-row pr-row">
      <span className={`row-icon tone-${status.tone}`}>
        <IconPullRequest size={15} />
      </span>
      <div className="row-main">
        <div className="row-line">
          <ExternalLink className="row-id" href={pr.url}>
            !{pr.id}
          </ExternalLink>
          <ExternalLink className="row-title" href={pr.url}>
            {pr.title}
          </ExternalLink>
        </div>
        <div className="row-meta">
          {pr.repository && <span>{pr.repository}</span>}
          {pr.source && (
            <span className="branch">
              <IconBranch size={12} />
              {pr.source} → {pr.target}
            </span>
          )}
          {pr.author && <span>{pr.author}</span>}
          {pr.created && <span>{relativeTime(pr.created)}</span>}
        </div>
      </div>
      <ReviewerStack reviewers={pr.reviewers} />
      <Pill text={status.label} tone={status.tone} />
    </div>
  );
}

export function PullRequestsCard({ items, collapsed }: { items: PullRequestRow[]; collapsed: boolean }): React.JSX.Element | null {
  const { visible, more } = useLimited(items);
  if (!items.length) return null;
  return (
    <Card
      icon={<IconPullRequest size={16} />}
      title={t("cardPullRequests")}
      meta={t("cardItems", { count: items.length })}
      collapsed={collapsed}
    >
      <div className="data-list">
        {visible.map((pr) => (
          <PullRequestLine key={pr.id} pr={pr} />
        ))}
      </div>
      {more}
    </Card>
  );
}

export function PullRequestDetailCard({ pr, collapsed }: { pr: PullRequestDetail; collapsed: boolean }): React.JSX.Element {
  const status = prStatus(pr);
  const reviewers = rows<NonNullable<PullRequestRow["reviewers"]>[number]>(pr.reviewers);
  const checks = rows<NonNullable<PullRequestDetail["checks"]>[number]>(pr.checks);
  const linked = rows<WorkItemRow>(pr.linkedWorkItems);
  const threads = rows<{ status?: string }>(pr.commentThreads);
  const open = threads.filter((thread) => thread.status === "active" || thread.status === "pending").length;
  return (
    <Card icon={<IconPullRequest size={16} />} title={`!${pr.id}`} meta={pr.repository} url={pr.url} collapsed={collapsed}>
      <div className="detail">
        <ExternalLink className="detail-title" href={pr.url}>
          {pr.title}
        </ExternalLink>
        <div className="detail-meta">
          <Pill text={status.label} tone={status.tone} />
          {pr.mergeStatus === "conflicts" && <Pill text={t("cardConflicts")} tone="failed" />}
          {pr.source && (
            <span className="branch">
              <IconBranch size={13} />
              <code>{pr.source}</code>→<code>{pr.target}</code>
            </span>
          )}
          <Person name={pr.author} />
          {pr.created && <span className="meta-item muted">{relativeTime(pr.created)}</span>}
        </div>
      </div>
      {reviewers.length > 0 && (
        <div className="detail-section">
          <div className="section-label">{t("cardReviewers")}</div>
          <div className="mini-list">
            {reviewers.map((reviewer, index) => {
              const vote = voteView(reviewer.vote);
              return (
                <div className="mini-row" key={index}>
                  <Person name={reviewer.name || "?"} />
                  {reviewer.required && <span className="tag">{t("cardRequired")}</span>}
                  <span className="grow" />
                  <Pill text={vote.label} tone={vote.tone} />
                </div>
              );
            })}
          </div>
        </div>
      )}
      {checks.length > 0 && (
        <div className="detail-section">
          <div className="section-label">{t("cardChecks")}</div>
          <div className="mini-list">
            {checks.map((check, index) => {
              const [tone, key] = CHECK_VIEW[check.status || ""] || ["neutral", "votedNone"];
              return (
                <div className="mini-row" key={index}>
                  <span className="grow">{check.name}</span>
                  <Pill text={CHECK_VIEW[check.status || ""] ? t(key) : check.status} tone={tone} />
                </div>
              );
            })}
          </div>
        </div>
      )}
      {linked.length > 0 && (
        <div className="detail-section">
          <div className="section-label">{t("cardLinkedItems")}</div>
          <WorkItemList items={linked} />
        </div>
      )}
      {threads.length > 0 && (
        <div className="data-note">
          <IconComment size={14} />
          {t("cardThreads", { active: open, resolved: threads.length - open })}
        </div>
      )}
    </Card>
  );
}
