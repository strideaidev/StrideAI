import { AdoProject, collectionUrl, JSON_HEADERS, projectApi, request } from "./core";

export interface PullRequest {
  pullRequestId: number;
  title: string;
  description?: string;
  status: string;
  isDraft?: boolean;
  mergeStatus?: string;
  createdBy?: { id?: string; displayName?: string };
  creationDate?: string;
  closedDate?: string;
  sourceRefName: string;
  targetRefName: string;
  repository: { id: string; name: string };
  /** The commit the merge made on the target branch, once completed. */
  lastMergeCommit?: { commitId?: string };
  reviewers?: { id: string; displayName: string; vote: number; isRequired?: boolean }[];
}

export interface PullRequestFilter {
  repositoryId?: string;
  status?: string;
  creatorId?: string;
  reviewerId?: string;
  /** Branch names such as main or refs/heads/main. */
  sourceBranch?: string;
  targetBranch?: string;
  top?: number;
  skip?: number;
}

export function pullRequestUrl(project: AdoProject, pr: PullRequest): string {
  return `${collectionUrl(project)}${encodeURIComponent(project.name)}/_git/${encodeURIComponent(pr.repository.name)}/pullrequest/${pr.pullRequestId}`;
}

export async function listPullRequests(project: AdoProject, filter: PullRequestFilter): Promise<PullRequest[]> {
  const path = filter.repositoryId ? `git/repositories/${encodeURIComponent(filter.repositoryId)}/pullrequests` : "git/pullrequests";
  const url = new URL(projectApi(project, path));
  url.searchParams.set("searchCriteria.status", filter.status || "active");
  if (filter.creatorId) url.searchParams.set("searchCriteria.creatorId", filter.creatorId);
  if (filter.reviewerId) url.searchParams.set("searchCriteria.reviewerId", filter.reviewerId);
  const ref = (branch: string) => (branch.startsWith("refs/") ? branch : `refs/heads/${branch}`);
  if (filter.sourceBranch) url.searchParams.set("searchCriteria.sourceRefName", ref(filter.sourceBranch));
  if (filter.targetBranch) url.searchParams.set("searchCriteria.targetRefName", ref(filter.targetBranch));
  url.searchParams.set("$top", String(Math.max(1, Math.min(filter.top || 20, 50))));
  if (filter.skip) url.searchParams.set("$skip", String(filter.skip));
  url.searchParams.set("api-version", "7.1");
  const result = await request<{ value?: PullRequest[] }>(url.toString());
  return result.value || [];
}

export async function getPullRequest(project: AdoProject, id: number): Promise<PullRequest> {
  return request<PullRequest>(projectApi(project, `git/pullrequests/${id}?api-version=7.1`));
}

function pullRequestApi(project: AdoProject, pr: PullRequest, path: string): string {
  return projectApi(project, `git/repositories/${encodeURIComponent(pr.repository.id)}/pullRequests/${pr.pullRequestId}/${path}`);
}

/** Replaces a pull request's description; Azure DevOps keeps at most 4,000 characters. */
export async function updatePullRequestDescription(project: AdoProject, pr: PullRequest, description: string): Promise<PullRequest> {
  return request<PullRequest>(
    projectApi(project, `git/repositories/${encodeURIComponent(pr.repository.id)}/pullRequests/${pr.pullRequestId}?api-version=7.1`),
    { method: "PATCH", headers: JSON_HEADERS, body: JSON.stringify({ description }) },
  );
}

export async function getPullRequestWorkItemIds(project: AdoProject, pr: PullRequest): Promise<number[]> {
  const result = await request<{ value?: { id: string }[] }>(pullRequestApi(project, pr, "workitems?api-version=7.1"));
  return (result.value || []).map((item) => Number(item.id)).filter((id) => Number.isSafeInteger(id));
}

export interface PullRequestThread {
  id: number;
  status?: string;
  isDeleted?: boolean;
  threadContext?: { filePath?: string; rightFileStart?: { line: number } };
  comments?: { author?: { displayName?: string }; content?: string; commentType?: string; isDeleted?: boolean }[];
}

export async function getPullRequestThreads(project: AdoProject, pr: PullRequest): Promise<PullRequestThread[]> {
  const result = await request<{ value?: PullRequestThread[] }>(pullRequestApi(project, pr, "threads?api-version=7.1"));
  return result.value || [];
}

export async function getPullRequestPolicies(project: AdoProject, pr: PullRequest): Promise<{ name: string; status: string }[]> {
  const artifactId = `vstfs:///CodeReview/CodeReviewId/${project.id}/${pr.pullRequestId}`;
  const result = await request<{
    value?: {
      status?: string;
      configuration?: { isBlocking?: boolean; type?: { displayName?: string }; settings?: { displayName?: string } };
    }[];
  }>(projectApi(project, `policy/evaluations?artifactId=${encodeURIComponent(artifactId)}&api-version=7.1-preview.1`));
  return (result.value || []).map((evaluation) => ({
    name: evaluation.configuration?.settings?.displayName || evaluation.configuration?.type?.displayName || "Policy",
    status: `${evaluation.status || "unknown"}${evaluation.configuration?.isBlocking ? " (required)" : " (optional)"}`,
  }));
}

export interface PullRequestIteration {
  id: number;
  sourceCommit?: string;
  baseCommit?: string;
}

export async function getLatestPullRequestIteration(project: AdoProject, pr: PullRequest): Promise<PullRequestIteration> {
  const result = await request<{
    value?: {
      id: number;
      sourceRefCommit?: { commitId: string };
      commonRefCommit?: { commitId: string };
      targetRefCommit?: { commitId: string };
    }[];
  }>(pullRequestApi(project, pr, "iterations?api-version=7.1"));
  const iterations = result.value || [];
  const latest = iterations.length ? iterations.reduce((best, item) => (item.id > best.id ? item : best)) : undefined;
  if (!latest) throw new Error(`Pull request !${pr.pullRequestId} has no iterations yet.`);
  return {
    id: latest.id,
    sourceCommit: latest.sourceRefCommit?.commitId,
    baseCommit: latest.commonRefCommit?.commitId || latest.targetRefCommit?.commitId,
  };
}

export async function getPullRequestChanges(
  project: AdoProject,
  pr: PullRequest,
  iterationId: number,
): Promise<{ path: string; originalPath?: string; changeType: string }[]> {
  const result = await request<{
    changeEntries?: { item?: { path?: string; isFolder?: boolean; gitObjectType?: string }; originalPath?: string; changeType?: string }[];
  }>(pullRequestApi(project, pr, `iterations/${iterationId}/changes?$top=500&$compareTo=0&api-version=7.1`));
  return (result.changeEntries || [])
    .filter((entry) => entry.item?.path && !entry.item.isFolder && entry.item.gitObjectType !== "tree")
    .map((entry) => ({ path: entry.item!.path!, originalPath: entry.originalPath, changeType: entry.changeType || "edit" }));
}

export async function addPullRequestThread(
  project: AdoProject,
  pr: PullRequest,
  text: string,
  filePath?: string,
  line?: number,
): Promise<{ id: number }> {
  const thread: Record<string, unknown> = { comments: [{ parentCommentId: 0, content: text, commentType: 1 }], status: 1 };
  if (filePath) {
    thread.threadContext = line ? { filePath, rightFileStart: { line, offset: 1 }, rightFileEnd: { line, offset: 1 } } : { filePath };
  }
  return request<{ id: number }>(pullRequestApi(project, pr, "threads?api-version=7.1"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(thread),
  });
}

export async function votePullRequest(project: AdoProject, pr: PullRequest, reviewerId: string, vote: number): Promise<void> {
  await request<unknown>(pullRequestApi(project, pr, `reviewers/${encodeURIComponent(reviewerId)}?api-version=7.1`), {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ vote }),
  });
}

export interface NewPullRequest {
  source: string;
  target: string;
  title: string;
  description?: string;
  workItemIds?: number[];
  isDraft?: boolean;
}

export async function createPullRequest(project: AdoProject, repositoryId: string, pr: NewPullRequest): Promise<PullRequest> {
  const ref = (branch: string) => (branch.startsWith("refs/") ? branch : `refs/heads/${branch}`);
  return request<PullRequest>(projectApi(project, `git/repositories/${encodeURIComponent(repositoryId)}/pullrequests?api-version=7.0`), {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify({
      sourceRefName: ref(pr.source),
      targetRefName: ref(pr.target),
      title: pr.title,
      description: pr.description || "",
      isDraft: pr.isDraft || false,
      workItemRefs: (pr.workItemIds || []).map((id) => ({ id: String(id) })),
    }),
  });
}
