import * as React from "react";
import {
  Card,
  CardModule,
  Dict,
  ExternalLink,
  Person,
  Pill,
  relativeTime,
  rows,
  SegmentBar,
  shortDate,
  Stat,
  Tone,
  toneOf,
  useLimited,
  WorkItemList,
  WorkItemRow,
} from "./cards";
import { getLanguage, MessageKey, t } from "../i18n";
import { IconAlert, IconBoard, IconBranch, IconCalendar, IconPipeline, IconSpark } from "./icons";

export const plusCards: CardModule = {
  tools: [
    "check_backlog_quality",
    "get_work_item_history",
    "get_dependencies",
    "get_pipeline_health",
    "list_commits",
    "compare_branches",
    "find_similar_work_items",
    "get_release_changes",
  ],
  render: (name, data, collapsed) => <PlusCard name={name} data={data} collapsed={collapsed} />,
};

const ISSUE_LABELS: Record<string, MessageKey> = {
  noDescription: "issueNoDescription",
  noAcceptanceCriteria: "issueNoAcceptanceCriteria",
  notEstimated: "issueNotEstimated",
  tooBig: "issueTooBig",
  vagueTitle: "issueVagueTitle",
  stale: "issueStale",
  unassignedInSprint: "issueUnassigned",
  noParent: "issueNoParent",
};

const RISK_LABELS: Record<string, MessageKey> = {
  dependencyPlannedLater: "riskPlannedLater",
  dependencyNotPlanned: "riskNotPlanned",
  successorStartedFirst: "riskStartedFirst",
  dependencyOverdue: "riskOverdue",
  dependencyBlocked: "riskBlocked",
  dependencyUnassigned: "riskUnassigned",
};

function number(value: unknown, digits = 1): string {
  return typeof value === "number" ? new Intl.NumberFormat(getLanguage(), { maximumFractionDigits: digits }).format(value) : "–";
}

/** Minutes for a run time: whole minutes for a long run, one decimal for a short one, so twenty seconds isn't "0 min". */
const minutes = (value: unknown) => number(value, typeof value === "number" && value < 10 ? 1 : 0);

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function QualityCard({ data, collapsed }: { data: Dict; collapsed: boolean }): React.JSX.Element {
  const counts = Object.entries((data.issueCounts || {}) as Record<string, number>).sort((a, b) => b[1] - a[1]);
  const [issue, setIssue] = React.useState<string>();
  const items = rows<WorkItemRow & { issues: string[] }>(data.items);
  const shown = issue ? items.filter((item) => item.issues.includes(issue)) : items;
  const duplicates = rows<{ a: number; b: number; score: number; titleA?: string; titleB?: string }>(data.likelyDuplicates);
  const checked = Number(data.checked) || 0;
  const healthy = Number(data.healthy) || 0;
  return (
    <Card
      icon={<IconBoard size={16} />}
      title={t("cardBacklogQuality", { team: str(data.team) })}
      meta={str(data.sprint).split("\\").pop() || undefined}
      collapsed={collapsed}
    >
      <SegmentBar
        segments={[
          { tone: "done", value: healthy, label: t("cardReady") },
          { tone: "resolved", value: checked - healthy, label: t("cardNeedsWork") },
        ]}
      />
      <div className="stat-grid">
        <Stat label={t("cardChecked")} value={number(checked, 0)} />
        <Stat label={t("cardReady")} value={number(healthy, 0)} />
        <Stat label={t("cardNeedsWork")} value={number(checked - healthy, 0)} />
        <Stat label={t("cardDuplicates")} value={number(duplicates.length, 0)} />
      </div>
      {counts.length > 0 && (
        <div className="chips">
          {counts.map(([key, count]) => (
            <button
              type="button"
              key={key}
              className={`chip ${issue === key ? "on" : ""}`}
              aria-pressed={issue === key}
              onClick={() => setIssue(issue === key ? undefined : key)}
            >
              <i className="dot tone-resolved" aria-hidden="true" />
              {ISSUE_LABELS[key] ? t(ISSUE_LABELS[key]) : key}
              <b>{count}</b>
            </button>
          ))}
        </div>
      )}
      <WorkItemList
        key={issue || "all"}
        items={shown.map(({ issues, estimate: _estimate, ...item }) => ({
          ...item,
          [t("cardIssues")]: issues.map((key) => (ISSUE_LABELS[key] ? t(ISSUE_LABELS[key]) : key)).join(", "),
        }))}
      />
      {duplicates.length > 0 && (
        <div className="detail-section">
          <span className="section-label">{t("cardDuplicates")}</span>
          <div className="mini-list">
            {duplicates.slice(0, 8).map((pair) => (
              <div className="mini-row" key={`${pair.a}-${pair.b}`}>
                <span className="tag">{Math.round(pair.score * 100)}%</span>
                <span>
                  #{pair.a} {pair.titleA}
                </span>
                <span className="muted">↔</span>
                <span>
                  #{pair.b} {pair.titleB}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}

const STATE_TONES: Tone[] = ["proposed", "progress", "resolved", "done", "blocked", "removed", "neutral"];

function HistoryCard({ data, collapsed }: { data: Dict; collapsed: boolean }): React.JSX.Element {
  const time = Object.entries((data.timeInStateDays || {}) as Record<string, number>);
  const periods = rows<{ state: string; from: string; days: number; by?: string }>(data.stateHistory);
  const changes = rows<{ date: string; by: string; changes: string[] }>(data.changes);
  const { visible, more } = useLimited(changes);
  return (
    <Card
      icon={<IconCalendar size={16} />}
      title={t("cardHistory", { id: Number(data.id) || 0 })}
      meta={str(data.title)}
      url={str(data.url) || undefined}
      collapsed={collapsed}
    >
      <SegmentBar
        segments={time.map(([state, days], index) => ({
          tone: toneOf(state) === "neutral" ? STATE_TONES[index % STATE_TONES.length] : toneOf(state),
          value: days,
          label: `${state} ${number(days)} d`,
        }))}
      />
      <div className="stat-grid">
        {time.map(([state, days]) => (
          <Stat key={state} label={state} value={t("cardDaysCount", { count: number(days) })} />
        ))}
      </div>
      {periods.length > 0 && (
        <div className="detail-section">
          <span className="section-label">{t("cardStateChanges")}</span>
          <div className="mini-list">
            {periods.map((period, index) => (
              <div className="mini-row" key={index}>
                <Pill text={period.state} />
                <span>{shortDate(period.from)}</span>
                {period.by && <span className="muted">{period.by}</span>}
                <span className="muted">{t("cardDaysCount", { count: number(period.days) })}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      {changes.length > 0 && (
        <div className="detail-section">
          <span className="section-label">{t("cardChanges")}</span>
          <div className="mini-list">
            {visible.map((change, index) => (
              <div className="mini-row history-change" key={index}>
                <span className="muted" title={change.date}>
                  {relativeTime(change.date)}
                </span>
                <b>{change.by}</b>
                <span>{rows<string>(change.changes).join(" · ")}</span>
              </div>
            ))}
          </div>
          {more}
        </div>
      )}
    </Card>
  );
}

interface DependencyRow {
  predecessor: WorkItemRow & { sprintEnds?: string };
  successor: WorkItemRow & { sprintEnds?: string };
  crossTeam?: boolean;
  risks: string[];
}

function DependenciesCard({ data, collapsed }: { data: Dict; collapsed: boolean }): React.JSX.Element {
  const risky = rows<DependencyRow>(data.atRisk);
  const total = Number(data.dependencies) || 0;
  const resolved = Number(data.resolved) || 0;
  const item = (row: WorkItemRow) => (
    <ExternalLink className="row-title" href={row.url}>
      #{row.id} {row.title}
    </ExternalLink>
  );
  return (
    <Card icon={<IconAlert size={16} />} title={t("cardDependencies")} meta={str(data.team) || undefined} collapsed={collapsed}>
      <SegmentBar
        segments={[
          { tone: "done", value: resolved, label: t("cardResolved") },
          { tone: "failed", value: risky.length, label: t("cardAtRisk") },
          { tone: "progress", value: Math.max(0, total - resolved - risky.length), label: t("cardOnTrack") },
        ]}
      />
      <div className="stat-grid">
        <Stat label={t("cardDependencies")} value={number(total, 0)} />
        <Stat label={t("cardAtRisk")} value={number(risky.length, 0)} />
        <Stat label={t("cardResolved")} value={number(resolved, 0)} />
      </div>
      {risky.length > 0 ? (
        <div className="data-list">
          {risky.map((row) => (
            <div className="data-row dependency-row" key={`${row.predecessor.id}-${row.successor.id}`}>
              <div className="row-main">
                <div className="row-line">
                  {item(row.predecessor)}
                  <span className="muted">→</span>
                  {item(row.successor)}
                </div>
                <div className="row-meta">
                  {row.risks.map((risk) => (
                    <span className="tag risk" key={risk}>
                      {RISK_LABELS[risk] ? t(RISK_LABELS[risk]) : risk}
                    </span>
                  ))}
                  {row.crossTeam && <span className="tag">{t("cardCrossTeam")}</span>}
                </div>
              </div>
              <Pill text={str(row.predecessor.state)} />
              <Person name={str(row.predecessor.assignedTo)} />
            </div>
          ))}
        </div>
      ) : (
        <div className="data-note">{t("cardNothingToFlag")}</div>
      )}
    </Card>
  );
}

function PipelineHealthCard({ data, collapsed }: { data: Dict; collapsed: boolean }): React.JSX.Element {
  const results = (data.results || {}) as Record<string, number>;
  const steps = rows<{ step: string; count: number; lastError?: string; lastRun: number }>(data.topFailingSteps);
  const duration = data.durationMinutes as { median?: number; p85?: number } | undefined;
  const percent = (value: unknown) => (typeof value === "number" ? `${value}%` : "–");
  return (
    <Card
      icon={<IconPipeline size={16} />}
      title={t("cardPipelineHealth", { pipeline: str(data.pipeline) })}
      meta={t("cardRuns", { count: Number(data.runs) || 0 })}
      collapsed={collapsed}
    >
      <SegmentBar
        segments={[
          { tone: "done", value: results.succeeded || 0, label: "succeeded" },
          { tone: "resolved", value: results.partiallySucceeded || 0, label: "partiallySucceeded" },
          { tone: "failed", value: results.failed || 0, label: "failed" },
          { tone: "removed", value: results.canceled || 0, label: "canceled" },
        ]}
      />
      <div className="stat-grid">
        <Stat
          label={t("cardSuccessRate")}
          value={percent(data.successRatePercent)}
          sub={t("cardRecentVsOlder", { recent: percent(data.recentSuccessRatePercent), older: percent(data.olderSuccessRatePercent) })}
        />
        {duration && (
          <Stat
            label={t("cardDuration")}
            value={t("cardMinutes", { count: minutes(duration.median) })}
            sub={t("cardP85", { value: t("cardMinutes", { count: minutes(duration.p85) }) })}
          />
        )}
      </div>
      {steps.length > 0 && (
        <div className="detail-section">
          <span className="section-label">{t("cardFailingSteps")}</span>
          <div className="mini-list">
            {steps.map((step) => (
              <div className="mini-row failing-step" key={step.step}>
                <span className="tag risk">{step.count}×</span>
                <b>{step.step}</b>
                {step.lastError && (
                  <span className="muted" title={step.lastError}>
                    {step.lastError.slice(0, 140)}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}

interface CommitRow {
  id: string;
  author?: string;
  date?: string;
  message?: string;
  url?: string;
}

function CommitList({ commits }: { commits: CommitRow[] }): React.JSX.Element {
  const { visible, more } = useLimited(commits);
  return (
    <>
      <div className="data-list">
        {visible.map((commit) => (
          <div className="data-row commit-row" key={commit.id}>
            <div className="row-main">
              <div className="row-line">
                <ExternalLink className="row-id mono" href={commit.url}>
                  {commit.id}
                </ExternalLink>
                <ExternalLink className="row-title" href={commit.url}>
                  {commit.message}
                </ExternalLink>
              </div>
            </div>
            <span className="muted" title={commit.date}>
              {relativeTime(commit.date)}
            </span>
            <Person name={commit.author} />
          </div>
        ))}
      </div>
      {more}
    </>
  );
}

function CommitsCard({ data, collapsed }: { data: Dict; collapsed: boolean }): React.JSX.Element | null {
  const commits = rows<CommitRow>(data.commits);
  if (!commits.length) return null;
  return (
    <Card
      icon={<IconBranch size={16} />}
      title={t("cardCommits", { repo: str(data.repository) })}
      meta={[str(data.branch), str(data.path)].filter(Boolean).join(" · ")}
      collapsed={collapsed}
    >
      <CommitList commits={commits} />
    </Card>
  );
}

function CompareCard({ data, collapsed }: { data: Dict; collapsed: boolean }): React.JSX.Element {
  const commits = rows<CommitRow>(data.commitsOnlyInTarget);
  const files = rows<{ path: string; change: string }>(data.changedFiles);
  const [tab, setTab] = React.useState<"commits" | "files">("commits");
  return (
    <Card
      icon={<IconBranch size={16} />}
      title={t("cardCompare", { target: str(data.target), base: str(data.base) })}
      meta={str(data.repository)}
      url={str(data.url) || undefined}
      collapsed={collapsed}
    >
      <div className="stat-grid">
        <Stat label={t("cardAhead")} value={number(data.targetAheadBy, 0)} />
        <Stat label={t("cardBehind")} value={number(data.targetBehindBy, 0)} />
        <Stat label={t("cardChangedFiles")} value={number(data.changedFileCount, 0)} />
      </div>
      <div className="chips">
        <button type="button" className={`chip ${tab === "commits" ? "on" : ""}`} onClick={() => setTab("commits")}>
          {t("cardCommitsTab")}
          <b>{commits.length}</b>
        </button>
        <button type="button" className={`chip ${tab === "files" ? "on" : ""}`} onClick={() => setTab("files")}>
          {t("cardFilesTab")}
          <b>{files.length}</b>
        </button>
      </div>
      {tab === "commits" ? (
        <CommitList commits={commits} />
      ) : (
        <div className="mini-list file-list">
          {files.map((file) => (
            <div className="mini-row" key={file.path}>
              <span className={`change-tag change-${file.change}`}>{file.change}</span>
              <code>{file.path}</code>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

function SimilarCard({ data, collapsed }: { data: Dict; collapsed: boolean }): React.JSX.Element | null {
  const matches = rows<WorkItemRow & { similarity?: number }>(data.matches);
  if (!matches.length) return null;
  return (
    <Card icon={<IconBoard size={16} />} title={t("cardSimilar")} meta={str(data.comparedWith)} collapsed={collapsed}>
      <WorkItemList
        items={matches.map(({ similarity, ...item }) => ({ ...item, [t("cardMatch")]: `${Math.round((similarity || 0) * 100)}%` }))}
      />
    </Card>
  );
}

function ReleaseCard({ data, collapsed }: { data: Dict; collapsed: boolean }): React.JSX.Element {
  const range = (data.range || {}) as { since?: string; until?: string; fromRun?: number; toRun?: number };
  const prs = rows<{ id: number; title: string; author?: string; closed?: string; url?: string; repository?: string }>(data.pullRequests);
  const items = rows<WorkItemRow>(data.workItems);
  const commits = rows<CommitRow>(data.commits);
  const meta = range.fromRun
    ? `${range.fromRun} → ${range.toRun}`
    : `${shortDate(`${range.since}T12:00:00Z`)} – ${shortDate(`${range.until}T12:00:00Z`)}`;
  const [tab, setTab] = React.useState<"items" | "prs" | "commits">(items.length ? "items" : prs.length ? "prs" : "commits");
  return (
    <Card icon={<IconSpark size={16} />} title={t("cardRelease")} meta={meta} collapsed={collapsed}>
      <div className="chips">
        <button type="button" className={`chip ${tab === "items" ? "on" : ""}`} onClick={() => setTab("items")}>
          {t("cardWorkItems")}
          <b>{items.length}</b>
        </button>
        {prs.length > 0 && (
          <button type="button" className={`chip ${tab === "prs" ? "on" : ""}`} onClick={() => setTab("prs")}>
            {t("cardPullRequestsTab")}
            <b>{prs.length}</b>
          </button>
        )}
        {commits.length > 0 && (
          <button type="button" className={`chip ${tab === "commits" ? "on" : ""}`} onClick={() => setTab("commits")}>
            {t("cardCommitsTab")}
            <b>{commits.length}</b>
          </button>
        )}
      </div>
      {tab === "items" && (items.length ? <WorkItemList items={items} /> : <div className="data-note">{t("cardNoLinkedItems")}</div>)}
      {tab === "prs" && (
        <div className="data-list">
          {prs.map((pr) => (
            <div className="data-row commit-row" key={pr.id}>
              <div className="row-main">
                <div className="row-line">
                  <ExternalLink className="row-id" href={pr.url}>
                    !{pr.id}
                  </ExternalLink>
                  <ExternalLink className="row-title" href={pr.url}>
                    {pr.title}
                  </ExternalLink>
                </div>
                <div className="row-meta">{pr.repository && <span>{pr.repository}</span>}</div>
              </div>
              <span className="muted">{shortDate(pr.closed ? `${pr.closed}T12:00:00Z` : undefined)}</span>
              <Person name={pr.author} />
            </div>
          ))}
        </div>
      )}
      {tab === "commits" && <CommitList commits={commits} />}
    </Card>
  );
}

function PlusCard({ name, data, collapsed }: { name: string; data: Dict; collapsed: boolean }): React.JSX.Element | null {
  switch (name) {
    case "check_backlog_quality":
      return Number(data.checked) ? <QualityCard data={data} collapsed={collapsed} /> : null;
    case "get_work_item_history":
      return <HistoryCard data={data} collapsed={collapsed} />;
    case "get_dependencies":
      return Number(data.dependencies) ? <DependenciesCard data={data} collapsed={collapsed} /> : null;
    case "get_pipeline_health":
      return Number(data.runs) ? <PipelineHealthCard data={data} collapsed={collapsed} /> : null;
    case "list_commits":
      return <CommitsCard data={data} collapsed={collapsed} />;
    case "compare_branches":
      return <CompareCard data={data} collapsed={collapsed} />;
    case "find_similar_work_items":
      return <SimilarCard data={data} collapsed={collapsed} />;
    case "get_release_changes":
      return <ReleaseCard data={data} collapsed={collapsed} />;
    default:
      return null;
  }
}
