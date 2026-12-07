import { cached, HOUR } from "../cache";
import { AdoProject, collectionUrl, failedStatus, JSON_HEADERS, projectApi, request, searchServiceUrl } from "./core";

export interface GitRepository {
  id: string;
  name: string;
  defaultBranch?: string;
  isDisabled?: boolean;
}

export async function listRepositories(project: AdoProject): Promise<GitRepository[]> {
  return cached(`${project.id}|repos`, { ttl: 6 * HOUR }, async () => {
    const result = await request<{ value?: GitRepository[] }>(projectApi(project, "git/repositories?api-version=7.0"));
    return (result.value || [])
      .filter((repo) => !repo.isDisabled)
      .map((repo) => ({ id: repo.id, name: repo.name, defaultBranch: repo.defaultBranch }));
  });
}

const branchHeads = new Map<string, { commitId?: string; at: number }>();

/** Latest commit on the repository's default branch; checked at most once a minute unless `fresh`. */
export async function getBranchHead(project: AdoProject, repo: GitRepository, fresh = false): Promise<string | undefined> {
  if (!repo.defaultBranch) return undefined;
  const key = `${repo.id}|${repo.defaultBranch}`;
  const known = branchHeads.get(key);
  if (!fresh && known && Date.now() - known.at < 60 * 1000) return known.commitId;
  const url = new URL(projectApi(project, `git/repositories/${encodeURIComponent(repo.id)}/refs`));
  url.searchParams.set("filter", repo.defaultBranch.replace(/^refs\//, ""));
  url.searchParams.set("api-version", "7.0");
  const result = await request<{ value?: { name: string; objectId: string }[] }>(url.toString()).catch(() => ({ value: [] }));
  const commitId = (result.value || []).find((ref) => ref.name === repo.defaultBranch)?.objectId;
  branchHeads.set(key, { commitId, at: Date.now() });
  return commitId;
}

/** Lists every file and folder; with a commit ID the result is cached until the branch moves. */
export async function listRepositoryItems(
  project: AdoProject,
  repositoryId: string,
  scopePath = "/",
  commitId?: string,
): Promise<{ path: string; isFolder: boolean }[]> {
  const load = async () => {
    const url = new URL(projectApi(project, `git/repositories/${encodeURIComponent(repositoryId)}/items`));
    url.searchParams.set("scopePath", scopePath || "/");
    url.searchParams.set("recursionLevel", "Full");
    if (commitId) {
      url.searchParams.set("versionDescriptor.version", commitId);
      url.searchParams.set("versionDescriptor.versionType", "commit");
    }
    url.searchParams.set("api-version", "7.0");
    const result = await request<{ value?: { path: string; isFolder?: boolean }[] }>(url.toString());
    return (result.value || []).map((item) => ({ path: item.path, isFolder: !!item.isFolder }));
  };
  return commitId
    ? cached(`${project.id}|repo|${repositoryId}|tree|${scopePath || "/"}`, { ttl: 7 * 24 * HOUR, stamp: commitId }, load)
    : load();
}

/** Reads a file; with a commit ID the content never changes, so it is cached. */
export async function readRepositoryFile(
  project: AdoProject,
  repositoryId: string,
  path: string,
  commitId?: string,
): Promise<{ content: string; isBinary: boolean }> {
  if (!commitId) return readRepositoryFileNow(project, repositoryId, path);
  const file = await cached(`${project.id}|repo|${repositoryId}|file|${commitId}|${path}`, { ttl: 7 * 24 * HOUR, maxSize: 300_000 }, () =>
    readRepositoryFileNow(project, repositoryId, path, commitId),
  );
  return file;
}

async function readRepositoryFileNow(
  project: AdoProject,
  repositoryId: string,
  path: string,
  commitId?: string,
): Promise<{ content: string; isBinary: boolean }> {
  const url = new URL(projectApi(project, `git/repositories/${encodeURIComponent(repositoryId)}/items`));
  url.searchParams.set("path", path);
  url.searchParams.set("includeContent", "true");
  url.searchParams.set("includeContentMetadata", "true");
  url.searchParams.set("$format", "json");
  if (commitId) {
    url.searchParams.set("versionDescriptor.version", commitId);
    url.searchParams.set("versionDescriptor.versionType", "commit");
  }
  url.searchParams.set("api-version", "7.0");
  const result = await request<{ content?: string; contentMetadata?: { isBinary?: boolean } }>(url.toString());
  return { content: result.content || "", isBinary: !!result.contentMetadata?.isBinary };
}

export async function searchCode(
  project: AdoProject,
  repositoryName: string,
  text: string,
  top = 20,
): Promise<{ path: string; matches: number }[]> {
  const result = await request<{ results?: { path: string; matches?: { content?: unknown[] } }[] }>(
    `${searchServiceUrl(project)}${encodeURIComponent(project.name)}/_apis/search/codesearchresults?api-version=7.0`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        searchText: text,
        $skip: 0,
        $top: top,
        filters: { Project: [project.name], Repository: [repositoryName] },
        includeFacets: false,
      }),
    },
  );
  return (result.results || []).map((hit) => ({ path: hit.path, matches: hit.matches?.content?.length || 0 }));
}

/** Code Search across every repository of the project; throws when the Code Search extension isn't installed. */
export async function searchCodeInProject(
  project: AdoProject,
  text: string,
  top = 50,
  repositories: string[] = [],
): Promise<{ repository: string; path: string; matches: number }[]> {
  const filters: Record<string, string[]> = { Project: [project.name] };
  if (repositories.length) filters.Repository = repositories;
  const result = await request<{ results?: { path: string; repository?: { name?: string }; matches?: { content?: unknown[] } }[] }>(
    `${searchServiceUrl(project)}${encodeURIComponent(project.name)}/_apis/search/codesearchresults?api-version=7.0`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ searchText: text, $skip: 0, $top: top, filters, includeFacets: false }),
    },
  );
  return (result.results || [])
    .filter((hit) => hit.repository?.name && hit.path)
    .map((hit) => ({ repository: String(hit.repository?.name), path: hit.path, matches: hit.matches?.content?.length || 0 }));
}

/** The web address of a file or folder in a repository. */
export function repositoryFileUrl(project: AdoProject, repository: string, path: string): string {
  return `${collectionUrl(project)}${encodeURIComponent(project.name)}/_git/${encodeURIComponent(repository)}?path=${encodeURIComponent(path)}`;
}

export interface GitCommit {
  commitId: string;
  author?: { name?: string; email?: string; date?: string };
  comment?: string;
  changeCounts?: Record<string, number>;
  remoteUrl?: string;
}

export interface CommitSearch {
  branch?: string;
  /** Lists the commits on this branch that are not on `branch` instead. */
  compareBranch?: string;
  path?: string;
  author?: string;
  fromDate?: string;
  toDate?: string;
  top?: number;
}

export async function listCommits(project: AdoProject, repositoryId: string, search: CommitSearch): Promise<GitCommit[]> {
  const url = new URL(projectApi(project, `git/repositories/${encodeURIComponent(repositoryId)}/commits`));
  if (search.branch) {
    url.searchParams.set("searchCriteria.itemVersion.version", search.branch.replace(/^refs\/heads\//, ""));
    url.searchParams.set("searchCriteria.itemVersion.versionType", "branch");
  }
  if (search.compareBranch) {
    url.searchParams.set("searchCriteria.compareVersion.version", search.compareBranch.replace(/^refs\/heads\//, ""));
    url.searchParams.set("searchCriteria.compareVersion.versionType", "branch");
  }
  if (search.path) url.searchParams.set("searchCriteria.itemPath", search.path.startsWith("/") ? search.path : `/${search.path}`);
  if (search.author) url.searchParams.set("searchCriteria.author", search.author);
  if (search.fromDate) url.searchParams.set("searchCriteria.fromDate", search.fromDate);
  if (search.toDate) url.searchParams.set("searchCriteria.toDate", search.toDate);
  url.searchParams.set("searchCriteria.$top", String(Math.max(1, Math.min(search.top || 20, 100))));
  url.searchParams.set("api-version", "7.0");
  const result = await request<{ value?: GitCommit[] }>(url.toString());
  return result.value || [];
}

export interface BranchComparison {
  aheadCount?: number;
  behindCount?: number;
  commonCommit?: string;
  changes?: { item?: { path?: string; isFolder?: boolean }; changeType?: string }[];
}

/** What the target branch has that the base branch does not. */
export async function compareBranches(project: AdoProject, repositoryId: string, base: string, target: string): Promise<BranchComparison> {
  const url = new URL(projectApi(project, `git/repositories/${encodeURIComponent(repositoryId)}/diffs/commits`));
  url.searchParams.set("baseVersion", base.replace(/^refs\/heads\//, ""));
  url.searchParams.set("baseVersionType", "branch");
  url.searchParams.set("targetVersion", target.replace(/^refs\/heads\//, ""));
  url.searchParams.set("targetVersionType", "branch");
  url.searchParams.set("$top", "300");
  url.searchParams.set("api-version", "7.0");
  return request<BranchComparison>(url.toString());
}

/** The commit a branch points to, or undefined when the branch does not exist. */
export async function getBranchCommit(project: AdoProject, repositoryId: string, branch: string): Promise<string | undefined> {
  const name = branch.startsWith("refs/") ? branch : `refs/heads/${branch}`;
  const url = new URL(projectApi(project, `git/repositories/${encodeURIComponent(repositoryId)}/refs`));
  url.searchParams.set("filter", name.replace(/^refs\//, ""));
  url.searchParams.set("api-version", "7.0");
  const result = await request<{ value?: { name: string; objectId: string }[] }>(url.toString());
  return (result.value || []).find((ref) => ref.name === name)?.objectId;
}

export async function createBranch(project: AdoProject, repositoryId: string, branch: string, commitId: string): Promise<void> {
  const result = await request<{ value?: { success?: boolean; customMessage?: string; updateStatus?: string }[] }>(
    projectApi(project, `git/repositories/${encodeURIComponent(repositoryId)}/refs?api-version=7.0`),
    {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify([
        {
          name: `refs/heads/${branch.replace(/^refs\/heads\//, "")}`,
          oldObjectId: "0000000000000000000000000000000000000000",
          newObjectId: commitId,
        },
      ]),
    },
  );
  const update = result.value?.[0];
  if (update && update.success === false) throw new Error(update.customMessage || `Could not create the branch (${update.updateStatus}).`);
}

/** Link from a work item to a Git branch, as shown under Development on the work item. */
export function branchArtifactUrl(project: AdoProject, repositoryId: string, branch: string): string {
  return `vstfs:///Git/Ref/${project.id}%2F${repositoryId}%2FGB${encodeURIComponent(branch.replace(/^refs\/heads\//, ""))}`;
}

export interface FileChange {
  path: string;
  changeType: "add" | "edit" | "delete";
  content?: string;
}

/** The commit an empty repository's first push starts from. */
export const EMPTY_COMMIT = "0000000000000000000000000000000000000000";

/** Whether a file or folder exists at a commit, or on the default branch as it is now. */
export async function pathExists(project: AdoProject, repositoryId: string, path: string, commitId?: string): Promise<boolean> {
  const url = new URL(projectApi(project, `git/repositories/${encodeURIComponent(repositoryId)}/items`));
  url.searchParams.set("path", path);
  if (commitId) {
    url.searchParams.set("versionDescriptor.version", commitId);
    url.searchParams.set("versionDescriptor.versionType", "commit");
  }
  // Without $format=json Azure DevOps answers with the file's raw content, which isn't JSON.
  url.searchParams.set("$format", "json");
  url.searchParams.set("includeContent", "false");
  url.searchParams.set("api-version", "7.0");
  try {
    await request<unknown>(url.toString());
    return true;
  } catch (error) {
    if (failedStatus(error) === 404) return false;
    throw error;
  }
}

/**
 * Commits the changes on top of oldCommit, or as the first commit of an empty repository when oldCommit is
 * EMPTY_COMMIT. Azure DevOps refuses adding a file that exists or editing one that doesn't, so each change gets the
 * type that matches the file at oldCommit, and deleting a file that isn't there is skipped.
 */
export async function pushChanges(
  project: AdoProject,
  repositoryId: string,
  branch: string,
  oldCommit: string,
  message: string,
  changes: FileChange[],
): Promise<{ commitId?: string; skipped: string[] }> {
  const skipped: string[] = [];
  const fitted: FileChange[] = [];
  for (const change of changes) {
    const path = change.path.startsWith("/") ? change.path : `/${change.path}`;
    const exists = oldCommit === EMPTY_COMMIT ? false : await pathExists(project, repositoryId, path, oldCommit);
    if (change.changeType === "delete") {
      if (exists) fitted.push({ ...change, path });
      else skipped.push(path);
    } else fitted.push({ ...change, path, changeType: exists ? "edit" : "add" });
  }
  if (!fitted.length) throw new Error(`Nothing to commit: ${skipped.join(", ")} ${skipped.length === 1 ? "doesn't" : "don't"} exist.`);
  const result = await request<{ commits?: { commitId: string }[] }>(
    projectApi(project, `git/repositories/${encodeURIComponent(repositoryId)}/pushes?api-version=7.0`),
    {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({
        refUpdates: [{ name: `refs/heads/${branch.replace(/^refs\/heads\//, "")}`, oldObjectId: oldCommit }],
        commits: [
          {
            comment: message,
            changes: fitted.map((change) => ({
              changeType: change.changeType,
              item: { path: change.path },
              ...(change.changeType === "delete" ? {} : { newContent: { content: change.content || "", contentType: "rawtext" } }),
            })),
          },
        ],
      }),
    },
  );
  return { commitId: result.commits?.[0]?.commitId, skipped };
}

export function branchUrl(project: AdoProject, repositoryName: string, branch: string): string {
  return `${collectionUrl(project)}${encodeURIComponent(project.name)}/_git/${encodeURIComponent(repositoryName)}?version=GB${encodeURIComponent(branch.replace(/^refs\/heads\//, ""))}`;
}

export function commitUrl(project: AdoProject, repositoryName: string, commitId: string): string {
  return `${collectionUrl(project)}${encodeURIComponent(project.name)}/_git/${encodeURIComponent(repositoryName)}/commit/${commitId}`;
}
