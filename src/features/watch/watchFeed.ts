import * as React from "react";
import { AdoProject, downloadBuildArtifact, listBuildArtifacts, listBuilds } from "../../platform/ado";
import { chatSpace, Conversation, loadConversations, saveConversation } from "../../assistant/conversations";
import { getLanguage, t } from "../../i18n";
import { text, unzip } from "../../lib/zip";
import { safeHref } from "../../lib/safeUrl";
import { escapeMarkdown } from "../boards/report";
import { Finding, readWatchReport, WATCH_ARTIFACT, WATCH_FILE, WATCH_TAG, WatchReport } from "./watch";

const MAX_REPORT_BYTES = 2 * 1024 * 1024;
/** How often an open StrideAI page looks for a newer report. */
const CHECK_EVERY = 30 * 60_000;

export interface PublishedReport {
  report: WatchReport;
  buildId: number;
}

/** The newest report from a run tagged by the StrideAI Watch task, or undefined when there's none. */
export async function latestWatchReport(project: AdoProject): Promise<PublishedReport | undefined> {
  const [build] = await listBuilds(project, { tags: [WATCH_TAG], completed: true, top: 1 });
  if (!build) return undefined;
  const artifact = (await listBuildArtifacts(project, build.id)).find((item) => item.name === WATCH_ARTIFACT);
  if (!artifact) return undefined;
  const archive = await downloadBuildArtifact(project, artifact, MAX_REPORT_BYTES);
  for (const [path, data] of await unzip(archive, MAX_REPORT_BYTES)) {
    if (path.split("/").pop() !== WATCH_FILE) continue;
    const report = readWatchReport(JSON.parse(text(data)) as unknown);
    return report ? { report, buildId: build.id } : undefined;
  }
  return undefined;
}

/** One finding in the person's language; names come from a pipeline, so they can't add Markdown. */
export function findingText(finding: Finding): string {
  const name = `**${escapeMarkdown(finding.subject)}**`;
  const v = finding.values;
  switch (finding.kind) {
    case "pipelineFailures":
      return `${t("watchPipelineFailures", { name, failed: v.failed, runs: v.runs, percent: v.percent })}${
        v.usualPercent >= 0 ? ` ${t("watchUsually", { percent: v.usualPercent })}` : ""
      }`;
    case "pipelineSlower":
      return t("watchPipelineSlower", { name, minutes: v.minutes, usual: v.usualMinutes });
    case "bugInflow":
      return t("watchBugInflow", { count: v.count, usual: v.usual });
    case "bulkEdits":
      return t("watchBulkEdits", { name, count: v.count });
    case "bulkCloses":
      return t("watchBulkCloses", { name, count: v.count });
  }
}

/** The answer that opens a Watch chat: what was found, with links, and what was checked. */
export function watchAnswer(report: WatchReport): string {
  const lines = [t("watchIntro", { hours: report.windowHours, count: report.findings.length }), ""];
  report.findings.forEach((finding, index) => {
    const href = safeHref(finding.url);
    lines.push(`- ${finding.severity === "high" ? "🔴" : "🟠"} ${findingText(finding)}${href ? ` [${t("watchOpen")}](${href})` : ""}`);
    const proposal = report.proposals?.find((entry) => entry.finding === index);
    if (proposal) lines.push(`  - ${t("watchProposal")}: ${escapeMarkdown(proposal.text)}`);
  });
  lines.push("", `_${t("watchChecked", { runs: report.checked.runs, bugs: report.checked.bugs, changes: report.checked.changes })}_`);
  for (const note of report.notes) lines.push("", `> ${escapeMarkdown(note)}`);
  lines.push("", t("watchNext"));
  return lines.join("\n");
}

const seenKey = (projectId: string) => `strideai:watch-seen:${chatSpace(projectId)}`;

/** The chat for a report with findings, or undefined when it has none or this person has seen it already. */
/** The teammate that takes on these findings: the first whose `on` list names one of the finding kinds (or "watch" for all). */
export function watchTeammate(
  findings: readonly { kind: string }[],
  teammates: readonly { id: string; on: string[] }[],
): string | undefined {
  const kinds = new Set(findings.map((finding) => finding.kind));
  return teammates.find((teammate) => teammate.on.some((kind) => kind === "watch" || kinds.has(kind)))?.id;
}

export function watchConversation(projectId: string, published: PublishedReport, teammate?: string): Conversation | undefined {
  const { report, buildId } = published;
  if (!report.findings.length) return undefined;
  const id = `watch-${buildId}`;
  let seen = 0;
  try {
    seen = Number(localStorage.getItem(seenKey(projectId))) || 0;
  } catch {
    // Without storage, the conversation id below still keeps the chat from being added twice.
  }
  if (buildId <= seen || loadConversations(projectId).some((conversation) => conversation.id === id)) return undefined;
  const at = Date.parse(report.generatedAt);
  const date = new Date(at).toLocaleDateString(getLanguage(), { day: "numeric", month: "short" });
  return {
    id,
    title: t("watchChatTitle", { date }),
    updatedAt: Math.min(at, Date.now()),
    messages: [
      { role: "user", content: t("watchAsk") },
      { role: "assistant", content: watchAnswer(report) },
    ],
    watch: { buildId, generatedAt: report.generatedAt },
    ...(teammate ? { teammate } : {}),
  };
}

export function markWatchSeen(projectId: string, buildId: number): void {
  try {
    localStorage.setItem(seenKey(projectId), String(buildId));
  } catch {
    // Storage may be blocked; the chat's id still prevents duplicates.
  }
}

/**
 * Adds a chat for each new StrideAI Watch report while the page is open, and says so with a notice.
 * Each person gets their own copy, so nobody's chats are changed by anyone else.
 */
export function useWatch(
  project: AdoProject | undefined,
  enabled: boolean,
  setConversations: (conversations: Conversation[]) => void,
  teammates: readonly { id: string; on: string[] }[] = [],
): { notice?: { id: string; count: number }; dismiss: () => void } {
  const [notice, setNotice] = React.useState<{ id: string; count: number }>();
  // Teammate files can arrive after the first check; the key changes only when the Watch-relevant part does.
  const onKey = teammates.map((teammate) => `${teammate.id}:${teammate.on.join(",")}`).join("|");
  React.useEffect(() => {
    if (!project || !enabled) return undefined;
    let stopped = false;
    const handlers = onKey
      ? onKey.split("|").map((entry) => {
          const [id, on] = entry.split(":");
          return { id, on: on ? on.split(",") : [] };
        })
      : [];
    const check = async () => {
      const published = await latestWatchReport(project).catch(() => undefined);
      if (stopped || !published) return;
      const conversation = watchConversation(project.id, published, watchTeammate(published.report.findings, handlers));
      markWatchSeen(project.id, published.buildId);
      if (!conversation) return;
      setConversations(saveConversation(project.id, conversation));
      setNotice({ id: conversation.id, count: published.report.findings.length });
    };
    void check();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void check();
    }, CHECK_EVERY);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [project, enabled, setConversations, onKey]);
  return { notice, dismiss: () => setNotice(undefined) };
}
