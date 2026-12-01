import { AdoProject, collectionUrl, fetchOk, JSON_HEADERS, projectApi, request, requestText } from "./core";

export interface Build {
  id: number;
  buildNumber: string;
  status?: string;
  result?: string;
  reason?: string;
  sourceBranch?: string;
  sourceVersion?: string;
  definition?: { id: number; name: string };
  repository?: { id?: string; name?: string };
  requestedFor?: { displayName?: string };
  queueTime?: string;
  startTime?: string;
  finishTime?: string;
  _links?: { web?: { href?: string } };
}

export interface BuildFilter {
  definitionIds?: number[];
  branch?: string;
  result?: string;
  inProgress?: boolean;
  completed?: boolean;
  /** Only runs with all of these tags. */
  tags?: string[];
  top?: number;
  /** Only runs of this Git repository. */
  repositoryId?: string;
  /** Only runs that finished at or after this time (ISO). */
  minTime?: string;
}

export function buildUrl(project: AdoProject, build: Build): string {
  return build._links?.web?.href || `${collectionUrl(project)}${encodeURIComponent(project.name)}/_build/results?buildId=${build.id}`;
}

export async function findBuildDefinitions(project: AdoProject, name: string): Promise<{ id: number; name: string; path?: string }[]> {
  const result = await request<{ value?: { id: number; name: string; path?: string }[] }>(
    projectApi(project, `build/definitions?name=${encodeURIComponent(`*${name}*`)}&$top=20&api-version=7.1`),
  );
  return result.value || [];
}

/** The project's pipelines (build definitions) by name, for pickers; at most `top`. */
export async function listBuildDefinitions(project: AdoProject, top = 200): Promise<{ id: number; name: string; path?: string }[]> {
  const result = await request<{ value?: { id: number; name: string; path?: string }[] }>(
    projectApi(project, `build/definitions?queryOrder=definitionNameAscending&$top=${Math.max(1, Math.min(top, 1000))}&api-version=7.1`),
  );
  return result.value || [];
}

export async function listBuilds(project: AdoProject, filter: BuildFilter): Promise<Build[]> {
  const url = new URL(projectApi(project, "build/builds"));
  url.searchParams.set("$top", String(Math.max(1, Math.min(filter.top || 15, 50))));
  url.searchParams.set("queryOrder", "queueTimeDescending");
  if (filter.definitionIds?.length) url.searchParams.set("definitions", filter.definitionIds.join(","));
  if (filter.branch) url.searchParams.set("branchName", filter.branch.startsWith("refs/") ? filter.branch : `refs/heads/${filter.branch}`);
  if (filter.result) url.searchParams.set("resultFilter", filter.result);
  if (filter.inProgress) url.searchParams.set("statusFilter", "inProgress");
  else if (filter.completed) url.searchParams.set("statusFilter", "completed");
  if (filter.tags?.length) url.searchParams.set("tagFilters", filter.tags.join(","));
  if (filter.repositoryId) {
    url.searchParams.set("repositoryId", filter.repositoryId);
    url.searchParams.set("repositoryType", "TfsGit");
  }
  if (filter.minTime) url.searchParams.set("minTime", filter.minTime);
  url.searchParams.set("api-version", "7.1");
  const result = await request<{ value?: Build[] }>(url.toString());
  return result.value || [];
}

export async function getBuild(project: AdoProject, id: number): Promise<Build> {
  return request<Build>(projectApi(project, `build/builds/${id}?api-version=7.1`));
}

export interface TimelineRecord {
  id: string;
  parentId?: string;
  type?: string;
  name?: string;
  identifier?: string;
  state?: string;
  result?: string;
  order?: number;
  startTime?: string;
  finishTime?: string;
  issues?: { type?: string; message?: string }[];
  log?: { id: number };
}

export async function getBuildTimeline(project: AdoProject, id: number): Promise<TimelineRecord[]> {
  const result = await request<{ records?: TimelineRecord[] }>(projectApi(project, `build/builds/${id}/timeline?api-version=7.1`));
  return result?.records || [];
}

export async function getBuildLogTail(project: AdoProject, buildId: number, logId: number, lines = 80): Promise<string> {
  const text = await requestText(projectApi(project, `build/builds/${buildId}/logs/${logId}?api-version=7.1`));
  return text
    .split(/\r?\n/)
    .slice(-lines)
    .map((line) => line.replace(/^\d{4}-\d{2}-\d{2}T[\d:.]+Z\s/, ""))
    .join("\n");
}

/** Queues a run of a YAML or classic pipeline; variables must be settable at queue time. */
export async function queueBuild(
  project: AdoProject,
  definitionId: number,
  branch?: string,
  variables?: Record<string, string>,
  templateParameters?: Record<string, string>,
): Promise<Build> {
  const body: Record<string, unknown> = { definition: { id: definitionId } };
  if (branch) body.sourceBranch = branch.startsWith("refs/") ? branch : `refs/heads/${branch}`;
  if (variables && Object.keys(variables).length) body.parameters = JSON.stringify(variables);
  if (templateParameters && Object.keys(templateParameters).length) body.templateParameters = templateParameters;
  return request<Build>(projectApi(project, "build/builds?api-version=7.1"), {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify(body),
  });
}

export async function cancelBuild(project: AdoProject, buildId: number): Promise<Build> {
  return request<Build>(projectApi(project, `build/builds/${buildId}?api-version=7.1`), {
    method: "PATCH",
    headers: JSON_HEADERS,
    body: JSON.stringify({ status: "cancelling" }),
  });
}

export async function retryBuildStage(
  project: AdoProject,
  buildId: number,
  stageRefName: string,
  forceRetryAllJobs: boolean,
): Promise<void> {
  await request<unknown>(projectApi(project, `build/builds/${buildId}/stages/${encodeURIComponent(stageRefName)}?api-version=7.1`), {
    method: "PATCH",
    headers: JSON_HEADERS,
    body: JSON.stringify({ state: "retry", forceRetryAllJobs }),
  });
}

export async function listPipelineApprovals(project: AdoProject): Promise<unknown[]> {
  const result = await request<{ value?: unknown[] }>(
    projectApi(project, "pipelines/approvals?state=pending&$expand=steps&api-version=7.1"),
  );
  return result.value || [];
}

/** The current state of a pipeline approval, such as pending, approved, rejected, or timedOut. */
export async function getPipelineApprovalStatus(project: AdoProject, approvalId: string): Promise<string | undefined> {
  const approval = await request<{ status?: string }>(
    projectApi(project, `pipelines/approvals/${encodeURIComponent(approvalId)}?api-version=7.1`),
  );
  return approval.status;
}

export async function updatePipelineApproval(
  project: AdoProject,
  approvalId: string,
  status: "approved" | "rejected",
  comment: string,
): Promise<unknown> {
  return request<unknown>(projectApi(project, "pipelines/approvals?api-version=7.1"), {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify([{ approvalId, status, comment }]),
  });
}

export interface BuildArtifact {
  name: string;
  resource?: { type?: string; downloadUrl?: string };
}

export async function listBuildArtifacts(project: AdoProject, buildId: number): Promise<BuildArtifact[]> {
  const result = await request<{ value?: BuildArtifact[] }>(projectApi(project, `build/builds/${buildId}/artifacts?api-version=7.1`));
  return result.value || [];
}

/** Only Azure DevOps hosts get the user's token; artifact links pointing anywhere else are refused. */
function isAzureDevOpsUrl(project: AdoProject, value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.origin === new URL(project.collectionUri).origin) return true;
  return (
    url.protocol === "https:" &&
    (url.hostname === "dev.azure.com" || url.hostname.endsWith(".dev.azure.com") || url.hostname.endsWith(".visualstudio.com"))
  );
}

/** Downloads a build artifact as a zip archive. */
export async function downloadBuildArtifact(
  project: AdoProject,
  artifact: BuildArtifact,
  maxBytes: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const link = artifact.resource?.downloadUrl;
  if (!link || !isAzureDevOpsUrl(project, link)) throw new Error(`The artifact ${artifact.name} has no Azure DevOps download link.`);
  const url = new URL(link);
  if (!/format=zip/i.test(url.search)) url.searchParams.set("format", "zip");
  const response = await fetchOk(url.toString());
  const size = Number(response.headers.get("content-length"));
  if (size > maxBytes) throw new Error(`The artifact ${artifact.name} is larger than ${Math.round(maxBytes / 1048576)} MB.`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length > maxBytes) throw new Error(`The artifact ${artifact.name} is larger than ${Math.round(maxBytes / 1048576)} MB.`);
  return bytes;
}

/** The commits a run brought in since the run before it (the first page, newest first). */
export async function getBuildChanges(project: AdoProject, buildId: number, top = 100): Promise<string[]> {
  const result = await request<{ value?: { id?: string }[] }>(
    projectApi(project, `build/builds/${buildId}/changes?$top=${top}&api-version=7.1`),
  );
  return (result.value || []).map((change) => change.id || "").filter(Boolean);
}

export async function getChangesBetweenBuilds(
  project: AdoProject,
  fromBuildId: number,
  toBuildId: number,
): Promise<{ id: string; message?: string; author?: { displayName?: string }; timestamp?: string }[]> {
  const result = await request<{ value?: { id: string; message?: string; author?: { displayName?: string }; timestamp?: string }[] }>(
    projectApi(project, `build/changes?fromBuildId=${fromBuildId}&toBuildId=${toBuildId}&$top=200&api-version=7.0-preview.2`),
  );
  return result.value || [];
}

export async function getWorkItemIdsBetweenBuilds(project: AdoProject, fromBuildId: number, toBuildId: number): Promise<number[]> {
  const result = await request<{ value?: { id: string }[] }>(
    projectApi(project, `build/workitems?fromBuildId=${fromBuildId}&toBuildId=${toBuildId}&$top=200&api-version=7.0-preview.2`),
  );
  return (result.value || []).map((item) => Number(item.id)).filter((id) => Number.isSafeInteger(id));
}

export interface BuildDefinition {
  id: number;
  name: string;
  path?: string;
  process?: { type?: number; yamlFilename?: string };
  repository?: { id?: string; name?: string; type?: string; defaultBranch?: string };
  variables?: Record<string, { isSecret?: boolean; allowOverride?: boolean }>;
  queue?: { name?: string };
}

export async function getBuildDefinition(project: AdoProject, id: number): Promise<BuildDefinition> {
  return request<BuildDefinition>(projectApi(project, `build/definitions/${id}?api-version=7.0`));
}

/** Expands a YAML pipeline without running it; with yamlOverride it checks a proposed version instead. */
export async function previewPipeline(
  project: AdoProject,
  pipelineId: number,
  yamlOverride?: string,
  branch?: string,
): Promise<{ finalYaml?: string }> {
  const body: Record<string, unknown> = { previewRun: true };
  if (yamlOverride) body.yamlOverride = yamlOverride;
  if (branch) body.resources = { repositories: { self: { refName: branch.startsWith("refs/") ? branch : `refs/heads/${branch}` } } };
  return request<{ finalYaml?: string }>(projectApi(project, `pipelines/${pipelineId}/preview?api-version=7.1-preview.1`), {
    method: "POST",
    headers: JSON_HEADERS,
    body: JSON.stringify(body),
  });
}
