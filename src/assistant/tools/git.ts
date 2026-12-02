import {
  addWorkItemRelation,
  branchArtifactUrl,
  branchUrl,
  commitUrl,
  compareBranches,
  createBranch,
  createPullRequest,
  EMPTY_COMMIT,
  getBranchCommit,
  listCommits,
  listPullRequests,
  pullRequestUrl,
  pushChanges,
} from "../../platform/ado";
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

import { DEFINITIONS } from "./definitions/git";
import { readFileChanges } from "./shared";

export const gitTools: ToolModule = { ...DEFINITIONS, run };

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
