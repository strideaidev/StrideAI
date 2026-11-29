import { t } from "../../i18n";
import {
  addWorkItemRelation,
  branchArtifactUrl,
  branchUrl,
  commitUrl,
  compareBranches,
  createBranch,
  createPullRequest,
  EMPTY_COMMIT,
  FileChange,
  getBranchCommit,
  listCommits,
  listPullRequests,
  pullRequestUrl,
  pushChanges,
} from "../../platform/ado";
import { defineTool, ToolDefinition } from "../chatClient";
import {
  AgentContext,
  defaultBranch,
  firstLine,
  ids,
  optionalId,
  optionalString,
  requireString,
  resolveRepository,
  ToolArgs,
  ToolModule,
} from "../toolkit";

const repository = { type: "string", description: "Repository name." };

const TOOLS: ToolDefinition[] = [
  defineTool(
    "list_commits",
    "List commits of a repository branch, optionally only those touching a file or folder, by an author, or in a date range. Use it for file history.",
    {
      repository,
      branch: { type: "string", description: "Defaults to the default branch." },
      path: { type: "string", description: "File or folder path." },
      author: { type: "string" },
      since: { type: "string", description: "YYYY-MM-DD" },
      until: { type: "string", description: "YYYY-MM-DD" },
      top: { type: "integer", description: "Maximum commits, default 20." },
    },
    ["repository"],
  ),
  defineTool(
    "compare_branches",
    "Compare two branches: commits and changed files that target has and base does not.",
    {
      repository,
      base: { type: "string", description: "Base branch, for example main." },
      target: { type: "string", description: "Branch to compare, for example feature/login." },
    },
    ["repository", "base", "target"],
  ),
  defineTool(
    "create_branch",
    "Create a branch, optionally linked to a work item. The user must approve it.",
    {
      repository,
      name: { type: "string", description: "Branch name, for example feature/1234-login-timeout." },
      from: { type: "string", description: "Source branch. Defaults to the default branch." },
      workItemId: { type: "integer", description: "Work item to link the branch to." },
    },
    ["repository", "name"],
  ),
  defineTool(
    "commit_changes",
    "Commit file changes to a branch, creating the branch from baseBranch if it does not exist. Give the complete new content of each added or edited file. Up to 20 files. The user must approve it.",
    {
      repository,
      branch: { type: "string", description: "Branch to commit to, for example feature/1234-login-timeout." },
      baseBranch: { type: "string", description: "Branch to start from when branch does not exist. Defaults to the default branch." },
      message: { type: "string", description: "Commit message in English." },
      changes: {
        type: "array",
        items: {
          type: "object",
          properties: {
            path: { type: "string" },
            action: { type: "string", enum: ["add", "edit", "delete"] },
            content: { type: "string", description: "Complete new file content for add and edit." },
          },
          required: ["path", "action"],
        },
      },
      workItemId: { type: "integer", description: "Work item to link a new branch to." },
    },
    ["repository", "branch", "message", "changes"],
  ),
  defineTool(
    "create_pull_request",
    "Create a pull request, optionally linked to work items. The user must approve it.",
    {
      repository,
      source: { type: "string", description: "Source branch." },
      target: { type: "string", description: "Target branch. Defaults to the default branch." },
      title: { type: "string" },
      description: { type: "string", description: "Markdown description: what changed, why, and how it was tested." },
      workItemIds: { type: "array", items: { type: "integer" } },
      draft: { type: "boolean" },
    },
    ["repository", "source", "title"],
  ),
];

export const gitTools: ToolModule = {
  tools: TOOLS,
  writeTools: {
    create_branch: "code",
    commit_changes: "code",
    create_pull_request: "code",
  },
  label,
  run,
};

function label(name: string, args: ToolArgs): string | undefined {
  const str = (key: string) => String(args[key] ?? "").trim();
  switch (name) {
    case "list_commits":
      return t("toolListCommits", { repo: str("repository") });
    case "compare_branches":
      return t("toolCompareBranches", { base: str("base"), target: str("target") });
    case "create_branch":
      return t("toolCreateBranch", { name: str("name") });
    case "commit_changes":
      return t("toolCommitChanges", { count: Array.isArray(args.changes) ? args.changes.length : 0, branch: str("branch") });
    case "create_pull_request":
      return t("toolCreatePR", { title: str("title") });
    default:
      return undefined;
  }
}

async function run(ctx: AgentContext, name: string, args: ToolArgs): Promise<unknown> {
  switch (name) {
    case "list_commits":
      return commits(ctx, args);
    case "compare_branches":
      return branchComparison(ctx, args);
    case "create_branch":
      return newBranch(ctx, args);
    case "commit_changes":
      return commitChanges(ctx, args);
    case "create_pull_request":
      return newPullRequest(ctx, args);
    default:
      return undefined;
  }
}

function cleanBranch(value: unknown, name: string): string {
  const branch = requireString(value, name).replace(/^refs\/heads\//, "");
  if (/[\s~^:?*[\\]|\.\.|\/\/|^\/|\/$|\.lock$/.test(branch)) throw new Error(`'${branch}' is not a valid branch name.`);
  return branch;
}

async function commits(ctx: AgentContext, args: ToolArgs) {
  const repo = await resolveRepository(ctx, args.repository);
  if (!repo.defaultBranch && !optionalString(args.branch))
    return { repository: repo.name, count: 0, commits: [], note: `${repo.name} is empty: it has no commits yet.` };
  const branch = optionalString(args.branch) || (await defaultBranch(repo));
  const list = await listCommits(ctx.project, repo.id, {
    branch,
    path: optionalString(args.path),
    author: optionalString(args.author),
    fromDate: optionalString(args.since),
    toDate: optionalString(args.until),
    top: typeof args.top === "number" ? args.top : 20,
  });
  return {
    repository: repo.name,
    branch,
    path: optionalString(args.path),
    count: list.length,
    commits: list.map((commit) => ({
      id: commit.commitId.slice(0, 8),
      author: commit.author?.name,
      date: commit.author?.date,
      message: firstLine(commit.comment),
      changes: commit.changeCounts,
      url: commit.remoteUrl || commitUrl(ctx.project, repo.name, commit.commitId),
    })),
  };
}

async function branchComparison(ctx: AgentContext, args: ToolArgs) {
  const repo = await resolveRepository(ctx, args.repository);
  const base = cleanBranch(args.base, "base");
  const target = cleanBranch(args.target, "target");
  const [diff, newer] = await Promise.all([
    compareBranches(ctx.project, repo.id, base, target),
    listCommits(ctx.project, repo.id, { branch: base, compareBranch: target, top: 50 }),
  ]);
  const files = (diff.changes || []).filter((change) => change.item?.path && !change.item.isFolder);
  return {
    repository: repo.name,
    base,
    target,
    targetAheadBy: diff.aheadCount,
    targetBehindBy: diff.behindCount,
    commitsOnlyInTarget: newer.map((commit) => ({
      id: commit.commitId.slice(0, 8),
      author: commit.author?.name,
      date: commit.author?.date,
      message: firstLine(commit.comment),
    })),
    changedFiles: files.slice(0, 150).map((change) => ({ path: change.item!.path, change: change.changeType })),
    changedFileCount: files.length,
    url: `${branchUrl(ctx.project, repo.name, target)}&_a=history`,
  };
}

async function newBranch(ctx: AgentContext, args: ToolArgs) {
  const repo = await resolveRepository(ctx, args.repository);
  const name = cleanBranch(args.name, "name");
  const from = optionalString(args.from) ? cleanBranch(args.from, "from") : await defaultBranch(repo);
  if (await getBranchCommit(ctx.project, repo.id, name))
    return { error: `Branch ${name} already exists in ${repo.name}.`, url: branchUrl(ctx.project, repo.name, name) };
  const commit = await getBranchCommit(ctx.project, repo.id, from);
  if (!commit) throw new Error(`Branch ${from} was not found in ${repo.name}.`);
  await createBranch(ctx.project, repo.id, name, commit);
  const workItemId = optionalId(args.workItemId);
  if (workItemId)
    await addWorkItemRelation(ctx.project, workItemId, "ArtifactLink", branchArtifactUrl(ctx.project, repo.id, name), { name: "Branch" });
  return { ok: true, repository: repo.name, branch: name, from, linkedWorkItem: workItemId, url: branchUrl(ctx.project, repo.name, name) };
}

const MAX_CHANGED_FILES = 20;

const MAX_CHANGE_BYTES = 400_000;

export function readFileChanges(args: ToolArgs): FileChange[] {
  const raw = Array.isArray(args.changes) ? args.changes : [];
  if (!raw.length) throw new Error("changes must contain at least one file.");
  if (raw.length > MAX_CHANGED_FILES) throw new Error(`At most ${MAX_CHANGED_FILES} files can be changed in one commit.`);
  const changes = raw.map((value, index) => {
    const change = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
    const path = requireString(change.path, `changes[${index}].path`);
    const action = change.action === "add" || change.action === "delete" ? change.action : change.action === "edit" ? "edit" : undefined;
    if (!action) throw new Error(`changes[${index}].action must be add, edit, or delete.`);
    const content = typeof change.content === "string" ? change.content : undefined;
    if (action !== "delete" && content === undefined) throw new Error(`changes[${index}] needs the complete file content.`);
    return { path: path.startsWith("/") ? path : `/${path}`, changeType: action, content } as FileChange;
  });
  if (changes.reduce((sum, change) => sum + (change.content?.length || 0), 0) > MAX_CHANGE_BYTES)
    throw new Error("The changes are too large for one commit.");
  return changes;
}

async function commitChanges(ctx: AgentContext, args: ToolArgs) {
  const repo = await resolveRepository(ctx, args.repository);
  const branch = cleanBranch(args.branch, "branch");
  const message = requireString(args.message, "message");
  const changes = readFileChanges(args);
  const existing = await getBranchCommit(ctx.project, repo.id, branch);
  let base = existing;
  // An empty repository has no branch to start from: the first commit creates this branch.
  const empty = !existing && !repo.defaultBranch;
  const baseBranch = empty
    ? undefined
    : optionalString(args.baseBranch)
      ? cleanBranch(args.baseBranch, "baseBranch")
      : await defaultBranch(repo);
  if (!base) {
    base = baseBranch ? await getBranchCommit(ctx.project, repo.id, baseBranch) : EMPTY_COMMIT;
    if (!base) throw new Error(`Branch ${baseBranch} was not found in ${repo.name}.`);
  }
  const pushed = await pushChanges(ctx.project, repo.id, branch, base, message, changes);
  const workItemId = optionalId(args.workItemId);
  if (workItemId && !existing) {
    await addWorkItemRelation(ctx.project, workItemId, "ArtifactLink", branchArtifactUrl(ctx.project, repo.id, branch), {
      name: "Branch",
    }).catch(() => undefined);
  }
  return {
    ok: true,
    repository: repo.name,
    branch,
    createdBranch: !existing,
    from: existing ? undefined : baseBranch,
    firstCommit: empty || undefined,
    skipped: pushed.skipped.length ? pushed.skipped.map((path) => `delete ${path}: not in the branch`) : undefined,
    commit: pushed.commitId?.slice(0, 8),
    files: changes.map((change) => `${change.changeType} ${change.path}`),
    url: pushed.commitId ? commitUrl(ctx.project, repo.name, pushed.commitId) : branchUrl(ctx.project, repo.name, branch),
  };
}

async function newPullRequest(ctx: AgentContext, args: ToolArgs) {
  const repo = await resolveRepository(ctx, args.repository);
  const source = cleanBranch(args.source, "source");
  const target = optionalString(args.target) ? cleanBranch(args.target, "target") : await defaultBranch(repo);
  if (source.toLowerCase() === target.toLowerCase())
    throw new Error(`The source and target are both ${source}; pick two different branches.`);
  // Azure DevOps allows one active pull request per source and target, so an open one is returned instead of failing.
  const open = (
    await listPullRequests(ctx.project, { repositoryId: repo.id, status: "active", sourceBranch: source, targetBranch: target, top: 1 })
  )[0];
  if (open)
    return {
      ok: true,
      existed: true,
      id: open.pullRequestId,
      title: open.title,
      source,
      target,
      note: `An active pull request from ${source} to ${target} already exists, so no new one was created.`,
      url: pullRequestUrl(ctx.project, { ...open, repository: { id: repo.id, name: repo.name } }),
    };
  const pr = await createPullRequest(ctx.project, repo.id, {
    source,
    target,
    title: requireString(args.title, "title"),
    description: optionalString(args.description),
    workItemIds: ids(args.workItemIds, 50),
    isDraft: args.draft === true,
  });
  return {
    ok: true,
    id: pr.pullRequestId,
    title: pr.title,
    source,
    target,
    url: pullRequestUrl(ctx.project, { ...pr, repository: { id: repo.id, name: repo.name } }),
  };
}
