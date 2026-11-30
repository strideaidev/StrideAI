import { AdoProject, collectionUrl, request } from "./core";

function releaseApi(project: AdoProject, path: string): string {
  const url = new URL(project.collectionUri);
  let base = collectionUrl(project);
  if (url.hostname === "dev.azure.com") base = `https://vsrm.dev.azure.com/${url.pathname.split("/").filter(Boolean)[0]}/`;
  else if (url.hostname.endsWith(".visualstudio.com")) base = `https://${url.hostname.split(".")[0]}.vsrm.visualstudio.com/`;
  return `${base}${encodeURIComponent(project.id)}/_apis/release/${path}`;
}

export interface Release {
  id: number;
  name: string;
  status?: string;
  createdOn?: string;
  createdBy?: { displayName?: string };
  releaseDefinition?: { id: number; name: string };
  environments?: ReleaseEnvironment[];
  _links?: { web?: { href?: string } };
}

export interface ReleaseEnvironment {
  id: number;
  name: string;
  status?: string;
  modifiedOn?: string;
  preDeployApprovals?: { id: number; status?: string; approver?: { displayName?: string } }[];
  deploySteps?: {
    attempt?: number;
    status?: string;
    queuedOn?: string;
    lastModifiedOn?: string;
    releaseDeployPhases?: {
      name?: string;
      status?: string;
      deploymentJobs?: { tasks?: { name?: string; status?: string; issues?: { issueType?: string; message?: string }[] }[] }[];
    }[];
  }[];
}

export async function findReleaseDefinitions(project: AdoProject, name: string): Promise<{ id: number; name: string }[]> {
  const result = await request<{ value?: { id: number; name: string }[] }>(
    releaseApi(project, `definitions?searchText=${encodeURIComponent(name)}&api-version=7.1`),
  );
  return result.value || [];
}

export async function listReleases(project: AdoProject, definitionId?: number, top = 10): Promise<Release[]> {
  const url = new URL(releaseApi(project, "releases"));
  url.searchParams.set("$top", String(Math.max(1, Math.min(top, 30))));
  url.searchParams.set("$expand", "environments");
  if (definitionId) url.searchParams.set("definitionId", String(definitionId));
  url.searchParams.set("api-version", "7.1");
  const result = await request<{ value?: Release[] }>(url.toString());
  return result.value || [];
}

export async function getRelease(project: AdoProject, id: number): Promise<Release> {
  return request<Release>(releaseApi(project, `releases/${id}?api-version=7.1`));
}

export async function listReleaseApprovals(project: AdoProject): Promise<unknown[]> {
  const result = await request<{ value?: unknown[] }>(
    releaseApi(project, "approvals?statusFilter=pending&includeMyGroupApprovals=true&api-version=7.1"),
  );
  return result.value || [];
}

/** The current state of a release approval, such as pending, approved, rejected, or canceled. */
export async function getReleaseApprovalStatus(project: AdoProject, approvalId: number): Promise<string | undefined> {
  const approval = await request<{ status?: string }>(releaseApi(project, `approvals/${approvalId}?api-version=7.1`));
  return approval.status;
}

export async function updateReleaseApproval(
  project: AdoProject,
  approvalId: number,
  status: "approved" | "rejected",
  comments: string,
): Promise<unknown> {
  return request<unknown>(releaseApi(project, `approvals/${approvalId}?api-version=7.1`), {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status, comments }),
  });
}
