import {
  getLatestPullRequestIteration,
  getPullRequest,
  getPullRequestChanges,
  getPullRequestWorkItemIds,
  getWorkItemsBatch,
  pullRequestUrl,
  readRepositoryFile,
} from "../../platform/ado";
import { htmlToText, requireId, ToolContext, ToolModule } from "../../assistant/toolkit";
import { t } from "../../i18n";
import { lineDiff } from "../../lib/diff";
import { DESCRIBE_PULL_REQUEST, DESCRIBE_TOOLS } from "../oneClick/definitions";
import { askJson, contentLanguageName } from "../oneClick/modelJson";
import {
  composeBlock,
  describeSystemPrompt,
  describeUserPrompt,
  DIFF_BUDGET,
  diffCounts,
  FileChange,
  filesToDiff,
  humanText,
  LinkedItem,
  MAX_DESCRIPTION,
  MAX_DIFF_FILES,
  mergeDescription,
  parseDescription,
} from "./describe";

const branch = (ref: string) => ref.replace(/^refs\/heads\//, "");

export async function describePullRequest(ctx: ToolContext, id: number): Promise<Record<string, unknown>> {
  const { project } = ctx;
  const pr = await getPullRequest(project, id);
  const [iteration, workItemIds] = await Promise.all([
    getLatestPullRequestIteration(project, pr),
    getPullRequestWorkItemIds(project, pr).catch(() => []),
  ]);
  const [changes, workItems] = await Promise.all([
    getPullRequestChanges(project, pr, iteration.id),
    getWorkItemsBatch(project, workItemIds.slice(0, 10), [
      "System.Title",
      "System.WorkItemType",
      "System.Description",
      "Microsoft.VSTS.Common.AcceptanceCriteria",
    ]).catch(() => []),
  ]);
  const empty = { content: "", isBinary: false };
  const read = (path: string, commit?: string) =>
    commit ? readRepositoryFile(project, pr.repository.id, path, commit).catch(() => empty) : Promise.resolve(empty);
  const diffs = new Map<string, FileChange>();
  let budget = DIFF_BUDGET;
  for (const change of filesToDiff(changes)) {
    if (diffs.size >= MAX_DIFF_FILES || budget <= 0) break;
    const [before, after] = await Promise.all([
      /add/i.test(change.changeType) ? Promise.resolve(empty) : read(change.originalPath || change.path, iteration.baseCommit),
      read(change.path, iteration.sourceCommit),
    ]);
    if (before.isBinary || after.isBinary) continue;
    const diff = lineDiff(before.content, after.content, 2, 200);
    if (!diff) continue;
    const clipped = diff.length > budget ? `${diff.slice(0, budget)}\n… (cut)` : diff;
    budget -= clipped.length;
    diffs.set(change.path, { path: change.path, changeType: change.changeType, ...diffCounts(diff), diff: clipped });
  }
  const files: FileChange[] = changes
    .slice(0, 200)
    .map((change) => diffs.get(change.path) || { path: change.path, changeType: change.changeType, added: 0, removed: 0 });
  const items: LinkedItem[] = workItems.map((item) => ({
    id: item.id,
    type: String(item.fields["System.WorkItemType"] || ""),
    title: String(item.fields["System.Title"] || ""),
    criteria: htmlToText(item.fields["Microsoft.VSTS.Common.AcceptanceCriteria"], 2000),
    description: htmlToText(item.fields["System.Description"], 1000),
  }));
  const { value: description, calls } = await askJson(
    ctx,
    describeSystemPrompt(contentLanguageName(ctx)),
    describeUserPrompt(
      { title: pr.title, source: branch(pr.sourceRefName), target: branch(pr.targetRefName) },
      files,
      items,
      changes.length,
    ),
    parseDescription,
  );
  const current = pr.description || "";
  const kept = humanText(current);
  const room = MAX_DESCRIPTION - (kept ? kept.length + 2 : 0);
  const block = composeBlock(
    {
      heading: t("describeHeading"),
      changes: t("describeChanges"),
      impact: t("describeImpact"),
      criteria: t("describeCriteria"),
      verdicts: { met: t("describeMet"), partly: t("describePartly"), not_met: t("describeNotMet"), unknown: t("describeUnknown") },
      risks: t("describeRisks"),
      testing: t("describeTesting"),
      workItems: t("describeWorkItems"),
    },
    description,
    workItemIds.slice(0, 20),
    room,
  );
  return {
    pullRequest: { id, title: pr.title, url: pullRequestUrl(project, pr), repository: pr.repository.name },
    ...description,
    files: { total: changes.length, diffed: diffs.size },
    workItems: items.map((item) => ({ id: item.id, type: item.type, title: item.title })),
    current,
    keptText: !!kept,
    tooLong: room < 400,
    proposed: room < 400 ? "" : mergeDescription(current, block),
    calls,
    brief: description.summary,
    next: "The new description is shown as a card the person applies with approval. In text, say in one sentence what the pull request does; don't repeat the description.",
  };
}

export const describeTools: ToolModule = {
  tools: DESCRIBE_TOOLS,
  label: (name, args) => (name === DESCRIBE_PULL_REQUEST ? t("toolDescribe", { id: String(args.id ?? "") }) : undefined),
  async run(ctx, name, args) {
    if (name !== DESCRIBE_PULL_REQUEST) return undefined;
    return describePullRequest(ctx, requireId(args.id));
  },
};
