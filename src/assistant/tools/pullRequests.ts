import {
  AdoProject,
  addPullRequestThread,
  getLatestPullRequestIteration,
  getPullRequest,
  getPullRequestChanges,
  getPullRequestPolicies,
  getPullRequestThreads,
  getPullRequestWorkItemIds,
  getWorkItemsBatch,
  listPullRequests,
  PullRequest,
  pullRequestUrl,
  updatePullRequestDescription,
  PullRequestThread,
  readRepositoryFile,
  votePullRequest,
  WorkItem,
} from "../../platform/ado";
import { defineTool, ToolDefinition } from "../chatClient";
import { lineDiff } from "../../lib/diff";
import {
  AgentContext,
  branchName,
  optionalString,
  requireId,
  requireString,
  resolveRepository,
  summarize,
  ToolArgs,
  ToolModule,
} from "../toolkit";
import { MessageKey, t } from "../../i18n";

const VOTES: Record<string, number> = { approve: 10, approve_with_suggestions: 5, reset: 0, wait_for_author: -5, reject: -10 };
const VOTE_LABELS: Record<string, MessageKey> = {
  approve: "voteApprove",
  approve_with_suggestions: "voteApproveWithSuggestions",
  reset: "voteReset",
  wait_for_author: "voteWaitForAuthor",
  reject: "voteReject",
};

export function voteLabel(vote: unknown): string {
  const key = VOTE_LABELS[String(vote)];
  return key ? t(key) : String(vote);
}

const PULL_REQUEST_TOOLS: ToolDefinition[] = [
  defineTool("list_pull_requests", "List pull requests in this project.", {
    repository: { type: "string", description: "Repository name. Omit for all repositories." },
    status: { type: "string", enum: ["active", "completed", "abandoned", "all"] },
    mine: {
      type: "string",
      enum: ["created", "reviewing"],
      description: "Only pull requests the current user created or is a reviewer on",
    },
    top: { type: "integer", description: "Maximum results, up to 50" },
  }),
  defineTool(
    "get_pull_request",
    "Read a pull request: description, branches, reviewers and votes, policy checks, linked work items, and comment threads.",
    {
      id: { type: "integer", description: "Pull request ID" },
    },
    ["id"],
  ),
  defineTool(
    "get_pull_request_changes",
    "Without path: list the files changed in a pull request. With path: that file's diff, with new-file line numbers.",
    {
      id: { type: "integer", description: "Pull request ID" },
      path: { type: "string", description: "Changed file path, for example /src/app.ts" },
    },
    ["id"],
  ),
  defineTool(
    "add_pull_request_comment",
    "Post a Markdown comment on a pull request, optionally on a file and new-file line. The user must approve it.",
    {
      id: { type: "integer", description: "Pull request ID" },
      text: { type: "string", description: "Comment in Markdown" },
      path: { type: "string", description: "File path for an inline comment" },
      line: { type: "integer", description: "Line number in the new version of the file" },
    },
    ["id", "text"],
  ),
  defineTool(
    "vote_pull_request",
    "Vote on a pull request as the current user, optionally with a comment. The user must approve it.",
    {
      id: { type: "integer", description: "Pull request ID" },
      vote: { type: "string", enum: ["approve", "approve_with_suggestions", "wait_for_author", "reject", "reset"] },
      comment: { type: "string", description: "Optional Markdown comment explaining the vote" },
    },
    ["id", "vote"],
  ),
  defineTool(
    "update_pull_request_description",
    "Replace the description of a pull request with Markdown (at most 4,000 characters). The user must approve it. To write a description from the code changes, call describe_pull_request instead: its card proposes this change.",
    {
      id: { type: "integer", description: "Pull request ID" },
      description: { type: "string", description: "The complete new description in Markdown" },
    },
    ["id", "description"],
  ),
];

export const pullRequestTools: ToolModule = {
  tools: PULL_REQUEST_TOOLS,
  writeTools: { add_pull_request_comment: "comments", vote_pull_request: "reviews", update_pull_request_description: "reviews" },
  label: pullRequestToolLabel,
  run: runPullRequestTool,
};

function pullRequestToolLabel(name: string, args: ToolArgs): string | undefined {
  const str = (key: string) => String(args[key] ?? "").trim();
  switch (name) {
    case "list_pull_requests":
      return t("toolListPRs");
    case "get_pull_request":
      return t("toolReadPR", { id: str("id") });
    case "get_pull_request_changes":
      return str("path")
        ? t("toolPRDiff", { id: str("id"), file: str("path").split("/").pop() || str("path") })
        : t("toolPRChanges", { id: str("id") });
    case "add_pull_request_comment":
      return t("toolPRComment", { id: str("id") });
    case "update_pull_request_description":
      return t("toolPRDescription", { id: str("id") });
    case "vote_pull_request":
      return t("toolPRVote", { id: str("id"), vote: voteLabel(args.vote) });
    default:
      return undefined;
  }
}

async function runPullRequestTool(ctx: AgentContext, name: string, args: ToolArgs): Promise<unknown> {
  const { project } = ctx;
  switch (name) {
    case "list_pull_requests": {
      const repo = optionalString(args.repository) ? await resolveRepository(ctx, args.repository) : undefined;
      const status = ["active", "completed", "abandoned", "all"].includes(String(args.status)) ? String(args.status) : "active";
      const pullRequests = await listPullRequests(project, {
        repositoryId: repo?.id,
        status,
        creatorId: args.mine === "created" ? ctx.userId : undefined,
        reviewerId: args.mine === "reviewing" ? ctx.userId : undefined,
        top: typeof args.top === "number" ? args.top : undefined,
      });
      return { count: pullRequests.length, pullRequests: pullRequests.map((pr) => summarizePullRequest(project, pr)) };
    }
    case "get_pull_request": {
      const pr = await getPullRequest(project, requireId(args.id));
      const [workItemIds, threads, checks] = await Promise.all([
        getPullRequestWorkItemIds(project, pr).catch(() => [] as number[]),
        getPullRequestThreads(project, pr).catch(() => [] as PullRequestThread[]),
        getPullRequestPolicies(project, pr).catch(() => []),
      ]);
      const workItems = workItemIds.length ? await getWorkItemsBatch(project, workItemIds.slice(0, 20)).catch(() => [] as WorkItem[]) : [];
      return {
        ...summarizePullRequest(project, pr),
        description: (pr.description || "").slice(0, 4000),
        mergeStatus: pr.mergeStatus,
        checks,
        linkedWorkItems: workItems.map((item) => summarize(project, item)),
        commentThreads: summarizeThreads(threads),
      };
    }
    case "get_pull_request_changes":
      return pullRequestChanges(ctx, requireId(args.id), optionalString(args.path));
    case "add_pull_request_comment": {
      const pr = await getPullRequest(project, requireId(args.id));
      const path = optionalString(args.path);
      const line = typeof args.line === "number" && args.line > 0 ? Math.floor(args.line) : undefined;
      const thread = await addPullRequestThread(
        project,
        pr,
        withFooter(ctx, requireString(args.text, "text")),
        path && (path.startsWith("/") ? path : `/${path}`),
        line,
      );
      return { ok: true, pullRequestId: pr.pullRequestId, threadId: thread.id, url: pullRequestUrl(project, pr) };
    }
    case "vote_pull_request": {
      const pr = await getPullRequest(project, requireId(args.id));
      const vote = VOTES[String(args.vote)];
      if (vote === undefined) throw new Error(`'${args.vote}' is not a valid vote.`);
      const comment = optionalString(args.comment);
      if (comment) await addPullRequestThread(project, pr, withFooter(ctx, comment));
      await votePullRequest(project, pr, ctx.userId, vote);
      return { ok: true, pullRequestId: pr.pullRequestId, vote: args.vote, url: pullRequestUrl(project, pr) };
    }
    case "update_pull_request_description": {
      const description = requireString(args.description, "description");
      if (description.length > 4000)
        throw new Error(`The description has ${description.length} characters; Azure DevOps keeps at most 4,000.`);
      const pr = await getPullRequest(project, requireId(args.id));
      await updatePullRequestDescription(project, pr, description);
      return { ok: true, pullRequestId: pr.pullRequestId, url: pullRequestUrl(project, pr) };
    }
    default:
      return undefined;
  }
}

function withFooter(ctx: AgentContext, text: string): string {
  return `${text}\n\n${t("commentFooter", { name: ctx.userName }, ctx.contentLanguage || ctx.uiLanguage)}`;
}

const VOTE_NAMES: Record<number, string> = {
  10: "approved",
  5: "approved with suggestions",
  0: "no vote",
  [-5]: "waiting for author",
  [-10]: "rejected",
};

function summarizePullRequest(project: AdoProject, pr: PullRequest) {
  return {
    id: pr.pullRequestId,
    title: pr.title,
    repository: pr.repository.name,
    status: pr.status,
    isDraft: pr.isDraft || undefined,
    author: pr.createdBy?.displayName,
    created: pr.creationDate,
    source: branchName(pr.sourceRefName),
    target: branchName(pr.targetRefName),
    reviewers: (pr.reviewers || []).map((reviewer) => ({
      name: reviewer.displayName,
      vote: VOTE_NAMES[reviewer.vote] || String(reviewer.vote),
      required: reviewer.isRequired || undefined,
    })),
    url: pullRequestUrl(project, pr),
  };
}

function summarizeThreads(threads: PullRequestThread[]) {
  return threads
    .filter((thread) => !thread.isDeleted)
    .map((thread) => ({
      thread,
      comments: (thread.comments || []).filter((comment) => !comment.isDeleted && comment.commentType !== "system"),
    }))
    .filter(({ comments }) => comments.length)
    .slice(0, 30)
    .map(({ thread, comments }) => ({
      status: thread.status,
      file: thread.threadContext?.filePath,
      line: thread.threadContext?.rightFileStart?.line,
      author: comments[0].author?.displayName,
      text: (comments[0].content || "").slice(0, 500),
      replies: comments.length - 1,
    }));
}

async function pullRequestChanges(ctx: AgentContext, id: number, path?: string) {
  const { project } = ctx;
  const pr = await getPullRequest(project, id);
  const iteration = await getLatestPullRequestIteration(project, pr);
  const changes = await getPullRequestChanges(project, pr, iteration.id);
  if (!path) return { id: pr.pullRequestId, fileCount: changes.length, changes, url: pullRequestUrl(project, pr) };

  const wanted = (path.startsWith("/") ? path : `/${path}`).toLowerCase();
  const change = changes.find((entry) => entry.path.toLowerCase() === wanted);
  if (!change)
    return { error: `${path} is not changed in !${pr.pullRequestId}.`, changedFiles: changes.map((entry) => entry.path).slice(0, 100) };
  const empty = { content: "", isBinary: false };
  const read = async (filePath: string, commit?: string) => {
    if (!commit) return empty;
    // A missing file at that commit means it was added or deleted.
    return readRepositoryFile(project, pr.repository.id, filePath, commit).catch(() => empty);
  };
  const [before, after] = await Promise.all([
    /add/i.test(change.changeType) ? empty : read(change.originalPath || change.path, iteration.baseCommit),
    /delete/i.test(change.changeType) ? empty : read(change.path, iteration.sourceCommit),
  ]);
  if (before.isBinary || after.isBinary) return { path: change.path, changeType: change.changeType, note: "Binary file; no text diff." };
  const diff = lineDiff(before.content, after.content);
  return {
    path: change.path,
    changeType: change.changeType,
    legend: "Each line starts with + (added), - (removed), or a space (unchanged), then the line number in the new file.",
    diff:
      diff ??
      `File too large to diff. First 300 lines of the new version:\n${after.content
        .split(/\r?\n/)
        .slice(0, 300)
        .map((line, index) => `${index + 1}: ${line}`)
        .join("\n")}`,
  };
}
